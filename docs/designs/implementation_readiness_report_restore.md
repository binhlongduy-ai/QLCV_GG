# Goldfish Review Report (Implementation Readiness)

**Target:** `d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md` (`Lines 143-176`)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-implementation-readiness` | completed |
| `egm-codebase-details` | completed |
| `egm-style` | completed |

## Tóm tắt mức độ

* 🔴 **Blocker:** 3
* 🟡 **Major:** 4
* 🟢 **Nit:** 1

---

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. Thiếu hợp đồng schema cho `customer.restorePreview` và quy tắc `archivedOnly` / `orgUnit: '__EMPTY__'` trong `C.list` - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `Lines 157-158` (và context `Lines 88-89`) — `app/backend/src/42_Svc_Customers.js`, `app/backend/src/21_Access.js`
* **Discrepancy Description**:
  1. Đặc tả `C.restorePreview(ctx, p)` chỉ nêu trả về `openCount`, `completedCount`, `invalidTasks[]`, `orgUnit` nhưng chưa định rõ schema từng phần tử trong `invalidTasks[]` (ví dụ: `taskId`, `taskCode`, `title`, `reason`, `primaryUserId`, `primaryName`, `primaryStatus`, `primaryOrgUnit`).
  2. Trong `42_Svc_Customers.js:30`, `C.list` đang lọc `if (!U.bool(p.includeArchived)) rows = rows.filter(function (c) { return !c.archived_at; });`. Nếu chỉ thêm lọc `archivedOnly` phía sau mà client chỉ truyền `{ archivedOnly: true }` (không truyền `includeArchived: true`), toàn bộ bản ghi lưu trữ sẽ bị loại từ dòng 30.
  3. `42_Svc_Customers.js:31` hiện gọi `P.filterCustomersByUnit(rows, p.orgUnit)` (`21_Access.js:193-200`), trong đó logic hiện tại kiểm tra `c.org_unit ? Policy.sameUnit(c.org_unit, orgUnit) : !!byTask[c.customer_id]` — chưa hỗ trợ sentinel `'__EMPTY__'`, và cần làm rõ khi `orgUnit === '__EMPTY__'` có lọc thuần `!c.org_unit` hay vẫn xét `byTask`.
* **Rationale & Recommendation**:
  * Định nghĩa rõ DTO trả về của `customer.restorePreview`: `{ customerId, orgUnit, openCount, completedCount, invalidTasks: [{ taskId, taskCode, title, reason, primaryUserId, primaryName }] }`.
  * Trong `C.list`: tách nhánh `if (U.bool(p.archivedOnly)) { rows = rows.filter(function (c) { return !!c.archived_at; }); } else if (!U.bool(p.includeArchived)) { ... }` (tương tự `T.list` ở `40_Svc_Tasks.js:24-29`).
  * Quy định rõ trong `C.list` (hoặc `P.filterCustomersByUnit`): khi `ctx.role === 'Admin' && p.orgUnit === '__EMPTY__'`, lọc `rows = rows.filter(function (c) { return !c.org_unit; })`.

### 2. Bỏ sót đồng bộ quyền `data.restore` ở `tasks.js` và mâu thuẫn NG2 / thiếu `restorePreview` ở `customers.js` - Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** `Lines 162-167` — `app/frontend/js/views/tasks.js` (`L252`), `app/frontend/js/views/customers.js` (`L95-101`)
* **Discrepancy Description**:
  1. Spec chỉ nêu sửa `T.get` (`40_Svc_Tasks.js:90`), nhưng trong `app/frontend/js/views/tasks.js:252`, hàm `applyTask(nextTask)` (cập nhật UI tại chỗ sau khi lưu trữ mà không reload) vẫn giữ `d.can.restore = !!nextTask.archived && app.can('task.update');`. Với `BGD` (có `task.update`), sau khi bấm Lưu trữ trên chi tiết công việc, nút **Khôi phục** sẽ hiện ra ngay lập tức.
  2. Trong `app/frontend/js/views/customers.js:95-101`, `customerDetailView` vẫn còn nhánh `if (c.archived)` hiển thị nút **Khôi phục** cho `app.can('customer.delete')` và gọi thẳng `api.call('customer.archive', { customerId, archived: false })` mà không qua `customer.restorePreview` / `fallbackPrimaryUserId`. Điều này mâu thuẫn với **NG2** (*"Không giữ nút/bộ lọc khôi phục Khách hàng ở màn hình Khách hàng chính (`customers.js`)"*) và có thể gây lỗi khi khôi phục khách hàng có CBTD cũ `inactive`.
* **Rationale & Recommendation**:
  * Bổ sung vào mục 3 (Frontend):
    * Sửa `app/frontend/js/views/tasks.js:252` thành `d.can.restore = !!nextTask.archived && app.can('data.restore');`.
    * Gỡ nhánh `if (c.archived)` (nút Khôi phục) tại `app/frontend/js/views/customers.js:95-101` (hoặc điều hướng sang `#/restore` nếu giữ link xem thông tin), đảm bảo mọi thao tác khôi phục Khách hàng đi qua `#/restore`.

