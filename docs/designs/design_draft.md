# Tối ưu hiệu năng mở và lọc danh sách (KSV / BGD / Admin)

*   **Author:** binhlongduy-ai (Nguyễn Bình)
*   **Status:** Draft
*   **Date:** 2026-12-16

--------------------------------------------------------------------------------

## Overview

Thiết kế phương án tối ưu hiệu năng cho 3 màn hình có lưu lượng đọc và lọc cao nhất của nhóm **KSV / BGD / Admin**: **Công việc** (`task.list`), **Khách hàng** (`customer.list`) và **Tổng quan** (`dashboard.overview`), trong ràng buộc bắt buộc giữ nguyên hạ tầng **Google Apps Script (GAS) + Google Sheets** với chi phí vận hành 0 đồng.

Thay vì gửi một HTTP `POST` mới tới GAS mỗi khi người dùng đổi bộ lọc, gõ tìm kiếm hoặc chuyển trang, hệ thống chuyển sang mô hình **Hybrid (Phương án C)**: tải một **Working Set dữ liệu Active** gọn nhẹ về trình duyệt (có kiểm soát phiên bản `meta.dataVer` và SWR), thực thi lọc/sắp xếp/tính KPI ngay trên RAM trình duyệt, đồng thời gỡ `EmailOutbox` (`mailStatuses`) khỏi luồng tải chính và giữ tra cứu dữ liệu `Đã lưu trữ` trên máy chủ.

## The Problem

Qua kiểm tra mã nguồn hiện hành (`@45` / `qlcv-v36`), độ trễ khi `KSV / BGD / Admin` mở và lọc danh sách trên Web PC và Android 4G đến từ 4 nút thắt kết hợp:

1. **Gọi mạng theo từng tổ hợp bộ lọc:** `tasks.js`, `customers.js` và `dashboard.js` tạo cache key theo từng bộ tham số (`orgUnit`, `assigneeUserId`, `status`, `priority`, `q`, `page`). Khi đổi bộ lọc, trình duyệt bị cache miss và phải gửi request mới tới GAS Web App (chịu thêm 1 bước `302 Redirect` sang `script.googleusercontent.com` và cold start V8 từ 1.5–4 giây).
2. **Không nạp trước cho KSV và Admin:** `app.bootstrap` chỉ nạp dữ liệu màn hình khởi đầu (`reviews` cho KSV, `admin` cho Admin), nên khi chuyển sang `Tổng quan`, `Công việc` hoặc `Khách hàng`, người dùng phải đợi tải lần đầu từ đầu.
3. **Đọc thừa `EmailOutbox` trong `task.list`:** `40_Svc_Tasks.js` gọi đồng bộ `Q.MailService.statusMap(...)`, kéo theo đọc toàn bộ bảng `EmailOutbox` (chứa cột `html_body`/`text_body` kích thước lớn). Khi `EmailOutbox` chạm trần `CacheService` (8 mảnh × 85.000 ký tự, `CACHE_SKIP`), mỗi lần mở danh sách công việc đều phải đọc thẳng Google Sheets.
4. **Hủy cache toàn cục khi ghi (`bumpVer`):** Bất kỳ thao tác ghi nào làm thay đổi `ver:<bảng>` trong `CacheService` đều khiến toàn bộ người dùng khác bị cache miss ở request kế tiếp.

## Goals

*   **G1 — Phản hồi lọc và chuyển trang tức thì (< 50 ms, 0 request mạng):** Mọi thao tác tìm kiếm, lọc theo Đơn vị/CBTD/Trạng thái/Ưu tiên/Quá hạn và phân trang trên dữ liệu Active ở 3 màn hình (`Công việc`, `Khách hàng`, `Tổng quan`) chạy trực tiếp trên trình duyệt.
*   **G2 — Cắt bỏ `EmailOutbox` khỏi đường dẫn tải danh sách:** Tách `mailStatuses` khỏi `task.list` và nạp bất đồng bộ sau khi bảng đã hiển thị.
*   **G3 — Giữ nguyên phân quyền R3 và độ tươi dữ liệu:** Backend vẫn lọc phạm vi quyền (`P.visibleTasks`, `P.visibleCustomers`) trước khi trả Working Set; mọi phản hồi API gắn `meta.dataVer` để trình duyệt phát hiện dữ liệu thay đổi và làm mới ngầm.
*   **G4 — Giữ nguyên 100% hạ tầng GAS + Sheets:** Không phát sinh chi phí máy chủ ngoài, không phá vỡ luồng ghi dữ liệu hiện tại (`Env.lock`, `requestId` idempotency) và giữ nguyên 111/111 kiểm thử hiện có.

