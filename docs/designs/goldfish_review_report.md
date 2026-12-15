# Goldfish Annotated Review Report

**Status:** resolved
**Target:** `docs/designs/perf_working_set_hybrid.md` (`Lines 1-178`)

## Prioritized Findings & AI Suggestions

### [B1] Lệch phạm vi dữ liệu `CBTD` trên màn hình `Tổng quan` [`egm-design`, `egm-zoom-out`] - Severity: Blocker
*   **Affected Scope:** [Lines 28, 48-51, 90, 110, 166](docs/designs/perf_working_set_hybrid.md#L90-L110) (`Goals G3`, `CUJ 2`, `Technical Plan`, `Detailed Implementation`)
*   **Discrepancy Description:** `workspace.snapshot` lọc theo `P.visibleTasks(ctx)` (trong đó `CBTD` chỉ nhận việc được giao cho cá nhân), nhưng `dashboard.js` lại chuyển sang `workingSet.computeDashboard(...)`. Trong `44_Svc_Dashboard.js` (L31–37), màn hình `Tổng quan` của `CBTD` hiển thị số liệu **toàn đơn vị (`org_unit`)** tương đương `KSV`.
*   **Rationale:** Nếu `CBTD` dùng `computeDashboard` trên tập việc cá nhân, toàn bộ KPI đơn vị sẽ sai lệch so với `44_Svc_Dashboard.js`.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Tài liệu nhắm tới tối ưu nhóm `KSV / BGD / Admin`; giữ `CBTD` gọi `dashboard.overview` trên Server cho màn hình `Tổng quan` là an toàn và đơn giản nhất.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §3.2` & `Detailed Implementation §2` (`dashboard.js`)
    *   Change: Ghi rõ `workingSet.computeDashboard` chỉ áp dụng cho `KSV / BGD / Admin`; vai trò `CBTD` giữ nguyên gọi `api.callSWR('dashboard.overview', ...)` để bảo toàn số liệu toàn đơn vị.

### [B2] Thiếu `ver:Users` trong `meta.dataVer` [`egm-design`, `egm-zoom-out`] - Severity: Blocker
*   **Affected Scope:** [Lines 93, 98, 102, 156](docs/designs/perf_working_set_hybrid.md#L93-L102) (`Technical Plan`, `Detailed Implementation`)
*   **Discrepancy Description:** `workspace.snapshot` trả cả danh sách `users`, nhưng `dataVer` chỉ ghép từ `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`.
*   **Rationale:** Khi Admin thêm, đổi đơn vị hoặc khóa user (`user.create` / `user.update`), `ver:Users` đổi nhưng `dataVer` không đổi nên client giữ danh sách cán bộ cũ.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Bắt buộc đưa `ver:Users` vào danh sách khóa tạo `dataVer`.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2.1`, `§2.3` & `Detailed Implementation §1`
    *   Change: Bổ sung `ver:Users` vào chuỗi ghép `dataVer` (`ver:Tasks | ver:Customers | ver:TaskAssignees | ver:Users`).

### [B3] Thiếu `versions(tables)` trên `MemoryDriver` (`Env_Memory.js`) [`egm-codebase-details`, `egm-implementation-readiness`] - Severity: Blocker
*   **Affected Scope:** [Lines 153, 156, 172](docs/designs/perf_working_set_hybrid.md#L153-L172) (`Detailed Implementation`)
*   **Discrepancy Description:** `11_Driver_Sheet.js` thoát sớm khi `typeof SpreadsheetApp === 'undefined'`. Node test và chế độ Demo dùng `Q.MemoryDriver` (`app/backend/dev/Env_Memory.js`), vốn chưa có `versions(tables)` và chưa tăng `ver:<bảng>` khi ghi.
*   **Rationale:** Nếu chỉ cài đặt ở `11_Driver_Sheet.js`, chế độ Demo và toàn bộ bộ test Node (`npm test`) sẽ thiếu `meta.dataVer` hoặc lỗi.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Phải cài đặt đồng bộ `versions(tables)` và cập nhật `ver:<bảng>` trên cả `SheetDriver` lẫn `MemoryDriver`.
*   ***Proposed Edit:***
    *   Location: `Detailed Implementation §1`
    *   Change: Bổ sung `app/backend/dev/Env_Memory.js` vào danh sách tệp sửa đổi để cài đặt `versions(tables)` và cập nhật `ver:<bảng>` khi ghi dữ liệu trên môi trường Node/Demo.

### [B4] Sai tên hàm `auth.clear()` và nguy cơ vòng lặp import ES Module [`egm-design`, `egm-codebase-details`] - Severity: Blocker
*   **Affected Scope:** [Lines 122, 161-162](docs/designs/perf_working_set_hybrid.md#L122-L162) (`NFR`, `Detailed Implementation`)
*   **Discrepancy Description:** `app/frontend/js/auth.js` không có hàm `clear()` (chỉ có `signOut()`/`expire()`; dọn cache khi đăng xuất nằm ở `logout()` trong `main.js`). Ngoài ra, `api.js` đã import `auth.js`, nên việc `api.js`/`auth.js` import trực tiếp `working-set.js` trong khi `working-set.js` import `api.js` sẽ tạo vòng lặp import ES Module.
*   **Rationale:** Sẽ gây lỗi tham chiếu hàm hoặc lỗi nạp module ES trên trình duyệt.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Dùng callback (`api.onMeta` / `api.onWrite`) và gọi `workingSet.clear()` trong `logout()` (`main.js`).
*   ***Proposed Edit:***
    *   Location: `NFR` (L122) & `Detailed Implementation §2` (`api.js`, `auth.js`, `main.js`)
    *   Change: Bỏ sửa `auth.js`; gọi `workingSet.clear()` trong `logout()` của `main.js` (và khi hết phiên qua `auth.onSessionExpired`); dùng callback `api.onMeta` / `api.onWrite` để `working-set.js` lắng nghe `meta.dataVer` và thao tác ghi mà không tạo import vòng tròn.

### [B5] Hợp đồng DTO của `workspace.snapshot` chưa khớp `tasks.js`, `customers.js` và `44_Svc_Dashboard.js` [`egm-implementation-readiness`, `egm-codebase-details`, `egm-design`] - Severity: Blocker
*   **Affected Scope:** [Lines 95-98, 108, 110, 155, 160, 164-166](docs/designs/perf_working_set_hybrid.md#L95-L166)
*   **Discrepancy Description:** (1) Bảng `Tasks` không có cột `org_unit`, `P.taskIdsForUnit` tính theo tất cả phân công hiệu lực (`primary` + `collaborator`); (2) `tasks.js`/`dashboard.js` đọc object lồng (`t.customer.name`, `t.primary.name`, `t.collaborator.name`, `t.overdue`, `t.archived`) chứ không phải trường phẳng; (3) `Dash.snapshot` và `computeDashboard` thiếu kiểm tra quyền RBAC (`task.view`, `customer.view`, `dashboard.view`, `progress.review`, `dashboard.view_director`), thiếu user `inactive` còn task liên quan, và `archivedByAssignee` cần tách theo `orgUnit`.
*   **Rationale:** Thiếu hợp đồng DTO chuẩn sẽ khiến giao diện render lỗi hoặc lệch số liệu với Server.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Chốt rõ schema JSON tương thích `Q.Presenters.tasks` và đầy đủ kiểm tra RBAC.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2.1`, `§3.1` & `Detailed Implementation §1`, `§2`
    *   Change: Ghi rõ `tasks` trong snapshot dùng cấu trúc tương thích `Q.Presenters.tasks` (object lồng `customer`, `primary`, `collaborator`, kèm mảng `orgUnits` từ mọi phân công hiệu lực); `archivedByAssignee` nhóm theo `[orgUnit][userId]`; `users` giữ thêm user `inactive` nếu còn task liên quan; `Dash.snapshot(ctx)` kiểm tra từng quyền `P.has(ctx, ...)` và `computeDashboard` nhận đủ `{ orgUnit, assigneeUserId, role, userOrgUnit, canReview, canViewDirector }`.

### [M1] Nhân đôi logic nghiệp vụ thuần giữa Backend và Frontend [`egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 108-110, 160](docs/designs/perf_working_set_hybrid.md#L108-L160)
*   **Discrepancy Description:** Viết lại logic `norm`, lọc, sắp xếp và tính KPI trong `working-set.js` dễ gây lệch số liệu (logic drift) với `40_Svc_Tasks.js` và `44_Svc_Dashboard.js`.
*   **Rationale:** Cần cơ chế kiểm chứng tự động hai bên luôn khớp 100%.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Bổ sung bài kiểm thử đối chiếu chéo (`parity test`) vào `tests/` để tự động so sánh kết quả Client với Server trên cùng dữ liệu mẫu.
*   ***Proposed Edit:***
    *   Location: `Detailed Implementation §3`
    *   Change: Bổ sung yêu cầu kiểm thử đối chiếu chéo (parity test) giữa `working-set.js` và kết quả `TaskService.list` / `CustomerService.list` / `DashboardService.overview`.

### [M2] Chồng chéo 3 lớp cache phía Client và trùng lặp `prefetchLookups` [`egm-zoom-out`, `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 106-116, 160-163](docs/designs/perf_working_set_hybrid.md#L106-L163)
*   **Discrepancy Description:** Frontend đang có `cache.js` + `qlcv_boot_v1` và `prefetchLookups()` đang tải `customer.list({ pageSize: 100 })`.
*   **Rationale:** Duy trì song song gây tải trùng lặp và thiếu bảo vệ `QuotaExceededError`.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Tắt lời gọi `customer.list` trong `prefetchLookups()` khi `workingSet.prefetch()` chạy, chuẩn hóa key `email.toLowerCase()` và bọc `try/catch` cho `sessionStorage`.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §3.3` & `Detailed Implementation §2` (`main.js`, `working-set.js`)
    *   Change: Bỏ tải trước `customer.list` thừa trong `prefetchLookups()` cho vai trò dùng Working Set; chuẩn hóa key `sessionStorage` theo `email.toLowerCase()` và bọc `try/catch` (fallback RAM khi đầy bộ nhớ).

### [M3] Vi phạm tách lớp khi đọc `ver:*` nghiệp vụ trong `80_Pipeline.js` [`egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 101-102, 156](docs/designs/perf_working_set_hybrid.md#L101-L156)
*   **Discrepancy Description:** `80_Pipeline.js` là lớp giao tiếp chung, không nên gắn cứng tên 4 bảng nghiệp vụ (`Tasks`, `Customers`, `TaskAssignees`, `Users`) trên mọi request.
*   **Rationale:** Làm rò rỉ phụ thuộc nghiệp vụ vào tầng pipeline.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Tách qua hook đăng ký `Q.Pipeline.setMetaProvider(...)` hoặc tham số `clientVer` trong `workspace.snapshot`.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2.3` & `Detailed Implementation §1` (`80_Pipeline.js`)
    *   Change: Dùng cơ chế đăng ký `metaProvider` từ tầng Service (hoặc hỗ trợ `clientVer` trên `workspace.snapshot`) thay vì hardcode tên bảng nghiệp vụ trong `80_Pipeline.js`.

### [M4] Tách `mail.status` bất đồng bộ chưa giải quyết nút thắt `EmailOutbox` `CACHE_SKIP` [`egm-inventive-catalyst`, `egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 21, 26, 46, 67, 113](docs/designs/perf_working_set_hybrid.md#L26-L113)
*   **Discrepancy Description:** `tasks.js` vẫn gọi `mail.status` cho 20 dòng mỗi khi đổi bộ lọc/trang, kéo theo đọc `EmailOutbox` (có `html_body`).
*   **Rationale:** Cần phát biểu chính xác mục tiêu G1 (0 request cho dữ liệu chính, `mail.status` vẫn chạy nền khi chưa cache) và ghi chú hướng giữ `EmailOutbox` gọn nhẹ.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Điều chỉnh wording của G1/CUJ 1 cho trung thực kỹ thuật.
*   ***Proposed Edit:***
    *   Location: `Goals G1` & `CUJ 1`
    *   Change: Sửa thành "0 request mạng cho dữ liệu công việc/khách hàng/KPI chính; riêng badge trạng thái Email tiếp tục nạp nền qua `mail.status` (có cache 45 giây theo `taskIds`)".

### [M5] Thiếu đặc tả `ensureReady()` khi mở tab sớm và làm mới UI khi `dataVer` đổi [`egm-comprehension`, `egm-design`, `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 72-73, 108-110, 160, 164-166](docs/designs/perf_working_set_hybrid.md#L72-L166)
*   **Discrepancy Description:** Chưa nêu cơ chế gộp promise đang chạy (`ensureReady()`) nếu user mở tab trong 3 giây đầu trước `prefetch()`, và chưa rõ UI đang mở có tự render lại khi SWR nền nhận `dataVer` mới.
*   **Rationale:** Cần rõ ràng để lập trình viên không tự suy đoán.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Bổ sung `ensureReady()` (dedup in-flight promise) và cơ chế tự kích hoạt render lại `swrLoader` khi `dataVer` đổi.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §3.1` & `Detailed Implementation §2` (`working-set.js`)
    *   Change: Bổ sung `ensureReady()` gộp promise `workspace.snapshot` đang chạy, tự gọi lại callback `swrLoader` nếu SWR nền phát hiện `dataVer` mới, và nêu rõ quy tắc đếm `kpis.customers` theo `44_Svc_Dashboard.js` L64–66.

### [M6] Thiếu xử lý khi khóa `ver:<bảng>` chưa có trong `CacheService` [`egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 153, 156](docs/designs/perf_working_set_hybrid.md#L153-L156)
*   **Discrepancy Description:** Khi `CacheService` trống/hết hạn, chưa quy định `versions(tables)` trả `'0'` hay ghi `cachePut`.
*   **Rationale:** Tránh ghi `cachePut` thừa trên mỗi request đọc.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Quy định `versions(tables)` chỉ đọc `cacheGetAll` và trả mặc định `'0'` nếu thiếu.
*   ***Proposed Edit:***
    *   Location: `Detailed Implementation §1` (`11_Driver_Sheet.js`)
    *   Change: Ghi rõ `versions(tables)` chỉ đọc `cacheGetAll` (không gọi `cachePut`), trả mặc định `'0'` cho bảng chưa có khóa `ver:`.

### [M7] Tham chiếu `Render`, bộ lọc lưu trữ `customers.js` và kịch bản biên CUJs [`egm-comprehension`, `egm-design`, `egm-codebase-details`] - Severity: Major
*   **Affected Scope:** [Lines 44-52, 123, 165](docs/designs/perf_working_set_hybrid.md#L44-L165)
*   **Discrepancy Description:** (1) `customers.js` không có bộ lọc bản lưu trữ; (2) dòng 123 nhắc `Render` nhưng Overview chưa giới thiệu Render Static Host; (3) CUJs thiếu kịch bản biên (`truncated: true`, lỗi mạng `snapshot`).
*   **Rationale:** Giữ tài liệu chính xác với mã nguồn và đầy đủ đường dẫn ngoại lệ.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Sửa 3 chi tiết trên cho đồng bộ.
*   ***Proposed Edit:***
    *   Location: `Overview`, `CUJs`, `NFR` (L123) & `Detailed Implementation §2` (`customers.js`)
    *   Change: Bổ sung 1 câu về Render Static Host trong Overview; thêm nhánh lỗi/fallback `truncated: true` vào CUJ 1 & 2; bỏ điều kiện "lọc bản lưu trữ" ở `customers.js`.

### [N1] Thuật ngữ nội bộ (`KSV`, `BGD`, `CBTD`, `R3`, `@45`, `qlcv-v36`, `org_unit` vs `orgUnit`) [`egm-comprehension`] - Severity: Nit
*   **Affected Scope:** `perf_working_set_hybrid.md` (toàn tài liệu)
*   **Discrepancy Description:** Một số thuật ngữ/phiên bản nội bộ chưa chú thích đầy đủ cho người đọc ngoài dự án.
*   **Rationale:** Nhóm kỹ sư của dự án đã quen thuộc các thuật ngữ nghiệp vụ ngân hàng này (`KSV`, `BGD`, `CBTD`, `R1–R17`).
*   ***AI Suggestion:*** `DECLINE`
*   ***Justification:*** Không cần làm dài tài liệu chỉ để giải thích lại từ viết tắt nghiệp vụ cốt lõi đã có trong từ điển dự án.

### [N2] Trùng tên `Phương án C` vs `Alternative C` & tên biến `T.list` [`egm-style`] - Severity: Nit
*   **Affected Scope:** [Lines 13, 57, 100, 140](docs/designs/perf_working_set_hybrid.md#L13-L140)
*   **Discrepancy Description:** Đặt tên `Phương án C` cho mô hình được chọn trùng chữ cái với `Alternative C` bị từ chối; dùng `T.list` thay cho `Q.TaskService.list`.
*   **Rationale:** Dễ gây nhầm lẫn khi đọc nhanh.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Đổi chữ rõ ràng chỉ tốn vài từ.
*   ***Proposed Edit:***
    *   Location: L13, L57, L100
    *   Change: Đổi `Phương án C` thành `Mô hình Hybrid` và đổi `T.list` thành `Q.TaskService.list`.

### [N3] Trường dư thừa `openTasks` trong DTO `customers` [`egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Line 96](docs/designs/perf_working_set_hybrid.md#L96)
*   **Discrepancy Description:** `customerListView` chỉ hiển thị 5 cột (`Mã`, `Tên`, `Loại`, `Đơn vị`, `Nhóm`), không dùng `openTasks`.
*   **Rationale:** Giảm kích thước payload trên 4G.
*   ***AI Suggestion:*** `PROPOSE FIX`
*   ***Justification:*** Bỏ trường không dùng khỏi DTO `customers`.
*   ***Proposed Edit:***
    *   Location: `Technical Plan §2.1`
    *   Change: Bỏ `openTasks` khỏi danh sách trường của `customers` trong `workspace.snapshot`.

### [N4] Rớt độ cao xuống chi tiết cài đặt trong phần thiết kế [`egm-zoom-out`] - Severity: Nit
*   **Affected Scope:** [Lines 147-178](docs/designs/perf_working_set_hybrid.md#L147-L178)
*   **Discrepancy Description:** `Detailed Implementation` nêu tên hàm nội bộ và danh sách file test chi tiết.
*   **Rationale:** Đây là yêu cầu cấu trúc bắt buộc của bước `Detailed Implementation` theo quy trình `egm-draft`.
*   ***AI Suggestion:*** `DECLINE`
*   ***Justification:*** Phần này nằm đúng trong `DetailedRange` (tách biệt với `FeatureRange`), phục vụ trực tiếp cho bước lập trình không mơ hồ.
