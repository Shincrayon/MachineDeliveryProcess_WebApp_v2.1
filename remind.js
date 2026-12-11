/* 📣 Nhắc cập nhật — Tiến độ máy về (2026-12-11, chỉ admin, bước A: sao chép rồi dán vào Teams)
   Lấy mọi máy CHƯA có Ngày máy về NM TT (DATA đã bỏ máy trong thùng rác), gom theo Editor phụ trách
   (máy chưa giao để cuối), mỗi máy: tên · giai đoạn · ngày dự kiến về, quá hạn ghi "⚠ quá hạn N ngày".
   Không ghi DB, không gửi đi đâu: chỉ chép vào bộ nhớ tạm (HTML cho Teams + chữ thường).
   Không ghi NCC / giá trị (tin nằm dạng chữ rõ trên Teams — user chọn 2026-12-11).
   Chạy lúc bấm nút nên dùng chung các biến của mainSrc: DATA, DM, tr, fmtD, escH, unescH, OV_LC, openM, mBg/mTitle/mSub/mBody, quToast. */
(function(){
  const RM = window.RM = { off: new Set() };          // off = khoá nhóm editor bị bỏ tick (giữ trong phiên)
  const U = v => (typeof unescH === 'function' ? unescH(v) : String(v == null ? '' : v));
  const E = v => (typeof escH === 'function' ? escH(v) : String(v == null ? '' : v));
  const fold = s => (window.DM && DM.fold ? DM.fold(s) : String(s || '').toLowerCase().trim());
  const NONE = '__none';

  /* máy chưa về → [{ key, name, items:[{ name, stage, date, late }] }], nhóm theo tên A→Z, "chưa giao" cuối */
  RM.groups = rows => {
    const by = new Map();
    (rows || []).forEach(x => {
      if(!x || x.deleted_at || x.venm_tt) return;
      const a = DM.arrivalStatus(x), ed = U(x.ed_phutrach || '').trim();
      const key = ed ? fold(ed) : NONE;
      if(!by.has(key)) by.set(key, { key, name: ed, items: [] });
      by.get(key).items.push({
        name: U(x.ten || '').trim() || '—',
        stage: a.status === 'overdue' ? 'overdue' : DM.lifecycle(x),
        date: a.date, late: a.status === 'overdue' ? -a.daysleft : 0 });
    });
    const out = [...by.values()];
    out.forEach(g => g.items.sort((p, q) => (p.date || '9999') < (q.date || '9999') ? -1 : (p.date || '9999') > (q.date || '9999') ? 1 : p.name.localeCompare(q.name)));
    out.sort((p, q) => p.key === NONE ? 1 : q.key === NONE ? -1 : p.name.localeCompare(q.name, 'vi'));
    return out;
  };

  const stageTxt = it => it.stage === 'overdue'
    ? tr(`⚠ overdue ${it.late} day(s)`, `⚠ quá hạn ${it.late} ngày`) + (it.date ? tr(` (ETA ${fmtD(it.date)})`, ` (DK ${fmtD(it.date)})`) : '')
    : (OV_LC[it.stage] || it.stage) + (it.date ? tr(`, ETA ${fmtD(it.date)}`, `, DK về ${fmtD(it.date)}`) : tr(', no ETA yet', ', chưa có ngày dự kiến'));
  const gTitle = g => g.key === NONE ? tr(`❓ No editor assigned (${g.items.length} machine(s))`, `❓ Chưa giao editor (${g.items.length} máy)`)
    : `✎ ${g.name} (${g.items.length} ${tr('machine(s)', 'máy')})`;
  const appUrl = () => location.origin + location.pathname;
  const head = () => tr(`📌 Reminder: please update machine delivery progress — ${fmtD(DM.todayIso())}`,
                        `📌 Nhắc cập nhật tiến độ máy — ${fmtD(DM.todayIso())}`);
  const foot = () => tr('👉 Update in the app: ', '👉 Cập nhật trên app: ');

  /* tin nhắn: { text, html } từ các nhóm đang tick */
  RM.message = groups => {
    const on = groups.filter(g => !RM.off.has(g.key));
    const text = [head(), '', ...on.flatMap(g => [gTitle(g), ...g.items.map(it => ` • ${it.name} — ${stageTxt(it)}`), '']), foot() + appUrl()].join('\n');
    const html = `<p><b>${E(head())}</b></p>` + on.map(g => `<p><b>${E(gTitle(g))}</b></p><ul>${g.items.map(it =>
      `<li>${E(it.name)} — ${it.stage === 'overdue' ? `<b>${E(stageTxt(it))}</b>` : E(stageTxt(it))}</li>`).join('')}</ul>`).join('')
      + `<p>${E(foot())}<a href="${E(appUrl())}">${E(appUrl())}</a></p>`;
    return { text, html, n: on.reduce((s, g) => s + g.items.length, 0), g: on.length };
  };

  let G = [];
  const draw = () => {
    const m = RM.message(G), pv = document.getElementById('rmPrev'), st = document.getElementById('rmStat'), cp = document.getElementById('rmCopy');
    if(pv) pv.innerHTML = m.html;
    if(st) st.textContent = tr(`${m.n} machine(s) · ${m.g} group(s)`, `${m.n} máy · ${m.g} nhóm`);
    if(cp) cp.disabled = !m.n;
  };
  RM.tick = (key, on) => { if(on) RM.off.delete(key); else RM.off.add(key); draw(); };
  RM.all = on => { G.forEach(g => on ? RM.off.delete(g.key) : RM.off.add(g.key));
    document.querySelectorAll('#rmList input[type=checkbox]').forEach(c => { c.checked = !!on; }); draw(); };

  RM.copy = async () => {
    const m = RM.message(G); if(!m.n) return;
    let ok = false;
    try{
      if(navigator.clipboard && window.ClipboardItem){
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([m.html], { type: 'text/html' }),
                                                             'text/plain': new Blob([m.text], { type: 'text/plain' }) })]);
        ok = true;
      }
    }catch(e){}
    if(!ok) try{ await navigator.clipboard.writeText(m.text); ok = true; }catch(e){}
    if(!ok) try{
      const ta = document.createElement('textarea'); ta.value = m.text; ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove();
    }catch(e){}
    RM.last = m;
    quToast(ok ? tr('📋 Copied — paste it into the Teams group (Ctrl+V)', '📋 Đã sao chép — dán vào nhóm Teams (Ctrl+V)')
               : tr('⚠ Could not copy — select the preview and copy it by hand', '⚠ Không sao chép được — hãy bôi đen phần xem trước rồi tự chép'));
  };

  window.rmOpen = () => {
    if(window.__role !== 'admin') return;
    G = RM.groups(typeof DATA !== 'undefined' ? DATA : []);
    mTitle.textContent = tr('📣 Remind editors to update', '📣 Nhắc editor cập nhật tiến độ');
    mSub.textContent = tr('Machines not yet arrived at the plant, grouped by editor in charge. Copy, then paste into the Teams group.',
                          'Máy chưa về nhà máy, gom theo Editor phụ trách. Sao chép rồi dán vào nhóm Teams.');
    mBody.innerHTML = !G.length ? `<div class="dm-empty">${tr('✅ Every machine has arrived — nothing to remind.', '✅ Mọi máy đã về — không có gì cần nhắc.')}</div>`
      : `<div class="rm-wrap">
        <div class="rm-side">
          <div class="rm-bar"><b>${tr('Include', 'Gửi cho')}</b>
            <button type="button" class="nbtn2 ghost" onclick="RM.all(true)">☑ ${tr('All', 'Chọn hết')}</button>
            <button type="button" class="nbtn2 ghost" onclick="RM.all(false)">☐ ${tr('None', 'Bỏ hết')}</button></div>
          <div id="rmList" class="rm-list">${G.map(g => `<label><input type="checkbox" data-k="${E(g.key)}" ${RM.off.has(g.key) ? '' : 'checked'}
              onchange="RM.tick(this.dataset.k, this.checked)"> <span>${E(g.key === NONE ? tr('No editor assigned', 'Chưa giao editor') : g.name)}</span>
              <small>${g.items.length}${g.items.some(i => i.late) ? ` · ⚠ ${g.items.filter(i => i.late).length}` : ''}</small></label>`).join('')}</div>
        </div>
        <div class="rm-main"><div class="rm-bar"><b>${tr('Preview', 'Xem trước')}</b> <span id="rmStat" class="muted"></span></div>
          <div id="rmPrev" class="rm-prev"></div></div>
      </div>
      <div class="add-actions"><button type="button" class="nbtn2" id="rmCopy" onclick="RM.copy()">📋 ${tr('Copy message', 'Sao chép tin nhắn')}</button></div>`;
    openM(true);
    if(G.length) draw();
  };
})();
