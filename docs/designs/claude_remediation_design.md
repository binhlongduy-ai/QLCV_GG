# Kế hoạch vá lỗi toàn vẹn dữ liệu, phân quyền, hiệu năng và UI/UX cho QLCV_CBTD

*   **Author:** binhlongduy-ai (Nguyễn Bình)
*   **Status:** Proposed
*   **Date:** 2026-12-20

--------------------------------------------------------------------------------

## Overview

Tài liệu này mô tả thiết kế kỹ thuật để khắc phục 11 nhóm vấn đề (gồm **Đợt 1** và **Đợt 2**) được xác nhận từ báo cáo đánh giá dự án `QLCV_CBTD` (hệ thống quản lý công việc cho Cán bộ tín dụng `CBTD`, Kiểm soát viên `KSV`, Ban Giám đốc `BGD` và `Admin` trên Google Apps Script + Google Sheets; phiên bản `@52`, commit `6379857`). Các mã còn lại trong báo cáo gốc (`F03`, `F07`, `F11`, `F12`) đã được xử lý ở các bản trước hoặc nằm ngoài phạm vi bản vá này. Các thay đổi tập trung vào bốn trục chính: đảm bảo tính nguyên tử giữa Google Sheets và `CacheService`/`sessionStorage`, vá các lỗ hổng kiểm soát phạm vi dữ liệu theo đơn vị/vai trò, bảo vệ dữ liệu kiểm toán và log hiệu năng khi vận hành trên Google Apps Script, cùng các điều chỉnh giao diện để đồng bộ với trạng thái hệ thống Live.

## The Problem

1. **Mất đồng bộ trạng thái giữa bộ nhớ đệm và Google Sheets (`F01`, `F02`, `F13`, `F14`):**
   - `Q.Audit.log` và `Q.Notify.send` ghi khóa chống trùng (`audk:*`, `ntfk:*`) vào `CacheService` ngay thời điểm gọi hàm, trước khi `Q.Repo.commitBatch()` và `Q.Env.flush()` ghi xuống Google Sheets. Nếu giao dịch thất bại hoặc gọi `rollbackBatch()`, dữ liệu Sheets không được lưu nhưng khóa cache đã tồn tại, khiến các lần gọi lại bị bỏ qua.
   - Chế độ `dryRun=true` trong `51_Svc_Inactivity.js` vẫn thực thi `Q.UserCache.put`, `Q.Audit.log`, `Q.Notify.send`, và làm thay đổi dữ liệu trước khi `rollbackBatch()`.
   - Khi đăng xuất hoặc hết phiên, `sessionStorage` vẫn giữ lại các khóa `qlcv_boot_v1:*` và `qlcv_ws_v1:*`, tạo rủi ro lộ dữ liệu người dùng trước trên máy dùng chung.
   - Trong `Mail.dispatch` (`50_Svc_Mail.js`), `flushResults()` chỉ chạy một lần cuối vòng lặp; nếu script chạm ngưỡng 6 phút của Google Apps Script giữa chừng, toàn bộ thư đã gửi thành công vẫn kẹt ở trạng thái `PROCESSING`.

2. **Rủi ro mất dấu vết kiểm toán, thất thoát log và file rác (`F04`, `F05`, `F06`, `E01`):**
   - Hành động `audit.clear` (`46_Svc_Audit.js`) đang tin tưởng `fileName` do trình duyệt gửi lên và gọi `clearAll()` mà không tự sao lưu dữ liệu gốc trên máy chủ.
   - Hàm `installTriggers()` (`95_Setup.js`) liệt kê `flushPerfLogs` trong danh sách dọn dẹp nhưng không tạo lại trigger, khiến dữ liệu `PerfLogs` trong cache không được xả định kỳ xuống Sheet.
   - Còn tồn tại `app/tools/import_live_demo.py` và các file rác rỗng (`app/0)`, `app/backend/src/0`, `1)`, `keepEnd)`, `maxTasks)`) trong cây thư mục dự án.

