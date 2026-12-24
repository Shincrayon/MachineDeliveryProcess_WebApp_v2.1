# TienDoMayVe WebApp v2.1 — ghi chú cho người phát triển

App 1 file `index.html` (Vercel, https://machinestracking.vercel.app/ — push `main` là tự lên bản mới) + `metrics.js` + `export.js` + `catalog_sync.js` + `name_std.js` + `motion.js` + `multi_pick.js` + `combo.js` + `page_fit.js` + `users_admin.js`, dữ liệu trên Supabase.
Dữ liệu máy được mã hoá trong trình duyệt (cột `sec`); không gửi bản rõ lên Supabase, không đưa tên NCC vào URL.

## Hai loại định danh của máy (bảng `machines`)

| | ID hệ thống | Mã máy |
|---|---|---|
| Cột | `id` (uuid) | `ma_may` |
| Có từ khi | tạo dòng | máy **đã về** (có `venm_tt` – Ngày máy về NM TT) |
| Dùng để | **khoá khớp dòng** khi nạp / xuất Excel; liên kết bảng khác (thanh toán, checklist…) | định danh tài sản cho người dùng (dán nhãn, tìm kiếm, báo cáo) |
| Trên giao diện | không hiện | **chỉ trong cửa sổ chi tiết** khi bấm vào máy (cả Danh mục MMTB). Không hiện ở bảng Danh sách, Tổng quan, Kế hoạch, tooltip (user chốt 2026-11-10). Ô tìm kiếm vẫn tìm theo mã; form Sửa, ⚡, 🏷, Tên chuẩn vẫn hiện |
| Trong Excel (⬇️ Excel) | cột **cuối** "ID hệ thống" — ghi chú "KHÔNG SỬA" | cột **đầu** "Mã máy" — chỉ đọc |

Quy tắc Mã máy:
- Định dạng `<MÃ CÔNG TY>-<NĂM VỀ>-<STT 3 số>`, VD `DTR-2026-001`. Công ty lấy từ Nơi lắp đặt (DTR DAL DOL KN TDP TT, không xác định → `KXD`). Năm = năm của `venm_tt`.
- STT tăng theo công ty + năm trong `machine_code_seq`; không dùng lại số đã cấp.
- Cấp tự động phía DB (trigger `machines_code_trg`) khi `venm_tt` đổi từ trống sang có ngày và máy chưa có mã — mọi đường ghi (Cập nhật nhanh, Xác nhận hàng loạt, nạp Excel, thêm máy) đều đi qua trigger. App không tự tính mã.
- Mã đã cấp **không đổi**, kể cả khi sửa / xoá `venm_tt`. Máy có mã nhưng mất ngày về → app cảnh báo ⚠ "Máy đã có mã nhưng mất ngày về TT".
  **Gỡ mã (migration 23, 2026-11-21):** máy thật ra chưa về → admin bấm "↩ Gỡ mã — máy chưa về" (🏷 Cấp mã máy, chi tiết máy) → RPC `release_machine_code(id, version)` (chỉ admin, chỉ máy không có `venm_tt`; trigger chỉ cho xoá trống mã khi hàm bật cờ `app.release_code`). Số đã cấp không dùng lại; nhập ngày về sau đó → mã mới. Xoá ngày về KHÔNG tự gỡ mã. Số ⚠ trên 🏷 = `mcBadge()` (gọi trong `quAfterSave`). Còn ngày lắp đặt sót → ô tick xoá luôn.
  ⚡ xoá Ngày về NM TT mà còn ngày lắp đặt / chạy thử / nghiệm thu TT → `quAskLd` hỏi "🧹 Xoá luôn / Giữ lại". Máy không mã còn sót các ngày đó → nút 🧹 trong chi tiết (`clearLdLeft`). Test: `e2e_release_code_test.py`.
- Chỉ admin đổi được mã (đổi tay → bộ đếm nhảy theo).
- Ràng buộc DB (migration 08): `venm_tt is null or ma_may is not null`; `ma_may` UNIQUE (cho phép NULL).

Nạp Excel (`import_machines_by_id`): có ID → cập nhật đúng máy; không có ID → máy mới (hỏi xác nhận);
ID không có / lặp → dừng, không ghi gì; cột Mã máy trong file bị bỏ qua (khác DB thì cảnh báo);
file không có cột "ID hệ thống" khi app đã có dữ liệu → chặn. Máy không có trong file giữ nguyên.

## Lắp đặt – Nghiệm thu (sau khi máy về; migration 09)
| Cột | Nhãn | Sửa ở |
|---|---|---|
| `nghiemthu_kh` | Ngày nghiệm thu KH | form Sửa đầy đủ / Thêm máy |
| `lapdat_tt`, `chaythu_tt`, `nghiemthu_tt` | Bắt đầu lắp đặt / Chạy thử / Nghiệm thu TT | ⚡ Cập nhật nhanh (nhóm 3, khoá khi chưa có `venm_tt`) |
| `ghichu_ld` | Ghi chú lắp đặt | ⚡ Cập nhật nhanh — **mã hoá trong `sec`** cùng giải trình |

- Trạng thái + cảnh báo chỉ tính ở `DM.installStatus` (metrics.js); `x.status` vẫn là trạng thái ngày về (`DM.arrivalStatus`), không đổi.
  `installing` = đã về + có ngày lắp đặt (hoặc chỉ có Ngày chạy thử TT ở tương lai), chưa nghiệm thu
  · `testing` (🧪 Đang thử nghiệm) = đã về + Ngày chạy thử TT ≤ hôm nay, chưa nghiệm thu
  · `in_operation` = đã về + có ngày nghiệm thu TT.
  Ngày chạy thử TT > hôm nay chỉ là kế hoạch: `s.trialPlan = true`, máy vẫn `installing`, chi tiết ghi "(kế hoạch — sau hôm nay)",
  thanh mốc hiện "(dk)", không ghi mốc `installed` sang Danh mục. `testing` là bậc riêng ở mọi nơi (lọc Danh sách, Tổng quan, phễu,
  Phân tích, xuất file); riêng Danh mục không có `testing` nên đồng bộ thành `installing`. Test: `e2e_trial_test.py`.
  Cảnh báo: `wait_install` (về > `APP_CONFIG.INSTALL_WAIT_DAYS` ngày — config.js đặt 5 (user chọn 2026-12-01; code mặc định 30 nếu thiếu) — chưa có ngày lắp đặt nào),
  `late_accept` (quá Ngày nghiệm thu KH, chưa nghiệm thu). Có ngày lắp đặt mà mất `venm_tt` → không tính giai đoạn, cảnh báo ⚠.
- Không nằm trong `REC_KEYS` (form Sửa không ghi đè). `ghichu_ld` nằm trong `SEC.machines.f`: mọi chỗ mã hoá lại `sec`
  (saveMachine, nạp Excel, Cập nhật nhanh, cắt tên) phải đưa ghi chú đang có vào gói, nếu không sẽ mất ghi chú.
- Cột mới chỉ gửi khi có giá trị → app chạy được trên DB chưa có 09 (lưu ngày lắp đặt thì báo "cần chạy 09").
- Thẻ KPI "Chờ nghiệm thu" và bảng Phân tích "Về NM → nghiệm thu" tính trên mọi kỳ (không theo tháng / năm).

Triển khai: Supabase > SQL Editor chạy `20261031_09_install_lifecycle.sql` (sau 07; chạy lại an toàn; câu kiểm tra cuối ra `so_cot = 5`).
File Excel xuất trước bản này vẫn nạp lại được — dữ liệu lắp đặt của máy giữ nguyên.

## Liên kết Tiến độ → Danh mục MMTB (migration 10, `catalog_sync.js`)
- Liên kết: `mmtb_machines.tracking_machine_id` = `machines.id` (UNIQUE, xoá hẳn máy Tiến độ → gỡ liên kết). Mã Tiến độ (`ma_may`)
  KHÔNG lưu bên Danh mục — app tra qua liên kết. `needs_info` = "Cần bổ sung"; `tracking_synced_at` = lần đồng bộ cuối.
- Một chiều, chạy TRONG APP sau khi giải mã (2 bảng mã hoá `sec`) — không dùng trigger DB. Lưu Tiến độ trước, đồng bộ sau
  (`CS.afterSave`, gọi từ `quSaveOne`, `saveMachine`→`csAfter`, `importMachines`); lỗi đồng bộ chỉ báo, không làm hỏng lần lưu.
  Hàng chờ / lệch không có bảng riêng: tính lại mỗi lần bằng `CS.planAll` (so 2 bên sau giải mã).
- Điều kiện: có `ma_may`. Chưa liên kết + `nghiemthu_tt` đã qua đủ `WAIT_DAYS` = 10 ngày (mọi máy, 2026-11-13; chưa đủ → skip `wait_days`,
  popup ghi "(từ dd/mm/yyyy)"; bài test đặt `window.CS_WAIT_DAYS`) → tạo hồ sơ mới (mã tạm `tempCode`, `code_temp`, `needs_info`,
  `source_ref = "Từ Tiến độ máy về · <ma_may>"`); không xác định công ty (KXD) → không tạo.
- Trạng thái: về NM → `arrived` · lắp đặt / đang thử nghiệm (`testing`) → `installing` · nghiệm thu → `in_operation` + `commissioned_date`.
  Mốc `installed` = chaythu_tt chỉ khi ≤ hôm nay.
  Không bao giờ hạ trạng thái. Mốc `delivery_milestones`: arrived_site = venm_tt, installed = chaythu_tt, commissioned = nghiemthu_tt.
- Trường chung (model, serial, xuất xứ, công suất, hợp đồng, NCC, công ty, ngày nghiệm thu, mốc): Danh mục trống → điền; khác → "lệch",
  không ghi (admin chọn giữ bên nào ở ⚖️ Lệch dữ liệu; "Giữ Danh mục" ghi ngược về Tiến độ).
- KHÔNG BAO GIỜ ghi bên Danh mục: khu vực, chuyền, máy cha, vai trò, vật liệu, mã tài sản, mã máy đã có, ghi chú, kỹ sư, người quản lý.
  **Tên máy (2026-11-14): máy đã liên kết thì tên Danh mục LUÔN theo tên Tiến độ** (ghi đè mỗi lần đồng bộ, không tính lệch; tên cũ Danh mục
  nối vào `alias_names`). Danh mục khoá ô Tên của máy đã liên kết (`m_name.readOnly` + `#m_nameLock` → mở máy bên Tiến độ); `nameIss` trả []
  cho máy đã liên kết nên ✏️ Chuẩn hoá tên bỏ qua; 🩺 có mục `name_diff`. Máy đã ghép cặp mà bên Tiến độ CHƯA có `ma_may` (chưa về NM): `plan` vẫn trả `update` CHỈ với tên (`nameFollow`), mọi trường khác chờ có mã. **Tên máy bên Tiến độ không bao giờ bị sửa.** Test: `e2e_name_follow_test.py`.
- NCC: khớp tên đã bỏ dấu / không phân biệt hoa thường với `suppliers`; không khớp → để trống + cảnh báo, KHÔNG tạo NCC mới.
- Mọi ghi vào `mmtb_machines` mã hoá lại cả gói `sec` (giữ các trường không đổi); nhật ký: trigger `mmtb_audit_trg` → `audit_log` (`MMTB_*`).
- Admin: nút 🔗 Danh mục (trang Danh sách) → 🧩 Ghép cặp (đề xuất + file `GhepCap_TienDo_DanhMuc_YYYY-MM-DD.xlsx`, chỉ ghi dòng đã tick),
  🔄 Đồng bộ lại (xem trước rồi ghi), ⚖️ Lệch dữ liệu.

Triển khai: chạy `20261101_10_link_tracking_catalog.sql` (sau 09; câu kiểm tra cuối ra `so_cot = 3`) → admin 🔗 → Ghép cặp → duyệt → Ghi liên kết
→ Đồng bộ lại → xử lý Lệch. File GhepCap chứa dữ liệu đã giải mã — không đưa vào git.

## Tên tài sản chuẩn — Danh mục MMTB (migration 11, `name_std.js`)
- Mẫu: `<Loại thiết bị> <Vật liệu> <Đặc điểm> <Công suất + đơn vị>`, VD `Máy băm PET 3 t/h`; nhiều vật liệu `PET/HDPE`.
  Đơn vị viết tắt quốc tế: `kg/h · t/h · m³/h · l/h · kW · mm` (`NS.normUnit`). Trùng tên cùng nhà máy → thêm ` – <Chuyền>` / ` – <Khu vực>` / ` #2` ở cuối.
- Kiểm tra (`NS.issues`) chỉ CẢNH BÁO, không chặn lưu: chưa bắt đầu bằng Loại trong danh sách · đơn vị chưa chuẩn · có tên NCC / model
  trong tên · trùng tên cùng nhà máy · khoảng trắng / chữ đầu.
- Loại thiết bị: bảng `mmtb_equipment_types` (📚 Thư viện › Loại thiết bị, chỉ admin sửa; đổi tên loại → đổi theo trên các máy).
  `equipment_type` của máy chọn từ danh sách này.
- `alias_names` ("Tên gọi khác / tên cũ") mã hoá trong `sec` (nằm trong `SEC.mmtb_machines.f`): mọi chỗ mã hoá lại hồ sơ Danh mục phải
  giữ trường này (form Danh mục gửi `m_alias`; `catalog_sync.js` / `NS.rename` chỉ đưa trường có trên dòng). Đổi sang tên chuẩn → tên cũ tự vào đây.
- Tên chỉ đổi trong Danh mục; tên mua hàng bên Tiến độ (`machines.ten`) không bao giờ đổi.
- Công cụ admin 📚 Thư viện › ✏️ Chuẩn hoá tên: đề xuất (sửa được), gợi ý "loại thường gặp" để thêm nhanh vào danh sách,
  tải `ChuanHoaTen_YYYY-MM-DD.xlsx` → duyệt (cột "Duyệt" ghi x) → nạp lại → Ghi (chỉ dòng đã tick). App biết đã chạy 11 qua `MM.hasTypes`.

Triển khai: chạy `20261102_11_standard_name.sql` (sau 07 / 10; câu kiểm tra cuối ra `co_cot_ten_khac = 1`) → admin bổ sung Loại thiết bị
(dùng nút "loại thường gặp") → ✏️ Chuẩn hoá tên → tải file duyệt → nạp lại → Ghi. File ChuanHoaTen chứa tên đã giải mã — không đưa vào git.

## Thẻ 📈 Phân tích / 🏅 Đánh giá (Tiến độ máy về)
- Phân tích: 5 thẻ chỉ số · thanh xếp hạng NCC (top 8 + "Khác", nút Giá trị / Số máy) · Xuất xứ & nơi lắp đặt (thanh chia theo trạng thái;
  nút Danh sách | 🗺 Bản đồ — bản đồ Leaflet thay chỗ danh sách, chỉ vẽ lần đầu bấm, `initMaps`) · thanh giai đoạn sau khi về + 1 bảng
  Về NM → nghiệm thu (nút Theo công ty | Theo NCC). Bấm 1 dòng / thẻ → `showMachines`.
- Đánh giá (đợt 3–4, 23/12): hàng nút con `#evSub` đầu `#p4`: **Hiệu suất NCC** (`data-e=sup`, mặc định, `.sc-card`) | **Phân công & khối lượng** (`data-e=pic`, `.pic-card`) | **Bài học kinh nghiệm** (`data-e=les`, `.les-card`); `evView(e)` (window) ẩn / hiện thẻ, nút không có quyền (`dS('supplier')` / `dS('person')` / `dS('dates')`) bị ẩn và chọn nút còn lại, nhớ `sessionStorage['tdmv_ev_view']`. Bộ lọc Kỳ đánh giá (`.ev-per`) nằm bên phải hàng nút, dùng chung (`buildEval` → `rowsAll` theo `vedukienn`). Test cũ bấm bảng nào phải gọi `evView(...)` trước.
  **Phân công & khối lượng (đợt 4, `drawWorkload`, thay bảng xếp hạng 50/30/20 — KHÔNG chấm điểm / xếp hạng người):** `DM.workload(rows)` gom theo `DM.fold(phutrach đã trim)` (trống → dòng "(chưa có người phụ trách)" cuối); mỗi dòng: Số máy · Đã về · Chưa về · Đúng hạn (máy đã về có `vekh`, `venm_tt ≤ vekh`) · Có nguy cơ (= `isIssue`, như thẻ RAG / "Vấn đề" của Rủi ro — gồm cả quá hạn) · Quá hạn chưa xác nhận · Giá trị đang theo (`vnd` máy chưa về, chỉ khi `dS('value')`). Xếp nguy cơ ↓ → chưa về ↓ → tên. Bấm ô số `.wl-n[data-k]` → `showMachines`.
  **Bài học kinh nghiệm (đợt 4, `drawLessons` / `lesExport`, PMBOK lessons learned — CHỈ ĐỌC, không ô nhập):** `DM.lessons(rows, {min:14})` = máy về trễ > 14 ngày (`DM.stages(x).total`), khâu trễ nhiều nhất = khâu dương lớn nhất (`mfg|ship|clear|none`), `byStage` (chip `#lesSum` bấm → `showMachines`) + `bySup` top 5 (chỉ khi `dS('supplier')`). Bảng `#lesTable`: Máy · NCC (supplier) · Khâu (+ngày) · Số ngày trễ · KH về · Về NM · Giải trình (`dS('notes')`, `ovEsc(unescH())`); bấm dòng → `showDetail`. ⬇️ `#lesXlsx` → `BaiHocKinhNghiem_YYYY-MM-DD.xlsx` (sheet `BaiHoc`, cùng cột theo quyền, chữ rõ) — **dữ liệu đã giải mã, KHÔNG đưa vào git**; không có ca → nút tắt.
  Bảng NCC — hạng `DM.supplierGrade` (metrics.js): **C** = đúng hạn < 50% hoặc trễ TB > 14 ngày · **A** = đúng hạn ≥ 80% và trễ TB ≤ 7 ngày
  · còn lại **B**; mặc định kém nhất lên đầu. **Cột Điểm (0–100)** ngay sau Hạng (`DM.supplierScores(SC, rows, HP.hist)`, PMBOK X4.7 — hạng KHÔNG đổi): trọng số `DM.CFG.supplierW` = đúng hạn 40 · trễ TB 20 · ổn định 15 · độ tin dự báo 15 · khối lượng 10 (`APP_CONFIG.SUPPLIER_W` ghi đè); mỗi phần 0..1: `onTimePct` · `1 − avgLateDays/30` · `1 − σ(ngày trễ về NM)/30` (≥ 2 máy) · `1 − (số lần lùi ngày TB / máy, DM.slips mọi thời điểm)/3` · `delivered / max`; phần thiếu dữ liệu bỏ, chia lại trọng số; NCC chưa đủ dữ liệu "—"; rê chuột thấy từng phần. Lịch sử dự báo: `HP.hist` (chưa đọc → `HP.loadHist()` rồi vẽ lại). Bảng thêm 1 cột → test đọc ô theo vị trí phải +1 (e2e_supplier_matrix_test đã sửa).

## 📈 Sức khoẻ tiến độ + Phân tích chênh lệch + Rủi ro phía trước — Phân tích (đợt 1–3, `health.js`, window.HP)
- Theo PMBOK 8 + Snyder (Tools & Techniques). CHỈ ĐỌC, không ghi DB. Hàng nút con `#anSub` đầu `#p2` (đợt 2, user duyệt 22/12): **Sức khoẻ tiến độ** (`#anHealth`, MẶC ĐỊNH) | **Phân tích chênh lệch** (`#anVar`) | **Rủi ro phía trước** (`#anRisk`, đợt 3) | **Cơ cấu (dữ liệu gốc)** (trang Phân tích cũ, giữ nguyên); `#p2.hp-on` (3 nút đầu) ẩn mọi khối cũ bằng CSS. Lựa chọn nhớ ở `sessionStorage['tdmv_an_view']` (`health|var|risk|mix`, trống / lạ → `health`). Test cũ kiểm trang Cơ cấu phải đặt `sessionStorage['tdmv_an_view']='mix'` (analytics_eval_test, motion_test đã đặt). KHÔNG đụng Danh sách (#p3) — test [5] so `#p3.innerHTML` có / không có health.js.
- Số liệu ở metrics.js: `DM.health(rows, {mode, hist})` (5 thẻ), `DM.rag(v, thr, higherBetter)` → g/a/r/null, `DM.slips(hist, 30)`, `DM.scurve(rows, {mode})`, `DM.ctrl(rows, {months})`. Ngưỡng `DM.CFG.health` = `{ spi:[0.95,0.85], ontime:[0.8,0.6], late:[7,14], risk:[0.10,0.25], slips:[2,5] }`, ghi đè từng khoá bằng `APP_CONFIG.HEALTH`.
- 5 thẻ RAG (`.hp-kpi[data-rag]`): SPI = EV/PV (giá trị hoặc số máy — nút Giá trị / Số máy, không có quyền xem giá trị thì chỉ Số máy) · Đúng hạn 90 ngày (`DM.kpis`) · Trễ TB 90 ngày (có máy về mà không trễ = 0) · Máy có nguy cơ trễ (chưa về: dự kiến > KH hoặc quá hạn) · Lùi ngày dự kiến 30 ngày (`milestone_forecast_history` qua `window.__sb`, test `window.HP_HIST`; đọc lỗi → "—" xám). Bấm thẻ → `showMachines`.
- Đường S (`#hpS`): Kế hoạch / Thực tế (đậm) / Dự báo (đứt, bỏ máy quá hạn chưa xác nhận) luỹ kế + cột SPI tháng (trục phải, vạch SPI = 1); 24 tháng trước → 6 tháng tới; bấm tháng → máy KH / về trong tháng. Control chart (`#hpC`, trục category = ngày về): ngày trễ từng máy đã về, TB / UCL / LCL (±3σ tổng thể), vạch 0 / +7 / +14, điểm ngoài giới hạn đỏ, quy tắc 7 điểm (`markArea` + dòng ⚠ `#hpRun`); nút 12 tháng | Tất cả (`HP.ctrlWin`); < 8 máy → `.dm-hint`; bấm chấm → `showDetail`.
- Vẽ lại: đổi nút con / chế độ / cửa sổ, `themechange` (qua `drawAnalytics` trong `OV_HOOKS`), đổi cỡ cửa sổ. `HP.init` gọi `HP.view(v, true)` (không vẽ) vì `drawAnalytics` vẽ ngay sau — vẽ 2 lần liền làm motion.js lỗi.
- **Phân tích chênh lệch (đợt 2, `drawVar`):** `DM.stages(x)` tách ngày trễ (`venm_tt − vekh`, máy đã về có `vekh`) theo khâu, mốc KH LÙI TỪ `vekh` (không theo `dathang + ctu` — CTM làm lệch): chế tạo = `xuatxuong − (vekh − lanhkh − ditaukh)` · vận chuyển = `(capcang_tt − xuatxuong) − ditaukh` · lãnh máy = `(venm_tt − capcang_tt) − lanhkh` · trong nước: vận chuyển = `(venm_tt − xuatxuong) − (ditaukh + lanhkh)`; thiếu xuất xưởng / cập cảng → phần đó `none` ("Không tách được"); tổng các khâu = tổng trễ. `DM.variance(rows)` → `{pts, pareto (phần dương, giảm dần, cum), unsplit, noPlan}`; `DM.tornado(pts, dim, 10)` (dim `ncc|xuatxu|hinh_thuc_mua|noilapdat` — nơi lắp đặt gom `DM.companyCode`, trống → '' "(trống)"); `DM.hist(pts)` 13 ô (≤ −14 · 7 ngày · 57–60 · > 60). 3 biểu đồ: Pareto `#hvP` (cột + % luỹ kế), phân bố `#hvH` (≤ 0 xanh, > 0 đỏ), tornado `#hvT` (sớm trái xanh / trễ phải đỏ, nút chiều `#hvDim` → `HP.dim`, ẩn chiều không có quyền `supplier`/`origin`/`purchase`); không quyền `dates` / không máy đã về → `.dm-hint`. Bấm → `showMachines`. Nút Giá trị / Số máy ở Sức khoẻ và Rủi ro.
- **Rủi ro phía trước (đợt 3, `drawRisk`, PMBOK: issue / risk, ma trận P×I):** `DM.risk(rows, {mode, bySup})` → `{issues, risks, cells[P-1][I-1], noPlan, noBase}`. **Vấn đề** = máy chưa về có `vedukienn > vekh` hoặc quá hạn (ĐÚNG điều kiện "Máy có nguy cơ trễ" của `DM.health` → số khớp thẻ RAG; `slip` = ngày dự kiến − KH, quá hạn thì `DM.delay().days`); **Rủi ro** = máy chưa về còn lại có `vekh`. Khả năng `P = min(5, 1 + floor(tỷ lệ về trễ / 0.2))` — tỷ lệ của NCC khi NCC có ≥ 3 máy đã về có KH (và có quyền `supplier`), không thì toàn bộ; không có máy đã về → P null, ma trận `.dm-hint`. Ảnh hưởng `I = 1 + floor(5k/n)` so trong máy chưa về có `vekh`: Giá trị theo `vnd`, Số máy theo số ngày tới `vekh` (gần = cao). Điểm P×I: ≥ 15 đỏ · 5–14 cam · ≤ 4 xanh. P50 / P90 = max(`vedukienn` || `vekh`, hôm nay, `vekh` + `DM.quantile` (type 7, làm tròn) của `venm_tt − vekh`) — mẫu NCC (≥ 5 máy) hoặc toàn bộ; ghi "ước tính theo lịch sử". Ma trận `#hrM` (ECharts heatmap, `HP.charts.r`, bấm ô → `showMachines`); bảng `#hrT` "Máy cần chú ý" (vấn đề trước theo `slip`, rồi rủi ro theo điểm, P90 muộn trước; cột NCC / Giá trị chỉ vẽ khi có quyền — không dùng `data-pd`; bấm dòng → `showDetail`). `HP.lastRisk` = kết quả lần vẽ cuối (test).
- Đợt 4 (🏅 Phân công & khối lượng + Bài học kinh nghiệm) xem mục Thẻ 📈 / 🏅 ở trên — đủ 4 đợt của spec. Test: `e2e_health_test.py`, `e2e_variance_test.py`, `e2e_risk_test.py`, `e2e_workload_test.py`. Spec / plan: repo dự phòng `docs/superpowers/specs/2026-12-22-pm-analytics-design.md` (5.2–5.4), `plans/2026-12-22-health-1.md`, `-health-2.md`, `-health-3.md`, `plans/2026-12-23-health-4.md`.

## Mỗi thẻ vừa 1 màn hình (máy tính)
- Mọi thẻ của 2 phân hệ (Tổng quan, Phân tích, Đánh giá, Kế hoạch, Danh sách · Danh mục: Tổng quan, Danh sách, Thư viện) phải vừa 1 màn hình
  ở 1536×864 và 1920×1080: trong `@media(min-width:1100px) and (min-height:640px)` trang là flex cột, thẻ dài cuộn BÊN TRONG thẻ
  (tiêu đề cột sticky). Điện thoại / màn thấp: cuộn trang như thường.
- Kiểm tra: `analytics_eval_test.py` (bước [26]) và `onescreen_mmtb_check.py` (Danh mục, 60 máy, cả 8 thẻ Thư viện).
- Riêng Danh sách của 2 phân hệ không cuộn cả bên trong thẻ: `page_fit.js` (window.PF) tính số dòng mỗi trang theo chỗ trống, mọi dòng cao bằng `--list-row`,
  chữ dài 1 dòng có "…" (rê chuột thấy đủ). Đổi cỡ cửa sổ giữ máy đầu trang đang xem. Điện thoại / màn thấp: Tiến độ 10, Danh mục 50 máy mỗi trang, cuộn như cũ. Test: `e2e_list_fit_test.py`.
- **Độ rộng cột cố định (2026-11-30, user chọn B):** máy tính (cùng `@media` trên) 2 bảng dùng `table-layout:fixed`, độ rộng đặt trên `th` (khối CSS "Độ rộng cột cố định" cuối `<style>`): cột ⚡ / SL / tiền / ngày / Trạng thái / Đánh giá = px, cột chữ = %, Tên máy = phần còn lại. Tiến độ 1100–1439px chữ / lề ô nhỏ hơn một chút (1100–1239 vẫn cuộn ngang, `min-width:1150px`). Cột ẩn theo quyền (`display:none`) không chiếm chỗ. Tiêu đề cột: ≥1600px 1 dòng (cột tiền / ngày 104px); riêng ≥1800px độ rộng cân lại 2026-12-07 (user chọn): Nơi lắp đặt 6% · NCC 10% · Xuất xứ 7% · Phụ trách 9% · tiền (VNĐ/USD) và 3 cột ngày 112px (ô tiền thêm `padding-right:16px` cho khỏi dính cột ngày) · Trạng thái 180px · Đánh giá 104px; hẹp hơn được xuống dòng, căn giữa dọc. Cột Trạng thái (2026-12-01): nhãn xếp DỌC (2–3 nhãn mỗi nhãn 1 dòng, nhãn trong `.st-cell` gọn 10.5px để vừa 48px), cột 180px (1100–1439: 176px; ≥1800px: 180px). Tiêu đề: "Giá trị (VNĐ/USD)", "Ngày máy về". THÊM CỘT MỚI → thêm độ rộng cho `th` của nó. Test: `e2e_fixed_cols_test.py`.

## Quản lý người dùng (nút 👥, chỉ admin)
- `users_admin.js` (window.UA) gọi Edge Function `manage-users` (`supabase/functions/manage-users/index.ts`, repo sao lưu). Hàm giữ service role, tự xác minh JWT + quyền admin; chỉ nhận origin link Vercel và Live Server (link xem trước của Vercel không dùng được).
- **Chỉ admin cần mật khẩu dữ liệu.** Quyền khác chỉ cần email + mật khẩu: khoá dữ liệu gói riêng cho từng người trong bảng `user_keys` (migration 16).
- Mật khẩu gõ vào tách bằng PBKDF2 (`CRYPTO.loginKeys`, salt `'tdmv-login-v1|' + email chữ thường`) thành `auth_pw` (Supabase chỉ thấy chuỗi này) và wrap key (không rời trình duyệt). Không cắt khoảng trắng của mật khẩu.
- Đăng nhập: thử `auth_pw`; chỉ khi bị từ chối vì sai mật khẩu mới thử mật khẩu gốc (tài khoản cũ / đặt tay trên Supabase), vào được thì tự chuyển sang `auth_pw`. Quyền khác admin mở bản gói ngay lúc đăng nhập và KHÔNG BAO GIỜ có ô nhập trong `cryptoGate`: khoá nhớ ở `localStorage['tdmv_kd']` (kèm email, chỉ người không phải admin; xoá khi Đăng xuất, khi email khác, khi là admin) nên tab mới vào thẳng. Không mở được bản gói lúc đăng nhập (`sessionStorage['tdmv_w']` = '1') → màn hình "chưa được kích hoạt, nhờ admin Đặt lại mật khẩu"; mất khoá nhớ → "Đăng nhập lại". Chỉ admin nhập mật khẩu dữ liệu (mỗi tab, sai 5 lần → PIN).
- Mật khẩu tạm sinh ở trình duyệt admin (`UA.randomPassword`); hàm chỉ nhận `auth_pw` + `wrapped`, cần tab admin đang mở khoá. Cờ `user_metadata.must_change_pw` buộc đổi mật khẩu SAU `cryptoGate` (`UA.forceChangePw`, cần khoá để gói lại). Mật khẩu tối thiểu 10 ký tự, chặn ký tự ngoài ASCII (bộ gõ tiếng Việt), ở cả nút 🔑.
- `auth_pw` = `'Aa1!'` + 64 hex (tiền tố để qua yêu cầu ký tự mật khẩu của Supabase). Đổi mật khẩu (`changeOwnPassword`): lưu bản gói mới kèm bản cũ (`wrapped_prev`) TRƯỚC, rồi `updateUser`, xong mới xoá bản cũ — đổi lỗi thì mật khẩu cũ vẫn mở được.
- Bước thử mật khẩu gốc bị bỏ khi máy đã nhớ email đã chuyển (`localStorage['tdmv_pwv']`) hoặc `LEGACY_LOGIN: false` trong `config.js`. Đã chuyển = `user_metadata.pw_v = 1`; câu đếm người chưa chuyển ở cuối migration 16.
- Đặt mật khẩu trực tiếp trên Supabase hoặc đổi email của tài khoản: đăng nhập được nhưng không mở được bản gói, phải Đặt lại mật khẩu trong app.
- Không thao tác được lên chính mình, nên luôn còn ít nhất 1 admin; hạ 1 trong 2 admin cuối phải bấm xác nhận. Thu hồi: xoá `app_users` → `user_keys` → tài khoản. Nhật ký: `user_admin_log` (migration 15), chỉ service role ghi.
- Triển khai: migration 15 → 16 → Supabase › Edge Functions: dán `index.ts` vào `manage-users`, Deploy → merge app (làm liền nhau: hàm mới + app cũ hoặc ngược lại thì thêm người lỗi). `02_users.sql` để dự phòng khi hàm lỗi.
- Test: `users_fn_test.py` (logic hàm, deps giả), `e2e_users_admin_test.py` (giao diện, hàm giả), `e2e_user_keys_test.py` (tách mật khẩu, RLS `user_keys`, đăng nhập với Supabase Auth giả có kiểm tra mật khẩu). Hàm và Auth thật chỉ thử được sau khi triển khai.

## Quyền viewer: chỉ Tổng quan + Danh sách (migration 17)
- `viewer` chỉ thấy tab `c1`, `c2`, `p1`, `p3`. `window.__tabOk(id)` (mainSrc, cạnh `showPage`) bỏ các tab khác khỏi thanh tab; `showPage` ở cả 2 phân hệ gọi nó, mở tab khác bằng code thì về Tổng quan của phân hệ đó.
- Không có nút 💳 Thanh toán trong chi tiết máy; `showPayments` thoát ngay với viewer.
- Ẩn tab KHÔNG phải bảo mật. Bảo mật thật: migration 17 cho chỉ `admin`, `editor`, `catalog_editor` đọc `payment_schedule`, `site_readiness`, `milestone_forecast_history`. Viewer vẫn nhận đủ bảng máy (Danh sách cần), nên Phân tích / Đánh giá có mở lại bằng F12 cũng không lộ gì mới.
- Tab hoặc bảng mới chỉ dành cho người sửa: thêm vào chặn ở cả 2 lớp. Test: `e2e_viewer_tabs_test.py`.

## Hiệu ứng chuyển động (`motion.js`, khối CSS "chuyển động" cuối `<style>`)
- Không thư viện ngoài. Mỗi hiệu ứng ≤ 0,4 s (biểu đồ / thanh mốc ~0,8 s). Không thêm hiệu ứng chạy mãi — ngoại lệ: dòng trễ hạn
  (`latePulse`) người dùng muốn giữ nhấp nháy.
- "Giảm chuyển động" của hệ điều hành (`MO.reduced()`): CSS tắt mọi animation / transition, JS không đếm số, biểu đồ không hiệu ứng.
- Tự động qua MutationObserver, không cần gọi: số `.kpi .val` chạy từ số cũ sang mới (bỏ qua ô dạng "8 / 12"); dải KPI hiện lần lượt
  lần đầu; ô sáng `.tab-ink` dưới tab đang chọn; `.pages` trượt ngang khi đổi `body[data-mod]`.
- Gọi tay: `MO.saved(id)` sau khi lưu (đã có trong `quSaveOne`, `saveMachine`, lưu hồ sơ Danh mục) → dòng `tr[data-mo=id]` loé xanh 1 lần
  khi bảng vẽ lại. Bảng mới muốn có hiệu ứng này thì thêm `data-mo` cho dòng. `MO.skel(n)` = khung chờ; `#moBoot` gỡ khi `mainSrc` chạy.
- Popup `.modal-bg` / `.notice-bg` luôn `display:flex`, ẩn bằng `visibility` + `opacity` (đóng mờ dần 0,12 s) — vẫn chỉ bật / tắt class `show`.
- Thanh mốc đầu popup chi tiết: `msTrack(x)` vẽ từ `DM.track(x)` (metrics.js). Số ngày giữa 2 mốc LIỀN NHAU (cả 2 có ngày): `msGaps` → `.ms-gap` trên đường nối, giữa 2 chấm (left = (i+1)/n); có ngày dự kiến → "~" nghiêng, âm → cam; ≤640px chỉ số. Test: `e2e_track_gap_test.py` (2026-11-21).
- **Tên máy bị cắt "…" chạy qua lại khi rê chuột (2026-12-07, `MO.nameRun`, motion.js cuối file):** Danh sách Tiến độ (`#tb td.name`) + Danh mục (`#mmTb td.name`). Chỉ khi ô tên `scrollWidth > clientWidth` (đo lúc rê chuột / lúc về đầu); rê dòng → chữ dòng tên trượt trái bằng `text-indent` âm (không đổi markup, dòng phụ `small` đứng yên nhờ `text-indent:0`) ~25px/s (1–10 s mỗi chiều), dừng ~1 s ở cuối, trượt về đầu cùng tốc độ, dừng ~1 s, LẶP LIÊN TỤC chỉ khi đang rê (không giới hạn lượt — ngoại lệ của "không hiệu ứng chạy mãi", dừng ngay khi bỏ chuột); "…" tắt lúc đang rê; rời dòng → về đầu mượt 0,25 s + "…" trở lại, xoá hết timer. Bỏ qua khi `MO.reduced()` hoặc thiết bị không có hover (cảm ứng); bấm dòng vẫn mở chi tiết như cũ. Test: `e2e_name_marquee_test.py`.
- Kiểm tra: `motion_test.py` (cả lượt "giảm chuyển động").

## Ô Tháng / Năm chọn nhiều (`multi_pick.js`, window.MP)
- Tổng quan (`ovMonth/ovYear`), Danh sách (`fMon/fYr`), Đánh giá (`evMonth/evYear`): `MP.make(select)` giữ nguyên ô `<select>` (id, kiểu dáng), bấm vào mở bảng ô tick; tick là lọc ngay (bắn `change`), không có nút áp dụng.
- `sel.value` = các giá trị đã tick nối dấu phẩy theo thứ tự danh sách (`'03,04'`), `''` = tất cả; gán `value` cũng được. Test: đặt `.value` rồi `dispatchEvent(new Event('change'))` — KHÔNG dùng `select_option`.
- Lọc kỳ: `DM.inPeriod(ngày, m, y)` = mọi tổ hợp tháng × năm theo ngày về NM; link `?m=03,04&y=2025,2026` (link cũ 1 tháng vẫn đúng).
- Test: `multipick_test.py`.

## Ngày dự kiến về NM (`vedukienn`) — ai tính, khi nào
- Có `venm_tt` → = `venm_tt`; chưa có nhưng có `capcang_tt` → = cập cảng + TG lãnh máy TT: trigger `machines_actual_sync` (migration 04) tính, mọi đường ghi.
- Chưa có cả hai: app tính = xuất xưởng + TG đi tàu TT + TG lãnh máy TT (form Sửa `calcDates`, nạp Excel, và ⚡ Cập nhật nhanh khi ĐỔI ngày xuất xưởng hoặc TG đi tàu / lãnh máy TT — `quShip`) rồi gửi kèm `vedukienn` + `danhgia`; trigger giữ nguyên. Xoá ngày xuất xưởng trong Cập nhật nhanh: giữ ngày về cũ. Test: `e2e_quick_test.py` [8g].
- **TG đi tàu / lãnh máy TT trống HOẶC = 0 → lấy KH** ở mọi nơi (nạp Root data, nạp Excel của app, form Sửa — ô TT = 0 hiện trống, Cập nhật nhanh, trigger nhánh cập cảng: `coalesce(nullif(lanhtt,0), lanhkh)`). Trước đây ô trống bị lưu 0 → ngày về = đúng ngày xuất xưởng / cập cảng. Sửa dữ liệu cũ + trigger: `supabase/migrations/20261103_12_tt_theo_kh.sql` (PHẦN 1 xem trước, PHẦN 2 sửa). Test: `e2e_quick_test.py` [8h].
- **⚡ có ô TG đi tàu TT (`ditautt`) + TG lãnh máy TT (`lanhtt`)** (2026-11-27, chỉ 1 máy — nhiều máy không có): **cột ⚡ ghi thẳng** cùng ngày thực tế (danh sách cột ⚡ cho việc chặn ghi phía máy chủ phải có 2 cột này, kèm `vedukienn` + `danhgia`). Chỉ hiện khi chưa về NM (kể cả ngày về đang gõ trong popup); đã cập cảng → ẩn đi tàu (trigger tính), lãnh máy → trigger tính ngày về; `domestic` → 1 ô "TG vận chuyển TT" = `ditautt` (lãnh máy, KH không đụng). Trống / 0 → lưu số KH (như form Sửa), không ghi nếu giá trị thực dùng không đổi. Chưa cập cảng + có xuất xưởng → `quShip` tính `vedukienn` + `danhgia`. Quyền `dE('ditautt')` / `dE('lanhtt')`, không sửa được thì ẩn. Số nguyên 0–9999 (sai: chặn), > 365: cảnh báo. Test: `e2e_quick_test.py` [8i].
- **Ngày NCC xác nhận chế tạo `ngay_xn_ct` (2026-11-28, migration 29, cột thường không mã hoá, nhóm quyền `dates`):** máy CHƯA có xuất xưởng (và chưa cập cảng / về NM TT) → `vedukienn` = mốc + TG đi tàu TT + TG lãnh máy TT + CTM (Working day = yes: `workday(mốc + đi tàu + lãnh máy, CTM)`, giống KH) — mốc = `ngay_xn_ct`, không có thì `tamungtt`, không có cả hai → trống. Một chỗ tính: `calcCore(…, start, act)` (form Sửa `calcDates`, `dvDerive` hàng chờ duyệt, `readAll` nạp Excel, `quShip` ⚡). Có xuất xưởng: như cũ; `vekh` không đổi. Máy cũ không tính lại hàng loạt (chỉ khi lưu lần tới). ⚡: ô chỉ hiện ở 1 máy chưa xuất xưởng / cập cảng / về NM (theo giá trị đang lưu, `quXnShow`); đổi ô này, tạm ứng TT, hoặc TG đi tàu / lãnh máy TT (máy chưa xuất xưởng, có mốc — giống form Sửa) → gửi kèm `vedukienn` + `danhgia`; xoá hết mốc → giữ ngày về cũ; trình tự: ≥ đặt hàng, ≤ xuất xưởng (`quSeq`), ngày ở tương lai: cảnh báo (`QU_FUT`). Nạp Excel: file của app không có cột (hàm `import_machines_by_id` chưa có cột → giá trị DB giữ nguyên); cột tự thêm vào file bị BỎ QUA; `importMachines` tính lại ngày về theo `ngay_xn_ct` ĐANG LƯU (máy có tạm ứng TT, chưa xuất xưởng → ngày về theo tạm ứng TT, kể cả máy cũ chưa từng lưu lại). Hàng chờ duyệt: `tamungtt` + `ngay_xn_ct` là đầu vào (`INPUTS`) CHỈ khi `__hasXN()`; `dvDerive` biết máy đã cập cảng / về NM qua `_id` ẩn của bản hiện tại (getter). **Chưa chạy 29: `hasXN()` = false → ô ẩn, không gửi cột, cả quy tắc mốc tạm ứng TT cũng tắt (app như cũ).** Test: `e2e_ncc_confirm_test.py`.

## Hình thức mua — Tiến độ máy về (migration 13, `hinh_thuc_mua`, `hinh_thuc_can_xn`)
- `import` Nhập khẩu trực tiếp · `agency` Qua đại lý · `domestic` Trong nước; trống = chưa chọn. Quyết định theo việc máy CÓ khâu nhập hàng không, KHÔNG suy từ Xuất xứ (nơi sản xuất; máy ngoại mua qua đơn vị trong nước vẫn là nhập khẩu / đại lý, và một số máy VN qua agency vẫn có lãnh máy). Hai cột không mã hoá.
- `domestic`: ẩn tàu chạy + cập cảng (⚡) và 4 ô đi tàu / lãnh máy (form Sửa), thay bằng 1 ô TG vận chuyển lưu vào `ditaukh = ditautt`, `lanh = 0`; thanh mốc bỏ Cập cảng (`DM.track`). Công thức ngày về không đổi: tổng đi tàu + lãnh máy. Form Sửa không cho đổi sang `domestic` khi máy còn ngày tàu chạy / cập cảng.
- `DM.missingTransit`: máy import / agency chưa về NM mà TG đi tàu / lãnh máy (TT, trống thì KH) = 0 → cảnh báo. Không chặn lưu.
- `hinh_thuc_can_xn = true`: giá trị do migration gợi ý. Chỉ tắt khi người dùng TỰ chọn: ⚡ (ô để trống, chọn mới tính), form Sửa khi bấm Lưu, hoặc nạp Excel đổi giá trị. Sửa ngày ở ⚡ không xác nhận.
- Chưa chạy migration: `hasPT()` = false, mọi phần tự ẩn, app chạy như cũ (nên merge app trước, chạy SQL sau). Test: `e2e_purchase_test.py`.

## Thương hiệu — Tiến độ máy về (migration 18, `thuong_hieu`)
- Mã hoá trong gói `sec` như NCC / Model: `SEC.machines.f` chỉ thêm `thuong_hieu` khi dòng đọc về có cột (trong `clean`), để chỗ ghi lại cả gói (⚡, cắt tên, `writeTrack`) không gửi cột chưa tồn tại. Chưa chạy 18: `hasTH()` = false, ô / cột / Excel tự ẩn.
- Bảng Danh sách: cột "Thương hiệu / NCC" (`thCell`): thương hiệu ở trên, NCC dòng nhỏ dưới (user chọn 2026-11-10); máy chưa có thương hiệu thì chỉ NCC như cũ. Cột vẫn sắp theo NCC. Có trong form Sửa (ô chọn, gợi ý thêm thương hiệu bên Danh mục), chi tiết máy, tìm kiếm, Excel (cột trước "Nhà cung cấp"; file không có cột thì giữ giá trị).
- Đồng bộ Danh mục: `thuong_hieu` ↔ `manufacturer`, quy tắc giống model (Danh mục trống thì điền, khác thì vào ⚖️ Lệch). Máy đã liên kết mà Tiến độ trống: admin bấm 🔗 Danh mục › 🏷 Điền thương hiệu từ Danh mục (`csBrand`, ghi bằng `writeTrack`). Migration không điền dữ liệu cũ (giá trị Danh mục đã mã hoá). Test: `e2e_brand_test.py`.

## 🎨 Màu dùng chung + thẻ KPI có hình nhỏ (`chart_theme.js`, window.VZ) — CHỈ HIỂN THỊ
- User yêu cầu: tối ưu giao diện KHÔNG được đụng dữ liệu, KHÔNG đổi logic tính toán; đổi màu/bố cục thì hỏi ý kiến.
- Bảng màu từ skill dataviz (8 màu chuẩn, bước riêng cho sáng/tối), thứ tự vòng đời đã chạy validate_palette.js cả 2 chế độ:
  đặt hàng/chế tạo tím · vận chuyển ngọc · quá hạn cam · đã về xanh dương · lắp đặt vàng · thử nghiệm hồng · vận hành xanh lá; đỏ = Trễ.
  Trạng thái ngày về: chờ về tím, sắp về ngọc, quá hạn cam, đã về xanh dương (cùng màu giai đoạn tương ứng).
- `VZ.life(k)` / `VZ.lifeInk(k)` / `VZ.arrival(k)` / `VZ.evalc(k)` / `VZ.cat(i)` / `VZ.one()` — đọc lúc vẽ (theo chế độ).
  CSS `--lc-*`, `--lci-*` (chữ), `--ar-*`; các biến cũ `--st-inst/--st-test/--st-oper/--st-over` được đặt lại theo bảng này.
  `const C` (trạng thái ngày về), `DGC` (đánh giá), `LCC` (Danh mục) là getter gọi VZ.
- Hình nhỏ: `VZ.spark`, `VZ.segbar`, `VZ.bullet` (mục tiêu đúng hạn 80%, vùng <60 / 60–80 / ≥80 — cùng ngưỡng tô màu cũ),
  `VZ.cols`, `VZ.delta`. Tổng quan Tiến độ: `kpiViz()` — xu hướng 6 tháng dùng `ovRowsAllTime()` (mọi kỳ, có ghi "mọi kỳ").
  Con số trên thẻ giữ nguyên (`DM.kpis`). Test: `e2e_ui_theme_test.py`.
- Tổng quan Danh mục (bước C, `drawOverview/updOverview`, ECharts — không còn Chart.js ở trang này):
  thanh **Vòng đời** (đoạn theo thứ tự LC, bấm → `mmGo({co,st})`) · **treemap** Nhà máy → Chuyền → Máy (`#mmTm`, giá trị / số máy,
  1 tông xanh dương `VZ.seq` theo giá trị — không dùng màu trạng thái; lọc 1 nhà máy thì cấp 1 là chuyền; bấm máy → `mmShow`) ·
  **Top 10 NCC** + **Nhóm** (7 nhóm + "Khác") thanh ngang 1 màu. Đổi sáng/tối: `setTheme` phát sự kiện `themechange` để vẽ lại.
  Test: `e2e_catalog_overview_test.py`, `onescreen_mmtb_check.py`.
- 🏅 Đánh giá — Bảng điểm NCC (bước D1, `drawScorecard / renderScTable / drawScMatrix`): cột Đúng hạn = bullet (vùng C <50% · 50–80% · A ≥80%,
  vạch mục tiêu 80% — đúng ngưỡng `DM.supplierGrade`), cột **Lịch sử giao** (1 chấm / máy đã về theo thời gian: xanh đúng/sớm, vàng trễ ≤7, đỏ >7),
  **Ma trận NCC** (ECharts scatter: x % đúng hạn, y TB ngày trễ đảo trục, bong bóng = số máy đã giao, màu hạng; NCC trùng vị trí 1 nhãn "Tên +n";
  bấm → `showMachines`). Hạng / % / ngày trễ không đổi. Test: `e2e_supplier_matrix_test.py`.
- 📅 Kế hoạch — **Lịch nhiệt 90 ngày** (bước D2, `plDrawCal(L)` gọi trong `plDrawLook`, `#plCal`): cột = tuần, hàng = thứ, ô = số máy dự kiến về NM
  (cùng danh sách `DM.lookahead`), màu `VZ.seq` (đậm/nổi = nhiều máy), viền đỏ = ngày có máy `o.red`, chấm = hôm nay, hàng cuối = tổng tuần;
  bấm ô → cuộn tới thẻ máy (`.pl-m[data-mid]`, nháy sáng). Test: phần [1b] trong `e2e_planning_test.py`.
- 📅 Kế hoạch — **Dòng tiền** (bước D3): nút `Theo tháng | Luỹ kế (đường S)` (`PL.cmode`). Theo tháng = cột 5 loại đợt, 1 trục (bỏ đường luỹ kế trục phải).
  Đường S (`plSCurve / plDrawScurve`, 6 tháng trước → 12 tháng tới): Kế hoạch luỹ kế (planned_date, không có thì ngày mốc như DM.cashflow),
  Thực tế đã trả luỹ kế (paid_date; paid_amount trống = đủ số tiền đợt), Dự báo = đã trả + cumulative của `DM.cashflow` (không đổi). Test: phần [3] `e2e_planning_test.py`.
- 📊 Tổng quan — thẻ **Cần chú ý**: nút `Danh sách | Chênh lệch` (`ATT_MODE`, bước D4, `attVariance(rows)`): thanh 2 chiều quanh 0 theo IBCS,
  đã về = ngày về TT − KH (đặc), chưa về = dự kiến − KH (viền), quá hạn chưa xác nhận = `DM.delay().days` (sọc ⚠); đỏ trễ / xanh sớm;
  xếp trễ nhất → sớm nhất, máy thiếu ngày KH đếm riêng, bấm → `showDetail`. Test: phần [2b] `e2e_ui_theme_test.py`.
- Bước E (hoàn thiện): **đã gỡ Chart.js** — toàn app chỉ ECharts. "Máy về theo tháng" (`drawMonth` trong initP1) = cột chồng 4 trạng thái + đường Trễ, 1 trục;
  "Trạng thái thiết bị" (`updateStatusChart`) = thanh ngang theo trạng thái ngày về, chia đoạn theo đánh giá (+ "Chưa đánh giá"), cùng số `statusRings()`.
  Tiền rút gọn dùng chung **`VZ.money(v, cur)`**: ≥1 tỷ "12,3 tỷ ₫" (≥10 tỷ không lẻ), ≥1 triệu "850 tr ₫", USD "$1,25M"/"$850K" — `tyT`, `plB`, `vTxt` gọi nó;
  bảng chi tiết vẫn số đầy đủ. Mọi ECharts tự bật `aria` (chart_theme.js bọc echarts.init); motion.js tắt hiệu ứng khi "giảm chuyển động".
  Trạng thái trống: `.dm-hint` (📭 + câu có gợi ý việc cần làm) / `.dm-empty` (ổn, xanh). Phân tích: hàng NCC/Xuất xứ cao vừa nội dung (`max-height:58%`),
  đang xem bản đồ thì `#p2.an-mapmode` giữ chiều cao cũ. Thẻ "Giá trị theo NCC" dùng `--vz-one` (xanh dương 1 màu, biến của chart_theme.js).
- Đổi sáng/tối (`themechange`): vẽ lại `OV_HOOKS` (Tổng quan, Phân tích), Kế hoạch (`plDrawMta/Cash/Look`), ma trận NCC, Tổng quan Danh mục.

## ⛓ Ghi chú chuyền (migration 19) + 🎲 mã ngẫu nhiên
- `production_lines.notes` (`supabase/migrations/20261112_19_line_notes.sql`): loader dò cột (`select('notes')`) TRƯỚC khi giải mã chuyền; có cột thì
  `SEC.production_lines.f` thêm `notes` (mã hoá cùng tên chuyền) và `MM.hasLineNotes = true`. Chưa chạy 19: ô Ghi chú ẩn (`need:` trong LIB.lines), app chạy như cũ.
- Hiện ghi chú khi chọn chuyền: `lineLbl(l)` = "Tên — ghi chú (≤40 ký tự)" (window.__lineLbl) ở ô Chuyền form máy, ô lọc Danh sách, hộp Đưa vào… (arrange.js);
  dòng ⓘ dưới tên chuyền ở 🧩 Sắp xếp; rê chuột ô Chuyền ở Danh sách / treemap. `x.line_notes` gắn vào máy trong deriveMmtb.
- Mã ngẫu nhiên `randCode(prefix, used)` = `<mã nhà máy>-XXXX` (bảng `CODE_ABC`, bỏ 0 O 1 I L), không trùng: Thư viện Nhà xưởng / Chuyền (`gen:1` → nút 🎲,
  thêm mới tự điền, đổi nhà máy đổi tiền tố nếu chưa sửa tay, Sửa không tự đổi) và **mã tạm máy Danh mục** (`tempCode`, cả catalog_sync qua `__tempCode`).
  Không mã nào bị đổi tự động. **Chuẩn hoá mã tạm cũ** (tab Mã máy, admin): `oldTemps()` = máy `code_temp` mà mã không khớp
  `NEW_FMT` (`<NM>-XXXX`) → nút "🎲 Chuẩn hoá N mã tạm cũ" → `libConvertCodes` tạo sẵn mã mới (không trùng mã hiện có + legacy_code),
  xem trước từng dòng `#cvPrev` (qua `confirmBox({extra})`) rồi `setCode` từng máy (mã đầu tiên giữ ở `legacy_code`). Mã kế toán
  (`code_temp=false`) và `ma_may` Tiến độ không đụng; Tiến độ liên kết bằng `tracking_machine_id` nên tự hiện mã mới.
  Test: `e2e_line_notes_test.py`.
- **Mã chuyền 5 ký tự** (2026-11-13): `randCode(prefix, used, n)`; field `gen` = số ký tự (Nhà xưởng `gen:4`, Chuyền `gen:5` → `DTR-7K4MQ`).
  **Chuẩn hoá mã chuyền cũ**: `oldLines()` = chuyền không khớp `LINE_FMT` (`<NM>-XXXXX`), bỏ `PHUTRO` và dòng `__locked` → nút
  "🎲 Chuẩn hoá N mã chuyền cũ" (tab Chuyền) → `libConvertLines` xem trước `#cvPrev` rồi update từng chuyền; gói `sec` phải đủ
  `name` + `notes`; mã cũ nối vào Ghi chú ("Mã cũ: L1") khi có cột notes. Máy trỏ chuyền bằng `line_id` nên không phải sửa máy.
  Mã Nhà xưởng KHÔNG chuẩn hoá (user chưa yêu cầu).

## 📋 Nhân bản máy (2 phân hệ)
- Form ➕ Thêm có ô "Sao chép từ máy có sẵn…" (`clonePicker(host, list, onPick, onClear, srcTitle)` trong mainSrc, dùng chung; tìm không dấu, ↑↓ Enter);
  chi tiết máy có nút 📋 Nhân bản (`cloneMachine(i)` / `mmClone(id)`). Form Sửa không có ô này. Lưu vẫn qua đường Thêm máy (mã hoá, kiểm tra như cũ).
- Tiến độ (`fillFromClone`): chép tên, phụ trách, SL, công suất, thương hiệu, NCC, xuất xứ, model, đơn giá, hình thức mua, số ngày KH (ctu/đi tàu/lãnh máy/CTM),
  working day; để trống mã máy, serial, mọi ngày, TG đi tàu/lãnh máy TT, giải trình. Ô Nơi lắp đặt tô viền nhắc (`cloneHl`).
- Danh mục (`openForm(x, true)`): chép mọi trường form trừ mã (cấp mã tạm mới), serial, máy cha, ngày duyệt, ngày NT, mốc, ghi chú, cần bổ sung; trạng thái Kế hoạch.
- Test: `e2e_clone_test.py`. Kèm sửa: `.add-grid` cột `minmax(0,1fr)` để form không tràn ngang trên điện thoại.

## 🧩 Sắp xếp — Danh mục MMTB (`arrange.js`, trang `#c4`, không cần migration)
- Cấu trúc: Nhà máy → Chuyền (`production_lines`) → ⭐ máy chính (`role=main`) / ◇ máy phụ (`auxiliary`) → ↳ máy con (`sub_unit`, có `parent_machine_id`).
  Chuyền trọn gói = 1 máy chính mang tên chuyền + máy con; chuyền ghép = nhiều máy chính/phụ. Thiết bị dùng chung xếp vào chuyền
  **Phụ trợ** (mã `PHUTRO`, mỗi nhà máy 1 chuyền, tạo bằng nút ＋ — tên chuyền mã hoá qua `__seal('production_lines')`).
- Chỉ ghi `line_id, area_id, parent_machine_id, role, sort_order` (không nằm trong sec → không cần __seal), từng máy, chống ghi đè bằng `version`.
- Chuyển 1 máy = cả nhánh con đi theo (cùng chuyền); xưởng lấy theo `production_lines.area_id`, chuyền chưa gắn xưởng thì giữ xưởng cũ.
  Máy con đưa ra chuyền → `auxiliary` (chuyền chưa có máy chính thì `main`); gỡ ra → về "Chưa xếp" (line_id null).
  Chặn vòng tròn cha-con và khác nhà máy. ⚠ Cần xem lại: máy con khác chuyền máy cha (có nút sửa), máy cha khác nhà máy, chuyền chưa có máy chính.
- Thao tác: tick + 📦 Đưa vào… (chuyền / làm máy con / đặt vai trò / gỡ ra), kéo-thả trên máy tính, ▲▼, ↩ Hoàn tác (9 giây).
  Giao diện: thanh tiến độ "Đã xếp x / y máy", thẻ chuyền viền màu theo xưởng (Phụ trợ màu ngọc) + đếm ⭐◇↳ + thanh trạng thái nhỏ,
  cây có đường nối (ul.ar-kids), hộp chờ xếp có lọc + "Chọn tất cả máy đang lọc", thanh nổi có nút nhanh ⭐ / 📥, vùng thả có nhãn,
  dòng vừa xếp nháy 1 lần. Trạng thái chỉ là chấm màu (chữ chỉ hiện khi khác "Đang vận hành"); nhãn/màu lấy từ `__mmCtx().lcl/lcc`.
  Điện thoại: 2 tab Cây chuyền / Chưa xếp. mmtbSrc đưa ngữ cảnh qua `window.__mmCtx()`; viewer không thấy tab (không có trong VIEW_TABS).
- **Editor: nháp + gửi duyệt (2026-11-25):** người không phải admin mà `CR.must('mmtb','arrange')` → mọi thao tác chỉ vào nháp (`S.drafts`, phủ lên dòng thật, lưu localStorage `ar-draft:<email>:<nhà máy>`), viền đứt + "📝 nháp"; thanh "📝 Nháp: N máy thay đổi" + 📨 Gửi duyệt (N máy) + Bỏ nháp (xác nhận trên thanh); ↩ Hoàn tác trả nháp về trước thao tác cuối. Gửi → yêu cầu `arrange` (xem 📨 Hàng chờ duyệt); máy trong yêu cầu đang chờ của mình hiện ⏳. Vị trí (chuyền / khu vực / máy cha / vai trò) đi theo NHÓM: before gửi đủ nhóm, gộp — lần mới đổi vị trí máy nào thì bỏ hết khoá cũ của máy đó, duyệt "lấy đề xuất" ghi đủ nhóm (DB check role = sub_unit ⇔ có máy cha). Nháp trỏ tới chuyền / máy cha đã xoá → bỏ máy đó khỏi nháp. Admin / chưa chạy 26 ghi thẳng như cũ. Chuyền Phụ trợ (＋) vẫn tạo thẳng.
- Test: `e2e_arrange_test.py` (admin), `e2e_change_requests_test.py` [2] + [7] (editor nháp / duyệt).

## Ô chọn trong form + Nhà máy lấy từ thư viện (migration 14)
- `combo.js` (`CB.make`): ô chữ có danh sách xổ, gõ không dấu để lọc, vẫn gõ được giá trị mới; gần giống giá trị đã có thì nhắc "Có phải … không?", không chặn. Danh sách lấy từ dữ liệu đã giải mã trong trình duyệt, không có bảng riêng: giá trị tự mất khi không còn máy nào dùng. Dùng cho `f_pt`, `f_xx`, `f_th` (thêm thương hiệu Danh mục), `f_ncc` (thêm thư viện NCC), `m_origin`, `m_brand`, `m_eng`, `m_mgr`, `m_capu`. Thêm (2026-11-13): `f_ten`, `f_cs`, `m_name` (Model KHÔNG xổ — user: không phải thư viện; hint:false — tên máy hay chỉ khác số thứ tự; nguồn cả 2 phân hệ).
- `CB.select(sel, { add })` (2026-11-13): biến `<select>` thư viện thành ô gõ để tìm `#<id>_q`, CHỈ nhận giá trị trong danh sách. `<select>` vẫn giữ
  giá trị (class `cb-src`: opacity 0, 1px — vẫn select_option / đọc .value được); `.value`/`.selectedIndex` bị ghi đè trên phần tử để code đặt giá trị
  hay đổi innerHTML đều cập nhật chữ (MutationObserver). Rời ô: khớp đúng 1 dòng (fold) thì chọn, trống thì bỏ chọn, còn lại trả giá trị cũ.
  Dùng cho `m_sup`, `m_type`, `m_group`, `m_area`, `m_line`, `m_parent`, `f_nld`. `add` = `libQuickAdd('sup'|'type'|'group', text)` (chỉ admin):
  gõ giá trị chưa có → nút "➕ Thêm … vào thư viện" → insert (NCC mã hoá qua `__seal`), cập nhật MM tại chỗ + thêm <option> + chọn luôn; trùng tên (fold) thì chọn mục có sẵn.
  Test: `e2e_form_pick2_test.py`.
- `f_nld` (Nơi lắp đặt) là `<select>`, chỉ chọn nhà máy đang hoạt động trong thư viện (`siteFill`). Giá trị lưu vẫn là chữ: cách ghi nhiều máy của công ty đó đang dùng, công ty chưa có máy thì lưu mã. Máy đang ghi cách khác / nơi lạ giữ nguyên khi mở Sửa. Nạp Excel không qua ô này.
- Thêm nhà máy: Danh mục › Thư viện › 🏭 Nhà máy, không sửa code. `DM.setCompanies(companies)` chạy trong `loadMmtb`, nhận theo mã + tên; 6 công ty gốc giữ cách nhận và thứ tự (`CO_ALIAS`, `CO_BASE`), đọc thư viện lỗi thì dùng 6 công ty này. Mã máy: `machine_company_code` đọc bảng `companies` từ migration 14; chưa chạy thì nhà máy mới nhận KXD. Hai bên phải giữ cùng quy tắc.
- Mã nhà máy 2–4 chữ in hoa (định dạng Mã máy), không dùng KXD (`DM.companyCodeOk`). Bộ lọc công ty ở Tổng quan vẽ một lần, cần tải lại trang mới thấy nhà máy vừa thêm. Test: `e2e_form_pick_test.py`.

## Quy ước làm việc
- Ô ngày (flatpickr) gõ tay được: 26/09/2026, 26/9/2026, 26-9-2026, 26.9.2026, 26092026, 26/9/26 (→ 20yy); sai -> trả giá trị cũ. Ô năm trong lịch có danh sách 2015…năm nay+10; tháng tiếng Việt dạng "Tháng 9". MỘT chỗ duy nhất: khối script bọc `window.flatpickr` ngay sau khi nạp flatpickr trong `index.html` (không sửa từng chỗ gọi; audit_log.js cũng đi qua đó). Chỉ UI — giá trị lưu vẫn YYYY-MM-DD.
- Migration mới = file mới trong `..\supabase\migrations\` (không sửa file đã có). Thư mục `supabase\` nằm CẠNH repo app
  (`01.Machine Tracking\supabase\`), không thuộc repo app công khai; được sao lưu trong repo riêng tư ở `01.Machine Tracking\`
  cùng bộ test. Dữ liệu thật / email thật để ở `..\_du_lieu_goc\` — KHÔNG đưa lên git nào.
- Người dùng tự chạy migration trên Supabase và tự commit / push; hỏi trước khi làm gì trên Supabase thật.
- Làm trên nhánh riêng; lập kế hoạch và chờ xác nhận trước khi code.
- Bộ test (Playwright + PGlite) để ở `..\_dev_tests_TienDoMayVe\` (ngoài repo): `python <test>.py <thư mục app>`.

## Triển khai Mã máy (code đã merge vào `main` — commit dce2af5)
1. Supabase > SQL Editor: chạy `20261031_05_machine_code.sql` (bỏ qua nếu đã chạy) rồi `20261031_07_machine_code_on_arrival.sql`.
   Lần chạy đầu 07 gỡ mọi mã do 05 tự cấp; câu kiểm tra cuối file phải ra `co_ma = 0`.
   Trước khi chạy 07: 📂 Nạp Excel báo "cần chạy 05 rồi 07" (không ghi gì); KHÔNG bấm 🏷.
2. Admin bấm 🏷 Cấp mã máy → Tải file đề xuất `DeXuat_MaMay_YYYY-MM-DD.xlsx` (sheet 2: máy quá hạn chưa xác nhận) → duyệt → tick "đã duyệt" → Ghi mã.
   Nên làm ngay sau bước 1 để STT trong năm theo đúng thứ tự ngày về.
3. Chạy `20261031_08_machine_code_arrived_check.sql` (dừng lại nếu còn máy đã về chưa có mã).
4. Từ đây: nhập Ngày máy về NM TT là máy có mã. File Excel xuất trước bản này không nạp lại được — xuất file mới.

`20261031_06_machine_code_not_null.sql` đã bỏ (chưa từng chạy) — thay bằng 08.

## ✂️ Tách máy Danh mục (2026-11-13, `mmSplit`)
- Nút ✂️ Tách máy trong chi tiết máy Danh mục (cùng quyền với Nhân bản), chỉ hiện khi `splitMax(x)` ≥ 2. `splitMax` = max(quantity Danh mục,
  SL Tiến độ − số máy đã tách từ máy này [source_ref "Tách từ <mã>"]) (2026-11-14). Chọn số máy 2…splitMax; máy gốc giữ quantity = splitMax − (n−1),
  mỗi máy chọn Khu vực / Chuyền / Ghi chú vị trí (nối vào notes "Vị trí: …").
- Máy gốc: giữ mã, serial, giá trị hợp đồng, liên kết `tracking_machine_id`; đổi area/line, quantity 1 (notes trong sec → mã hoá lại cả gói `SEC.mmtb_machines.f`).
- Máy mới: chép cột + trường sec, mã tạm `randCode`, `code_temp`, chép mốc `delivery_milestones`; để trống serial, asset_code, contract_amount
  (tổng không nhân đôi); không liên kết Tiến độ (UNIQUE); `source_ref` = "Tách từ <mã gốc> · <nguồn gốc>". Bên Tiến độ không đổi. Test: `e2e_sync_split_test.py`.
- Ghi qua `mmSplitWrite(x, plan, opt)` (dùng chung với duyệt yêu cầu tách); editor: gửi yêu cầu `split` thay vì ghi (mục 📨 Hàng chờ duyệt).

## 📏 Thư viện Đơn vị (2026-11-13, migration 20 `mmtb_units`)
- Bảng `mmtb_units (name unique, sort_order)`, mọi người xem, admin sửa; nạp sẵn 10 đơn vị chuẩn (kg/h … m³). Loader → `MM.units`, `MM.hasUnits`.
  Chưa chạy 20: mọi ô đơn vị như cũ (Danh mục ô gõ combo; Tiến độ dùng danh sách chuẩn `CAP_STD`).
- Tab 📚 › 📏 Đơn vị (`LIB.units`, `needs20`). Sửa được tên (2026-11-14): đổi tên → mã hoá lại từng máy Danh mục đang dùng (capacity_unit trong sec) + `mmtb_equipment_types.default_unit`; Tiến độ (congsuat mã hoá, dạng chữ) giữ nguyên.
- Danh mục: có thư viện thì `m_capu` là `<select>` + `CB.select` (admin ➕ `libQuickAdd('unit')`); `unitOpts(sel, cur)` thêm đơn vị cũ
  của máy "(chưa có trong thư viện)" để không mất; đơn vị cũ viết khác (VD tấn/h) được nhận là đơn vị chuẩn (t/h) khi mở Sửa.
  Loại thiết bị: `default_unit` kiểu `unit` (select từ thư viện).
- Tiến độ: ô Công suất = `f_csv` (số) + `f_csu` (CB.select đơn vị); `f_cs` (hidden) vẫn là giá trị đọc/ghi/lưu "3000 kg/h"
  (setter `.value` tách ra 2 ô qua `__capSplit`, sửa 2 ô thì ghép lại). Không tách được (VD "khoảng 3 tấn") → giữ nguyên + dòng `#f_csOld` cho tới khi nhập số.
- `CB.select`: khi gõ, dòng khớp nguyên văn → bắt đầu bằng → khớp không dấu (hoặc dòng đầu) được bôi sáng, Enter chọn luôn. Test: `e2e_units_test.py`.

## Danh sách Danh mục phẳng (2026-11-13)
- `renderList`: chế độ mặc định `sortK='__tree'` nay là danh sách PHẲNG (nhà máy → sort_order → mã máy), không thụt lề / không gom con dưới cha.
  Máy cha: nhãn `.mm-kidtag` "🧩 N bộ phận con" (title = tên các máy con); máy con: `small.mm-of` "↳ thuộc: <máy cha>" (bấm mở máy cha).
  Phân cấp cha-con chỉ xem / chỉnh ở 🧩 Sắp xếp và mục Bộ phận con trong chi tiết. `treeIdx` vẫn tính (không còn dùng cho danh sách). Test: `e2e_flat_list_test.py`.

## Tổng quan Danh mục đếm theo máy cha + 🩺 Kiểm tra dữ liệu (2026-11-13)
- `updOverview`: `all` = máy theo nhà máy; `rows` = chỉ máy gốc (`rootOf(x) === x`); bộ phận con không tính thành máy riêng (thẻ Tổng thiết bị ghi
  "gồm N bộ phận con"). Giá trị nhánh (máy + bộ phận con) cộng vào máy gốc (`brVal`) cho treemap / nhóm; Tổng giá trị = mọi hồ sơ; Top NCC dùng
  giá trị riêng từng hồ sơ (`ownVal`). Thẻ Chuyền = chuyền `is_active !== false` (+ "N ngừng").
- Biểu đồ "Thiết bị theo nhóm": đủ nhóm thư viện theo `sort_order` (kể cả 0 máy) → nhóm lạ "⚠ …" → "(chưa có nhóm)"; nút Số máy / Giá trị
  (`grMode`); bấm thanh → `mmGo({co, grp})` (`grp:'__none'` = chưa có nhóm). Ô lọc Nhóm ở Danh sách cũng theo thư viện + nhóm lạ + chưa có nhóm.
- 📚 › 🩺 Kiểm tra dữ liệu (`LIB.health`, `admin:true` — tab ẩn với người không phải admin): `dataIssues()` (`window.__dataIssues`) rà dữ liệu đã giải mã,
  chỉ đọc. Nhóm kiểm tra: máy cha mất / vòng lặp / con khác nhà máy / con khác chuyền với cha · chuyền / khu vực thuộc nhà máy khác · khu vực khác
  xưởng của chuyền · máy vận hành trên chuyền ngừng · nhóm / loại / đơn vị không có trong thư viện · NCC mất · vận hành chưa có ngày NT · có ngày NT
  mà trạng thái còn trước · trùng serial · chưa giải mã · liên kết Tiến độ mất / lệch nhà máy · máy Tiến độ đủ điều kiện chưa sang · trường lệch ·
  Tiến độ không xác định nhà máy · Cần bổ sung. (Vai trò ⇔ máy cha đã được ràng buộc DB `mmtb_machines_check1` nên không kiểm.) Test: `e2e_overview_health_test.py`.

## Popup chỉ đóng bằng ✕ + không tải lại trang (2026-11-14)
- Popup có ô nhập / sửa chỉ đóng bằng ✕ hoặc Hủy: `addBg` (form Tiến độ) và `mmBg` (form Danh mục) bỏ hẳn đóng-khi-bấm-ngoài; `mBg` (popup chung)
  chỉ đóng khi bấm ngoài nếu `window.mBgEditing()` = false (không có form / textarea / select / input). Popup chỉ xem (chi tiết, xem trước) vẫn đóng khi bấm ngoài.
- Không `location.reload()` sau xoá máy (`askDelete` → splice DATA + `quAfterSave`), khôi phục thùng rác (`refreshOne` + `quAfterSave`), nạp Excel
  (`window.__reloadDelivery()` đọc lại toàn bộ tại chỗ). Tab, bộ lọc, `pageNo` giữ nguyên. Chỉ tải lại trang khi người dùng tự bấm (🔄, đổi ngôn ngữ, đăng xuất, mã hoá…).
- Danh mục `reload()`: giữ `scrollY`, `scrollTop` các `.tablewrap`, nhóm 🩺 đang mở. Test: `e2e_stay_put_test.py`.

## Tên gọi khác dưới tên + Mã máy chỉ sửa mã + Lấy tên Tiến độ (2026-11-14)
- Danh sách Danh mục: dòng nhỏ dưới tên = tên gọi khác (`aliasTxt(alias_names)` "a · b") + 🔗 nếu liên kết — KHÔNG còn model. Danh sách Tiến độ:
  máy đã liên kết có tên gọi khác bên Danh mục thì hiện thay dòng công suất (không có thì giữ công suất). `window.__dRender` vẽ lại Tiến độ sau `reload()` Danh mục.
- 📚 › 🏷 Mã máy: bấm tên không mở chi tiết nữa — chỉ ✏️ sửa mã.
- 🩺 nhóm `name_diff` có nút "🔄 Lấy tên Tiến độ cho N máy" (`syncLinkedNames`): xem trước rồi `CS.apply` chỉ với `name` + `alias_names` (không đụng trường khác). Test: `e2e_alias_show_test.py`.

## Đơn giá 1 set + chia giá trị khi tách máy (2026-11-14)
- Ô giá trong form = ĐƠN GIÁ 1 set; DB vẫn lưu TỔNG (= đơn giá × SL) nên báo cáo / Excel / đồng bộ không đổi. Dữ liệu cũ (user xác nhận) là tổng.
  Tiến độ: `f_vnd` / `f_usd` (`unitSet`, `totalOf`, `priceTot` → `#f_tot` "Tổng cho N set"); Danh mục: `m_amt` (`mmTotal`, `mmTot` → `#m_tot`).
  Mở Sửa: đơn giá = tổng ÷ SL, số chính xác giữ ở `dataset.exact` → lưu lại không đổi gì thì tổng giữ nguyên (không lệch do làm tròn).
- Hiển thị: SL ≥ 2 thì dưới giá tổng có `small.unit-p` "… / set" (danh sách Tiến độ: VNĐ + USD; danh sách Danh mục; chi tiết 2 phân hệ).
- ✂️ Tách máy: mỗi máy có ô Giá trị hợp đồng (`.sp-val`); ô trống chia đều phần còn lại (máy gốc / ô trống đầu nhận phần lẻ), gợi ý "≈ …";
  tổng các ô phải bằng giá trị ban đầu. Đồng bộ (`plan`): so giá trị Tiến độ với tổng máy gốc + các máy "Tách từ <mã>" cùng loại tiền. Test: `e2e_unit_price_test.py`.

## Xoá chuyền trả máy ra + tiền chỉ số nguyên (2026-11-14)
- `libDel('lines', …)` → `libDelLine`: không chặn khi còn máy; xác nhận "N máy trong chuyền sẽ được trả ra" → `mmtb_machines.line_id = null`
  (cột không mã hoá, mọi thông tin khác giữ nguyên) rồi xoá chuyền. Các thư viện khác vẫn chặn xoá khi đang dùng.
- Tiền hiển thị dạng đầy đủ chỉ số nguyên (giá trị hợp đồng, Giá trị USD, đơn giá 1 set, "Tổng cho N set", ô đơn giá Danh mục, chia giá trị khi tách
  `dec = 0`). Số rút gọn (6,5 tỷ · $1,25M) giữ 1 số lẻ — user chọn. Tỷ giá khoá vẫn 2 số lẻ (không phải tiền). Test: `e2e_line_del_test.py`.

## Báo giá theo VND / USD + 💱 Tỷ giá (2026-11-14, migration 21 `machines.gia_tien_te`)
- Form Tiến độ: hàng `#f_curRow` (radio `f_cur` VND/USD + `#f_rate` tỷ giá VNĐ/USD). Nhập đơn giá bên đã chọn, bên kia tự tính (`curSync`, ô `cur-auto` chỉ xem).
  Tỷ giá KHÔNG lưu: mở Sửa suy ra = VNĐ ÷ USD (`curLoad`); máy mới lấy USD mới nhất (`MM.rates` / v_latest_rates). Mở form không tính lại (giữ 2 số đang lưu).
  Máy cũ: có USD → USD, chỉ VNĐ → VND. Lưu `gia_tien_te` khi `hasGT()` (cột migration 21).
- Đồng bộ `want()`: `gia_tien_te === 'USD'` và có USD → hợp đồng Danh mục USD.
- Danh mục: `#m_conv` "≈ … ₫ / $ theo tỷ giá …" (tỷ giá khoá nếu có, không thì mới nhất).
- 📚 › 💱 Tỷ giá (`LIB.rates`, bảng `exchange_rates` có sẵn, admin sửa): loại tiền / tỷ giá / ngày áp dụng; `MM.xrates`.
- **🔒 Khoá tỷ giá (2026-11-21, user chọn "cách b"):** Tiến độ lưu cố định cả VNĐ + USD nên không đổi theo thư viện; Danh mục hợp đồng ngoại tệ KHÔNG có `locked_rate` thì `value_vnd` theo tỷ giá MỚI NHẤT (v_machines). Nút "🔒 Khoá tỷ giá (N máy)" ở tab 💱 (admin, `libLockRates`): xem trước + tick → ghi `locked_rate` (trong sec, mã hoá lại cả gói, chống ghi đè bằng version). Ngày lấy tỷ giá `rateDateOf`: mốc Ký hợp đồng → `dathang` Tiến độ (máy liên kết) → `approved_date`; tỷ giá `rateAt` = dòng cùng loại tiền gần nhất ≤ ngày đó; không có → không đoán. Form Danh mục lưu hợp đồng ngoại tệ mà ô trống → tự điền như trên (người có quyền Sửa nhóm value). Test: `e2e_lock_rate_test.py`. libInput thêm type `decimal`, `date`, `select`.
- `.add-grid > div.full` chiếm cả hàng (trước chỉ `label.full`). Test: `e2e_currency_test.py`.

## 🎨 Giao diện B1 — Slate + Xanh dương (2026-11-18, chỉ phần nhìn)
- **2 file riêng, nạp sau `</style>` của index.html:** `theme.css` (bộ màu + kiểu mọi thành phần, chia mục Đợt 1–4) và `icons.js` (icon SVG cho thanh trên). Bỏ 2 dòng `<link>`/`<script>` này là về giao diện cũ.
- **Token** (`:root` tối / `:root[data-theme="light"]` sáng): `--bg --panel --panel2 --border --txt --muted --accent --accent-soft --on-accent`; `--blue:var(--accent)`. Sáng `--muted:#646e82` (đạt 4.5:1 trên `--panel2`). Màu trạng thái `--st-* --lc-*` + bảng HEX/INK `chart_theme.js` **không đổi**.
- **Trùng tên `--accent`:** app có biến `--accent` gắn inline từng thẻ (màu trạng thái). Màu nhấn thương hiệu trong form/popup/nút chính dùng **`--focus`** (khai ở :root nên không bị thẻ ghi đè). Số KPI chữ thường, chỉ `#dmK_ontime/#dmK_delayed` lấy màu trạng thái.
- **icons.js:** `ICONS.svg(name)`, `ICONS.decorate()`; emoji/chữ cũ giữ trong `span.emo` (ẩn-nhìn, vẫn có trong innerText → test + bản dịch không đổi); MutationObserver trên `.topbar` + `data-theme` gắn lại icon khi app ghi đè `textContent`. **Thêm nút mới ở thanh trên → thêm ánh xạ trong `BTN`/`TAB` của icons.js.** Nút ngôn ngữ = cờ của ngôn ngữ sẽ chuyển sang (đang EN → cờ VN).
- **`.topbar [hidden]{display:none!important}`** — CSS đặt `display` cho nút sẽ đè thuộc tính `hidden`; mọi phần tử bật/tắt bằng `hidden` mà có `display` riêng phải có rule `[hidden]` tương tự.
- **Khối thương hiệu (2026-11-18):** `.brand` trên thanh trên = logo 34px (`ICONS.svg('logo')`, icons.js trang bị `.topbar .brand .logo`) + `h1.bt` (tên 19px luôn hiện, dòng phụ `i` = tên phân hệ đang mở do `brandSub()` đặt trong `setMod`, `em` = " · Duy Tân Recycling" ẩn ≤1360px); nút gạt phân hệ chỉ còn icon (`.mod-t` ẩn-nhìn). Tiến độ ≤1500px bỏ icon trong tab, ≤1300px thu khoảng cách để EN vẫn 1 dòng ở 1240. Thẻ đăng nhập/mở khoá/tạo mật khẩu: hàm `card()` tự thêm đầu thẻ (logo 46px + tên + dòng phụ) và chân thẻ; h2 trùng tên app được ẩn (`.brand-dup`). `<title>` theo ngôn ngữ (applyStaticLang) + favicon SVG data URI trong `<head>`.
- **Font:** tên app = Oswald 600 in hoa; tiêu đề thẻ lớn `.card h3` = **Be Vietnam Pro 600** (2026-12-08, user chọn — Outfit bị loại vì thiếu chữ tiếng Việt có dấu; phụ đề `small` + nút `.sel` trong tiêu đề giữ Segoe UI). Cả hai nạp chung 1 link Google Fonts (`subset=vietnamese`) trong index.html; không tải được → Segoe UI. Font mới cho chữ tiếng Việt PHẢI kiểm đủ dấu (ư ơ đ ạ ế ộ…).
- **Biểu đồ:** màu trục/lưới/tooltip lấy `VZ.axis()` (đọc token lúc vẽ). Thanh trên: 1 dòng từ 1240px, ≤1360px ngày+giờ xếp 2 dòng, ≤1239px xuống 2 hàng + tab cuộn ngang.
- **Đổi sáng/tối:** `arrange.js` nghe `themechange` và `draw()` lại (màu thanh khu vực/chấm trạng thái ghi sẵn lúc vẽ; trạng thái `S` + cuộn được giữ). Màu ghi sẵn vào HTML lúc vẽ ở chỗ khác cũng phải vẽ lại khi `themechange`. Bóng tooltip lấy `VZ.axis().shadow` (sáng nhạt, tối đậm). `.topbar .updated` ẩn ở ≤640px (đừng để theme.css đè `display`). Nút `btnMc` thêm lớp `mc-warn` khi có `· ⚠ N` → viền/chữ `--st-warn`.
- Test: `_dev_tests_TienDoMayVe/e2e_ui_b1_test.py` (6 phần, ảnh `shots/b1_*`, ảnh trước `b1_before_*`, trang so sánh `shots/b1_compare_dot{1..4}.html`). Spec/plan: repo dự phòng `docs/superpowers/`.

## 🔐 Phân quyền từng người: tab · nút · trường (2026-11-19, migration 22 `app_users.perms`)
- **3 cấp:** admin (toàn quyền) · editor · viewer. `catalog_editor` cũ vẫn hợp lệ trong DB (coi như editor chỉ ghi Danh mục), 👥 không cho chọn nữa, lưu thì thành `editor`.
- **`app_users.perms` jsonb:** `{"mmtb":{"tabs":[],"actions":[],"view":[],"edit":[]},"delivery":{...}}`, `"*"` = tất cả. `null` = **người cũ chưa cấu hình** → quy tắc cũ theo role (app: `PERM.defaults(role)`; SQL: `perm_can_write`). **Người mới** (trigger `before insert`) nhận `PERM.MINIMAL`: tab c1,c2,p1,p3; xem `name, location, status, dates`; không nút, không sửa.
- **Máy chủ** chặn ghi theo phân hệ: `perm_can_write('delivery'|'mmtb')` (≥1 ô Sửa hoặc nút ghi ở phân hệ đó); `mmtb_can_write()` = `perm_can_write('mmtb')`. Chặn theo NHÓM trường: sau 28b máy chủ chặn theo cột / nhóm (`perm_can_edit`, `enforce_col_group`) và chủ máy — xem mục "🔐 Gói mã hoá theo nhóm + chặn ghi phía máy chủ"; trước 28b chỉ giao diện chặn. Lưu quyền: RPC `admin_set_perms(email, role, perms)` (chỉ admin, không tự sửa mình). `authenticated` không ghi thẳng `app_users`.
- **`perms.js` → `window.PERM`:** `REG` (tab, nút có cờ `write` RIÊNG từng phân hệ — mmtb: add/edit/delete/clone/split/arrange; delivery: export/add/edit/delete/import/quick/clone/confirm/payment; nhóm trường `{k,en,vi,fields}`), `init(role, perms)` (gọi lúc đăng nhập), `tab/act/see/edit(mod, groupKey|field)`, `canWrite(mod)` → đặt `__canWrite/__canWriteM`. Nút chỉ đọc duy nhất: `export` (📤). **🏷 Gán mã chỉ admin** (máy chủ `assign_machine_codes` chặn người khác) — không có ô tick, UI kiểm `__role === 'admin'`. `perm_can_write(mod)` chỉ tính nút ghi có thật ở phân hệ đó; perms không phải object (viết tay) → false. Thư viện c3: admin + editor/catalog_editor có perms null. catalog_editor cũ: xem 📤/💳 chỉ đọc ở Tiến độ.
- **Thêm trường / cột / nút mới:** phải đăng ký vào `REG` (đúng nhóm) và gate bằng `PERM.see/edit/act`, nếu không người đã cấu hình sẽ thấy hoặc không thấy sai.
- **Lưu an toàn (`permKeep`):** mọi đường lưu của người không phải admin dựng bản ghi từ giá trị cũ, chỉ chép đè trường `PERM.edit` = true → `__seal` luôn đủ bộ trường SEC. Không bao giờ ghi đè `sysid`/`ma_may`. Thêm/nhân bản: trường không được sửa để trống (mặc định DB). Form Danh mục nay giữ `asset_code` (trước đây bị xoá mỗi lần lưu).
- **Ẩn:** `data-pm` / `data-pd` + CSS (giá trị còn trong DOM/DATA — ẩn để gọn và tránh nhầm, không phải bí mật); tìm kiếm, bộ lọc, xuất Excel, chi tiết, tổng không dùng trường ẩn; thẻ/biểu đồ phụ thuộc nhóm ẩn thì ẩn theo.
- **👥:** bấm người → bảng tick theo phân hệ (Tab / Nút ✎ / Trường Xem-Sửa), 📋 sao chép quyền, Chọn hết/Bỏ hết, nhãn "chưa cấu hình", 💾 Lưu quyền. Đổi viewer ⇄ editor ở ô chọn trên dòng = mở bảng tick chưa lưu; đổi liên quan admin vẫn qua `manage-users`.
- Test: `_dev_tests_TienDoMayVe/e2e_perms_sql_test.py` (SQL), `e2e_perms_ui_test.py` ([1] PERM, [2] tab/nút, [3] trường + lưu an toàn, [4] 👥). Spec/plan: repo dự phòng `docs/superpowers/`.

## 📅 Thẻ Kế hoạch so với thực tế — Tổng quan Tiến độ (2026-11-20, chỉ phần nhìn)
- Không tooltip (user: che dữ liệu khác); bấm thanh vẫn mở chi tiết máy.
- Mốc thời gian + "Hôm nay" ở biểu đồ riêng `#gnAxis` (instance `gnAx`) NGOÀI vùng cuộn `.dm-gwrap` → đứng yên khi cuộn. Hai biểu đồ phải cùng `min/max` trục thời gian và cùng `grid.left/right` (`GRID`, `xBase()`), nếu không mốc lệch với thanh. Biểu đồ chính tắt nhãn trục.
- Chú thích `#gnLegend` ở chân thẻ. Dòng nhóm = `coFull(code)`: tên thư viện 🏭 (trùng tên gốc không dấu thì dùng bản có dấu `CO_FULL`) + " · mã", chữ `--focus`, dải nền vẽ bằng `graphic` (`gnBands`). Test: `e2e_gantt_card_test.py`.

## 👤 Ô tên người đăng nhập — thanh tiêu đề (2026-11-20, chỉ hiển thị)
- `#whoMe` đứng trước 🔑: vòng chữ cái đầu + họ tên + quyền. Tên = `app_users.ho_ten` (admin nhập ở 👥, chỉ chữ lót + tên, vd "Tiến Dũng"), đọc chung lần đọc `role, perms` lúc đăng nhập → `window.__userName`; trống → phần trước @ email. Chữ cái đầu = chữ đầu + chữ cuối. Không ghi DB.
- Màn hẹp (Tiến độ ≤1820px, mọi phân hệ ≤1500px — đo: thanh Tiến độ admin không còn chỗ cho tên ~108px): chỉ vòng chữ cái, 🔑 ⎋ ẩn khỏi thanh, bấm vòng mở bảng xổ (tên, quyền · email, 🔑 Đổi mật khẩu, ⎋ Đăng xuất — gọi `btnPw.click()` / `btnLogout.click()`). JS biết chế độ hẹp qua biến CSS `--who-menu` trên `.who-menu`; đổi breakpoint thì chỉ sửa theme.css. Bảng xổ không có ô nhập → đóng khi bấm ra ngoài / Esc.
- Test: `e2e_user_name_test.py` (so bố cục với bản không có ô tên ở nhiều bề ngang, 2 phân hệ).

## ➕ Thêm máy mới (Tiến độ) = chỉ kế hoạch (2026-11-20)
- User: "khi tạo máy mới, tất cả chỉ là kế hoạch". Form ➕ Thêm và 📋 Nhân bản: `#addGrid.add-new` ẩn 3 ô `.tt-only` (Ngày tạm ứng TT, TG đi tàu TT, TG lãnh máy TT). Các ô này luôn trống khi thêm mới → lưu tamungtt=null, đi tàu/lãnh máy TT = KH như trước (test so với bản gốc: giống hệt).
- 🧮 Trạng thái máy mới: ngày dự kiến đã qua → "Chưa có ngày thực tế máy về · nhập bằng ⚡ khi máy về" (không đỏ, không "Quá hạn"). ✏️ Sửa: bỏ `add-new`, đủ ô + cảnh báo như cũ. Test: `e2e_add_plan_only_test.py` (`--dump`/`--base` để so với bản gốc).

## Khởi động không thoáng hiện phần không có quyền (2026-11-20)
- `<html class="booting">`: trong lúc đăng nhập / mở khoá / tải dữ liệu, ẩn (visibility) tab, nút thao tác, ô tên, ngày cập nhật, `.page`; chỉ còn khối thương hiệu + nút ngôn ngữ/giao diện + khung chờ `#moBoot`. Gỡ class ở CUỐI mainSrc (sau permCss, gỡ tab, appState) và trong `start()` (phòng mainSrc lỗi). Thêm phần tử thanh trên / trang mới mà phụ thuộc quyền: nằm trong các vùng trên là tự được che.
- Test: `e2e_boot_flash_test.py` (ghi từng khung hình lúc F5, viewer / viewer 1 tab / editor ít quyền; bản cũ lộ p2/p4/p5 + ➕ 📂 ~1 giây).

## 📤 Xuất dữ liệu — Thứ tự máy (2026-11-21)
- User chọn "kéo-thả từng máy". Mục "Thứ tự máy" trong popup 📤 (export.js): kéo ≡ (HTML5), ▲▼, ⤒⤓, ô tìm máy (tô dòng khớp, không lọc bớt), ↺ Theo Danh sách. `R` = dòng xuất theo thứ tự; sao chép / .xlsx / xem trước dùng `R`.
- Mặc định = thứ tự Danh sách (`__listView`). Tự xếp → `localStorage['tdmv_exp_ord']` (mảng `_id`, giữ cả ID máy đang bị lọc ra). Mẫu báo cáo nay lưu `{ fields, order }` (mẫu cũ là mảng trường vẫn đọc được). Máy chưa có trong thứ tự → cuối theo thứ tự Danh sách (`applyOrder`). Không đổi dữ liệu / bảng Danh sách.
- **Bỏ máy khỏi file xuất (2026-11-21):** ô tick từng máy trong mục Thứ tự máy (bỏ tick = mờ + gạch, không xuất, vẫn kéo/▲▼ được); ☑ Chọn hết / ☐ Bỏ hết (đang tìm: chỉ máy khớp). `out()` = `R` bỏ máy không tick — mọi đường xuất dùng `out()`. Nhớ ở `localStorage['tdmv_exp_off']` + mẫu `{ fields, order, off }`; ↺ = thứ tự gốc + tick hết; máy mới mặc định tick.
- **Đi theo tài khoản (migration 24 `user_export_prefs`, user chọn "A — riêng từng người"):** 1 dòng / email, `prefs = { cur, ord, off, tpl }` (chỉ ID + tên trường, không mã hoá), RLS chỉ dòng của mình. localStorage là bản đệm RIÊNG email (`tdmv_exp_*|email`). `expOpen` (async) gọi `pull()`: máy chủ mới hơn → ghi đè bản đệm; bản đệm mới hơn (`tdmv_exp_ts|email`, sửa lúc mất mạng) → đẩy lên; khoá chung cũ (không email) → nhận rồi xoá. Mọi `lsSet` của 4 khoá → `schedulePush` (~0,8 s), đóng popup → `flush`. Chưa có bảng / lỗi → chỉ localStorage. Test: `e2e_export_prefs_test.py`. Test cũ ghi khoá thì dùng `__exp.keys()`.
- Test: `e2e_export_order_test.py` (kéo-thả cần danh sách hiện trọn trong khung nhìn — Playwright cuộn lúc kéo làm dragstart rơi vào dòng khác).

## 🔐 Thẻ đăng nhập v2 (2026-11-21, chỉ phần nhìn, user duyệt)
- `card()` (index.html, dùng chung cho đăng nhập / tạo + mở khoá mật khẩu dữ liệu / đặt mật khẩu / chưa có quyền): nút đổi ngôn ngữ `#lgLang` góc phải (cờ ngôn ngữ sẽ chuyển sang + VI/EN), chân thẻ có icon khoá, và **tự gắn nút 👁 (`lgEye`) cho MỌI `input[type=password]`** — id `<id ô>Eye` (vd `lgPassEye`, `cgP1Eye`), 2 icon SVG cùng nét cùng cỡ (`LG_ICO.eye` / `eyeOff`), `aria-pressed`. Thêm ô mật khẩu mới vào thẻ thì không cần tự làm nút.
- Form đăng nhập: tiêu đề "Đăng nhập", ô `.lg-in` có icon ✉ / 🔒 + chữ gợi ý, cao 44px; lỗi `.err` chỉ hiện khi có chữ (khung đỏ nhạt); nút đang chờ (`disabled`) có vòng xoay CSS. CSS ở theme.css mục "thẻ đăng nhập v2" (input checkbox/radio không bị áp chiều cao). Test: `e2e_login_card_test.py`.

## Logo Duy Tân (2026-11-21)
- File gốc `logo-dtr.png` (2561×561, nền trong suốt) — quy định CIP: không vẽ lại / đổi màu / xoay / cắt. Dùng ở thanh trên (`.brand .dtr-logo`) và đầu thẻ đăng nhập (`card()`).
- Luôn đặt trên nền trắng (`.dtr-logo` có nền #fff) để chữ xám RECYCLING đọc được ở giao diện tối.
- Thanh trên: logo cao 22px (≤1300px: 20px); điện thoại ≤640px ẩn logo (chỉ còn ở thẻ đăng nhập). Logo chiếm chỗ nên tab Tiến độ bỏ icon ở ≤1900px, chữ Nạp ẩn ở ≤1560px. Dòng phụ " · Duy Tân Recycling" ẩn (logo đã có tên).
- Test: `e2e_ui_b1_test.py` [8], `e2e_user_name_test.py` (tab không bị cắt ở mọi bề ngang).

## 📜 Nhật ký + Lịch sử chỉ admin (2026-11-23)
- Migration 25: `audit_log` chỉ admin đọc (`my_role() = 'admin'`); trigger vẫn ghi cho mọi người. 🕘 Lịch sử (chi tiết máy Tiến độ + Danh mục) chỉ hiện với admin; `showHistory` / `mmHistory` thoát ngay nếu không phải admin.
- Nút **📜** (`#btnLog`, ngay trước 👥, chỉ admin, cả 2 phân hệ) → `AL.open()` (`audit_log.js`, window.AL). Chỉ đọc, không ghi DB.
- Gộp nguồn `AL.sources` (`{key, label(), fetch(before, n)}` → Row `{key, at, who, module, kind, title, html, act?, code?}`): `audit_log` (2 phân hệ, giải mã `window.__open`; dòng `__locked` vẫn hiện, ghi "(không giải mã được)") + `user_admin_log` (chuyển từ 👥 sang; 👥 chỉ còn dòng gợi ý). `change_req.js` push thêm 2 nguồn (đợt 2): `change_requests` (kind `request`) và `login_log` (kind `login`) — xem mục 📨 Hàng chờ duyệt.
- Tải `window.AL_PAGE || 200` dòng/lần. Mỗi nguồn nhớ con trỏ riêng (at dòng cuối + 1 ms, nguồn lọc `at < before`) và bỏ dòng đã thấy theo `key` → nhiều dòng cùng 1 `at` (nạp Excel) không mất / không lặp; trang đầy mà không có dòng mới thì lấy trang to gấp đôi.
- Lọc (phân hệ · người · thao tác · khoảng ngày · tìm máy không dấu `DM.fold`) chạy trên dòng đã tải. Dòng gập: thời gian · người · hành động · máy · phân hệ; mở ra = cũ → mới.
- Cũ → mới dùng chung `window.__histRow(h, keys, lbl, val)`: Tiến độ `window.__dvHist` (val mặc định `showVal`, không đổi), Danh mục `window.__mmHist` — `supplier_id/line_id/area_id/company_id/parent_machine_id` hiện TÊN tra từ MM đang tải (không thấy → giá trị gốc), mảng nối " · ", object JSON gọn; khoá chưa có nhãn vẫn hiện (chỉ admin xem).
- Kiểu `.al-*` cuối theme.css. Icon `log` trong icons.js (`BTN.btnLog`).
- Test: `e2e_audit_log_test.py` ([1] SQL, [2] 🕘, [3] 📜; ảnh `shots/al_dark.png`, `al_light.png`, `al_390.png`), `e2e_users_admin_test.py` [8].
- Row: `key` BẮT BUỘC (bỏ dòng lặp khi tải thêm). Row có thêm `mid` (machine_id của dòng `audit_log`) và `AL.annotators` (mảng `async rows => void`, chạy 1 lần cho mỗi trang `audit_log` tải về, được sửa `row.html`).
- Bộ lọc "Loại thao tác" thêm **Duyệt** (`request`) và **Đăng nhập** (`login`).

## 📨 Hàng chờ duyệt (2026-11-25, migration 26)
- **Quy tắc:** editor / catalog_editor bấm Lưu ở ✏️ Sửa / ➕ Thêm / 📋 Nhân bản / 🗑 Xoá → gửi YÊU CẦU (bảng `change_requests`), KHÔNG ghi bảng máy; admin mở **📝 N** (`#btnReq`, ẩn khi N = 0) → ✅ Duyệt (ghi thật) / ❌ Từ chối (bắt buộc lý do). Nút Lưu của editor đổi thành "📨 Gửi duyệt"; máy có yêu cầu pending hiện nhãn "⏳ Chờ duyệt". Editor xem / rút yêu cầu của mình ở **📨 N** (`CR.openMine`). Admin lưu thẳng như cũ. ✂️ Tách máy Danh mục của editor cũng gửi yêu cầu (đợt 3, kind `split`, xem dưới). ⚡ Sửa nhanh / ✅ Xác nhận về KHÔNG qua hàng chờ (ghi thẳng, nhưng sau 28b chỉ cột ⚡ của máy CỦA MÌNH); nạp Excel chỉ admin; đồng bộ Danh mục của người không phải admin chỉ ghi trạng thái + mốc máy đã liên kết (xem mục "🔐 Gói mã hoá theo nhóm…"); 🧩 Sắp xếp của editor đi qua nháp + duyệt (xem dưới).
- **Chưa chạy 26** (bảng chưa có: 42P01 / PGRST205 / 404) → `CR.missing = true`: mọi đường lưu như cũ, không nút / nhãn nào. Lỗi KHÁC khi dò bảng (mạng, 5xx, JWT hết hạn) KHÔNG tắt duyệt: editor vẫn phải gửi yêu cầu, gửi lỗi thì báo — không bao giờ lưu thẳng. Đường lưu của editor `await CR.loaded` trước khi quyết định.
- **Dữ liệu:** `sec` = nội dung mã hoá như dữ liệu máy (`CRYPTO.encObj`, hoặc `plain:` + JSON khi chưa bật mã hoá) của `{ payload, before, title }`; server không đọc được. `requested_by` / `decided_by` / `decided_at` do trigger đặt (không gửi). Mỗi máy tối đa 1 yêu cầu pending của cùng người gửi (gửi lại → cũ `withdrawn`; THÊM yêu cầu mới trước, rút cũ sau). **Gộp (2026-11-25, `feature/cr-merge`):** Sửa + Sửa cùng máy → `mergeOld` gộp theo trường phía trình duyệt trước khi thêm (trường cũ đổi mà lần mới không đổi → lấy payload + before cũ; cả 2 đổi → lần mới thắng; mang ô ngày cũ sang mà lần mới không đổi ô ngày → lấy trường tự tính cũ, cả 2 đổi ô ngày khác nhau → `CR.derive` tính lại; ô TT soft vẫn theo KH chỉ khi TT hiện tại còn trống / 0); có Xoá → thay như cũ. Chỉ rút các yêu cầu cũ đã đọc + gộp được (đọc lỗi / yêu cầu chen vào sau lúc đọc → để pending, lần gửi sau gộp). Nội dung niêm phong kèm `replaced: [{id, at, dropped:[{k,v}], kept:[k], kind?, replacedBy?}]` (nối chuỗi). Editor thấy toast "Đã gộp với yêu cầu trước — …"; 📨 hiện "Đã thay N lần gửi trước" + nhãn "Đã gộp" (`data-s="merged"`, chỉ là nhãn — DB vẫn `withdrawn`; 📜 vẫn ghi "Rút"). Không đổi schema. Không ai xoá được dòng; đã duyệt / từ chối / rút thì khoá. Danh mục: payload = before = `{ row, ms }` (`ms` = mốc → ngày thực tế). `CR.flat` trải 1 tầng (trường + `ms.<mốc>`).
- **API `window.CR`** (`change_req.js`): `must(mod, act)` (có phải gửi duyệt) · `init / load / loaded / isLoaded / ready / missing / list` · `submit(o)` · `withdraw(id)` · `open(req)` → `{payload, before, title}` (giải mã, `__locked` nếu không mở được) · `diffRows(mod, before, payload)` / `flat` (cũ → mới, chỉ trường được XEM) · `badge(mod, id)` / `pendingFor` · `plan(req, data, cur)` → `{changed, conflicts, gone, stale}` · `merge(...)` · `approve(id, choices)` (`choices[k]` = `'mine'` | `'theirs'` cho MỌI khoá xung đột) · `reject(id, note)` · `openMine / openReview / paint`.
- **Popup chi tiết máy đang mở (2026-11-30):** nhãn ⏳ ở `#mSub` dùng `CR.slot(mod, id)` và nút "⏳ Xem yêu cầu" dùng `CR.viewBtn(mod, id)` (luôn có, ẩn khi không có yêu cầu của mình); `CR.paint()` + mỗi lần danh sách yêu cầu đổi (`fire`) gọi `CR.paintDetail()` vẽ lại 2 chỗ đó — không đóng popup, không tải lại. Test: `e2e_cr_detail_test.py`.
- **Applier** (đăng ký trong index.html): `CR.appliers.delivery = { update, insert, delete }` (cạnh `saveMachine`) và `CR.appliers.mmtb = { update, insert, delete }` (cạnh `mmWrite`). Hợp đồng: `(req, { payload, before, title }) → Promise<id[]>`; payload là bản ĐÃ GỘP (hiện tại + trường editor đổi, xung đột theo lựa chọn admin); ghi với version HIỆN TẠI của máy; lỗi ghi thì ném lỗi (status giữ nguyên). Kèm `ids.note` nếu cần báo admin (VD Thêm Danh mục: mã tạm đã có máy khác dùng → cấp mã tạm mới). Kèm `CR.getters[mod](id)` (bản hiện tại cùng dạng `before`), `CR.sync[mod](id | null)` (đọc lại từ DB trước khi so), `CR.derive[mod]` (tính lại trường tự tính).
- **THÊM idempotent:** ID máy mới = ID yêu cầu (`newId` / `{ id: req.id }`); ghi được mà đổi status lỗi → duyệt lại thấy máy đã có, không thêm lần 2 (báo riêng "mới ghi được một phần"). `CR.approve` đọc lại status trong DB ngay trước khi ghi (admin khác vừa xử lý → dừng) và đặt `approved` + `applied_ids` bằng `update … where status = 'pending'`.
- **Trường tự tính** (`CR.DERIVED`: Tiến độ `vekh / vedukienn / danhgia`; Danh mục `code_temp / legacy_code`) không tính là editor đổi / xung đột; người khác đổi ô ngày (đầu vào) sau lúc gửi → tính lại từ bản đã gộp. **1B (user chọn 2026-11-25):** editor KHÔNG đổi ô ngày nào (`edInputs` = false) → duyệt GIỮ NGUYÊN trường tự tính đang có (không ghi lại theo công thức) và không hiện chúng trong cũ → mới; editor có đổi ô ngày → dùng giá trị editor. Quy tắc "soft" `ditautt / lanhtt` (TT 0 / trống → lấy KH) cũng không tính là đổi.
- **`CR.trim` — yêu cầu Sửa chỉ chứa trường đổi (2026-12-02, Phase A Task 9):** `doSubmit` gọi `CR.trim(mod, payload, before)` cho `kind === 'update'` TRƯỚC khi gộp / niêm phong → `payload` + `before` chỉ có khoá editor ĐỔI (`!same` và không phải ô TT soft; Danh mục giữ `{ row, ms }`, cắt cả hai — chỉ đổi mốc thì `row = {}`; `mmWrite` bỏ `update` rỗng, chỉ kiểm máy còn + đúng version rồi ghi mốc). Trường tự tính (`CR.DERIVED`) có trong payload chỉ được mang khi editor đổi ô ngày (`edInputs`). Gói niêm phong thêm `snap` = giá trị lúc gửi của đầu vào / trường tự tính mà yêu cầu KHÔNG mang (gộp: giá trị CŨ NHẤT thắng; `CR.open` trả `snap`) — chỉ để `CR.merge` biết người khác đã đổi ô ngày sau lúc gửi → tính lại; không phải trường để ghi / so / hiện. `mergeOld` (Tiến độ) tính lại trường tự tính trên bản hiện tại + bản gộp (nhận `target_id`). Yêu cầu cũ (payload + before đầy đủ, không `snap`) vẫn duyệt đúng — `CR.plan` chỉ tính khoá khác `before`. **Đổi hành vi:** duyệt yêu cầu đã cắt KHÔNG còn đặt `hinh_thuc_can_xn = false` trừ khi `hinh_thuc_mua` có trong yêu cầu (trước đây form luôn gửi cả bản ghi → mọi lần Sửa qua form đều "xác nhận"); ô TT soft không còn trong payload (duyệt giữ TT hiện tại). Test: `e2e_change_requests_test.py` [8].
- **📜 Nhật ký** (`change_req.js` push vào `AL.sources` + `AL.annotators`): nguồn `change_requests` (kind `request`, key `cr:<id>:<status>`): mỗi yêu cầu 1 dòng Gửi (`at = created_at`, key `cr:<id>:pending`) + khi đã xử lý thêm 1 dòng tại `decided_at` (Duyệt = người gửi → người duyệt / Từ chối + lý do / Rút). Dòng `audit_log` của máy có `machine_id ∈ applied_ids` của yêu cầu đã duyệt và `at` trong ±2 phút quanh `decided_at` được thêm "theo yêu cầu của <editor>" (annotator, 1 truy vấn / trang audit_log). Cả nguồn trả `[]` khi `CR.ready = false`. Mọi giá trị giải mã / người dùng qua `esc()`.
- **📜 Nhật ký đăng nhập:** bảng `login_log(id, at, email, user_agent)` (chỉ admin đọc) + RPC `log_login(p_agent)` (email lấy từ JWT). index.html gọi `sb.rpc('log_login', { p_agent: navigator.userAgent })` MỘT lần ngay sau `signInWithPassword` thành công ở nút Đăng nhập; lỗi bỏ qua (chưa chạy 26 vẫn đăng nhập được); chờ tối đa 1,5 giây vì sau đó trang tải lại. **Vào lại bằng phiên còn nhớ (2026-12-10, user chọn "mỗi lần mở app"):** ngay sau `getSession` có phiên → gọi `log_login('resume|' + userAgent)` (không chờ), mỗi tab / cửa sổ mới 1 lần nhờ cờ `sessionStorage['tdmv_ll']` (F5 trong cùng tab không ghi thêm; nút Đăng nhập đặt cờ trước khi tải lại nên không trùng). 📜 dòng có tiền tố `resume|` → tiêu đề "Vào lại (phiên còn nhớ)", cùng loại `login`. Không cần migration. Nguồn `login_log`: Row `module 'users'`, `kind 'login'`, key `login:<id>`, `who = email`, `html` = `CR.browser(user_agent)` ("Edge · Windows", "Chrome · Android", "Safari · iPhone", không rõ → "Trình duyệt khác").
- **Triển khai:** (1) merge app lên main + push (Vercel tự deploy) TRƯỚC — app chưa có bảng vẫn chạy như cũ; (2) chạy `supabase/migrations/20261125_26_change_requests.sql` (chạy SAU 22 và 25, chạy lại an toàn). Kiểm tra cuối file phải ra `co_bang = 1, so_policy = 4, rls_bat = true, co_nhat_ky_dang_nhap = 1`. Sau 26 editor bắt đầu gửi duyệt ngay; admin thấy 📝 N.
- **✂️ Tách qua duyệt (đợt 3, 2026-11-25):** popup Tách của editor (`CR.must('mmtb','split')`, nút "📨 Gửi duyệt tách thành N máy") → `CR.submit({ kind:'split', payload: plan, before })`, toast "📨 Đã gửi yêu cầu tách máy, chờ admin duyệt", KHÔNG ghi máy nào. `plan` = mọi thứ popup thu được `{ hasAmt, currency, vals, orig: {area_id, line_id, loc, quantity, contract_amount?}, news: [...] }`; `before` = máy gốc khoá `SPLIT_KEYS` (khu vực, chuyền, máy cha, SL, giá trị, ghi chú). **Hàm ghi dùng chung `mmSplitWrite(x, plan, opt)`** cho admin tách thẳng và applier `CR.appliers.mmtb.split` (không bao giờ lệch: cùng cấp mã tạm `randCode` LÚC GHI, chia giá trị `splitShares`, `source_ref` "Tách từ <mã>", chép mốc). Duyệt: `splitLive` (cũng là `CR.checks.mmtb.split`) đọc máy gốc hiện tại → gone (đã xoá) / block (`splitMax` không còn đủ; giá trị hợp đồng đổi mà ô nhập tay không còn khớp) → chỉ Từ chối; SL máy gốc tính lại theo `splitMax` hiện tại, giá trị đổi → chia lại từ ô editor nhập; `before` ≠ hiện tại → "⚠️ Máy đã thay đổi từ lúc gửi: …" + ô tick "Tôi đã xem, vẫn duyệt" (✅ khoá tới khi tick; `CR.approve(id, choices, { confirm })`). Xem trước (admin + 📨 của editor): "Máy gốc: Số lượng 2 → 1 · Khu vực … · Vị trí …" + "Máy mới i: Khu vực · Chuyền · Vị trí · Giá trị". **Idempotent:** ID máy mới = `splitIds(req.id, n)` (SHA-256 "split:<id>:<i>" → UUID); duyệt lại sau lần ghi được mà chưa đổi trạng thái → thấy máy đã có / máy gốc đã ở trạng thái đích → "Lần duyệt trước đã ghi một phần", chỉ ghi phần thiếu. Không gộp: tách khi đang có Sửa chờ (hoặc ngược lại) → thay (nhãn "Đã thay").
- **🧩 Sắp xếp qua duyệt (2026-11-25):** `CR.submit({ kind:'arrange', target_id:null, payload:{ company_id, items:[{ id, patch, name }] }, before:{ company_id, items:[{ id, v }] } })` (patch = khoá `line_id/area_id/parent_machine_id/role/sort_order`, v = giá trị thật lúc gửi). Gộp với yêu cầu Sắp xếp pending của mình CÙNG nhà máy (`mergeArrange`, đọc theo `kind='arrange' and target_id is null`, lọc company sau giải mã): theo máy + khoá, lần mới thắng (cũ vào `replaced.dropped [{id,k,v}]`), khoá / máy chỉ có ở cũ mang sang cùng before cũ (`kept [{id,k}]`); rút cũ chỉ sau khi thêm được. Admin: `CR.checks.mmtb.arrange` = `AR.check` (đọc lại dòng từ DB: máy đã xoá → bỏ qua kèm ghi chú; đã đúng đề xuất → done; khoá before ≠ hiện tại → xung đột từng máy, chọn "Giữ hiện tại" / "Lấy đề xuất" (`choices['m:<id>']`), ✅ khoá tới khi chọn hết, `CR.approve` cũng chặn; mọi máy đã xoá → chỉ Từ chối). Applier `AR.apply` ghi bằng `write` của arrange.js (version hiện tại), cha trước con, bỏ qua máy done (idempotent); lỗi giữa chừng → tải lại + `{partial}`, duyệt lại chỉ ghi phần thiếu; applied_ids = máy đã ghi + đã đúng. Xem trước `arrangeHTML` (mỗi máy 1 dòng, gập sau 10 máy).
- **Migration 27 (`20261125_27_admin_only_delete.sql`):** trigger `admin_only_trash()` BEFORE UPDATE / DELETE trên `machines` + `mmtb_machines`: người không phải admin chuyển vào thùng rác / khôi phục / xoá hẳn → lỗi 42501 "Chỉ admin được …" (kể cả qua hàm security definer `soft_delete_machine` / `replace_all_machines`); chủ bảng / SQL Editor / service_role bỏ qua (như 26); sửa thường không đổi. `dbErrText` → "Chỉ admin được xoá / khôi phục máy. Hãy gửi yêu cầu xoá để admin duyệt." Chạy SAU 26. Kiểm tra cuối file: `co_ham = 1, co_trigger_machines = 2, co_trigger_mmtb = 2`. Test: `e2e_admin_delete_sql_test.py`.
- **Test:** `e2e_change_requests_test.py` ([1] editor Tiến độ, [2] editor Danh mục + admin lưu thẳng so với bản trước, [3] admin duyệt / từ chối, [4] 📜 Duyệt + Đăng nhập, [5] gộp, [6] ✂️ Tách qua duyệt + so với admin tách thẳng, [7] 🧩 Sắp xếp nháp + duyệt); `e2e_change_requests_sql_test.py` (RLS + trigger của 26); `e2e_admin_delete_sql_test.py` (27). (Test không chụp ảnh.) `CR.must(mod, act)`: người không phải admin chỉ xét quyền GHI phân hệ (`PERM.canWrite`), bỏ qua `act` — quyền nút chỉ ẩn / hiện nút, không đổi đường lưu (editor chỉ có 📋 Nhân bản bấm ✕ Bỏ nguồn rồi Lưu vẫn ra yêu cầu).


## ✎ Editor phụ trách — Tiến độ máy về (2026-11-28, migration 30 `machines.ed_phutrach`)
- Mỗi máy Tiến độ có thêm **Editor phụ trách** = Họ tên editor (`app_users.ho_ten`, KHÔNG BAO GIỜ email). Ô **Người phụ trách** (`phutrach`, gõ tự do) giữ nguyên. Hiện chữ mờ `.ed-pt` "✎ <tên>" (màu `--muted`) dưới Người phụ trách ở Danh sách + chi tiết máy (`edSub`), chỉ khi `PERM.see('delivery','person')` (= see nhóm editor) và có giá trị. Nhãn "Editor in charge" / "Editor phụ trách" (REC_LABEL*, 🕘 + cũ → mới hàng chờ duyệt). Không sắp xếp, không tìm kiếm, không Excel.
- **Mã hoá** trong nhóm RIÊNG `editor` (cột niêm phong `s_editor`, user chọn 2026-11-30 — tách khỏi `person` để 28b cho ⚡ của editor ghi `s_editor` mà vẫn chặn `s_person`). Dạng sec cũ: `SEC.machines.f` chỉ thêm `ed_phutrach` khi dòng đọc về có cột (`clean`, mẫu `thuong_hieu`) → chưa chạy 30: `hasED()` = false, ô / chữ mờ ẩn, mọi đường lưu gửi y như trước. `seal.js` `SEAL.GROUPS.machines.editor = ['ed_phutrach']` (+ `BLANK` null); migration 28a có thêm cột `s_editor` (8 cột s_* cho machines) và hàm nạp Excel chép `s_editor`. `perms.js` REG delivery có nhóm HỆ THỐNG `editor` (`sys: { see: 'person' }`): không có ô tick ở 👥, không nằm trong perms; `PERM.see` theo nhóm person, `PERM.edit` chỉ admin (khớp `perm_can_edit` của 28a: 'editor' → chỉ admin). Máy chủ có `s_name` nhưng thiếu cột niêm phong (28a bản cũ chưa có `s_editor`) → `SEAL.broken` → `__seal` từ chối ghi (`seal_cols`, báo chạy lại 28a), `seal_tool` không chạy. **`SEAL.OPT` / `SEAL.noCol`:** trường nhóm có thể chưa có cột gốc (máy chủ đã 28a nhưng chưa 30) — `SEAL.probe` dò cột, `sealAll` không gửi cột gốc chưa có, `seal_tool` đọc theo `SEAL.colFields`; gói cũ thiếu khoá `ed_phutrach` = blank (chạy thử không lệch). Chạy 28a trước hay sau 30 đều được.
- **Admin** chọn ở ô `#f_ed` (ngay sau Người phụ trách) trong ➕ / ✏️ / 📋 (nhân bản chép editor của máy nguồn): `edFill(cur)` lấy `UA.editors()` (users_admin.js — đọc `app_users`, role `editor` + `catalog_editor` cũ có quyền ghi Tiến độ, có Họ tên; cache trong phiên, mở 👥 thì đọc lại). Editor chưa có Họ tên không có trong danh sách (gợi ý "đặt Họ tên trong 👥"); giá trị đang lưu không còn là editor vẫn hiện "(không còn là editor)"; đọc lỗi → chỉ giá trị hiện tại, ô khoá. Không sửa Edge Function.
- **Người không phải admin** không thấy ô. Chỉ máy MỚI (`saveMachine` không `editId`: ➕ / 📋 → yêu cầu duyệt) tự gán `edSelf()` = `window.__userName` (Họ tên thật; trống → không gán) — để sau khi duyệt họ sửa được. Sửa máy có sẵn (✏️ / ⚡ / ✅) KHÔNG gửi `ed_phutrach` nữa (2026-12-01; trước đây tự gán cả khi sửa) — `saveMachine` xoá khỏi `m`, lúc ghi thật `r0` lấy lại giá trị đang có nên gói `sec` không mất; ⚡ chữ (giải trình / ghi chú) SEAL bật chỉ niêm phong nhóm của trường đó (không `s_editor`), SEAL tắt ghi lại cả gói `sec` giữ nguyên tên. Bỏ qua `permKeep` cho riêng trường này.
- **🔒 Editor chỉ sửa máy của mình (2026-12-01, phương án 1a — CHỈ GIAO DIỆN, máy chủ để A4 / migration 31 + 28b):** `dOwn(x)` = admin, hoặc chưa có cột 30 (`!hasED()` → không chặn, app như cũ), hoặc `DM.fold(x.ed_phutrach) === DM.fold(__userName)` (bỏ dấu / hoa thường / khoảng trắng; không có Họ tên → không máy nào là của mình). Máy không phải của mình (của editor khác HOẶC chưa giao): chi tiết ẩn ⚡ / ✏️ / 🗑, hiện dòng `.dt-note.dt-own` `dOwnWhy(x)` ("🔒 Máy của editor khác — chỉ xem" / "🔒 Chưa giao editor phụ trách — chỉ admin sửa"; chỉ khi người đó có ít nhất 1 nút ghi); 📋 Nhân bản vẫn có (tạo máy MỚI); 💳 mở được nhưng chỉ xem (`canW &&= dOwn`). Danh sách: dòng máy khác không có nút ⚡, ô tick `disabled` + `title` giải thích; ☑ chọn hết chỉ chọn máy của mình; `quBatch` lọc bỏ máy khác (bỏ khỏi `QU_SEL`) + toast "🔒 Bỏ qua N máy…". ✅ Xác nhận về: ô tick máy khác khoá + giải thích, Chọn / Chọn tất cả chỉ máy của mình, `acSave` / `acCount` lọc `dOwn`. **Đường lưu** (nút sót / gọi thẳng): `quSaveOne`, `saveMachine` (có `editId`), `editMachine`, `quickEdit`, `askDelete` → `ownDeny()` (toast bilingual, lỗi `{code:'not_own'}`, `dbErrText` có câu) — không ghi, không gửi yêu cầu. 🏗 Kế hoạch 90 ngày (`plDrawLook`): mục checklist + ✏️ của máy không phải của mình hiện chỉ chữ (không nút); bấm mục / `plEditReady` / lưu form → `ownDeny()`. 🧹 Xoá ngày lắp đặt còn sót cũng chỉ máy của mình (`clearLdLeft` từ chối). Admin duyệt yêu cầu cũ cho máy người khác vẫn được (applier chạy bằng quyền admin). Dòng chưa giải mã (`_locked` / tên 🔒) không có tên → editor không sửa được, câu "🔒 Không giải mã được — chỉ admin sửa" (admin vẫn sửa). Test: `e2e_editor_own_test.py` (cả `TDMV_MIG28=a`).
- **🔗 Mã chủ máy (2026-12-04, A4 Task 10a, migration 31 `20261204_31_editor_owner.sql`, cột `machines.ed_owner`):** cột THƯỜNG, KHÔNG mã hoá = SHA-256 hex của email (chữ thường, bỏ khoảng trắng 2 đầu, UTF-8) của editor phụ trách — KHÔNG BAO GIỜ lưu / hiện email. Máy chủ có `public.my_owner_hash()` (= hash email trong JWT) để 28b so `old.ed_owner = my_owner_hash()`. 31 không chặn gì. Trình duyệt: `ownHash(email)` (= `UA.ownHash`, users_admin.js, WebCrypto — test so từng ký tự với `my_owner_hash()`); `window.__myOwner` = `ownHash(email đăng nhập)` tính 1 lần lúc đăng nhập. Dò cột `hasEO()` (`o._eo = 'ed_owner' in d` trong `clean`; `o.ed_owner` chỉ có khi có cột, chỉ nhận 64 hex). Chưa chạy 31 → mọi phần mới tắt, payload y như trước, `dOwn` so Họ tên như cũ.
  - **`dOwn(x)` khi có cột:** admin → true; còn lại `!!x.ed_owner && x.ed_owner === __myOwner` (đổi Họ tên không mất quyền; 2 người trùng Họ tên không sửa máy của nhau; máy chưa có mã = chưa giao). `dOwnWhy`: có `ed_owner` → "Máy của editor khác", không có → "Chưa giao editor phụ trách", không giải mã → câu cũ.
  - **Admin (`#f_ed`, `edFill(cur, curHash)`):** `UA.editors()` trả thêm `list: [{ name, hash }]` (1 dòng / editor, kể cả trùng Họ tên; `names` giữ như cũ; không email). Có cột: mỗi editor 1 `<option data-h=hash>` (trùng tên → nhãn "(trùng tên #1/#2)" + gợi ý đặt Họ tên khác nhau ở 👥); chọn sẵn theo `ed_owner` đang lưu, không có thì theo tên khớp đúng 1 editor; còn lại dòng giữ nguyên "(không còn là editor)" / "(trùng tên — chọn đúng người)" có `data-h` = mã cũ. Tên so bằng `DM.fold`. Có mã mà KHÔNG có tên (VD duyệt ➕ của editor chưa có Họ tên) → dòng "(chưa có Họ tên — giữ chủ máy hiện tại)" mang mã cũ, chọn sẵn (cả lúc chưa tải xong / đọc danh sách lỗi) — form không bao giờ xoá mã mà nó không hiện ra. Lưu: `m.ed_owner` = `data-h` của dòng đang chọn ("— Không —" không có `data-h` → null; dòng giữ nguyên → mã cũ); `saveMachine` chỉ gửi `ed_owner` khi admin và bản ghi có khoá.
  - **Người không phải admin KHÔNG BAO GIỜ gửi `ed_owner`:** `saveMachine` xoá khoá (trước hàng chờ duyệt), `quSaveOne` bỏ khoá. Applier duyệt (`crNoOwner`) bỏ `ed_owner` khỏi payload; **Thêm (➕ / 📋)** → `ed_owner = ownHash(req.requested_by)` và `ed_phutrach` = Họ tên hiện tại của người gửi theo mã (không tin tên trong payload; người gửi chưa có Họ tên → trống; đọc danh sách lỗi → giữ payload). Sửa → giữ mã đang có. Không thuộc `SEAL.GROUPS` / SEC / REG (không cần: `permKeep` để nguyên cột ngoài REG, đường non-admin đã xoá khoá; thêm vào REG sẽ lệch test GROUPS ↔ REG).
  - **🩺 "🔗 Gán mã chủ máy cho N máy"** (`window.OWN` = `{ plan, mount, open }`, ô `#hcOwnBox` trong 📚 Thư viện › 🩺 Kiểm tra dữ liệu, chỉ admin, cạnh 🔐 Chuyển — chọn chỗ này vì 🩺 đã là nơi đặt công cụ admin cho bảng `machines` và đúng thứ tự vận hành trước 28b): máy có `ed_phutrach` mà `ed_owner` trống / lệch mã editor cùng tên → khớp Họ tên (`DM.fold`) với `UA.editors()`: đúng 1 editor → đề xuất; ≥ 2 editor trùng tên / không khớp ai (kể cả editor chưa có Họ tên) → "cần chọn tay" (liệt kê, KHÔNG đoán, sửa ở ✏️). `ed_owner` đang là mã của 1 editor hiện có mà tên không khớp ai (editor đổi Họ tên) → coi là đúng; tên khớp đúng 1 editor KHÁC với chủ mã hiện tại (người cũ đổi tên, người mới lấy tên cũ) → KHÔNG tự tick, vào "cần chọn tay" với "đổi chủ? — kiểm tra tay". Popup xem trước + tick (chỉ đóng bằng ✕) → ghi từng máy CHỈ cột `ed_owner` + `eq('version')` (không qua `__seal`), máy vừa bị sửa → bỏ qua. Ẩn khi chưa chạy 31 / không còn máy cần gán.
  - 🕘 / 📜: nhãn "Mã chủ máy" / "Owner code", giá trị luôn hiện "(đã gán)" (không bao giờ chuỗi băm). Không có ở Danh sách / Excel / 📤 / hàng chờ duyệt.
  - **Triển khai:** (1) đưa app lên trước (chưa có cột → như cũ); (2) chạy 31 (sau 30) → kiểm tra cuối file `so_cot = 1, co_ham = 1`; (3) admin tải lại → 🩺 › 🔗 Gán mã chủ máy, máy "cần chọn tay" → ✏️ Sửa chọn đúng người. Sau bước 2 editor chỉ sửa được máy ĐÃ có mã chủ máy — làm bước 3 ngay. Trước 28b: giao Editor phụ trách cho mọi máy → 31 → 🔗 → 🔐 Chuyển → dùng thử → 28b (28b kiểm `old.ed_owner = my_owner_hash()`, spec server-enforce §4.4). Test: `e2e_editor_owner_test.py` (cả `TDMV_MIG28=a`).
- Nạp Excel: file không có cột → app mang giá trị đang có vào gói mã hoá (hàm `import_machines_by_id` không đổi). Dự án chặn ghi: xem spec server-enforce §4.4 (bản cũ: 28b cho ⚡ / ✅ của người không phải admin ghi `s_editor`; từ 2026-12-01 ⚡ / ✅ không còn ghi `s_editor` — 28b / A4 có thể chặn `s_editor` với người không phải admin, chỉ ➕ / 📋 qua duyệt mới đặt tên).
- Test: `e2e_editor_in_charge_test.py` (chạy cả `TDMV_MIG28=a`), `e2e_group_seal_test.py` [1] (GROUPS ↔ REG ↔ SEC, sec cũ không có `ed_phutrach`, noCol), `e2e_perm_parity_test.py` (8 cột s_*, PERM.edit 'editor' = perm_can_edit), `e2e_convert_tool_test.py` (8 cột s_*).

## 🔐 Gói mã hoá theo nhóm + chặn ghi phía máy chủ (giai đoạn A, migration 28a / 28b)
- **Vì sao:** trước đây mọi trường nhạy cảm của 1 máy nằm chung 1 cột `sec` → máy chủ không biết ai sửa trường nào. Nay mỗi NHÓM quyền (khớp `PERM.REG`) có 1 cột riêng `s_<nhóm>` để máy chủ (28b) chặn theo nhóm mà vẫn không đọc được nội dung. Chỉ 2 bảng `machines` + `mmtb_machines`; `suppliers` / `production_lines` / `payment_schedule` / `site_readiness` vẫn gói `sec` cũ (không qua nhóm, `SEAL.broken` không ảnh hưởng chúng).
- **`seal.js` → `window.SEAL`:** `GROUPS` (machines: name, model, capacity, supplier = ncc + thuong_hieu, value, person, notes, editor = ed_phutrach · mmtb_machines: name + alias_names, code, model, capacity, supplier, value, person, notes), `BLANK` (giá trị trống ghi vào cột gốc), `cols(t)` / `fields(t)` / `groupOf(t, f)` / `colFields(t)`, `on[t]` (máy chủ có `s_name`), `broken[t]` (có `s_name` nhưng thiếu cột niêm phong khác → `__seal` từ chối `seal_cols`, 🔐 không chạy), `OPT` + `noCol` (trường nhóm mà cột gốc có thể chưa có, vd `ed_phutrach` trước 30), `probe(sb)`, `sealOn(t)`, `fmtOf(row)` → `'g1' | 'sec' | 'plain'`, `sealGroups(t, row, cur, get)`, `sealAll(t, vals)`, `openRow(row)` (đọc được cả 3 dạng + dòng lai), `encGroup / decGroup`.
- **Định dạng:** `s_<nhóm>` = `g1:dk:<base64>` (AES-GCM, cùng khoá dữ liệu với `e1:`; `dk` = mã khoá). Cột gốc của trường nhạy cảm luôn trống (`BLANK`). Dòng đã chuyển có `sec = null`.
- **Quy tắc `cur` của `__seal(t, row, cur, get)` (BẮT BUỘC ở mọi đường ghi 2 bảng máy):** THÊM / ghi đủ nhóm → `cur = null` (đủ mọi nhóm, trường thiếu = BLANK); SỬA → `cur` = bản HIỆN TẠI đã mở (DATA / dòng `__open`) + `get` nếu cần (`dvGet` cho DATA đã thoát HTML) → chỉ niêm phong nhóm có trường đổi, nhóm còn lại không gửi; `cur` là dòng `sec` cũ → niêm phong đủ nhóm + `sec: null`; `cur` 🔒 (`__locked`) → ném `{code:'locked'}`; thiếu `cur` mà nhóm chỉ có 1 phần trường → `seal_partial`. Không bao giờ gửi bản rõ.
- **THÊM TRƯỜNG MÃ HOÁ MỚI:** thêm vào `SEAL.GROUPS` (+ `BLANK`) đúng nhóm, `PERM.REG` (cùng nhóm), `SEC` (index.html) nếu còn đường gói cũ; nhóm MỚI → migration mới thêm cột `s_<nhóm>` + sửa `perm_can_edit` / hàm nạp Excel. Cột gốc có thể chưa có trên máy chủ lúc app lên → thêm vào `SEAL.OPT`. Test `e2e_group_seal_test.py` [1] so GROUPS ↔ REG ↔ SEC, `e2e_perm_parity_test.py` so app ↔ SQL.
- **Máy chủ (28b, `20261205_28b_enforce.sql`):** trigger `aa_enforce_write` (BEFORE, chạy trước trigger tính toán / 27) trên `machines`, `mmtb_machines`, `delivery_milestones`, `payment_schedule`, `site_readiness`; admin / chủ bảng / SQL Editor bỏ qua, anon bị chặn. Người không phải admin:
  - `machines`: không thêm máy; chỉ sửa máy CỦA MÌNH (`old.ed_owner = my_owner_hash()`, migration 31 — máy chưa có chủ máy → chỉ admin); mỗi cột ĐỔI GIÁ TRỊ phải có trong danh sách ⚡ `enforce_col_group` VÀ nhóm được `perm_can_edit`: **dates** = `dathang, tamungtt, ngay_xn_ct, xuatxuong, tauchay_tt, capcang_tt, venm_tt, lapdat_tt, chaythu_tt, nghiemthu_tt, ditautt, lanhtt, vekh, vedukienn` · `danhgia` = dates hoặc status · **purchase** = `hinh_thuc_mua, hinh_thuc_can_xn` · **notes** = `s_notes, giaitrinh, ghichu_ld`. Mọi cột khác (`sec`, `s_name`…, `s_editor`, `ed_phutrach`, `ed_owner`, `ma_may`…) chỉ admin → phải qua ✏️ Sửa (hàng chờ duyệt). `ditautt / lanhtt` chỉ sửa khi máy chưa về.
  - `mmtb_machines`: chỉ `lifecycle_status, commissioned_date, needs_info, tracking_synced_at` của máy ĐÃ liên kết Tiến độ (đồng bộ). `delivery_milestones`: chỉ máy đã liên kết, chỉ `actual_date`, không xoá. 💳 / checklist: cần nút Thanh toán + máy của mình.
  - **Thêm cột vào ⚡ / đồng bộ (cho người không phải admin ghi thẳng) → phải tạo MIGRATION MỚI thay `enforce_col_group`** (không sửa file 28b đã chạy), nếu không máy chủ chặn "Không được phép ghi".
  - Nạp Excel (`import_machines_by_id`, `replace_all_machines`): chỉ admin (app: `importMachines` từ chối + toast). Thêm máy (➕ / 📋) của editor luôn qua hàng chờ; applier duyệt chạy bằng quyền admin. Lỗi 42501 "Không được phép ghi…" → `dbErrText` có câu dễ hiểu.
  - **App khớp máy chủ:** chủ máy `ed_owner = my_owner_hash()` (`dOwn`, `ownHash` — xem mục Editor phụ trách); ⚡ / ✅ chỉ ghi cột ⚡ (không bao giờ `ed_owner` / `s_editor`); đồng bộ Danh mục của người không phải admin chỉ ghi trạng thái + mốc máy ĐÃ liên kết (`catalog_sync.js` `narrow`, còn lại 'held'); yêu cầu Sửa chỉ chứa trường đổi (`CR.trim`) để admin duyệt không ghi đè trường khác.
- **28a (`20261127_28a_group_columns.sql`):** thêm 8 cột `s_*` mỗi bảng, `perm_can_edit(mod, group)` + `perm_has_action`, hàm nạp Excel chép `s_*`. Kiểm tra cuối file: `co_cot_machines = 8, co_cot_mmtb = 8, so_ham = 2`. 28a không chặn gì. **28b** tự kiểm đầu file (thiếu 28a/29/30/31 → "Thiếu migration…"; còn dòng có `sec` → "Chưa chuyển xong…") rồi mới áp dụng (1 giao dịch). Gỡ: `20261205_28b_rollback.sql` (`so_trigger = 0, co_ham = 0, chan_nap_excel = 0`).
- **🔐 Chuyển / ♻️ Khôi phục (`seal_tool.js`, `window.SEALT`, 📚 Thư viện › 🩺, chỉ admin):** từng bảng riêng: ⬇️ Sao lưu (file `SaoLuu_MaHoa_<bảng>_<giờ>.json` VẪN mã hoá: `sec`, `s_*`, cột gốc gói trong `pc`) → chọn lại đúng file (SHA-256) → 🧪 Chạy thử (niêm phong rồi mở lại, lệch 1 trường là khoá Ghi) → 💾 Ghi (từng dòng, `eq('version')`, 0 dòng / lỗi → dừng) → 🔎 Kiểm tra N/N. Dòng 🔒 không bao giờ bị ghi. ✕ = dừng sau dòng đang ghi (✕ lúc còn đang đọc cũng giữ). ♻️: kiểm file (không có chữ rõ, `pc` đúng bộ khoá — thiếu / thừa → `backup_cols`, riêng khoá `SEAL.OPT` được thiếu), bắt sao lưu hiện trạng trước, dòng bị sửa sau sao lưu chỉ ghi khi admin xác nhận; file thiếu khoá `s_*` (làm trước khi có cột, vd `s_editor`) → ghi null + câu báo "Editor phụ trách … nay để trống". Sau khi chuyển, "Sửa lần cuối" của mọi máy là admin; trigger có thể tính lại ngày tự tính (công cụ liệt kê). 🔐 Mã hoá ngay (banner, `encryptExisting`) chỉ lo dòng CHƯA mã hoá — đếm / chọn lọc phía máy chủ, dòng ghi 0 dòng → báo "bỏ qua N", không tự tải lại.
- **Test:** `e2e_group_seal_test.py` (SEAL + đường ghi chỉ gửi nhóm đổi), `e2e_convert_tool_test.py` (🔐 / ♻️), `e2e_perm_parity_test.py`, `e2e_enforce_ui_test.py` (app chặn như máy chủ), `e2e_enforce_sql_test.py` (28b SQL), `e2e_enforce_app_test.py` (app chạy trên 28b), `e2e_editor_owner_test.py`, `e2e_editor_own_test.py`, `e2e_change_requests_test.py` [8] (`CR.trim`). Biến `TDMV_MIG28=a` (nối 28a) / `ab` (nối 29, 30, 31 + 28b) cho bộ có nạp migration 22+.
- Spec / kế hoạch: repo dự phòng `docs/superpowers/specs/2026-11-26-server-enforce-design.md`, `docs/superpowers/plans/2026-11-27-phase-a-group-seal.md`.

### Hướng dẫn triển khai (cho người vận hành — làm đúng thứ tự)
1. **(Đã xong)** Đã chạy 28a, 29, 30, 31 trên Supabase; đã bấm 🩺 › 🔗 Gán mã chủ máy.
2. **Đưa app mới lên:** merge nhánh `feature/a5-final` vào `main` rồi push (GitHub Desktop: Commit → Push; Vercel tự cập nhật sau 1–2 phút). Báo mọi người tải lại trang. *Kết quả mong đợi:* app chạy như cũ, không lỗi.
3. **🔐 Chuyển dữ liệu** (admin, mở khoá mã hoá): 📚 Thư viện › 🩺 Kiểm tra dữ liệu › "🔐 Chuyển sang gói theo nhóm". Làm bảng **Tiến độ máy về** trước:
   - ⬇️ Tải file sao lưu → chọn lại đúng file vừa tải (*mong đợi:* "✓ Đúng file vừa tải").
   - 🧪 Chạy thử (*mong đợi:* "N/N dòng khớp", không có dòng đỏ "Lệch").
   - 💾 Ghi (*mong đợi:* "Đã ghi N/N dòng").
   - 🔎 Kiểm tra (*mong đợi:* "✓ N/N dòng mở được bằng định dạng mới, khớp sao lưu").
   - Rồi chọn **Danh mục máy** ở hàng nút trên cùng, làm lại đủ 4 bước.
   - Cất các file `SaoLuu_MaHoa_*.json` vào thư mục `_du_lieu_goc\` (ngoài git, KHÔNG gửi cho ai).
   - Có dòng 🔒 / chữ đỏ / dừng giữa chừng → **dừng lại, chụp màn hình, báo Claude**. Lưu ý: sau bước này "Sửa lần cuối" của mọi máy sẽ là admin; vài máy có ngày dự kiến / đánh giá tự tính lại (công cụ liệt kê — không phải lỗi mã hoá).
4. **Dùng thử 1–2 ngày:** editor dùng ⚡ như thường; admin duyệt yêu cầu ở 📝. Có gì lạ → báo Claude.
5. **Ngay trước 28b:** nhắn mọi người **đóng tab cũ hoặc bấm Ctrl+F5**. Rồi vào Supabase › SQL Editor, dán toàn bộ file `supabase/migrations/20261205_28b_enforce.sql`, bấm Run. *Mong đợi:* `co_ham = 2, so_trigger = 5, cr_da_siet = 2, con_sec = 0, co_chu_may = 1, chan_nap_excel = 2` + `may_chua_co_chu` = số máy chưa có chủ máy (các máy này từ giờ chỉ admin sửa — gán ở 🩺 › 🔗 hoặc ✏️ Sửa). Báo lỗi "Chưa chuyển xong…" → quay lại bước 3; "Thiếu migration…" → báo Claude.
6. **Thử:** đăng nhập 1 editor → ⚡ sửa ngày máy của mình → lưu được; máy của người khác → bị chặn (không có nút / báo "Không được phép ghi").
7. **Sự cố** (người dùng bị chặn sai, không làm việc được): chạy `supabase/migrations/20261205_28b_rollback.sql` (*mong đợi:* `so_trigger = 0`) rồi báo Claude. **Khôi phục dữ liệu** (chỉ khi thật cần, ví dụ dữ liệu bị sai sau bước 3): 🩺 › "♻️ Khôi phục từ file sao lưu" → chọn file `SaoLuu_MaHoa_*.json` của bước 3 → làm theo các bước trên màn hình.

## 📣 Nhắc cập nhật — Tiến độ máy về (2026-12-11, `remind.js`, window.RM)
- Nút `#btnRm` "📣 Nhắc cập nhật" ở thanh công cụ Danh sách (cạnh 🔗 Danh mục), **chỉ admin** (như 🏷: không có ô tick quyền, không trong `PERM.REG`); `rmOpen()` thoát ngay nếu không phải admin.
- Popup (có ô tick → chỉ đóng bằng ✕): mọi máy CHƯA có `venm_tt` trong `DATA` (đã bỏ thùng rác), gom theo `ed_phutrach` (so `DM.fold`), nhóm A→Z, "❓ Chưa giao editor" cuối; trong nhóm xếp theo ngày dự kiến về (`DM.arrivalStatus().date`). Dòng: tên · giai đoạn (`OV_LC[DM.lifecycle]`) + "DK về dd/mm/yyyy"; quá hạn → "⚠ quá hạn N ngày (DK …)". User chọn: KHÔNG ghi NCC / giá trị (tin nằm chữ rõ trên Teams).
- Ô tick từng nhóm (`RM.off`, giữ trong phiên) + Chọn hết / Bỏ hết, xem trước `#rmPrev` đổi ngay; 📋 `RM.copy` chép `text/html` (đậm, gạch đầu dòng, link app) + `text/plain` (dự phòng `writeText` / `execCommand`). Không ghi DB, không gửi đi đâu, không 📜.
- Bước B (sau): app tự gửi vào nhóm Teams qua Workflows ("Post to a channel when a webhook request is received") bằng Edge Function giữ link webhook (KHÔNG để link trong app — repo công khai), máy chủ kiểm admin + ghi nhật ký. Dùng lại `RM.groups` / `RM.message`.
- Test: `e2e_remind_test.py`.

## 🕐 Đồng hồ thanh trên (2026-11-25)
- Ô `.updated` trên thanh trên: `#updDate` = ngày hôm nay `dd/mm/yyyy`, `#updTime` = `🕐 HH:MM:SS` theo giờ máy, chạy mỗi giây bằng 1 `setInterval` duy nhất (`window.__clock`, hàm `updClockTick` trong index.html, phần CHUYỂN PHÂN HỆ). Đổi phân hệ không tạo thêm interval.
- Giờ cập nhật dữ liệu nằm ở `title` của `.updated` ("Dữ liệu cập nhật: dd/mm/yyyy HH:MM"; Tiến độ theo `DATA_TS`, Danh mục theo `updated_at` mới nhất) — `updHeaderTs()`.
- `icons.js`: MutationObserver bỏ qua thay đổi bên trong `#updTime` / `#updDate` (không `decorate()` mỗi giây). theme.css: `#updTime` dùng `tabular-nums` để chữ số không nhảy.
- Test: `e2e_clock_test.py` (định dạng, 1 interval, không decorate mỗi giây, qua nửa đêm, thanh trên không tràn).
