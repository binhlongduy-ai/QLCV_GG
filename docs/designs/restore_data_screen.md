# Màn hình Khôi phục dữ liệu (Khách hàng & Công việc đã lưu trữ)

*   **Author:** binhlongduy-ai (Nguyễn Bình)
*   **Status:** Reviewed
*   **Date:** 2026-12-17

--------------------------------------------------------------------------------

## Overview

Xây dựng màn hình riêng **Khôi phục dữ liệu** (`#/restore`) chỉ hiển thị cho **KSV (Kiểm soát viên)** (phạm vi đơn vị mình quản lý) và **Admin (Quản trị viên)** (đa đơn vị, có bộ lọc theo `orgUnit`), ẩn khỏi thanh điều hướng và chặn ở Backend đối với **BGD (Ban Giám đốc)** và **CBTD (Cán bộ tín dụng)**.

Màn hình hỗ trợ thao tác khôi phục đơn lẻ từng **Khách hàng đã lưu trữ** (tự động khôi phục kèm toàn bộ Công việc đã lưu trữ của khách hàng đó, xử lý an toàn trường hợp CBTD cũ đã nghỉ/chuyển đơn vị) và khôi phục đơn lẻ từng **Công việc đã lưu trữ** (tự động khôi phục Khách hàng nếu đang lưu trữ). Kiến trúc tổng thể tham chiếu [ARCHITECTURE.md](../../app/docs/ARCHITECTURE.md).

## The Problem

1. **Lỗ hổng phân quyền khôi phục Công việc:** `Q.TaskService.archive` (`40_Svc_Tasks.js`) đang kiểm tra quyền `task.update` (`PER-03`). Do `ROL-BGD` được cấp `PER-03` trong `RolePermissions`, Ban Giám đốc hiện tại vẫn thấy nút khôi phục và gọi được API khôi phục công việc, trái với yêu cầu nghiệp vụ.
2. **Thiếu luồng khôi phục Khách hàng cho KSV và thiếu kiểm tra phạm vi đơn vị:** `Q.CustomerService.archive` (`42_Svc_Customers.js`) đang khóa bằng `customer.delete` (chỉ Admin) và gọi `Q.Repo.customers.find` thay vì `P.customerOrFail`, chưa hỗ trợ KSV khôi phục trong đơn vị mình và chưa tự động khôi phục các công việc đã lưu trữ đi kèm.
3. **Chưa có màn hình tập trung cho dữ liệu lưu trữ:** Giao diện Khách hàng (`customers.js`) chưa có luồng xem/khôi phục bản ghi đã lưu trữ, trong khi việc khôi phục Khách hàng và Công việc cần tách thành một màn hình riêng dành riêng cho `KSV` và `Admin`, có kiểm tra CBTD cũ bị `inactive`/chuyển phòng để tránh tạo công việc mồ côi.

## Goals

*   **G1 — Phân quyền chặt theo `data.restore` (`PER-16`):** Tạo quyền mới `data.restore` chỉ cấp cho `Admin` (đa đơn vị) và `KSV` (trong `org_unit` của mình qua `P.customerOrFail` / `P.taskOrFail`); `BGD` và `CBTD` bị chặn tuyệt đối (`FORBIDDEN`) ở cả UI lẫn API đọc danh sách lưu trữ (`customer.list` với `archivedOnly`/`includeArchived`, `task.list` với `status: 'archived'`/`includeArchived`) và API khôi phục (`customer.restore`, `task.archive` với `archived: false`).
*   **G2 — Màn hình riêng `#/restore`:** Tách một màn hình độc lập gồm 2 tab (*Khách hàng đã lưu trữ* và *Công việc đã lưu trữ*), có ô tìm kiếm và bộ lọc `Đơn vị` (chỉ Admin mới chọn được nhiều đơn vị; KSV chỉ thấy đơn vị mình).
*   **G3 — Khôi phục Khách hàng kèm Công việc an toàn:** Khi khôi phục đơn lẻ 1 Khách hàng, tự động khôi phục toàn bộ Công việc đã lưu trữ của khách hàng đó (gồm cả việc `completed` giữ nguyên trạng thái hoàn thành). Nếu có việc đang mở gắn với CBTD cũ đã `inactive` hoặc chuyển đơn vị, yêu cầu chọn 1 `fallbackPrimaryUserId` cùng đơn vị. Ghi `Tasks`/`TaskAssignees` trước, mở khóa `Customers` sau cùng.
*   **G4 — Đồng bộ Working Set & Quota Mail:** Dữ liệu lưu trữ truy vấn trực tiếp từ Server (`archivedOnly: true`); sau khi khôi phục, Working Set tự đánh dấu stale qua `api.onWrite` (`meta.dataVer` đổi) và **không** tự động đẩy email hàng loạt vào `EmailOutbox`.

