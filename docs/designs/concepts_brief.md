# Tối ưu hiệu năng mở và lọc danh sách (KSV / BGD / Admin)

* **Author:** binhlongduy-ai (Nguyễn Bình)
* **Date:** 2026-12-15

## Overview

Giải quyết tình trạng chậm khi nhóm **KSV / BGD / Admin** mở và lọc danh sách ở 3 màn hình **Công việc (`task.list`)**, **Khách hàng (`customer.list`)**, và **Tổng quan (`dashboard.overview`)** trên cả Web PC và Android 4G, trong ràng buộc bắt buộc giữ nguyên hạ tầng **Google Apps Script + Google Sheets (chi phí 0 đồng)**.

Mục tiêu cốt lõi là đưa thao tác lọc, tìm kiếm và chuyển trang trên dữ liệu đang hoạt động (Active) về **phản hồi tức thì trên trình duyệt (0 gọi mạng)**, đồng thời cắt bỏ các thao tác đọc thừa ở Backend (`EmailOutbox`) khỏi đường dẫn chính.

## Analysis

### 1. Nguyên nhân gốc rễ đã kiểm chứng trong mã nguồn
* **Frontend gọi GAS cho từng tổ hợp bộ lọc (`tasks.js`, `customers.js`, `dashboard.js`, `cache.js`):** Mọi thay đổi ở bộ lọc (Đơn vị, Cán bộ, Trạng thái, Ưu tiên, Quá hạn, Từ khóa `q`, Trang) tạo thành một cache key riêng trong `cache.js` và gọi `POST` tới GAS Web App. Trên Android 4G, mỗi request chịu thêm 1 vòng chuyển hướng `302 Redirect` của GAS (`script.google.com` -> `script.googleusercontent.com`) cộng với thời gian thức dậy của container V8 (cold start 1.5–4 giây).
* **Không nạp trước dữ liệu cho KSV / Admin (`44_Svc_Dashboard.js`):** `startView` của KSV là `reviews` và Admin là `admin`, nên `app.bootstrap` không tải sẵn dữ liệu cho `Công việc`, `Khách hàng` hay `Tổng quan`. Khi chuyển sang 3 màn hình này, trình duyệt phải chờ request đầu tiên từ đầu.
* **Backend đọc thừa bảng `EmailOutbox` và mất cache toàn cục (`40_Svc_Tasks.js`, `11_Driver_Sheet.js`):**
  * `task.list` (dòng 61) gọi đồng bộ `Q.MailService.statusMap(...)`, kéo theo đọc toàn bộ bảng `EmailOutbox` (chứa `html_body`/`text_body` kích thước lớn). Khi `EmailOutbox` vượt ngưỡng 8 mảnh × 85.000 ký tự (`CACHE_SKIP`), driver buộc phải đọc thẳng Google Sheets trên mỗi lần tải danh sách Công việc.
  * Cơ chế `bumpVer(t)` trong `11_Driver_Sheet.js` xóa cache đọc-qua của cả bảng mỗi khi bất kỳ người dùng nào ghi dữ liệu, khiến KSV/BGD/Admin bị hụt cache liên tục.

### 2. Mâu thuẫn kỹ thuật & Hướng giải quyết (TRIZ)
* **Mâu thuẫn 1 — Lọc tại chỗ vs Độ tươi dữ liệu:** Lọc trên RAM trình duyệt mất 0 ms nhưng có thể hiển thị dữ liệu cũ vài chục giây nếu CBTD khác vừa cập nhật. Giải quyết bằng cách gắn `dataVer` vào `meta` của các phản hồi API và chạy SWR ngầm khi `dataVer` đổi.
* **Mâu thuẫn 2 — Tải tập dữ liệu gọn vs Phân quyền R3 & Băng thông 4G:** Ở quy mô hiện tại (~387 việc, ~376 khách hàng), một bản Working Set rút gọn (bỏ mô tả dài, chỉ lấy bản ghi chưa lưu trữ) chỉ nặng khoảng 80–150 KB JSON (~20–35 KB gzip). Backend vẫn chạy `P.visibleTasks(ctx)` và `P.visibleCustomers(ctx)` trước khi xuất snapshot nên không làm lộ dữ liệu ngoài phạm vi quyền.
* **Mâu thuẫn 3 — Hiển thị trạng thái Email vs Coupling `EmailOutbox`:** Gỡ `mailStatuses` khỏi critical path của `task.list` (Frontend đã có sẵn cơ chế gọi `mail.status` bất đồng bộ sau khi vẽ bảng).

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Đưa thao tác lọc, tìm kiếm, sắp xếp và phân trang dữ liệu Active ở 3 màn hình (`Công việc`, `Khách hàng`, `Tổng quan`) về thực thi tại trình duyệt (0 network call).
  * Nạp trước (prefetch) Working Set nhẹ sau khi `app.bootstrap` xong (khi mạng rảnh).
  * Tách `mailStatuses` khỏi `task.list` và giữ nguyên kiểm soát phân quyền R3 ở Backend.