### 3. Thiếu đặc tả ràng buộc đơn vị cho Admin/KSV, validation `p.orgUnit`, và trùng `collaborator` trong `C.archive` - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `Lines 158-159` (và context `Lines 90-95`) — `app/backend/src/42_Svc_Customers.js`, `app/backend/src/21_Access.js`
* **Discrepancy Description**:
  1. Spec yêu cầu kiểm tra `fallbackPrimaryUserId` bằng `Q.Assignments.assigneeOrFail` + `P.assertUserInUnitScope`. Tuy nhiên `P.assertUserInUnitScope` (`21_Access.js:127-132`) bỏ qua kiểm tra khi người gọi là `Admin` (`if (!Policy.isUnitScoped(ctx)) return;`). Do đó nếu Admin khôi phục khách hàng thuộc `PGD 01` (hoặc gán `p.orgUnit = 'PGD 01'`), Admin vẫn có thể chọn `fallbackPrimaryUserId` thuộc `PGD 02` mà không bị chặn.
  2. Chưa quy định rõ khi khách hàng có `c.org_unit === ''`:
     * Nếu Admin truyền `p.orgUnit`, có validate theo `Q.Enums.orgUnits` (`U.oneOf`) hay `U.str` (như `fields()` ở `42_Svc_Customers.js:18`), và kiểm tra `invalidTasks` đối chiếu theo `p.orgUnit` mới hay `c.org_unit` cũ?
     * Nếu KSV truyền `p.orgUnit` thì bỏ qua hay báo lỗi `FORBIDDEN`?
  3. Khi gán `fallbackPrimaryUserId` cho một task trong `invalidTasks`, nếu `fallbackPrimaryUserId` trùng với `collaborator` đang active trên task đó, spec chưa nêu rõ phải `deactivate` vai trò `collaborator` cũ (như `T.transfer` ở `40_Svc_Tasks.js:203`) để tránh 1 người giữ 2 vai trò trên cùng 1 task.
* **Rationale & Recommendation**:
  * Quy định rõ "đơn vị mục tiêu" (`targetUnit`): với KSV là `c.org_unit || ctx.user.org_unit`; với Admin là `p.orgUnit !== undefined ? p.orgUnit : c.org_unit`. Nếu `targetUnit` có giá trị, bắt buộc `P.sameUnit(fallbackUser.org_unit, targetUnit)` cho cả Admin lẫn KSV.
  * Chỉ cho phép Admin cập nhật `org_unit` khi `!c.org_unit` (validate qua `U.oneOf(p.orgUnit, E.orgUnits, ...)`), bỏ qua hoặc chặn nếu KSV truyền `p.orgUnit`.
  * Trong vòng lặp chuyển giao task: deactivate cả `assignment_role === 'primary'` lẫn `a.user_id === fallbackUser.user_id` trước khi gọi `Q.Assignments.addAssignment(ctx, t, fallbackUser, 'primary')`.

