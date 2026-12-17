# Màn hình Khôi phục dữ liệu (Khách hàng & Công việc đã lưu trữ)

* **Author:** binhlongduy-ai (Nguyễn Bình)
* **Date:** 2026-12-17

## Overview

Xây dựng màn hình riêng **Khôi phục dữ liệu** (`#/restore`) chỉ hiển thị cho **KSV** (giới hạn trong `org_unit` mình quản lý) và **Admin** (đa đơn vị, có bộ lọc theo đơn vị), ẩn hoàn toàn và chặn ở Backend đối với **BGD** và **CBTD**.

Người dùng thực hiện khôi phục **đơn lẻ** từng Khách hàng đã lưu trữ (tự động khôi phục kèm toàn bộ Công việc đã lưu trữ của khách hàng đó) hoặc khôi phục **đơn lẻ** từng Công việc đã lưu trữ (tự động khôi phục Khách hàng nếu đang lưu trữ).

## Analysis

### 1. Lỗ hổng phân quyền hiện tại đã phát hiện trong mã nguồn
* **BGD hiện khôi phục được Công việc (`40_Svc_Tasks.js` L249):** `T.archive` dùng chung quyền `task.update` (`PER-03`), mà `ROL-BGD` đang được cấp quyền này trong `RolePermissions.csv`. Do đó BGD đang thấy nút `can.restore` và gọi được `task.archive({ archived: false })`.
* **`C.archive` chỉ mở cho Admin và thiếu kiểm tra đơn vị (`42_Svc_Customers.js` L114–117):** `C.archive` đang kiểm tra `customer.delete` (chỉ Admin có) và gọi `Q.Repo.customers.find` thay vì `P.customerOrFail`. Nếu mở cho KSV mà không qua `P.customerOrFail`, KSV có thể khôi phục khách hàng của đơn vị khác.
* **Giải pháp:** Tách quyền riêng `data.restore` (`PER-16`) chỉ cấp cho `Admin` và `KSV` (không cấp cho `BGD` và `CBTD`), bắt buộc dùng quyền này cho mọi thao tác khôi phục (`archived: false`) và kiểm tra phạm vi đơn vị qua `P.customerOrFail` / `P.taskOrFail`.

### 2. Rủi ro nghiệp vụ khi tự động khôi phục Công việc theo Khách hàng
* **CBTD cũ đã nghỉ (`inactive`) hoặc chuyển đơn vị:** Khi khôi phục Khách hàng kèm toàn bộ Công việc đã lưu trữ, những công việc đang mở mà có người phụ trách chính (`primary`) đã `inactive` hoặc chuyển `org_unit` sẽ khiến KSV hiện tại không quản lý được hoặc tạo việc không có người làm. Hộp thoại xác nhận cần kiểm tra trước và cho phép chọn một `fallbackPrimaryUserId` hợp lệ (cùng đơn vị) để tự động chuyển giao, đồng thời hủy phân công người phối hợp (`collaborator`) nếu người đó không còn hợp lệ.
* **Công việc đã hoàn thành (`completed`) bị lưu trữ trước đó:** Khôi phục toàn bộ cả việc đang mở và việc `completed` (giữ nguyên `status`, `completed_at`, `approved_progress` để giữ đủ lịch sử khách hàng mà không làm sai KPI công việc đang mở), và thông báo rõ số lượng `(X việc mở, Y việc đã hoàn thành)` trên hộp thoại xác nhận.
* **Khách hàng chưa gắn `org_unit`:** Bổ sung bộ lọc/hiển thị cho Admin xử lý khách hàng rỗng `org_unit` (KSV chỉ thấy khách hàng thuộc `org_unit` mình hoặc có task thuộc `org_unit` mình theo `21_Access.js`).
* **Thứ tự ghi & đồng bộ Working Set / EmailOutbox:** Cập nhật `Tasks` và `TaskAssignees` trước, `Customers` sau cùng để tránh mất dấu nếu lỗi giữa chừng trên GAS; không tự động đẩy lại email vào `EmailOutbox` để bảo vệ quota 100 email/ngày; thêm `archivedOnly: true` cho `customer.list` để truy vấn trực tiếp Server (không đi qua `working-set.js`), đồng thời đánh dấu stale Working Set sau khi khôi phục.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Màn hình riêng `#/restore` (`views/restore.js`) chỉ hiển thị với `KSV` và `Admin` (2 tab: *Khách hàng đã lưu trữ* và *Công việc đã lưu trữ*, có tìm kiếm và bộ lọc `Đơn vị` cho Admin).
  * Khôi phục đơn lẻ Khách hàng tự động khôi phục kèm toàn bộ Công việc đã lưu trữ của khách hàng đó (xử lý an toàn `fallbackPrimaryUserId` cho việc có người chính `inactive`/khác đơn vị).
  * Chặn hoàn toàn quyền khôi phục đối với `BGD` và `CBTD` ở cả Backend (`40_Svc_Tasks.js`, `42_Svc_Customers.js`) và Frontend (`main.js`, `tasks.js`).
  * Cập nhật `Permissions.csv`, `RolePermissions.csv`, `96_Seed.js` và bộ kiểm thử `npm test`.
