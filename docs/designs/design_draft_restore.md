# Màn hình Khôi phục dữ liệu (Khách hàng & Công việc đã lưu trữ)

*   **Author:** binhlongduy-ai (Nguyễn Bình)
*   **Status:** Draft
*   **Date:** 2026-12-17

--------------------------------------------------------------------------------

## Overview

Xây dựng màn hình riêng **Khôi phục dữ liệu** (`#/restore`) chỉ hiển thị cho **KSV** (phạm vi đơn vị mình quản lý) và **Admin** (đa đơn vị, có bộ lọc theo `orgUnit`), ẩn khỏi thanh điều hướng và chặn ở Backend đối với **BGD** và **CBTD**.

Màn hình hỗ trợ thao tác khôi phục đơn lẻ từng **Khách hàng đã lưu trữ** (tự động khôi phục kèm toàn bộ Công việc đã lưu trữ của khách hàng đó, xử lý an toàn trường hợp CBTD cũ đã nghỉ/chuyển đơn vị) và khôi phục đơn lẻ từng **Công việc đã lưu trữ** (tự động khôi phục Khách hàng nếu đang lưu trữ).

## The Problem

1. **Lỗ hổng phân quyền khôi phục Công việc:** `Q.TaskService.archive` (`40_Svc_Tasks.js`) đang kiểm tra quyền `task.update` (`PER-03`). Do `ROL-BGD` được cấp `PER-03` trong `RolePermissions`, Ban Giám đốc hiện tại vẫn thấy nút khôi phục và gọi được API khôi phục công việc, trái với yêu cầu nghiệp vụ.
2. **Thiếu luồng khôi phục Khách hàng cho KSV và thiếu kiểm tra phạm vi đơn vị:** `Q.CustomerService.archive` (`42_Svc_Customers.js`) đang khóa bằng `customer.delete` (chỉ Admin) và gọi `Q.Repo.customers.find` thay vì `P.customerOrFail`, chưa hỗ trợ KSV khôi phục trong đơn vị mình và chưa tự động khôi phục các công việc đã lưu trữ đi kèm.
3. **Chưa có màn hình tập trung cho dữ liệu lưu trữ:** Giao diện Khách hàng (`customers.js`) chưa có luồng xem/khôi phục bản ghi đã lưu trữ, trong khi việc khôi phục Khách hàng và Công việc cần tách thành một màn hình riêng dành riêng cho `KSV` và `Admin`, có kiểm tra CBTD cũ bị `inactive`/chuyển phòng để tránh tạo công việc mồ côi.

## Goals

*   **G1 — Phân quyền chặt theo `data.restore` (`PER-16`):** Tạo quyền mới `data.restore` chỉ cấp cho `Admin` (đa đơn vị) và `KSV` (trong `org_unit` của mình qua `P.customerOrFail` / `P.taskOrFail`); `BGD` và `CBTD` bị chặn tuyệt đối ở cả UI và API (`FORBIDDEN`).
*   **G2 — Màn hình riêng `#/restore`:** Tách một màn hình độc lập gồm 2 tab (*Khách hàng đã lưu trữ* và *Công việc đã lưu trữ*), có ô tìm kiếm và bộ lọc `Đơn vị` (chỉ Admin mới chọn được nhiều đơn vị; KSV chỉ thấy đơn vị mình).
*   **G3 — Khôi phục Khách hàng kèm Công việc an toàn:** Khi khôi phục đơn lẻ 1 Khách hàng, tự động khôi phục toàn bộ Công việc đã lưu trữ của khách hàng đó (gồm cả việc `completed` giữ nguyên trạng thái hoàn thành). Nếu có việc đang mở gắn với CBTD cũ đã `inactive` hoặc chuyển đơn vị, yêu cầu chọn 1 `fallbackPrimaryUserId` cùng đơn vị. Ghi `Tasks`/`TaskAssignees` trước, mở khóa `Customers` sau cùng.
*   **G4 — Đồng bộ Working Set & Quota Mail:** Dữ liệu lưu trữ truy vấn trực tiếp từ Server (`archivedOnly: true`); sau khi khôi phục, đánh dấu stale Working Set (`meta.dataVer` đổi) và **không** tự động đẩy email hàng loạt vào `EmailOutbox`.

## Non-Goals

*   **NG1:** Không hỗ trợ chọn nhiều dòng để khôi phục hàng loạt (bulk multi-select).
*   **NG2:** Không giữ nút/bộ lọc khôi phục Khách hàng ở màn hình `Khách hàng` chính (`customers.js`).
*   **NG3:** Không thay đổi quyền lưu trữ/xóa mềm (`customer.archive` với `archived: true` vẫn giữ nguyên yêu cầu quyền `customer.delete` của Admin).

