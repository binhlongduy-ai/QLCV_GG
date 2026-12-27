# QLCV_CBTD — Giao diện API

Một endpoint: `POST <API_URL>` (Apps Script Web App), `Content-Type: text/plain;charset=utf-8` (tránh CORS preflight).

Yêu cầu:
```json
{ "action": "task.create", "idToken": "<Google ID token>", "params": { }, "requestId": "web-1731000000-ab12cd" }
```
Thành công: `{ "ok": true, "data": ..., "meta": { ... } }`. Lỗi: `{ "ok": false, "error": { "code": "VALIDATION", "message": "...", "details": { "field": "msg" } } }`.

`requestId` bắt buộc với action ghi (cột "Ghi"); gửi lại cùng `requestId` không tạo bản ghi trùng. `GET` trả trạng thái sức khỏe.

## Mã lỗi
`UNAUTHENTICATED` (token sai/hết hạn, người dùng không hoạt động), `FORBIDDEN`, `NOT_FOUND`, `VALIDATION` (có `details` theo trường), `CONFLICT`, `SELF_REVIEW`, `BUSY` (đang bị khóa, thử lại), `TOO_MANY_REQUESTS`, `NOT_ENABLED`, `INTERNAL`.

## Ma trận quyền (từ dữ liệu RolePermissions)
| Quyền | Admin | BGD | KSV | CBTD |
|---|:-:|:-:|:-:|:-:|
| task.view, task.update*, task.start, customer.view, dashboard.view, notification.view | ✓ | ✓ | ✓ | ✓ (task.update: không) |
| task.create | ✓ | ✓ | ✓ | ✓ (chỉ làm người chính) |
| task.transfer | ✓ | giám đốc | ✓ | – |
| customer.maintain | ✓ | – | ✓ | – |
| customer.delete (lưu trữ) | ✓ | – | – | – |
| progress.submit | ✓ | ✓ | ✓ | ✓ |
| progress.review | ✓ | – | ✓ | – |
| audit.view, user.manage | ✓ | – | – | – |
| dashboard.view_director | ✓ | giám đốc | – | – |

\* Ma trận chính xác luôn theo `RolePermissions`; bảng trên phản ánh dữ liệu mẫu hiện tại. CBTD chỉ thấy dữ liệu thuộc phân công hiệu lực của mình.

