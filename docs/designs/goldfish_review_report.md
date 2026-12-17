# Goldfish Annotated Review Report

**Target:** `d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md` (`Lines 1-176`)
**Status:** resolved

## Prioritized Findings & AI Suggestions

### Issue 1: Chặn quyền `data.restore` ở luồng đọc danh sách lưu trữ (`C.list` / `T.list`), hợp đồng `customer.restorePreview` và quy tắc `archivedOnly` / `'__EMPTY__'` [`egm-design`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Blocker
* **Affected Scope:** [Lines 23, 50-53, 64-66, 87-89, 157-158](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L87-L89) (`Technical Plan §2.2`, `Detailed Implementation §2`)
* **Discrepancy Description:**
  1. Technical Plan chỉ khóa nhánh ghi bằng `data.restore` (`PER-16`), nhưng không chặn tham số đọc `archivedOnly: true` / `includeArchived` trong `customer.list` (`PER-06`) và `status: 'archived'` / `includeArchived` trong `task.list` (`PER-01`), khiến `BGD` và `CBTD` vẫn đọc được danh sách lưu trữ.
  2. Chưa định nghĩa schema từng phần tử `invalidTasks[]` trong `customer.restorePreview`.
  3. `42_Svc_Customers.js:30` đang lọc `!c.archived_at` khi `!includeArchived` (cần tách nhánh `archivedOnly` trước); và `P.filterCustomersByUnit` chưa xử lý sentinel `'__EMPTY__'`.
* **Rationale:** Cần bịt lỗ hổng đọc dữ liệu lưu trữ ở Backend và chốt rõ DTO `restorePreview` cùng bộ lọc `C.list` trước khi lập trình.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Phát hiện chính xác theo mã nguồn `42_Svc_Customers.js:30`, `40_Svc_Tasks.js:24-29` và `21_Access.js:193-200`.
* ***Proposed Edit:***
  * Location: `Technical Plan §2.2-2.3` & `Detailed Implementation §2` (`42_Svc_Customers.js`, `40_Svc_Tasks.js`)
  * Change: Bổ sung `P.require(ctx, 'data.restore')` khi `U.bool(p.archivedOnly) || U.bool(p.includeArchived)` trong `C.list` và khi `p.status === 'archived' || U.bool(p.includeArchived)` trong `T.list`; tách nhánh `if (U.bool(p.archivedOnly))` trong `C.list`; quy định `ctx.role === 'Admin' && p.orgUnit === '__EMPTY__'` lọc `!c.org_unit`; chốt DTO `customer.restorePreview`: `{ customerId, orgUnit, openCount, completedCount, invalidTasks: [{ taskId, taskCode, title, reason, primaryUserId, primaryName }] }`.

---

### Issue 2: Sót đồng bộ `data.restore` ở `tasks.js:252`, sót nút Khôi phục cũ ở `customers.js:95-101`, và trùng lặp `restoreTask` [`egm-zoom-out`, `egm-codebase-details`, `egm-implementation-readiness`] - Severity: Blocker
* **Affected Scope:** [Lines 31, 108-112, 162-167](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L162-L167) (`Non-Goals NG2`, `Detailed Implementation §3`)
* **Discrepancy Description:**
  1. `app/frontend/js/views/tasks.js:252` (`applyTask`) vẫn gán `d.can.restore = !!nextTask.archived && app.can('task.update');`, khiến `BGD` thấy nút Khôi phục ngay sau khi lưu trữ công việc mà không reload trang.
  2. `app/frontend/js/views/customers.js:95-101` (`customerDetailView`) vẫn còn nút `Khôi phục` kiểm tra `customer.delete` và gọi thẳng mà không qua `restorePreview` / `fallbackPrimaryUserId`, mâu thuẫn với **NG2**.
  3. `tasks.js` (`restoreTask`, lines 475-500) đã có hộp thoại chọn `primaryUserId` / `collaboratorUserId`, nên tách sang `views/shared.js` thay vì viết lại trong `views/restore.js`.