## Open Questions

*   Không còn câu hỏi mở; toàn bộ 3 quyết định nghiệp vụ (bỏ quyền khôi phục khỏi `BGD`, xử lý CBTD cũ nghỉ việc qua `fallbackPrimaryUserId`, khôi phục cả việc `completed` theo thứ tự `Tasks` → `Customers`) đã được chốt trong [concepts_brief_restore.md](./concepts_brief_restore.md).

## Critical User Journeys (CUJs)

### CUJ 1: KSV / Admin khôi phục một Khách hàng đã lưu trữ kèm Công việc
*   **Given**: Người dùng đăng nhập bằng tài khoản `KSV` (thuộc `PGD 02`) hoặc `Admin`; có Khách hàng `CUS-010` đang ở trạng thái `archived`.
*   **When**: Người dùng vào menu **Khôi phục dữ liệu** (`#/restore`), chọn tab **Khách hàng đã lưu trữ**, tìm `CUS-010` (Admin có thể lọc theo `Đơn vị`, gồm cả `"Chưa gắn đơn vị"`), bấm **Khôi phục**. Hộp thoại hiển thị số công việc sẽ được khôi phục kèm (`X việc mở, Y việc đã hoàn thành`); nếu có việc mở gắn với CBTD đã `inactive`/khác đơn vị, người dùng chọn một CBTD thay thế cùng đơn vị và xác nhận.
*   **Then**: Hệ thống cập nhật `Tasks` (và `TaskAssignees` nếu chuyển giao) trước, sau đó xóa `archived_at` của `Customers`, ghi `AuditLogs` (`customer.restore`, `task.restore`, `task.transfer` nếu có), cập nhật `meta.dataVer` để Working Set tự làm mới, và `CUS-010` biến mất khỏi danh sách lưu trữ.

### CUJ 2: KSV / Admin khôi phục một Công việc đã lưu trữ
*   **Given**: Người dùng (`KSV` hoặc `Admin`) đang ở tab **Công việc đã lưu trữ** trên `#/restore`.
*   **When**: Người dùng bấm **Khôi phục** ở một công việc, xác nhận hoặc chọn lại `primaryUserId` / `collaboratorUserId` trong phạm vi đơn vị.
*   **Then**: Công việc được khôi phục (kèm Khách hàng nếu Khách hàng đó đang lưu trữ), ghi `AuditLogs` và xuất hiện lại ở danh sách `Công việc`. Nếu `KSV` cố gọi API khôi phục Khách hàng/Công việc ngoài đơn vị mình → Backend trả `NOT_FOUND`.

### CUJ 3: BGD / CBTD truy cập chức năng khôi phục
*   **Given**: Người dùng đăng nhập với vai trò `BGD` hoặc `CBTD`.
*   **When**: Xem thanh điều hướng, mở `#/restore` trực tiếp qua URL, mở chi tiết công việc đã lưu trữ, hoặc gọi trực tiếp API `customer.archive` / `task.archive` với `archived: false`.
*   **Then**: Menu không hiển thị `Khôi phục dữ liệu`; truy cập `#/restore` hiển thị thông báo từ chối quyền; nút `Khôi phục` không xuất hiện trên Chi tiết công việc; API trả lỗi `FORBIDDEN`.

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
  │      └─► Gọi customer.restorePreview({ customerId })
  │            ├─ Trả về: openCount, completedCount, invalidTasks[], orgUnit
  │            └─ Nếu invalidTasks.length > 0 -> hiện dropdown chọn fallbackPrimaryUserId
  │
  └─► 3. Xác nhận khôi phục
         └─► POST customer.archive({ customerId, archived: false, fallbackPrimaryUserId, orgUnit })
               ├─ Kiểm tra quyền: P.require(ctx, 'data.restore') + P.customerOrFail
               ├─ Bước A: Cập nhật TaskAssignees (nếu chuyển giao) & Tasks.archived_at = ''
               ├─ Bước B: Cập nhật Customers.archived_at = '' (sau cùng)
               ├─ Bước C: Ghi AuditLogs (KHÔNG đẩy EmailOutbox)
               └─ Client nhận response -> cache.clear() + workingSet.markStale()
