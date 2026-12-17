# Comprehension Test Report (Stage 6)

**Target:** `d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md` (`FeatureRange: 1-142`, `DetailedRange: 143-176`)

## What this proposes

Tài liệu đề xuất xây dựng một màn hình riêng **Khôi phục dữ liệu** (`#/restore`) chỉ hiển thị cho vai trò `KSV` (trong phạm vi đơn vị mình quản lý) và `Admin` (đa đơn vị, có bộ lọc đơn vị), đồng thời chặn tuyệt đối `BGD` và `CBTD` ở cả giao diện lẫn Backend thông qua quyền mới `data.restore` (`PER-16`). Màn hình gồm 2 tab độc lập (*Khách hàng đã lưu trữ* và *Công việc đã lưu trữ*) truy vấn trực tiếp từ Server (`api.callSWR`) thay vì `working-set.js`. Khi khôi phục đơn lẻ một Khách hàng, hệ thống kiểm tra trước các công việc lưu trữ đi kèm qua `customer.restorePreview`; nếu có công việc đang mở bị gắn với CBTD đã `inactive` hoặc khác đơn vị thì bắt buộc chọn `fallbackPrimaryUserId` cùng đơn vị, sau đó cập nhật `TaskAssignees`/`Tasks` trước rồi mới mở khóa `Customers` sau cùng, cập nhật `meta.dataVer` và không đẩy email vào `EmailOutbox`. Khi khôi phục đơn lẻ một Công việc, hệ thống cho phép chọn lại người phụ trách chính/phối hợp và tự động khôi phục Khách hàng nếu đang bị lưu trữ.

## How the existing system works, per this document

Theo tài liệu, hệ thống hiện tại phân quyền theo mô hình RBAC dựa trên bảng `Permissions` và `RolePermissions` (trong `21_Access.js`, file CSV và Google Sheet Live), đồng thời sử dụng Working Set phía client (`working-set.js`, theo dõi qua `meta.dataVer`) cùng `cache` và `EmailOutbox`. Hiện nay, `Q.TaskService.archive` (`40_Svc_Tasks.js`) đang kiểm tra quyền `task.update` (`PER-03`) nên `ROL-BGD` vẫn thấy nút và gọi được API khôi phục công việc. Trong khi đó, `Q.CustomerService.archive` (`42_Svc_Customers.js`) đang khóa bằng quyền `customer.delete` (chỉ Admin) và dùng `Q.Repo.customers.find` thay vì `P.customerOrFail`, nên `KSV` không thể khôi phục khách hàng thuộc đơn vị mình và thao tác này chưa tự động khôi phục các công việc lưu trữ đi kèm. Ngoài ra, giao diện `customers.js` hiện chưa có luồng xem hoặc khôi phục bản ghi đã lưu trữ.

---

### Các phát hiện về tính tự chứa & mức độ dễ hiểu (Comprehension Gaps)

1. **Severity**: Major
   **Affected Scope**: CUJ 2 (lines 45-48), Technical Plan mục 2.3 (`40_Svc_Tasks.js`, lines 96-98), mục 3.2 (line 112), Detailed Implementation mục 2 (`40_Svc_Tasks.js`, lines 153-155) và mục 3 (line 165).
   **Discrepancy Description & Rationale**: Khoảng trống giữa mô tả luồng Tab Công việc và đặc tả Backend: chưa giải thích `T.archive` hiện tại đã có sẵn logic chọn lại người phụ trách, kiểm tra phạm vi đơn vị và tự động khôi phục Khách hàng hay chưa, hay phải bổ sung mới.

2. **Severity**: Major
   **Affected Scope**: `task.list({ status: 'archived', ... })` vs `archived_at` (lines 65-66, 89, 94, 157, 159, 164-165).
   **Discrepancy Description & Rationale**: Chưa giải thích `status: 'archived'` là bộ lọc đặc biệt (pseudo-status) của `task.list` kiểm tra `!!t.archived_at` chứ không phải giá trị lưu trong cột `status`.

3. **Severity**: Major
   **Affected Scope**: Non-Functional Requirements — *"idempotent theo `requestId`"* (line 119).
   **Discrepancy Description & Rationale**: Chưa mô tả `requestId` được tạo ở đâu và truyền qua `customer.archive` / `task.archive` như thế nào.

4. **Severity**: Major
   **Affected Scope**: Khái niệm hệ thống nội bộ (`Working Set`, `meta.dataVer`, `P.unitTaskIds`, `EmailOutbox`, `Q./P./D.`, `GAS`, `tables` của `90_Router.js`).
   **Discrepancy Description & Rationale**: Cần giải thích 1 câu hoặc dẫn link tới `ARCHITECTURE.md` cho người đọc mới.

5. **Severity**: Major
   **Affected Scope**: Thuật ngữ/viết tắt nghiệp vụ (`KSV`, `CBTD`, `BGD`, `PGD 02`).
   **Discrepancy Description & Rationale**: Cần mở ngoặc giải nghĩa ở lần xuất hiện đầu tiên.

6. **Severity**: Nit
   **Affected Scope**: Lines 52, 74, 91-92, 111, 154, 159 (`archived` vs `archive`).
   **Discrepancy Description & Rationale**: Thống nhất cách gọi tham số API `archived: false` vs biến nội bộ `archive`.

7. **Severity**: Nit
   **Affected Scope**: Lines 42, 109, 111 (`orgUnit` & `invalidTasks`); Lines 94, 159 (`deactivate collaborator`).
   **Discrepancy Description & Rationale**: Làm rõ trường hợp KH rỗng `org_unit` đồng thời có `invalidTasks`, và thông báo cho người dùng khi `collaborator` bị gỡ.

8. **Severity**: Nit
   **Affected Scope**: Lines 150, 175 (`chế độ Demo`, `Q.Policy.clearReference()`).
   **Discrepancy Description & Rationale**: Ghi ngắn gọn cách chạy `Q.Policy.clearReference()` trong GAS Editor.
