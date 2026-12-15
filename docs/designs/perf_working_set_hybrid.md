# Tối ưu hiệu năng mở và lọc danh sách (KSV / BGD / Admin)

*   **Author:** binhlongduy-ai (Nguyễn Bình)
*   **Status:** Proposed (Goldfish Resolved)
*   **Date:** 2026-12-16

--------------------------------------------------------------------------------

## Overview

Thiết kế phương án tối ưu hiệu năng cho 3 màn hình có lưu lượng đọc và lọc cao nhất của nhóm **KSV / BGD / Admin**: **Công việc** (`task.list`), **Khách hàng** (`customer.list`) và **Tổng quan** (`dashboard.overview`), trong ràng buộc bắt buộc giữ nguyên hạ tầng **Google Apps Script (GAS) + Google Sheets** với chi phí vận hành 0 đồng (giao diện tĩnh phát hành qua Render Static Host).

Thay vì gửi một HTTP `POST` mới tới GAS mỗi khi người dùng đổi bộ lọc, gõ tìm kiếm hoặc chuyển trang, hệ thống chuyển sang **Mô hình Hybrid**: tải một **Working Set dữ liệu Active** gọn nhẹ về trình duyệt (có kiểm soát phiên bản `meta.dataVer` và SWR), thực thi lọc/sắp xếp/tính KPI ngay trên RAM trình duyệt, đồng thời gỡ `EmailOutbox` (`mailStatuses`) khỏi luồng tải chính và giữ tra cứu dữ liệu `Đã lưu trữ` trên máy chủ.

## The Problem

Qua kiểm tra mã nguồn hiện hành (`@45` / `qlcv-v36`), độ trễ khi `KSV / BGD / Admin` mở và lọc danh sách trên Web PC và Android 4G đến từ 4 nút thắt kết hợp:

1. **Gọi mạng theo từng tổ hợp bộ lọc:** `tasks.js`, `customers.js` và `dashboard.js` tạo cache key theo từng bộ tham số (`orgUnit`, `assigneeUserId`, `status`, `priority`, `q`, `page`). Khi đổi bộ lọc, trình duyệt bị cache miss và phải gửi request mới tới GAS Web App (chịu thêm 1 bước `302 Redirect` sang `script.googleusercontent.com` và cold start V8 từ 1.5–4 giây).
2. **Không nạp trước cho KSV và Admin:** `app.bootstrap` chỉ nạp dữ liệu màn hình khởi đầu (`reviews` cho KSV, `admin` cho Admin), nên khi chuyển sang `Tổng quan`, `Công việc` hoặc `Khách hàng`, người dùng phải đợi tải lần đầu từ đầu.
3. **Đọc thừa `EmailOutbox` trong `task.list`:** `40_Svc_Tasks.js` gọi đồng bộ `Q.MailService.statusMap(...)`, kéo theo đọc toàn bộ bảng `EmailOutbox` (chứa cột `html_body`/`text_body` kích thước lớn). Khi `EmailOutbox` chạm trần `CacheService` (8 mảnh × 85.000 ký tự, `CACHE_SKIP`), mỗi lần mở danh sách công việc đều phải đọc thẳng Google Sheets.
4. **Hủy cache toàn cục khi ghi (`bumpVer`):** Bất kỳ thao tác ghi nào làm thay đổi `ver:<bảng>` trong `CacheService` đều khiến toàn bộ người dùng khác bị cache miss ở request kế tiếp.

## Goals

*   **G1 — Phản hồi lọc và chuyển trang tức thì (< 50 ms cho dữ liệu chính):** Mọi thao tác tìm kiếm, lọc theo Đơn vị/CBTD/Trạng thái/Ưu tiên/Quá hạn và phân trang trên dữ liệu Active ở 3 màn hình (`Công việc`, `Khách hàng`, `Tổng quan`) chạy trực tiếp trên trình duyệt (0 request mạng cho dữ liệu công việc/khách hàng/KPI chính; riêng badge trạng thái Email trên bảng Công việc tiếp tục nạp nền bất đồng bộ qua `mail.status` có cache 45 giây theo `taskIds`).
*   **G2 — Cắt bỏ `EmailOutbox` khỏi đường dẫn tải danh sách:** Tách `mailStatuses` khỏi `task.list` và nạp bất đồng bộ sau khi bảng đã hiển thị.
*   **G3 — Giữ nguyên phân quyền R3 và độ tươi dữ liệu:** Backend vẫn lọc phạm vi quyền (`P.visibleTasks`, `P.visibleCustomers`) trước khi trả Working Set; mọi phản hồi API gắn `meta.dataVer` để trình duyệt phát hiện dữ liệu thay đổi và làm mới ngầm.
*   **G4 — Giữ nguyên 100% hạ tầng GAS + Sheets:** Không phát sinh chi phí máy chủ ngoài, không phá vỡ luồng ghi dữ liệu hiện tại (`Env.lock`, `requestId` idempotency) và giữ nguyên 111/111 kiểm thử hiện có.

