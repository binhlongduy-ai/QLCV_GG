# Goldfish Review Report (Stage 5: Initial Zoom Out)

**Target:** `d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md` (`Lines 1-176`)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | completed |
| `egm-inventive-catalyst` | completed |

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. Sót điểm vào khôi phục cũ ở `customerDetailView` và trùng lặp `restoreTask` ở Frontend - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Goals (NG2)`, `Technical Plan §3 (Lines 108-112)`, `Detailed Implementation §3 (Lines 163-165)`
* **Discrepancy Description:**
  1. Trong `app/frontend/js/views/customers.js` (`customerDetailView`, lines 95–101), nút `Khôi phục` khi `c.archived` vẫn đang kiểm tra `app.can('customer.delete')` và gọi thẳng `api.call('customer.archive', { customerId, archived: false })` mà không qua `customer.restorePreview` hay chọn `fallbackPrimaryUserId`.
  2. Trong `app/frontend/js/views/tasks.js` (`restoreTask`, lines 475–500), hộp thoại chọn `primaryUserId` và `collaboratorUserId` đã có sẵn, nhưng `views/restore.js` lại mô tả xây mới thay vì tái sử dụng qua `views/shared.js`.
* **Rationale & Recommendation:** Gỡ/đồng bộ nút khôi phục cũ ở `customerDetailView` và tách `restoreTask` sang `views/shared.js` để dùng chung.

### 2. Lỗ hổng kiểm tra phạm vi đơn vị khi `T.archive` tự động khôi phục Khách hàng kèm theo - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `CUJ 2 (Line 48)`, `Technical Plan §2.3 (Lines 96-98)`, `Detailed Implementation §2 (Lines 153-155)`
* **Discrepancy Description:** `T.archive` chỉ gọi `P.taskOrFail(ctx, p.taskId)` (có thể hợp lệ qua người phối hợp chéo đơn vị) rồi tự động khôi phục `cust` mà không kiểm tra `P.canSeeCustomer` hay `cust.org_unit`.
* **Rationale & Recommendation:** Bổ sung kiểm tra phạm vi khách hàng đi kèm khi KSV khôi phục công việc.

### 3. Gộp chung Lưu trữ và Khôi phục vào cùng endpoint `customer.archive` / `task.archive` (False Compromise) - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `Technical Plan §2.2-2.4 (Lines 90-101)`, `Detailed Implementation §2 (Lines 153-160)`
* **Discrepancy Description:** Giữ cả 2 quyền trái ngược (`customer.delete` vs `data.restore`) trong cùng `customer.archive` buộc phải nới `tables` khóa thêm `TaskAssignees` và `Notifications` cho mọi lần gọi lưu trữ.
* **Rationale & Recommendation:** Tách action riêng `customer.restore` (và cân nhắc `task.restore`) gắn chặt `data.restore` và khóa đúng các bảng cần thiết.

### 4. Độ trễ vòng lặp mạng đồng bộ khi bấm Khôi phục Khách hàng (`customer.restorePreview`) - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `Technical Plan §1 (Lines 68-72)`, `Technical Plan §3.2 (Line 111)`
* **Discrepancy Description:** Mỗi lần bấm `Khôi phục` trên 1 khách hàng phải chờ request `customer.restorePreview` (1–3s) mới mở được hộp thoại xác nhận, kể cả khi khách hàng đó có 0 công việc lưu trữ.
* **Rationale & Recommendation:** Trả kèm `archivedTaskCount` trong `customer.list` ở chế độ lọc lưu trữ (20 dòng/trang) để bỏ qua bước `restorePreview` khi `archivedTaskCount === 0`.

### 5. Rủi ro trạng thái nửa vời trên Google Sheets khi lỗi giữa chừng - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `Goals (G3, Line 25)`, `Technical Plan §4 (Line 119)`
* **Discrepancy Description:** Nếu lỗi giữa chừng sau khi ghi `Tasks` nhưng chưa ghi `Customers`, `Tasks` sẽ mở lại trong khi `Customers` vẫn `archived`.
* **Rationale & Recommendation:** Bổ sung quy tắc phát hiện/khắc phục trạng thái này vào `IntegrityService.reconcile`.

### 6. Sa vào chi tiết triển khai thấp và gọi thừa `workingSet.markStale()` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Technical Plan §2-3 (Lines 87-115)`, `Detailed Implementation (Lines 143-175)`
* **Discrepancy Description:** `main.js` đã có `api.onWrite(() => workingSet.markStale())` tự động chạy sau mọi lệnh ghi thành công, nên không cần gọi thủ công `workingSet.markStale()` trong `restore.js`.
* **Rationale & Recommendation:** Bỏ gọi thừa `workingSet.markStale()` và giữ Technical Plan ở mức kiến trúc.

### 7. Hai cờ boolean chồng chéo trong `customer.list` (`includeArchived` vs `archivedOnly`) - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Technical Plan §2.2 (Line 88)`, `Detailed Implementation §2 (Line 157)`
* **Discrepancy Description:** Có thể chuẩn hóa theo `archivedMode` (`active | archived | all`) hoặc `status: 'archived'` tương đồng `T.list`.

### 8. Chưa rõ phạm vi `user.options` cho dropdown `fallbackPrimaryUserId` khi Admin khôi phục - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Technical Plan §3.2 (Lines 111-112)`
* **Discrepancy Description:** Cần ghi rõ lọc `user.options` theo `orgUnit` của khách hàng/công việc đang khôi phục để Admin không chọn nhầm CBTD khác đơn vị.