```

### 2. Thay đổi phía Backend & Dữ liệu phân quyền

1. **Quyền mới `data.restore` (`PER-16`):**
   * Bổ sung `PER-16` (`data.restore`) vào `data/appsheet-synthetic/Permissions.csv` và gán cho `ROL-ADMIN`, `ROL-KSV` trong `RolePermissions.csv` (chạy `node tools/build.js seed` để cập nhật `96_Seed.js`).
   * Tuyệt đối không cấp `PER-16` cho `ROL-BGD` và `ROL-CBTD`.
2. **Mở rộng `Q.CustomerService` (`42_Svc_Customers.js`):**
   * **`C.list`:** Hỗ trợ tham số `archivedOnly` (lọc `!!c.archived_at`) và với Admin cho phép `p.orgUnit === '__EMPTY__'` để lọc khách hàng chưa có `org_unit`.
   * **`C.restorePreview(ctx, p)`:** Yêu cầu `data.restore` + `P.customerOrFail(ctx, p.customerId)`. Duyệt `Q.Repo.tasks.byCustomer(c.customer_id)` lấy các task đang lưu trữ (`!!t.archived_at`), đếm `openCount` và `completedCount`. Với các task đang mở (`D.Task.isOpen(t)`), kiểm tra `primary` assignment: nếu thiếu `primary`, `primary` bị `inactive`, hoặc `primary.org_unit` khác đơn vị mục tiêu (khi `c.org_unit` có giá trị hoặc KSV đang bị giới hạn đơn vị), đưa vào mảng `invalidTasks`.
   * **`C.archive(ctx, p, meta)`:**
     * Nhánh `archive === true`: giữ nguyên `P.require(ctx, 'customer.delete')` (chỉ Admin).
     * Nhánh `archive === false`: kiểm tra `P.require(ctx, 'data.restore')` và `var c = P.customerOrFail(ctx, p.customerId)` (đảm bảo KSV chỉ khôi phục trong `org_unit` mình).
     * Nếu có task mở bị lỗi phân công (`invalidTasks`), bắt buộc có `p.fallbackPrimaryUserId` hợp lệ (`Q.Assignments.assigneeOrFail` + `P.assertUserInUnitScope`).
     * Ghi `TaskAssignees` + `Tasks` (`archived_at: ''`) **trước** (giữ nguyên `status`, `completed_at`, `approved_progress` cho cả việc mở lẫn việc `completed`; deactivate `collaborator` nếu `inactive` hoặc sai scope), rồi mới cập nhật `Customers.archived_at = ''` **sau cùng** (nếu Admin truyền `p.orgUnit` cho KH rỗng đơn vị thì cập nhật kèm).
     * Ghi `AuditLogs` (`task.transfer` nếu đổi người, `task.restore`, `customer.restore`) và gửi `Notifications` in-app nếu có gán lại việc cho CBTD mới; không ghi `EmailOutbox`.
3. **Siết quyền khôi phục Công việc (`40_Svc_Tasks.js`):**
   * Trong `T.archive`: nhánh `archive === false` đổi từ `P.require(ctx, 'task.update')` sang `P.require(ctx, 'data.restore')`.
   * Trong `T.get`: đổi `can.restore` thành `!!t.archived_at && P.has(ctx, 'data.restore')`.
4. **Cập nhật Router (`90_Router.js`):**
   * Thêm `'customer.restorePreview': { fn: Q.CustomerService.restorePreview }`.
   * Bổ sung `'TaskAssignees'` và `'Notifications'` vào danh sách `tables` của `'customer.archive'` để khóa ghi và batch flush đầy đủ.

### 3. Thay đổi phía Frontend (`app/frontend/`)

1. **Điều hướng & Phân quyền (`js/main.js`):**
   * Thêm mục `NAV`: `{ key: 'restore', label: 'Khôi phục dữ liệu', hash: '#/restore', perm: 'data.restore' }` (hiển thị với KSV/Admin, ẩn với BGD/CBTD).
   * Thêm route `^restore$` nạp `restoreView` từ `./views/restore.js`.
2. **Màn hình mới `js/views/restore.js`:**
   * Thanh lọc: ô tìm kiếm (debounce 300ms) và dropdown `Đơn vị` (chỉ hiện với Admin, gồm `"Tất cả đơn vị"`, danh sách `ORG_UNITS`, và `"Chưa gắn đơn vị"` = `'__EMPTY__'`; KSV chỉ thấy chip `Đơn vị: <org_unit>`).
   * Hai tab độc lập (gọi trực tiếp Server qua `api.callSWR`, không qua `working-set.js`):
     * **Tab Khách hàng đã lưu trữ:** Bấm `Khôi phục` → gọi `customer.restorePreview` → mở `formDialog` / `confirmDialog` hiển thị số việc mở & việc hoàn thành đi kèm (và dropdown chọn `fallbackPrimaryUserId` nếu `invalidTasks.length > 0`, hoặc chọn `orgUnit` nếu KH chưa có đơn vị và user là Admin) → gọi `customer.archive({ archived: false, ... })` → `cache.clear()` + `workingSet.markStale()`.
     * **Tab Công việc đã lưu trữ:** Bấm `Khôi phục` → mở hộp thoại chọn lại người phụ trách chính & người phối hợp (cùng cơ chế kiểm tra đơn vị) → gọi `task.archive({ archived: false, ... })` → `cache.clear()` + `workingSet.markStale()`.
3. **Service Worker (`sw.js`):**
   * Thêm `'js/views/restore.js'` vào `SHELL` và tăng `VERSION`.

### 4. Yêu cầu phi chức năng (Non-Functional Requirements)

*   **Bảo mật & Kiểm soát truy cập:** Toàn bộ kiểm tra `data.restore` và `org_unit` thực hiện tại Backend; UI chỉ ẩn menu để cải thiện trải nghiệm.
*   **Tính toàn vẹn khi lỗi giữa chừng:** Ghi `Tasks` trước và `Customers` sau cùng đảm bảo nếu gặp giới hạn thời gian/khóa của GAS giữa chừng, Khách hàng vẫn còn trong danh sách lưu trữ để chạy lại an toàn (idempotent theo `requestId`).
*   **Triển khai dữ liệu Live:** Khi phát hành bản này lên Live, bắt buộc thêm `PER-16` (`data.restore`) vào tab `Permissions` và 2 dòng quyền tương ứng (`ROL-ADMIN`, `ROL-KSV`) vào tab `RolePermissions` trên Google Sheet thật.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Đặt bộ lọc "Đã lưu trữ" và nút Khôi phục ngay trong `customers.js` và `tasks.js`
*   **Pros**: Không cần tạo route `#/restore` và tệp `views/restore.js` mới; tận dụng bộ lọc sẵn có của `customers.js`.
*   **Cons**: Phân tán thao tác khôi phục ở nhiều màn hình khác nhau; không tạo được một khu vực kiểm soát riêng biệt cho KSV và Admin.
*   **Reason for Rejection**: Rejected by author: chủ dự án yêu cầu tách riêng một màn hình độc lập dành cho KSV và Admin.

