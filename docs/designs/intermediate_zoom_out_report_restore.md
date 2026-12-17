# Goldfish Review Report (Stage 8: Intermediate Zoom Out)

**Target:** `d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md` (`Lines 1-176`)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | completed |

## Tóm tắt đánh giá kiến trúc (Minimality, YAGNI & Layering)

Kiến trúc tổng thể giữ được tính tối giản hợp lý: không tạo bảng DB mới, tận dụng đúng tầng `Policy`, `Service` và lazy-load view. Để sạch tầng và loại bỏ trùng lặp / lỗ hổng từ Vòng 5–7, cần chốt 4 điểm Major và 1 điểm Nit dưới đây.

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. Chưa tách `customer.restore` khỏi `customer.archive` (False Compromise ở tầng Router & Service) - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Technical Plan §2.2–2.4 (Lines 90–101)`, `Detailed Implementation §2 (Lines 156–160)`, `90_Router.js (Line 43)`, `42_Svc_Customers.js (Lines 114–138)`
* **Discrepancy Description:** Giữ cả lưu trữ (`customer.delete`) và khôi phục (`data.restore` kèm `Tasks`, `TaskAssignees`, `Notifications`) trong cùng `customer.archive` buộc `90_Router.js` phải mở rộng khóa bảng `tables` cho mọi lần lưu trữ thông thường.
* **Rationale & Recommendation:** Tách hẳn action `customer.restore` gắn chặt `data.restore` và khóa đúng các bảng cần thiết; giữ `customer.archive` gọn nhẹ cho lưu trữ.

### 2. Chưa đồng bộ kiểm tra quyền `data.restore` trên luồng đọc (`C.list` / `T.list`) và phạm vi Khách hàng trong `T.archive` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Goals G1`, `CUJ 2–3`, `Technical Plan §1, §2.2–2.3`, `42_Svc_Customers.js`, `40_Svc_Tasks.js`
* **Discrepancy Description:** Cần kiểm tra `P.require(ctx, 'data.restore')` ở các nhánh đọc bản ghi lưu trữ trong `C.list` / `T.list`, và kiểm tra `P.canSeeCustomer` trong `T.archive` trước khi tự động khôi phục Khách hàng đi kèm.

### 3. Sót điểm vào khôi phục cũ ở `customerDetailView` và trùng lặp `restoreTask` ở Frontend - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Non-Goals NG2`, `Technical Plan §3`, `Detailed Implementation §3`, `customers.js (Lines 95-101)`, `tasks.js (Lines 475-500)`
* **Discrepancy Description:** Gỡ nhánh khôi phục cũ trong `customerDetailView` (`customers.js`) và tách `restoreTask` từ `tasks.js` sang `views/shared.js` để dùng chung cho `views/restore.js`.

### 4. Chi phí thừa ở `workingSet.markStale()`, `customer.restorePreview` và ranh giới YAGNI - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Technical Plan §1, §2.2, §3.2, §4`, `main.js (Line 102)`
* **Discrepancy Description:** Bỏ gọi thừa `workingSet.markStale()` (vì `api.onWrite` đã tự chạy); trả kèm `archivedTaskCount` trong `C.list` lưu trữ để bỏ qua `restorePreview` khi có `0` việc; giữ phạm vi an toàn ở mức `Q.Audit.has` + thứ tự ghi `Tasks` → `Customers` (chưa cần mở rộng `IntegrityService.reconcile` theo YAGNI).

### 5. Trùng lặp chi tiết triển khai giữa `Technical Plan` và `Detailed Implementation` - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `Technical Plan §2–3` vs `Detailed Implementation`
* **Discrepancy Description:** Giữ `Technical Plan` ở mức kiến trúc và dồn chi tiết tên hàm/biến/file vào `Detailed Implementation`.
