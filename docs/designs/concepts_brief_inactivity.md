# Tự động cảnh báo & khóa tài khoản không đăng nhập (7 / 30 ngày)

* **Author:** binhlongduy-ai (Nguyễn Bình)
* **Date:** 2026-12-17

## Overview

Tính năng bổ sung tác vụ chạy tự động hằng ngày trên Google Apps Script (mốc thời gian mục tiêu **08:05 giờ Việt Nam / UTC+7**) để giám sát tình trạng đăng nhập của người dùng dựa trên bảng `LoginLogs` (fallback sang `Users.created_at` nếu chưa có lịch sử đăng nhập):

1. **Cảnh báo định kỳ mỗi 7 ngày (ngày thứ 7, 14, 21, 28 không đăng nhập):** Gửi email (bỏ qua cờ `email_optout`) qua `EmailOutbox` tới người dùng chưa đăng nhập và toàn bộ `KSV` đang `active` cùng `org_unit`.
2. **Tự động khóa tài khoản sau 30 ngày không đăng nhập:**
   - Chuyển `Users.status` từ `'active'` sang `'inactive'` (Admin mở khóa thủ công qua màn hình quản trị người dùng). Bảo vệ không khóa `Admin` cuối cùng / dưới ngưỡng `Admin` tối thiểu đang hoạt động.
   - Xử lý bàn giao các công việc đang mở (`Tasks.status` là `'not_started'` hoặc `'in_progress'`, chưa `archived_at`):
     - Nếu người bị khóa là `primary`: ưu tiên chuyển vai trò `primary` về `Tasks.created_by_user_id` nếu người này đang `active` (và hợp lệ để phụ trách); nếu `created_by_user_id` chính là người bị khóa hoặc đang `inactive`, chuyển cho `collaborator` đang `active` của công việc đó; nếu không có `collaborator` khả dụng, chuyển cho `KSV` đang `active` cùng `org_unit`.
     - Nếu người bị khóa là `collaborator`: gỡ vai trò phối hợp (`TaskAssignees.active = false`).
   - Gửi thông báo in-app (`Notifications`) và email (bỏ qua `email_optout`) tới: người dùng bị khóa, toàn bộ `KSV` cùng `org_unit`, `Admin`, và toàn bộ `BGD`.

Giải pháp bám sát kiến trúc phân lớp hiện hữu của `QLCV_CBTD` (`Q.Config`, `Q.Domain`, `Q.Repo`, `Q.Assignments`, `Q.MailService`, `Q.Notify`, `Q.Audit`, `Q.Setup`), chạy trong `Q.Env.lock` khi ghi dữ liệu và đẩy email qua `EmailOutbox` để `dispatchMail` gửi ngoài khóa.

---

## Analysis

### 1. Mâu thuẫn sáng tạo (Inventive Contradictions) & Hướng giải quyết

#### Mâu thuẫn 1: Khóa tự động theo `LoginLogs` vs. Vòng lặp tự khóa lại sau khi Admin mở khóa
- **Xung đột:** Hệ thống khóa bất kỳ user nào có `days_since_last_login >= 30`. Khi Admin mở khóa thủ công (`Users.update` chuyển `status` về `'active'`), bản ghi `LoginLogs` gần nhất của user đó vẫn cũ hơn 30 ngày. Nếu sáng hôm sau tác vụ 08:05 chạy trước khi user kịp đăng nhập, user sẽ bị khóa lại ngay lập tức.
- **Mẫu giải pháp (Tách biệt theo thời gian / Reset mốc neo):** Tính mốc hoạt động hiệu lực bằng `max(last_success_login_at, Users.created_at, last_manual_unlock_at)`. Có thể xác định `last_manual_unlock_at` từ `AuditLogs` (hành động `user.update` khi mở khóa, vốn được `ADMIN_AUDIT_ACTIONS` lưu 365 ngày trong `95_Setup.js`) hoặc ghi nhận sự kiện mở khóa riêng để cấp cửa sổ ân hạn (ví dụ: đếm lại từ ngày mở khóa).