* **Rationale:** Tránh lọt UI cho `BGD`, đảm bảo mọi thao tác khôi phục Khách hàng đi qua `#/restore` và tái sử dụng code.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Đối chiếu trực tiếp với `tasks.js:252,475-500` và `customers.js:95-101`.
* ***Proposed Edit:***
  * Location: `Detailed Implementation §3`
  * Change: Sửa `tasks.js:252` thành `d.can.restore = !!nextTask.archived && app.can('data.restore');`; gỡ nhánh `if (c.archived)` (nút Khôi phục) tại `customers.js:95-101`; tách `restoreTask` từ `tasks.js` sang `views/shared.js` để dùng chung cho `views/restore.js`.

---

### Issue 3: Ràng buộc đơn vị cho `Admin` & `KSV`, validation `p.orgUnit`, `collaborator` trùng vai, và phạm vi Khách hàng trong `T.archive` [`egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Blocker
* **Affected Scope:** [Lines 25, 45-48, 89-98, 153-159](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L153-L159) (`G3`, `CUJ 2`, `Technical Plan §2.2-2.3`, `Detailed Implementation §2`)
* **Discrepancy Description:**
  1. `P.assertUserInUnitScope` (`21_Access.js:127-132`) bỏ qua kiểm tra khi người gọi là `Admin`, nên Admin khôi phục KH ở `PGD 01` vẫn có thể chọn `fallbackPrimaryUserId` ở `PGD 02`.
  2. Chưa quy định rõ validation `p.orgUnit` khi `!c.org_unit` (`U.oneOf(p.orgUnit, E.orgUnits)` cho Admin; KSV truyền `p.orgUnit` thì bỏ qua/chặn).
  3. Khi gán `fallbackPrimaryUserId`, nếu người đó đang là `collaborator` active trên task thì chưa nêu việc `deactivate` vai trò `collaborator` để tránh trùng 2 vai trò trên 1 task.
  4. Trong `T.archive` (`40_Svc_Tasks.js`), `P.taskOrFail` có thể hợp lệ qua `collaborator` chéo đơn vị, cần kiểm tra `P.canSeeCustomer(ctx, task.customer_id)` trước khi tự động khôi phục Khách hàng đi kèm.
* **Rationale:** Ngăn chặn giao việc chéo đơn vị cho Admin, trùng vai trò `TaskAssignees`, và KSV mở khóa nhầm Khách hàng đơn vị khác.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Chính xác theo `21_Access.js:127-132` và `40_Svc_Tasks.js:203`.
* ***Proposed Edit:***
  * Location: `Technical Plan §2.2-2.3` & `Detailed Implementation §2`
  * Change: Chốt `targetUnit` (`KSV`: `c.org_unit || ctx.user.org_unit`; `Admin`: `p.orgUnit !== undefined ? p.orgUnit : c.org_unit`) và bắt buộc `P.sameUnit(fallbackUser.org_unit, targetUnit)` cho cả Admin lẫn KSV; validate `p.orgUnit` qua `U.oneOf(p.orgUnit, E.orgUnits)` khi Admin bổ sung cho KH rỗng đơn vị; deactivate cả `primary` và `a.user_id === fallbackUser.user_id` trong vòng lặp chuyển giao; kiểm tra `P.canSeeCustomer` trước khi `T.archive` khôi phục `cust`.

---

### Issue 4: Cơ chế idempotency theo `requestId` (`Q.Audit.has`) và key theo từng `task_id` trong `C.restore` [`egm-design`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Blocker
* **Affected Scope:** [Lines 90-95, 119, 159](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L159) (`Technical Plan §2.2`, `NFR`, `Detailed Implementation §2`)
* **Discrepancy Description:**
  1. Hàm khôi phục Khách hàng chưa kiểm tra `Q.Audit.has` ở đầu hàm để chặn retry trùng lặp sau timeout.
  2. `Q.Audit.log` bỏ qua nếu trùng `request_or_event_key`, nên trong vòng lặp khôi phục nhiều task phải ghép `t.task_id` vào key.
  3. `Q.Assignments.addAssignment` đã tự gửi `Q.Notify.send(..., 'task_assigned', ...)`, không gọi thêm `Q.Notify.send` rời.