3. **Khe hở kiểm soát phạm vi dữ liệu và bất đồng bộ UI/UX (`F08`, `F09`, `F10`, `G01`–`G06`):**
   - `user.options` (`mode=collaborator`) chưa ép `baseUnit = ctx.user.org_unit` cho vai trò CBTD và vẫn trả về trường `phone` không cần thiết.
   - `mail.status` và `mail.retry` chưa kiểm tra quyền truy cập công việc tương ứng (`P.visibleTasks` / `P.taskOrFail`) cho người dùng không phải Admin.
   - `dashboardTasksFor` bỏ qua bước lọc đơn vị nếu CBTD hoặc KSV bị thiếu `org_unit` thay vì chặn trả rỗng.
   - Giao diện còn 6 điểm lệch: chính sách CSP chặn inline style của nút Google Sign-In (`G01`), mô tả nút xóa Nhật ký chưa khớp hành vi sao lưu (`G02`), nút "Vá hệ quả duyệt dở" vẫn hiện khi `admin.reconcile` bị khóa trên Live (`G03`), danh sách mặc định chưa ưu tiên việc đang mở trước việc đã hoàn thành (`G04`), độ tương phản chữ `%` trên `.pbar` thấp (`G05`), và thiếu tab hướng dẫn Admin trong `help.js` (`G06`).

## Goals

*   **Đợt 1 — Toàn vẹn dữ liệu & vệ sinh hệ thống:**
    *   Đảm bảo 100% khóa `audk:*` và `ntfk:*` chỉ được ghi vào `CacheService` sau khi `commitBatch()` và `Env.flush()` thành công, và bị hủy hoàn toàn khi `rollbackBatch()` (`F01`).
    *   Cô lập hoàn toàn chế độ `dryRun=true` trong `51_Svc_Inactivity.js`: không ghi `UserCache`, `AuditLogs`, `Notifications`, hàng đợi thư, hay thay đổi Google Sheets (`F02`).
    *   Bắt buộc `audit.clear` tự xuất toàn bộ `AuditLogs` ra file CSV (chống CSV injection) vào thư mục `BACKUP_FOLDER_ID` trên Google Drive trước khi xóa; từ chối thực hiện nếu thiếu `BACKUP_FOLDER_ID` hoặc ghi Drive thất bại (`F04`).
    *   Khôi phục việc xả `Q.Perf.flush()` qua trigger định kỳ đang hoạt động (`F05`).
    *   Gỡ bỏ `app/tools/import_live_demo.py` và toàn bộ file rác rỗng khỏi workspace (`F06`, `E01`).
*   **Đợt 2 — Phân quyền, hiệu năng lô & UI/UX:**
    *   Ép phạm vi `org_unit` cho CBTD trong `user.options` và bỏ trường `phone` nếu UI không dùng (`F08`); kiểm tra phạm vi công việc trong `mail.status` và `mail.retry` (`F09`); trả về mảng rỗng trong `dashboardTasksFor` nếu tài khoản CBTD/KSV thiếu `org_unit` (`F10`).
    *   Xóa sạch toàn bộ khóa `qlcv_*` trong `sessionStorage` khi đăng xuất hoặc hết phiên (`F13`).
    *   Xả `flushResults()` theo từng lô 5 thư trong `Mail.dispatch` (`F14`).
    *   Hoàn thiện cả 6 điểm UI/UX (`G01`–`G06`) và đảm bảo toàn bộ test hiện có cùng unit test mới đều pass.

## Non-Goals

*   Không thay đổi kiến trúc lưu trữ tổng thể của `SheetDriver`, `Working Set`, hay chuyển đổi cơ sở dữ liệu ra khỏi Google Sheets.
*   Không mở khóa các hành động đang nằm trong `LOCKED_ACTIONS` trên môi trường Live (`admin.reconcile`, `admin.restore`, `admin.mailClear`).
*   Không thay đổi quy trình nghiệp vụ duyệt tiến độ, cấu trúc cột bảng `Schema`, hoặc giữ nguyên quy tắc cho phép CBTD có `org_unit` hợp lệ xem Dashboard đơn vị.
*   Không xóa các file `.xlsx` lưu trữ đối chiếu trong thư mục `exports/` cục bộ (`F26`).

## Critical User Journeys (CUJs)

### CUJ 1: Ghi giao dịch có idempotency và hoàn tác an toàn (F01, F02)

*   **Given**: Một thao tác ghi hoặc trigger chạy trong ngữ cảnh batch (`Q.Repo.beginBatch()`), hoặc `Inactivity.run` chạy với `dryRun: true`.
*   **When**: Thao tác ghi gọi `Q.Audit.log` / `Q.Notify.send` rồi gặp lỗi buộc phải `rollbackBatch()`, hoặc chạy `dryRun: true`.
*   **Then**: Không có khóa `audk:*`, `ntfk:*`, `UserCache`, dòng `AuditLogs`, hay hàng đợi thư nào được ghi ra ngoài; lần chạy thật kế tiếp vẫn thực thi đầy đủ.

### CUJ 2: Admin xóa Nhật ký kiểm toán có sao lưu Drive phía máy chủ (F04, G02)

