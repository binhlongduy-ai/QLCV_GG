import { h, toast, confirmDialog, formDialog, reviewBadge, fmtDateTime, badge, L, lbl } from '../ui.js';
import * as api from '../api.js';

export const opts = (items, value, label, blank) =>
  (blank ? [{ value: '', label: blank }] : []).concat(items.map((i) => ({ value: i[value], label: typeof label === 'function' ? label(i) : i[label] })));
/** Lựa chọn từ một bảng nhãn {mã: nhãn}, ví dụ L.priority. */
export const mapOptions = (map, blank) => opts(Object.entries(map).map(([k, v]) => ({ k, v })), 'k', 'v', blank);
/** Nhãn hiển thị một cán bộ trong danh sách chọn. */
export const userLabel = (u) => `${u.fullName} (${u.employeeCode}${u.orgUnit ? ' · ' + u.orgUnit : ''})`;

/** Nạp danh sách CBTD/KSV theo đơn vị vào thẻ <select> lọc cán bộ. */
export async function populateAssigneeFilter(selectEl, unit, selectedId) {
  if (!selectEl) return;
  try {
    const res = await api.callCached('user.options', { mode: 'filter', ...(unit ? { unit } : {}) }, { ttl: 300000 });
    const items = (res && res.items) || [];
    selectEl.textContent = '';
    selectEl.appendChild(h('option', { value: '' }, 'Tất cả cán bộ'));
    items.forEach((u) => {
      const label = unit ? `${u.fullName} (${u.employeeCode})` : `${u.fullName} (${u.orgUnit || u.employeeCode})`;
      selectEl.appendChild(h('option', { value: u.userId }, label));
    });
    selectEl.value = items.some((u) => u.userId === selectedId) ? selectedId : '';
  } catch (e) { /* giữ lựa chọn mặc định nếu lỗi tải */ }
}

export async function approve(u, done, app) {
  if (u.progressPct < 100 && u.task && app && app.can('task.update')) {
    try {
      const primaryId = u.task.primary && u.task.primary.userId;
      const optRes = await api.callCached('user.options', { mode: 'collaborator', primaryUserId: primaryId || '' }, { ttl: 300000 });
      const collabOpts = (optRes.items || []).filter((x) => !primaryId || x.userId !== primaryId);
      formDialog({
        title: 'Duyệt tiến độ',
        submitLabel: 'Duyệt',
        intro: `Duyệt báo cáo tiến độ ${u.progressPct}% của ${u.submittedBy.name}? Bạn có thể bổ sung/đổi cán bộ phối hợp (cùng đơn vị hoặc Thẩm Định) nếu cần.`,
        fields: [
          {
            name: 'collaboratorUserId',
            label: 'Cán bộ phối hợp (tùy chọn)',
            type: 'select',
            value: u.task.collaborator ? u.task.collaborator.userId : '',
            options: opts(collabOpts, 'userId', userLabel, '— Không có —')
          }
        ],
        onSubmit: async (v, { requestId }) => {
          const r = await api.call('progress.review', {
            updateId: u.updateId,
            decision: 'approve',
            collaboratorUserId: v.collaboratorUserId || null
          }, { requestId });
          toast('Đã duyệt tiến độ', 'ok');
          done(true, r);
        }
      });
      return;
    } catch (e) { /* fallback confirm thường nếu không tải được options */ }
  }
  const msg = `Duyệt báo cáo tiến độ ${u.progressPct}% của ${u.submittedBy.name}?` +
    (u.progressPct === 100 ? ' Công việc sẽ tự động chuyển sang "Đã hoàn thành" và không thể mở lại.' : '');
  if (!(await confirmDialog('Duyệt tiến độ', msg, 'Duyệt'))) return;
  try { const r = await api.call('progress.review', { updateId: u.updateId, decision: 'approve' }); toast('Đã duyệt tiến độ', 'ok'); done(true, r); }
  catch (e) { toast(e.message, 'error'); done(false); }
}

export function reject(u, done) {
  formDialog({
    title: 'Từ chối báo cáo tiến độ', submitLabel: 'Từ chối',
    intro: 'Lý do sẽ được hiển thị cho cán bộ gửi báo cáo; báo cáo vẫn được lưu trong lịch sử.',
    fields: [{ name: 'comment', label: 'Lý do từ chối', type: 'textarea', required: true, maxlength: 1000 }],
    onSubmit: async (v, { requestId }) => { const r = await api.call('progress.review', { updateId: u.updateId, decision: 'reject', comment: v.comment }, { requestId }); toast('Đã từ chối báo cáo', 'ok'); done(true, r); }
  });
}

