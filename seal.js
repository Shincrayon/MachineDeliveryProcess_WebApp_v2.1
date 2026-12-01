/* =====================================================================
   seal.js — niêm phong / mở dữ liệu nhạy cảm THEO NHÓM (window.SEAL). Nạp sau perms.js, trước script chính của index.html.
   - Mỗi bảng (machines, mmtb_machines) có các cột s_<nhóm> chứa chuỗi 'g1:dk:<base64>' (AES-GCM, cùng khoá dữ liệu như 'e1:').
   - Nhóm khớp với PERM.REG (perms.js) để máy chủ chặn ghi theo nhóm; cột gốc luôn để trống (BLANK).
   - Mở dòng chấp nhận cả 3 dạng: g1 (s_*), sec (gói cũ 'e1:') và plain.
   - Không có chữ hiển thị cho người dùng trong module này.
   ===================================================================== */
(function () {
  const KEY_ID = 'dk';
  const GROUPS = {
    machines: { name: ['ten'], model: ['model', 'serial'], capacity: ['congsuat'], supplier: ['ncc', 'thuong_hieu'], value: ['vnd', 'usd'], person: ['phutrach'], notes: ['giaitrinh', 'ghichu_ld'],
      editor: ['ed_phutrach'] },   // Editor phụ trách (migration 30) — nhóm riêng s_editor: ⚡ của editor tự gán chỉ ghi s_editor, không đụng s_person
    mmtb_machines: { name: ['name', 'alias_names'], code: ['asset_code'], model: ['model', 'serial_number'], capacity: ['capacity_value', 'capacity_unit'], supplier: ['manufacturer'],
      value: ['contract_amount', 'locked_rate'], person: ['engineer', 'manager'], notes: ['notes'] }
  };
  const BLANK = {
    machines: { ten: '', phutrach: null, ed_phutrach: null, congsuat: null, ncc: null, thuong_hieu: null, model: null, serial: null, vnd: 0, usd: 0, giaitrinh: null, ghichu_ld: null },
    mmtb_machines: { name: '', model: null, manufacturer: null, serial_number: null, capacity_value: null, capacity_unit: null, alias_names: null,
      contract_amount: null, locked_rate: null, notes: null, engineer: null, manager: null, asset_code: null }
  };
  /* trường của nhóm mà cột gốc có thể CHƯA có trên máy chủ (migration sau 28a): vẫn niêm phong trong nhóm, nhưng không gửi cột gốc khi cột chưa có.
     ed_phutrach = Editor phụ trách (migration 30). probe() dò cột → noCol; dòng / gói cũ thiếu khoá = blank (không phải lệch).
     broken[t] = máy chủ có s_name nhưng THIẾU cột niêm phong khác (vd 28a bản cũ chưa có s_editor) → index.html __seal từ chối ghi bảng đó
     (không đoán, không ghi về gói sec cũ vì dòng đã niêm phong nhóm sẽ đè giá trị mới khi mở), seal_tool không chạy. */
  const OPT = { machines: ['ed_phutrach'], mmtb_machines: [] };
  let _codec;
  const SEAL = {
    GROUPS, BLANK, KEY_ID, OPT,
    on: { machines: false, mmtb_machines: false },
    noCol: { machines: new Set(), mmtb_machines: new Set() },
    broken: { machines: false, mmtb_machines: false }
  };
  Object.defineProperty(SEAL, 'codec', {
    enumerable: true,
    get() { return _codec !== undefined ? _codec : (typeof CRYPTO !== 'undefined' ? CRYPTO : null); },
    set(v) { _codec = v; }
  });

  const gs = t => Object.keys(GROUPS[t]);
  SEAL.cols = t => gs(t).map(g => 's_' + g);
  SEAL.fields = t => [].concat(...gs(t).map(g => GROUPS[t][g]));
  SEAL.groupOf = (t, f) => gs(t).find(g => GROUPS[t][g].includes(f)) || null;
  SEAL.colFields = t => SEAL.fields(t).filter(f => !SEAL.noCol[t].has(f));      // trường có cột gốc thật trên máy chủ
  /* điều kiện dùng chung của mọi đường ghi: đã mở khoá mã hoá VÀ máy chủ có cột s_* của bảng (28a) → niêm phong theo nhóm */
  SEAL.sealOn = t => typeof CRYPTO !== 'undefined' && !!CRYPTO.on && !!SEAL.on[t];
  /* CHỈ lỗi "thiếu cột": 42703 / PGRST204 / câu báo nêu đúng cột s_* hoặc ed_phutrach "does not exist". Lỗi chung (PGRST002 "schema cache"
     lúc máy chủ nạp lại lược đồ, quyền, mạng…) KHÔNG tính — tránh đặt nhầm noCol / broken (broken = từ chối mọi lần ghi bảng đó cả phiên). */
  const noColErr = e => !!e && (e.code === '42703' || e.code === 'PGRST204' || /\b(s_[a-z_]+|ed_phutrach)\b.*does not exist/i.test(String(e.message || '')));

  SEAL.probe = async sb => {
    for (const t of Object.keys(GROUPS)) {
      try { const r = await sb.from(t).select('id,s_name').limit(1); SEAL.on[t] = !r.error; } catch (e) { SEAL.on[t] = false; }
      SEAL.noCol[t] = new Set(); SEAL.broken[t] = false;
      if (!SEAL.on[t]) continue;
      try { const r = await sb.from(t).select('id,' + SEAL.cols(t).join(',')).limit(1); SEAL.broken[t] = noColErr(r.error); } catch (e) {}
      for (const f of OPT[t]) {
        try { const r = await sb.from(t).select('id,' + f).limit(1); if (noColErr(r.error)) SEAL.noCol[t].add(f); } catch (e) {}
      }
    }
  };

  /* openRow không biết bảng: nhóm cùng tên của 2 bảng gộp lại (trường của bảng kia không có trong dòng nên vô hại) */
  const FIELDS = {};
  Object.keys(GROUPS).forEach(t => gs(t).forEach(g => { FIELDS[g] = (FIELDS[g] || []).concat(GROUPS[t][g]); }));
  const ALLG = Object.keys(FIELDS);
  const isStr = v => typeof v === 'string' && v !== '';
  SEAL.fmtOf = row => {
    if (!row) return 'plain';
    if (isStr(row.sec)) return 'sec';
    if (row._fmt === 'g1' || row._fmt === 'sec' || row._fmt === 'plain') return row._fmt;   // dòng kế hoạch (DATA) mất sec nhưng còn _fmt
    for (const k of Object.keys(row)) if (k.startsWith('s_') && isStr(row[k])) return 'g1';
    return 'plain';
  };

  const norm = v => (v === undefined || v === '' ? null : v);
  SEAL.same = (a, b) => norm(a) === norm(b);

  SEAL.encGroup = async (obj, keyId) => 'g1:' + (keyId || KEY_ID) + ':' + (await SEAL.codec.encObj(obj)).slice(3);
  SEAL.decGroup = async s => {
    const m = /^g1:([A-Za-z0-9_-]+):([A-Za-z0-9+/=]+)$/.exec(String(s));
    if (!m || m[1] !== KEY_ID) throw new Error('bad_group_cipher');
    return SEAL.codec.decObj('e1:' + m[2]);
  };

  const defGet = (c, k) => (c[k] === undefined ? null : c[k]);
  SEAL.sealGroups = async (table, row, cur, get = defGet) => {
    const G = GROUPS[table], B = BLANK[table], names = gs(table), has = k => k in row;
    const todo = {};
    let withSecNull = false;
    if (cur === null) {
      names.forEach(g => { todo[g] = {}; G[g].forEach(k => { todo[g][k] = has(k) ? row[k] : B[k]; }); });
    } else if (cur && (cur.__locked || cur._locked)) {
      throw { code: 'locked' };
    } else if (cur === undefined) {
      names.forEach(g => {
        const f = G[g].filter(has); if (!f.length) return;
        if (f.length !== G[g].length) throw new Error('seal_partial:' + g);
        todo[g] = {}; G[g].forEach(k => { todo[g][k] = row[k]; });
      });
      withSecNull = names.every(g => todo[g]);
    } else if (SEAL.fmtOf(cur) === 'sec') {
      names.forEach(g => { todo[g] = {}; G[g].forEach(k => { todo[g][k] = has(k) ? row[k] : get(cur, k); }); });
      withSecNull = true;
    } else {
      names.forEach(g => {
        if (!G[g].some(k => has(k) && !SEAL.same(row[k], get(cur, k)))) return;
        todo[g] = {}; G[g].forEach(k => { todo[g][k] = has(k) ? row[k] : get(cur, k); });
      });
    }
    const out = Object.assign({}, row);
    for (const g of names) {
      if (todo[g]) { out['s_' + g] = await SEAL.encGroup(todo[g]); G[g].forEach(k => { if (has(k)) out[k] = B[k]; }); }
      else G[g].forEach(k => { delete out[k]; });          // không bao giờ gửi bản rõ
    }
    if (cur === null || withSecNull) out.sec = null; else delete out.sec;
    return out;
  };

  SEAL.sealAll = async (table, vals) => {
    const G = GROUPS[table], B = BLANK[table], out = {};
    for (const g of gs(table)) {
      const o = {}; G[g].forEach(k => { o[k] = k in vals ? vals[k] : B[k]; });
      out['s_' + g] = await SEAL.encGroup(o);
      G[g].forEach(k => { if (!SEAL.noCol[table].has(k)) out[k] = B[k]; });     // cột gốc chưa có (migration sau 28a) → không gửi
    }
    out.sec = null;
    return out;
  };

  SEAL.openRow = async row => {
    const c = SEAL.codec;
    if (!row || !c || !c.on) return row;
    const base = Object.assign({}, row);
    try {
      if (isStr(row.sec)) Object.assign(base, await c.decObj(row.sec));
      for (const g of ALLG) {
        const v = row['s_' + g]; if (!isStr(v)) continue;
        const d = await SEAL.decGroup(v);
        FIELDS[g].forEach(k => { if (k in d) base[k] = d[k]; });
      }
    } catch (e) { base.__locked = true; }
    return base;
  };
  window.SEAL = SEAL;
})();