*   **Given**: Admin đăng nhập trên Live và `BACKUP_FOLDER_ID` đã được cấu hình hợp lệ.
*   **When**: Admin bấm xóa Nhật ký trên màn hình Quản trị (`audit.clear`).
*   **Then**: Máy chủ tự đọc toàn bộ `AuditLogs`, tạo file CSV trong `BACKUP_FOLDER_ID`, sau đó mới xóa bảng và ghi dòng log `audit.clear` đầu tiên kèm tên file sao lưu do máy chủ tạo. Nếu ghi Drive lỗi hoặc thiếu `BACKUP_FOLDER_ID`, bảng `AuditLogs` được giữ nguyên.

### CUJ 3: Người dùng đăng xuất và truy vấn API phụ trợ đúng phạm vi (F08, F09, F10, F13)

*   **Given**: Người dùng (CBTD/KSV/Admin) đăng nhập, dùng các màn hình Công việc, Tổng quan, Chi tiết mail, rồi đăng xuất hoặc hết phiên.
*   **When**: Trình duyệt gọi `logout()` / `onSessionExpired()`, hoặc gọi `user.options`, `mail.status`, `mail.retry`, `dashboardTasksFor`.
*   **Then**: Toàn bộ khóa `qlcv_*` trong `sessionStorage` bị xóa sạch; API phụ trợ chỉ trả về hoặc tác động lên dữ liệu thuộc phạm vi vai trò/đơn vị hợp lệ (hoặc trả rỗng nếu thiếu `org_unit`).

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

Kiến trúc sửa lỗi giữ nguyên mô hình `Store/Batch` (`02_Store.js` + `22_Repositories.js`), `SheetDriver` (`11_Driver_Sheet.js`), và `Working Set` trên trình duyệt, chỉ bổ sung ranh giới giao dịch cho bộ nhớ đệm và các lớp kiểm tra tại từng service.

### 1. Hàng đợi Cache theo vòng đời Batch & Cô lập `dryRun` (`F01`, `F02`)

```text
  [HTTP Pipeline (80_Pipeline.js)]   hoặc   [Trigger nền (51_Svc_Inactivity, 50_Svc_Mail)]
                 |                                        |
                 +-------------------+--------------------+
                                     v
                         Q.Repo.beginBatch()
                                     |
             +-----------------------+-----------------------+
             |                                               |
    Q.Audit.log / Q.Notify.send                     Nếu dryRun = true (51_Svc_Inactivity):
    -> Đẩy { key, val, ttl } vào                    -> Bỏ qua UserCache.put, Audit.log,
       hàng đợi tạm trong batch                        Notify.send, MailService.enqueue
       (KHÔNG gọi Env.cachePut ngay)                   -> Kết thúc bằng rollbackBatch()
             |                                               |
             v                                               v
    commitBatch() + Env.flush()                      rollbackBatch()
    -> Ghi Sheets thành công                         -> Xóa trắng batch & hàng đợi
    -> Mới gọi flushPendingCache()                      (0 khóa cache lọt ra ngoài)
```

*   **`F01` (`22_Repositories.js`, `24_Activity.js`, `43_Svc_Users.js`, `80_Pipeline.js`, `51_Svc_Inactivity.js`):**
    *   Giữ nguyên lớp storage thuần `02_Store.js`; quản lý mảng `pendingCache` độc lập trong `Q.Repo` (`22_Repositories.js`) thông qua `Q.Repo.deferCachePut(key, val, sec)` (đẩy vào hàng đợi khi đang trong batch, hoặc ghi thẳng `Q.Env.cachePut` nếu ngoài batch) và `Q.Repo.flushPendingCache()`, đồng thời xóa vô điều kiện `pendingCache` trong `beginBatch()`, `rollbackBatch()`, `resetCache()`, và `resetTables()`.
    *   Trong `Q.Audit.log`, `Q.Notify.send`, và `Q.Notify.upsert` (`24_Activity.js`), cũng như `Q.UserCache.put` (`43_Svc_Users.js`), thay lời gọi ghi cache trực tiếp bằng `Q.Repo.deferCachePut(...)` khi đang ở trong batch.
    *   Tại `80_Pipeline.js` và các tác vụ nền gọi `commitBatch()` + `Env.flush()`, chỉ gọi `Q.Repo.flushPendingCache()` **sau khi** cả `commitBatch()` và `Env.flush()` hoàn tất không lỗi. Nếu lỗi và gọi `rollbackBatch()`, hàng đợi `pendingCache` bị xóa sạch.