* **Rationale:** Đảm bảo an toàn retry theo `requestId` và ghi đủ AuditLogs/Notifications đúng chuẩn hệ thống.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Đối chiếu trực tiếp với `24_Activity.js:30-31` và `25_Assignments.js:47-50`.
* ***Proposed Edit:***
  * Location: `Detailed Implementation §2`
  * Change: Bổ sung kiểm tra `Q.Audit.has('evt-customer.restore-' + meta.requestId)` ở đầu hàm; quy định key từng task `'evt-customer.restore-task-' + t.task_id + '-' + meta.requestId` và `'evt-customer.restore-transfer-' + t.task_id + '-' + meta.requestId`; ghi rõ dùng `Q.Assignments.addAssignment` để sinh thông báo in-app `task_assigned`.

---

### Issue 5: Tách action `customer.restore` riêng khỏi `customer.archive` [`egm-inventive-catalyst`, `egm-zoom-out`] - Severity: Major
* **Affected Scope:** [Lines 74, 90-101, 156-160](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L90-L101) (`Technical Plan §2.2-2.4`, `90_Router.js`)
* **Discrepancy Description:** Gộp `customer.delete` và `data.restore` vào chung `customer.archive` buộc `90_Router.js` phải mở rộng `tables` khóa thêm `TaskAssignees` và `Notifications` cho mọi lần lưu trữ thông thường.
* **Rationale:** Tách `customer.restore` giúp sạch quyền, sạch khóa bảng `tables` và chuẩn hóa đường dẫn ghi riêng.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Đúng nguyên tắc phân tách trách nhiệm ở `90_Router.js` (`customer.archive` giữ gọn cho lưu trữ).
* ***Proposed Edit:***
  * Location: `Technical Plan §1, §2.2, §2.4` & `Detailed Implementation §2-3, §5`
  * Change: Tách action `'customer.restore': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'AuditLogs'], fn: Q.CustomerService.restore }` trong `90_Router.js` và `42_Svc_Customers.js`; giữ `customer.archive` chỉ cho thao tác lưu trữ (`customer.delete`).

---

### Issue 6: Tối ưu `customer.restorePreview` (dùng `archivedTaskCount`) và bỏ gọi thừa `workingSet.markStale()` [`egm-inventive-catalyst`, `egm-zoom-out`] - Severity: Major
* **Affected Scope:** [Lines 68-79, 110-112, 164-165](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L110-L112) (`Technical Plan §1, §3.2`, `Detailed Implementation §3`)
* **Discrepancy Description:**
  1. `main.js` đã gắn `api.onWrite(() => workingSet.markStale())` nên không cần gọi thủ công `workingSet.markStale()` trong `restore.js`.
  2. Trả kèm `archivedTaskCount` trong `customer.list` khi `archivedOnly: true` để bỏ qua bước gọi `customer.restorePreview` khi `archivedTaskCount === 0` (tiết kiệm 1-3s mỗi lần bấm).
* **Rationale:** Giảm độ trễ thao tác cho người dùng và loại bỏ code thừa ở Frontend.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Đúng với cơ chế `api.onWrite` của `main.js` và giúp UI phản hồi tức thì với khách hàng không có công việc lưu trữ.
* ***Proposed Edit:***
  * Location: `Technical Plan §1, §3.2` & `Detailed Implementation §2-3`
  * Change: Bỏ `workingSet.markStale()` khỏi `restore.js`; bổ sung `archivedTaskCount` vào item trả về của `C.list` khi `archivedOnly: true` và chỉ gọi `customer.restorePreview` khi `archivedTaskCount > 0`.

---

