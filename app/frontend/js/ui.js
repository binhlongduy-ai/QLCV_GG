// Lớp tương thích cho các view: giữ nguyên chữ ký hàm cũ, ủy quyền sang thư viện thành phần (js/components).
// Quy ước an toàn: dữ liệu luôn vào DOM qua textContent (h() chuyển chuỗi thành text node) – không dùng innerHTML.
// Thành phần mới nên dùng trực tiếp từ './components/index.js'; xem docs/COMPONENTS.md.

import { newRequestId } from './ids.js';
import {
  h, clear, mount, Spinner, Skeleton, EmptyState, ErrorState, AsyncView, Pagination, toast as showToast,
  Dialog, confirm, FormDialog, Badge, Kpi
} from './components/index.js';

export { h, clear, mount };

/* ---------- Nhãn tiếng Việt cho mã nghiệp vụ (mã lưu trữ là tiếng Anh snake_case) ---------- */
export const L = {
  status: { not_started: 'Chưa làm', in_progress: 'Đang thực hiện', completed: 'Đã hoàn thành' },
  priority: { high: 'Cao', normal: 'Bình thường', low: 'Thấp' },
  review: { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Bị từ chối' },
  ctype: { personal: 'Cá nhân', business: 'Doanh nghiệp' },
  cstatus: { new: 'Mới', managed: 'Đang quản lý', debt_recovery: 'Xử lý nợ' },
  ustatus: { active: 'Hoạt động', inactive: 'Vô hiệu hóa' },
  role: { Admin: 'Quản trị', BGD: 'Ban Giám đốc', KSV: 'Kiểm soát viên', CBTD: 'Cán bộ tín dụng' },
  assign: { primary: 'Phụ trách chính', collaborator: 'Phối hợp' },
  audit: {
    'user.create': 'Tạo người dùng', 'user.update': 'Sửa người dùng', 'user.unlock': 'Mở khóa tài khoản', 'user.auto_deactivate': 'Tự động khóa (30 ngày không đăng nhập)', 'customer.create': 'Tạo khách hàng',
    'customer.update': 'Sửa khách hàng', 'customer.archive': 'Lưu trữ khách hàng', 'customer.restore': 'Khôi phục khách hàng',
    'task.create': 'Tạo công việc', 'task.assign': 'Phân công', 'task.transfer': 'Chuyển giao', 'task.update': 'Sửa công việc',
    'task.start': 'Bắt đầu công việc', 'task.archive': 'Lưu trữ công việc', 'task.restore': 'Khôi phục công việc', 'task.remind': 'Nhắc việc',
    'progress.submit': 'Gửi tiến độ', 'progress.approve': 'Duyệt tiến độ', 'progress.reject': 'Từ chối tiến độ',
    'task.auto_complete': 'Tự động hoàn thành', 'admin.backup': 'Sao lưu', 'admin.reconcile': 'Vá dữ liệu',
    'audit.clear': 'Xóa nhật ký (đã xuất file)',
    'notification.broadcastUnit': 'Thông báo nhóm',
    'notification.support': 'Gửi hỗ trợ tới Admin',
    'mail.retry': 'Gửi lại email',
    'mail.clearOutbox': 'Xuất & xóa EmailOutbox',
    'user.updateNotify': 'Cài đặt nhận email'
  }
};
export const lbl = (map, k) => (map && map[k]) || k || '';

/* ---------- Định dạng ---------- */
export function fmtDate(ymd) {
  if (!ymd) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}
export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, hour: '2-digit', minute: '2-digit' });
}
export const todayYmd = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

/* ---------- Thành phần (ủy quyền sang js/components) ---------- */
export function badge(text, kind) { return Badge({ label: text, tone: kind }); }
export const statusBadge = (s) => badge(lbl(L.status, s), 'st-' + s);
export const priorityBadge = (p) => badge(lbl(L.priority, p), 'pr-' + p);
export const reviewBadge = (s) => badge(lbl(L.review, s), 'rv-' + s);
export function mailStatusBadge(info) {
  if (!info || !info.status) return null;
  const st = String(info.status).toUpperCase();
  if (st === 'SENT') {
    const t = fmtTime(info.sentAt);
    return badge('Đã gửi' + (t ? ' ' + t : ''), 'st-completed');
  }
  if (st === 'FAILED') return badge('Lỗi gửi mail', 'rv-rejected');
  if (st === 'DEFERRED') return badge('Hoãn do hạn mức', 'pr-normal');
  if (st === 'CANCELLED') return badge('Đã hủy mail', 'st-not_started');
  return badge('Chờ gửi mail', 'st-in_progress');
}

