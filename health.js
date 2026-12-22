/* =====================================================================
   health.js — 📈 Phân tích › Sức khoẻ tiến độ (window.HP) — CHỈ ĐỌC, không ghi DB
   Spec: docs/superpowers/specs/2026-12-22-pm-analytics-design.md (repo dự phòng), mục 5.1.
   Hàng nút con #anSub trong #p2: Cơ cấu (trang Phân tích cũ, giữ nguyên) | Sức khoẻ tiến độ (#anHealth).
   Số liệu: metrics.js — DM.health / DM.rag / DM.CFG.health (thẻ RAG), DM.scurve (đường S), DM.ctrl (control chart).
   Dùng globals của mainSrc lúc gọi: DATA, tr, dS, dmN, ovEsc, tyT, showMachines, showDetail, ecOf, ecTip, cssv, VZ.
   Lịch sử dự báo: milestone_forecast_history qua window.__sb (test: window.HP_HIST); không đọc được → HP.hist = null.
   ===================================================================== */
(function(){
  const SKEY = 'tdmv_an_view';
  const $ = id => document.getElementById(id);
  const HP = { mode: null, hist: undefined, ctrlWin: 12, charts: {} };
  const RAGC = { g: 'var(--green)', a: 'var(--st-warn)', r: 'var(--red)', na: 'var(--muted)' };
  const on = () => { const p = $('p2'); return !!p && p.classList.contains('hp-on'); };
  const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
  const num2 = v => v == null ? '—' : Number(v).toLocaleString(typeof NUMLOC !== 'undefined' ? NUMLOC : undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amt = v => HP.mode === 'v' ? tyT(v) : dmN(v, 0) + ' ' + tr('mach.', 'máy');

  HP.loadHist = async () => {
    if (Array.isArray(window.HP_HIST)) { HP.hist = window.HP_HIST; return; }
    const sb = window.__sb;
    if (!sb) { HP.hist = null; return; }
    try {
      const { data, error } = await sb.from('milestone_forecast_history').select('machine_id,milestone,new_forecast,changed_at')
        .eq('milestone', 'arrived_site').order('changed_at');
      if (error) throw error;
      HP.hist = data || [];
    } catch (e) { HP.hist = null; }
  };

  HP.view = (v, noDraw) => {          // noDraw: HP.init — drawAnalytics vẽ ngay sau (vẽ 2 lần liền làm motion.js đọc thẻ đã bị thay)
    v = v === 'health' ? 'health' : 'mix';
    try { sessionStorage.setItem(SKEY, v); } catch (e) {}
    $('p2').classList.toggle('hp-on', v === 'health');
    $('anHealth').hidden = v !== 'health';
    $('hpModeBox').hidden = v !== 'health';
    $('anSub').querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    if (v === 'health' && !noDraw) HP.draw();
  };

  HP.init = () => {
    const sub = $('anSub'); if (!sub) return;
    sub.querySelector('[data-v=mix]').textContent = tr('Breakdown', 'Cơ cấu');
    sub.querySelector('[data-v=health]').textContent = tr('Schedule health', 'Sức khoẻ tiến độ');
    sub.querySelectorAll('[data-v]').forEach(b => b.onclick = () => HP.view(b.dataset.v));
    $('hpModeV').textContent = tr('Value', 'Giá trị'); $('hpModeN').textContent = tr('Count', 'Số máy');
    $('hpModeV').onclick = () => { HP.mode = 'v'; HP.draw(); };
    $('hpModeN').onclick = () => { HP.mode = 'n'; HP.draw(); };
    let v = 'mix'; try { v = sessionStorage.getItem(SKEY) || 'mix'; } catch (e) {}
    HP.view(v, true);
    HP.loadHist().then(() => { if (on()) HP.draw(); });
  };

  /* ---------- 5 thẻ chỉ số có đèn RAG ---------- */
  function drawKpis(H){
    const T = DM.CFG.health, el = $('hpKpis');
    const lateAvg = H.late.avg != null ? H.late.avg : (H.ontime.den ? 0 : null);   // có máy về trong 90 ngày mà không máy nào trễ = 0 ngày
    const sl = H.slips;
    const K = [
      { k: 'spi', ic: '📐', l: tr('SPI — schedule performance', 'SPI — tiến độ so kế hoạch'), v: num2(H.spi.v), rag: DM.rag(H.spi.v, T.spi, true),
        n: H.spi.pv ? `${amt(H.spi.ev)} / ${amt(H.spi.pv)} ${tr('planned to date', 'kế hoạch tới hôm nay')}` : tr('No machine due by plan yet', 'Chưa có máy nào tới hạn KH'),
        w: H.spi.v != null && H.spi.v < T.spi[0] ? tr(`⚠ ${pct(1 - H.spi.v)} behind plan`, `⚠ chậm ${pct(1 - H.spi.v)} so kế hoạch`) : '',
        rows: H.spi.rows, t: tr('Due by plan, not yet arrived', 'Tới hạn KH mà chưa về') },
      { k: 'ontime', ic: '🎯', l: tr('On time (90 days)', 'Đúng hạn (90 ngày)'), v: pct(H.ontime.rate), rag: DM.rag(H.ontime.rate, T.ontime, true),
        n: `${H.ontime.num} / ${H.ontime.den} ${tr('arrived on time', 'máy về đúng hạn')}`,
        w: H.ontime.rate != null && H.ontime.rate < T.ontime[0] ? tr(`⚠ below the ${pct(T.ontime[0])} target`, `⚠ dưới mục tiêu ${pct(T.ontime[0])}`) : '',
        rows: H.ontime.rows, t: tr('Arrived in the last 90 days', 'Máy về trong 90 ngày') },
      { k: 'late', ic: '⏱', l: tr('Average delay (90 days)', 'Trễ trung bình (90 ngày)'), v: lateAvg == null ? '—' : dmN(lateAvg, 1) + ' ' + tr('d', 'ngày'),
        rag: DM.rag(lateAvg, T.late, false), n: `${H.late.n} ${tr('machines arrived late', 'máy về trễ')}`,
        w: lateAvg != null && lateAvg > T.late[0] ? tr(`⚠ over ${T.late[0]} days`, `⚠ quá ${T.late[0]} ngày`) : '',
        rows: H.late.rows, t: tr('Arrived late in the last 90 days', 'Máy về trễ trong 90 ngày') },
      { k: 'risk', ic: '🚩', l: tr('At risk of delay', 'Máy có nguy cơ trễ'), v: H.risk.pct == null ? '—' : String(H.risk.n), rag: DM.rag(H.risk.pct, T.risk, false),
        n: H.risk.den ? `${pct(H.risk.pct)} ${tr('of machines not yet arrived', 'số máy chưa về')} (${H.risk.den})` : tr('No machine waiting', 'Không còn máy chờ về'),
        w: H.risk.pct != null && H.risk.pct > T.risk[0] ? tr('⚠ forecast later than plan / overdue', '⚠ dự kiến muộn hơn KH / quá hạn') : '',
        rows: H.risk.rows, t: tr('At risk of delay', 'Máy có nguy cơ trễ') },
      { k: 'slips', ic: '↪', l: tr('Forecast slips (30 days)', 'Lùi ngày dự kiến (30 ngày)'), v: sl ? String(sl.n) : '—', rag: sl ? DM.rag(sl.n, T.slips, false) : null,
        n: sl ? tr('machines whose expected arrival moved later', 'máy bị lùi ngày về dự kiến') : tr('Forecast history not available', 'Không đọc được lịch sử dự báo'),
        w: sl && sl.n > T.slips[0] ? tr('⚠ suppliers keep pushing dates', '⚠ NCC liên tục lùi ngày') : '',
        rows: sl ? sl.rows : [], t: tr('Expected arrival moved later (30 days)', 'Lùi ngày về dự kiến (30 ngày)') }
    ];
    el.innerHTML = K.map((c, i) => { const r = c.rag || 'na';
      return `<div class="kpi hp-kpi" data-k="${c.k}" data-rag="${r}" data-i="${i}" style="--accent:${RAGC[r]}"><span class="ic">${c.ic}</span>`
        + `<div class="lbl"><i class="hp-dot"></i>${ovEsc(c.l)}</div><div class="val">${ovEsc(c.v)}</div>`
        + `<div class="note" title="${ovEsc(c.n)}">${ovEsc(c.n)}</div>${c.w ? `<div class="note hp-warn">${ovEsc(c.w)}</div>` : ''}</div>`; }).join('');
    el.querySelectorAll('.kpi').forEach(k => { const c = K[+k.dataset.i]; k.onclick = () => showMachines(c.ic + ' ' + c.t, c.rows); });
  }

  const mLbl = m => m.slice(5, 7) + '/' + m.slice(2, 4);
  const fmtD = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
  /* ô biểu đồ: có chỗ → ECharts; không đủ dữ liệu → .dm-hint (gỡ instance cũ) */
  function chartIn(key, el, hint){
    const old = echarts.getInstanceByDom(el);
    if (hint) { if (old) old.dispose(); HP.charts[key] = null; el.innerHTML = `<div class="dm-hint">${ovEsc(hint)}</div>`; return null; }
    if (!old) el.innerHTML = '';
    const ch = HP.charts[key] = ecOf(el); ch.resize(); return ch;   // đổi cỡ cửa sổ lúc đang ở Cơ cấu: vẽ lại theo khung hiện tại
  }
  const axBase = A => ({ axisLabel: { color: A.text, fontSize: 11 }, axisLine: { lineStyle: { color: A.line } }, splitLine: { lineStyle: { color: A.split, type: 'dashed' } } });

  /* ---------- Đường S: Kế hoạch / Thực tế / Dự báo luỹ kế + cột SPI tháng ---------- */
  function drawS(){
    $('hpST').textContent = tr('S-curve — plan vs actual', 'Đường S — kế hoạch so với thực tế');
    $('hpSS').textContent = HP.mode === 'v' ? tr(' cumulative value', ' giá trị luỹ kế') : tr(' cumulative machines', ' số máy luỹ kế');
    const S = DM.scurve(DATA, { mode: HP.mode }), A = VZ.axis();
    const nt = [];
    if (S.noPlan) nt.push(`${S.noPlan} ${tr('machines without a planned date', 'máy thiếu ngày KH')}`);
    if (S.overdue) nt.push(`${S.overdue} ${tr('overdue, not confirmed (not in forecast)', 'máy quá hạn chưa xác nhận (không trong dự báo)')}`);
    $('hpSN').textContent = nt.join(' · ');
    const ch = chartIn('s', $('hpS'), S.months.length ? null : tr('No machine has a planned arrival date yet — add one in ✏️ Edit', 'Chưa có máy nào có ngày về KH — nhập ở ✏️ Sửa'));
    if (!ch) return;
    const red = cssv('--red'), blue = VZ.one(), mut = A.text;
    const yv = v => HP.mode === 'v' ? tyT(v) : dmN(v, 0);
    ch.setOption({
      animationDuration: 600, grid: { left: 8, right: 8, top: 34, bottom: 6, containLabel: true },
      tooltip: Object.assign(ecTip(), { trigger: 'axis', valueFormatter: null,
        formatter: ps => { const i = ps[0].dataIndex; return `<b>${mLbl(S.months[i])}</b><br>` + ps.filter(p => p.value != null)
          .map(p => `${p.marker}${ovEsc(p.seriesName)}: <b>${p.seriesIndex === 3 ? num2(p.value) : ovEsc(yv(p.value))}</b>`).join('<br>'); } }),
      legend: { top: 0, textStyle: { color: A.text, fontSize: 11 }, itemWidth: 14, itemHeight: 8 },
      xAxis: Object.assign(axBase(A), { type: 'category', data: S.months, axisLabel: { color: A.text, fontSize: 11, formatter: mLbl }, splitLine: { show: false } }),
      yAxis: [Object.assign(axBase(A), { type: 'value', axisLabel: { color: A.text, fontSize: 11, formatter: yv } }),
        Object.assign(axBase(A), { type: 'value', min: 0, max: v => Math.max(1.2, Math.ceil(v.max * 10) / 10), splitLine: { show: false },
          axisLabel: { color: A.text, fontSize: 11, formatter: v => num2(v) } })],
      series: [
        { name: tr('Plan', 'Kế hoạch'), type: 'line', data: S.pv, symbol: 'none', lineStyle: { width: 2, color: mut }, itemStyle: { color: mut } },
        { name: tr('Actual', 'Thực tế'), type: 'line', data: S.ev, symbol: 'circle', symbolSize: 5, lineStyle: { width: 3.5, color: blue }, itemStyle: { color: blue } },
        { name: tr('Forecast', 'Dự báo'), type: 'line', data: S.fc, symbol: 'none', lineStyle: { width: 2.5, type: 'dashed', color: blue }, itemStyle: { color: blue } },
        { name: 'SPI', type: 'bar', yAxisIndex: 1, data: S.spi, barMaxWidth: 14, itemStyle: { color: cssv('--st-warn'), opacity: .45 },
          markLine: { symbol: 'none', silent: true, label: { formatter: 'SPI = 1', position: 'insideStartTop', color: mut, fontSize: 10 }, lineStyle: { color: red, type: 'dotted' }, data: [{ yAxis: 1 }] } }
      ]
    }, true);
    ch.off('click');
    ch.on('click', p => { const i = p.dataIndex; if (i == null) return;
      showMachines('📈 ' + mLbl(S.months[i]) + ' — ' + tr('planned / arrived this month', 'KH / về trong tháng'), [...new Set([...S.due[i], ...S.arr[i]])]); });
  }

  /* ---------- Control chart ngày trễ: ±3σ, mốc 0 / +7 / +14, quy tắc 7 điểm ---------- */
  function drawC(){
    $('hpCT').textContent = tr('Delay control chart', 'Biểu đồ kiểm soát ngày trễ');
    $('hpCS').textContent = tr(' days late per arrived machine', ' số ngày trễ từng máy đã về');
    $('hpCw12').textContent = tr('12 months', '12 tháng'); $('hpCwAll').textContent = tr('All', 'Tất cả');
    $('hpCw12').classList.toggle('on', HP.ctrlWin === 12); $('hpCwAll').classList.toggle('on', HP.ctrlWin == null);
    $('hpCw12').onclick = () => { HP.ctrlWin = 12; drawC(); };
    $('hpCwAll').onclick = () => { HP.ctrlWin = null; drawC(); };
    const C = DM.ctrl(DATA, { months: HP.ctrlWin }), A = VZ.axis(), run = $('hpRun');
    const ch = chartIn('c', $('hpC'), C.few ? tr('Need at least 8 arrived machines with a planned date', 'Cần ít nhất 8 máy đã về có ngày KH') : null);
    const KN = { above: tr('above the average', 'trên trung bình'), below: tr('below the average', 'dưới trung bình'), up: tr('rising', 'tăng dần'), down: tr('falling', 'giảm dần') };
    run.textContent = !ch || !C.runs.length ? '' : '⚠ ' + C.runs.map(r => `${r.to - r.from + 1} ${tr('machines in a row', 'máy liên tiếp')} ${KN[r.kind]}`).join(' · ')
      + tr(' — the process has a trend, not random', ' — quá trình có xu hướng, không ngẫu nhiên');
    if (!ch) return;
    const red = cssv('--red'), one = VZ.one(), warn = cssv('--st-warn'), mut = A.text;
    const ln = (y, name, color, type) => ({ yAxis: y, name, lineStyle: { color, type }, label: { formatter: name, color, fontSize: 10, position: 'insideEndTop' } });
    ch.setOption({
      animationDuration: 600, grid: { left: 8, right: 8, top: 14, bottom: 6, containLabel: true },
      tooltip: Object.assign(ecTip(), { trigger: 'item', formatter: p => { const q = C.pts[p.dataIndex]; if (!q) return '';
        return `<b>${ovEsc(unescH(q.x.ten))}</b><br>${tr('Arrived', 'Về NM')} ${fmtD(q.d)}<br>${tr('Delay', 'Trễ')}: <b>${q.y} ${tr('d', 'ngày')}</b>`; } }),
      xAxis: Object.assign(axBase(A), { type: 'category', data: C.pts.map(q => fmtD(q.d).slice(0, 6) + q.d.slice(2, 4)), boundaryGap: true, splitLine: { show: false },
        axisLine: { onZero: false, lineStyle: { color: A.line } }, axisTick: { show: false } }),
      yAxis: Object.assign(axBase(A), { type: 'value', name: tr('days', 'ngày'), nameTextStyle: { color: A.text, fontSize: 10 },
        min: v => Math.floor(Math.min(v.min, C.lcl, 0) - 2), max: v => Math.ceil(Math.max(v.max, C.ucl, 14) + 2) }),
      series: [{ type: 'scatter', symbolSize: 9, cursor: 'pointer',
        data: C.pts.map((q, i) => ({ value: [i, q.y], itemStyle: { color: C.out.includes(i) ? red : one } })),
        markLine: { symbol: 'none', silent: true, data: [
          ln(+C.mean.toFixed(1), tr('mean', 'TB') + ' ' + dmN(C.mean, 1), mut, 'solid'),
          ln(+C.ucl.toFixed(1), 'UCL ' + dmN(C.ucl, 1), red, 'dashed'), ln(+C.lcl.toFixed(1), 'LCL ' + dmN(C.lcl, 1), red, 'dashed'),
          ln(0, '0', A.line, 'solid'), ln(7, '+7', warn, 'dotted'), ln(14, '+14', red, 'dotted')] },
        markArea: { silent: true, itemStyle: { color: warn, opacity: .12 }, data: C.runs.map(r => [{ xAxis: r.from }, { xAxis: r.to }]) } }]
    }, true);
    ch.off('click');
    ch.on('click', p => { const q = C.pts[p.dataIndex]; if (q) showDetail(DATA.indexOf(q.x)); });
  }
  window.addEventListener('resize', () => { if (!on()) return; Object.values(HP.charts).forEach(c => c && !c.isDisposed() && c.resize()); });

  HP.draw = () => {
    if (!on() || typeof DATA === 'undefined') return;
    const canV = dS('value');
    if (!canV) HP.mode = 'n'; else if (!HP.mode) HP.mode = 'v';
    $('hpModeV').hidden = !canV;
    $('hpModeV').classList.toggle('on', HP.mode === 'v'); $('hpModeN').classList.toggle('on', HP.mode === 'n');
    const H = DM.health(DATA, { mode: HP.mode, hist: HP.hist || null });
    drawKpis(H); drawS(); drawC();
  };

  window.HP = HP;
})();
