/* =====================================================================
   metrics.js — mọi phép tính của dashboard Tiến độ máy về (Machine Delivery)
   Hàm thuần: nhận danh sách máy (bảng machines đã giải mã), trả số liệu.
   Không đụng DOM, không gọi Supabase → kiểm tra được độc lập, đối chiếu với SQL.

   Lớp chuyển đổi: bảng machines lưu mốc trong cột, quy về mốc chuẩn của
   delivery_milestones (dtr_machinery_schema.sql):
     contract_signed : actual = dathang
     shipped         : xuatxuong  (≤ hôm qua = actual, từ hôm nay trở đi = forecast)
     arrived_site    : planned = vekh, actual = venm_tt (Ngày máy về NM TT),
                       forecast = vedukienn khi chưa có venm_tt (kể cả khi đã qua ngày đó)
   Sau này chuyển sang delivery_milestones thì chỉ sửa DM.milestones().
   "Đã về" CHỈ KHI có venm_tt; quá ngày dự kiến mà chưa có = 'overdue' (Quá hạn – chưa xác nhận).
   Trạng thái 1 máy: DM.arrivalStatus() — mọi nơi trong app dùng chung hàm này.
   Sau khi về: DM.installStatus() — Đang lắp đặt / Đã nghiệm thu + cảnh báo chờ lắp đặt, trễ nghiệm thu.
   ===================================================================== */
