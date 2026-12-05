# 📝 Nhật ký phiên làm việc (Session Changelog)
**Ngày thực hiện:** 2026-12-05 → 2026-12-06  
**Dự án:** Quản lý Công việc Cán bộ Tín dụng (QLCV CBTD)  
**Hướng triển khai:** Phương án B (1 script duy nhất trên `QLCV_CBTD_DB`, tài khoản gửi `qlcv.info@gmail.com`) + Render Static SPA (`https://qlcv-cbtd.onrender.com`) + Android TWA  
**Tác giả / Hỗ trợ:** Nguyễn Bình & Antigravity AI Assistant

---

## 📌 1. Mục tiêu phiên làm việc
1. Triển khai **Hệ thống hàng đợi Email (`EmailOutbox`) & Digest hằng ngày** (Đợt 1 Backend), tách hoàn toàn việc gọi `MailApp.sendEmail()` ra khỏi khóa ghi `Env.lock()`.
2. Triển khai **Giao diện quản lý Email** (Đợt 2 Frontend): nhãn trạng thái thư, polling cập nhật, nút **Gửi lại** (`mail.retry`), nút bật/tắt nhận thư cá nhân (`user.updateNotify`) và màn hình thống kê hàng đợi/Quota Gmail cho Admin (`admin.mailStats`).
3. Bổ sung **Email khi thực hiện "Thông báo nhóm"** (`notification.broadcastUnit`): chuyển toàn bộ nội dung thông báo sang email, gắn tên người gửi `<Tên người tạo> (QLCV CBTD)`, `Reply-To` về email người tạo, chú thích nguồn gửi và nút mở nhanh `#/notifications`.
4. Cập nhật **Hướng dẫn sử dụng (`#/help`)** phần Email Tự động & Chủ động cho cả 3 vai trò `CBTD`, `KSV`, `BGD` và `FAQ`.
5. Chuyển quyền triển khai Web App Apps Script sang **`qlcv.info@gmail.com`**, cấp quyền `script.send_mail`, kiểm thử thực tế trên `Render` & `Demo`, và đánh giá tác động hiệu năng.

---

## 🚀 2. Tổng hợp các kết quả đã hoàn thành

### A. Đợt 1 — Backend Hàng đợi `EmailOutbox`, Digest & Mẫu thư an toàn (R13)
- **`00_Namespace.js`, `appsscript.json`, `10_Env_Gas.js`, `Env_Memory.js`, `22_Repositories.js`:**
  - Thêm cột `Users.email_optout` và bảng `EmailOutbox` (mở rộng 20 cột, gồm `sender_name` và `reply_to`).
  - Bổ sung scope `https://www.googleapis.com/auth/script.send_mail` và `Env.quotaLeft()` (có `try/catch` an toàn).
  - Thêm `Repo.outbox` với truy vấn chỉ mục `byKey` và `forTask`.
- **`14_NotifyExternal.js` & `50_Svc_Mail.js`:**
  - 5 mẫu thư sạch tuân thủ R13 (không chứa thông tin nhạy cảm của khách hàng, escape HTML đầy đủ): `ASSIGN`, `REMIND`, `DIGEST`, `ADMIN_ALERT`, `BROADCAST`.
  - `MailService.buildDigest()`: dựng thư tổng hợp lúc `07:45` (Thứ Hai – Thứ Bảy, `not_before = 08:05`).
  - `MailService.dispatch()`: giữ chỗ ngắn (`PROCESSING` + `lease_until`), gửi ngoài khóa theo thứ tự ưu tiên (`DIGEST` > `ASSIGN`/`BROADCAST` > `REMIND`), dự trữ quota cho `DIGEST`, hỗ trợ `MAIL_MODE = DRYRUN | TEST | LIVE`, cảnh báo `ADMIN_ALERT` khi quota `< 15`.
- **`40_Svc_Tasks.js`, `41_Svc_Progress.js`, `45_Svc_Notifications.js`, `90_Router.js`, `95_Setup.js`:**
  - `task.create`, `task.transfer`, `task.setCollaborator` xếp hàng `ASSIGN`; `task.remind` xếp hàng `REMIND` (chỉ Phụ trách chính & Phối hợp, tối đa 3 lần/việc/ngày).
  - `progress.review` (100%) và `task.archive` tự hủy thư chờ (`cancel_requested = 'Y'`).
  - `notification.broadcastUnit` xếp hàng `BROADCAST` kèm `sender_name` và `reply_to` là email người tạo.
  - Đăng ký `mail.status`, `mail.retry`, `admin.mailStats`, `user.updateNotify`; `installTriggers()` cài đủ 6 trigger (`dailyBackup`, `keepWarm`, `flushPerfLogs`, `archiveOldLogs`, `buildDigest`, `dispatchMail`).

### B. Đợt 2 — Frontend UI Mail & Hướng dẫn sử dụng
- **`api.js`, `ui.js`, `main.js`, `44_Svc_Dashboard.js`:**
  - Trả về `emailOptOut` trong `auth.me` / `app.bootstrap`; thêm nút **`Email: Bật / Email: Tắt`** trên thanh header (`main.js`).
- **`views/tasks.js`:**
  - Gắn `mailStatusBadge` (`Chờ gửi mail`, `Đã gửi hh:mm`, `Hoãn do hạn mức`, `Lỗi gửi mail`, `Đã hủy mail`), polling mỗi 60s khi tab đang hiển thị và nút **Gửi lại** cho thư `FAILED`.
