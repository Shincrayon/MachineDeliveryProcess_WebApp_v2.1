/* =====================================================================
   health.js — 📈 Phân tích › Sức khoẻ tiến độ (window.HP) — CHỈ ĐỌC, không ghi DB
   Spec: docs/superpowers/specs/2026-12-22-pm-analytics-design.md (repo dự phòng), mục 5.1.
   Hàng nút con #anSub trong #p2 (đợt 2): Sức khoẻ tiến độ (#anHealth, mặc định) | Phân tích chênh lệch (#anVar) | Cơ cấu (trang cũ, giữ nguyên).
   Phân tích chênh lệch: DM.variance / DM.tornado / DM.hist — Pareto theo khâu, phân bố ngày trễ, tornado theo NCC / xuất xứ / hình thức mua / nơi lắp đặt.
   Số liệu: metrics.js — DM.health / DM.rag / DM.CFG.health (thẻ RAG), DM.scurve (đường S), DM.ctrl (control chart).
   Dùng globals của mainSrc lúc gọi: DATA, tr, dS, dmN, ovEsc, tyT, showMachines, showDetail, ecOf, ecTip, cssv, VZ.
   Lịch sử dự báo: milestone_forecast_history qua window.__sb (test: window.HP_HIST); không đọc được → HP.hist = null.
   ===================================================================== */