## Non-Goals

*   **NG1:** Không di chuyển dữ liệu sang PostgreSQL, Supabase, Cloud Run hay cơ sở dữ liệu trả phí khác.
*   **NG2:** Không nạp dữ liệu `Đã lưu trữ` (`archived_at != ''`), `TaskUpdates`, `AuditLogs` hay `EmailOutbox` vào Working Set phía trình duyệt.
*   **NG3:** Không thay đổi cơ chế ghi dữ liệu (`task.create`, `progress.submit`, `progress.review`) hay quy tắc nghiệp vụ R1–R17.

## Open Questions

*   Không còn câu hỏi mở chặn thiết kế; toàn bộ các điểm (chọn Mô hình Hybrid, tính `Tổng quan` trên Client cho `KSV / BGD / Admin`, tách `mailStatuses` bất đồng bộ) đã được thống nhất trong [concepts_brief.md](./concepts_brief.md).

## Critical User Journeys (CUJs)

### CUJ 1: KSV / BGD / Admin mở và lọc danh sách Công việc hoặc Khách hàng
*   **Given**: Người dùng đăng nhập với vai trò `KSV`, `BGD` hoặc `Admin`; Working Set dữ liệu Active đã được nạp (hoặc tải qua `ensureReady()`).
*   **When**: Người dùng mở tab `Công việc` / `Khách hàng`, gõ từ khóa tìm kiếm, chọn lọc Đơn vị / Cán bộ / Trạng thái / Ưu tiên, hoặc bấm chuyển trang.
*   **Then**: Giao diện hiển thị kết quả đã lọc/phân trang ngay trên trình duyệt (< 50 ms, không gọi mạng cho dữ liệu chính); cột trạng thái Email trên bảng Công việc tự cập nhật sau 1 nhịp qua `mail.status` (nếu `mail.status` lỗi mạng thì bỏ qua im lặng không làm hỏng bảng). Nếu người dùng chọn trạng thái `Đã lưu trữ` hoặc `workspace.snapshot` báo `truncated: true` / lỗi tải, hệ thống tự động fallback sang gọi API `task.list` / `customer.list` trên máy chủ như hiện tại.

### CUJ 2: BGD / KSV / Admin lọc màn hình Tổng quan theo Đơn vị hoặc CBTD
*   **Given**: Người dùng đăng nhập với vai trò `KSV`, `BGD` hoặc `Admin` đang ở màn hình `Tổng quan` (`#/dashboard`) với Working Set đã sẵn sàng (riêng vai trò `CBTD` giữ nguyên gọi `dashboard.overview` từ máy chủ để bảo toàn số liệu toàn đơn vị).
*   **When**: Người dùng thay đổi bộ lọc `Đơn vị` hoặc `Cán bộ tín dụng`.
*   **Then**: Toàn bộ KPI (`Đang thực hiện`, `Chưa bắt đầu`, `Hoàn thành`, `Quá hạn`, `Tới hạn hôm nay`, `Tỷ lệ hoàn thành`, `Khách hàng` theo quy tắc `44_Svc_Dashboard.js` L64–66, `Chờ duyệt`), bảng phân công theo CBTD (gồm cả cột `Lưu trữ` theo từng `orgUnit`), danh sách `Việc ưu tiên cần chỉ đạo` và `Sắp đến hạn` được tính lại ngay trên trình duyệt. Nếu snapshot bị `truncated: true` hoặc lỗi tải, màn hình tự fallback về `dashboard.overview` trên máy chủ.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Tổng quan luồng dữ liệu (Mô hình Hybrid)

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