export function kpi(label, value, opts = {}) { return Kpi({ label, value, hint: opts.hint, tone: opts.tone, href: opts.href }); }

export function spinner(text) { return Spinner({ label: text }); }
export function emptyState(title, hint, action) { return EmptyState({ title, hint, action }); }
export function errorState(err, retry) { return ErrorState({ error: err, onRetry: retry }); }

/** Tải dữ liệu rồi vẽ; có trạng thái đang tải (mặc định skeleton hoặc cấu hình) và lỗi + nút thử lại (R14). */
export function load(root, loader, render, opts = {}) {
  return AsyncView({ container: root, loader, render, loading: opts.loading || { variant: 'cards', rows: 3 } }).reload();
}

/**
 * Khu vực danh sách: lần đầu hiện khung xương; các lần sau giữ kết quả cũ (làm mờ) cho tới khi có kết quả mới.
 * Chỉ kết quả của lần gọi mới nhất được vẽ. Trả về hàm tải lại.
 */
export function listLoader(results, loader, render, opts = {}) {
  return AsyncView({ container: results, loader, render, keepPrevious: true, loading: opts.loading || { variant: 'list', rows: 5 } }).reload;
}

/**
 * Tải dữ liệu theo mô hình Stale-While-Revalidate (SWR):
 * Hiển thị ngay dữ liệu cache (nếu có) và âm thầm cập nhật khi mạng trả về dữ liệu mới khác bản cũ.
 * Lần tải đầu (chưa có cache) luôn hiện khung xương, kể cả khi vùng chứa còn nội dung của màn hình trước.
 * Các lần tải lại sau đó giữ nguyên nội dung đang hiện cho tới khi có dữ liệu mới.
 * Chỉ kết quả của lần gọi reload() mới nhất được vẽ (bỏ kết quả muộn của lần gọi trước).
 * opts.loading: tham số cho Skeleton ({ variant, rows }); bỏ trống thì dùng vòng xoay.
 */
export function swrLoader(container, subscribe, render, opts = {}) {
  let seq = 0;
  let lastSig = null;
  let everRendered = false;
  const reload = () => {
    const mySeq = ++seq;
    let hasRendered = false;
    const renderIfChanged = (data) => {
      if (mySeq !== seq) return;
      let sig = null;
      try { sig = JSON.stringify(data); } catch (_) { sig = null; }
      if (hasRendered && sig !== null && sig === lastSig) return;
      lastSig = sig;
      hasRendered = true;
      everRendered = true;
      mount(container, render(data, reload));
    };
    const promise = Promise.resolve(subscribe(renderIfChanged));
    if (!hasRendered && (!everRendered || opts.keepPrevious === false)) {
      mount(container, opts.loading ? Skeleton(opts.loading) : Spinner());
    }
    promise.catch((err) => {
      if (mySeq !== seq) return;
      if (hasRendered) {
        toast('Không thể làm mới dữ liệu: ' + (err && err.message ? err.message : err), 'warn');
      } else {
        mount(container, ErrorState({ message: err && err.message ? err.message : String(err), onRetry: reload }));
      }
    });
    return promise;
  };
  reload();
  return reload;
}

export function pager(res, onPage) {
  return Pagination({ page: res.page, pageSize: res.pageSize, total: res.total, onPage });
}

/* ---------- Toast ---------- */
export function toast(msg, kind) {
  return showToast(msg, typeof kind === 'object' && kind ? kind : { kind: kind || 'info' });
}

/* ---------- Hộp thoại ---------- */
export function dialog({ title, body, actions }) { return Dialog({ title, body, actions }); }

export function confirmDialog(title, message, okLabel, danger) {
  return confirm({ title, message, okLabel, danger });
}

/**
 * Hộp thoại biểu mẫu. fields: [{name,label,type,required,options,value,hint,min,max,maxlength,showIf(values)}]
 * onSubmit(values, { requestId }) trả Promise; ném ApiError có details.field để hiện lỗi ngay dưới ô nhập.
 * Một requestId cho cả biểu mẫu: gửi lại sau lỗi mạng không tạo bản ghi thứ hai.
 */
export function formDialog({ title, fields, submitLabel, onSubmit, intro, draftKey }) {
  return FormDialog({ title, fields, submitLabel, onSubmit, intro, draftKey, requestId: newRequestId() });
}