#### Mâu thuẫn 2: Mốc chạy 08:05 vs. Sai số trigger GAS (±15 phút) & Thứ tự với `buildDigest` (07:45)
- **Xung đột:** Trong `95_Setup.js`, `buildDigest` đã được cài đặt chạy lúc `07:45` (`atHour(7).nearMinute(45)`) và tạo email `DIGEST` với `notBefore = today + 'T01:05:00Z'` (tức 08:05 giờ VN). Nếu tác vụ khóa user chạy lúc 08:05 (và có thể trễ tới ~08:20 do jitter của `ScriptApp.newTrigger`), `DIGEST` lúc 07:45 đã được dựng cho người sắp bị khóa và chưa phản ánh công việc vừa chuyển giao cho `created_by_user_id` / `collaborator` / `KSV`.
- **Mẫu giải pháp (Hành động trước / Sắp xếp lại đường ống):** Chạy tác vụ kiểm tra không đăng nhập **trước** `buildDigest` (ví dụ `07:30`, hoặc gọi nối tiếp ngay trước `buildDigest`), đồng thời đặt `notBefore = today + 'T01:05:00Z'` cho các email cảnh báo/khóa trong `EmailOutbox`. Khi đó: (1) DB cập nhật `Users.status` và `TaskAssignees` trước 07:45 để `DIGEST` chính xác, và (2) email vẫn được `dispatchMail` phát đi đúng từ 08:05. *(Đánh đổi: nếu nghiệp vụ bắt buộc khóa tài khoản phải diễn ra sau 08:05 để user còn kịp đăng nhập lúc 08:00–08:04, cần chấp nhận `DIGEST` ngày hôm đó có thể lệch trạng thái với các user bị khóa trong ngày).*

#### Mâu thuẫn 3: Bắt buộc gửi email tới nhiều nhóm (bỏ qua `email_optout`) vs. Trần 100 email/ngày của Gmail
- **Xung đột:** `Q.Config.MAIL_DAILY_LIMIT = 100` (`00_Namespace.js`). Một lần khóa 1 user phát email tới User + toàn bộ KSV cùng đơn vị + Admin + toàn bộ BGD (có thể 6–15 email/user). Nếu nhiều user chạm mốc 7/14/21/28/30 ngày cùng một ngày (đặc biệt ngày đầu triển khai trên dữ liệu cũ), hàng đợi `EmailOutbox` có thể chạm trần 100 và làm trễ email nghiệp vụ (`ASSIGN`, `REMIND`).
- **Mẫu giải pháp (Gộp nhóm theo người nhận / Phân tầng ưu tiên):**
  - Với thông báo nội bộ cho nhóm quản lý (`KSV`, `Admin`, `BGD`), cân nhắc gộp thành **1 email tổng hợp theo ngày cho mỗi người nhận** nếu trong ngày có nhiều user cùng đơn vị/hệ thống bị cảnh báo hoặc bị khóa, thay vì gửi N email rời rạc.
  - Giữ `DIGEST` ở `priority: 1` (được `Mail.pickBatch` dự trữ quota) và đặt email cảnh báo/khóa ở `priority: 2` (hoặc `1` tùy mức độ ưu tiên ATTT), dựa vào cơ chế `DEFERRED` sẵn có của `50_Svc_Mail.js`.

### 2. Đánh đổi thứ cấp (Secondary Trade-offs)
- **Định nghĩa ngày không đăng nhập (Lịch VN vs. 24h):** Tính chênh lệch theo ngày lịch Việt Nam (`vnYmdOf`, UTC+7) giúp nhất quán với `U.today()` và `Mail.buildDigest`, tránh lệch ±1 ngày khi so sánh chuỗi ISO UTC (`...Z`).
- **Ngày Chủ nhật & ngày trigger không chạy:** Nếu dùng điều kiện cứng `days === 7 || days === 14 ...`, chỉ cần 1 ngày trigger lỗi hoặc bỏ qua Chủ nhật là user sẽ bị lỡ mốc cảnh báo. Dùng mốc `>= 7, 14, 21, 28` kết hợp `dedupeKey` theo `(user_id, milestone, anchor_date)` sẽ chống sót và chống gửi trùng.
- **Chi phí đọc/ghi Sheets khi chuyển giao hàng loạt:** Nếu 1 user bị khóa đang giữ nhiều công việc mở, mỗi công việc cần `deactivate` dòng `TaskAssignees` cũ và `insert` dòng mới. Bắt buộc gom toàn bộ thao tác trong 1 `Q.Repo.beginBatch()` / `commitBatch()` và 1 `Q.Env.flush()` để không vượt giới hạn 6 phút của GAS.