*   **`F02` (`51_Svc_Inactivity.js`):**
    *   Khi `dryRun === true`, giữ `var up = dryRun ? u : Q.Repo.users.update(...)`, bỏ qua `Q.Assignments.deactivate` / `Q.Assignments.addAssignment`, và bỏ qua hoàn toàn `Q.UserCache.put`, `Q.Audit.log`, `Q.Notify.send`, `Q.MailService.enqueue`; vẫn giữ `Q.Repo.rollbackBatch()` ở cuối luồng mô phỏng.

### 2. Sao lưu CSV phía Server cho `audit.clear` & Xả `PerfLogs` (`F04`, `F05`, `F06`, `E01`)

*   **`F04` (`01_Util.js`, `46_Svc_Audit.js`, `95_Setup.js`):**
    *   Giữ mở hành động `audit.clear` trên Live (không thêm vào `LOCKED_ACTIONS`), nhưng bỏ qua hoàn toàn `fileName`/`filePath`/`savedAt` do client gửi lên.
    *   Chuyển `toCsvCell` và `buildCsv` (chống CSV injection `=+\-@`) lên `Q.Util` (`01_Util.js`, tải được trên cả GAS lẫn Node.js `npm test`). Trước khi gọi `Q.Repo.audit.clearAll()`, `Audit.clear` đọc toàn bộ dòng `AuditLogs` (nếu 0 dòng vẫn xuất file CSV chỉ gồm header), tạo file `QLCV_AuditLogs_BeforeClear_<timestamp>.csv` vào thư mục `BACKUP_FOLDER_ID` trên Google Drive (hỗ trợ hook `Q.Env.writeBackupCsv` trên Node.js).
    *   Nếu `BACKUP_FOLDER_ID` chưa cấu hình thì ném `U.fail('VALIDATION', ...)`; nếu ghi file CSV lên Drive lỗi thì ném `U.fail('INTERNAL', ...)` và **không** xóa `AuditLogs`. Chỉ khi tạo file thành công mới xóa bảng và ghi dòng `audit.clear` đầu tiên với tên file do server tạo.
*   **`F05` (`95_Setup.js`):**
    *   Chốt 1 phương án duy nhất không tốn thêm quota trigger GAS: gọi `if (Q.Perf && Q.Perf.flush) Q.Perf.flush();` bên trong `keepWarm()` (trigger chạy 5 phút/lần, chỉ ghi Sheet khi `ENABLE_PERF_RECORD !== false` và buffer có dữ liệu), tránh mất log do giới hạn TTL 6 giờ của `CacheService`.
*   **`F06` & `E01`:**
    *   Xóa `app/tools/import_live_demo.py` và các file rác rỗng (`app/0)`, `app/backend/src/0`, `1)`, `keepEnd)`, `maxTasks)`) khỏi repository.

### 3. Phân quyền API phụ trợ, Dọn phiên & Xả lô Email (`F08`, `F09`, `F10`, `F13`, `F14`)

*   **`F08` (`43_Svc_Users.js`):** Trong `Users.options`, khi `isCollab` (`mode === 'collaborator'`), ép `unitScoped = P.isUnitScoped(ctx) || P.isScoped(ctx)` và đổi nhánh fallback sang `: !unitScoped` để CBTD luôn bị giới hạn theo `ctx.user.org_unit` (chặn trả rỗng nếu thiếu `org_unit`, chỉ thấy đồng nghiệp cùng đơn vị + khối `Thẩm Định`), đồng thời bỏ trường `phone` khỏi item trả về (đã xác nhận frontend không đọc `phone` từ `user.options`).
*   **`F09` (`50_Svc_Mail.js`, `90_Router.js`):**
    *   Trong `Mail.status(ctx, p)`: xây map từ `P.visibleTasks(ctx)` và lọc danh sách `p.taskIds` theo map này trước khi gọi `Mail.statusMap(...)`.
    *   Trong `Mail.retry(ctx, p)`: nếu `ctx.role !== 'Admin'` thì từ chối `FORBIDDEN` khi `!rec.task_id` (thư hệ thống `DIGEST`, `INACT_*`, `ADMIN_ALERT`); khi có `rec.task_id`, bắt buộc kiểm tra qua `P.taskOrFail(ctx, rec.task_id)` và quyền cập nhật công việc trên `task` đó trước khi đặt `retry_requested: 'Y'`. Bổ sung `'Tasks', 'TaskAssignees'` vào `tables` của route `'mail.retry'` trong `90_Router.js`.