### Tiêu chí nghiệm thu (Acceptance Criteria)
*   `BGD` và `CBTD` nhận `FORBIDDEN` khi gọi `customer.restore`, `task.archive({ archived: false })`, `customer.restorePreview`, `customer.list({ archivedOnly: true })` hoặc `task.list({ status: 'archived' })`, đồng thời không thấy menu `#/restore` hay nút Khôi phục trên `tasks.js` (kể cả ngay sau `applyTask`).
*   `KSV` chỉ xem và khôi phục được Khách hàng/Công việc thuộc `org_unit` của mình (kể cả khi `task.archive` tự khôi phục Khách hàng đi kèm); ngoài đơn vị trả `NOT_FOUND`.
*   `Admin` lọc được cả `"Chưa gắn đơn vị"` (`__EMPTY__`) ở tab Khách hàng, gán được `org_unit` và `fallbackPrimaryUserId` đúng đơn vị mục tiêu khi khôi phục.
*   Khôi phục Khách hàng ghi `TaskAssignees`/`Tasks` trước `Customers`, không sinh bản ghi `EmailOutbox`, không tạo 2 vai trò trùng cho cùng 1 người, và idempotent khi retry cùng `requestId`.

## Non-Goals

*   **NG1:** Không hỗ trợ chọn nhiều dòng để khôi phục hàng loạt (bulk multi-select).
*   **NG2:** Không giữ nút/bộ lọc khôi phục Khách hàng ở màn hình `Khách hàng` chính (`customers.js`).
*   **NG3:** Không thay đổi quyền lưu trữ/xóa mềm (`customer.archive` với `archived: true` vẫn giữ nguyên yêu cầu quyền `customer.delete` của Admin).

## Open Questions

*   Không còn câu hỏi mở; toàn bộ 3 quyết định nghiệp vụ (bỏ quyền khôi phục khỏi `BGD`, xử lý CBTD cũ nghỉ việc qua `fallbackPrimaryUserId`, khôi phục cả việc `completed` theo thứ tự `Tasks` → `Customers`) đã được chốt trong [concepts_brief_restore.md](./concepts_brief_restore.md).

## Critical User Journeys (CUJs)

### CUJ 1: KSV / Admin khôi phục một Khách hàng đã lưu trữ kèm Công việc
*   **Given**: Người dùng đăng nhập bằng tài khoản `KSV` (thuộc `PGD 02` — Phòng giao dịch số 02) hoặc `Admin`; có Khách hàng `CUS-010` đang ở trạng thái `archived`.
*   **When**: Người dùng vào menu **Khôi phục dữ liệu** (`#/restore`), chọn tab **Khách hàng đã lưu trữ**, tìm `CUS-010` (Admin có thể lọc theo `Đơn vị`, gồm cả `"Chưa gắn đơn vị"`), bấm **Khôi phục**. Nếu `archivedTaskCount > 0`, hộp thoại gọi `customer.restorePreview` hiển thị số công việc sẽ được khôi phục kèm (`X việc mở, Y việc đã hoàn thành`); nếu có việc mở gắn với CBTD đã `inactive`/khác đơn vị, người dùng chọn một CBTD thay thế cùng đơn vị và xác nhận.
*   **Then**: Hệ thống gọi `customer.restore`, cập nhật `Tasks` (và `TaskAssignees` nếu chuyển giao) trước, sau đó xóa `archived_at` của `Customers`, ghi `AuditLogs` (`customer.restore`, `task.restore`, `task.transfer` nếu có), cập nhật `meta.dataVer` để Working Set tự làm mới, và `CUS-010` biến mất khỏi danh sách lưu trữ.