* **Out-of-Scope Non-Goals:**
  * Không chuyển CSDL sang PostgreSQL / Supabase / Cloud Run (giữ chi phí 0 đồng trên GAS + Sheets).
  * Không đưa dữ liệu đã lưu trữ (`archived_at != ''`), `TaskUpdates` hay `AuditLogs` vào Working Set phía Client.
  * Không thay đổi luồng ghi dữ liệu (`Env.lock`, `SheetDriver.writeMany`, `requestId` idempotency).

## Alternatives Weighed

1. **Phương án A — Tối ưu thuần Server-side (bị từ chối một phần):** Chỉ gỡ `mailStatuses` khỏi `task.list` và cache từng bộ lọc trong `CacheService`. *Lý do từ chối:* Vẫn không giải quyết được độ trễ 1.5–4 giây cho mỗi lần đổi bộ lọc hoặc chuyển trang trên Android 4G do mỗi thao tác vẫn phải gửi HTTP POST qua `302 Redirect` tới GAS.
2. **Phương án B — Client Working Set toàn phần cho cả Active và Archived (bị từ chối):** Nạp toàn bộ dữ liệu kể cả bản ghi lưu trữ về trình duyệt. *Lý do từ chối:* Dữ liệu phình to theo thời gian vận hành (vượt ngưỡng vài nghìn dòng), làm chậm lần tải đầu trên 4G.
3. **Phương án C — Hybrid: Client Working Set cho dữ liệu Active + Server-side cho Archived + Tách `mailStatuses` (Đề xuất):** Tập trung Working Set nhẹ cho dữ liệu đang hoạt động (~387 việc / ~376 KH), giữ tra cứu `Đã lưu trữ` trên Server, và nạp `mail.status` bất đồng bộ sau khi render bảng.

## Key Decisions & Staging for Next Steps

Các quyết định đã thống nhất để chuyển sang `/egm-draft`:
1. **Kiến trúc mục tiêu (Phương án C — Hybrid):** Dùng Client Working Set (SWR + `meta.dataVer`) cho toàn bộ dữ liệu Active ở 3 màn hình `Công việc`, `Khách hàng`, `Tổng quan`; giữ tra cứu `Đã lưu trữ` (`status === 'archived'`) chạy trực tiếp trên Server.
2. **Tính `Tổng quan` trên Client:** Cho phép Frontend tính toán động KPI, `byStatus`, `byAssignee`, `director` và `upcoming` từ Working Set khi KSV/BGD/Admin đổi bộ lọc `Đơn vị` / `Cán bộ` (kèm số đếm `archived` theo CBTD từ snapshot tổng quan để khớp 100% logic `44_Svc_Dashboard.js`).
3. **Tách `mailStatuses` bất đồng bộ:** Gỡ `Q.MailService.statusMap` khỏi đường dẫn chính của `task.list`; Frontend hiển thị bảng Công việc ngay và cập nhật badge trạng thái Email sau 1 nhịp qua `mail.status`.
4. **Chu kỳ đồng bộ & Tải trước:** TTL SWR 45–60 giây kết hợp `meta.dataVer` (gắn từ `ver:Tasks`, `ver:Customers`, `ver:TaskAssignees`) để tự đánh dấu stale khi có biến động dữ liệu, và nạp trước Working Set khi rảnh sau `app.bootstrap`.