*   **`F10` (`44_Svc_Dashboard.js`, `app/frontend/js/working-set.js`):** Trong `dashboardTasksFor` (`44_Svc_Dashboard.js`) và `computeDashboard` (`working-set.js`), nếu vai trò là `KSV` hoặc `CBTD` nhưng `org_unit` rỗng/thiếu, trả về danh sách rỗng thay vì bỏ qua bước lọc đơn vị.
*   **`F13` (`app/frontend/js/main.js`):** Trong `logout()` và callback `auth.onSessionExpired()`, dùng snapshot `Object.keys(sessionStorage)` xóa toàn bộ khóa bắt đầu bằng `qlcv_` (bao gồm `qlcv_boot_v1:*` và `qlcv_ws_v1:*`), giữ nguyên `clearInterval(bellTimer)` và `workingSet.clear()`.
*   **`F14` (`50_Svc_Mail.js`):** Trong vòng lặp gửi thư của `Mail.dispatch`, thêm `if (results.length >= 5) flushResults();` để định kỳ ghi trạng thái `SENT`/`FAILED`/`DEFERRED` xuống `EmailOutbox` sau mỗi 5 thư, giảm rủi ro kẹt trạng thái `PROCESSING` nếu chạm giới hạn 6 phút.

### 4. Đồng bộ UI/UX (`G01`–`G06`)

*   **`G01` (`app/frontend/index.html`, `app/render.yaml`):** Bổ sung `'unsafe-inline'` vào chỉ thị `style-src` trong CSP (`style-src 'self' 'unsafe-inline' https://accounts.google.com`) để thư viện Google Identity Services (`gsi/client`) render nút `#gbtn` bình thường mà không mở `script-src`.
*   **`G02` (`app/frontend/js/views/admin.js`):** Bỏ bước `fetchAllPages` + `saveExportFile` (`.xlsx`) bắt buộc phía client trong `clearAuditLogs`, gửi `{}` lên `audit.clear`, cập nhật thông báo xác nhận và sửa câu mô tả tĩnh ở `admin.js` để nêu rõ máy chủ tự sao lưu CSV lên Google Drive (`BACKUP_FOLDER_ID`) trước khi xóa.
*   **`G03` (`44_Svc_Dashboard.js`, `app/frontend/js/views/reviews.js`):** Trả thêm `lockedActions: Object<string, boolean>` (từ `Q.Config.LOCKED_ACTIONS` khi `Q.Env.runtime === 'gas'`, `{}` ngoài `gas`) trong `Dash.me` (`auth.me`); phía `reviews.js` kiểm tra `!app.me?.lockedActions?.['admin.reconcile']` trước khi hiển thị nút "Vá hệ quả duyệt dở".
*   **`G04` (`app/frontend/js/working-set.js`, `40_Svc_Tasks.js`):** Khi `!f.status && (!f.sortBy || (f.sortBy === 'dueAt' && f.dir !== 'desc'))`, sắp xếp công việc đang mở (`not_started`, `in_progress`) lên trước công việc `completed` đồng nhất ở cả Working Set phía client và `Tasks.list` phía server.
*   **`G05` (`app/frontend/css/app.css`):** Tăng độ tương phản cho `.pbar span` (ví dụ tăng nền mờ/viền chữ hoặc chọn màu chữ tương phản rõ trên cả phần đã tô màu lẫn phần nền xám).
*   **`G06` (`app/frontend/js/views/help.js`):** Bổ sung tab hướng dẫn dành riêng cho vai trò `Admin` (quản trị người dùng, khóa/mở tài khoản, sao lưu/xóa nhật ký, quản lý hàng đợi mail).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A (F01): Chỉ hoãn ghi `CacheService` ở tầng `80_Pipeline.js`

*   **Pros**: Thay đổi ít file hơn (`80_Pipeline.js` và `24_Activity.js`), không cần đụng `02_Store.js` hay `22_Repositories.js`.
*   **Cons**: Các tác vụ nền (`51_Svc_Inactivity.js`, `50_Svc_Mail.js`) gọi trực tiếp `Q.Repo.beginBatch()` / `commitBatch()` / `rollbackBatch()` ngoài `80_Pipeline.js` nên vẫn bị ghi nhầm cache nếu rollback hoặc `dryRun`.
*   **Reason for Rejection**: Chọn gắn hàng đợi cache tạm vào vòng đời batch của `Q.Repo` / `Store` để bảo vệ đồng thời cả HTTP pipeline lẫn trigger nền.

### Alternative B (F04): Đưa `audit.clear` vào `LOCKED_ACTIONS` trên Live

*   **Pros**: Loại bỏ hoàn toàn khả năng xóa bảng `AuditLogs` từ giao diện web trên môi trường Live.
*   **Cons**: Admin không thể chủ động dọn bảng `AuditLogs` khi dung lượng tăng cao ngoài lịch chạy tự động, phải thao tác thủ công trên Google Sheets.
*   **Reason for Rejection**: Rejected by author: giữ mở `audit.clear` để phục vụ vận hành nhưng bắt buộc máy chủ tự xuất CSV lên Google Drive (`BACKUP_FOLDER_ID`) trước khi xóa và chặn thao tác nếu sao lưu lỗi.