### 3. Kết quả cuối cùng lý tưởng (Ideal Final Result - IFR)
Hệ thống tự động phát hiện chính xác các tài khoản không đăng nhập theo chu kỳ 7/14/21/28/30 ngày (có xét mốc mở khóa thủ công), tự động vô hiệu hóa và bàn giao công việc không đứt gãy, thông báo đầy đủ tới đúng đối tượng (kể cả khi bật `email_optout`) nhưng không làm cạn quota 100 email/ngày, không tự khóa Admin cuối cùng, idempotent khi chạy lại, và có thể kiểm thử hoàn toàn trên Node (`Q.Env.now()` giả lập) trước khi bật chế độ `LIVE`.

---

## Goals vs. Non-Goals

### In-Scope Goals
- Xây dựng service kiểm tra không đăng nhập hằng ngày (cài đặt trigger trong `95_Setup.js` và hàm toàn cục chạy tay từ trình soạn thảo/menu nếu cần).
- Tính số ngày không đăng nhập dựa trên bản ghi `LoginLogs` có `status === 'success'` gần nhất, fallback `Users.created_at`, có cơ chế xử lý mốc mở khóa thủ công từ `AuditLogs` (hoặc trường/cơ chế tương đương) để tránh khóa lặp.
- Gửi email cảnh báo các mốc 7, 14, 21, 28 ngày (bỏ qua `email_optout`) cho User và toàn bộ KSV đang `active` cùng `org_unit`, có `dedupe_key` chống trùng.
- Khóa user chạm mốc 30 ngày (`Users.status = 'inactive'`), cập nhật `Q.UserCache.put(up)` ngay để vô hiệu hóa phiên kế tiếp, ghi `AuditLogs` với tác nhân hệ thống (`SYSTEM`), và bảo vệ ngưỡng `Admin` tối thiểu đang `active` (tối thiểu 1).
- Chuyển giao toàn bộ công việc đang mở của user bị khóa theo đúng thứ tự ưu tiên (`created_by_user_id` -> `collaborator` active -> `KSV` active cùng `org_unit`; gỡ vai trò nếu user là `collaborator`), tuân thủ ràng buộc tối đa 1 `primary` + 1 `collaborator` trên `TaskAssignees`.
- Gửi thông báo in-app (`Notifications`) + email (bỏ qua `email_optout`) khi khóa user tới User bị khóa, KSV cùng đơn vị, Admin và toàn bộ BGD.
- Hỗ trợ chế độ `DRYRUN` (chỉ ghi log/thống kê, không khóa và không gửi mail) qua Script Property để kiểm tra an toàn trước khi bật `LIVE` trên dữ liệu thật.

### Out-of-Scope Non-Goals
- Không tự động mở khóa tài khoản; việc mở khóa vẫn do Admin thực hiện thủ công qua `Users.update`.
- Không tự động khóa hoặc chuyển giao công việc đã đóng (`completed`) hoặc đã lưu trữ (`archived_at` khác rỗng).
- Không thay đổi trường `Tasks.created_by_user_id` (vì là cột `immutable` trong `00_Namespace.js`).
- Không gửi email trực tiếp bằng `MailApp` trong tác vụ kiểm tra; mọi email phải đi qua `EmailOutbox` để `dispatchMail` điều phối quota và retry.
- Không thay đổi cơ chế `dailyLogCleanup` (`LOGIN_KEEP_PER_USER = 5` vẫn đảm bảo giữ bản ghi đăng nhập gần nhất trong `LoginLogs`).

---

## Key Architectural Considerations & Risks

1. **Rủi ro vòng lặp khóa lại ngay sau khi Admin mở khóa (High):**
   - *Vấn đề:* `Users.update` chỉ cập nhật `Users.updated_at`, nhưng `Users.updated_at` cũng thay đổi khi user đổi `email_optout`, `phone`, hay `unread_notifications`. Nếu không tách riêng mốc mở khóa, hệ thống sẽ hoặc khóa lại user vừa mở khóa, hoặc bị reset nhầm bộ đếm 30 ngày chỉ vì có thông báo mới.
   - *Giải pháp:* Khi Admin chuyển `status` từ `'inactive'` -> `'active'`, ghi nhận rõ sự kiện (hoặc lưu action riêng / tra cứu `AuditLogs` đối với `user.update` kèm mốc thời gian mở khóa) làm mốc neo mới cho chu kỳ 30 ngày.

