# QLCV_CBTD — Kiến trúc hệ thống (MVP)

Phạm vi: quản lý công việc của cán bộ tín dụng (CBTD) theo bộ quy tắc R1–R17 trong kế hoạch dự án. Lựa chọn nền tảng cho nhánh này (do chủ dự án chọn 08/11/2026): **Google Apps Script API + Google Sheets + SPA**, triển khai giao diện trên **Render (static site)**. Nhánh AppSheet theo quyết định 13/10/2026 không bị thay đổi; hai nhánh dùng chung mô hình dữ liệu.

## 1. Kiến trúc tổng thể

```
Trình duyệt (SPA, ES modules)
   │  Google Identity Services → ID token
   │  POST text/plain {action, idToken, params, requestId}
   ▼
Apps Script Web App  (doPost)             ← 1 endpoint duy nhất
   Pipeline → Router (bảng ACTIONS) → Use case → Policy (RBAC + phạm vi dòng) / Repository → Store → Driver
                                                                 │
                                                       Google Sheets (11 tab nghiệp vụ + 4 tab vận hành + Archive_*)
```

- **Xác thực**: web app chạy "execute as me, access anyone"; danh tính chỉ lấy từ ID token Google, được máy chủ kiểm tra (aud = GOOGLE_CLIENT_ID, iss, email_verified, exp, tùy chọn hd = ALLOWED_DOMAIN). Email phải khớp một người dùng `active` trong tab Users. Token được cache ≤1.800 giây (30 phút, giới hạn theo `exp`).
- **Tối ưu truy cập ban đầu (qlcv-v45)**: Frontend lưu boot snapshot (`qlcv_boot_v1:*`) ở `sessionStorage` + `localStorage` (hạn 24h, xóa khi đăng xuất/hết phiên) để dựng giao diện tức thì khi mở tab/PWA mới, tải trước `gsi/client` + `modulepreload`, làm ấm container GAS qua `doGet` (`system.health`) trên màn hình đăng nhập, và backend cache bảng theo phiên bản (`TABLE_CACHE_SEC = 1800s`).
- **Phân quyền**: RBAC đọc từ dữ liệu `RolePermissions` (16 quyền gồm `data.restore` cho Admin/KSV, 4 vai trò). CBTD chỉ thấy công việc/khách hàng thuộc phân công đang hiệu lực. Giám đốc xác định qua `DIRECTOR_EMAILS` (cấp thêm `task.transfer`, `dashboard.view_director`).
- **Ghi dữ liệu**: mọi action ghi bắt buộc `requestId` (8–64 ký tự `[A-Za-z0-9_-]`), chạy trong `LockService` và xác thực lại trong khóa; `requestId` đảm bảo idempotent (gửi lại không tạo bản ghi trùng).
- **Một mã nguồn cho ba môi trường**: cùng lõi chạy trên GAS (SheetDriver), trong trình duyệt ở chế độ demo (MemoryDriver, lưu localStorage) và trong test Node. Muốn chuyển sang PostgreSQL chỉ cần thay Driver, giữ nguyên Services/Policy.

## 2. Kiến trúc theo lớp (Clean Architecture)

Lõi backend được tổ chức theo các lớp. Quy tắc phụ thuộc: **lớp ngoài gọi lớp trong, không ngược lại**.

```
Giao tiếp (80, 90)  ──►  Ứng dụng / use case (40–48)  ──►  Miền nghiệp vụ (20)
                              │                                   ▲ (thuần, không I/O)
                              ▼                                   │
                    Adapter: repository (22), presenter (23),     │
                    hoạt động & phân công (24, 25), quyền (21) ───┘
                              │
                              ▼
                    Hạ tầng: Store (02), Driver Sheet (11), Env GAS (10),
                    Google token (12), sao lưu (98), khởi tạo (95)
```