1. **Endpoint mới `workspace.snapshot` (`90_Router.js`, `44_Svc_Dashboard.js`):**
   * Chạy không khóa (`read-only`), kiểm tra đăng nhập và từng quyền RBAC (`P.has(ctx, 'task.view')`, `P.has(ctx, 'customer.view')`, `P.has(ctx, 'dashboard.view')`), áp dụng đúng bộ lọc phạm vi `P.visibleTasks(ctx)` và `P.visibleCustomers(ctx)` (đảm bảo R3).
   * Chỉ lấy bản ghi **Active** (`!t.archived_at`, `!c.archived_at`). Nếu tổng số task active vượt ngưỡng an toàn `SNAPSHOT_MAX_TASKS` (mặc định `2500`), trả về cờ `{ truncated: true, dataVer }` để Frontend tự động chuyển sang gọi Server-side.
   * **Cấu trúc phản hồi (`workspace.snapshot`):**
     * `dataVer`: chuỗi phiên bản ghép từ `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`, `ver:Users`.
     * `today`: ngày hiện tại theo múi giờ `+07:00` (`YYYY-MM-DD`).
     * `tasks`: mảng DTO tương thích `Q.Presenters.tasks` (gồm object lồng `customer: { customerId, name, phone }`, `primary: { userId, name }`, `collaborator: { userId, name } | null`, `orgUnits`: mảng các đơn vị từ mọi phân công hiệu lực theo `P.taskIdsForUnit`, `overdue`, `archived`, `taskId`, `taskCode`, `title`, `priority`, `status`, `dueAt`, `createdAt`, `updatedAt`, `approvedProgress`, `pendingUpdates`; lược bỏ trường văn bản dài `description`).
     * `customers`: mảng DTO gọn (`customerId`, `customerCode`, `name`, `type`, `phone`, `email`, `taxCode`, `status`, `orgUnit`, `companyRepresentative`, `updatedAt`).
     * `archivedByAssignee`: map lồng `{ [orgUnit]: { [userId]: số_việc_đã_lưu_trữ } }` để màn hình `Tổng quan` hiển thị chính xác cột `Lưu trữ` theo từng `orgUnit` và CBTD.
     * `users`: danh sách cán bộ (`userId`, `fullName`, `employeeCode`, `orgUnit`, `roleCode`, `status`), giữ thêm các user `inactive` nếu còn công việc liên quan.
2. **Gỡ `EmailOutbox` khỏi đường dẫn chính của `task.list` (`40_Svc_Tasks.js`):**
   * Trong `Q.TaskService.list`, bỏ lời gọi đồng bộ `Q.MailService.statusMap(...)` (chỉ trả `mailStatuses: {}` trừ khi `p.includeMail === true`), giúp `task.list` không bị kéo đọc toàn bảng `EmailOutbox` và tránh `CACHE_SKIP`.
3. **Gắn `meta.dataVer` qua hook tách lớp (`80_Pipeline.js`, `44_Svc_Dashboard.js`):**
   * `80_Pipeline.js` không hardcode tên bảng nghiệp vụ mà gọi một `metaProvider` đăng ký từ tầng Service (`Q.Pipeline.setMetaProvider(...)`). `44_Svc_Dashboard.js` đăng ký provider đọc 4 khóa `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`, `ver:Users` trong một lượt `cacheGetAll` (không gọi `cachePut`, mặc định `'0'` nếu thiếu khóa). Khi `meta.dataVer` đổi hoặc sau thao tác ghi, Working Set tự làm mới ngầm và kích hoạt render lại màn hình đang mở.

### 3. Thay đổi phía Frontend (SPA + PWA)

1. **Module mới `app/frontend/js/working-set.js`:**
   * Tích hợp với luồng SWR/cache hiện có, lưu RAM + `sessionStorage` (khóa theo `String(user.email).toLowerCase()`, bọc `try/catch` phòng `QuotaExceededError` — fallback RAM nếu đầy). Lắng nghe biến động từ `api.js` qua callback (`api.onMeta` / `api.onWrite`) để tránh vòng lặp import ES Module.
   * Cung cấp `ensureReady()` gộp promise `workspace.snapshot` đang chạy (dedup in-flight khi user mở tab sớm trong 3 giây đầu) và tự kích hoạt render lại `swrLoader` khi SWR nền nhận `dataVer` mới.
   * Cung cấp 3 hàm truy vấn thuần tại trình duyệt:
     * `queryTasks(filters)`: lọc `orgUnit` (theo `t.orgUnits`), `assigneeUserId`, `status`, `priority`, `overdue`, `mine` (`primary.userId === me || collaborator.userId === me`), `customerId`, tìm kiếm không dấu (`norm`), sắp xếp (`dueAt`, `createdAt`, `updatedAt`, `priority`) và phân trang (`20` dòng/trang).
     * `queryCustomers(filters)`: lọc `orgUnit`, `assigneeUserId` (dựa trên tập `tasks` Active trong Working Set), `type`, `status`, tìm kiếm không dấu và phân trang.
     * `computeDashboard({ orgUnit, assigneeUserId, role, userOrgUnit, canReview, canViewDirector })`: chỉ dùng cho `KSV / BGD / Admin`; tính lại toàn bộ `kpis` (với `kpis.customers` theo đúng quy tắc `44_Svc_Dashboard.js` L64–66, `pendingReviews` khi `canReview`), `byStatus`, `byAssignee` (kèm `archivedByAssignee[orgUnit]`), `director.items` (khi `canViewDirector`) và `upcoming`.