### Alternative B: Tái sử dụng quyền `task.update` / `customer.maintain` thay vì tạo quyền mới `data.restore`
*   **Pros**: Không phải thêm dòng `PER-16` vào `Permissions.csv`, `RolePermissions.csv` và Google Sheet Live.
*   **Cons**: `ROL-BGD` đang có quyền `task.update`, khiến Ban Giám đốc vẫn có thể khôi phục công việc; mặt khác nếu chỉ kiểm tra tên vai trò `ctx.role` cứng trong code sẽ phá vỡ kiến trúc RBAC chuẩn của `21_Access.js` (`RolePermissions`).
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
   * `app/backend/src/96_Seed.js` & `app/frontend/demo/backend.bundle.js`: Sinh lại bằng `node tools/build.js seed` và `node tools/build.js demo` để đồng bộ quyền `PER-16` cho kiểm thử Node và chế độ Demo.

2. **Backend (`app/backend/src/`)**
   * `app/backend/src/40_Svc_Tasks.js`:
     * Trong `T.archive`: tách nhánh `archive === false` (khôi phục) yêu cầu `P.require(ctx, 'data.restore')` thay vì `task.update` (giữ `task.update` cho nhánh `archive === true`).
     * Trong `T.get`: sửa `can.restore` thành `!!t.archived_at && P.has(ctx, 'data.restore')` để ẩn nút khôi phục khỏi `BGD`.
   * `app/backend/src/42_Svc_Customers.js`:
     * Trong `C.list`: thêm tham số `archivedOnly` (khi `true`, chỉ trả bản ghi `!!c.archived_at`), và cho phép Admin truyền `orgUnit: '__EMPTY__'` để lọc khách hàng chưa gắn đơn vị.
     * Thêm `C.restorePreview(ctx, p)`: yêu cầu `P.require(ctx, 'data.restore')` + `P.customerOrFail(ctx, p.customerId)`, đếm `openCount` / `completedCount` của các task lưu trữ thuộc khách hàng đó, kiểm tra các task mở có `primary` bị thiếu/`inactive`/khác đơn vị để trả về `invalidTasks[]` và `orgUnit` hiện tại.
     * Trong `C.archive(ctx, p, meta)`: giữ `customer.delete` cho `archive === true`; đổi nhánh `archive === false` sang `P.require(ctx, 'data.restore')` + `P.customerOrFail(ctx, p.customerId)`. Khi khôi phục Khách hàng, tự động khôi phục toàn bộ task lưu trữ của khách hàng đó (cả việc mở lẫn việc `completed`): cập nhật `TaskAssignees` (áp dụng `fallbackPrimaryUserId` hợp lệ cho các `invalidTasks`, deactivate `collaborator` nếu không hợp lệ) và `Tasks` (`archived_at: ''`, giữ nguyên `status`/`completed_at`/`approved_progress`) **trước**, sau đó cập nhật `Customers.archived_at = ''` (và `org_unit` nếu Admin bổ sung cho KH rỗng đơn vị) **sau cùng**; ghi `AuditLogs` và thông báo in-app nếu có chuyển giao, không đẩy `EmailOutbox`.
   * `app/backend/src/90_Router.js`: Thêm `'customer.restorePreview': { fn: Q.CustomerService.restorePreview }` vào `ACTIONS`; bổ sung `'TaskAssignees'` và `'Notifications'` vào `tables` của `'customer.archive'`.

