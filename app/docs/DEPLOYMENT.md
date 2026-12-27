# Tài liệu Triển khai Hệ thống QLCV CBTD

> Phiên bản hiện hành (27/12/2026): **Backend GAS `@58`** (`BUILD_ID: perf-login-20261227`) · **Frontend PWA `qlcv-v45`** (`sw.js`) · **Kiểm thử tự động `125/125 PASS`**

---

## 0. Kiểm thử cục bộ (không cần tài khoản Google)
Chạy tại thư mục `app/`:
```bash
node tools/build.js demo   # Sinh bundle demo cho frontend/demo/backend.bundle.js
npm test                   # 13 tệp kiểm thử, 125 test case (API, Store, Driver, GAS runtime, Golden, Architecture...)
npm run serve              # Chạy thử cục bộ tại http://localhost:8080 (?demo=1)
```
> **Nguyên tắc phát hành:** Không đẩy mã lên Live GAS hoặc GitHub/Render nếu `npm test` chưa đạt 100% hoặc chứa email thật (`gmail.com`, `agribank.com.vn`, `yahoo.com`, `outlook.com`) trong `app/`.

---

## 1. Backend: Google Sheets & Google Apps Script

### 1.1. Chuẩn bị Sheet & `clasp`
1. Tạo Google Sheet làm CSDL (ví dụ `QLCV_CBTD_DB`) và dự án Apps Script gắn kèm.
2. Cấu hình `app/backend/.clasp.json` (tạo từ `.clasp.json.example`, **không commit** lên Git):
   - `scriptId`: ID dự án Apps Script (`18LMwAoe7btR3MkAjrwcjCvysmAyqr3q2zdje8wjkvSBLti__kifGxmhR` trên Live).
   - `rootDir`: `src`.
3. Đẩy mã nguồn (35 tệp `.js` + `appsscript.json`, gồm đủ 6 OAuth scopes: `spreadsheets`, `drive`, `script.external_request`, `script.scriptapp`, `script.send_mail`, `gmail.modify`):
   ```bash
   cd app/backend
   clasp push --force
   ```

### 1.2. Script Properties (Cài đặt dự án Apps Script)
| Khóa | Bắt buộc | Ý nghĩa |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Có | OAuth Client ID (Web) dùng xác minh Google ID token |
| `SPREADSHEET_ID` | Khuyên dùng | ID của Google Sheet CSDL (bắt buộc nếu script chạy độc lập) |
| `ADMIN_EMAIL` | Có (lần đầu) | Email Admin đầu tiên khi chạy `bootstrapDatabase()` |
| `BACKUP_FOLDER_ID` | Có | ID thư mục Google Drive lưu file backup & CSV archive (`dailyLogCleanup`) — nhớ cấp quyền Editor cho tài khoản chạy trigger |
| `TRIGGER_OWNER_EMAIL` | Khuyên dùng | Email duy nhất được phép chạy `installTriggers()` (cấu hình trong Script Properties trên Live) |
| `ALLOWED_DOMAIN` | Tùy chọn | Giới hạn tên miền Google Workspace (để trống nếu dùng Gmail thường) |
| `DIRECTOR_EMAILS` | Tùy chọn | Danh sách email Ban Giám đốc xem dashboard tổng hợp, cách nhau dấu phẩy |
| `ALLOW_SEED` | `false` (Live) | Chỉ đặt `true` trên môi trường thử nghiệm để nạp dữ liệu mẫu |

### 1.3. Khởi tạo dữ liệu & Cài đặt Triggers
Mở Apps Script Editor (bằng tài khoản triển khai của hệ thống) và chạy theo đúng nhánh:
- **Môi trường thật (Live):** Chạy `bootstrapDatabase()` → tạo 10 tab chuẩn (`Roles`, `Permissions`, `RolePermissions`, `Users`, `Customers`, `Tasks`, `TaskAssignees`, `TaskUpdates`, `Notifications`, `AuditLogs`). Các tab `LoginLogs`, `EmailOutbox`, `ERROR_LOG`, `PerfLogs`, `SYS_HEALTH` được tự động tạo khi phát sinh dữ liệu/giám sát.
- **Môi trường thử nghiệm:** Đặt `ALLOW_SEED=true` và chạy `seedDemoData()` trên Sheet trống (không chạy `bootstrapDatabase()` trước).
- **Kiểm tra & bảo vệ:** Chạy `checkIntegrity()` → `showConfig()` → `protectSheets()` → **`installTriggers()`**.