(function(){
  const SKEY = 'tdmv_an_view';
  const $ = id => document.getElementById(id);
  const HP = { mode: null, hist: undefined, ctrlWin: 12, charts: {}, v: 'health', dim: 'ncc' };
  const VIEWS = ['health', 'var', 'risk', 'mix'];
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
    v = VIEWS.includes(v) ? v : 'health';
    HP.v = v;
    try { sessionStorage.setItem(SKEY, v); } catch (e) {}
    $('p2').classList.toggle('hp-on', v !== 'mix');
    $('anHealth').hidden = v !== 'health';
    $('anVar').hidden = v !== 'var';
    $('anRisk').hidden = v !== 'risk';
    $('hpModeBox').hidden = v !== 'health' && v !== 'risk';
    $('anSub').querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    if (v !== 'mix' && !noDraw) HP.draw();
  };

  HP.init = () => {
    const sub = $('anSub'); if (!sub) return;
    sub.querySelector('[data-v=health]').textContent = tr('Schedule health', 'Sức khoẻ tiến độ');
    sub.querySelector('[data-v=var]').textContent = tr('Variance analysis', 'Phân tích chênh lệch');
    sub.querySelector('[data-v=risk]').textContent = tr('Risk outlook', 'Rủi ro phía trước');
    sub.querySelector('[data-v=mix]').textContent = tr('Breakdown (raw data)', 'Cơ cấu (dữ liệu gốc)');
    sub.querySelectorAll('[data-v]').forEach(b => b.onclick = () => HP.view(b.dataset.v));
    $('hpModeV').textContent = tr('Value', 'Giá trị'); $('hpModeN').textContent = tr('Count', 'Số máy');
    $('hpModeV').onclick = () => { HP.mode = 'v'; HP.draw(); };
    $('hpModeN').onclick = () => { HP.mode = 'n'; HP.draw(); };
    let v = 'health'; try { v = sessionStorage.getItem(SKEY) || 'health'; } catch (e) {}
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
  /* ---------- 📊 Phân tích chênh lệch: Pareto theo khâu · phân bố ngày trễ · tornado theo nhóm ---------- */
  const SN = () => ({ mfg: tr('Manufacturing', 'Chế tạo'), ship: tr('Shipping', 'Vận chuyển'), clear: tr('Customs clearance', 'Lãnh máy'), none: tr('Not split', 'Không tách được') });
  const dd = v => dmN(v, 0) + ' ' + tr('d', 'ngày');
  function drawVar(){
    const sn = SN(), A = VZ.axis(), red = cssv('--red'), green = cssv('--green'), one = VZ.one();
    $('hvPT').textContent = tr('Where the delay comes from', 'Trễ ở khâu nào'); $('hvPS').textContent = tr(' Pareto of late days by stage', ' Pareto tổng ngày trễ theo khâu');
    $('hvHT').textContent = tr('Delay distribution', 'Phân bố ngày trễ'); $('hvHS').textContent = tr(' machines per 7-day band', ' số máy theo từng khoảng 7 ngày');
    $('hvTT').textContent = tr('Late vs early by group', 'Trễ / sớm theo nhóm'); $('hvTS').textContent = tr(' total days · top 10 by delay', ' tổng số ngày · 10 nhóm trễ nhất');
    const D = [['ncc', dS('supplier'), tr('Supplier', 'NCC')], ['xuatxu', dS('origin'), tr('Origin', 'Xuất xứ')],
      ['hinh_thuc_mua', dS('purchase'), tr('Purchase type', 'Hình thức mua')], ['noilapdat', true, tr('Site', 'Nơi lắp đặt')]];
    if (!D.some(d => d[0] === HP.dim && d[1])) HP.dim = D.find(d => d[1])[0];
    D.forEach(([k, ok, l]) => { const b = $('hvDim').querySelector(`[data-d="${k}"]`); b.textContent = l; b.hidden = !ok;
      b.classList.toggle('on', k === HP.dim); b.onclick = () => { HP.dim = k; drawVar(); }; });
    const canD = dS('dates'), V = DM.variance(canD ? DATA : []);
    const none = !canD ? tr('You do not have permission to see the progress dates', 'Bạn không có quyền xem các ngày tiến độ')
      : !V.pts.length ? tr('No arrived machine with a planned date yet', 'Chưa có máy nào đã về có ngày KH') : null;
    const nt = [];
    if (V.pts.length) nt.push(`${V.pts.length} ${tr('arrived machines analysed', 'máy đã về được phân tích')}`);
    if (V.noPlan) nt.push(`${V.noPlan} ${tr('machines without a planned date', 'máy thiếu ngày KH')}`);
    if (V.unsplit) nt.push(`${V.unsplit} ${tr('missing ex-works / port date (not split)', 'máy thiếu ngày xuất xưởng / cập cảng (không tách được)')}`);
    $('hvPN').textContent = nt.join(' · ');
    const grid = { left: 8, right: 8, top: 26, bottom: 6, containLabel: true };
    // Pareto
    const P = V.pareto, pc = chartIn('p', $('hvP'), none || (P.length ? null : tr('No arrived machine was late', 'Chưa có máy nào về trễ')));
    if (pc) {
      pc.setOption({ animationDuration: 600, grid,
        tooltip: Object.assign(ecTip(), { trigger: 'axis', formatter: ps => { const q = P[ps[0].dataIndex];
          return `<b>${ovEsc(sn[q.k])}</b><br>${tr('Late days', 'Ngày trễ')}: <b>${dd(q.days)}</b> · ${q.n} ${tr('machines', 'máy')}<br>${tr('Cumulative', 'Luỹ kế')}: <b>${Math.round(q.cum * 100)}%</b>`; } }),
        xAxis: Object.assign(axBase(A), { type: 'category', data: P.map(q => sn[q.k]), splitLine: { show: false } }),
        yAxis: [Object.assign(axBase(A), { type: 'value', name: tr('days', 'ngày'), nameTextStyle: { color: A.text, fontSize: 10 } }),
          Object.assign(axBase(A), { type: 'value', min: 0, max: 100, splitLine: { show: false }, axisLabel: { color: A.text, fontSize: 11, formatter: '{value}%' } })],
        series: [{ name: tr('Late days', 'Ngày trễ'), type: 'bar', data: P.map(q => q.days), barMaxWidth: 56, cursor: 'pointer', itemStyle: { color: red, borderRadius: [4, 4, 0, 0] },
            label: { show: true, position: 'top', color: A.text, fontSize: 11, formatter: p => dd(p.value) } },
          { name: tr('Cumulative %', '% luỹ kế'), type: 'line', yAxisIndex: 1, data: P.map(q => Math.round(q.cum * 1000) / 10), symbolSize: 6,
            lineStyle: { width: 2.5, color: one }, itemStyle: { color: one } }] }, true);
      pc.off('click');
      pc.on('click', p => { const q = P[p.dataIndex]; if (q) showMachines('📊 ' + sn[q.k] + ' — ' + tr('late at this stage', 'trễ ở khâu này'), q.rows); });
    }
    // phân bố
    const H = DM.hist(V.pts), hc = chartIn('h', $('hvH'), none);
    if (hc) {
      hc.setOption({ animationDuration: 600, grid: Object.assign({}, grid, { top: 18 }),
        tooltip: Object.assign(ecTip(), { trigger: 'axis', formatter: ps => `<b>${ovEsc(H.lbl[ps[0].dataIndex])} ${tr('days', 'ngày')}</b><br>${ps[0].value} ${tr('machines', 'máy')}` }),
        xAxis: Object.assign(axBase(A), { type: 'category', data: H.lbl, splitLine: { show: false }, axisLabel: { color: A.text, fontSize: 10, interval: 0, hideOverlap: false } }),
        yAxis: Object.assign(axBase(A), { type: 'value', minInterval: 1 }),
        series: [{ type: 'bar', cursor: 'pointer', barCategoryGap: '18%', data: H.n.map((v, i) => ({ value: v, itemStyle: { color: i <= 2 ? green : red } })),
          label: { show: true, position: 'top', color: A.text, fontSize: 10, formatter: p => p.value || '' } }] }, true);
      hc.off('click');
      hc.on('click', p => { const r = H.rows[p.dataIndex]; if (r && r.length) showMachines('📊 ' + H.lbl[p.dataIndex] + ' ' + tr('days late', 'ngày trễ'), r); });
    }
    // tornado
    const T = DM.tornado(V.pts, HP.dim), tc = chartIn('t', $('hvT'), none);
    const gName = k => k === '' ? tr('(blank)', '(trống)') : HP.dim === 'hinh_thuc_mua' && typeof PT_LBL !== 'undefined' && PT_LBL[k] ? PT_LBL[k] : unescH(k);
    if (tc) {
      tc.setOption({ animationDuration: 600, grid: Object.assign({}, grid, { top: 22, right: 16 }),
        legend: { top: 0, textStyle: { color: A.text, fontSize: 11 }, itemWidth: 14, itemHeight: 8 },
        tooltip: Object.assign(ecTip(), { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => { const g = T[ps[0].dataIndex];
          return `<b>${ovEsc(gName(g.k))}</b> · ${g.n} ${tr('machines', 'máy')}<br>${tr('Late', 'Trễ')}: <b>${dd(g.late)}</b> (${g.rowsLate.length} ${tr('machines', 'máy')})<br>`
            + `${tr('Early', 'Sớm')}: <b>${dd(g.early)}</b> (${g.rowsEarly.length} ${tr('machines', 'máy')})`; } }),
        xAxis: Object.assign(axBase(A), { type: 'value', axisLabel: { color: A.text, fontSize: 11, formatter: v => dmN(Math.abs(v), 0) } }),
        yAxis: { type: 'category', inverse: true, data: T.map(g => gName(g.k)), axisTick: { show: false }, axisLine: { lineStyle: { color: A.line } },
          axisLabel: { color: A.text, fontSize: 11, width: 130, overflow: 'truncate' } },
        series: [{ name: tr('Early (days)', 'Sớm (ngày)'), type: 'bar', stack: 't', cursor: 'pointer', data: T.map(g => -g.early), itemStyle: { color: green }, barMaxWidth: 18 },
          { name: tr('Late (days)', 'Trễ (ngày)'), type: 'bar', stack: 't', cursor: 'pointer', data: T.map(g => g.late), itemStyle: { color: red }, barMaxWidth: 18 }] }, true);
      tc.off('click');
      tc.on('click', p => { const g = T[p.dataIndex]; if (!g) return; const late = p.seriesIndex === 1;
        showMachines('📊 ' + gName(g.k) + ' — ' + (late ? tr('late', 'về trễ') : tr('early', 'về sớm')), late ? g.rowsLate : g.rowsEarly); });
    }
  }
  /* ---------- Rủi ro phía trước (đợt 3): ma trận Khả năng × Ảnh hưởng + bảng Máy cần chú ý (DM.risk) ---------- */
  function drawRisk(){
    const A = VZ.axis(), canD = dS('dates'), canS = dS('supplier'), canV = dS('value');
    const R = HP.lastRisk = DM.risk(canD ? DATA : [], { mode: HP.mode, bySup: canS });
    const LP = tr('Likelihood', 'Khả năng'), LI = tr('Impact', 'Ảnh hưởng');
    $('hrMT').textContent = tr('Risk matrix', 'Ma trận rủi ro');
    $('hrMS').textContent = HP.mode === 'v' ? tr(' likelihood × impact (value)', ' khả năng × ảnh hưởng (giá trị)')
      : tr(' likelihood × impact (days to planned arrival)', ' khả năng × ảnh hưởng (số ngày tới KH)');
    $('hrTT').textContent = tr('Machines to watch', 'Máy cần chú ý');
    $('hrTS').textContent = tr(' issues first, then risks by score · P50 / P90 = estimate from history', ' vấn đề trước, rủi ro theo điểm · P50 / P90 = ước tính theo lịch sử');
    const noD = !canD ? tr('You do not have permission to see the progress dates', 'Bạn không có quyền xem các ngày tiến độ') : null;
    const nt = [];
    if (R.issues.length) nt.push(`${R.issues.length} ${tr('issues (forecast late / overdue)', 'vấn đề (đã dự báo trễ / quá hạn)')}`);
    if (R.risks.length) nt.push(`${R.risks.length} ${tr('risks', 'rủi ro')}`);
    if (R.noPlan) nt.push(`${R.noPlan} ${tr('machines without a planned date', 'máy thiếu ngày KH')}`);
    nt.push(canS ? tr('likelihood = late rate of the supplier (≥ 3 arrived), otherwise of all machines', 'khả năng = tỷ lệ về trễ của NCC (≥ 3 máy đã về), không đủ thì của toàn bộ')
      : tr('likelihood = late rate of all machines', 'khả năng = tỷ lệ về trễ của toàn bộ máy'));
    $('hrMN').textContent = noD ? '' : nt.join(' · ');
    // ma trận 5×5 — màu ô theo điểm P×I (≥ 15 đỏ · 5–14 cam · ≤ 4 xanh), ô không có máy mờ
    const BC = { r: cssv('--red'), a: cssv('--st-warn'), g: cssv('--green') }, band = s => s >= 15 ? 'r' : s >= 5 ? 'a' : 'g';
    const mHint = noD || (!R.risks.length ? tr('No machine at risk — machines not yet arrived are already issues or have no planned date', 'Không có máy rủi ro — máy chưa về đều đã là vấn đề hoặc thiếu ngày KH')
      : R.noBase ? tr('No arrived machine yet to estimate likelihood', 'Chưa có máy đã về để ước tính khả năng') : null);
    const mc = chartIn('r', $('hrM'), mHint);
    if (mc) {
      const data = [], L5 = ['1', '2', '3', '4', '5'], panel = cssv('--panel');
      for (let p = 0; p < 5; p++) for (let i = 0; i < 5; i++) { const n = R.cells[p][i].length;
        data.push({ value: [i, p, n], itemStyle: { color: BC[band((p + 1) * (i + 1))], opacity: n ? 0.92 : 0.2, borderColor: panel, borderWidth: 3, borderRadius: 6 } }); }
      const ax = name => Object.assign(axBase(A), { type: 'category', data: L5, name, nameLocation: 'middle', nameGap: 24,
        nameTextStyle: { color: A.text, fontSize: 11 }, splitLine: { show: false }, axisTick: { show: false }, axisLine: { show: false } });
      mc.setOption({ animationDuration: 500, grid: { left: 30, right: 8, top: 6, bottom: 30, containLabel: true },   // chừa chỗ tên trục
        tooltip: Object.assign(ecTip(), { formatter: p => { const [i, pp, n] = p.value;
          return `${LP} <b>${pp + 1}</b> × ${LI} <b>${i + 1}</b> = <b>${(pp + 1) * (i + 1)}</b><br>${n} ${tr('machines', 'máy')}`; } }),
        xAxis: ax(LI), yAxis: ax(LP),
        series: [{ type: 'heatmap', data, cursor: 'pointer', label: { show: true, color: '#fff', fontSize: 15, fontWeight: 700, formatter: p => p.value[2] || '' } }] }, true);
      mc.off('click');
      mc.on('click', p => { const [i, pp] = p.value, r = R.cells[pp][i]; if (r.length) showMachines(`⚠ ${LP} ${pp + 1} · ${LI} ${i + 1}`, r); });
    }
    // bảng Máy cần chú ý: vấn đề (trễ dự kiến nhiều nhất trước) rồi rủi ro (điểm cao, P90 muộn trước)
    const el = $('hrT');
    const rows = R.issues.slice().sort((a, b) => b.slip - a.slip).map(o => Object.assign({ is: true }, o))
      .concat(R.risks.slice().sort((a, b) => ((b.score ?? -1) - (a.score ?? -1)) || String(b.p90 || '').localeCompare(String(a.p90 || ''))));
    if (noD || !rows.length) { el.innerHTML = `<div class="dm-hint">${ovEsc(noD || tr('No machine waiting to arrive', 'Không có máy nào đang chờ về'))}</div>`; return; }
    const basis = o => `${tr('late rate', 'tỷ lệ trễ')} ${o.rate == null ? '—' : Math.round(o.rate * 100) + '%'} (${o.base === 'sup' ? tr('this supplier', 'của NCC') : tr('all machines', 'toàn bộ')})`;
    const chip = o => o.is ? `<span class="hr-chip r" title="${ovEsc(tr('forecast late / overdue', 'đã dự báo trễ / quá hạn'))}">${tr('Issue', 'Vấn đề')} +${dmN(o.slip, 0)}</span>`
      : o.score == null ? '—' : `<span class="hr-chip ${o.band}" title="${ovEsc(`${LP} ${o.P} × ${LI} ${o.I} · ${basis(o)}`)}">${o.P}×${o.I} = ${o.score}</span>`;
    el.innerHTML = `<table><thead><tr><th>${tr('Machine', 'Máy')}</th>${canS ? `<th>${tr('Supplier', 'NCC')}</th>` : ''}<th>${tr('Plan', 'KH về')}</th>`
      + `<th>${tr('Forecast', 'Dự kiến')}</th><th title="${ovEsc(tr('estimate from history', 'ước tính theo lịch sử'))}">P50</th><th title="${ovEsc(tr('estimate from history', 'ước tính theo lịch sử'))}">P90</th>`
      + `<th>P × I</th>${canV ? `<th>${tr('Value', 'Giá trị')}</th>` : ''}</tr></thead><tbody>`
      + rows.map(o => `<tr class="${o.is ? 'hr-is' : ''}" data-id="${ovEsc(o.x._id)}"><td class="nm">${ovEsc(unescH(o.x.ten))}</td>`
        + (canS ? `<td class="hr-sup">${ovEsc(unescH(o.x.ncc || ''))}</td>` : '')
        + `<td>${dmD(o.x.vekh)}</td><td>${dmD(o.x.vedukienn)}</td><td>${dmD(o.p50)}</td><td>${dmD(o.p90)}</td><td>${chip(o)}</td>`
        + (canV ? `<td>${tyT(+o.x.vnd || 0)}</td>` : '') + `</tr>`).join('') + `</tbody></table>`;
    el.querySelectorAll('tbody tr').forEach((row, i) => { row.onclick = () => showDetail(DATA.indexOf(rows[i].x)); });
  }
  window.addEventListener('resize', () => { if (!on()) return; Object.values(HP.charts).forEach(c => c && !c.isDisposed() && c.resize()); });

  HP.draw = () => {
    if (!on() || typeof DATA === 'undefined') return;
    const canV = dS('value');
    if (!canV) HP.mode = 'n'; else if (!HP.mode) HP.mode = 'v';
    $('hpModeV').hidden = !canV;
    $('hpModeV').classList.toggle('on', HP.mode === 'v'); $('hpModeN').classList.toggle('on', HP.mode === 'n');
    if (HP.v === 'var') { drawVar(); return; }
    if (HP.v === 'risk') { drawRisk(); return; }
    const H = DM.health(DATA, { mode: HP.mode, hist: HP.hist || null });
    drawKpis(H); drawS(); drawC();
  };

  window.HP = HP;
})();
