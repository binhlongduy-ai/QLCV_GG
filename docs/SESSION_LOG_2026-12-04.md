# 📝 Nhật ký phiên làm việc (Session Changelog)
**Ngày thực hiện:** 2026-12-03 → 2026-12-04  
**Dự án:** Quản lý Công việc Cán bộ Tín dụng (QLCV CBTD)  
**Hướng triển khai:** Google Apps Script + Google Sheets (`QLCV_CBTD_DB`) + Render Static SPA (`https://qlcv-cbtd.onrender.com`) + Android TWA (`QLCV_CBTD.apk`)  
**Tác giả / Hỗ trợ:** Nguyễn Bình & Antigravity AI Assistant

---

## 📌 1. Mục tiêu phiên làm việc
1. Hoàn thiện đóng gói ứng dụng chạy độc lập trên **Android (APK TWA)** và **iOS (PWA Safari)**, xử lý ẩn thanh địa chỉ Chrome trên Android APK.
2. Bổ sung **màn hình Hướng dẫn sử dụng (`#/help`)** ngay trong App cho từng vai trò (`CBTD`, `KSV`, `BGD`, `Admin`), hướng dẫn cài đặt Android/iOS và FAQ.
3. Đo kiểm tốc độ thực tế trên hệ thống live (GAS `/exec` & Render), triển khai toàn bộ danh mục tối ưu **K-01 → K-17** (hiệu năng, bảo mật, UX, kiểm thử).
4. Xây dựng **Nhật ký đăng nhập (`LoginLogs`)** độc lập hoàn toàn với `AuditLogs` nghiệp vụ.
5. Kiểm tra cấu hình vận hành trên Google Apps Script (`BACKUP_FOLDER_ID`, `GOOGLE_CLIENT_ID`), kiểm thử và đồng bộ lên môi trường live.

---

## 🚀 2. Tổng hợp các kết quả đã hoàn thành

### A. Tối ưu hiệu năng & Bảo mật (`K-01 → K-17`, `v1.1.0`)
1. **Backend Google Apps Script (Deployment `@9`, `version: 1.1.0`, `buildId: e0dce55-20261204`):**
   - **Đọc Sheets 2 lượt + Cache đọc-qua (`11_Driver_Sheet.js`):** Giảm từ 3–4 lượt gọi Sheets/tab xuống 2 lượt; cache đọc-qua theo bảng trong `CacheService` gắn khóa phiên bản `ver:<bảng>` (chia mảnh tự động, ghi log cảnh báo `CACHE_SKIP`/`CACHE_ERR`).
   - **Đọc đuôi `readTail` dùng `CacheService` (`11_Driver_Sheet.js`, `22_Repositories.js`, `24_Activity.js`, `46_Svc_Audit.js`):** `audit.list` trang 1 và `Q.Audit.find` (`recentByKey`, cửa sổ 2.000 dòng) ưu tiên đọc từ `CacheService` (0 lời gọi Sheets khi cache hit).
   - **Batch Write / Unit-of-Work (`02_Store.js`, `80_Pipeline.js`):** Gom nhiều `insert` cùng bảng thành 1 lượt `appendMany`, gộp nhiều `update` cùng dòng thành 1 lượt `driver.write`, tự `rollbackBatch()` khi có lỗi.
   - **Rút gọn khóa ghi (`80_Pipeline.js`, `90_Router.js`):** Khai báo `tables: [...]` theo từng action ghi để chỉ `resetTables(def.tables)` trong `Env.lock`; bỏ xác minh lại tokeninfo trong khóa; đo `meta.lockMs`, `meta.ms`, `meta.sheetCalls`, `meta.unread`.
   - **Bảo mật & Toàn vẹn (`12_Google_Auth.js`, `21_Access.js`, `40_Svc_Tasks.js`, `42_Svc_Customers.js`, `98_Backup.js`, `95_Setup.js`):**
     - **K-01:** CBTD bị chặn tạo công việc cho khách hàng ngoài phạm vi được giao (`Policy.canSeeCustomer`).
     - **K-07 / K-08:** Bắt buộc `BACKUP_FOLDER_ID` và `GOOGLE_CLIENT_ID` trong Script Properties (đã cấu hình thư mục Drive `1iqrcNRMOCrZRyrnqEO_tottwcS9594hr`).
     - **K-15:** Bỏ `'unsafe-inline'` khỏi `style-src` trong `index.html` & `render.yaml`, bổ sung HTTP headers bảo mật (`CSP frame-ancestors 'none'`, `HSTS`, `Permissions-Policy`).
     - **K-16:** Khóa lạc quan `expectedUpdatedAt` cho `task.update` & `customer.update`.
     - **K-12:** Cảnh báo ngưỡng 15.000 dòng trong `admin.integrity` và hàm `archiveOldLogs()` chuyển dữ liệu > 90 ngày sang `Archive_*`.
     - Thêm `keepWarm()` và `onEdit(e)` trong `95_Setup.js`.