### CUJ 2: KSV / Admin khôi phục một Công việc đã lưu trữ
*   **Given**: Người dùng (`KSV` hoặc `Admin`) đang ở tab **Công việc đã lưu trữ** trên `#/restore`.
*   **When**: Người dùng bấm **Khôi phục** ở một công việc, xác nhận hoặc chọn lại `primaryUserId` / `collaboratorUserId` trong phạm vi đơn vị.
*   **Then**: Backend kiểm tra quyền `data.restore`, `P.taskOrFail`, và `P.canSeeCustomer` trước khi khôi phục Khách hàng đi kèm (nếu Khách hàng đang lưu trữ), ghi `TaskAssignees`/`Tasks` trước `Customers`, ghi `AuditLogs` và công việc xuất hiện lại ở danh sách `Công việc`. Nếu `KSV` cố gọi API khôi phục Khách hàng/Công việc ngoài đơn vị mình → Backend trả `NOT_FOUND`.

### CUJ 3: BGD / CBTD truy cập chức năng khôi phục
*   **Given**: Người dùng đăng nhập với vai trò `BGD` hoặc `CBTD`.
*   **When**: Xem thanh điều hướng, mở `#/restore` trực tiếp qua URL, mở chi tiết công việc đã lưu trữ, hoặc gọi trực tiếp API `customer.list({ archivedOnly: true })` / `task.list({ status: 'archived' })` / `customer.restore` / `task.archive({ archived: false })`.
*   **Then**: Menu không hiển thị `Khôi phục dữ liệu`; truy cập `#/restore` hiển thị thông báo từ chối quyền; nút `Khôi phục` không xuất hiện trên Chi tiết công việc; tất cả API đọc/khôi phục dữ liệu lưu trữ trả lỗi `FORBIDDEN`.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Luồng khôi phục Khách hàng kèm Công việc

```text
KSV / Admin (#/restore)
  │
  ├─► 1. GET danh sách lưu trữ (Server-side, không qua working-set.js)
  │      - Tab Khách hàng: customer.list({ archivedOnly: true, orgUnit, q, page })
  │      - Tab Công việc : task.list({ status: 'archived', orgUnit, q, page })
  │
  ├─► 2. Bấm "Khôi phục" trên 1 Khách hàng
  │      ├─ Nếu archivedTaskCount === 0 -> mở confirmDialog ngay (bỏ qua preview)
  │      └─ Nếu archivedTaskCount > 0   -> gọi customer.restorePreview({ customerId })
  │            ├─ Trả về: customerId, orgUnit, openCount, completedCount, invalidTasks[]
  │            └─ Nếu invalidTasks.length > 0 -> hiện dropdown chọn fallbackPrimaryUserId
  │
  └─► 3. Xác nhận khôi phục
         └─► POST customer.restore({ customerId, fallbackPrimaryUserId, orgUnit })
               ├─ Kiểm tra quyền: P.require(ctx, 'data.restore') + P.customerOrFail + Q.Audit.has
               ├─ Bước A: Cập nhật TaskAssignees (nếu chuyển giao) & Tasks.archived_at = ''
               ├─ Bước B: Cập nhật Customers.archived_at = '' (sau cùng)
               ├─ Bước C: Ghi AuditLogs & Notifications (KHÔNG đẩy EmailOutbox)
               └─ Client nhận response -> cache.clear() + fetchPage() (api.onWrite tự markStale)
```

### 2. Thay đổi phía Backend & Dữ liệu phân quyền