### Alternative C (F10): Chặn toàn bộ CBTD không cho xem Dashboard đơn vị

*   **Pros**: Thu hẹp tối đa phạm vi dữ liệu trả về cho tài khoản CBTD.
*   **Cons**: Phá vỡ quy trình theo dõi tiến độ chung trong đơn vị của CBTD hiện đang vận hành.
*   **Reason for Rejection**: Rejected by author: giữ nguyên quy tắc hiện tại cho phép CBTD xem Dashboard đơn vị, chỉ bổ sung chốt chặn trả về danh sách rỗng nếu `org_unit` của CBTD hoặc KSV bị trống.

### Alternative D (F14): Gọi `flushResults()` sau từng thư trong `Mail.dispatch`

*   **Pros**: Trạng thái từng thư được cập nhật tức thì vào `EmailOutbox`, tối đa 1 thư có thể kẹt `PROCESSING` nếu script dừng đột ngột.
*   **Cons**: Tăng số lần xin khóa `LockService` và ghi `SpreadsheetApp` lên gấp nhiều lần trong mỗi lô gửi thư.
*   **Reason for Rejection**: Xả theo lô nhỏ mỗi 5 thư (`if (results.length >= 5) flushResults();`) để cân bằng giữa giới hạn rủi ro kẹt trạng thái và giảm 80% số lần mở khóa ghi Sheet.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**:
    *   `audit.clear` chỉ dùng `BACKUP_FOLDER_ID` từ Script Properties, bỏ qua `fileName`/`filePath` từ client, và dùng `toCsvCell` để chống CSV injection (`=+\-@`).
    *   `G01` chỉ thêm `'unsafe-inline'` vào `style-src`, giữ nguyên hạn chế chặt trên `script-src`, `object-src`, `base-uri`, `form-action`.
    *   `F13` xóa sạch toàn bộ khóa `qlcv_*` trong `sessionStorage` khi đăng xuất hoặc hết phiên.
*   **Performance & Quota**:
    *   `F05` (`Q.Perf.flush()`) chỉ ghi xuống Sheet khi buffer có dữ liệu để không làm chậm `keepWarm` / `dailyHealth`.
    *   `F14` giảm 80% lượt khóa Sheet so với ghi từng thư mà vẫn bảo toàn trạng thái lô khi gần ngưỡng 6 phút của GAS.
*   **Rollout & Rollback**:
    *   Các thay đổi tương thích ngược với cấu trúc bảng `Schema` hiện tại; sau khi `clasp push` và deploy backend mới cần chạy lại `installTriggers()` dưới tài khoản `qlcv.info@gmail.com` để cập nhật lịch trigger (`F05`).

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify/Delete

#### 1. `app/backend/src/22_Repositories.js` (Modify)
*   **Type / Scope**: Backend Repository (`F01`)
*   **Proposed Changes**:
    *   Giữ nguyên `02_Store.js`; quản lý mảng `pendingCache` độc lập trong `Q.Repo` (`deferCachePut(key, val, sec)`, `flushPendingCache()`), xóa vô điều kiện `pendingCache` trong `beginBatch()`, `rollbackBatch()`, `resetCache()`, và `resetTables()`.

#### 2. `app/backend/src/24_Activity.js` (Modify)
*   **Type / Scope**: Backend Audit & Notification Helper (`F01`)
*   **Proposed Changes**:
    *   Trong `Q.Audit.log`, `Q.Notify.send`, và `Q.Notify.upsert`, thay thế các lời gọi `Q.Env.cachePut` trực tiếp cho `audk:*` và `ntfk:*` bằng `Q.Repo.deferCachePut(...)`.

#### 3. `app/backend/src/80_Pipeline.js` (Modify)
*   **Type / Scope**: Backend HTTP Mutation Pipeline (`F01`)
*   **Proposed Changes**:
    *   Gọi `Q.Repo.flushPendingCache()` ngay sau `Q.Repo.commitBatch()` và `Q.Env.flush()` thành công; nếu lỗi rơi vào nhánh `catch`, `Q.Repo.rollbackBatch()` tự động hủy bỏ `pendingCache`.