/** Một mục trên dòng thời gian tiến độ. */
export function updateItem(app, u, done) {
  const canReview = app.can('progress.review') && u.reviewStatus === 'pending';
  const own = app.me.role.code !== 'Admin' && u.submittedBy.userId === app.me.user.userId;
  return h('li', { class: 'tl-item rv-' + u.reviewStatus },
    h('div', { class: 'tl-h' }, h('strong', null, u.progressPct + '%'), reviewBadge(u.reviewStatus),
      h('span', { class: 'muted sm' }, u.submittedBy.name + ' · ' + fmtDateTime(u.submittedAt))),
    h('p', { class: 'tl-n' }, u.narrative),
    u.reviewedBy && h('div', { class: 'muted sm' }, (u.reviewStatus === 'approved' ? 'Duyệt bởi ' : 'Từ chối bởi ') + u.reviewedBy.name + ' · ' + fmtDateTime(u.reviewedAt) +
      (u.reviewComment ? ' — ' + u.reviewComment : '')),
    canReview && (own
      ? h('div', { class: 'muted sm' }, 'Báo cáo do bạn gửi — cần người khác duyệt.')
      : h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: () => approve(u, done, app) }, 'Duyệt'),
        h('button', { class: 'btn sm danger', onclick: () => reject(u, done) }, 'Từ chối'))));
}

export function progressBar(pct) {
  const fill = h('div');
  fill.style.width = `${pct}%`;
  return h('div', { class: 'pbar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Tiến độ đã duyệt' },
    fill, h('span', null, pct + '%'));
}

export { badge };

export const ORG_UNITS = ['BGD', 'KHDN', 'KHCN', 'Thẩm Định', 'PGD 01', 'PGD 02', 'PGD 03', 'PGD 05'];

/** Hộp thoại Thông báo nhóm dùng chung cho Tổng quan (Dashboard) và Thông báo (KSV/BGD/Admin). */
export function openBroadcastDialog(app, { defaultUnit = '', onDone } = {}) {
  const role = app.me && app.me.role && app.me.role.code;
  const canPickUnit = role === 'BGD' || role === 'Admin';
  const myUnit = (app.me && app.me.user && app.me.user.orgUnit) || '';
  const unitList = myUnit && !ORG_UNITS.includes(myUnit) ? [myUnit, ...ORG_UNITS] : ORG_UNITS;
  const fields = [];
  if (canPickUnit) {
    fields.push({
      name: 'orgUnit', label: 'Đơn vị nhận', type: 'select', required: true,
      value: defaultUnit || myUnit || unitList[0],
      options: unitList.map((u) => ({ value: u, label: u }))
    });
  }
  fields.push({ name: 'message', label: 'Nội dung thông báo nhóm', type: 'textarea', required: true, maxlength: 250 });
  formDialog({
    title: 'Thông báo nhóm',
    submitLabel: 'Gửi thông báo',
    intro: canPickUnit
      ? 'Đẩy thông báo tới toàn bộ cán bộ đang hoạt động trong đơn vị được chọn (trừ bạn).'
      : `Đẩy thông báo tới toàn bộ cán bộ đang hoạt động trong đơn vị ${myUnit || 'của bạn'} (trừ bạn).`,
    fields,
    onSubmit: async (v, { requestId }) => {
      const res = await api.call('notification.broadcastUnit', {
        orgUnit: canPickUnit ? v.orgUnit : undefined,
        message: v.message
      }, { requestId });
      const mailTxt = res.emailsQueued ? `, ${res.emailsQueued} email` : '';
      // replayed: lần gửi đầu đã thành công nhưng phản hồi bị mất, lần thử lại chỉ xác nhận.
      toast(res.replayed ? 'Thông báo nhóm đã được gửi' : `Đã gửi thông báo nhóm tới ${res.sent} cán bộ (${res.unit}${mailTxt})`, 'ok');
      onDone && onDone(res);
    }
  });
}

/** Hộp thoại khôi phục một công việc đã lưu trữ (dùng chung cho tasks.js và restore.js). */
export async function restoreTask(t, onDone) {
  const primaryId = t.primary && t.primary.userId;
  const [usersRes, collabsRes] = await Promise.all([
    api.callCached('user.options', {}, { ttl: 300000 }),
    api.callCached('user.options', { mode: 'collaborator', primaryUserId: primaryId || '' }, { ttl: 300000 })
  ]);
  const users = (usersRes && usersRes.items) || [];
  const collabs = (collabsRes && collabsRes.items) || [];
  formDialog({
    title: 'Khôi phục công việc đã lưu trữ',
    submitLabel: 'Khôi phục & Lưu phân công',
    intro: `Trạng thái cuối: ${lbl(L.status, t.status)} (${t.approvedProgress}%). Hệ thống giữ nguyên trạng thái và tỷ lệ hoàn thành này khi mở lại; nếu khách hàng tương ứng đang bị lưu trữ sẽ được phục hồi đồng thời.`,
    fields: [
      { name: 'primaryUserId', label: 'Cán bộ phụ trách chính (CBTD)', type: 'select', required: true, value: primaryId || '', options: opts(users, 'userId', userLabel, '— Chọn cán bộ —') },
      { name: 'collaboratorUserId', label: 'Cán bộ phối hợp', type: 'select', value: t.collaborator ? t.collaborator.userId : '', options: opts(collabs, 'userId', userLabel, '— Không có —') }
    ],
    onSubmit: async (v, { requestId }) => {
      const res = await api.call('task.archive', {
        taskId: t.taskId,
        archived: false,
        primaryUserId: v.primaryUserId,
        collaboratorUserId: v.collaboratorUserId || null
      }, { requestId });
      toast(res.restoredCustomer ? 'Đã khôi phục công việc và khách hàng tương ứng' : 'Đã khôi phục công việc', 'ok');
      onDone && onDone(res);
    }
  });
}