- **`views/admin.js`:**
  - Tại **Quản trị → Hệ thống (`#/admin/system`)**, bổ sung thẻ **Hàng đợi Email & Quota Gmail** (cô lập lỗi riêng để không ảnh hưởng các khối Toàn vẹn / Sao lưu / Xuất Excel) kèm danh sách tối đa 30 thư lỗi và nút **Gửi lại**.
- **`views/shared.js`, `views/help.js`, `sw.js`:**
  - Cập nhật toast thông báo nhóm hiển thị số email xếp hàng; bổ sung mục hướng dẫn **Email Tự động & Chủ động** cho `CBTD`, `KSV`, `BGD` và `FAQ`; nâng Service Worker lên **`qlcv-v21`**.

---

## ✅ 3. Kiểm thử, Triển khai & Chuỗi Commit
- **Kiểm thử tự động (`npm test`):** **86/86 PASS** (gồm unit test `EmailOutbox`, `Digest`, `BROADCAST`, `admin.mailClear`, `writeMany`, `compact CacheService`, `architecture.test.js`, `characterization.test.js`).
- **Chuỗi commit trên nhánh `main`:**
  - `d67a826` — Đợt 1 Backend `EmailOutbox` & `Digest`
  - `f8fb73b` — Đợt 2 Frontend UI Mail
  - `d5dcfa3` — Bump `sw.js` `qlcv-v18`
  - `c0abe04` — Bảo vệ `quotaLeft` / `adminStats` & cô lập lỗi trên `adminSystemView`
  - `ebcbf04` — Log kết quả `dispatchMail` / `buildDigest` và hiển thị chi tiết lỗi `MailApp`
  - `70ee7a3` — Thêm `checkMailQuota()` kích hoạt OAuth `script.send_mail`
  - `efec753` — Bổ sung hướng dẫn Email cho `CBTD` / `KSV` / `BGD` & `FAQ`
  - `515df48` — Bổ sung gửi Email khi thực hiện **Thông báo nhóm (`BROADCAST`)**
  - `65d74c3` — Tạo nhật ký phiên & báo cáo `.docx`
  - `e814f41` — Cache `mail.status` (45s TTL) & giãn polling `180s` (tối đa 5 lần)
  - `3344805` — Xóa trắng body sau `SENT`, lưu trữ `EmailOutbox`, nhúng `mailStatus` vào `task.list`/`task.get`
  - `7a21434` — Bổ sung `admin.mailExport` & `admin.mailClear` (Lựa chọn A)
  - `fc85263` — Thay `clearAll+insertMany` bằng `replaceTable` an toàn, hạ `MAIL_ARCHIVE_DAYS = 14`, thoát sớm `dispatchMail`, tách `ADMIN_ALERT` khỏi lock
  - `6450fe2` — Thoát sớm `dispatchMail` xét đủ `not_before`/`quota`, xả kết quả 1 lần cuối lô, chống gửi trùng `ADMIN_ALERT`
  - `f7341da` — Cài đặt 3 đề xuất `gas-perf-audit`: `writeMany` gom dòng liên tiếp, `moveRows` an toàn trong `archiveOldLogs()`, nén `CacheService` (`compact: 1`)
- **Môi trường Live:**
  - **Apps Script (`qlcv.info@gmail.com`):** Đã cấp quyền `script.send_mail`, chạy `bootstrapDatabase()`, chạy `installTriggers()` (6 triggers), Deploy **"Mail to"** **Version 28 (`@28`)** (`AKfycbxbBvnhxtEGR_TOd2b7NIYCeUEPTJjRax4LatsSMyzXZtV3fKNr9cXtEWNZC9YXt2lX/exec`).
  - **Render (`QLCV-CBTD`):** `https://qlcv-cbtd.onrender.com/` (`sw.js` `qlcv-v24`); Android APK (TWA) không cần build/cài lại.

---

## 📊 4. Đánh giá nhanh tác động hiệu năng & Giải pháp đề xuất
1. **Thao tác ghi:** Không gọi `MailApp` trong khóa `Env.lock()`, chỉ ghi batch vào `EmailOutbox` (độ trễ tăng thêm rất nhỏ ~0.1–0.3s khi bảng gọn).
2. **Hiển thị Frontend:** `mail.status` chạy bất đồng bộ sau khi render bảng/chi tiết nên không chặn tốc độ mở màn hình; tuy nhiên hiện dùng `api.call` (chưa cache client) và poll 60s/lần (nhanh hơn chu kỳ gửi 10 phút của `dispatchMail`).
3. **Dung lượng `EmailOutbox`:** Lưu `html_body` + `text_body` lâu dài sẽ làm tab phình to và tiến gần ngưỡng `CacheService` (8 chunks).
4. **3 giải pháp tối ưu đề xuất:**
   - *(Ưu tiên cao — Frontend)* Dùng `api.callCached('mail.status', ..., { ttl: 45000 })` và giãn chu kỳ polling từ 60s → **180s (3 phút)**, giới hạn số lần poll.
   - *(Ưu tiên cao — Backend)* Xóa trắng `html_body`/`text_body` sau khi thư chuyển sang `SENT`, và dọn/lưu trữ thư `SENT`/`CANCELLED` cũ hơn 30 ngày trong `archiveOldLogs()`.
   - *(Mở rộng)* Trả kèm tóm tắt `mailStatus` trong `task.list` / `task.get` để bỏ hẳn 1 round-trip `mail.status` khi mở trang.