## Non-Goals

*   **NG1:** Không di chuyển dữ liệu sang PostgreSQL, Supabase, Cloud Run hay cơ sở dữ liệu trả phí khác.
*   **NG2:** Không nạp dữ liệu `Đã lưu trữ` (`archived_at != ''`), `TaskUpdates`, `AuditLogs` hay `EmailOutbox` vào Working Set phía trình duyệt.
*   **NG3:** Không thay đổi cơ chế ghi dữ liệu (`task.create`, `progress.submit`, `progress.review`) hay quy tắc nghiệp vụ R1–R17.

## Open Questions

*   Không còn câu hỏi mở chặn thiết kế; toàn bộ các điểm (chọn Phương án C, tính `Tổng quan` trên Client, tách `mailStatuses` bất đồng bộ) đã được thống nhất trong `concepts_brief.md`.

## Critical User Journeys (CUJs)

### CUJ 1: KSV / BGD / Admin mở và lọc danh sách Công việc hoặc Khách hàng
*   **Given**: Người dùng đăng nhập với vai trò `KSV`, `BGD` hoặc `Admin`; Working Set dữ liệu Active đã được nạp (hoặc tải trước sau `app.bootstrap`).
*   **When**: Người dùng mở tab `Công việc` / `Khách hàng`, gõ từ khóa tìm kiếm, chọn lọc Đơn vị / Cán bộ / Trạng thái / Ưu tiên, hoặc bấm chuyển trang.
*   **Then**: Giao diện hiển thị kết quả đã lọc/phân trang ngay trên trình duyệt (< 50 ms, không hiện vòng xoay chờ mạng); cột trạng thái Email trên bảng Công việc tự cập nhật sau 1 nhịp qua `mail.status`. Nếu người dùng chọn trạng thái `Đã lưu trữ`, hệ thống gọi API máy chủ như hiện tại.

### CUJ 2: BGD / KSV / Admin lọc màn hình Tổng quan theo Đơn vị hoặc CBTD
*   **Given**: Người dùng đang ở màn hình `Tổng quan` (`#/dashboard`) với Working Set đã sẵn sàng.
*   **When**: Người dùng thay đổi bộ lọc `Đơn vị` hoặc `Cán bộ tín dụng`.
*   **Then**: Toàn bộ KPI (`Đang thực hiện`, `Chưa bắt đầu`, `Hoàn thành`, `Quá hạn`, `Tới hạn hôm nay`, `Tỷ lệ hoàn thành`, `Khách hàng`, `Chờ duyệt`), bảng phân công theo CBTD (gồm cả cột `Lưu trữ`), danh sách `Việc ưu tiên cần chỉ đạo` và `Sắp đến hạn` được tính lại ngay trên trình duyệt, khớp 100% logic của `44_Svc_Dashboard.js`.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Tổng quan luồng dữ liệu Hybrid (Phương án C)