| Lớp | Tệp | Trách nhiệm | Được phụ thuộc vào |
|---|---|---|---|
| Dùng chung | `00_Namespace`, `01_Util` | Config, enum, lược đồ bảng; lỗi nghiệp vụ, kiểm tra đầu vào, ngày giờ, xuất CSV an toàn (`toCsvCell`/`buildCsv`) | — |
| Miền | `20_Domain` | Quy tắc thuần: trễ hạn, khóa sửa công việc, R6/R8/R10, chống tự khóa Admin, mã hiển thị | Dùng chung |
| Adapter dữ liệu | `22_Repositories` | Điểm DUY NHẤT chạm `Q.Store`; truy vấn nghiệp vụ & hàng đợi `pendingCache` theo vòng đời batch (`deferCachePut`/`flushPendingCache`) | Store |
| Quyền | `21_Access` | Xác thực người dùng (`Q.Auth`), cache hồ sơ người dùng ghi xuyên (`Q.UserCache`), RBAC và phạm vi bản ghi (`Q.Policy`) | Repo, Google token |
| Adapter ra ngoài | `23_Presenters` | Bản ghi → DTO camelCase (hợp đồng API giữ nguyên) | Repo, Domain |
| Ứng dụng | `24_Activity`, `25_Assignments`, `26_Derived` | Nhật ký kiểm toán, thông báo (`send` & `upsert`), phân công; duy trì số liệu dẫn xuất (`Tasks.approved_progress/pending_updates`, `Users.unread_notifications`) | Repo, Domain |
| Use case | `40–55_Svc_*` | Công việc, tiến độ, khách hàng (gồm khôi phục `restorePreview`/`restore`), người dùng, dashboard (`workspace.snapshot`), thông báo (`purge`), kiểm toán, toàn vẹn, bảo trì, đăng nhập, email (`50_Svc_Mail`), cảnh báo & khóa 7/30 ngày (`51_Svc_Inactivity`), sức khỏe (`55_Svc_Health`) | Tất cả lớp trên |
| Giao tiếp | `80_Pipeline` | Kiểm tra request, xác thực, giới hạn tần suất, khóa khi ghi, envelope `{ok, data|error, meta}` | Use case qua bảng action |
| Composition root | `90_Router` | Bảng ACTIONS (nối tên action với use case), `doPost`/`doGet` | Mọi lớp |
| Hạ tầng | `02_Store`, `10_Env_Gas`, `11_Driver_Sheet`, `12_Google_Auth`, `13_Perf`, `14_NotifyExternal`, `95_Setup`, `98_Backup` | Lưu trữ, khóa/bộ nhớ đệm/Properties, Sheets, xác minh Google, tổng hợp Perf/ERROR_LOG, SMS ngoài ứng dụng, khởi tạo/triggers, sao lưu | Dùng chung |

Các tệp được nạp theo thứ tự tên trong cả Apps Script và kiểm thử (`tests/harness.js`), nên tiền tố số giữ đúng thứ tự phụ thuộc lúc nạp. Quy tắc phụ thuộc được kiểm chứng bằng kiểm thử: `tests/characterization.test.js` chạy 140 bước qua mọi action và so khớp từng kết quả với `tests/golden/characterization.json`.

## 2a. Cấu trúc tệp