### Issue 7: Thứ tự ghi `Tasks` trước `Customers` và kiểm tra `curPrimary` trong `T.archive` (`40_Svc_Tasks.js`) [`egm-design`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Major
* **Affected Scope:** [Lines 96-101, 153-155, 160](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L153-L155) (`40_Svc_Tasks.js:263-307`, `90_Router.js`)
* **Discrepancy Description:**
  1. `T.archive` hiện đang cập nhật `Customers.archived_at = ''` trước khi cập nhật `TaskAssignees` và `Tasks.archived_at = ''`.
  2. Nếu không truyền `p.primaryUserId`, `T.archive` chưa kiểm tra `curPrimary` còn `active` hay đã nghỉ việc.
  3. Cần thêm `'Notifications'` vào `tables` của `task.archive` trong `90_Router.js` nếu `T.archive` gọi `Q.Assignments.addAssignment`.
* **Rationale:** Đồng bộ thứ tự ghi an toàn `Tasks` → `Customers` và tránh khôi phục công việc mồ côi ở Tab 2.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Đối chiếu trực tiếp với `40_Svc_Tasks.js:263-307`.
* ***Proposed Edit:***
  * Location: `Detailed Implementation §2` (`40_Svc_Tasks.js`, `90_Router.js`)
  * Change: Đảo thứ tự ghi `TaskAssignees` + `Tasks` trước `Customers` trong `T.archive`; bắt buộc `curPrimary` phải `active` nếu không truyền `p.primaryUserId`; thêm `'Notifications'` vào `tables` của `task.archive` trong `90_Router.js`.

---

### Issue 8: Chi tiết tương tác Frontend trên `restore.js` (`'__EMPTY__'` ở tab Công việc, dynamic `fallbackPrimaryUserId`, gọi `fetchPage()`) [`egm-design`, `egm-implementation-readiness`, `egm-codebase-details`] - Severity: Major
* **Affected Scope:** [Lines 109-112, 163-165](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L163-L165) (`restore.js`, `form-dialog.js`)
* **Discrepancy Description:**
  1. Option `'__EMPTY__'` chỉ hợp lệ cho Khách hàng; nếu truyền sang `task.list` sẽ luôn trả 0 dòng.
  2. Khi Admin chọn `orgUnit` trong `FormDialog` cho KH rỗng đơn vị, `<select>` `fallbackPrimaryUserId` cần được lọc lại theo `orgUnit` mới chọn qua DOM listener.
  3. Cần gọi `fetchPage()` sau khi khôi phục thành công để làm mới danh sách hiện tại.
* **Rationale:** Tránh lỗi lọc rỗng ở tab Công việc và đảm bảo UX chọn đúng CBTD theo đơn vị mới gắn.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Chính xác theo `40_Svc_Tasks.js:32-35` và `tasks.js:200`.
* ***Proposed Edit:***
  * Location: `Detailed Implementation §3` (`restore.js`)
  * Change: Chỉ hiện option `'__EMPTY__'` ở tab Khách hàng (reset về `''` khi chuyển sang tab Công việc); tải `user.options({})` và gắn listener lọc lại options của `fallbackPrimaryUserId` theo `orgUnit` được chọn trong `FormDialog`; gọi `fetchPage()` sau khi khôi phục thành công.

---

### Issue 9: Bổ sung Tiêu chí nghiệm thu, làm rõ thuật ngữ/ngữ cảnh và hướng dẫn `app/` + `UPDATE_GOLDEN=1` [`egm-comprehension`, `egm-structural`, `egm-codebase-details`] - Severity: Major
* **Affected Scope:** [Lines 11-27, 45-48, 66, 119, 150, 170-171](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L170-L171)
* **Discrepancy Description:** Thiếu bảng Tiêu chí nghiệm thu cho G1–G4; chưa giải thích ngắn các từ viết tắt (`KSV`, `CBTD`, `BGD`, `PGD`) ở lần đầu, `status: 'archived'` là pseudo-status lọc `!!t.archived_at`, nguồn sinh `requestId`, và thiếu thư mục `app/` + lệnh `UPDATE_GOLDEN=1 node --test tests/characterization.test.js`.
* **Rationale:** Giúp kỹ sư triển khai và người đọc mới nắm trọn ngữ cảnh, chạy đúng lệnh build/test ngay lần đầu.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Đúng với `app/tests/characterization.test.js:8` và tiêu chuẩn tự chứa tài liệu.
* ***Proposed Edit:***
  * Location: `Overview/Goals`, `Technical Plan §2.3`, `NFR`, `Detailed Implementation §1, §4`
  * Change: Mở ngoặc giải nghĩa `KSV`, `CBTD`, `BGD`, `PGD` ở lần đầu; thêm ghi chú 1 dòng về `status: 'archived'` và `requestId`; bổ sung danh sách Tiêu chí nghiệm thu ngắn cho `G1–G4`; ghi rõ thư mục `app/` và lệnh `UPDATE_GOLDEN=1 node --test tests/characterization.test.js`.