```text
+-----------------------------------------------------------------------+
| TRÌNH DUYỆT (PWA qlcv-v36+)                                           |
|                                                                       |
|  [1] Mở màn hình / Đổi bộ lọc (Active)                                |
|       └─> working-set.js (RAM + sessionStorage, SWR 45-60s)           |
|             ├─ Lọc, tìm kiếm không dấu, sắp xếp, phân trang (< 50ms)  |
|             ├─ Tính KPI + Bảng CBTD + Việc ưu tiên (Tổng quan)        |
|             └─ Sau khi vẽ 20 dòng Công việc -> gọi ngầm mail.status   |
|                                                                       |
|  [2] Chọn "Đã lưu trữ" (status='archived') hoặc vượt ngưỡng 2.500     |
|       └─> Gọi trực tiếp GAS: task.list / customer.list (Server-side)  |
|                                                                       |
|  [3] Mọi API response có meta.dataVer                                 |
|       └─> Nếu meta.dataVer !== localVer -> đánh dấu stale để SWR tải  |
+-----------------------------------------------------------------------+
          |                                           ^
          | POST (workspace.snapshot / mail.status)   | JSON (~80-150KB raw)
          v                                           |
+-----------------------------------------------------------------------+
| GOOGLE APPS SCRIPT (@45+)                                             |
|  - workspace.snapshot: kiểm tra quyền R3 -> xuất DTO gọn (Active),    |
|    kèm archivedByAssignee + users + dataVer (KHÔNG đọc EmailOutbox)   |
|  - task.list: bỏ MailService.statusMap mặc định (chỉ đọc khi cần)     |
|  - 80_Pipeline.js: đính kèm meta.dataVer vào phản hồi                 |
+-----------------------------------------------------------------------+
```

### 2. Thay đổi phía Backend (GAS)

1. **Endpoint mới `workspace.snapshot` (`90_Router.js`, `44_Svc_Dashboard.js` hoặc service riêng):**
   * Chạy không khóa (`read-only`), kiểm tra đăng nhập và áp dụng đúng bộ lọc phạm vi `P.visibleTasks(ctx)` và `P.visibleCustomers(ctx)` (đảm bảo R3: `CBTD` chỉ nhận việc/KH được giao; `KSV` chỉ nhận trong `org_unit`; `BGD`/`Admin` nhận toàn chi nhánh).
   * Chỉ lấy bản ghi **Active** (`!t.archived_at`, `!c.archived_at`). Nếu tổng số task active vượt ngưỡng an toàn `SNAPSHOT_MAX_TASKS` (mặc định `2500`), trả về cờ `{ truncated: true }` để Frontend tự động chuyển sang chế độ gọi Server-side.
   * **Cấu trúc phản hồi (`workspace.snapshot`):**
     * `dataVer`: chuỗi phiên bản ghép từ `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`.
     * `today`: ngày hiện tại theo múi giờ `+07:00` (`YYYY-MM-DD`).
     * `tasks`: mảng DTO gọn cho danh sách & dashboard (gồm `taskId`, `taskCode`, `customerId`, `customerName`, `customerPhone`, `title`, `priority`, `status`, `dueAt`, `createdAt`, `updatedAt`, `approvedProgress`, `pendingUpdates`, `primary`, `collaborator`, `orgUnit`; lược bỏ trường văn bản dài `description`).
     * `customers`: mảng DTO gọn (`customerId`, `customerCode`, `name`, `type`, `phone`, `email`, `taxCode`, `status`, `orgUnit`, `companyRepresentative`, `openTasks`, `updatedAt`).
     * `archivedByAssignee`: map `{ [userId]: số_việc_đã_lưu_trữ }` để màn hình `Tổng quan` hiển thị chính xác cột `Lưu trữ` theo từng CBTD mà không cần tải danh sách việc đã lưu trữ.
     * `users`: danh sách cán bộ hoạt động (`userId`, `fullName`, `employeeCode`, `orgUnit`, `roleCode`).
2. **Gỡ `EmailOutbox` khỏi đường dẫn chính của `task.list` (`40_Svc_Tasks.js`):**
   * Trong `T.list`, bỏ lời gọi đồng bộ `Q.MailService.statusMap(...)` (chỉ trả `mailStatuses: {}` trừ khi `p.includeMail === true`), giúp `task.list` không bị kéo đọc toàn bảng `EmailOutbox` và tránh `CACHE_SKIP`.
3. **Gắn `meta.dataVer` trong `80_Pipeline.js`:**
   * Đính kèm `dataVer` vào `meta` của mọi phản hồi đã xác thực (đọc từ `CacheService` khóa `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees` trong một lượt `getAll`). Khi bất kỳ user nào ghi dữ liệu mới, `dataVer` thay đổi và các client khác tự động biết cần làm mới Working Set ở lần chuyển tab/SWR kế tiếp.