1. **Quyền mới `data.restore` (`PER-16`):**
   * Bổ sung `PER-16` (`data.restore`) vào `data/appsheet-synthetic/Permissions.csv` và gán cho `ROL-ADMIN`, `ROL-KSV` trong `RolePermissions.csv` (chạy `node tools/build.js seed` trong `app/` để cập nhật `96_Seed.js`).
   * Tuyệt đối không cấp `PER-16` cho `ROL-BGD` và `ROL-CBTD`.
2. **Mở rộng `Q.CustomerService` (`42_Svc_Customers.js`):**
   * **`C.list`:** Khi `U.bool(p.archivedOnly)` hoặc `U.bool(p.includeArchived)`, bắt buộc `P.require(ctx, 'data.restore')`. Tách nhánh `if (U.bool(p.archivedOnly))` (chỉ lấy `!!c.archived_at`, trả kèm `archivedTaskCount` cho 20 dòng/trang); khi `ctx.role === 'Admin' && p.orgUnit === '__EMPTY__'`, lọc thuần `!c.org_unit`.
   * **`C.restorePreview(ctx, p)`:** Yêu cầu `data.restore` + `P.customerOrFail(ctx, p.customerId)`. Duyệt `Q.Repo.tasks.byCustomer(c.customer_id)` lấy các task đang lưu trữ (`!!t.archived_at`), đếm `openCount` và `completedCount`. Với các task đang mở (`D.Task.isOpen(t)`), kiểm tra `primary` assignment: nếu thiếu `primary`, `primary` bị `inactive`, hoặc `primary.org_unit` khác đơn vị mục tiêu, đưa vào `invalidTasks[]` (`{ taskId, taskCode, title, reason, primaryUserId, primaryName }`).
   * **`C.restore(ctx, p, meta)` (tách riêng khỏi `C.archive`):**
     * Yêu cầu `P.require(ctx, 'data.restore')` và `var c = P.customerOrFail(ctx, p.customerId)`; kiểm tra idempotency `Q.Audit.has('evt-customer.restore-' + meta.requestId)` ở đầu hàm.
     * `C.archive` giữ nguyên chỉ cho thao tác lưu trữ (`archived: true`, quyền `customer.delete`).
     * Xác định `targetUnit`: với KSV là `c.org_unit || ctx.user.org_unit`; với Admin là `p.orgUnit !== undefined ? p.orgUnit : c.org_unit` (chỉ Admin được truyền `p.orgUnit` khi `!c.org_unit`, validate qua `U.oneOf(p.orgUnit, E.orgUnits)`; KSV truyền `p.orgUnit` bị bỏ qua/chặn). Nếu có `invalidTasks`, bắt buộc có `p.fallbackPrimaryUserId` hợp lệ (`Q.Assignments.assigneeOrFail` + kiểm tra `P.sameUnit(fallbackUser.org_unit, targetUnit)` cho cả Admin lẫn KSV).
     * Ghi `TaskAssignees` + `Tasks` (`archived_at: ''`) **trước** (giữ nguyên `status`, `completed_at`, `approved_progress`; trong vòng chuyển giao, deactivate cả `assignment_role === 'primary'` lẫn `a.user_id === fallbackUser.user_id` để tránh trùng vai `collaborator`, đồng thời deactivate `collaborator` nếu `inactive` hoặc sai scope), rồi mới cập nhật `Customers.archived_at = ''` (và `org_unit` nếu Admin bổ sung) **sau cùng**.
     * Ghi `AuditLogs` với key riêng từng task (`evt-customer.restore-task-<taskId>-<requestId>`, `evt-customer.restore-transfer-<taskId>-<requestId>`) và dùng `Q.Assignments.addAssignment` để sinh thông báo in-app `task_assigned` chuẩn; không ghi `EmailOutbox`.