---

### Issue 10: Bổ sung quy tắc phát hiện trạng thái nửa vời vào `IntegrityService.reconcile` [`egm-inventive-catalyst`] - Severity: Major
* **Affected Scope:** [Lines 25, 119](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L119) (`G3`, `NFR`)
* **Discrepancy Description:** Đề xuất mở rộng `IntegrityService.reconcile` để dọn trạng thái `Tasks` đã mở nhưng `Customers` vẫn `archived`.
* **Rationale:** Giữ phạm vi gọn theo YAGNI.
* ***AI Suggestion:*** CONTEST
* ***Justification:*** Theo Stage 8 (`egm-zoom-out` #4), thứ tự ghi `Tasks` → `Customers` kết hợp `Q.Audit.has` cho phép chạy lại an toàn theo `requestId`; chưa cần mở rộng `IntegrityService.reconcile` trong phạm vi tính năng này.
* ***Proposed Edit:***
  * Location: N/A
  * Change: Không sửa đổi.

---

### Issue 11: Nâng `sw.js` lên `qlcv-v38`, cập nhật `app/docs/API.md`, sửa `Alternative B` và thống nhất tên biến [`egm-codebase-details`, `egm-structural`, `egm-style`] - Severity: Nit
* **Affected Scope:** [Lines 131-134, 167, 174](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L167) (`sw.js`, `API.md`, `Alternative B`)
* **Discrepancy Description:** `sw.js:9` đang là `qlcv-v37` cần ghi rõ lên `qlcv-v38`; `API.md:48,58` cần cập nhật dòng `task.archive` & `customer.restore`; `Alternative B` nên sửa lý do không dùng `customer.maintain` thành sai ngữ nghĩa (vì `ROL-BGD` không có `PER-07`); thống nhất `org_unit` (DB) vs `orgUnit` (API/UI) và `p.archived`.
* **Rationale:** Sửa nhanh giúp tài liệu khớp 100% với mã nguồn thực tế.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:*** Chính xác theo `app/frontend/sw.js:9`, `app/docs/API.md:48,58` và `RolePermissions.csv`.
* ***Proposed Edit:***
  * Location: `Alternative B`, `Detailed Implementation §3, §5`
  * Change: Ghi rõ `qlcv-v37` → `qlcv-v38`; cập nhật `API.md` cho `task.archive` (`data.restore` khi `archived: false`) và `customer.restore`; sửa lý do `Alternative B`; chuẩn hóa `org_unit` vs `orgUnit`.

---

### Issue 12: Trùng lặp chi tiết giữa `Technical Plan` và `Detailed Implementation` / `archivedMode` [`egm-zoom-out`] - Severity: Nit
* **Affected Scope:** [Lines 82-115, 143-175](d:\QLCV_LH_Code\QLCV_GG\docs\designs\restore_data_screen.md#L82-L115)
* **Discrepancy Description:** Có thể gộp bớt chi tiết lặp và thay `archivedOnly` bằng `archivedMode`.
* **Rationale:** Giữ nguyên cấu trúc 2 phần và `archivedOnly` để đảm bảo tương thích ngược và rõ đường dẫn triển khai.
* ***AI Suggestion:*** DECLINE
* ***Justification:*** Không ảnh hưởng đến tính đúng đắn hay khả năng triển khai.
* ***Proposed Edit:***
  * Location: N/A
  * Change: Bỏ qua.