```
app/
├─ backend/
│  ├─ src/            Mã đẩy lên Apps Script (nạp theo thứ tự tên; xem bảng lớp ở mục 2)
│  │  ├─ 00_Namespace.js     Config, Enums, Schema (11 bảng)
│  │  ├─ 01_Util.js          AppError, kiểm tra dữ liệu, ngày giờ, phân trang
│  │  ├─ 02_Store.js         Lớp lưu trữ chung: chỉ mục, bất biến, append-only, batch write, sinh mã
│  │  ├─ 10_Env_Gas.js       Hạ tầng GAS: Lock, Cache, Properties, UrlFetch
│  │  ├─ 11_Driver_Sheet.js  Driver Google Sheets (đọc 2 lượt, cache đọc-qua theo bảng, readTail)
│  │  ├─ 12_Google_Auth.js   Xác minh Google ID token
│  │  ├─ 13_Perf.js          Đo hiệu năng, tổng hợp PerfLogs theo giờ & ERROR_LOG gộp (trần 500 dòng, 30 ngày)
│  │  ├─ 14_NotifyExternal.js Gửi SMS nhắc việc ngoài ứng dụng (tùy chọn)
│  │  ├─ 20_Domain.js        Quy tắc nghiệp vụ thuần
│  │  ├─ 21_Access.js        Xác thực người dùng, RBAC, phạm vi bản ghi
│  │  ├─ 22_Repositories.js  Repository (điểm duy nhất chạm Store)
│  │  ├─ 23_Presenters.js    DTO trả về giao diện
│  │  ├─ 24_Activity.js      Nhật ký kiểm toán, thông báo (`send` & `upsert`)
│  │  ├─ 25_Assignments.js   Phân công, người nhận thông báo duyệt
│  │  ├─ 26_Derived.js       Số liệu dẫn xuất (tối ưu đọc), tính lại và kiểm tra lệch
│  │  ├─ 40_Svc_Tasks.js     Use case: công việc & phân công
│  │  ├─ 41_Svc_Progress.js  Use case: tiến độ & duyệt
│  │  ├─ 42_Svc_Customers.js Use case: khách hàng
│  │  ├─ 43_Svc_Users.js     Use case: người dùng
│  │  ├─ 44_Svc_Dashboard.js Use case: bảng điều khiển, phiên làm việc
│  │  ├─ 45_Svc_Notifications.js Use case: thông báo trong ứng dụng & `purge()`
│  │  ├─ 46_Svc_Audit.js     Use case: tra cứu nhật ký kiểm toán
│  │  ├─ 47_Svc_Integrity.js Use case: kiểm tra toàn vẹn, vá hệ quả duyệt
│  │  ├─ 48_Svc_Maintenance.js Use case: sao lưu, khôi phục
│  │  ├─ 49_Svc_LoginLogs.js Use case: nhật ký đăng nhập (độc lập AuditLogs)
│  │  ├─ 50_Svc_Mail.js      Hàng đợi `EmailOutbox`, digest sáng, thông báo nhóm & dọn Gmail đã gửi
│  │  ├─ 51_Svc_Inactivity.js Cảnh báo 7 ngày & tự động khóa 30 ngày không đăng nhập (chuyển giao việc mở)
│  │  ├─ 55_Svc_Health.js    Giám sát `SYS_HEALTH` hằng ngày (cache chunks, cờ CACHE_SKIP/ERR, ngưỡng lỗi)
│  │  ├─ 80_Pipeline.js      Đường xử lý request chung
│  │  ├─ 90_Router.js        Bảng ACTIONS, doPost/doGet
│  │  ├─ 95_Setup.js         Khởi tạo DB, 10 triggers (`TRIGGER_OWNER_EMAIL`), `purgeNotifications()`, menu QLCV
│  │  ├─ 96_Seed.js          (sinh tự động từ CSV)
│  │  ├─ 97_Bench.js         Đo hiệu năng trên Apps Script (chỉ đọc)
│  │  ├─ 98_Backup.js        Sao lưu Drive
│  │  └─ appsscript.json
│  └─ dev/Env_Memory.js   Môi trường bộ nhớ (KHÔNG đẩy lên GAS)
├─ frontend/          SPA tĩnh (index.html, config.js, css/, js/, demo/)
├─ tools/build.js     seed | demo | config
├─ tests/             13 bộ test `node:test` (125 test case: api, gas-runtime, store, driver-sheet, refactor, characterization, architecture, derived, export, health, notification-retention, api-contract, notify-scope)
├─ docs/              ARCHITECTURE, API, DEPLOYMENT
└─ render.yaml, package.json, .env.example
```

## 3. Sơ đồ cơ sở dữ liệu (Google Sheets, 11 tab)

```mermaid
erDiagram
  Roles ||--o{ RolePermissions : has
  Permissions ||--o{ RolePermissions : grants
  Roles ||--o{ Users : assigned
  Users ||--o{ TaskAssignees : works_on
  Tasks ||--o{ TaskAssignees : has
  Customers ||--o{ Tasks : for
  Tasks ||--o{ TaskUpdates : reported
  Users ||--o{ Notifications : receives
  Users ||--o{ AuditLogs : acts
  Users ||--o{ LoginLogs : logs
  Roles { string role_id PK
          string code
          string name
          string description }
  Permissions { string permission_id PK
                string code
                string name
                string description }
  RolePermissions { string role_id FK
                    string permission_id FK
                    string created_at }
  Users { string user_id PK
          string email
          string employee_code
          string full_name
          string role_id FK
          string org_unit
          string status
          string created_at
          string updated_at }
  Customers { string customer_id PK
              string customer_code
              string name
              string type
              string phone
              string status
              string company_representative
              string archived_at
              string created_at
              string updated_at }
  Tasks { string task_id PK
          string task_code
          string customer_id FK
          string title
          string description
          string status
          string priority
          string due_at
          string created_by_user_id FK
          string completed_at
          string archived_at
          string created_at
          string updated_at }
  TaskAssignees { string assignment_id PK
                  string task_id FK
                  string user_id FK
                  string assignee_email_snapshot
                  string assignment_role
                  string assigned_at
                  string active }
  TaskUpdates { string update_id PK
                string task_id FK
                int progress_pct
                string narrative
                string submitted_by_user_id FK
                string submitted_at
                string review_status
                string reviewed_by_user_id FK
                string reviewed_at
                string review_comment }
  Notifications { string notification_id PK
                  string recipient_user_id FK
                  string event_type
                  string source_record_id
                  string request_or_event_key
                  string message
                  string created_at
                  string read_at }
  AuditLogs { string audit_id PK
              string actor_user_id FK
              string action
              string entity_type
              string entity_id
              string request_or_event_key
              string created_at }
```