#### 4. `app/backend/src/51_Svc_Inactivity.js` (Modify)
*   **Type / Scope**: Backend Inactivity Trigger Service (`F01`, `F02`)
*   **Proposed Changes**:
    *   Khi `dryRun === true`, dùng `var up = dryRun ? u : Q.Repo.users.update(...)`, bỏ qua `Q.Assignments.deactivate` / `Q.Assignments.addAssignment`, và bỏ qua `Q.UserCache.put`, `Q.Audit.log`, `Q.Notify.send`, `Q.MailService.enqueue`.
    *   Khi `dryRun === false`, gọi `Q.Repo.flushPendingCache()` sau `Q.Repo.commitBatch()` và `Q.Env.flush()`.

#### 5. `app/backend/src/01_Util.js` & `app/backend/src/46_Svc_Audit.js` (Modify)
*   **Type / Scope**: Backend Util & Audit Service (`F04`)
*   **Proposed Changes**:
    *   Đặt `Q.Util.toCsvCell` và `Q.Util.buildCsv` trong `01_Util.js` (chống CSV injection `=+\-@`).
    *   Trong `Audit.clear(ctx, p, meta)`: bỏ qua `fileName`/`filePath`/`savedAt` từ client; đọc toàn bộ bảng `AuditLogs` (kể cả khi 0 dòng vẫn xuất header CSV), ghi lên thư mục `BACKUP_FOLDER_ID` trên Drive (hoặc hook `Q.Env.writeBackupCsv` trên Node.js). Thiếu `BACKUP_FOLDER_ID` ném `U.fail('VALIDATION', ...)`, lỗi Drive ném `U.fail('INTERNAL', ...)`; chỉ gọi `Q.Repo.audit.clearAll()` và ghi dòng `audit.clear` đầu tiên sau khi sao lưu thành công.

#### 6. `app/backend/src/95_Setup.js` (Modify)
*   **Type / Scope**: Backend Setup & Triggers (`F04`, `F05`)
*   **Proposed Changes**:
    *   Trong `dailyLogCleanup`, dùng `Q.Util.buildCsv` thay cho hàm local.
    *   Trong `keepWarm()`, gọi `if (Q.Perf && Q.Perf.flush) Q.Perf.flush();` khi `ENABLE_PERF_RECORD !== false` và buffer có dữ liệu (không tạo thêm trigger mới).

#### 7. `app/backend/src/43_Svc_Users.js` (Modify)
*   **Type / Scope**: Backend Users Service (`F08`, `F01`)
*   **Proposed Changes**:
    *   Trong `Users.options`: với vai trò `CBTD` khi `mode === 'collaborator'`, ép `unitScoped = P.isUnitScoped(ctx) || P.isScoped(ctx)` và đổi fallback thành `: !unitScoped`, đồng thời bỏ trường `phone` khỏi object trả về.
    *   Trong `Users.update` / `Q.UserCache.put`: dùng `Q.Repo.deferCachePut(...)` khi đang trong batch.

#### 8. `app/backend/src/50_Svc_Mail.js` & `app/backend/src/90_Router.js` (Modify)
*   **Type / Scope**: Backend Mail Service & Router (`F09`, `F14`)
*   **Proposed Changes**:
    *   Trong `Mail.status(ctx, p)`: lọc `p.taskIds` qua `P.visibleTasks(ctx)` trước khi gọi `Mail.statusMap`.
    *   Trong `Mail.retry(ctx, p)`: nếu `ctx.role !== 'Admin'` và `!rec.task_id` thì ném `FORBIDDEN`; nếu có `rec.task_id`, kiểm tra `P.taskOrFail(ctx, rec.task_id)` và quyền cập nhật công việc trước khi đặt `retry_requested: 'Y'`. Trong `90_Router.js`, thêm `'Tasks', 'TaskAssignees'` vào `tables` của `'mail.retry'`.
    *   Trong `Mail.dispatch`: thêm `if (results.length >= 5) flushResults();` trong vòng lặp gửi thư để xả kết quả từng lô 5 thư.

#### 9. `app/backend/src/44_Svc_Dashboard.js` (Modify)
*   **Type / Scope**: Backend Dashboard & Auth Session Service (`F10`, `G03`)
*   **Proposed Changes**:
    *   Trong `dashboardTasksFor(ctx, orgUnit, assigneeUserId)`: nếu `ctx.role === 'KSV' || ctx.role === 'CBTD'` mà `!ctx.user.org_unit`, trả về `{ tasks: [], selectedOrgUnit: '', selectedAssigneeUserId: '' }`.
    *   Trong `Dash.me(ctx)`: trả thêm `lockedActions` (danh sách action bị khóa từ `Q.Config.LOCKED_ACTIONS` khi `Q.Env.runtime === 'gas'`) để frontend ẩn các nút tương ứng.