3. **Siết quyền & phạm vi khôi phục Công việc (`40_Svc_Tasks.js`):**
   * Trong `T.list`: khi `p.status === 'archived'` (pseudo-status lọc `!!t.archived_at`) hoặc `U.bool(p.includeArchived)`, bắt buộc `P.require(ctx, 'data.restore')`.
   * Trong `T.archive`: nhánh `p.archived === false` đổi sang `P.require(ctx, 'data.restore')`, kiểm tra `P.canSeeCustomer(ctx, task.customer_id)` trước khi khôi phục Khách hàng đi kèm, kiểm tra `curPrimary` còn `active` nếu không truyền `p.primaryUserId`, và đảo thứ tự ghi `TaskAssignees` + `Tasks` **trước** `Customers`.
   * Trong `T.get`: đổi `can.restore` thành `!!t.archived_at && P.has(ctx, 'data.restore')`.
4. **Cập nhật Router (`90_Router.js`):**
   * Thêm `'customer.restorePreview': { fn: Q.CustomerService.restorePreview }` và `'customer.restore': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'AuditLogs'], fn: Q.CustomerService.restore }` (giữ `customer.archive` gọn cho thao tác lưu trữ).
   * Bổ sung `'Notifications'` vào `tables` của `'task.archive'` để khóa ghi đầy đủ khi chuyển giao người phụ trách.

### 3. Thay đổi phía Frontend (`app/frontend/`)

1. **Điều hướng & Phân quyền (`js/main.js`):**
   * Thêm mục `NAV`: `{ key: 'restore', label: 'Khôi phục dữ liệu', hash: '#/restore', perm: 'data.restore' }` (hiển thị với KSV/Admin, ẩn với BGD/CBTD).
   * Thêm route `^restore$` nạp `restoreView` từ `./views/restore.js`.
2. **Màn hình mới `js/views/restore.js` & đồng bộ màn hình liên quan:**
   * Thanh lọc: ô tìm kiếm (debounce 300ms) và dropdown `Đơn vị` (chỉ hiện với Admin; tùy chọn `"Chưa gắn đơn vị" = '__EMPTY__'` chỉ hiển thị ở tab Khách hàng và tự reset về `''` khi chuyển sang tab Công việc).
   * Hai tab độc lập (gọi trực tiếp Server qua `api.callSWR`, không qua `working-set.js`; `api.onWrite` ở `main.js` đã tự động gọi `workingSet.markStale()`):
     * **Tab Khách hàng đã lưu trữ:** Bấm `Khôi phục` → nếu `archivedTaskCount > 0` gọi `customer.restorePreview` → mở `formDialog` / `confirmDialog` (khi Admin chọn `orgUnit` cho KH rỗng đơn vị, gắn listener lọc lại options `fallbackPrimaryUserId` từ `user.options({})` theo `orgUnit` đã chọn) → gọi `customer.restore` → `cache.clear()` + `fetchPage()`.
     * **Tab Công việc đã lưu trữ:** Bấm `Khôi phục` → gọi lại hàm `restoreTask` dùng chung được tách sang `views/shared.js` → `cache.clear()` + `fetchPage()`.
   * Đồng bộ `tasks.js:252` (`applyTask`: `d.can.restore = !!nextTask.archived && app.can('data.restore')`) và gỡ nhánh `if (c.archived)` (nút Khôi phục cũ) ở `customers.js:95-101` theo **NG2**.
3. **Service Worker (`sw.js`):**
   * Thêm `'js/views/restore.js'` vào `SHELL` và tăng `VERSION` từ `'qlcv-v37'` lên `'qlcv-v38'`.

### 4. Yêu cầu phi chức năng (Non-Functional Requirements)

