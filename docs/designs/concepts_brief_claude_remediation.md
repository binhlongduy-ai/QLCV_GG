# Kế hoạch gộp các bản vá toàn vẹn, phân quyền, hiệu năng và UI/UX cho QLCV_CBTD

* **Tác giả:** binhlongduy-ai (Nguyễn Bình)
* **Ngày:** 2026-12-20

---

## Overview

Bản kế hoạch này tổng hợp và đánh giá tính khả thi của 11 nhóm bản vá (chia làm 2 đợt) nhằm khắc phục các lỗ hổng về tính toàn vẹn dữ liệu giữa Google Sheets và `CacheService`, phân quyền truy cập dữ liệu, dọn dẹp tài nguyên/file rác, và cải thiện trải nghiệm giao diện trên hệ thống `QLCV_CBTD`:

- **Đợt 1 (Ưu tiên cao & toàn vẹn dữ liệu):**
  - **F01:** Hoãn ghi `CacheService` (`audk:*`, `ntfk:*`) trong [24_Activity.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/24_Activity.js) cho tới sau khi `Q.Repo.commitBatch()` và `Q.Env.flush()` thành công ở [80_Pipeline.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/80_Pipeline.js), đồng thời hủy bỏ khi `rollbackBatch()`.
  - **F02:** Làm sạch chế độ `dryRun` trong [51_Svc_Inactivity.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/51_Svc_Inactivity.js) để không gọi `Q.UserCache.put`, `Q.Audit.log`, `Q.Notify.send`, hoặc thay đổi hàng đợi thư khi `dryRun=true`.
  - **F04:** Giữ mở `audit.clear` trong [46_Svc_Audit.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/46_Svc_Audit.js) nhưng bắt buộc server tự xuất toàn bộ `AuditLogs` ra file CSV vào `BACKUP_FOLDER_ID` trên Google Drive trước khi gọi `Q.Repo.audit.clearAll()`, không tin tên file do client gửi lên.
  - **F05:** Khắc phục việc `installTriggers()` trong [95_Setup.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/95_Setup.js) xóa trigger `flushPerfLogs` mà không tạo lại — gọi `Q.Perf.flush()` định kỳ qua `dailyHealth` hoặc `keepWarm`.
  - **F06 & E01:** Gỡ bỏ `app/tools/import_live_demo.py` và xóa các file rác rỗng ngoài ý muốn (`app/0)`, `app/backend/src/0`, `1)`, `keepEnd)`, `maxTasks)`).

- **Đợt 2 (Phân quyền, Hiệu năng & UI/UX):**
  - **F08:** Ép `baseUnit = ctx.user.org_unit` cho CBTD khi gọi `user.options` (`mode=collaborator`) trong [43_Svc_Users.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/43_Svc_Users.js) và loại bỏ trường `phone` nếu UI không sử dụng.
  - **F09:** Kiểm soát phạm vi truy cập công việc cho `mail.status` (lọc theo `P.visibleTasks`) và `mail.retry` (kiểm tra `P.taskOrFail` với người không phải Admin) trong [50_Svc_Mail.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/50_Svc_Mail.js).
  - **F10:** Trong `dashboardTasksFor` ([44_Svc_Dashboard.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/44_Svc_Dashboard.js)), nếu CBTD hoặc KSV bị thiếu/rỗng `org_unit`, trả về mảng công việc rỗng thay vì bỏ qua bước lọc đơn vị.
  - **F13:** Dọn sạch toàn bộ khóa `qlcv_*` trong `sessionStorage` (bao gồm `qlcv_boot_v1:*` và `qlcv_ws_v1:*`) khi `logout()` và `onSessionExpired()` trong [main.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/main.js).
  - **F14:** Gọi `flushResults()` sau mỗi 5 thư trong vòng lặp gửi của `Mail.dispatch` ([50_Svc_Mail.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/50_Svc_Mail.js)) thay vì chỉ xả 1 lần cuối lô.
  - **G01–G06:** Sửa CSP để nút Google Sign-In hiển thị ổn định ([index.html](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/index.html)), cập nhật mô tả màn hình Nhật ký khớp nút Xóa ([admin.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/views/admin.js)), ẩn nút "Vá hệ quả duyệt dở" khi `admin.reconcile` bị khóa trên Live ([reviews.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/views/reviews.js)), sắp việc đang mở lên trước việc đã hoàn thành trên danh sách mặc định ([working-set.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/working-set.js) & backend `task.list`), sửa độ tương phản chữ `%` trên `.pbar` ([app.css](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/css/app.css)), và bổ sung tab hướng dẫn Admin trong [help.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/views/help.js).

---

## Analysis

### 1. Các mâu thuẫn kỹ thuật & phương án giải quyết