2. **Cập nhật 3 màn hình (`tasks.js`, `customers.js`, `dashboard.js`):**
   * `tasks.js` và `customers.js`: khi truy vấn dữ liệu Active (và không bị `truncated`), gọi `workingSet` qua `swrLoader` để lọc/phân trang ngay `< 50 ms`; trên `tasks.js` giữ gọi bất đồng bộ `api.callCached('mail.status', { taskIds })` cho 20 dòng đang xem; fallback về Server khi `status === 'archived'` (`tasks.js`) hoặc `truncated: true`.
   * `dashboard.js`: dùng `workingSet.computeDashboard(...)` cho `KSV / BGD / Admin`; giữ nguyên `api.callSWR('dashboard.overview', ...)` cho vai trò `CBTD` hoặc khi snapshot `truncated`.
3. **Nạp trước sau `app.bootstrap` (`main.js`):**
   * Trong `schedulePrefetch()`, nếu không bật `navigator.connection.saveData` và `inflightCount() === 0`, gọi nền `workingSet.prefetch()` (thay thế lời gọi `customer.list` thừa trong `prefetchLookups()` đối với `KSV/BGD/Admin`).
4. **Cập nhật `sw.js`:**
   * Thêm `js/working-set.js` vào mảng `SHELL` và nâng `VERSION` để đảm bảo tải đồng bộ ES Module.

### 4. Yêu cầu phi chức năng (Non-Functional Requirements)

*   **Bảo mật & Phân quyền:** `workspace.snapshot` luôn thực thi kiểm tra token và phạm vi R3 ở Backend; `sessionStorage` chỉ lưu dữ liệu thuộc phạm vi quyền của người đang đăng nhập và bị xóa sạch khi đăng xuất qua `logout()` (`main.js`), `auth.onSessionExpired` và `demoReset()` (`api.js`).
*   **Hiệu năng & Băng thông:** Snapshot Active hiện tại (~387 việc, ~376 KH) ước lượng ~120–150 KB JSON raw (~25–35 KB gzip qua HTTPS của Google Apps Script), tải 1 lần và tái sử dụng cho hàng chục thao tác lọc kế tiếp.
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

1. **Cấu hình & Backend (`app/backend/src/`, `app/backend/dev/`)**
   * `app/backend/src/00_Namespace.js`: Thêm hằng `SNAPSHOT_MAX_TASKS: 2500` vào `Q.Config` để giới hạn kích thước tối đa của Working Set Active.
   * `app/backend/src/11_Driver_Sheet.js`: Bổ sung hàm `versions(tables)` chỉ đọc `cacheGetAll` cho các khóa `ver:<bảng>` (tuyệt đối không gọi `cachePut` trên request đọc; trả mặc định `'0'` nếu thiếu khóa).
   * `app/backend/dev/Env_Memory.js`: Bổ sung `versions(tables)` và cập nhật `ver:<bảng>` khi ghi dữ liệu cho `Q.MemoryDriver`, đảm bảo chế độ Demo và toàn bộ kiểm thử Node hoạt động đồng nhất với GAS.
   * `app/backend/src/40_Svc_Tasks.js`: Trong `Q.TaskService.list`, bỏ lời gọi đồng bộ `Q.MailService.statusMap(...)` khi `p.includeMail !== true`, trả về `mailStatuses: {}` để không kéo đọc bảng `EmailOutbox` trong luồng tải danh sách.
   * `app/backend/src/44_Svc_Dashboard.js`: Bổ sung `Dash.snapshot(ctx)` kiểm tra quyền RBAC (`task.view`, `customer.view`, `dashboard.view`), lọc `P.visibleTasks(ctx)` và `P.visibleCustomers(ctx)` chỉ lấy bản ghi Active (`!archived_at`), xuất `tasks` dạng object lồng tương thích `Q.Presenters.tasks` kèm mảng `orgUnits`, tính `archivedByAssignee[orgUnit][userId]`, đính kèm `users` (gồm cả user `inactive` còn task liên quan), `today`, `isDirector`, `orgUnits` và `dataVer` (4 bảng); trả `{ truncated: true, dataVer }` nếu vượt `SNAPSHOT_MAX_TASKS`; đồng thời đăng ký `metaProvider` cho `80_Pipeline.js`.
   * `app/backend/src/80_Pipeline.js`: Hỗ trợ `setMetaProvider(fn)` (tách lớp, không hardcode tên bảng nghiệp vụ) để đính kèm `meta.dataVer` vào phản hồi cho các request đã xác thực.
   * `app/backend/src/90_Router.js`: Đăng ký route đọc `'workspace.snapshot': { fn: Q.DashboardService.snapshot }` vào bảng `ACTIONS`.