### 3. Thay đổi phía Frontend (SPA + PWA)

1. **Module mới `app/frontend/js/working-set.js`:**
   * Quản lý tải, lưu trữ (`RAM` + `sessionStorage` theo `user.email`), kiểm tra `dataVer`, SWR nền (`ttl = 45000–60000 ms`), và cung cấp 3 hàm truy vấn thuần tại trình duyệt:
     * `queryTasks(filters)`: lọc `orgUnit`, `assigneeUserId`, `status`, `priority`, `overdue`, `mine`, `customerId`, tìm kiếm không dấu (`norm`), sắp xếp (`dueAt`, `createdAt`, `updatedAt`, `priority`) và phân trang (`20` dòng/trang).
     * `queryCustomers(filters)`: lọc `orgUnit`, `assigneeUserId`, `type`, `status`, tìm kiếm không dấu và phân trang.
     * `computeDashboard({ orgUnit, assigneeUserId, role, userOrgUnit, isDirector })`: tính lại toàn bộ `kpis`, `byStatus`, `byAssignee` (kèm `archivedByAssignee`), `director.items` và `upcoming` khớp 100% logic của `44_Svc_Dashboard.js`.
2. **Cập nhật 3 màn hình (`tasks.js`, `customers.js`, `dashboard.js`):**
   * Khi truy vấn dữ liệu Active (và Working Set không bị `truncated`), gọi trực tiếp `workingSet` để render ngay `< 50 ms` khi đổi bộ lọc hoặc chuyển trang.
   * Trên `tasks.js`, sau khi render 20 dòng của trang hiện tại, giữ luồng gọi bất đồng bộ `api.callCached('mail.status', { taskIds })` để điền badge trạng thái Email vào từng dòng.
   * Khi người dùng chọn lọc `Đã lưu trữ` (`status === 'archived'` hoặc `includeArchived`), tự động chuyển sang gọi `api.callSWR('task.list' / 'customer.list', ...)` như hiện tại.
3. **Nạp trước sau `app.bootstrap` (`main.js`):**
   * Trong `schedulePrefetch()`, nếu không bật `navigator.connection.saveData` và `inflightCount() === 0`, gọi nền `workingSet.prefetch()` để KSV/Admin khi chuyển từ `Duyệt tiến độ` / `Quản trị` sang `Tổng quan` / `Công việc` / `Khách hàng` có sẵn dữ liệu ngay.
4. **Cập nhật `sw.js`:**
   * Thêm `js/working-set.js` vào mảng `SHELL` và nâng `VERSION` để đảm bảo tải đồng bộ ES Module.

### 4. Yêu cầu phi chức năng (Non-Functional Requirements)

*   **Bảo mật & Phân quyền:** `workspace.snapshot` luôn thực thi kiểm tra token và phạm vi R3 ở Backend; `sessionStorage` chỉ lưu dữ liệu thuộc phạm vi quyền của người đang đăng nhập và bị xóa sạch khi đăng xuất (`auth.clear()`).
*   **Hiệu năng & Băng thông:** Snapshot Active hiện tại (~387 việc, ~376 KH) ước lượng ~120–150 KB JSON raw (~25–35 KB gzip qua HTTPS Render/Google), tải 1 lần và tái sử dụng cho hàng chục thao tác lọc kế tiếp.
*   **Khả năng thoái lui (Rollback / Fallback):** Nếu snapshot vượt `SNAPSHOT_MAX_TASKS = 2500` hoặc lỗi tải snapshot, Frontend tự động fallback về `task.list` / `customer.list` / `dashboard.overview` trên Server mà không làm gián đoạn nghiệp vụ.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Tối ưu thuần Server-side (Giữ nguyên phân trang và lọc trên GAS)
*   **Pros**: Không cần thêm logic lọc/tính KPI ở Frontend (`working-set.js`), không có rủi ro lệch dữ liệu (stale) giữa trình duyệt và máy chủ, không đổi hợp đồng API.
*   **Cons**: Mỗi lần KSV/BGD/Admin đổi bộ lọc hoặc chuyển trang vẫn phải gửi 1 HTTP `POST` mới qua `302 Redirect` tới Google Apps Script (độ trễ 1.5–4 giây trên Android 4G và khi GAS cold start).
*   **Reason for Rejection**: Rejected by author: không giải quyết được nguyên nhân chậm cốt lõi trên Android 4G và mạng cơ quan khi người dùng thao tác lọc liên tục.