1. **Tốc độ khử trùng lặp (`CacheService`) vs. Tính nguyên tử của giao dịch Sheet (F01 & F02):**
   - *Mâu thuẫn:* `Q.Audit.log` và `Q.Notify.send` ghi vào `CacheService` ngay khi được gọi để tránh trùng lặp nhanh, nhưng nếu `commitBatch()` hoặc `Env.flush()` thất bại (hoặc khi chạy `dryRun=true` rồi `rollbackBatch()`), `CacheService` đã bị ghi trước mà không thể tự rollback.
   - *Giải pháp:* Đưa một hàng đợi cache tạm (in-memory pending cache puts) vào vòng đời batch của `Q.Repo` / `Q.Env` (chứ không chỉ đặt riêng trong `80_Pipeline.js`). Mọi lệnh `cachePut` liên quan đến dữ liệu giao dịch (`audk:*`, `ntfk:*`) chỉ được đẩy vào hàng đợi khi đang trong batch; chỉ thực thi `Q.Env.cachePut` sau `commitBatch()` + `Env.flush()`, và xóa sạch hàng đợi khi `rollbackBatch()`. Cách này bảo vệ đồng thời cả `80_Pipeline.js`, `51_Svc_Inactivity.js`, và `50_Svc_Mail.js`.
   - *Riêng với F02 (`dryRun` trong `51_Svc_Inactivity.js`):* `Q.UserCache.put(up)` ghi thẳng vào cache người dùng ngoài `Q.Repo`. Khi `dryRun=true`, bắt buộc phải bỏ qua hoàn toàn các lời gọi `Q.UserCache.put`, `Q.Audit.log`, `Q.Notify.send`, `Q.MailService.enqueue`, và `Q.Repo.*.update/insert` (chạy mô phỏng thuần tính toán danh sách `warned`/`locked`).

2. **Quyền dọn dẹp `AuditLogs` của Admin vs. Yêu cầu chống xóa dấu vết kiểm toán (F04 & G02):**
   - *Mâu thuẫn:* Cho phép Admin xóa `AuditLogs` để giảm tải Google Sheets nhưng nếu tin tưởng bước xuất file phía trình duyệt (client gửi `fileName`/`savedAt` lên server), kẻ xấu hoặc lỗi mạng có thể làm mất dữ liệu gốc trước khi xóa.
   - *Giải pháp:* Server tự đọc toàn bộ `AuditLogs`, xuất file CSV (tái sử dụng hàm `buildCsv`/`toCsvCell` có chống CSV injection `=+\-@` như ở [95_Setup.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/95_Setup.js)) và lưu trực tiếp lên Google Drive (`BACKUP_FOLDER_ID`). Chỉ khi tạo file Drive thành công mới gọi `clearAll()` và ghi dòng `audit.clear` đầu tiên với tên file do server sinh. Đồng thời cập nhật câu mô tả ở [admin.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/views/admin.js) để khớp với hành vi thực tế.

3. **Bảo toàn trạng thái gửi mail khi chạy lô vs. Hạn mức gọi Sheet I/O (F14):**
   - *Mâu thuẫn:* Ghi kết quả từng thư một vào Sheet làm tăng số lần khóa `LockService` và gọi `SpreadsheetApp`; nhưng ghi 1 lần cuối lô (hiện tại `flushResults()` chỉ chạy ở cuối vòng lặp) khiến toàn bộ thư đã gửi bị kẹt ở trạng thái `PROCESSING` nếu script chạm giới hạn 6 phút của GAS.
   - *Giải pháp:* Kích hoạt `if (results.length >= 5) flushResults();` ngay trong vòng lặp gửi của `Mail.dispatch` để giới hạn tối đa 5 thư rủi ro khi crash mà vẫn giảm 80% số lần mở khóa Sheet so với ghi từng thư.

4. **Chính sách CSP chặt vs. Thư viện Google Identity Services (G01):**
   - *Mâu thuẫn:* `index.html` chặn inline style (`style-src 'self' https://accounts.google.com`), nhưng `gsi/client` của Google chèn inline style khi render nút đăng nhập `#gbtn`.
   - *Giải pháp:* Bổ sung `'unsafe-inline'` vào `style-src` trong `index.html` và `render.yaml` (không nới lỏng `script-src` hay `object-src`).