#### Danh sách 10 trình kích hoạt định kỳ (do `installTriggers()` quản lý)
| STT | Hàm | Lịch chạy (UTC+7) | Nhiệm vụ |
|---|---|---|---|
| 1 | `dailyLogCleanup` | Hằng ngày `01:00` | Xuất CSV lên Drive rồi xóa `AuditLogs` thường (>30 ngày), quản trị (>365 ngày) & giữ 5 `LoginLogs` gần nhất/user |
| 2 | `dailyBackup` | Hằng ngày `02:00` | Sao lưu toàn bộ sổ dữ liệu lên thư mục Drive `BACKUP_FOLDER_ID` |
| 3 | `archiveOldLogs` | Chủ nhật `03:00` | Lưu trữ công việc đã đóng (>90 ngày) & dữ liệu cũ sang tab `Archive_*` |
| 4 | `cleanupSentGmail` | Chủ nhật `04:00` | Chuyển thư đã gửi trên Gmail cũ hơn 7 ngày vào Thùng rác |
| 5 | `purgeNotifications` | Hằng ngày `04:10` | Dọn thông báo đã đọc >14 ngày, chưa đọc >60 ngày, giữ tối đa 50 mới nhất + 100 chưa đọc/user |
| 6 | `checkInactiveUsers` | Hằng ngày `07:30` | Cảnh báo 7/14/21/28 ngày không đăng nhập; khóa mốc 30 ngày & chuyển giao việc mở (hẹn mail `08:05`) |
| 7 | `buildDigest` | Hằng ngày `07:45` | Tạo email tổng hợp công việc sắp đến hạn/quá hạn cho cán bộ |
| 8 | `dispatchMail` | Mỗi `5 phút` | Gửi email từ hàng đợi `EmailOutbox` theo lô (`MAIL_BATCH_SIZE = 20`) |
| 9 | `keepWarm` | Mỗi `5 phút` | Giữ nóng Apps Script runtime và tự xả `PerfLogs` (`Q.Perf.flush()`) khi buffer có dữ liệu |
| 10 | `dailyHealth` | Hằng ngày `22:00` | Kiểm tra dung lượng cache, số dòng, lỗi, quota mail và ghi tab `SYS_HEALTH` |

### 1.4. Deploy / Cập nhật Web App Live
- Lần đầu: Apps Script Editor → **Triển khai mới → Ứng dụng web** (`Execute as: Me`, `Who has access: Anyone`). Lưu URL `/exec` làm `API_URL`.
- Các lần cập nhật sau (giữ nguyên URL `/exec` cho Frontend & Android):
  ```bash
  cd app/backend
  clasp push --force
  clasp deploy --deploymentId <DEPLOYMENT_ID> --description "Mô tả phiên bản"
  ```
  *(Deployment Live hiện tại: `AKfycbxbBvnhxtEGR_TOd2b7NIYCeUEPTJjRax4LatsSMyzXZtV3fKNr9cXtEWNZC9YXt2lX` — `@58`)*.

---

## 2. Google OAuth Client ID
1. Google Cloud Console → **APIs & Services → Credentials → Create OAuth client ID (Web application)**.
2. **Authorized JavaScript origins:** Thêm `https://qlcv-cbtd.onrender.com` (và `http://localhost:8080` khi test local). Không có dấu `/` cuối URL.
3. Gắn Client ID vào Script Property `GOOGLE_CLIENT_ID` (Backend) và biến môi trường `GOOGLE_CLIENT_ID` trên Render (Frontend).

---

## 3. Frontend: Render Static Site & Service Worker
Cấu hình chuẩn khai báo sẵn trong [render.yaml](../render.yaml):
- **Root Directory:** `app`
- **Build Command:** `node tools/build.js demo && node tools/build.js config`
- **Publish Directory:** `frontend`
- **Environment Variables:**
  - `API_URL`: URL `/exec` của Web App GAS
  - `GOOGLE_CLIENT_ID`: OAuth Web Client ID
  - `DEMO_MODE`: `false`
- **Quy tắc phát hành Frontend (`sw.js`):**
  - Luôn tăng `VERSION` trong `app/frontend/sw.js` (hiện tại `qlcv-v45`) mỗi khi sửa JS/CSS/HTML.
  - `sw.js` tải đồng bộ `SHELL` với `{ cache: 'reload' }` và phục vụ `cacheFirst` cho JS/CSS/HTML (riêng `config.js` dùng `staleWhileRevalidate`), tránh lệch phiên bản giữa các ES Module.

---

## 4. Ứng dụng Di động (Android PWA / TWA & iOS)
- Giao diện Web (`https://qlcv-cbtd.onrender.com/`) đóng vai trò là ứng dụng di động thông qua [manifest.webmanifest](../frontend/manifest.webmanifest) và `.well-known/assetlinks.json`.
- **Cập nhật mã Frontend/Backend:** **Không cần build lại file `.apk`**. Sau khi Render deploy xong, app Android tự nhận phiên bản Service Worker mới ở lần mở tiếp theo hoặc khi người dùng bấm *"Tải lại"* trên thông báo cập nhật.
- **Chỉ build lại `.apk` (TWA/Bubblewrap)** khi thay đổi metadata trong `manifest.webmanifest` (tên app, biểu tượng, `start_url`, `theme_color`), đổi tên gói hoặc đổi khóa ký APK.

---

## 5. Checklist Nghiệm thu & Vận hành
- [ ] `npm test` đạt 100% (`115/115` test) trước khi push.
- [ ] Truy cập `GET <API_URL>` trả về `status: "ok"`, `runtime: "gas"`, đúng `buildId` (`cb0b14f-20261212`).
- [ ] `showConfig()` không còn cảnh báo thiếu `GOOGLE_CLIENT_ID` hoặc `BACKUP_FOLDER_ID`.
- [ ] Tab Triggers trên Apps Script có đủ **10 trình kích hoạt** không trùng lặp (chạy dưới `TRIGGER_OWNER_EMAIL`).
- [ ] `LOCK_TEST_TOOLS: true` và `ENABLE_PERF_RECORD: false` trên bản Live (`00_Namespace.js`).
- [ ] Kiểm tra `https://qlcv-cbtd.onrender.com/` trên Desktop & Mobile/Android: đăng nhập thành công, tải danh sách nhanh (SWR), thao tác lưu hiện thanh `Đang lưu…` khi chậm, không có lỗi Console.
- [ ] Kiểm tra định kỳ tab `SYS_HEALTH` và `ERROR_LOG` để phát hiện sớm bảng chạm ngưỡng cảnh báo cache (`>= 60%` = VÀNG, `>= 85%` = ĐỎ).