* **Out-of-Scope Non-Goals:**
  * Không làm khôi phục hàng loạt (checkbox chọn nhiều khách hàng/công việc cùng lúc).
  * Không giữ lại luồng khôi phục khách hàng trong màn hình `customers.js` chính (gom về màn hình `#/restore`).
  * Không tự động gửi email hàng loạt vào `EmailOutbox` khi khôi phục khách hàng.

## Alternatives Weighed

1. **Giữ khôi phục trong `customers.js` và `tasks.js` (bị từ chối):** Thêm bộ lọc `Đã lưu trữ` vào `customers.js` thay vì tách màn hình. *Lý do từ chối:* Chủ dự án yêu cầu tách riêng một màn hình dành cho `KSV` và `Admin` để kiểm soát tập trung và ẩn hoàn toàn khỏi `BGD`/`CBTD`.
2. **Dùng lại quyền `task.update` / `customer.maintain` cho khôi phục (bị từ chối):** Không tạo quyền mới `data.restore`. *Lý do từ chối:* `ROL-BGD` đang có `task.update`, nên dùng lại `task.update` sẽ khiến BGD vẫn khôi phục được công việc, vi phạm yêu cầu số 3.
3. **Bỏ qua việc kiểm tra CBTD cũ khi tự động khôi phục Task theo Khách hàng (bị từ chối):** Mở lại nguyên trạng phân công cũ kể cả khi user đã `inactive`. *Lý do từ chối:* Tạo ra công việc mồ côi hoặc làm KSV mất quyền nhìn thấy công việc do `P.unitTaskIds` tính theo phân công hiệu lực.

## Key Decisions & Staging for Next Steps

Các điểm cần anh chốt trước khi chuyển sang `/egm-draft`:
1. **Quyền mới `data.restore` (`PER-16`):** Tạo quyền `data.restore` chỉ cấp cho `Admin` và `KSV` (chặn `BGD` và `CBTD` ở cả khôi phục Khách hàng lẫn Công việc). *(Lưu ý: trên dữ liệu Live Google Sheet cũng cần bổ sung dòng `PER-16` vào tab `Permissions` và 2 dòng vào `RolePermissions` cho `ROL-ADMIN` & `ROL-KSV`).*
2. **Phạm vi Task tự động khôi phục theo Khách hàng:** Khôi phục toàn bộ Task đã lưu trữ của khách hàng đó (gồm cả việc đang mở và việc `completed` để đủ lịch sử), giữ nguyên tiến độ/trạng thái cuối, và nếu có việc đang mở gắn với CBTD `inactive`/khác đơn vị thì yêu cầu chọn 1 `fallbackPrimaryUserId` cùng đơn vị trong hộp thoại xác nhận.
3. **Không gửi lại email `EmailOutbox` khi khôi phục theo Khách hàng** (chỉ ghi `AuditLogs` và thông báo in-app nếu có chuyển giao cho CBTD mới).
4. **Cơ chế dữ liệu:** `customer.list` hỗ trợ `archivedOnly: true` gọi thẳng Server (không qua `working-set.js`); sau khi khôi phục, xóa cache SWR và cập nhật `meta.dataVer`.