2. **Frontend SPA & PWA (`sw.js` `qlcv-v7`):**
   - **Khởi động 1 request (`app.bootstrap`):** Gộp `auth.me` + dữ liệu màn hình đầu + `unreadNotifications`; đồng bộ chuông miễn phí qua `meta.unread` trong mọi phản hồi; nâng chu kỳ polling lên 5 phút.
   - **Cache phiên & Optimistic / Cập nhật tại chỗ (`cache.js`, `tasks.js`, `reviews.js`, `notifications.js`):** Cache TTL cho danh mục tra cứu (`user.options`, `customer.list`) và các danh sách; bỏ gọi lại `task.get` / `progress.pending` / `notification.list` sau khi ghi thành công.
   - **UX & Preload (`index.html`, `main.js`, `api.js`, `state.js`, `form-dialog.js`):** Preconnect + modulepreload; lazy-load views kết hợp precache đầy đủ trong `sw.js` (`qlcv-v7`) và preload song song lúc khởi động; lưu nháp biểu mẫu `sessionStorage` (`draftKey`); phân loại lỗi (`NETWORK`, `BUSY`, `UNAUTHENTICATED`) + retry ghi tối đa 30s; bật `Skeleton` loading; tìm kiếm nhanh khách hàng khi > 100 bản ghi.

### B. Tính năng mới trong phiên
1. **Màn hình Hướng dẫn sử dụng (`#/help` — [help.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/views/help.js)):**
   - Tự nhận diện vai trò đang đăng nhập (`CBTD`, `KSV`, `BGD`, `Admin`), trình bày quy trình thao tác từng bước theo vai trò, tab hướng dẫn cài đặt **Android & iOS** và **Quy tắc & FAQ**.
2. **Nhật ký đăng nhập độc lập (`LoginLogs` — [49_Svc_LoginLogs.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/49_Svc_LoginLogs.js), [admin.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/frontend/js/views/admin.js)):**
   - Bảng `LoginLogs` độc lập với `AuditLogs` (tự tạo tab `LoginLogs` nếu Google Sheet cũ chưa có).
   - `login.record` ghi ngầm 1 lần mỗi phiên đăng nhập (nhận diện nguồn `web`, `pwa`, `android-app`, `demo`) không chặn giao diện.
   - Tab **Quản trị → Nhật ký đăng nhập (`#/admin/logins`)** cho Admin tra cứu theo tên/email, vai trò, khoảng ngày.

### C. Triển khai Mobile (Android TWA & iOS) & Hạ tầng Render
- **Render:** Thống nhất một Static Site duy nhất **`QLCV-CBTD`** (`https://qlcv-cbtd.onrender.com/`) trỏ tới `binhlongduy-ai/QLCV_GG` nhánh `main`.
- **Android APK (TWA):** Đóng gói `QLCV_CBTD.apk` qua PWABuilder (`com.onrender.qlcv_cbtd.twa`), cập nhật `sha256_cert_fingerprints` thật (`CF:80:8C:...`) vào `app/frontend/.well-known/assetlinks.json` để mở toàn màn hình không thanh địa chỉ Chrome.

---

## ✅ 3. Kiểm thử & Xác nhận
- **`npm test`:** **66/66 PASS** (chạy được độc lập ngay trong thư mục `app/`).
- **Live GAS `/exec`:** `https://script.google.com/macros/s/AKfycbxbBvnhxtEGR_TOd2b7NIYCeUEPTJjRax4LatsSMyzXZtV3fKNr9cXtEWNZC9YXt2lX/exec` → Deployment `@9`, `version: 1.1.0`.
- **Live Render:** `https://qlcv-cbtd.onrender.com/` → `sw.js` `qlcv-v7`, các tính năng `#/help`, `#/admin/logins`, `#/admin/system` hoạt động bình thường.
- **Google Sheet dữ liệu (`QLCV_CBTD_DB`):** `https://docs.google.com/spreadsheets/d/1JznLibHW3auybs3pG5V6vm8mXbj7QQsPypH5bfAGKg0/edit`.
