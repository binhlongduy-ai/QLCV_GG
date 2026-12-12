# Bàn giao 12/12/2026 — Rà soát & chỉnh sửa tính năng Thông báo

Người thực hiện: Claude Code (phiên "Đánh giá toàn diện QLCV_GG"), theo yêu cầu của chủ dự án.
Gửi: Antigravity và các tác nhân đang cùng triển khai dự án. **Đọc trước khi `clasp push` hoặc sửa `app/backend/src`.**

## 1. Thay đổi mã nguồn (chưa commit)

| Tệp | Thay đổi |
|---|---|
| `app/backend/src/25_Assignments.js` | Viết lại `Q.Assignments.reviewersFor` (người nhận thông báo `progress_submitted`) |
| `app/tests/notify-scope.test.js` | Mới: 4 kiểm thử khóa quy tắc dưới đây |
| `app/package.json` | Thêm `notify-scope.test.js` vào `npm test` |
| `app/tests/golden/characterization.json` | Cập nhật có chủ đích (Admin nhận ít hơn 2 thông báo chờ duyệt; mã NTF phía sau dịch số) |
| `app/backend/src/99_UpdateDescPGD02.js` | **Không phải của Claude.** Tệp này có trên Apps Script nhưng không có trong repo; đã kéo về để lần push không xóa nó. Chưa commit — chủ sở hữu tự quyết định giữ/xóa |

`npm test`: 108/108 đạt.

### Quy tắc mới cho thông báo "Tiến độ chờ duyệt" (chủ dự án đã chốt)

1. Gửi cho **mọi KSV đang hoạt động cùng đơn vị với người gửi báo cáo** (`org_unit`, so sánh bằng `Q.Policy.sameUnit`: bỏ khoảng trắng, không phân biệt hoa thường).
2. Đơn vị không có KSV đang hoạt động → gửi cho **Admin** đang hoạt động.
3. **Không bao giờ** gửi sang KSV đơn vị khác; không gửi cho chính người gửi.
4. Người được giao trong công việc (kể cả người phối hợp Thẩm Định) vẫn nhận như cũ (vòng lặp thứ hai trong `41_Svc_Progress.js`).

Lỗi cũ: nếu đơn vị người gửi không có KSV (ví dụ Admin ở "Hội sở") thì gửi cho KSV **mọi** đơn vị, và Admin luôn nhận mọi báo cáo.

Các loại thông báo khác đã rà soát, giữ nguyên: giao việc, đã duyệt/từ chối, hoàn thành, nhắc việc, thông báo nhóm, hỗ trợ.

## 2. Triển khai

- `clasp push` 35 tệp lúc ~19:00 (giờ VN); đã `clasp pull` đối chiếu: khớp.
- Deployment web app `AKfycbxbBvnh…` cập nhật **@38 → @39** ("Notify scope: progress_submitted only same-unit KSV (fallback Admin)"). Quay lui: `clasp update-deployment <id> -V 38`.
- `GET /exec` → `ok`, `runtime: gas`.

## 3. Sửa dữ liệu trực tiếp trên sổ đang chạy (QLCV_CBTD_DB)

Sửa bằng Google Sheets API, **không qua ứng dụng → không có dòng AuditLogs.**

| Thao tác | Số dòng | Ghi chú |
|---|---:|---|
| Đánh dấu đã đọc thông báo PGD 02 tạo trong ngày 12/12 | 251 | `read_at = 2026-12-12T11:30:17Z` |
| Đánh dấu đã đọc thông báo `progress_submitted` cũ của PGD 02 | 125 | `read_at = 2026-12-12T11:38:11Z`; mọi UPD liên quan đã duyệt/từ chối |
| **Xóa hẳn** mọi `unit_broadcast` (mọi đơn vị) | 41 | Notifications: 820 → 779 dòng. EmailOutbox giữ nguyên |
| Đánh dấu đã đọc `progress_submitted` cũ của KHDN/KHCN/Thẩm Định | 81 | `read_at = 2026-12-12T11:52:28Z` (thông báo gửi nhầm đơn vị do lỗi ở mục 1) |
| Tính lại `Users.unread_notifications` | 36 người | Khớp số chưa đọc thực tế sau mỗi bước |

Bản chụp tab Notifications trước mỗi bước nằm trong thư mục tạm của phiên Claude (không nằm trong repo); khôi phục khác: lịch sử phiên bản Google Sheets.

## 4. Phát hiện cần theo dõi (chưa xử lý)

- `TaskUpdates` thiếu UPD-014, UPD-020 và `Tasks` thiếu TSK-006, TSK-013, TSK-018, TSK-028; không có tab `Archive_*`, AuditLogs chỉ còn từ 09/12 → không truy được ai xóa.
- Giao việc hàng loạt: 11/12 (KHDN, ~70 thông báo trong 1 phút) và 12/12 (PGD 02, 242 thông báo trong 3 phút).
- Đa số người dùng chưa từng mở mục Thông báo.

## 5. Đề nghị với Antigravity

- Kéo/đọc các thay đổi ở mục 1 trước khi sửa tiếp `25_Assignments.js` hoặc `41_Svc_Progress.js`.
- Nếu `99_UpdateDescPGD02.js` là của bạn: commit vào repo (hoặc xóa khỏi cả repo lẫn Apps Script nếu đã chạy xong), để các lần `clasp push` sau không vô tình xóa/khôi phục nó.
- Trước mỗi `clasp push`, nên `clasp pull` vào thư mục tạm và `diff` với `app/backend/src` để không ghi đè thay đổi của bên kia.
