# Drift Report — 2026-12-16

Đối chiếu toàn bộ tài liệu trong `docs/designs/` và `app/docs/` với mã nguồn thực tế hiện hành (`GAS @46`, `sw.js qlcv-v37`, `90_Router.js` `49` actions, `npm test` `113/113 PASS`).

## docs/designs/perf_working_set_hybrid.md

* **Trạng thái tự làm mới UI khi đứng yên (`working-set.js`):** Mục Technical Plan §3.1 nêu *"tự kích hoạt render lại `swrLoader` khi SWR nền nhận `dataVer` mới"*, nhưng trong mã nguồn thực tế (`working-set.js` L72–75, `main.js` L100), `onServerVersion(ver)` chỉ đặt `state.stale = true` để làm mới ở lần gọi `workingSet.load()` / chuyển tab / lọc kế tiếp, chứ không chủ động ép màn hình đang đứng yên tự render lại ngay lập tức.
* **Trạng thái tài liệu:** Đầu tài liệu ghi `**Status:** Proposed (Goldfish Resolved)`, trong khi phần triển khai mã nguồn thực tế đã hoàn tất và phát hành lên Live (`@46` / `qlcv-v37`).

## docs/designs/concepts_brief.md & docs/designs/rfc_perf_working_set_hybrid.md

* Đây là các bản nháp tiền đề trước vòng Goldfish Review, vẫn giữ 2 giả định đã được chỉnh sửa trong bản thiết kế cuối (`perf_working_set_hybrid.md`): (1) gọi tên mô hình là `Phương án C` (trùng với `Alternative C`), và (2) chưa giới hạn rõ `computeDashboard` chỉ áp dụng cho `KSV / BGD / Admin` (giữ `CBTD` ở Server).

## docs/designs/design_draft.md

* Là bản nháp trung gian trước khi áp dụng 14 chỉnh sửa của `egm-resolve`; phần `Detailed Implementation` chưa cập nhật `Env_Memory.js`, `ver:Users`, `orgUnits` mảng, `archivedByAssignee[orgUnit][userId]`, `logout()` và parity test như bản `perf_working_set_hybrid.md`.

## app/docs/ARCHITECTURE.md

* **Phiên bản Service Worker & Live Deployment (L220, L235):** Tài liệu vẫn ghi `sw.js` `qlcv-v35`, Apps Script `@45`, và `111/111` test cases; thực tế mã nguồn đã nâng lên **`qlcv-v37`**, **`@46`**, và **`113/113`** test cases.
* **Thiếu mô tả lớp Working Set (`app/frontend/js/working-set.js`):** Mục 4 (`Kiến trúc giao diện`) chưa bổ sung `working-set.js`, endpoint `workspace.snapshot`, cơ chế `meta.dataVer` (`Q.Pipeline.setMetaProvider`) và việc `task.list` mặc định không đọc `EmailOutbox`.

## app/docs/DEPLOYMENT.md

* **Phiên bản Live & số lượng test (L3, L69, L90, L103):** Vẫn ghi `Backend GAS @45`, `Frontend PWA qlcv-v35`, và `111/111 PASS`; thực tế hiện tại là **`@46`**, **`qlcv-v37`**, và **`113/113 PASS`**.

## app/docs/API.md

* No drift detected (đã đồng bộ đủ 49 actions gồm `workspace.snapshot`, tham số `includeMail` của `task.list`, và `meta.dataVer`).

## app/docs/COMPONENTS.md, VERIFY_GAS.md, HUONG_DAN_SMS_ZALO.md, CODE_REVIEW.md, REVIEW_TEAM.md

* `COMPONENTS.md` khớp đủ 12 tệp trong `app/frontend/js/components/`.
* `CODE_REVIEW.md` và `REVIEW_TEAM.md` là các báo cáo review lịch sử (không còn phản ánh trạng thái `@46` / `qlcv-v37` hiện tại, không dùng làm đặc tả vận hành).
* `VERIFY_GAS.md` và `HUONG_DAN_SMS_ZALO.md`: No drift detected.