*   **Bảo mật & Kiểm soát truy cập:** Toàn bộ kiểm tra `data.restore` và `org_unit` thực hiện tại Backend; UI chỉ ẩn menu để cải thiện trải nghiệm.
*   **Tính toàn vẹn khi lỗi giữa chừng:** Ghi `Tasks` trước và `Customers` sau cùng đảm bảo nếu gặp giới hạn thời gian/khóa của GAS giữa chừng, Khách hàng vẫn còn trong danh sách lưu trữ để chạy lại an toàn (idempotent theo `requestId` do `api.js` sinh tự động cho mỗi request ghi và đối chiếu qua `Q.Audit.has`).
*   **Triển khai dữ liệu Live:** Khi phát hành bản này lên Live, bắt buộc thêm `PER-16` (`data.restore`) vào tab `Permissions` và 2 dòng quyền tương ứng (`ROL-ADMIN`, `ROL-KSV`) vào tab `RolePermissions` trên Google Sheet thật.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Đặt bộ lọc "Đã lưu trữ" và nút Khôi phục ngay trong `customers.js` và `tasks.js`
*   **Pros**: Không cần tạo route `#/restore` và tệp `views/restore.js` mới; tận dụng bộ lọc sẵn có của `customers.js`.
*   **Cons**: Phân tán thao tác khôi phục ở nhiều màn hình khác nhau; không tạo được một khu vực kiểm soát riêng biệt cho KSV và Admin.
*   **Reason for Rejection**: Rejected by author: chủ dự án yêu cầu tách riêng một màn hình độc lập dành cho KSV và Admin.

### Alternative B: Tái sử dụng quyền `task.update` / `customer.maintain` thay vì tạo quyền mới `data.restore`
*   **Pros**: Không phải thêm dòng `PER-16` vào `Permissions.csv`, `RolePermissions.csv` và Google Sheet Live.
*   **Cons**: `ROL-BGD` không có quyền `customer.maintain` (`PER-07`), nhưng quyền này sai về mặt ngữ nghĩa vì chỉ dành cho quản lý danh mục Khách hàng chứ không bao hàm khôi phục công việc; mặt khác nếu chỉ kiểm tra tên vai trò `ctx.role` cứng trong code sẽ phá vỡ kiến trúc RBAC chuẩn của `21_Access.js` (`RolePermissions`).
*   **Reason for Rejection**: Rejected by author: yêu cầu bắt buộc bỏ quyền khôi phục của BGD, chỉ cấp cho Admin và KSV theo đúng cơ chế phân quyền `RolePermissions`.

### Alternative C: Khôi phục nguyên trạng tất cả công việc khi khôi phục Khách hàng mà không kiểm tra CBTD cũ
*   **Pros**: Không cần endpoint `customer.restorePreview` và trường `fallbackPrimaryUserId`.
*   **Cons**: Nếu CBTD phụ trách trước đây đã nghỉ việc (`inactive`) hoặc chuyển đơn vị, công việc mở sau khi khôi phục sẽ không có người xử lý hoặc khiến KSV đơn vị hiện tại mất quyền truy cập do `P.unitTaskIds` tính theo phân công hiệu lực.
*   **Reason for Rejection**: Rejected by author: cần KSV/Admin chọn CBTD khác cùng đơn vị để giao lại công việc mồ côi ngay lúc khôi phục.

--------------------------------------------------------------------------------

## Detailed Implementation

Toàn bộ các thay đổi được chia thành 5 nhóm theo đúng thứ tự phụ thuộc (Dữ liệu phân quyền → Backend → Frontend → Kiểm thử/Build → Tài liệu & Live DB):

1. **Dữ liệu phân quyền & Seed (`data/`, `app/backend/src/`)**
   * `data/appsheet-synthetic/Permissions.csv`: Thêm quyền `PER-16` (`data.restore`, *"Khôi phục dữ liệu đã lưu trữ"*).
   * `data/appsheet-synthetic/RolePermissions.csv`: Gán `PER-16` chỉ cho `ROL-ADMIN` và `ROL-KSV` (tuyệt đối không gán cho `ROL-BGD`, `ROL-CBTD`).
   * `app/backend/src/96_Seed.js` & `app/frontend/demo/backend.bundle.js`: Chạy tại thư mục `app/` lệnh `node tools/build.js seed` và `node tools/build.js demo` để đồng bộ quyền `PER-16` cho kiểm thử Node và chế độ Demo.