(function(){
  const DAY = 86400000;
  const iso = d => d ? String(d).slice(0, 10) : null;
  const toDate = s => new Date(s + 'T00:00:00');

  const DM = {};

  /* cấu hình: APP_CONFIG.INSTALL_WAIT_DAYS (config.js) ghi đè số ngày "Đã về – chưa lắp đặt" */
  const APPC = window.APP_CONFIG || {};
  DM.CFG = { installWaitDays: +APPC.INSTALL_WAIT_DAYS > 0 ? +APPC.INSTALL_WAIT_DAYS : 30 };
  /* ngưỡng đèn 📈 Sức khoẻ tiến độ [xanh, vàng] (spec 2026-12-22-pm-analytics); APP_CONFIG.HEALTH ghi đè từng khoá */
  DM.CFG.health = Object.assign({ spi: [0.95, 0.85], ontime: [0.8, 0.6], late: [7, 14], risk: [0.10, 0.25], slips: [2, 5] },
    APPC.HEALTH && typeof APPC.HEALTH === 'object' ? APPC.HEALTH : {});
  /* trọng số cột Điểm NCC 🏅 (PMBOK X4.7, đợt 3); APP_CONFIG.SUPPLIER_W ghi đè từng khoá */
  DM.CFG.supplierW = Object.assign({ ontime: 40, late: 20, stab: 15, fcst: 15, vol: 10 },
    APPC.SUPPLIER_W && typeof APPC.SUPPLIER_W === 'object' ? APPC.SUPPLIER_W : {});

  /* hôm nay lúc 00:00 — test có thể đặt window.DM_TODAY = 'YYYY-MM-DD' */
  DM.today = () => {
    if (window.DM_TODAY) return toDate(window.DM_TODAY);
    const t = new Date(); t.setHours(0, 0, 0, 0); return t;
  };
  DM.todayIso = () => {
    const t = DM.today();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  };
  /* số ngày b - a (chuỗi ISO) */
  DM.days = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY);
  DM.addDays = (s, n) => {
    const d = toDate(s); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  /* ---------- công ty: nơi lắp đặt (chữ) -> mã công ty ---------- */
  const CO_BASE = ['DTR', 'DAL', 'DOL', 'KN', 'TDP', 'TT'];
  DM.COMPANIES = CO_BASE;
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
  DM.fold = fold;
  const CO_ALIAS = { dtr: 'DTR', duytanrecycling: 'DTR', dal: 'DAL', dailoc: 'DAL', dol: 'DOL', donglam: 'DOL',
                     kn: 'KN', khanhnga: 'KN', tdp: 'TDP', tandaiphat: 'TDP', tt: 'TT', tantao: 'TT' };
  let coAlias = CO_ALIAS;
  DM.companyCode = noilapdat => coAlias[fold(noilapdat)] || null;
  // mã nhà máy phải khớp định dạng Mã máy (XXXX-2026-001); KXD = "không xác định"
  DM.companyCodeOk = c => /^[A-Z]{2,4}$/.test(c) && c !== 'KXD';
  // danh sách cho ô Nơi lắp đặt; chưa đọc được thư viện thì dùng 6 công ty mặc định
  DM.COMPANY_LIST = DM.COMPANIES.map(code => ({ code, name: '', active: true }));
  /* nhà máy lấy từ thư viện (bảng companies). 6 công ty cũ giữ cách nhận và thứ tự; giống machine_company_code (migration 14) */
  DM.setCompanies = rows => {
    const ok = (rows || []).filter(r => DM.companyCodeOk(r.code));
    if (!ok.length) return;
    coAlias = Object.assign({}, CO_ALIAS);
    ok.forEach(r => [r.code, r.name].forEach(t => { const k = fold(t); if (k && !coAlias[k]) coAlias[k] = r.code; }));
    DM.COMPANIES = CO_BASE.concat(ok.map(r => r.code).filter(c => !CO_BASE.includes(c)).sort());
    DM.COMPANY_LIST = ok.map(r => ({ code: r.code, name: r.name || '', active: r.is_active !== false }))
      .sort((a, b) => DM.COMPANIES.indexOf(a.code) - DM.COMPANIES.indexOf(b.code));
  };

  /* ---------- mốc chuẩn của 1 máy ---------- */
  DM.MILESTONES = ['contract_signed', 'shipped', 'arrived_site'];
  DM.milestones = x => {
    const t = DM.todayIso();
    const split = d => !d ? { forecast: null, actual: null } : d < t ? { forecast: null, actual: d } : { forecast: d, actual: null };
    return [
      { milestone: 'contract_signed', planned: null, forecast: null, actual: iso(x.dathang) },
      Object.assign({ milestone: 'shipped', planned: null }, split(iso(x.xuatxuong))),
      { milestone: 'arrived_site', planned: iso(x.vekh), actual: iso(x.venm_tt), forecast: iso(x.venm_tt) ? null : iso(x.vedukienn) }
    ];
  };
  /* ---------- trạng thái ngày về NM (dùng chung: bảng, chi tiết, Cập nhật nhanh, biểu đồ, xuất dữ liệu) ----------
     arrived  có venm_tt · overdue chưa có venm_tt, ngày dự kiến < hôm nay · soon 0–15 ngày · waiting > 15 ngày
     unknown  không có ngày nào. daysleft = ngày (TT hoặc dự kiến) − hôm nay; actual = ngày đó là ngày thực tế. */
  DM.ARRIVAL = ['arrived', 'overdue', 'soon', 'waiting', 'unknown'];
  DM.arrivalStatus = x => {
    const act = iso(x && x.venm_tt), d = act || iso(x && x.vedukienn);
    if (!d) return { status: 'unknown', daysleft: null, actual: false, date: null };
    const daysleft = DM.days(DM.todayIso(), d);
    if (act) return { status: 'arrived', daysleft, actual: true, date: act };
    return { status: daysleft < 0 ? 'overdue' : daysleft <= 15 ? 'soon' : 'waiting', daysleft, actual: false, date: d };
  };
  const ms = (x, name) => DM.milestones(x).find(m => m.milestone === name);

  /* ---------- lắp đặt – nghiệm thu (sau khi về NM; migrations/20261031_09) ----------
     stage: 'in_operation' có nghiemthu_tt · 'testing' có chaythu_tt ≤ hôm nay, chưa nghiệm thu
            'installing' có lapdat_tt, hoặc chaythu_tt ở tương lai (= kế hoạch chạy thử, trialPlan), chưa nghiệm thu
            'arrived' đã về, chưa có ngày lắp đặt nào · null chưa về (venm_tt trống)
     waitInstall: đã về, chưa có ngày lắp đặt nào, quá DM.CFG.installWaitDays ngày kể từ venm_tt
     lateAccept:  có nghiemthu_kh, hôm nay > nghiemthu_kh, chưa có nghiemthu_tt (lateDays = hôm nay − KH)
     lost: có ngày lắp đặt / nghiệm thu nhưng mất venm_tt -> không tính giai đoạn, app cảnh báo.
     Số ngày (null khi thiếu ngày): waitDays = lắp đặt − về NM (chưa lắp: hôm nay − về NM, open = true),
     installDays = nghiệm thu − lắp đặt, toAcceptDays = nghiệm thu − về NM, acceptDelay = nghiệm thu TT − KH. */
  DM.INSTALL_KEYS = ['lapdat_tt', 'chaythu_tt', 'nghiemthu_tt'];
  DM.installStatus = x => {
    const t = DM.todayIso(), ve = iso(x && x.venm_tt), ld = iso(x && x.lapdat_tt), ct = iso(x && x.chaythu_tt),
          nt = iso(x && x.nghiemthu_tt), kh = iso(x && x.nghiemthu_kh);
    const o = { stage: null, trialPlan: !!(ct && ct > t), waitInstall: false, lateAccept: false, lateDays: null, lost: false,
                waitDays: null, open: false, installDays: null, toAcceptDays: null, acceptDelay: null };
    if (ld && nt) o.installDays = DM.days(ld, nt);
    if (kh && nt) o.acceptDelay = DM.days(kh, nt);
    if (!ve) { o.lost = !!(ld || ct || nt); return o; }
    o.stage = nt ? 'in_operation' : (ct && ct <= t) ? 'testing' : (ld || ct) ? 'installing' : 'arrived';
    if (ld) o.waitDays = DM.days(ve, ld);
    else if (o.stage === 'arrived') { o.waitDays = DM.days(ve, t); o.open = true; }
    if (nt) o.toAcceptDays = DM.days(ve, nt);
    o.waitInstall = o.stage === 'arrived' && o.waitDays > DM.CFG.installWaitDays;
    if (!nt && kh && kh < t) { o.lateAccept = true; o.lateDays = DM.days(kh, t); }
    return o;
  };

  /* ---------- hình thức mua (migrations/20261104_13): import / agency có khâu nhập hàng; domestic thì không ----------
     hinh_thuc_mua trống = chưa chọn (coi như có khâu nhập hàng). suggestPurchase: gợi ý theo Xuất xứ, người dùng đổi được. */
  DM.PURCHASE = ['import', 'agency', 'domestic'];
  DM.isDomestic = x => !!x && x.hinh_thuc_mua === 'domestic';
  DM.suggestPurchase = xuatxu => { const f = fold(xuatxu); return !f ? '' : (f === 'vietnam' || f === 'vn') ? 'domestic' : 'import'; };
  /* đọc chữ trong file Excel: 'Qua đại lý' / 'Agency' ... -> mã; không nhận ra -> '' (giữ giá trị đang có) */
  DM.purchaseCode = v => { const f = fold(v);
    return /(import|nhapkhau)/.test(f) ? 'import' : /(agency|daily)/.test(f) ? 'agency' : /^(domestic|trongnuoc)/.test(f) ? 'domestic' : ''; };
  /* máy có khâu nhập hàng, chưa về NM mà TG đi tàu / lãnh máy (TT, trống thì KH) = 0 -> ngày về đang bị tính thiếu.
     Đã cập cảng thì đi tàu không còn quan trọng. */
  DM.missingTransit = x => !!x && (x.hinh_thuc_mua === 'import' || x.hinh_thuc_mua === 'agency') && !iso(x.venm_tt)
    && ((!iso(x.capcang_tt) && !(Number(x.ditautt) || Number(x.ditaukh))) || !(Number(x.lanhtt) || Number(x.lanhkh)));

  /* ---------- thanh mốc trong chi tiết máy: đặt hàng → xuất xưởng → cập cảng → về NM → lắp đặt → nghiệm thu ----------
     done = có ngày thực tế (xuất xưởng: ngày đã qua); lắp đặt / nghiệm thu chỉ tính khi đã về NM (như installStatus).
     reached = chỉ số mốc xa nhất đã đạt (-1 = chưa mốc nào); mốc trước đó mà trống = skip (thiếu ngày, không chặn thanh).
     warn = mốc về NM khi máy quá ngày dự kiến mà chưa xác nhận về. date = ngày thực tế, hoặc ngày dự kiến khi chưa đạt.
     Máy Trong nước: không có mốc cập cảng (trừ khi đã lỡ nhập ngày cập cảng). */
  DM.TRACK = ['ordered', 'shipped', 'port', 'arrived', 'installing', 'testing', 'commissioned'];
  DM.track = x => {
    const m = DM.milestones(x), ve = m[2].actual;
    const ct = iso(x.chaythu_tt), ctDone = ct && ct <= DM.todayIso() ? ct : null;   // chạy thử ở tương lai = kế hoạch
    const act = [m[0].actual, m[1].actual, iso(x.capcang_tt), ve,
                 ve ? (iso(x.lapdat_tt) || ctDone) : null, ve ? ctDone : null, ve ? iso(x.nghiemthu_tt) : null];
    const fc = [null, m[1].forecast, null, m[2].forecast, null, ctDone ? null : ct, iso(x.nghiemthu_kh)];
    const reached = act.reduce((r, d, i) => d ? i : r, -1);
    const overdue = DM.arrivalStatus(x).status === 'overdue';
    const steps = DM.TRACK.map((key, i) => ({ key, done: !!act[i], actual: !!act[i], date: act[i] || fc[i] || null,
      skip: !act[i] && i < reached, warn: i === 3 && overdue }));
    if (DM.isDomestic(x) && !act[2]) { steps.splice(2, 1); return { reached: reached > 2 ? reached - 1 : reached, steps }; }
    return { reached, steps };
  };

  /* ---------- trạng thái vòng đời suy từ ngày ---------- */
  DM.LIFECYCLE = ['planned', 'manufacturing', 'shipping', 'arrived', 'installing', 'testing', 'in_operation'];
  DM.AFTER_ARRIVAL = ['arrived', 'installing', 'testing', 'in_operation'];
  DM.lifecycle = x => {
    const m = DM.milestones(x);
    if (m[2].actual) return DM.installStatus(x).stage;
    if (m[1].actual) return 'shipping';
    if (m[0].actual) return 'manufacturing';
    return 'planned';
  };
  /* giai đoạn để hiển thị (phễu, bộ lọc trạng thái): như lifecycle, nhưng máy quá ngày dự kiến mà chưa xác nhận
     về là 'overdue' — không để máy quá hạn 600 ngày nằm ở "đang chế tạo" / "đang vận chuyển" */
  DM.STAGES = ['planned', 'manufacturing', 'shipping', 'overdue', 'arrived', 'installing', 'testing', 'in_operation'];
  DM.stage = x => DM.arrivalStatus(x).status === 'overdue' ? 'overdue' : DM.lifecycle(x);

  /* ---------- trễ ----------
     Mốc chưa xong có ngày kế hoạch: trễ = (dự kiến, hoặc hôm nay nếu chưa có dự kiến) − kế hoạch.
     Ngày về NM đã qua mà chưa xác nhận (unconfirmed): luôn tính là trễ, số ngày = hôm nay − kế hoạch (tối thiểu 0;
     thiếu kế hoạch thì 0) — máy kẹt cảng không ai cập nhật không được "biến mất" khỏi nhóm trễ.
     Trả mốc trễ nhiều nhất, hoặc null nếu không trễ. Mốc thiếu planned_date (và không quá hạn) thì không đánh giá. */
  DM.delay = x => {
    const t = DM.todayIso();
    let worst = null;
    DM.milestones(x).forEach(m => {
      if (m.actual) return;
      const unconfirmed = m.milestone === 'arrived_site' && !!m.forecast && m.forecast < t;
      if (!m.planned && !unconfirmed) return;
      const days = unconfirmed ? (m.planned ? Math.max(0, DM.days(m.planned, t)) : 0) : DM.days(m.planned, m.forecast || t);
      if ((days > 0 || unconfirmed) && (!worst || days > worst.days || (days === worst.days && unconfirmed)))
        worst = { milestone: m.milestone, planned: m.planned, forecast: m.forecast, days, overdue: !m.forecast || unconfirmed, unconfirmed };
    });
    return worst;
  };
  /* màu trạng thái: đúng hạn = ok · trễ ≤ 14 ngày = warn · trễ > 14 ngày = bad · đã về = done */
  DM.severity = x => {
    if (DM.AFTER_ARRIVAL.includes(DM.lifecycle(x))) return 'done';
    const d = DM.delay(x);
    return !d ? 'ok' : d.days <= 14 ? 'warn' : 'bad';
  };

  /* ---------- bộ lọc chung ----------
     f = { co, sup, st, m, y }: mã công ty, NCC, trạng thái (giai đoạn DM.stage, 'delayed' hoặc cảnh báo lắp đặt
     'wait_install' / 'late_accept' — DM.matchStatus), tháng '01'..'12', năm 'YYYY'.
     Tháng/năm lọc theo ngày về NM (vedukienn); chọn được nhiều, nối bằng dấu phẩy: m='03,04', y='2025,2026'
     = mọi tổ hợp tháng × năm (3/2025, 4/2025, 3/2026, 4/2026); '' = tất cả. */
  DM.FILTER_KEYS = ['co', 'sup', 'st', 'm', 'y'];
  DM.inPeriod = (d, m, y) => {
    if (!m && !y) return true;
    d = iso(d); if (!d) return false;
    return (!y || String(y).split(',').includes(d.slice(0, 4))) && (!m || String(m).split(',').includes(d.slice(5, 7)));
  };
  DM.filter = (rows, f) => rows.filter(x => {
    if (f.co && DM.companyCode(x.noilapdat) !== f.co) return false;
    if (f.sup && (x.ncc || '') !== f.sup) return false;
    if (f.st && !DM.matchStatus(x, f.st)) return false;
    return DM.inPeriod(x.vedukienn, f.m, f.y);
  });
  DM.ALERTS = ['wait_install', 'late_accept'];
  DM.matchStatus = (x, st) => st === 'delayed' ? !!DM.delay(x)
    : st === 'wait_install' ? DM.installStatus(x).waitInstall
    : st === 'late_accept' ? DM.installStatus(x).lateAccept
    : DM.stage(x) === st;
  /* NCC trong URL: mã băm FNV-1a của tên (tên NCC được mã hoá nên không đưa nguyên văn lên URL) */
  DM.supKey = name => {
    let h = 0x811c9dc5;
    for (const ch of String(name)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  };
  /* Tháng/năm: không có trên URL = mặc định tháng & năm hiện tại (do trang quyết định);
     "tất cả" ghi rõ là m=all / y=all để link gửi đi giữ đúng góc nhìn. periodInUrl cho biết URL có ghi tháng/năm. */
  DM.parseQuery = search => {
    const q = new URLSearchParams(search || ''), f = {};
    DM.FILTER_KEYS.forEach(k => { const v = q.get(k) || ''; f[k] = v === 'all' ? '' : v; });
    Object.defineProperty(f, 'periodInUrl', { value: q.has('m') || q.has('y'), enumerable: false });
    return f;
  };
  DM.toQuery = f => {
    const q = new URLSearchParams();
    DM.FILTER_KEYS.forEach(k => { if (f[k]) q.set(k, f[k]); else if (k === 'm' || k === 'y') q.set(k, 'all'); });
    return '?' + q.toString().replace(/%2C/gi, ',');      // m=03,04 dễ đọc hơn m=03%2C04
  };

  /* ---------- KPI ----------
     opt.ontimeWindow: số ngày nhìn lại cho tỷ lệ đúng hạn (mặc định 90); null = mọi mốc trong rows */
  DM.kpis = (rows, opt) => {
    opt = opt || {};
    const t = DM.todayIso();
    const win = opt.ontimeWindow === undefined ? 90 : opt.ontimeWindow;
    const from = win == null ? null : DM.addDays(t, -win);

    // 1. đang trong tiến trình: chưa về NM (máy đã về, chờ lắp đặt / nghiệm thu tính ở 6.)
    const pipe = rows.filter(x => !DM.AFTER_ARRIVAL.includes(DM.lifecycle(x)));
    // 2. đúng hạn: mốc arrived_site đã có thực tế (venm_tt) + có kế hoạch, thực tế ≤ kế hoạch
    const done = rows.map(x => ({ x, m: ms(x, 'arrived_site') }))
                     .filter(o => o.m.actual && o.m.planned && (!from || o.m.actual >= from));
    const onTime = done.filter(o => o.m.actual <= o.m.planned);
    // 3. trễ: máy có mốc chưa xong đang trễ (gồm máy quá hạn chưa xác nhận). Trung bình ngày trễ KHÔNG tính máy quá hạn
    //    chưa xác nhận — máy cũ từ nhiều năm trước sẽ kéo số trung bình lên hàng trăm ngày; đếm riêng ở delayed.unconfirmed
    const late = rows.map(x => ({ x, d: DM.delay(x) })).filter(o => o.d);
    const lateFc = late.filter(o => !o.d.unconfirmed);
    // 4. về trong 30 ngày: dự kiến arrived_site trong [hôm nay, hôm nay + 30]
    const to30 = DM.addDays(t, 30);
    const soon = rows.filter(x => { const m = ms(x, 'arrived_site'); return m.forecast && m.forecast >= t && m.forecast <= to30; });
    // 5. quá ngày dự kiến mà chưa xác nhận ngày về NM TT (không vào tỷ lệ đúng hạn cho tới khi xác nhận)
    const unconf = rows.filter(x => DM.arrivalStatus(x).status === 'overdue');
    // 6. chờ nghiệm thu: đã về NM, chưa có ngày nghiệm thu TT
    const comm = rows.map(x => ({ x, s: DM.installStatus(x) })).filter(o => o.s.stage === 'arrived' || o.s.stage === 'installing' || o.s.stage === 'testing');

    return {
      pipeline:  { rows: pipe, count: pipe.length, vnd: pipe.reduce((s, x) => s + (+x.vnd || 0), 0),
                   overdue: pipe.filter(x => DM.arrivalStatus(x).status === 'overdue').length },
      ontime:    { rows: done.map(o => o.x), num: onTime.length, den: done.length,
                   rate: done.length ? onTime.length / done.length : null, window: win },
      delayed:   { rows: late.map(o => o.x), count: late.length, unconfirmed: late.length - lateFc.length,
                   avgDays: lateFc.length ? lateFc.reduce((s, o) => s + o.d.days, 0) / lateFc.length : null },
      arriving:  { rows: soon, count: soon.length },
      unconfirmed: { rows: unconf, count: unconf.length },
      commissioning: { rows: comm.map(o => o.x), count: comm.length,
                       installing: comm.filter(o => o.s.stage === 'installing').length,
                       testing: comm.filter(o => o.s.stage === 'testing').length,
                       waitInstall: comm.filter(o => o.s.waitInstall).length,
                       lateAccept: comm.filter(o => o.s.lateAccept).length, waitDays: DM.CFG.installWaitDays }
    };
  };

  /* ---------- Needs attention: n máy trễ nặng nhất ---------- */
  DM.attention = (rows, n) => rows.map(x => ({ x, d: DM.delay(x) }))
    .filter(o => o.d)
    .sort((a, b) => b.d.days - a.d.days || String(a.x.ten).localeCompare(String(b.x.ten)))
    .slice(0, n || 5);

  /* ---------- Gantt kế hoạch so với thực tế ----------
     Mỗi máy 1 thanh mờ (kế hoạch) + 1 thanh đậm (thực tế, hoặc dự kiến nếu chưa về), từ contract_signed tới arrived_site.
     endKind: 'actual' (có venm_tt) · 'forecast' · 'overdue' (đã qua ngày dự kiến, chưa xác nhận).
     Kế hoạch: bảng machines không có ngày ký HĐ kế hoạch nên đầu thanh kế hoạch = ngày ký HĐ thực tế.
     Đoạn lắp đặt (install, máy đã về): venm_tt → nghiemthu_tt ('actual'); chưa nghiệm thu thì → nghiemthu_kh ('plan'),
     quá KH thì → hôm nay ('late'); không có KH mà đang lắp thì → hôm nay ('open'). Không có gì thì không vẽ.
     opt.recentDays: ngoài máy chưa về và máy đang lắp đặt, chỉ lấy máy có mốc thực tế cuối (nghiệm thu, không có thì
     về NM) trong N ngày qua (null = lấy hết). Nhóm theo công ty. */
  DM.gantt = (rows, opt) => {
    opt = opt || {};
    const from = opt.recentDays == null ? null : DM.addDays(DM.todayIso(), -opt.recentDays);
    const items = rows.map(x => {
      const m = DM.milestones(x), c = m[0], a = m[2];
      const end = a.actual || a.forecast;
      if (!c.actual || (!end && !a.planned)) return null;
      const s = DM.installStatus(x), t = DM.todayIso(), nt = iso(x.nghiemthu_tt), kh = iso(x.nghiemthu_kh);
      if (from && a.actual && s.stage !== 'installing' && s.stage !== 'testing' && (nt || a.actual) < from) return null;
      let inst = null;
      if (a.actual) {
        if (nt) inst = { end: nt, kind: 'actual' };
        else if (kh) inst = kh < t ? { end: t, kind: 'late' } : { end: kh, kind: 'plan' };
        else if (s.stage === 'installing' || s.stage === 'testing') inst = { end: t, kind: 'open' };
        if (inst) Object.assign(inst, { start: a.actual, planEnd: kh });
      }
      return { x, group: DM.companyCode(x.noilapdat) || 'Other', start: c.actual,
               planEnd: a.planned, end, endKind: a.actual ? 'actual' : a.forecast < t ? 'overdue' : 'forecast',
               sev: DM.severity(x), delay: DM.delay(x), milestones: m, install: inst, inst: s };
    }).filter(Boolean);
    const order = [...DM.COMPANIES, 'Other'];
    items.sort((p, q) => order.indexOf(p.group) - order.indexOf(q.group) || String(p.end || p.planEnd).localeCompare(String(q.end || q.planEnd)));
    const groups = order.map(g => ({ group: g, items: items.filter(i => i.group === g) })).filter(g => g.items.length);
    return { items, groups };
  };

  /* ---------- Phễu vòng đời ----------
     Số máy (hoặc giá trị VNĐ) đang ở từng giai đoạn. Bảng machines không tách được "đã đặt hàng" và "đang chế tạo"
     (gộp 1 bước). Đã về = chưa có ngày lắp đặt nào; Đang vận hành = mọi máy đã nghiệm thu trong bộ lọc. */
  DM.FUNNEL = [
    { key: 'planned',       states: ['planned'] },
    { key: 'manufacturing', states: ['manufacturing'] },
    { key: 'shipping',      states: ['shipping'] },
    { key: 'overdue',       states: ['overdue'] },     // quá ngày dự kiến, chưa xác nhận về
    { key: 'arrived',       states: ['arrived'] },
    { key: 'installing',    states: ['installing'] },
    { key: 'testing',       states: ['testing'] },
    { key: 'in_operation',  states: ['in_operation'] }
  ];
  DM.funnel = rows => DM.FUNNEL.map(st => {
    const r = rows.filter(x => st.states.includes(DM.stage(x)));
    return { key: st.key, available: st.available !== false, rows: r, count: r.length,
             vnd: r.reduce((s, x) => s + (+x.vnd || 0), 0) };
  });

  /* ---------- Thời gian lắp đặt – nghiệm thu theo nhóm (công ty / NCC) ----------
     keyOf(x) -> tên nhóm. Chỉ tính máy đã về. Mỗi nhóm: arrived số máy đã về · accepted số máy đã nghiệm thu
       avgToAccept  trung bình (nghiệm thu TT − về NM TT) của máy đã nghiệm thu
       avgWait      trung bình (bắt đầu lắp đặt TT − về NM TT) của máy đã có ngày lắp đặt
       avgInstall   trung bình (nghiệm thu TT − bắt đầu lắp đặt TT)
       installing / testing / waitInstall / lateAccept: số máy đang lắp đặt / đang thử nghiệm / quá N ngày chưa lắp / trễ nghiệm thu.
     Xếp theo số máy đã nghiệm thu, số máy đã về, rồi tên. */
  DM.installStats = (rows, keyOf) => {
    const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
    const by = {};
    rows.forEach(x => { const s = DM.installStatus(x); if (!s.stage) return; const k = keyOf(x) || ''; (by[k] = by[k] || []).push(s); });
    return Object.keys(by).map(name => {
      const g = by[name], acc = g.filter(s => s.stage === 'in_operation');
      return { name, arrived: g.length, accepted: acc.length,
               avgToAccept: avg(acc.map(s => s.toAcceptDays)),
               avgWait: avg(g.filter(s => !s.open && s.waitDays != null).map(s => s.waitDays)),
               avgInstall: avg(g.filter(s => s.installDays != null).map(s => s.installDays)),
               installing: g.filter(s => s.stage === 'installing').length, testing: g.filter(s => s.stage === 'testing').length,
               waitInstall: g.filter(s => s.waitInstall).length, lateAccept: g.filter(s => s.lateAccept).length };
    }).sort((a, b) => (b.accepted - a.accepted) || (b.arrived - a.arrived) || a.name.localeCompare(b.name));
  };

  /* ---------- Bảng điểm nhà cung cấp (thay cho view v_supplier_scorecard: tên NCC đã mã hoá) ----------
     Mỗi NCC 1 dòng, tính trên mốc arrived_site:
       delivered      số máy đã về NM (có actual = venm_tt; máy quá hạn chưa xác nhận không tính)
       onTimePct      % máy đã về có planned mà actual ≤ planned (null nếu không máy nào có planned)
       avgLateDays    trung bình (actual − planned) của riêng các máy về trễ (null nếu không trễ)
       committedLT /  lead time cam kết (planned − ngày ký HĐ) / thực tế (actual − ngày ký HĐ), trung bình,
       actualLT       cùng tập máy có đủ 3 ngày để 2 con số so được với nhau; gapDays = actualLT − committedLT
       inProgress     số máy chưa về
     opt.minDelivered (mặc định 2): dưới ngưỡng thì sufficient = false ("insufficient data"). */
  DM.supplierScorecard = (rows, opt) => {
    const min = (opt && opt.minDelivered) || 2;
    const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
    const by = {};
    rows.forEach(x => { const k = x.ncc || ''; (by[k] = by[k] || []).push(x); });
    return Object.keys(by).map(name => {
      const ms3 = by[name].map(x => DM.milestones(x));
      const done = ms3.filter(m => m[2].actual);
      const planned = done.filter(m => m[2].planned);
      const late = planned.map(m => DM.days(m[2].planned, m[2].actual)).filter(d => d > 0);
      const full = planned.filter(m => m[0].actual);
      const committedLT = avg(full.map(m => DM.days(m[0].actual, m[2].planned)));
      const actualLT = avg(full.map(m => DM.days(m[0].actual, m[2].actual)));
      return {
        name, delivered: done.length, inProgress: ms3.length - done.length,
        onTimeNum: planned.filter(m => m[2].actual <= m[2].planned).length, onTimeDen: planned.length,
        onTimePct: planned.length ? planned.filter(m => m[2].actual <= m[2].planned).length / planned.length : null,
        lateCount: late.length, avgLateDays: avg(late),
        ltCount: full.length, committedLT, actualLT,
        gapDays: committedLT == null ? null : actualLT - committedLT,
        sufficient: done.length >= min
      };
    }).sort((a, b) => (b.sufficient - a.sufficient) || ((b.onTimePct ?? -1) - (a.onTimePct ?? -1)) ||
                      (b.delivered - a.delivered) || a.name.localeCompare(b.name));
  };

  /* Hạng NCC trên bảng điểm: C = đúng hạn < 50% hoặc trễ TB > 14 ngày · A = đúng hạn ≥ 80% và trễ TB ≤ 7 ngày · còn lại B.
     null khi chưa đủ dữ liệu (dưới ngưỡng lần giao) hoặc không máy nào có ngày kế hoạch để so. */
  DM.supplierGrade = r => {
    if (!r || !r.sufficient || r.onTimePct == null) return null;
    const late = r.avgLateDays || 0;
    if (r.onTimePct < 0.5 || late > 14) return 'C';
    return r.onTimePct >= 0.8 && late <= 7 ? 'A' : 'B';
  };
  /* Điểm NCC 0–100 có trọng số (đợt 3) — KHÔNG đổi hạng A/B/C. sc = DM.supplierScorecard(rows), hist = milestone_forecast_history | null.
     Mỗi phần 0..1: đúng hạn = onTimePct · trễ TB = 1 − avgLateDays / 30 · ổn định = 1 − σ(ngày trễ về NM) / 30 (≥ 2 máy)
     · độ tin dự báo = 1 − (số lần lùi ngày TB / máy) / 3 · khối lượng = delivered / max delivered. Phần null bị bỏ, trọng số chia lại. */
  DM.supplierScores = (sc, rows, hist) => {
    const W = DM.CFG.supplierW, out = new Map(), slip = hist ? DM.slips(hist, 36500) : null;
    const ok = r => r.sufficient && r.onTimePct != null, maxD = Math.max(1, ...sc.filter(ok).map(r => r.delivered));
    const c01 = v => Math.max(0, Math.min(1, v)), by = new Map();
    rows.forEach(x => { const k = x.ncc || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
    sc.forEach(r => {
      if (!ok(r)) { out.set(r.name, { score: null, parts: null }); return; }
      const R = by.get(r.name) || [];
      const L = R.map(x => DM.milestones(x)[2]).filter(m => m.actual && m.planned).map(m => DM.days(m.planned, m.actual));
      const mean = L.reduce((s, v) => s + v, 0) / (L.length || 1);
      const sd = L.length >= 2 ? Math.sqrt(L.reduce((s, v) => s + (v - mean) ** 2, 0) / L.length) : null;
      const parts = { ontime: r.onTimePct, late: c01(1 - (r.avgLateDays || 0) / 30), stab: sd == null ? null : c01(1 - sd / 30),
        fcst: slip && R.length ? c01(1 - R.reduce((s, x) => s + (slip.get(x._id) || 0), 0) / R.length / 3) : null,
        vol: r.delivered / maxD };
      let num = 0, den = 0;
      Object.keys(W).forEach(k => { if (parts[k] != null && +W[k] > 0) { num += W[k] * parts[k]; den += +W[k]; } });
      out.set(r.name, { score: den ? Math.round(100 * num / den) : null, parts });
    });
    return out;
  };

  /* ---------- 📈 Sức khoẻ tiến độ (health.js; PMBOK: EVA / SPI, control chart, đèn RAG, chỉ số báo trước) ----------
     Chỉ máy có vekh vào SPI / đường S / control chart (máy thiếu vekh đếm ở noPlan). Trọng số: mode 'v' = +vnd (trống = 0), 'n' = 1.
     PV(t) = Σ máy vekh ≤ t · EV(t) = Σ máy venm_tt ≤ t · SPI = EV / PV. */
  DM.rag = (v, thr, higherBetter) => v == null || !Number.isFinite(+v) ? null
    : higherBetter ? (v >= thr[0] ? 'g' : v >= thr[1] ? 'a' : 'r') : (v <= thr[0] ? 'g' : v <= thr[1] ? 'a' : 'r');
  const hW = mode => mode === 'v' ? (x => +x.vnd || 0) : (() => 1);
  /* số lần lùi ngày dự kiến về NM của từng máy: new_forecast muộn hơn dòng trước của máy đó, changed_at trong `days` ngày gần nhất */
  DM.slips = (hist, days) => {
    const from = DM.addDays(DM.todayIso(), -(days == null ? 30 : days)), by = new Map(), out = new Map();
    (hist || []).filter(h => h && h.milestone === 'arrived_site' && iso(h.new_forecast))
      .forEach(h => { if (!by.has(h.machine_id)) by.set(h.machine_id, []); by.get(h.machine_id).push(h); });
    by.forEach((a, id) => {
      a.sort((p, q) => String(p.changed_at).localeCompare(String(q.changed_at)));
      for (let i = 1; i < a.length; i++)
        if (iso(a[i].new_forecast) > iso(a[i - 1].new_forecast) && iso(a[i].changed_at) >= from) out.set(id, (out.get(id) || 0) + 1);
    });
    return out;
  };
  DM.health = (rows, opt) => {
    opt = opt || {};
    const t = DM.todayIso(), w = hW(opt.mode), from90 = DM.addDays(t, -90);
    const pl = rows.filter(x => iso(x.vekh));
    const due = pl.filter(x => iso(x.vekh) <= t), got = pl.filter(x => iso(x.venm_tt) && iso(x.venm_tt) <= t);
    const pv = due.reduce((s, x) => s + w(x), 0), ev = got.reduce((s, x) => s + w(x), 0);
    const lateR = pl.filter(x => { const a = iso(x.venm_tt); return a && a >= from90 && a <= t && a > iso(x.vekh); });
    const open = rows.filter(x => !iso(x.venm_tt));
    const risky = open.filter(x => (iso(x.vedukienn) && iso(x.vekh) && iso(x.vedukienn) > iso(x.vekh)) || DM.arrivalStatus(x).status === 'overdue');
    let slips = null;
    if (opt.hist) { const m = DM.slips(opt.hist, 30); const r = rows.filter(x => m.has(x._id)); slips = { n: r.length, rows: r }; }
    return {
      spi: { v: pv ? ev / pv : null, pv, ev, sv: ev - pv, rows: due.filter(x => !iso(x.venm_tt)) },
      ontime: DM.kpis(rows).ontime,
      late: { n: lateR.length, avg: lateR.length ? lateR.reduce((s, x) => s + DM.days(iso(x.vekh), iso(x.venm_tt)), 0) / lateR.length : null, rows: lateR },
      risk: { n: risky.length, den: open.length, pct: open.length ? risky.length / open.length : null, rows: risky },
      slips, noPlan: rows.length - pl.length
    };
  };
  /* đường S theo tháng 'YYYY-MM': PV / EV luỹ kế tới cuối tháng (tháng này: tới hôm nay; tháng sau: EV = null),
     dự báo FC = EV hôm nay + máy chưa về, không quá hạn, có vedukienn trong (hôm nay, cuối tháng]; due / arr = máy KH / về trong tháng */
  const mAdd = (m, k) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const mEnd = m => DM.addDays(mAdd(m, 1) + '-01', -1);
  DM.scurve = (rows, opt) => {
    opt = opt || {};
    const t = DM.todayIso(), cur = t.slice(0, 7), w = hW(opt.mode), back = opt.back == null ? 24 : opt.back, fwd = opt.fwd == null ? 6 : opt.fwd;
    const pl = rows.filter(x => iso(x.vekh)), open = pl.filter(x => !iso(x.venm_tt));
    const od = open.filter(x => DM.arrivalStatus(x).status === 'overdue');
    const out = { months: [], pv: [], ev: [], fc: [], spi: [], due: [], arr: [], overdue: od.length, noPlan: rows.length - pl.length };
    if (!pl.length) return out;
    const first = pl.map(x => iso(x.vekh).slice(0, 7)).sort()[0], lo = mAdd(cur, -back);
    const sum = a => a.reduce((s, x) => s + w(x), 0);
    const evNow = sum(pl.filter(x => iso(x.venm_tt) && iso(x.venm_tt) <= t));
    const fcRows = open.filter(x => !od.includes(x) && iso(x.vedukienn) && iso(x.vedukienn) > t);
    for (let m = first > lo ? first : lo, end = mAdd(cur, fwd); m <= end; m = mAdd(m, 1)) {
      const e = mEnd(m), cut = m === cur ? t : e;
      const pv = sum(pl.filter(x => iso(x.vekh) <= e));
      const ev = m > cur ? null : sum(pl.filter(x => iso(x.venm_tt) && iso(x.venm_tt) <= cut));
      const fc = m < cur ? null : m === cur ? ev : evNow + sum(fcRows.filter(x => iso(x.vedukienn) <= e));
      out.months.push(m); out.pv.push(pv); out.ev.push(ev); out.fc.push(fc); out.spi.push(ev == null || !pv ? null : ev / pv);
      out.due.push(pl.filter(x => iso(x.vekh).slice(0, 7) === m)); out.arr.push(pl.filter(x => iso(x.venm_tt) && iso(x.venm_tt).slice(0, 7) === m));
    }
    return out;
  };
  /* control chart ngày trễ (venm_tt − vekh) của máy đã về, xếp theo ngày về; ±3σ (σ tổng thể); opt.months = 12 → chỉ máy về trong 365 ngày.
     runs = quy tắc 7 điểm: ≥ 7 điểm liên tiếp cùng phía trên / dưới trung bình, hoặc tăng / giảm ngặt (đoạn dài nhất, from / to = chỉ số điểm) */
  DM.ctrl = (rows, opt) => {
    opt = opt || {};
    const t = DM.todayIso(), from = opt.months ? DM.addDays(t, -Math.round(opt.months * 365 / 12)) : null;
    const pts = rows.filter(x => iso(x.vekh) && iso(x.venm_tt) && (!from || iso(x.venm_tt) >= from))
      .map(x => ({ x, d: iso(x.venm_tt), y: DM.days(iso(x.vekh), iso(x.venm_tt)) }))
      .sort((a, b) => a.d.localeCompare(b.d) || String(a.x.ten || '').localeCompare(String(b.x.ten || '')));
    const n = pts.length, o = { n, few: n < 8, pts, mean: null, sd: null, ucl: null, lcl: null, out: [], runs: [] };
    if (!n) return o;
    const ys = pts.map(p => p.y), mean = ys.reduce((s, v) => s + v, 0) / n;
    const sd = Math.sqrt(ys.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n);
    Object.assign(o, { mean, sd, ucl: mean + 3 * sd, lcl: mean - 3 * sd });
    o.out = ys.map((v, i) => v > o.ucl || v < o.lcl ? i : -1).filter(i => i >= 0);
    const scan = (kind, ok) => {          // ok(i) = điểm i nối tiếp đoạn đang xét
      let s = 0;
      for (let i = 1; i <= n; i++) if (i === n || !ok(i)) { if (i - s >= 7) o.runs.push({ from: s, to: i - 1, kind }); s = i; }
    };
    [['above', 1], ['below', -1]].forEach(([kind, k]) => {
      let s = -1;
      for (let i = 0; i <= n; i++) {
        const in_ = i < n && (k > 0 ? ys[i] > mean : ys[i] < mean);
        if (in_ && s < 0) s = i;
        if (!in_ && s >= 0) { if (i - s >= 7) o.runs.push({ from: s, to: i - 1, kind }); s = -1; }
      }
    });
    scan('up', i => ys[i] > ys[i - 1]); scan('down', i => ys[i] < ys[i - 1]);
    return o;
  };

  /* ---------- 📈 Phân tích chênh lệch (đợt 2; PMBOK: variance analysis, Pareto) ----------
     Tách ngày trễ (venm_tt − vekh) theo khâu, mốc KH lùi từ vekh: KH xuất xưởng = vekh − lanhkh − ditaukh, KH cập cảng = vekh − lanhkh.
     chế tạo = xuatxuong − KH xuất xưởng · vận chuyển = (capcang_tt − xuatxuong) − ditaukh · lãnh máy = (venm_tt − capcang_tt) − lanhkh;
     trong nước: vận chuyển = (venm_tt − xuatxuong) − (ditaukh + lanhkh). Thiếu ngày giữa → phần đó vào 'none'. Tổng các khâu = total. */
  DM.STAGES = ['mfg', 'ship', 'clear', 'none'];
  DM.stages = x => {
    const v = iso(x.vekh), a = iso(x.venm_tt);
    if (!v || !a) return null;
    const total = DM.days(v, a), dt = +x.ditaukh || 0, lm = +x.lanhkh || 0, xx = iso(x.xuatxuong), cc = iso(x.capcang_tt);
    const o = { total, mfg: 0, ship: 0, clear: 0, none: 0 };
    if (!xx) { o.none = total; return o; }
    o.mfg = DM.days(DM.addDays(v, -(dt + lm)), xx);
    if (x.hinh_thuc_mua === 'domestic') o.ship = DM.days(xx, a) - dt - lm;
    else if (cc) { o.ship = DM.days(xx, cc) - dt; o.clear = DM.days(cc, a) - lm; }
    o.none = total - o.mfg - o.ship - o.clear;
    return o;
  };
  /* pts = máy đã về có vekh ({x, s}); pareto = phần DƯƠNG từng khâu, giảm dần, cum = % luỹ kế; unsplit = máy thiếu xuất xưởng / cập cảng */
  DM.variance = rows => {
    const pts = rows.map(x => ({ x, s: DM.stages(x) })).filter(p => p.s);
    const pareto = DM.STAGES.map(k => { const r = pts.filter(p => p.s[k] > 0);
      return { k, days: r.reduce((t, p) => t + p.s[k], 0), n: r.length, rows: r.map(p => p.x) }; })
      .filter(q => q.days > 0).sort((a, b) => b.days - a.days);
    const all = pareto.reduce((t, q) => t + q.days, 0); let c = 0;
    pareto.forEach(q => { c += q.days; q.cum = all ? c / all : 0; });
    const unsplit = pts.filter(p => !iso(p.x.xuatxuong) || (p.x.hinh_thuc_mua !== 'domestic' && !iso(p.x.capcang_tt))).length;
    return { pts, pareto, unsplit, noPlan: rows.filter(x => !iso(x.vekh)).length };
  };
  /* tornado theo 1 chiều: late = Σ ngày trễ, early = Σ ngày sớm (dương); noilapdat gom theo mã công ty */
  DM.tornado = (pts, dim, top) => {
    const by = new Map();
    pts.forEach(p => {
      const k = dim === 'noilapdat' ? (DM.companyCode(p.x.noilapdat) || 'KXD') : String(p.x[dim] == null ? '' : p.x[dim]).trim();
      if (!by.has(k)) by.set(k, { k, late: 0, early: 0, n: 0, rowsLate: [], rowsEarly: [] });
      const g = by.get(k), t = p.s.total; g.n++;
      if (t > 0) { g.late += t; g.rowsLate.push(p.x); } else if (t < 0) { g.early -= t; g.rowsEarly.push(p.x); }
    });
    return [...by.values()].sort((a, b) => b.late - a.late || b.n - a.n).slice(0, top == null ? 10 : top);
  };
  /* phân bố ngày trễ: 13 ô (≤ −14 · ô 7 ngày · 57–60 · > 60) */
  const HB = [-14, -7, 0, 7, 14, 21, 28, 35, 42, 49, 56, 60, Infinity];
  const mn = v => v < 0 ? '−' + -v : String(v);
  DM.hist = pts => {
    const lbl = HB.map((b, i) => i === 0 ? '≤ ' + mn(b) : b === Infinity ? '> ' + HB[i - 1] : mn(HB[i - 1] + 1) + '–' + mn(b));
    const rows = HB.map(() => []);
    pts.forEach(p => rows[HB.findIndex(b => p.s.total <= b)].push(p.x));
    return { lbl, n: rows.map(r => r.length), rows };
  };

  /* ---------- 📈 Rủi ro phía trước (đợt 3; PMBOK: issue / risk, ma trận P×I, ngày về theo phân vị lịch sử) ----------
     Vấn đề = máy chưa về đã dự báo trễ (vedukienn > vekh) hoặc quá hạn — đúng điều kiện "nguy cơ trễ" của DM.health.
     Rủi ro = máy chưa về còn lại có vekh. P = 1 + floor(tỷ lệ về trễ / 20%) — của NCC (≥ 3 máy đã về, opt.bySup) hoặc toàn bộ.
     I = 1 + floor(5 × k / n) trong các máy chưa về có vekh: mode 'v' theo giá trị, 'n' theo số ngày tới vekh (gần hơn = cao hơn).
     P50 / P90 = max(vedukienn || vekh, hôm nay, vekh + phân vị của venm_tt − vekh) — mẫu NCC (≥ 5 máy) hoặc toàn bộ. */
  DM.quantile = (arr, q) => {
    const a = (arr || []).filter(Number.isFinite).slice().sort((p, r) => p - r);
    if (!a.length) return null;
    const h = (a.length - 1) * q, lo = Math.floor(h);
    return lo + 1 < a.length ? a[lo] + (h - lo) * (a[lo + 1] - a[lo]) : a[lo];
  };
  const isIssue = x => !!(iso(x.vedukienn) && iso(x.vekh) && iso(x.vedukienn) > iso(x.vekh)) || DM.arrivalStatus(x).status === 'overdue';
  DM.risk = (rows, opt) => {
    opt = opt || {};
    const t = DM.todayIso(), key = x => String(x.ncc == null ? '' : x.ncc).trim();
    const got = rows.filter(x => iso(x.venm_tt) && iso(x.vekh)), lt = x => DM.days(iso(x.vekh), iso(x.venm_tt));
    const by = new Map(), allD = got.map(lt);
    got.forEach(x => { const k = key(x); if (!by.has(k)) by.set(k, []); by.get(k).push(lt(x)); });
    const open = rows.filter(x => !iso(x.venm_tt)), pool = open.filter(x => iso(x.vekh));
    const imp = opt.mode === 'n' ? (x => -DM.days(t, iso(x.vekh))) : (x => +x.vnd || 0), pv = pool.map(imp);
    const est = x => {
      const v = iso(x.vekh), s = opt.bySup && (by.get(key(x)) || []).length >= 5 ? by.get(key(x)) : allD;
      if (!v || !s.length) return { p50: null, p90: null };
      let f = iso(x.vedukienn) || v; if (f < t) f = t;
      const at = q => { const d = DM.addDays(v, Math.round(DM.quantile(s, q))); return d > f ? d : f; };
      return { p50: at(0.5), p90: at(0.9) };
    };
    const cells = [0, 1, 2, 3, 4].map(() => [0, 1, 2, 3, 4].map(() => []));
    const risks = pool.filter(x => !isIssue(x)).map(x => {
      const s = opt.bySup ? by.get(key(x)) : null, base = s && s.length >= 3 ? 'sup' : 'all', a = base === 'sup' ? s : allD;
      const rate = a.length ? a.filter(d => d > 0).length / a.length : null;
      const P = rate == null ? null : Math.min(5, 1 + Math.floor(rate / 0.2 + 1e-9));
      const k = pv.filter(w => w < imp(x)).length, I = Math.min(5, Math.max(1, 1 + Math.floor(5 * k / pv.length)));
      const score = P == null ? null : P * I, band = score == null ? null : score >= 15 ? 'r' : score >= 5 ? 'a' : 'g';
      if (P != null) cells[P - 1][I - 1].push(x);
      return Object.assign({ x, rate, base, P, I, score, band }, est(x));
    });
    const issues = open.filter(isIssue).map(x => {
      const v = iso(x.vekh), f = iso(x.vedukienn);
      const slip = DM.arrivalStatus(x).status === 'overdue' ? ((DM.delay(x) || {}).days || 0) : (v && f ? DM.days(v, f) : 0);
      return Object.assign({ x, slip }, est(x));
    });
    return { issues, risks, cells, noPlan: open.filter(x => !iso(x.vekh) && !isIssue(x)).length, noBase: !got.length };
  };

  /* ---------- 🏅 Phân công & khối lượng (đợt 4) — mỗi Người phụ trách 1 dòng, KHÔNG chấm điểm người ----------
     Gom theo DM.fold(phutrach đã trim); trống → 1 dòng none ở cuối. Có nguy cơ = isIssue (như DM.health / DM.risk), quá hạn là 1 phần.
     Đúng hạn = máy đã về có vekh, venm_tt ≤ vekh. Xếp: nguy cơ giảm dần → chưa về giảm dần → tên A→Z. */
  DM.workload = rows => {
    const by = new Map();
    (rows || []).forEach(x => { const n = String(x.phutrach == null ? '' : x.phutrach).trim(), k = fold(n);
      if (!by.has(k)) by.set(k, { name: n, none: !k, rows: [] }); by.get(k).rows.push(x); });
    const L = typeof tr === 'function' ? tr('(no person in charge)', '(chưa có người phụ trách)') : '(chưa có người phụ trách)';
    return [...by.values()].map(g => {
      const arrived = g.rows.filter(x => iso(x.venm_tt)), open = g.rows.filter(x => !iso(x.venm_tt));
      const den = arrived.filter(x => iso(x.vekh)), num = den.filter(x => iso(x.venm_tt) <= iso(x.vekh)).length;
      return { name: g.none ? L : g.name, none: g.none, rows: g.rows, arrived, open,
        onTimeNum: num, onTimeDen: den.length, onTimePct: den.length ? num / den.length : null,
        risk: open.filter(isIssue), overdue: open.filter(x => DM.arrivalStatus(x).status === 'overdue'),
        valOpen: open.reduce((s, x) => s + (+x.vnd || 0), 0) };
    }).sort((a, b) => (a.none - b.none) || (b.risk.length - a.risk.length) || (b.open.length - a.open.length) || a.name.localeCompare(b.name));
  };
  /* ---------- 🏅 Bài học kinh nghiệm (đợt 4; PMBOK lessons learned register) ----------
     Máy đã về trễ > opt.min (mặc định 14) ngày theo DM.stages; stage = khâu có số ngày DƯƠNG lớn nhất (hoà → thứ tự DM.STAGES, không có → none).
     byStage theo DM.STAGES (bỏ khâu 0 ca); bySup = top 5 NCC theo số ca. */
  DM.lessons = (rows, opt) => {
    const min = opt && opt.min != null ? opt.min : 14;
    const items = (rows || []).map(x => ({ x, s: DM.stages(x) })).filter(o => o.s && o.s.total > min).map(o => {
      let k = 'none', d = 0;
      DM.STAGES.forEach(st => { if (o.s[st] > d) { k = st; d = o.s[st]; } });
      return { x: o.x, s: o.s, late: o.s.total, stage: k, stageDays: k === 'none' && !d ? o.s.none : d };
    }).sort((a, b) => b.late - a.late);
    const byStage = DM.STAGES.map(k => { const r = items.filter(i => i.stage === k).map(i => i.x); return { k, n: r.length, rows: r }; }).filter(q => q.n);
    const sm = new Map();
    items.forEach(i => { const k = String(i.x.ncc == null ? '' : i.x.ncc).trim(); if (!sm.has(k)) sm.set(k, []); sm.get(k).push(i.x); });
    const bySup = [...sm].map(([name, r]) => ({ name, n: r.length, rows: r })).sort((a, b) => (b.n - a.n) || a.name.localeCompare(b.name)).slice(0, 5);
    return { items, byStage, bySup };
  };

  /* ---------- Lịch thanh toán của 1 máy (bảng payment_schedule, đã giải mã) ----------
     Số tiền mỗi đợt: amount nếu có, không thì percent × giá trị hợp đồng (chỉ khi đợt tính bằng VND).
     Trả: tổng % đã lên lịch, tổng tiền lên lịch / đã trả / còn lại (VND), số đợt quá hạn chưa trả. */
  DM.PAY_KINDS = ['deposit', 'before_shipment', 'on_arrival', 'after_commissioning', 'other'];
  DM.payAmount = (p, contractVnd) => p.amount != null && p.amount !== '' ? +p.amount
    : (p.percent != null && p.percent !== '' && (p.currency || 'VND') === 'VND' && contractVnd ? Math.round(contractVnd * p.percent / 100) : null);
  DM.paymentSummary = (pays, contractVnd) => {
    const t = DM.todayIso(), vnd = pays.filter(p => (p.currency || 'VND') === 'VND');
    const sched = vnd.reduce((s, p) => s + (DM.payAmount(p, contractVnd) || 0), 0);
    const paid = vnd.reduce((s, p) => s + (p.paid_date ? (p.paid_amount != null && p.paid_amount !== '' ? +p.paid_amount : (DM.payAmount(p, contractVnd) || 0)) : 0), 0);
    return {
      // % đã lên lịch: đợt không ghi % thì quy từ số tiền / giá trị hợp đồng (đợt VND)
      count: pays.length, pct: pays.reduce((s, p) => s + (p.percent != null && p.percent !== '' ? +p.percent
        : (p.amount != null && p.amount !== '' && (p.currency || 'VND') === 'VND' && contractVnd ? p.amount / contractVnd * 100 : 0)), 0),
      scheduled: sched, paid, outstanding: sched - paid,
      overdue: pays.filter(p => !p.paid_date && p.planned_date && p.planned_date < t).length,
      foreign: pays.length - vnd.length
    };
  };

  /* ---------- 5.1 Milestone Trend Analysis (mốc arrived_site) ----------
     history: dòng milestone_forecast_history {machine_id, milestone, new_forecast, changed_at}.
     Trục X = cuối mỗi tuần (Chủ nhật), tối đa opt.maxWeeks tuần gần nhất (mặc định 52) tới tuần hiện tại.
     Giá trị tuần = new_forecast mới nhất có changed_at ≤ cuối tuần đó (chưa có lịch sử thì bỏ trống). */
  const isoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  DM.weekEnd = s => { const d = toDate(s); d.setDate(d.getDate() + (7 - d.getDay()) % 7); return isoOf(d); };
  DM.mta = (history, machineIds, opt) => {
    opt = opt || {};
    const t = DM.todayIso(), maxW = opt.maxWeeks || 52;
    const ev = history.filter(h => h.milestone === 'arrived_site' && machineIds.includes(h.machine_id))
      .map(h => ({ id: h.machine_id, at: String(h.changed_at), d: iso(h.new_forecast) }))
      .sort((a, b) => a.at.localeCompare(b.at));
    if (!ev.length) return { weeks: [], series: [] };
    const lastWeek = DM.weekEnd(t);
    let first = DM.weekEnd(ev[0].at.slice(0, 10));
    const minStart = DM.addDays(lastWeek, -7 * (maxW - 1));
    if (first < minStart) first = minStart;
    const weeks = [];
    for (let w = first; w <= lastWeek; w = DM.addDays(w, 7)) weeks.push(w);
    const series = machineIds.map(id => {
      const mine = ev.filter(e => e.id === id);
      const values = weeks.map(w => { let v; for (const e of mine) { if (e.at.slice(0, 10) <= w) v = e.d; else break; } return v === undefined ? null : v; });
      const shown = values.filter(v => v);
      return { id, values, changes: Math.max(mine.length - 1, 0),
               firstForecast: shown[0] || null, lastForecast: shown[shown.length - 1] || null,
               slipDays: shown.length ? DM.days(shown[0], shown[shown.length - 1]) : null };
    }).filter(s => s.values.some(v => v));
    return { weeks, series };
  };

  /* ---------- 5.2 Dự báo dòng tiền 12 tháng (đợt chưa trả) ----------
     Ngày đến hạn: planned_date, không có thì lấy ngày của mốc gắn kèm (ký HĐ / xuất xưởng / về NM).
     Quy VNĐ: VND giữ nguyên; USD dùng tỷ giá riêng của máy (vnd/usd của chính máy đó, coi như tỷ giá chốt),
     không có thì tỷ giá mới nhất (exchange_rates); EUR dùng tỷ giá mới nhất. Thiếu tỷ giá / ngày -> 'unscheduled'. */
  /* lắp đặt xong ≈ ngày chạy thử TT; nghiệm thu = TT, chưa có thì KH */
  DM.msDate = (x, ms) => !x ? null : ms === 'contract_signed' ? iso(x.dathang) : ms === 'shipped' ? iso(x.xuatxuong)
    : ms === 'arrived_site' ? (iso(x.venm_tt) || iso(x.vedukienn))
    : ms === 'installed' ? iso(x.chaythu_tt)
    : ms === 'commissioned' ? (iso(x.nghiemthu_tt) || iso(x.nghiemthu_kh)) : null;
  DM.payVnd = (p, x, rates) => {
    const cur = p.currency || 'VND';
    const amt = p.amount != null && p.amount !== '' ? +p.amount
      : p.percent != null && p.percent !== '' ? (cur === 'VND' ? (x && +x.vnd) : cur === 'USD' ? (x && +x.usd) : 0) * p.percent / 100 : null;
    if (amt == null || isNaN(amt)) return null;
    if (cur === 'VND') return Math.round(amt);
    const own = cur === 'USD' && x && +x.usd > 0 && +x.vnd > 0 ? x.vnd / x.usd : null;
    const r = own || (rates && rates[cur]);
    return r ? Math.round(amt * r) : null;
  };
  DM.cashflow = (pays, machinesById, rates, opt) => {
    opt = opt || {};
    const t = DM.todayIso(), n = opt.months || 12;
    const m0 = toDate(t.slice(0, 8) + '01');
    const months = Array.from({ length: n }, (_, i) => { const d = new Date(m0); d.setMonth(d.getMonth() + i); return isoOf(d).slice(0, 7); });
    const items = pays.filter(p => !p.paid_date).map(p => {
      const x = machinesById[p.machine_id];
      const due = iso(p.planned_date) || DM.msDate(x, p.linked_milestone);
      return { p, x, kind: p.kind || 'other', due, vnd: DM.payVnd(p, x, rates) };
    });
    const ok = items.filter(i => i.due && i.vnd != null);
    const overdue = ok.filter(i => i.due < t);
    const byMonth = months.map(m => {
      const o = { month: m, total: 0 };
      DM.PAY_KINDS.forEach(k => { o[k] = 0; });
      ok.filter(i => i.due >= t && i.due.slice(0, 7) === m).forEach(i => { o[i.kind] += i.vnd; o.total += i.vnd; });
      return o;
    });
    let run = overdue.reduce((s, i) => s + i.vnd, 0);
    byMonth.forEach(o => { run += o.total; o.cumulative = run; });
    const to30 = DM.addDays(t, 30);
    return {
      months: byMonth,
      overdue: { count: overdue.length, vnd: overdue.reduce((s, i) => s + i.vnd, 0), items: overdue },
      due30: ok.filter(i => i.due <= to30).sort((a, b) => a.due.localeCompare(b.due)),
      unscheduled: items.filter(i => !i.due || i.vnd == null),
      later: ok.filter(i => i.due.slice(0, 7) > months[months.length - 1])
    };
  };

  /* ---------- 5.3 Lookahead 90 ngày: sẵn sàng mặt bằng ----------
     Máy chưa về, ngày về dự kiến trong [hôm nay, hôm nay + 90]; nhóm 0–30 / 31–60 / 61–90 ngày.
     Máy quá hạn chưa xác nhận (dự kiến < hôm nay) không vào đây — đã nằm trong nhóm trễ / Cần chú ý.
     Checklist 5 mục; mục chưa có dòng = 'todo'. Cờ đỏ: còn mục chưa xong (không phải done/na) và còn ≤ 14 ngày. */
  DM.READY_ITEMS = ['foundation', 'power_supply', 'lifting', 'installer', 'utilities'];
  DM.lookahead = (rows, readiness, opt) => {
    const t = DM.todayIso(), days = (opt && opt.days) || 90, red = (opt && opt.redDays) || 14;
    const by = {};
    (readiness || []).forEach(r => { (by[r.machine_id] = by[r.machine_id] || {})[r.item] = r; });
    return rows.map(x => ({ x, m: ms(x, 'arrived_site') }))
      .filter(o => o.m.forecast && o.m.forecast >= t && DM.days(t, o.m.forecast) <= days)
      .map(({ x, m }) => {
        const d = DM.days(t, m.forecast), rd = by[x._id] || {};
        const items = DM.READY_ITEMS.map(k => Object.assign({ item: k, status: 'todo' }, rd[k] || {}));
        const open = items.filter(i => i.status !== 'done' && i.status !== 'na').length;
        return { x, forecast: m.forecast, days: d, bucket: d <= 30 ? 0 : d <= 60 ? 1 : 2, items, open, red: open > 0 && d <= red };
      })
      .sort((a, b) => a.days - b.days);
  };

  /* ---------- 📅 Việc cần cập nhật (plan-todo, 2026-12-23) ----------
     now (mọi lúc): overdue = chưa về, quá ngày dự kiến (date = vedukienn) · accept = installStatus.lateAccept (date = nghiemthu_kh)
       · install = waitInstall (date = venm_tt). Một máy 1 dòng, ưu tiên accept > install. Xếp days tăng dần (quá lâu nhất trước).
     soon (máy không có trong now; date trong [hôm nay, hôm nay + opt.days], mặc định 14) — mốc sớm nhất của máy:
       ship = chưa về, xuất xưởng ≥ hôm nay · port = chưa về, không trong nước, đã xuất xưởng, chưa cập cảng,
       date = xuất xưởng + TG đi tàu TT (trống / 0 → KH) · site = chưa về, vedukienn ≥ hôm nay
       · accept = đã về, chưa nghiệm thu, nghiemthu_kh ≥ hôm nay. Hoà ngày → thứ tự ship, port, site, accept. days = date − hôm nay. */
  DM.todo = (rows, opt) => {
    const t = DM.todayIso(), n = (opt && opt.days) || 14, end = DM.addDays(t, n);
    const now = [], soon = [];
    (rows || []).forEach(x => {
      const ve = iso(x.venm_tt), I = DM.installStatus(x);
      let it = null;
      if (I.lateAccept) it = { kind: 'accept', date: iso(x.nghiemthu_kh) };
      else if (I.waitInstall) it = { kind: 'install', date: ve };
      else if (!ve && DM.arrivalStatus(x).status === 'overdue') it = { kind: 'overdue', date: iso(x.vedukienn) };
      if (it) { now.push(Object.assign({ x, days: DM.days(t, it.date) }, it)); return; }
      const c = [];
      if (!ve) {
        const xx = iso(x.xuatxuong), dk = iso(x.vedukienn);
        if (xx && xx >= t) c.push({ kind: 'ship', date: xx });
        if (xx && xx < t && !DM.isDomestic(x) && !iso(x.capcang_tt)) c.push({ kind: 'port', date: DM.addDays(xx, +x.ditautt || +x.ditaukh || 0) });
        if (dk && dk >= t) c.push({ kind: 'site', date: dk });
      } else if (!iso(x.nghiemthu_tt) && iso(x.nghiemthu_kh) && iso(x.nghiemthu_kh) >= t) c.push({ kind: 'accept', date: iso(x.nghiemthu_kh) });
      const ok = c.filter(o => o.date >= t && o.date <= end);
      if (!ok.length) return;
      const best = ok.reduce((a, o) => o.date < a.date ? o : a);
      soon.push(Object.assign({ x, days: DM.days(t, best.date) }, best));
    });
    now.sort((a, b) => a.days - b.days);
    soon.sort((a, b) => a.date.localeCompare(b.date));
    return { now, soon };
  };
  /* ngày trong ± years năm quanh hôm nay (lọc ngày bất thường ở biểu đồ MTA) */
  DM.inYears = (d, years) => { const s = iso(d); return !!s && Math.abs(DM.days(DM.todayIso(), s)) <= (years || 3) * 366; };

  window.DM = DM;
})();