3. **Frontend (`app/frontend/`)**
   * `[NEW] app/frontend/js/views/restore.js`: Tạo màn hình `restoreView` gồm thanh lọc (tìm kiếm debounce 300 ms, dropdown `Đơn vị` cho Admin gồm `"Tất cả đơn vị"`, `ORG_UNITS`, `"Chưa gắn đơn vị" = '__EMPTY__'`, hoặc chip đơn vị cố định cho KSV) và 2 tab:
     * Tab **Khách hàng đã lưu trữ**: tải qua `api.callSWR('customer.list', { archivedOnly: true, ... })`; bấm `Khôi phục` gọi `customer.restorePreview`, mở hộp thoại xác nhận hiển thị số việc mở/hoàn thành kèm theo (và dropdown chọn `fallbackPrimaryUserId` khi `invalidTasks.length > 0`, hoặc `orgUnit` nếu Admin khôi phục KH rỗng đơn vị) rồi gọi `customer.archive({ archived: false, ... })`, xóa `cache.clear()` + `workingSet.markStale()`.
     * Tab **Công việc đã lưu trữ**: tải qua `api.callSWR('task.list', { status: 'archived', ... })`; bấm `Khôi phục` mở hộp thoại chọn lại người chính/phối hợp rồi gọi `task.archive({ archived: false, ... })`, xóa `cache.clear()` + `workingSet.markStale()`.
   * `app/frontend/js/main.js`: Thêm `{ key: 'restore', label: 'Khôi phục dữ liệu', hash: '#/restore', perm: 'data.restore' }` vào `NAV` và đăng ký route `^restore$` gọi `restoreView`.
   * `app/frontend/sw.js`: Thêm `'js/views/restore.js'` vào mảng `SHELL` và nâng `VERSION`.

4. **Kiểm thử tự động (`app/tests/`)**
   * `app/tests/api.test.js`: Bổ sung test xác minh `BGD` và `CBTD` bị từ chối `FORBIDDEN` khi khôi phục cả Task lẫn Customer; `KSV` chỉ xem/khôi phục được trong `org_unit` của mình (ngoài đơn vị trả `NOT_FOUND`); `Admin` khôi phục được đa đơn vị (kể cả KH rỗng `org_unit`); khôi phục Khách hàng tự động khôi phục cả việc mở và việc `completed`, xử lý `fallbackPrimaryUserId` khi CBTD cũ `inactive`.
   * `app/tests/characterization.test.js` & `app/tests/golden/characterization.json`: Cập nhật bước `customer.restorePreview` (bắt buộc bao phủ 100% action trong `90_Router.js`) và cập nhật kỳ vọng quyền `PER-16` cho `auth.me` / `task.archive` của `BGD`.

5. **Tài liệu & Đồng bộ Live DB (`app/docs/`, Google Sheet Live)**
   * `app/docs/API.md`: Bổ sung `data.restore` vào ma trận quyền và đặc tả `customer.restorePreview`, `archivedOnly` của `customer.list`, `fallbackPrimaryUserId` của `customer.archive`.
   * **Google Sheet Live (`QLCV_CBTD_DB`):** Bổ sung dòng `PER-16` (`data.restore`) vào tab `Permissions` và 2 dòng cho `ROL-ADMIN`, `ROL-KSV` vào tab `RolePermissions`, sau đó chạy `Q.Policy.clearReference()` (hoặc xóa cache tham chiếu) để có hiệu lực ngay.