2. **Backend (`app/backend/src/`)**
   * `app/backend/src/40_Svc_Tasks.js`:
     * Trong `T.list`: khi `p.status === 'archived'` hoặc `U.bool(p.includeArchived)`, yêu cầu `P.require(ctx, 'data.restore')`.
     * Trong `T.archive`: tách nhánh `p.archived === false` (khôi phục) yêu cầu `P.require(ctx, 'data.restore')` thay vì `task.update` (giữ `task.update` cho nhánh `p.archived === true`); kiểm tra `P.canSeeCustomer(ctx, task.customer_id)` trước khi khôi phục Khách hàng đi kèm; nếu không truyền `p.primaryUserId`, xác nhận `curPrimary` còn `active`; đảo thứ tự ghi `TaskAssignees` + `Tasks` (`archived_at: ''`) **trước** `Customers` (`archived_at: ''`).
     * Trong `T.get`: sửa `can.restore` thành `!!t.archived_at && P.has(ctx, 'data.restore')` để ẩn nút khôi phục khỏi `BGD`.
   * `app/backend/src/42_Svc_Customers.js`:
     * Trong `C.list`: khi `U.bool(p.archivedOnly)` hoặc `U.bool(p.includeArchived)`, yêu cầu `P.require(ctx, 'data.restore')`; tách nhánh `if (U.bool(p.archivedOnly))` (chỉ trả `!!c.archived_at` kèm `archivedTaskCount`), và cho phép Admin truyền `orgUnit: '__EMPTY__'` để lọc `!c.org_unit`.
     * Thêm `C.restorePreview(ctx, p)`: yêu cầu `P.require(ctx, 'data.restore')` + `P.customerOrFail(ctx, p.customerId)`, đếm `openCount` / `completedCount` của các task lưu trữ thuộc khách hàng đó, kiểm tra các task mở có `primary` bị thiếu/`inactive`/khác đơn vị để trả về `{ customerId, orgUnit, openCount, completedCount, invalidTasks: [{ taskId, taskCode, title, reason, primaryUserId, primaryName }] }`.
     * Thêm `C.restore(ctx, p, meta)` (tách riêng khỏi `C.archive` — giữ `C.archive` cho `customer.delete`): kiểm tra `P.require(ctx, 'data.restore')`, `P.customerOrFail(ctx, p.customerId)` và `Q.Audit.has('evt-customer.restore-' + meta.requestId)`. Xác định `targetUnit` (`KSV`: `c.org_unit || ctx.user.org_unit`; `Admin`: `p.orgUnit !== undefined ? p.orgUnit : c.org_unit`, chỉ Admin được truyền `p.orgUnit` khi `!c.org_unit` và validate bằng `U.oneOf(p.orgUnit, E.orgUnits)`). Áp dụng `fallbackPrimaryUserId` (kiểm tra `P.sameUnit(fallbackUser.org_unit, targetUnit)` cho cả Admin lẫn KSV; deactivate cả `primary` lẫn `a.user_id === fallbackUser.user_id` nếu trùng `collaborator`), ghi `TaskAssignees` + `Tasks` (`archived_at: ''`) **trước**, sau đó ghi `Customers.archived_at = ''` **sau cùng**; ghi `AuditLogs` với key theo từng task (`evt-customer.restore-task-<taskId>-<requestId>`, `evt-customer.restore-transfer-<taskId>-<requestId>`) và dùng `Q.Assignments.addAssignment` để sinh thông báo in-app `task_assigned` chuẩn (không đẩy `EmailOutbox`).
   * `app/backend/src/90_Router.js`: Thêm `'customer.restorePreview': { fn: Q.CustomerService.restorePreview }` và `'customer.restore': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'AuditLogs'], fn: Q.CustomerService.restore }` vào `ACTIONS`; bổ sung `'Notifications'` vào `tables` của `'task.archive'`.