## Danh sách action
| Action | Ghi | Quyền | Tham số chính |
|---|:-:|---|---|
| system.health | | không cần đăng nhập | – (trả `status`, `app`, `version`, `buildId`, `runtime`) |
| auth.me | | đăng nhập | – (trả `user`, `role`, `permissions`, `lockedActions`, `startView`, `unreadNotifications`, `buildId`) |
| app.bootstrap | | đăng nhập | – (trả gộp `me` + `initial` cho màn hình đầu theo vai trò) |
| dashboard.get | | dashboard.view | – |
| dashboard.director | | dashboard.view_director | – |
| dashboard.overview | | dashboard.view | – (trả `{ dashboard, director }`; `director` là `null` nếu không có quyền xem phần Giám đốc) |
| workspace.snapshot | | đăng nhập (R3) | – (trả tập dữ liệu Active gọn + `archivedByAssignee` + `users` + `dataVer` cho Working Set Client; trả `truncated: true` nếu vượt `SNAPSHOT_MAX_TASKS`) |
| task.list | | task.view (+ `data.restore` khi `status='archived'` / `includeArchived`) | q, status, priority, customerId, mine, overdue, includeArchived, includeMail (mặc định `false`), sortBy, page, pageSize |
| task.get | | task.view | taskId |
| task.create | ✓ | task.create | customerId (kiểm tra phạm vi với CBTD), title, description, priority, dueAt (YYYY-MM-DD), primaryUserId, collaboratorUserId |
| task.update | ✓ | task.update | taskId, expectedUpdatedAt (tùy chọn, khóa lạc quan), title, description, priority, dueAt, status (not_started/in_progress) |
| task.start | ✓ | task.start | taskId |
| task.transfer | ✓ | task.transfer | taskId, newPrimaryUserId |
| task.setCollaborator | ✓ | task.update | taskId, userId (hoặc null để gỡ) |
| task.archive | ✓ | `task.update` (lưu trữ) / `data.restore` (khôi phục) | taskId, archived, primaryUserId, collaboratorUserId |
| task.remind | ✓ | task.update | taskId, note (nhắc việc qua in-app, email, SMS nếu bật) |
| progress.submit | ✓ | progress.submit | taskId, progressPct (0–100), narrative |
| progress.review | ✓ | progress.review | updateId, decision (approve/reject), comment (bắt buộc khi reject) |
| progress.pending | | progress.review | page, pageSize |
| customer.list | | customer.view (+ `data.restore` khi `archivedOnly` / `includeArchived`) | q, type, status, orgUnit (`__EMPTY__` cho Admin), archivedOnly, includeArchived, page, pageSize |
| customer.get | | customer.view | customerId |
| customer.create | ✓ | customer.maintain | name, type, phone, status, companyRepresentative (chỉ doanh nghiệp), customerCode |
| customer.update | ✓ | customer.maintain | customerId, expectedUpdatedAt (tùy chọn, khóa lạc quan) + các trường cần đổi |
| customer.quickUpdateContact | ✓ | customer.view | customerId, phone, email, taxCode (bổ sung nhanh liên hệ khi dùng SĐT mặc định) |
| customer.archive | ✓ | customer.delete | customerId, archived, archiveTasks |
| customer.restorePreview | | data.restore | customerId (trả `openCount`, `completedCount`, `invalidTasks[]`, `orgUnit`) |
| customer.restore | ✓ | data.restore | customerId, fallbackPrimaryUserId, orgUnit (khôi phục KH kèm toàn bộ việc lưu trữ) |
| notification.list | | notification.view | unreadOnly, page, pageSize (mỗi mục có thêm `targetHash`) |
| notification.count | | notification.view | – |
| notification.markRead | ✓ | notification.view | ids (mảng, tối đa 100) |
| notification.markAllRead | ✓ | notification.view | – |
| notification.broadcastUnit | ✓ | KSV/BGD/Admin | orgUnit, title, message (gửi thông báo nhóm & email) |
| notification.support | ✓ | đăng nhập | subject, message (gửi phản hồi/hỗ trợ tới Admin) |
| user.options | | đăng nhập | roleCode, mode, primaryUserId (danh sách chọn người thực hiện; CBTD `collaborator` giới hạn cùng `org_unit` + `Thẩm Định`, bỏ `phone`) |
| user.list | | user.manage | q, roleId, status, orgUnit, page, pageSize |
| user.create | ✓ | user.manage | email, employeeCode, fullName, roleId, orgUnit, phone (tự xếp hàng thư `WELCOME` kèm link đăng nhập) |
| user.update | ✓ | user.manage | userId, fullName, orgUnit, employeeCode, roleId, status, phone |
| user.updateNotify | ✓ | đăng nhập | emailOptout (bật/tắt nhận email thông báo cá nhân) |
| mail.status | | task.view | taskIds (lọc theo `visibleTasks(ctx)` trước khi trả trạng thái gửi email) |
| mail.retry | ✓ | `Admin` hoặc `task.update` | msgId (thư hệ thống không gắn `task_id` chỉ Admin được gửi lại; thư gắn việc kiểm tra quyền ghi việc) |
| admin.mailStats | | user.manage | – (thống kê hàng đợi EmailOutbox & quota MailApp) |
| admin.mailExport | | user.manage | – (xuất dữ liệu EmailOutbox) |
| admin.mailClear | ✓ | user.manage | archiveToken (lưu trữ & xóa EmailOutbox đã xử lý; khóa trên Live) |
| audit.list | | audit.view | actorUserId, action, entityId, from, to, page, pageSize |
| audit.clear | ✓ | user.manage | – (server tự xuất CSV lên Drive `BACKUP_FOLDER_ID` trước khi xóa; từ chối nếu thiếu cấu hình/lỗi Drive) |
| login.record | ✓ (`noLock`) | đăng nhập | source (`web`, `pwa`, `android-app`, `demo`) — ghi `LoginLogs` không qua `ScriptLock` |
| login.list | | audit.view | q, roleCode, from, to, page, pageSize |
| admin.integrity | | user.manage | – (trả thêm `tableCounts`, `warnings` khi vượt ngưỡng dòng) |
| admin.reconcile | ✓ | user.manage | – (khóa trên Live qua `LOCKED_ACTIONS`) |
| admin.backup | ✓ | user.manage | – (bắt buộc `BACKUP_FOLDER_ID`) |
| admin.restore | ✓ | user.manage | chưa bật / khóa trên Live → `NOT_ENABLED` |

Phân trang: `{ items, total, page, pageSize, totalPages }`, `pageSize` mặc định 20, tối đa 100.
Trường `meta` trong phản hồi gồm: `version`, `requestId`, `serverTime`, `ms`, `lockMs` (khi ghi), `sheetCalls`, `sheetCacheHits`, `unread` (khi đã đăng nhập), `dataVer` (khi đã đăng nhập).
Tên tham số chính xác theo mã nguồn trong `backend/src/4x_Svc_*.js`; bộ kiểm thử `tests/api.test.js` là ví dụ chạy được cho từng luồng.