### Alternative B: Client Working Set toàn phần (Tải cả dữ liệu Active và Archived)
*   **Pros**: Thống nhất 1 đường chạy duy nhất cho mọi trạng thái, kể cả khi người dùng mở xem dữ liệu đã lưu trữ.
*   **Cons**: Dữ liệu đã lưu trữ tăng liên tục theo thời gian vận hành (sau 1–2 năm có thể lên tới hàng nghìn/chục nghìn dòng), làm phình kích thước payload snapshot, tốn băng thông 4G và vượt ngưỡng tối ưu khi lọc trên RAM trình duyệt.
*   **Reason for Rejection**: Rejected by author: chỉ dữ liệu Active mới có tần suất mở/lọc cao; dữ liệu `Đã lưu trữ` ít truy cập hơn nên giữ ở Server-side giúp Working Set luôn gọn nhẹ.

### Alternative C: Chuyển Backend / CSDL sang Supabase (PostgreSQL) hoặc Cloud Run
*   **Pros**: Loại bỏ hoàn toàn cold start của GAS, `302 Redirect`, giới hạn `ScriptLock` và trần `CacheService` ~800 KB/bảng; truy vấn lọc SQL rất nhanh.
*   **Cons**: Phát sinh chi phí vận hành hạ tầng, phức tạp hóa triển khai/bảo trì và thay đổi nơi lưu trữ dữ liệu khỏi Google Workspace hiện hữu.
*   **Reason for Rejection**: Rejected by author: vi phạm ràng buộc cứng của dự án là giữ nguyên Google Apps Script + Google Sheets (chi phí 0 đồng).

--------------------------------------------------------------------------------

## Detailed Implementation

Toàn bộ các thay đổi được chia thành 4 nhóm theo thứ tự phụ thuộc (Backend → Frontend → Build/Tests → Tài liệu), đảm bảo không làm gián đoạn luồng hiện hành và có fallback an toàn:

1. **Cấu hình & Backend (`app/backend/src/`)**
   * `app/backend/src/00_Namespace.js`: Thêm hằng `SNAPSHOT_MAX_TASKS: 2500` vào `Q.Config` để giới hạn kích thước tối đa của Working Set Active.
   * `app/backend/src/11_Driver_Sheet.js`: Bổ sung hàm `versions(tables)` đọc hàng loạt khóa `ver:<bảng>` từ `CacheService` trong một lượt `cacheGetAll` (trả về chuỗi ghép ổn định, không tốn thêm lời gọi Sheets).
   * `app/backend/src/40_Svc_Tasks.js`: Trong `T.list`, bỏ lời gọi đồng bộ `Q.MailService.statusMap(...)` khi `p.includeMail !== true`, trả về `mailStatuses: {}` để không kéo đọc bảng `EmailOutbox` trong luồng tải danh sách.
   * `app/backend/src/44_Svc_Dashboard.js`: Bổ sung `Dash.snapshot(ctx)` kiểm tra quyền đăng nhập, lọc `P.visibleTasks(ctx)` và `P.visibleCustomers(ctx)` chỉ lấy bản ghi Active (`!archived_at`), tính `archivedByAssignee` từ tập việc đã lưu trữ trong phạm vi quyền, đính kèm danh sách `users` gọn, `today`, `isDirector`, `orgUnits` và `dataVer`. Nếu tổng số task Active vượt `SNAPSHOT_MAX_TASKS`, trả về `{ truncated: true, dataVer }` thay vì mảng dữ liệu lớn.
   * `app/backend/src/80_Pipeline.js`: Đính kèm `dataVer` (từ `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`) vào trường `meta` của phản hồi cho các request đã xác thực.
   * `app/backend/src/90_Router.js`: Đăng ký route đọc `'workspace.snapshot': { fn: Q.DashboardService.snapshot }` vào bảng `ACTIONS`.

