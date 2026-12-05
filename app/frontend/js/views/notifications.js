import { h, mount, load, emptyState, pager, fmtDateTime, formDialog, toast } from '../ui.js';
import * as api from '../api.js';

const ICON = {
  task_assigned: '📌', progress_submitted: '📝', progress_approved: '✅',
  progress_rejected: '⚠️', task_completed: '🏁', task_reminder: '⏰',
  unit_broadcast: '📢', support_request: '🆘'
};
const ORG_UNITS = ['BGD', 'KHDN', 'KHCN', 'Thẩm Định', 'Phòng Giao dịch số 01', 'Phòng Giao dịch số 02', 'Phòng Giao dịch số 03', 'Phòng Giao dịch số 05'];

// Đường dẫn điều hướng do máy chủ quyết định theo loại sự kiện (K-06), không suy ra từ tiền tố ID.
function target(app, n) {
  return n.targetHash || '#/tasks';
}

export async function notificationsView(app, root) {
  let page = 1, unreadOnly = false;
  const canBroadcast = app.me && (app.me.role.code === 'KSV' || app.me.role.code === 'BGD');
  const openBroadcast = (reload) => {
    const isBgd = app.me.role.code === 'BGD';
    const myUnit = (app.me.user && app.me.user.orgUnit) || '';
    const unitList = myUnit && !ORG_UNITS.includes(myUnit) ? [myUnit, ...ORG_UNITS] : ORG_UNITS;
    const fields = [];
    if (isBgd) {
      fields.push({
        name: 'orgUnit', label: 'Đơn vị nhận', type: 'select', required: true,
        value: myUnit || unitList[0],
        options: unitList.map((u) => ({ value: u, label: u }))
      });
    }
    fields.push({ name: 'message', label: 'Nội dung thông báo nhóm', type: 'textarea', required: true, maxlength: 250 });
    formDialog({
      title: 'Thông báo nhóm',
      submitLabel: 'Gửi thông báo',
      intro: isBgd
        ? 'Đẩy thông báo tới toàn bộ cán bộ đang hoạt động trong đơn vị được chọn (trừ bạn).'
        : `Đẩy thông báo tới toàn bộ cán bộ đang hoạt động trong đơn vị ${myUnit || 'của bạn'} (trừ bạn).`,
      fields,
      onSubmit: async (v, { requestId }) => {
        const res = await api.call('notification.broadcastUnit', {
          orgUnit: isBgd ? v.orgUnit : undefined,
          message: v.message
        }, { requestId });
        toast(`Đã gửi thông báo nhóm tới ${res.sent} cán bộ (${res.unit})`, 'ok');
        reload();
      }
    });
  };

  const run = () => load(root, () => api.callCached('notification.list', { page, pageSize: 20, unreadOnly }, { ttl: 30000 }), (res, reload) => {
    function renderList() {
      return h('div', null,
        h('div', { class: 'page-h' }, h('h1', null, 'Thông báo'),
          h('div', { class: 'actions' },
            canBroadcast && h('button', { class: 'btn primary', onclick: () => openBroadcast(reload) }, '+ Thông báo nhóm'),
            h('label', { class: 'filter check' }, h('input', { type: 'checkbox', checked: unreadOnly, onchange: (e) => { unreadOnly = e.target.checked; page = 1; run(); } }), h('span', null, 'Chỉ chưa đọc')),
            h('button', { class: 'btn', disabled: !res.unread, onclick: async () => {
              try {
                await api.call('notification.markAllRead');
                res.unread = 0;
                const now = new Date().toISOString();
                res.items.forEach((n) => { if (!n.readAt) n.readAt = now; });
                if (unreadOnly) { res.items = []; res.total = 0; }
                toast('Đã đánh dấu tất cả là đã đọc', 'ok');
                mount(root, renderList());
              } catch (e) { toast(e.message, 'error'); reload(); }
            } }, 'Đánh dấu đã đọc tất cả'))),
        res.items.length
          ? h('div', { class: 'card list' }, res.items.map((n) => h('a', { class: 'row-link notif' + (n.readAt ? '' : ' unread'), href: n.targetHash || target(app, n),
            onclick: () => {
              if (!n.readAt) {
                n.readAt = new Date().toISOString();
                api.call('notification.markRead', { ids: [n.notificationId] }).catch(() => {});
              }
            } },
            h('span', { class: 'n-i', 'aria-hidden': 'true' }, ICON[n.eventType] || '🔔'),
            h('div', { class: 'rl-main' }, h('div', { class: 'rl-t' }, n.message), h('div', { class: 'muted sm' }, fmtDateTime(n.createdAt))),
            !n.readAt && h('span', { class: 'dotnew', 'aria-label': 'chưa đọc' }))))
          : emptyState(unreadOnly ? 'Không còn thông báo chưa đọc.' : 'Bạn chưa có thông báo nào.', 'Thông báo về giao việc và duyệt tiến độ sẽ hiện ở đây.'),
        pager(res, (p) => { page = p; run(); }));
    }
    return renderList();
  }, { loading: { variant: 'list', rows: 5 } });
  await run();
}