Quy ước: tiền tố mã `USR/CUS/TSK/ASG/UPD/NTF/AUD`; mọi cột là text (`@`) để Sheets không tự đổi kiểu; cột bất biến (immutable) bị Store chặn sửa; `AuditLogs` chỉ ghi thêm. Cột bổ sung ngoài 2 danh mục gốc: `company_representative`, `archived_at` (Customers), `archived_at` (Tasks), `active`, `assignee_email_snapshot`.

### Quy tắc nghiệp vụ đã hiện thực
| Mã | Nội dung | Nơi thực thi |
|---|---|---|
| R1/R3 | Vai trò, quyền theo dữ liệu; CBTD theo phạm vi phân công | `21_Access.js` |
| R6 | CBTD chỉ tạo việc mà mình là người chính | `40_Svc_Tasks.js` |
| R7 | Tiến độ số nguyên 0–100 kèm diễn giải (≥5 ký tự) | `41_Svc_Progress.js` |
| R8 | Duyệt 100% ⇒ tự động hoàn thành; hoàn thành là trạng thái cuối | `41_Svc_Progress.js` |
| R10 | Maker–checker: không tự duyệt báo cáo của mình (`SELF_REVIEW`) | `41_Svc_Progress.js` |
| R11 | Thông báo trong ứng dụng (khóa chống trùng & gộp nhắc việc 1 dòng `upsert`) | `24_Activity.js`, `45_Svc_Notifications.js` |
| R12 | Nhật ký kiểm toán chỉ ghi thêm | `02_Store.js`, `24_Activity.js` |
| R15 | Bảng điều khiển Giám đốc | `44_Svc_Dashboard.js` |
| R16 | Kiểm tra toàn vẹn, đối soát, sao lưu hằng ngày | `47_Svc_Integrity.js`, `48_Svc_Maintenance.js`, `95_Setup.js` |
| R17 | Chuyển giao người chính; người đại diện chỉ cho khách doanh nghiệp | `40`, `42` |

Ngoài 11 tab nghiệp vụ cốt lõi, hệ thống duy trì 4 tab vận hành (`EmailOutbox`, `PerfLogs`, `ERROR_LOG`, `SYS_HEALTH`) và các tab lưu trữ `Archive_*`.

## 3a. Vòng đời dữ liệu & 9 Triggers vận hành

- **Nhật ký kiểm toán & Đăng nhập (`AuditLogs`, `LoginLogs`):** Ghi `AuditLogs` dùng `readTail(1)` + `appendOnly` (không đọc cả bảng) và lưu ngay `idempKey` vào `CacheService` (cửa sổ tra dự phòng `AUDIT_DEDUP_WINDOW = 300` dòng). `login.record` chạy ngoài `ScriptLock` (`noLock: true`) với ID `LGN-YYYYMMDD-<uuid6>`. Trigger `dailyLogCleanup` (`01:00` hằng ngày) xuất CSV lên Drive rồi xóa `AuditLogs` thường quá **30 ngày**, thao tác quản trị (`user.*`, `audit.clear`, `admin.*`, `mail.clearOutbox`) giữ **365 ngày**, và `LoginLogs` giữ **5 lần đăng nhập gần nhất/user**.
- **Thông báo (`Notifications`):** Nhắc việc dùng `Q.Notify.upsert` giữ **1 dòng duy nhất** (`evt-task_reminder-<taskId>-<userId>`), ghi đè nội dung và đặt lại chưa đọc khi nhắc lại. Trigger `purgeNotifications` chạy hằng ngày (`04:10`) xóa trực tiếp bản đã đọc quá **14 ngày** (`read_at`), bản chưa đọc quá **60 ngày** (`created_at`), giới hạn mỗi user tối đa **50 mới nhất + tối đa 100 chưa đọc**, đồng thời tính lại `Users.unread_notifications`.
- **Hiệu năng & Lỗi (`PerfLogs`, `ERROR_LOG`, `SYS_HEALTH`):** Ghi nhận lỗi vào `ERROR_LOG` (giữ **30 ngày**, trần **500 dòng**; `ENABLE_PERF_RECORD = false` trên Live để giảm tải). `dailyHealth` (`22:00` hằng ngày) kiểm tra trần cache (`>= 6` chunks), cờ `CACHE_SKIP`/`CACHE_ERR`, và báo **VÀNG** nếu một mã lỗi xuất hiện `>= 10` lần/ngày.
- **Email & Sao lưu (`EmailOutbox`, Drive, Gmail):** `dispatchMail` (5 phút/lần), `buildDigest` (`07:45` hằng ngày), `dailyBackup` (`02:00` hằng ngày), `archiveOldLogs` (Chủ nhật `03:00`), `cleanupSentGmail` (Chủ nhật `04:00`, chuyển thư đã gửi quá `7` ngày vào Thùng rác), `keepWarm` (5 phút/lần).