2. **Các điểm rơi ngoại lệ khi chuyển giao công việc (High):**
   - *`created_by_user_id` là chính người bị khóa hoặc `inactive`*: chuyển sang `collaborator` đang `active`, rồi tới `KSV` đang `active` cùng `org_unit`.
   - *`created_by_user_id` là `BGD` hoặc `Admin`*: Cần thống nhất nghiệp vụ xem `BGD`/`Admin` có được nhận vai trò `primary` trên `TaskAssignees` hay không (hiện `Q.Assignments.assigneeOrFail` trong `25_Assignments.js` chỉ cho phép `CBTD` hoặc `KSV`).
   - *`created_by_user_id` đang là `collaborator` của chính công việc đó*: Khi nâng lên `primary`, phải `deactivate` dòng `collaborator` cũ của người đó để không vi phạm quy tắc 1 người giữ cả 2 vai trò trên cùng 1 task.
   - *Đơn vị không có KSV đang `active` (hoặc có nhiều KSV)*: Cần quy tắc chọn 1 KSV tất định (ví dụ theo `user_id` nhỏ nhất hoặc ít việc đang mở nhất) khi đơn vị có nhiều KSV; và fallback sang `Admin` đang `active` (tương tự `Q.Assignments.reviewersFor` trong `25_Assignments.js`) hoặc gắn cờ cảnh báo cho Admin nếu đơn vị không còn KSV nào `active`.

3. **Bảo vệ ngưỡng Admin tối thiểu khi nhiều Admin cùng chạm mốc 30 ngày (Medium):**
   - Nếu có 2 Admin cùng chạm 30 ngày trong một lần quét và ngưỡng tối thiểu là 1, vòng lặp phải giảm biến đếm `activeAdminCount` ngay sau khi khóa Admin thứ nhất để không khóa luôn Admin cuối cùng. Đồng thời cần làm rõ nghiệp vụ: tài khoản `Admin` không bị khóa vẫn nhận email cảnh báo 7/14/21/28 ngày hay miễn trừ hoàn toàn.

4. **Cú sốc ngày đầu triển khai (Day-1 Spike) & Quota Gmail (Medium):**
   - Trên dữ liệu đang vận hành, các tài khoản `BGD` ít đăng nhập (chỉ đọc email Digest) hoặc tài khoản tạo sẵn chưa dùng có thể bị khóa hàng loạt ngay ngày đầu bật tính năng.
   - Cần hỗ trợ `INACTIVITY_MODE=DRYRUN` và/hoặc mốc ngày kích hoạt tính năng (`INACTIVITY_EPOCH`) để tránh khóa nhầm hàng loạt khi mới go-live.

5. **Tương tác với `UserCache`, `AuditLogs`, `EmailOutbox` và `InstallTriggers` (Low-Medium):**
   - Sau khi cập nhật `Users.status = 'inactive'`, bắt buộc gọi `Q.UserCache.put(updatedUser)` (tương tự `43_Svc_Users.js` dòng 127) để chặn request mới ngay lập tức thay vì chờ `USER_CACHE_SEC` (300s).
   - Bổ sung mã hành động mới (ví dụ `'user.auto_deactivate'`) vào `ADMIN_AUDIT_ACTIONS` trong `95_Setup.js` để được giữ 365 ngày thay vì bị `dailyLogCleanup` xóa sau 30 ngày.
   - Đảm bảo `EmailOutbox` hỗ trợ cờ/luồng bỏ qua `email_optout` (vì `isOptOut()` hiện nằm ở từng hàm `enqueue*` trong `50_Svc_Mail.js`; hàm `Mail.enqueue()` lõi không chặn opt-out).
   - Kiểm tra tổng số trigger trong `Setup.installTriggers()` (`TRIGGER_WARN = 16`, trần GAS là 20); thêm 1 trigger hằng ngày đưa tổng số trigger quản lý lên 10, vẫn nằm trong ngưỡng an toàn.

6. **Khả năng kiểm thử trên Node (Implementation Readiness):**
   - Toàn bộ logic tính ngày, lọc mốc cảnh báo, chọn người nhận bàn giao và sinh `dedupeKey` cần viết thuần trên `Q.Env.now()` và `Q.Repo`, không gọi trực tiếp `SpreadsheetApp`/`MailApp`, để có thể viết bộ unit test trên Node (`app/tests/`) kiểm chứng đủ các kịch bản biên trước khi deploy GAS.
