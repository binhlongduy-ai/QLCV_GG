# Hướng dẫn triển khai tin nhắn SMS & Zalo ZNS cho chức năng Nhắc việc

Hệ thống `QLCV_CBTD` đã tích hợp sẵn lớp gửi cảnh báo nhắc việc đa kênh tại [14_NotifyExternal.js](file:///d:/QLCV_LH_Code/QLCV_GG/app/backend/src/14_NotifyExternal.js):
- **Email (`MailApp`):** Hoạt động **ngay lập tức** trên Google Apps Script, tự động gửi đầy đủ thông tin công việc tới **CBTD phụ trách chính + Cán bộ phối hợp + toàn bộ KSV trong Đơn vị**.
- **SMS / Zalo ZNS:** Do Google Apps Script không tự gửi được SMS/Zalo nếu chưa kết nối cổng nhà cung cấp dịch vụ bên thứ 3, hệ thống sử dụng **Script Properties** để kết nối linh hoạt theo 3 chế độ dưới đây.

---

## 1. Cấu hình `Script Properties` trên Google Apps Script
Mở **Apps Script (`QLCV_CBTD_DB`) → Project Settings → Script Properties**, thêm các khóa tương ứng với kênh đơn vị lựa chọn:

### Phương án A: Gửi SMS Brandname qua **eSMS.vn** (khuyên dùng cho triển khai nhanh)
| Khóa (`Property`) | Giá trị / Ý nghĩa |
|---|---|
| `SMS_PROVIDER` | `esms` |
| `SMS_API_KEY` | ApiKey lấy từ trang quản trị eSMS |
| `SMS_SECRET_KEY` | SecretKey lấy từ trang quản trị eSMS |
| `SMS_BRANDNAME` | Tên Brandname đã duyệt (ví dụ `AGRIBANK` hoặc để trống dùng đầu số CSKH `SmsType=8`) |

**Các bước triển khai thực tế:**
1. Đăng ký tài khoản doanh nghiệp tại `esms.vn` (hoặc nhà cung cấp Viettel/VNPT Brandname tương đương).
2. Nộp hồ sơ định danh Brandname (hoặc dùng đầu số mặc định để test trước).
3. Lấy `ApiKey` và `SecretKey`, nhập vào Script Properties của `QLCV_CBTD_DB`.
4. Cập nhật đầy đủ cột **Số điện thoại (`phone`)** cho CBTD/KSV trong **Quản trị → Người dùng**.

---

### Phương án B: Gửi tin nhắn Zalo qua **Zalo Official Account (Zalo ZNS)**
| Khóa (`Property`) | Giá trị / Ý nghĩa |
|---|---|
| `SMS_PROVIDER` | `zalo_zns` |
| `ZALO_OA_TOKEN` | Access Token của Zalo OA (cập nhật định kỳ hoặc qua Webhook trung gian) |
| `ZALO_ZNS_TEMPLATE_ID` | ID mẫu tin nhắn ZNS đã được Zalo duyệt |

**Các bước triển khai thực tế:**
1. Tạo và xác thực **Zalo Official Account (OA)** của Chi nhánh/Phòng giao dịch tại `oa.zalo.me`.
2. Tạo mẫu **ZNS** thông báo nhắc việc với các tham số: `taskCode`, `title`, `dueAt`, `priority`.
3. Điền `ZALO_OA_TOKEN` và `ZALO_ZNS_TEMPLATE_ID` vào Script Properties.

---

### Phương án C: Kết nối qua **Webhook nội bộ / Viettel / VNPT Gateway** (`webhook`)
Nếu đơn vị có sẵn máy chủ trung gian hoặc API nội bộ:
| Khóa (`Property`) | Giá trị / Ý nghĩa |
|---|---|
| `SMS_PROVIDER` | `webhook` |
| `SMS_WEBHOOK_URL` | Đường dẫn `POST` nhận JSON `{ phone, message, meta: { taskCode, title, dueAt, priority } }` |
| `SMS_WEBHOOK_TOKEN` | (Tùy chọn) Bearer token xác thực gửi trong header `Authorization` |

---

## 2. Cấu hình bổ sung cho Email nhắc việc
- **`APP_URL` (khuyên đặt):** `https://qlcv-cbtd.onrender.com` — giúp Email nhắc việc có nút **"Mở công việc trên QLCV CBTD"** dẫn thẳng tới chi tiết công việc `#/tasks/<taskId>`.
- **Hạn mức Email của Google:** Gmail cá nhân ~100 email/ngày; Google Workspace ~1.500 email/ngày.