## 4. Kiến trúc giao diện

- SPA thuần ES modules + PWA (`sw.js` `qlcv-v35`), router theo hash (`#/tasks/TSK-001`), không phụ thuộc thư viện.
- `sw.js`: tải đồng bộ `SHELL` với `{ cache: 'reload' }`, dùng `cacheFirst` cho JS/CSS/HTML (`config.js` dùng `staleWhileRevalidate`) và kích hoạt bản mới qua `SKIP_WAITING` khi người dùng bấm *"Tải lại"* để tránh lệch phiên bản ES Module.
- `ui.js` & `api.js`: hàm dựng DOM an toàn `h()` (zero-XSS), `swrLoader` + `api.callSWR` cho 6 màn hình trọng tâm (hiển thị ngay dữ liệu cache, cập nhật ngầm), cập nhật tại chỗ sau khi lưu, thanh `.savebar` (*"Đang lưu…"* / *"đang thử lại"*), `schedulePrefetch` khi rảnh, và `requestId` idempotent.
- `auth.js`: Google Identity Services (live) hoặc chọn người dùng mẫu (demo).
- Trang vào theo vai trò: CBTD → Công việc; KSV → Duyệt tiến độ; BGD → Bảng điều khiển; Admin → Quản trị. Menu ẩn/hiện theo quyền trả về từ `auth.me`.
- Bố cục thích ứng: bảng chuyển thành thẻ ở màn hình hẹp (đã kiểm tra 375–390 px, không tràn ngang). CSP khai báo trong `render.yaml` và `index.html`.

## 5. Bảo mật
- Không có bí mật phía trình duyệt; Client ID là thông tin công khai.
- Kiểm tra mọi tham số ở máy chủ (độ dài, kiểu, danh mục); giới hạn thân yêu cầu 64 KB và 240 yêu cầu/phút/người; tiền kiểm JWT offline và chặn brute-force token giả ở `AUTH_FAIL_PER_MIN = 10/phút`.
- Lỗi nội bộ trả mã `INTERNAL`, không lộ chi tiết; chi tiết lỗi chỉ nằm trong nhật ký của Apps Script.
- `LOCK_TEST_TOOLS = true` và `LOCKED_ACTIONS` khóa các thao tác bảo trì/test nhạy cảm trên Live (`admin.restore`, `admin.reconcile`, `admin.mailClear`). `seedDemoData` cần `ALLOW_SEED=true` và từ chối chạy khi đã có dữ liệu.

## 6. Giới hạn đã biết và lộ trình mở rộng
- Google Sheets phù hợp quy mô nhỏ–vừa (hàng chục nghìn dòng, vài chục người dùng đồng thời); ghi tuần tự dưới khóa script nên có thể trả `BUSY` khi tải cao — giao diện tự động thử lại giữ nguyên `requestId` và báo trên `.savebar`.
- Đã triển khai Live (Render `qlcv-v35` + Apps Script `@45`, `BUILD_ID: cb0b14f-20261212`) với **111/111** test cases đạt (13 tệp test) cùng đầy đủ cơ chế tự động: EmailOutbox + Gmail, xuất `.csv`/`.xlsx`, giám sát `SYS_HEALTH`, `dailyLogCleanup` (30d/365d/5 login CSV Drive) và `purgeNotifications`.
- `admin.restore` bị khóa (`NOT_ENABLED`); bản sao lưu hằng ngày có sẵn trên Drive (`BACKUP_FOLDER_ID`).
- Lộ trình mở rộng: (1) thêm rollback cho `task.start` và test kiểm tra `sw.js` `SHELL` + E2E Frontend; (2) tách nhỏ `50_Svc_Mail.js` và `40_Svc_Tasks.js`; (3) thay `SheetDriver` bằng `Driver_Postgres` (Supabase/Cloud SQL) nếu dữ liệu vượt 15,000 dòng/bảng.