### 4. Thiếu quy cách khóa idempotency cho `AuditLogs` khi khôi phục nhiều task trong `C.archive` - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** `Line 159` — `app/backend/src/42_Svc_Customers.js`, `app/backend/src/24_Activity.js`, `app/backend/src/25_Assignments.js`
* **Discrepancy Description**:
  * Trong `Q.Audit.log` (`24_Activity.js:30-31`), nếu trùng `request_or_event_key` thì hàm trả `null` và bỏ qua không ghi dòng thứ hai. Nếu khôi phục nhiều task trong cùng 1 lần gọi `customer.archive`, key phải chứa `t.task_id` (tương tự dòng `42_Svc_Customers.js:127`).
  * Ngoài ra, `Q.Assignments.addAssignment` (`25_Assignments.js:47-50`) đã tự động gọi `Q.Notify.send(user.user_id, 'task_assigned', a.assignment_id, ...)` (trừ trường hợp tự gán cho chính mình). Nếu `C.archive` tự gọi thêm `Q.Notify.send` sẽ bị dư hoặc sai chuẩn.
* **Rationale & Recommendation**:
  * Ghi rõ định dạng key cho từng task: `'evt-customer.restore-task-' + t.task_id + '-' + meta.requestId` và `'evt-customer.restore-transfer-' + t.task_id + '-' + meta.requestId`.
  * Xác nhận dùng `Q.Assignments.addAssignment` để sinh thông báo in-app `task_assigned` chuẩn thay vì gọi `Q.Notify.send` rời.

### 5. Chi tiết tương tác Frontend trên `restore.js` và lọc `'__EMPTY__'` ở tab Công việc - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** `Lines 163-165` — `app/frontend/js/views/restore.js`, `app/frontend/js/components/form-dialog.js`, `app/backend/src/40_Svc_Tasks.js`
* **Discrepancy Description**:
  1. Ở thanh lọc chung của `#/restore` (line 163), dropdown `Đơn vị` cho Admin có tùy chọn `"Chưa gắn đơn vị" = '__EMPTY__'`. Tuy nhiên `T.list` (`40_Svc_Tasks.js:32-35`) lọc bằng `P.taskIdsForUnit(p.orgUnit)` — nếu truyền `orgUnit: '__EMPTY__'` sang tab Công việc, kết quả sẽ luôn rỗng (`0` việc).
  2. Khi Admin khôi phục Khách hàng chưa gắn đơn vị (`c.orgUnit === ''`) và chọn `orgUnit` trong `FormDialog` (`app/frontend/js/components/form-dialog.js`), `FormDialog` không tự nạp lại `<select>` `fallbackPrimaryUserId` theo `orgUnit` mới chọn nếu không gắn event listener DOM thủ công.
  3. Sau khi khôi phục thành công, `api.call` (`app/frontend/js/api.js:192-195`) đã tự `invalidateFor` và `workingSet.markStale()`, nhưng `restore.js` cần gọi lại `fetchPage()` để làm mới danh sách hiện tại (spec chưa nêu rõ bước reload danh sách sau submit).
* **Rationale & Recommendation**:
  * Chỉ hiển thị/áp dụng tùy chọn `'__EMPTY__'` ở tab **Khách hàng đã lưu trữ** (khi chuyển sang tab Công việc nếu `f.orgUnit === '__EMPTY__'` thì reset về `''` và ẩn option này).
  * Nêu rõ cơ chế ở hộp thoại khôi phục Khách hàng cho Admin khi `c.orgUnit === ''`: hoặc tải toàn bộ `user.options({})` và gắn listener lọc lại options của `fallbackPrimaryUserId` theo `orgUnit` được chọn trong DOM (tương tự cách `tasks.js:200` can thiệp `formEl`), hoặc chỉ cho phép chọn CBTD thuộc `orgUnit` vừa chọn.
  * Bổ sung gọi `fetchPage()` sau khi `customer.archive` / `task.archive` thành công.