#### 10. `app/backend/src/40_Svc_Tasks.js` & `app/frontend/js/working-set.js` (Modify)
*   **Type / Scope**: Backend Tasks Service & Frontend Working Set (`G04`)
*   **Proposed Changes**:
    *   Khi không lọc `status` và dùng thứ tự mặc định, sắp xếp công việc đang mở (`status !== 'completed'`) lên trước công việc `completed` đồng nhất ở cả `Tasks.list` và `workingSet.queryTasks`.

#### 11. `app/frontend/js/main.js` (Modify)
*   **Type / Scope**: Frontend Session & Auth Lifecycle (`F13`)
*   **Proposed Changes**:
    *   Tạo helper `clearAppSessionStorage()` xóa toàn bộ khóa bắt đầu bằng `qlcv_` trong `sessionStorage`, gọi trong cả `logout()` và `auth.onSessionExpired()`.

#### 12. `app/frontend/index.html`, `app/render.yaml`, `app/backend/src/00_Namespace.js`, `app/frontend/sw.js` (Modify)
*   **Type / Scope**: Frontend CSP Headers, Deployment Config & Cache Version (`G01`)
*   **Proposed Changes**:
    *   Bổ sung `'unsafe-inline'` vào chỉ thị `style-src` trong `<meta http-equiv="Content-Security-Policy">` của `index.html` và header CSP tương ứng trong `app/render.yaml`.
    *   Cập nhật `BUILD_ID` trong `00_Namespace.js` và phiên bản cache trong `app/frontend/sw.js` khi phát hành bản vá.

#### 13. `app/frontend/js/views/admin.js`, `reviews.js`, `help.js` & `app/frontend/css/app.css` (Modify)
*   **Type / Scope**: Frontend Views & Styles (`G02`, `G03`, `G05`, `G06`)
*   **Proposed Changes**:
    *   `admin.js`: Cập nhật mô tả và hộp thoại xác nhận xóa Nhật ký khớp hành vi server tự sao lưu CSV lên Google Drive.
    *   `reviews.js`: Ẩn nút "Vá hệ quả duyệt dở" khi `app.me?.lockedActions?.['admin.reconcile']` là true.
    *   `app.css`: Tăng độ tương phản cho `.pbar span` trên cả nền xám và phần thanh tiến độ đã tô màu.
    *   `help.js`: Bổ sung tab hướng dẫn cho vai trò `Admin`.

#### 14. Dọn dẹp file rác & script demo (`F06`, `E01`) (Delete)
*   **Type / Scope**: Cleanup
*   **Proposed Changes**:
    *   Xóa `app/tools/import_live_demo.py`, `app/0)`, `app/backend/src/0`, `app/backend/src/1)`, `app/backend/src/keepEnd)`, `app/backend/src/maxTasks)`.

#### 15. `app/tests/api.test.js` & các file test liên quan trong `app/tests/` (Modify)
*   **Type / Scope**: Unit & Contract Tests
*   **Proposed Changes**:
    *   Bổ sung test case cho: rollback không để lại khóa `audk:`/`ntfk:` (`F01`), `Inactivity.run({ dryRun: true })` không ghi `UserCache`/`Audit`/`Notify`/`Mail` (`F02`), `audit.clear` fail-safe khi thiếu `BACKUP_FOLDER_ID` và ghi CSV trước khi xóa (`F04`), `user.options` (`F08`), `mail.status`/`mail.retry` (`F09`), `dashboardTasksFor` thiếu `org_unit` (`F10`), `Mail.dispatch` batch 5 (`F14`), và thứ tự ưu tiên việc mở (`G04`).

### Verification Plan

*   **Unit Tests**: Chạy `npm test` tại thư mục `app/` (`node --test tests/*.test.js`), yêu cầu 100% test pass (bao gồm toàn bộ 119 test hiện có và các test mới cho Đợt 1 + Đợt 2).
*   **Static & File Hygiene Check**: Kiểm tra thư mục `app/` và `app/backend/src/` không còn file rác không phải `.js`/`.gs`/`.json`, và không còn `import_live_demo.py`.
*   **Deployment & Live Verification**:
    *   Backend: `clasp push` và deploy phiên bản GAS mới; chạy `installTriggers()` dưới tài khoản `qlcv.info@gmail.com` để xác nhận lịch trigger `F05`.
    *   Frontend: Cập nhật `BUILD_ID` / Service Worker version và kiểm tra nút Google Sign-In (`G01`), ẩn nút `admin.reconcile` (`G03`), xóa `sessionStorage` khi đăng xuất (`F13`).

--------------------------------------------------------------------------------

*Drafted with EGM*