### 2. Đánh đổi thứ cấp (Secondary Trade-offs)
- **F05 (`flushPerfLogs`):** Nếu gắn `Q.Perf.flush()` vào `keepWarm()` (5 phút/lần), log hiệu năng được xả kịp thời trước khi `CacheService` hết hạn nhưng cần kiểm tra điều kiện (chỉ mở Sheet ghi khi có dữ liệu) để không làm chậm `keepWarm()`. Nếu chỉ gắn vào `dailyHealth()` (22:00 hằng ngày), có thể mất log buổi sáng nếu `CacheService` bị đầy/xóa sớm.
- **F04 (Server xuất CSV lên Drive):** Phụ thuộc vào cấu hình `BACKUP_FOLDER_ID` trên Script Properties. Nếu chưa cấu hình `BACKUP_FOLDER_ID`, `audit.clear` trên Live sẽ từ chối chạy (fail-safe) thay vì lưu vào gốc Drive. Trên môi trường test Node.js không có `DriveApp`, cần tiêm hook/driver tương tự `driveWriter` trong `dailyLogCleanup`.
- **G03 (Ẩn nút `admin.reconcile`):** Cần truyền thông tin `lockedActions` (từ `Q.Config.LOCKED_ACTIONS` khi `Q.Env.runtime === 'gas'`) trong `auth.me` / `app.bootstrap` ([44_Svc_Dashboard.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/44_Svc_Dashboard.js)) để frontend (`reviews.js`) biết chính xác khi nào ẩn nút, tránh hardcode danh sách khóa ở 2 nơi.
- **G04 (Sắp xếp việc mở trước việc hoàn thành):** Cần áp dụng đồng nhất cả ở `workingSet.queryTasks()` ([working-set.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/working-set.js)) và backend `TaskService.list()` khi không lọc `status` và dùng thứ tự mặc định.

### 3. Kết quả lý tưởng cuối cùng (Ideal Final Result)
- Dữ liệu trên Google Sheets, `CacheService`, và `sessionStorage` luôn đồng bộ sau mỗi thao tác ghi, không bao giờ để lại dấu vết giả từ `rollbackBatch()`, `dryRun`, hoặc phiên đăng xuất cũ.
- Mọi thao tác quản trị có tính phá hủy (`audit.clear`) đều có bản sao lưu bất biến do server tự tạo trên Google Drive trước khi xóa.
- Không có lỗ hổng vượt quyền theo đơn vị hoặc theo `taskId`/`msgId` ở các API phụ trợ (`user.options`, `mail.status`, `mail.retry`, `dashboardTasksFor`).
- Giao diện phản ánh đúng quyền hạn và trạng thái hệ thống Live, dễ đọc trên mọi mức tiến độ.

---

## Goals vs. Non-Goals

### Goals (Mục tiêu cần đạt)
1. **Đợt 1:** Đảm bảo 100% tính nguyên tử cho cache idempotency (`F01`), cô lập hoàn toàn `dryRun` (`F02`), bảo vệ dữ liệu `AuditLogs` bằng backup CSV phía server trên Drive (`F04`), khôi phục cơ chế xả `PerfLogs` (`F05`), và dọn sạch script/file rác (`F06`, `E01`).
2. **Đợt 2:** Vá triệt để 4 điểm hở phân quyền/dọn phiên (`F08`, `F09`, `F10`, `F13`), bật xả batch 5 thư trong `Mail.dispatch` (`F14`), và hoàn thiện 6 điểm UI/UX (`G01`–`G06`).
3. Toàn bộ test hiện có (`npm test` trong `app/`) tiếp tục pass và có thêm unit test bao phủ các điểm vá mới.

### Non-Goals (Ngoài phạm vi)
1. Không thay đổi kiến trúc tổng thể của `SheetDriver`, `Working Set`, hay chuyển đổi cơ sở dữ liệu khỏi Google Sheets.
2. Không mở lại các action đang nằm trong `LOCKED_ACTIONS` trên Live (như `admin.reconcile`, `admin.restore`, `admin.mailClear`).
3. Không thay đổi quy trình nghiệp vụ duyệt tiến độ, gửi thông báo, hay cấu trúc bảng `Schema` hiện tại.

---

## Key Architectural Considerations & Risks

1. **Ranh giới giao dịch Batch ngoài `80_Pipeline.js` (F01):** Các tác vụ nền (`51_Svc_Inactivity.js`, `50_Svc_Mail.js`) tự gọi `Q.Repo.beginBatch()` / `commitBatch()` / `rollbackBatch()`. Cần gắn hàng đợi `cachePut` vào `Q.Repo` batch (`commitBatch` + `Env.flush()` mới xả cache, `rollbackBatch` thì hủy) để bảo vệ cả request HTTP lẫn trigger nền.
2. **Kiểm tra phụ thuộc trước khi xóa/sửa (F06, F08):** Kiểm tra không có script/UI nào gọi `import_live_demo.py` hay đọc `u.phone` từ `user.options` trước khi gỡ.
3. **Đồng bộ Backend và Working Set (F10, G04):** Cập nhật nhất quán cả `44_Svc_Dashboard.js` / `40_Svc_Tasks.js` lẫn `working-set.js`.
4. **Quyền và giới hạn thực thi trên Google Apps Script (F04, F05):** `DriveApp` trong `audit.clear` bắt buộc có `BACKUP_FOLDER_ID`; kiểm tra danh sách file `app/backend/src/` sạch trước khi `clasp push`.
