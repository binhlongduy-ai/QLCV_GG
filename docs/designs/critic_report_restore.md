# Goldfish Review Report (Stage 7: Critic Review)

**Target:** `d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md` (`Lines 1-142`)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-design` | completed |
| `egm-structural` | completed |
| `egm-style` | completed |

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. BGD và CBTD vẫn có thể đọc danh sách dữ liệu đã lưu trữ qua `customer.list` / `task.list` - Severity: Blocker
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 23, 50-53, 64-66, 87-98` (Goals G1, CUJ 3, Technical Plan)
* **Discrepancy Description:** Technical Plan chỉ khóa nhánh ghi (`archived: false`) bằng `data.restore` (`PER-16`), nhưng không chặn tham số đọc `archivedOnly: true` trong `customer.list` (`PER-06`) và `status: 'archived'` trong `task.list` (`PER-01`), mà cả `ROL-BGD` lẫn `ROL-CBTD` đều có `PER-01` và `PER-06`.
* **Rationale & Recommendation:** Bổ sung kiểm tra `P.require(ctx, 'data.restore')` khi `U.bool(p.archivedOnly)` / `includeArchived` trong `C.list` và khi `p.status === 'archived'` / `includeArchived` trong `T.list`.

### 2. Rủi ro trùng lặp `primary` assignment và xung đột phạm vi `KSV` khi khôi phục Khách hàng/Công việc có CBTD cũ đã chuyển đơn vị - Severity: Blocker
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 25, 45-48, 89-95, 97` (G3, CUJ 2, Technical Plan)
* **Discrepancy Description:**
  1. Khi `C.archive` gán `fallbackPrimaryUserId`, phải `deactivate` toàn bộ `primary` assignment đang `active` (và `deactivate` nếu `fallbackPrimary` đang là `collaborator`), nếu không sẽ tạo 2 `primary` cùng lúc.
  2. Trong `T.archive`, `P.taskOrFail` có thể hợp lệ qua `collaborator` chéo đơn vị, dẫn tới KSV mở khóa nhầm Khách hàng đơn vị khác; cần kiểm tra `P.canSeeCustomer` trước khi khôi phục `cust`.
* **Rationale & Recommendation:** Đặc tả rõ việc `deactivate` `primary` cũ trong `C.archive` và kiểm tra phạm vi Khách hàng + validate assignee trước khi ghi trong `T.archive`.

### 3. Cam kết idempotent theo `requestId` trong `C.archive` chưa có cơ chế thực thi cụ thể - Severity: Blocker
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 90-95, 119` (Technical Plan & NFR)
* **Discrepancy Description:** `C.archive` hiện không kiểm tra `Q.Audit.has` ở đầu hàm hay theo từng `task_id`, nên retry với cùng `requestId` sau timeout giữa chừng có thể tạo trùng `TaskAssignees` và `AuditLogs`.
* **Rationale & Recommendation:** Kiểm tra `Q.Audit.has` ở đầu `C.archive` và idempotency key riêng cho từng task (`evt-customer.restore-task-<taskId>-<requestId>`).

### 4. Chưa rõ `orgUnit: '__EMPTY__'` trong `P.filterCustomersByUnit` và khi Admin khôi phục KH rỗng `org_unit` - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `Lines 88-89, 94, 109, 111`
* **Discrepancy Description:** Cần chốt rõ hành vi `'__EMPTY__'` (lọc thuần `!c.org_unit`), và Admin khôi phục KH rỗng `org_unit` có bắt buộc/tùy chọn gắn `p.orgUnit` để lọc `fallbackPrimaryUserId` hay không.

### 5. Thiếu đồng bộ `Notifications` in-app và `tables` giữa Tab Khách hàng và Tab Công việc - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `Lines 95-101, 112`
* **Discrepancy Description:** `C.archive` nêu gửi `Notifications` khi đổi `fallbackPrimaryUserId`, nhưng `T.archive` khi đổi `primaryUserId` chưa có `Notifications` và `90_Router.js` chưa có `'Notifications'` trong `tables` của `task.archive`.

### 6. Thiếu bảng API Contract (`customer.restorePreview`), Edge Cases và Tiêu chí nghiệm thu - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Lines 21-27, 57-121`
* **Discrepancy Description:** Cần bảng schema cho `customer.restorePreview` (`invalidTasks[]`), ma trận xử lý tình huống biên (đã khôi phục bởi người khác, task `completed` ở Tab 2), và tiêu chí nghiệm thu cho `G1–G4`.

### 7. Lưu ý đồng bộ `cache.clear()` và reload danh sách trên `#/restore` - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 79, 110-112`
* **Discrepancy Description:** Sau khi khôi phục thành công, `restore.js` cần xóa cache và gọi tải lại danh sách tab hiện tại ngay.

### 8. Lập luận bác bỏ `customer.maintain` trong Alternative B chưa chính xác với `RolePermissions.csv` - Severity: Nit
* **Reviewer Lens:** `egm-structural`, `egm-style`
* **Affected Scope:** `Lines 131-134`
* **Discrepancy Description:** `ROL-BGD` không có `customer.maintain` (`PER-07`); lý do không dùng `customer.maintain` là do sai ngữ nghĩa (không bao hàm khôi phục công việc).

### 9. Chưa thống nhất `orgUnit` vs `org_unit`, `p.archived`, và tên component dialog UI - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `Lines 11, 23, 88, 91, 97, 111`
* **Discrepancy Description:** Chuẩn hóa `org_unit` (DB) vs `orgUnit` (API/UI), `p.archived` (API), và tên hàm `formDialog` / `confirmDialog`.
