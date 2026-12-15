# Báo cáo Tổng hợp Goldfish Review (`Consolidated Review Report`)

*   **Tài liệu đánh giá:** [`perf_working_set_hybrid.md`](file:///d:/QLCV_LH_Code/QLCV_GG/docs/designs/perf_working_set_hybrid.md) (`Lines 1-178`)
*   **Ngữ cảnh đối chiếu (`GoldfishContext`):** `40_Svc_Tasks.js`, `44_Svc_Dashboard.js`, `11_Driver_Sheet.js`, `tasks.js`, `dashboard.js`
*   **Ngày lập:** 2026-12-16
*   **Phạm vi thực thi:** Uninterrupted Full Flow — 5 vòng phản biện độc lập (Stage 5 Initial Zoom Out, Stage 6 Comprehension, Stage 7 Critic, Stage 8 Intermediate Zoom Out, Stage 9 Implementation Readiness).

---

## Tóm tắt Điều hành

Quá trình phản biện qua 5 vòng phát hiện **5 Blocker nghiêm trọng**, **9 Major** và **4 Nit** (đã khử trùng lặp giữa các vòng). Bản thiết kế hiện tại **chưa sẵn sàng để lập trình ngay** nếu chưa xử lý các Blocker về: (1) mâu thuẫn phạm vi quyền `CBTD` trên `Tổng quan`, (2) thiếu `ver:Users` trong `meta.dataVer`, (3) thiếu `versions()` trên `MemoryDriver` cho Node test/Demo, (4) tham chiếu sai hàm `auth.clear()` và nguy cơ import vòng tròn ES Module, và (5) sai lệch hợp đồng DTO (`Tasks.orgUnit` tính từ tất cả phân công hiệu lực, cấu trúc lồng `customer`/`primary`/`collaborator`, và quyền RBAC trong `Dash.snapshot` / `computeDashboard`).

---

## Danh sách Phát hiện Hợp nhất (Ưu tiên Blocker → Major → Nit)

### 🔴 Blockers (Bắt buộc sửa trước khi triển khai)

#### B1. Lệch phạm vi dữ liệu `CBTD` trên màn hình `Tổng quan` (`dashboard.js` vs `44_Svc_Dashboard.js`)
*   **Nguồn:** Stage 7 (#2), Stage 8 (#1)
*   **Phạm vi:** `perf_working_set_hybrid.md` (Goals G3, CUJ 2, Technical Plan L90, L110, L166)
*   **Vấn đề:** Thiết kế quy định `workspace.snapshot` lọc theo `P.visibleTasks(ctx)` (trong đó `CBTD` chỉ nhận việc được giao cho cá nhân), nhưng lại chuyển `dashboard.js` sang `workingSet.computeDashboard(...)`. Trong mã nguồn thực tế (`44_Svc_Dashboard.js` L31–37), màn hình `Tổng quan` của `CBTD` hiển thị số liệu **toàn đơn vị (`org_unit`)** tương đương `KSV`.
*   **Hành động:** Chốt rõ `workspace.snapshot` + `computeDashboard` chỉ áp dụng cho `KSV / BGD / Admin` (đúng tiêu đề tài liệu), còn vai trò `CBTD` giữ nguyên gọi `dashboard.overview` trên Server (hoặc cấp riêng tập nhiệm vụ theo `org_unit` cho màn hình `Tổng quan`).

#### B2. Thiếu `ver:Users` trong `meta.dataVer` dẫn đến dữ liệu cán bộ bị cũ ngầm
*   **Nguồn:** Stage 7 (#1), Stage 8 (#4)
*   **Phạm vi:** `perf_working_set_hybrid.md` (Technical Plan L93, L98, L102, L156)
*   **Vấn đề:** `workspace.snapshot` trả về danh sách `users` để lọc theo CBTD và tính bảng khối lượng theo cán bộ, nhưng `dataVer` chỉ ghép từ `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`. Khi Admin tạo mới, chuyển đơn vị hoặc khóa user (`user.create` / `user.update`), `dataVer` không đổi nên client giữ dữ liệu cán bộ cũ.
*   **Hành động:** Bổ sung `ver:Users` vào danh sách khóa tạo `dataVer` ở cả `workspace.snapshot` và `meta.dataVer`.

#### B3. Thiếu hỗ trợ `versions(tables)` trên `MemoryDriver` (`Env_Memory.js`), chặn Node test và Demo
*   **Nguồn:** Stage 9 (#2)
*   **Phạm vi:** `perf_working_set_hybrid.md` (L153, L156, L172)
*   **Vấn đề:** `11_Driver_Sheet.js` thoát sớm khi `typeof SpreadsheetApp === 'undefined'`. Node test (`gas-runtime.test.js`, `api.test.js`, `characterization.test.js`) và Demo dùng `Q.MemoryDriver` (`app/backend/dev/Env_Memory.js`), vốn chưa có hàm `versions(tables)` và chưa tăng `ver:<bảng>` khi ghi.
*   **Hành động:** Đặc tả rõ việc cài đặt `versions(tables)` và `bumpVer` đồng bộ cho cả `SheetDriver` lẫn `MemoryDriver` (hoặc đặt qua interface chung của `Q.Driver`).

#### B4. Tham chiếu sai hàm `auth.clear()` và nguy cơ vòng lặp import ES Module
*   **Nguồn:** Stage 7 (#3), Stage 9 (#1)
*   **Phạm vi:** `perf_working_set_hybrid.md` (L122, L161–162)
*   **Vấn đề:** `app/frontend/js/auth.js` không có hàm `clear()` (dọn cache nằm ở `logout()` trong `main.js` và `auth.onSessionExpired`). Ngoài ra, `api.js` đã import `auth.js`; nếu `auth.js`/`api.js` import trực tiếp `working-set.js` trong khi `working-set.js` import `api.js`, sẽ tạo vòng lặp import ES Module.
*   **Hành động:** Gọi `workingSet.clear()` trong `logout()` (`main.js`) / `demoReset()` (`api.js`), và dùng cơ chế callback (`api.onMeta` / `api.onWrite`) để cập nhật `dataVer` mà không tạo phụ thuộc vòng tròn.

#### B5. Hợp đồng DTO của `workspace.snapshot` chưa khớp `tasks.js`, `customers.js` và `44_Svc_Dashboard.js`
*   **Nguồn:** Stage 6 (#2), Stage 7 (#5, #8), Stage 9 (#3, #4)
*   **Phạm vi:** `perf_working_set_hybrid.md` (L95–98, L108, L110, L155, L160, L164–166)
*   **Vấn đề:**
    1. Bảng `Tasks` không có cột `org_unit`; `P.taskIdsForUnit` (`21_Access.js` L115–120) tính đơn vị theo **cả `primary` và `collaborator`**, không phải 1 chuỗi `orgUnit` đơn lẻ.
    2. `tasks.js` và `dashboard.js` đọc object lồng nhau (`t.customer.name`, `t.primary.name`, `t.collaborator.name`, `t.overdue`, `t.archived`), không phải trường phẳng (`customerName`, `customerPhone`).
    3. `Dash.snapshot(ctx)` thiếu kiểm tra RBAC chi tiết (`task.view`, `customer.view`, `dashboard.view`), còn `computeDashboard` thiếu tham số `role`, `userOrgUnit`, `canReview`, `canViewDirector` và danh sách user `inactive` còn task liên quan; `archivedByAssignee` dạng map phẳng sẽ cộng sai khi BGD lọc theo `orgUnit` nếu CBTD từng có việc ở đơn vị khác.
*   **Hành động:** Chuẩn hóa schema JSON tường minh cho `workspace.snapshot` (dùng mảng `orgUnits` trên mỗi task hoặc tra từ `primary`+`collaborator`, cấu trúc DTO tương thích `Presenters.tasks`, `archivedByAssignee` tách theo `[orgUnit][userId]`, và giữ user `inactive` nếu còn task liên quan).

---

### 🟡 Majors (Cần làm rõ và xử lý trong thiết kế)

#### M1. Nhân đôi toàn bộ logic nghiệp vụ giữa GAS (`40_Svc_Tasks.js`, `44_Svc_Dashboard.js`) và Client (`working-set.js`)
*   **Nguồn:** Stage 5 (#1), Stage 8 (#3)
*   **Vấn đề:** Cài đặt lại toàn bộ logic `norm`, lọc, sắp xếp và tính KPI (`completionRate`, `pendingReviews`, `byAssignee`, `director`) ở `working-set.js` dễ gây lệch số liệu (logic drift) khi quy tắc thay đổi.
*   **Hành động:** Tách các hàm thuần (pure functions) dùng chung hoặc bổ sung test đối chiếu chéo (`parity test`) trong `tests/api.test.js` kiểm chứng `computeDashboard` / `queryTasks` khớp 100% kết quả từ Server trên cùng bộ dữ liệu mẫu.

#### M2. Chồng chéo 3 lớp cache phía Client và trùng lặp `prefetchLookups`
*   **Nguồn:** Stage 5 (#2), Stage 8 (#2), Stage 9 (#8)
*   **Vấn đề:** Frontend đang có `cache.js` (`Map` + `callSWR`) và `main.js` (`qlcv_boot_v1:<email>` trong `sessionStorage` + `prefetchLookups` tải `customer.list`). Thêm `working-set.js` với SWR và `sessionStorage` riêng tạo 3 lớp cache chồng chéo và tải trùng danh sách khách hàng.
*   **Hành động:** Tích hợp Working Set dùng chung `api.callSWR` / `cache.js` (hoặc thay thế `customer.list` trong `prefetchLookups()` bằng `workingSet.prefetch()`), chuẩn hóa khóa `sessionStorage` theo `email.toLowerCase()` và bọc `try/catch` phòng `QuotaExceededError`.

#### M3. Vi phạm tách lớp khi đọc `ver:*` nghiệp vụ trong `80_Pipeline.js`
*   **Nguồn:** Stage 5 (#3)
*   **Vấn đề:** `80_Pipeline.js` là lớp giao tiếp chung, không nên biết tên 3–4 bảng nghiệp vụ cụ thể (`Tasks`, `Customers`, `TaskAssignees`, `Users`) trên mọi request kể cả `login.record` hay `notification.count`.
*   **Hành động:** Hỗ trợ tham số `clientVer` trong `workspace.snapshot` (trả `{ unchanged: true, dataVer }` khi không đổi) hoặc đăng ký provider metadata từ `Q.DashboardService` thay vì hardcode bảng trong `80_Pipeline.js`.

#### M4. Tách `mail.status` bất đồng bộ chưa giải quyết nút thắt `EmailOutbox` `CACHE_SKIP`
*   **Nguồn:** Stage 5 (#4), Stage 8 (#5)
*   **Vấn đề:** Sau khi vẽ 20 dòng `Công việc`, `tasks.js` vẫn gọi `mail.status` cho mỗi tập `taskIds` mới khi đổi bộ lọc/trang; `mail.status` vẫn gọi `Q.MailService.statusMap` và đọc toàn bảng `EmailOutbox` (có `html_body` gây `CACHE_SKIP`).
*   **Hành động:** Điều chỉnh phát biểu ở G1/CUJ 1 ("0 request mạng cho dữ liệu công việc chính; `mail.status` chạy nền"), và xem xét tách/cache chỉ mục trạng thái gửi mail rút gọn (không chứa `html_body`/`text_body`).

#### M5. Thiếu đặc tả làm mới UI khi `meta.dataVer` thay đổi hoặc sau thao tác ghi, và trạng thái chờ lần đầu (`ensureReady`)
*   **Nguồn:** Stage 6 (#1), Stage 7 (#4), Stage 9 (#6)
*   **Vấn đề:** Chưa làm rõ sau khi người dùng tạo/sửa/duyệt việc hoặc nhận `meta.dataVer` mới, Working Set có tự tải lại ngay để cập nhật màn hình đang mở không, và khi user bấm tab trong 3 giây đầu trước khi `schedulePrefetch` chạy thì `ensureReady()` gộp promise đang chạy như thế nào.
*   **Hành động:** Bổ sung mô tả `ensureReady()` (dedup promise đang chạy) tương thích `swrLoader`, tự gọi lại `swrLoader` khi Working Set SWR nền phát hiện `dataVer` mới, và ghi rõ quy tắc `kpis.customers` theo `44_Svc_Dashboard.js` L64–66.

#### M6. Thiếu xử lý khóa `ver:*` khi cold start (`CacheService` trống)
*   **Nguồn:** Stage 9 (#5)
*   **Vấn đề:** Khi `CacheService` hết hạn hoặc trống, `versions(tables)` chưa quy định rõ giá trị mặc định.
*   **Hành động:** Quy định `versions(tables)` chỉ đọc `cacheGetAll` (không gọi `cachePut` thừa), trả về `'0'` nếu thiếu khóa; khi `read()` hoặc ghi chạy sẽ cập nhật khóa mới.

#### M7. Tham chiếu nhầm `Render` và thiếu kịch bản biên/lỗi trong CUJs
*   **Nguồn:** Stage 6 (#3), Stage 7 (#6, #7), Stage 9 (#7)
*   **Vấn đề:** (1) Tài liệu ghi `HTTPS Render/Google` ở dòng 123 mà không giới thiệu vai trò Render ở Overview; (2) `customers.js` hiện không có bộ lọc `Đã lưu trữ`; (3) CUJ 1 & 2 thiếu đường dẫn lỗi/biên (`snapshot` lỗi mạng, `truncated: true`, `mail.status` lỗi).
*   **Hành động:** Giải thích ngắn vai trò Render Static Host (hoặc thống nhất cách gọi), xóa điều kiện lọc bản lưu trữ không tồn tại ở `customers.js`, và bổ sung kịch bản biên vào CUJs.

---

### 🟢 Nits (Hoàn thiện thuật ngữ & cấu trúc tài liệu)

1. **Giải thích thuật ngữ & phiên bản (`N1` — Stage 6 #4, #5, #6, #7, #8):** Chú thích ngắn gọn `KSV`, `BGD`, `CBTD`, `R3`, `R1–R17`, `@45`, `qlcv-v36`, `org_unit` vs `orgUnit`, `concepts_brief.md` (kèm đường dẫn), và `node tools/build.js demo`.
2. **Trùng tên `Phương án C` vs `Alternative C` & tên hàm nội bộ (`N2` — Stage 7 #10):** Đổi tên gọi trong Overview/Technical Plan thành `Mô hình Hybrid` để tránh nhầm với `Alternative C` (Supabase/Cloud Run bị từ chối); dùng `Q.TaskService.list` thay cho `T.list`.
3. **Trường dư thừa & độ trễ prefetch 3 giây (`N3` — Stage 5 #5, Stage 8 #6):** Bỏ `openTasks` khỏi DTO `customers` nếu UI không dùng; thống nhất nguồn `users` giữa `snapshot` và `populateAssigneeFilter`; xem xét chạy `schedulePrefetch` ngay khi `inflightCount() === 0` thay vì chờ cứng 3 giây.
4. **Rớt độ cao chi tiết cài đặt trong phần thiết kế (`N4` — Stage 5 #6):** Giữ hợp đồng API/DTO ở mức kiến trúc, tách tên biến/TTL chi tiết sang Implementation Plan.

---

## Ma trận Truy vết (Traceability Matrix)

| Mục hợp nhất | Vòng 5 (Zoom Out) | Vòng 6 (Comprehension) | Vòng 7 (Critic) | Vòng 8 (Int. Zoom Out) | Vòng 9 (Readiness) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **B1** (`CBTD` Dashboard scope) | — | — | #2 | #1 | — |
| **B2** (Thiếu `ver:Users` trong `dataVer`) | — | — | #1 | #4 | — |
| **B3** (`MemoryDriver.versions` cho test/demo) | — | — | — | — | #2 |
| **B4** (`auth.clear()` & import vòng tròn) | — | — | #3 | — | #1 |
| **B5** (DTO `orgUnits`, nested, RBAC, `archivedByAssignee`) | — | #2 | #5, #8 | — | #3, #4 |
| **M1** (Nhân đôi logic Backend/Frontend) | #1 | — | — | #3 | — |
| **M2** (Chồng chéo 3 lớp cache & prefetch) | #2 | — | — | #2 | #8 |
| **M3** (Tách lớp `80_Pipeline.js`) | #3 | — | — | — | — |
| **M4** (`EmailOutbox` `CACHE_SKIP` trên `mail.status`) | #4 | — | — | #5 | — |
| **M5** (Làm mới UI & `ensureReady()`) | — | #1 | #4 | — | #6 |
| **M6** (`ver:*` khi `CacheService` trống) | — | — | — | — | #5 |
| **M7** (Render, `customers.js`, CUJ biên) | — | #3 | #6, #7 | — | #7 |
| **N1–N4** (Thuật ngữ, tên gọi, YAGNI, độ cao) | #5, #6 | #4, #5, #6, #7, #8 | #9, #10 | #6 | — |