3. **Frontend (`app/frontend/`)**
   * `[NEW] app/frontend/js/views/restore.js`: Tạo màn hình `restoreView` gồm thanh lọc (tìm kiếm debounce 300 ms, dropdown `Đơn vị` cho Admin gồm `"Tất cả đơn vị"`, `ORG_UNITS`, `"Chưa gắn đơn vị" = '__EMPTY__'` chỉ hiển thị ở tab Khách hàng và tự reset về `''` khi chuyển sang tab Công việc) và 2 tab:
     * Tab **Khách hàng đã lưu trữ**: tải qua `api.callSWR('customer.list', { archivedOnly: true, ... })`; bấm `Khôi phục` nếu `archivedTaskCount > 0` gọi `customer.restorePreview` (nếu `0` mở thẳng `confirmDialog`), gắn DOM listener trên `<select>` `orgUnit` trong `FormDialog` để lọc lại `fallbackPrimaryUserId` theo `user.options({})` khi Admin chọn đơn vị cho KH rỗng đơn vị, rồi gọi `customer.restore({ customerId, fallbackPrimaryUserId, orgUnit })`, gọi `cache.clear()` + `fetchPage()`.
     * Tab **Công việc đã lưu trữ**: tải qua `api.callSWR('task.list', { status: 'archived', ... })`; bấm `Khôi phục` tái sử dụng hàm `restoreTask` tách sang `views/shared.js`, gọi `cache.clear()` + `fetchPage()`.
   * `app/frontend/js/views/shared.js` & `tasks.js`: Tách `restoreTask` sang `views/shared.js` để dùng chung; sửa `tasks.js:252` (`applyTask`) thành `d.can.restore = !!nextTask.archived && app.can('data.restore');`.
   * `app/frontend/js/views/customers.js`: Gỡ nhánh `if (c.archived)` (nút Khôi phục cũ) tại lines 95–101 để tuân thủ **NG2**.
   * `app/frontend/js/main.js`: Thêm `{ key: 'restore', label: 'Khôi phục dữ liệu', hash: '#/restore', perm: 'data.restore' }` vào `NAV` và đăng ký route `^restore$` gọi `restoreView`.
   * `app/frontend/sw.js`: Thêm `'js/views/restore.js'` vào mảng `SHELL` và nâng `VERSION` từ `'qlcv-v37'` lên `'qlcv-v38'`.

4. **Kiểm thử tự động (`app/tests/`)**
   * Chạy tại thư mục `app/`: `npm test` (`app/tests/api.test.js`) bổ sung test xác minh `BGD` và `CBTD` bị từ chối `FORBIDDEN` ở cả đọc danh sách lưu trữ (`customer.list` / `task.list`) lẫn khôi phục (`customer.restore` / `task.archive` / `customer.restorePreview`); `KSV` chỉ xem/khôi phục được trong `org_unit` của mình (kể cả Khách hàng đi kèm khi `task.archive`, ngoài đơn vị trả `NOT_FOUND`); `Admin` khôi phục được đa đơn vị (kể cả KH rỗng `org_unit`); `customer.restore` tự động khôi phục cả việc mở và việc `completed`, xử lý `fallbackPrimaryUserId` khi CBTD cũ `inactive` và không trùng vai `collaborator`.
   * `app/tests/characterization.test.js` & `app/tests/golden/characterization.json`: Cập nhật bước `customer.restorePreview` và `customer.restore` (bao phủ 100% action trong `90_Router.js`), cập nhật kỳ vọng quyền `PER-16` cho `auth.me` / `task.archive` của `BGD`, sau đó chạy tại `app/`: `UPDATE_GOLDEN=1 node --test tests/characterization.test.js`.

5. **Tài liệu & Đồng bộ Live DB (`app/docs/`, Google Sheet Live)**
   * `app/docs/API.md`: Bổ sung `data.restore` vào ma trận quyền, cập nhật quyền `task.archive` (`archived: false`) và đặc tả `customer.restorePreview`, `customer.restore`, `archivedOnly` của `customer.list`.
   * **Google Sheet Live (`QLCV_CBTD_DB`):** Bổ sung dòng `PER-16` (`data.restore`) vào tab `Permissions` và 2 dòng cho `ROL-ADMIN`, `ROL-KSV` vào tab `RolePermissions`, sau đó chạy `Q.Policy.clearReference()` (hoặc xóa cache tham chiếu) để có hiệu lực ngay.