### 6. Thứ tự ghi `Customers` trước `Tasks` và kiểm tra `curPrimary` trong `T.archive` (`40_Svc_Tasks.js`) - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `Lines 153-155` — `app/backend/src/40_Svc_Tasks.js` (`L263-307`)
* **Discrepancy Description**:
  * Hiện tại `T.archive` (`40_Svc_Tasks.js:263-269`) cập nhật `Customers.archived_at = ''` **trước** khi cập nhật `TaskAssignees` và `Tasks.archived_at = ''` (`L303`). Điều này ngược với nguyên tắc toàn vẹn ở G3/NFR (*ghi `Tasks`/`TaskAssignees` trước, mở khóa `Customers` sau cùng*).
  * Đồng thời, nếu client gọi `task.archive({ taskId, archived: false })` mà không truyền `p.primaryUserId`, `T.archive` hiện không kiểm tra xem `curPrimary` còn `active` hay đã bị vô hiệu hóa/chuyển đơn vị.
* **Rationale & Recommendation**:
  * Nêu rõ trong mục `40_Svc_Tasks.js` có đảo thứ tự ghi `TaskAssignees` + `Tasks` trước `Customers` trong `T.archive` hay không, và xác nhận `T.archive` có bắt buộc `curPrimary` phải `active` (hoặc yêu cầu truyền `p.primaryUserId` hợp lệ) khi khôi phục.

### 7. Thiếu hướng dẫn chạy `UPDATE_GOLDEN=1` và đường dẫn thư mục `app/` cho build/test - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`, `egm-style`
* **Affected Scope:** `Lines 150, 170-171` — `app/tests/characterization.test.js`, `app/tools/build.js`
* **Discrepancy Description**:
  * Các lệnh `node tools/build.js seed` và `node tools/build.js demo` cần chạy tại thư mục `app/` (hoặc `node app/tools/build.js ...`).
  * `app/tests/characterization.test.js:8` yêu cầu chạy `UPDATE_GOLDEN=1 node --test tests/characterization.test.js` (trong thư mục `app/`) để cập nhật `tests/golden/characterization.json` khi cố ý đổi hành vi (`BGD` bị chặn `task.archive` với `archived: false` và thêm `customer.restorePreview`).
  * Lưu ý thêm: `app/tools/build.js:42-49` (`buildSeed`) hiện gán `c.archived_at = ''` và `t.archived_at = ''` cho toàn bộ dữ liệu mẫu, nên ở chế độ Demo ban đầu tab `#/restore` sẽ trống nếu không tự lưu trữ trước (chỉ là lưu ý vận hành/test).
* **Rationale & Recommendation**:
  * Ghi rõ working directory `app/` cho các lệnh `node tools/build.js` và `npm test`, và bổ sung lệnh `UPDATE_GOLDEN=1 node --test tests/characterization.test.js` vào bước 4.

### 8. Ghi rõ phiên bản `sw.js` (`qlcv-v38`) và cập nhật bảng action trong `app/docs/API.md` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`, `egm-style`
* **Affected Scope:** `Lines 167, 174` — `app/frontend/sw.js` (`L9`), `app/docs/API.md` (`L48, L53, L58`)
* **Discrepancy Description**:
  * `app/frontend/sw.js:9` đang là `const VERSION = 'qlcv-v37';`, cần ghi rõ nâng lên `'qlcv-v38'`.
  * `app/docs/API.md:48, 58` hiện ghi `task.archive` dùng quyền `task.update` và `customer.archive` dùng quyền `customer.delete`. Khi cập nhật `API.md`, cần sửa cả hai dòng này để phản ánh quyền `data.restore` cho nhánh `archived: false`. (Riêng `L.audit` trong `app/frontend/js/ui.js:25,27` đã có sẵn `customer.restore` và `task.restore`, không cần sửa).
* **Rationale & Recommendation**:
  * Bổ sung chi tiết `qlcv-v37` → `qlcv-v38` ở mục `sw.js` và cập nhật dòng `task.archive` / `customer.archive` ở mục `API.md`.