2. **Frontend Working Set & Giao diện (`app/frontend/`)**
   * `[NEW] app/frontend/js/working-set.js`: Tạo module quản lý Working Set (`RAM` + `sessionStorage` khóa theo `user.email`), hỗ trợ SWR nền (`ttl = 45000–60000 ms`), nhận `onServerVersion(dataVer)` để đánh dấu stale khi có biến động dữ liệu, và cung cấp 3 hàm truy vấn thuần tại trình duyệt: `queryTasks(filters)`, `queryCustomers(filters)`, `computeDashboard(params)` khớp logic `44_Svc_Dashboard.js`.
   * `app/frontend/js/api.js`: Trong `call()`, khi nhận `res.meta.dataVer`, chuyển cho `workingSet.onServerVersion(res.meta.dataVer)` (và khi một thao tác ghi thành công, đánh dấu stale cho Working Set ngay lập tức).
   * `app/frontend/js/auth.js`: Gọi `workingSet.clear()` trong `clear()` khi đăng xuất để xóa sạch dữ liệu phiên khỏi `sessionStorage`.
   * `app/frontend/js/main.js`: Trong `schedulePrefetch()`, bổ sung gọi nền `workingSet.prefetch()` khi `inflightCount() === 0` và không bật tiết kiệm dữ liệu (`saveData`), giúp KSV/Admin có sẵn dữ liệu trước khi chuyển tab.
   * `app/frontend/js/views/tasks.js`: Dùng `workingSet.queryTasks(f)` cho danh sách Active để lọc, tìm kiếm không dấu, sắp xếp và phân trang tức thì; giữ gọi bất đồng bộ `api.callCached('mail.status', { taskIds })` cho 20 dòng đang hiển thị; tự động chuyển về `api.callSWR('task.list', ...)` nếu `f.status === 'archived'` hoặc snapshot bị `truncated`.
   * `app/frontend/js/views/customers.js`: Dùng `workingSet.queryCustomers(f)` cho danh sách Active; tự động chuyển về `api.callSWR('customer.list', ...)` nếu lọc bản lưu trữ hoặc snapshot `truncated`.
   * `app/frontend/js/views/dashboard.js`: Dùng `workingSet.computeDashboard({ orgUnit, assigneeUserId })` để tính lại KPI, `byStatus`, `byAssignee` (kèm cột `Lưu trữ`), `director` và `upcoming` ngay trên trình duyệt khi đổi bộ lọc; fallback về `dashboard.overview` nếu snapshot `truncated`.
   * `app/frontend/sw.js`: Thêm `'js/working-set.js'` vào `SHELL` và tăng `VERSION` để trình duyệt tải đồng bộ toàn bộ ES Module.

3. **Build & Kiểm thử tự động (`app/`)**
   * `app/frontend/demo/backend.bundle.js`: Sinh lại bằng `node tools/build.js demo` để chế độ demo hỗ trợ `workspace.snapshot`.
   * `app/tests/api.test.js`: Bổ sung test kiểm tra `workspace.snapshot` tuân thủ phạm vi R3 (`CBTD`, `KSV`, `BGD`, `Admin`), test ngưỡng `truncated`, và kiểm tra `computeDashboard` khớp số liệu `dashboard.overview`.
   * `app/tests/gas-runtime.test.js`: Kiểm tra `task.list` không đọc bảng `EmailOutbox` và `meta.dataVer` thay đổi khi ghi `Tasks`/`Customers`/`TaskAssignees`.
   * `app/tests/characterization.test.js` & `app/tests/golden/characterization.json`: Bổ sung `workspace.snapshot` vào kịch bản kiểm thử hành vi và cập nhật golden (`UPDATE_GOLDEN=1`) để đảm bảo bao phủ 100% action trong `90_Router.js`.

4. **Tài liệu kỹ thuật (`app/docs/`)**
   * `app/docs/API.md`: Bổ sung mô tả action `workspace.snapshot`, tham số `includeMail` của `task.list` và trường `meta.dataVer`.
   * `app/docs/ARCHITECTURE.md`: Cập nhật sơ đồ kiến trúc Hybrid (Working Set + `mail.status` bất đồng bộ).