2. **Frontend Working Set & Giao diện (`app/frontend/`)**
   * `[NEW] app/frontend/js/working-set.js`: Tạo module quản lý Working Set (`RAM` + `sessionStorage` khóa theo `String(user.email).toLowerCase()`, bọc `try/catch` phòng `QuotaExceededError`), hỗ trợ `ensureReady()` (dedup promise đang chạy), SWR nền (`45000–60000 ms`, tự render lại `swrLoader` khi nhận `dataVer` mới), đăng ký qua callback để tránh import vòng tròn với `api.js`, và cung cấp `queryTasks`, `queryCustomers`, `computeDashboard`.
   * `app/frontend/js/api.js`: Hỗ trợ hook `onWrite` (ngoài `onMeta` có sẵn) và gọi `workingSet.clear()` trong `demoReset()` khi đổi người dùng demo, không import trực tiếp `working-set.js`.
   * `app/frontend/js/main.js`: Trong `logout()` và `auth.onSessionExpired` gọi `workingSet.clear()`; kết nối `api.onMeta` / `api.onWrite` tới `workingSet`; trong `schedulePrefetch()` gọi nền `workingSet.prefetch()` (thay cho lời gọi `customer.list` thừa trong `prefetchLookups()` đối với `KSV/BGD/Admin`).
   * `app/frontend/js/views/tasks.js`: Dùng `workingSet.queryTasks(f)` qua `swrLoader` cho danh sách Active; giữ gọi bất đồng bộ `api.callCached('mail.status', { taskIds })` cho 20 dòng đang xem; fallback về `api.callSWR('task.list', ...)` nếu `f.status === 'archived'` hoặc snapshot bị `truncated`.
   * `app/frontend/js/views/customers.js`: Dùng `workingSet.queryCustomers(f)` qua `swrLoader` cho danh sách Active; fallback về `api.callSWR('customer.list', ...)` nếu snapshot `truncated` hoặc lỗi tải.
   * `app/frontend/js/views/dashboard.js`: Dùng `workingSet.computeDashboard({ orgUnit, assigneeUserId, role, userOrgUnit, canReview, canViewDirector })` cho `KSV / BGD / Admin`; giữ `api.callSWR('dashboard.overview', ...)` cho `CBTD` hoặc khi snapshot `truncated`.
   * `app/frontend/sw.js`: Thêm `'js/working-set.js'` vào `SHELL` và tăng `VERSION` để trình duyệt tải đồng bộ toàn bộ ES Module.

3. **Build & Kiểm thử tự động (`app/`)**
   * `app/frontend/demo/backend.bundle.js`: Sinh lại bằng `node tools/build.js demo` để chế độ demo hỗ trợ `workspace.snapshot`.
   * `app/tests/api.test.js`: Bổ sung test kiểm tra `workspace.snapshot` tuân thủ phạm vi R3 (`CBTD`, `KSV`, `BGD`, `Admin`), test ngưỡng `truncated`, và **parity test** đối chiếu `queryTasks` / `queryCustomers` / `computeDashboard` khớp 100% kết quả `TaskService.list` / `CustomerService.list` / `DashboardService.overview`.
   * `app/tests/gas-runtime.test.js`: Kiểm tra `task.list` không đọc bảng `EmailOutbox` và `meta.dataVer` thay đổi khi ghi `Tasks`/`Customers`/`TaskAssignees`/`Users`.
   * `app/tests/characterization.test.js` & `app/tests/golden/characterization.json`: Bổ sung `workspace.snapshot` vào kịch bản kiểm thử hành vi và cập nhật golden (`UPDATE_GOLDEN=1`) để đảm bảo bao phủ 100% action trong `90_Router.js`.

4. **Tài liệu kỹ thuật (`app/docs/`)**
   * `app/docs/API.md`: Bổ sung mô tả action `workspace.snapshot`, tham số `includeMail` của `task.list` và trường `meta.dataVer`.
   * `app/docs/ARCHITECTURE.md`: Cập nhật sơ đồ kiến trúc Hybrid (Working Set + `mail.status` bất đồng bộ).

