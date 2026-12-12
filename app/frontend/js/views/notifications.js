import { h, mount, swrLoader, emptyState, pager, fmtDateTime, toast } from '../ui.js';
import * as api from '../api.js';
import { openBroadcastDialog } from './shared.js';

const ICON = {
  task_assigned: '📌', progress_submitted: '📝', progress_approved: '✅',
  progress_rejected: '⚠️', task_completed: '🏁', task_reminder: '⏰',
  unit_broadcast: '📢', support_request: '🆘'
};

// Đường dẫn điều hướng do máy chủ quyết định theo loại sự kiện (K-06), không suy ra từ tiền tố ID.
function target(app, n) {
  return n.targetHash || '#/tasks';
}

export async function notificationsView(app, root) {
  let page = 1, unreadOnly = false;
  const canBroadcast = app.me && ['KSV', 'BGD', 'Admin'].includes(app.me.role.code);

  // Mở lại màn Thông báo: hiện ngay danh sách đã lưu rồi cập nhật ngầm. Đổi trang/bộ lọc gọi run() (= reload).
  const run = swrLoader(root, (onData) => api.callSWR('notification.list', { page, pageSize: 20, unreadOnly }, onData, { ttl: 30000 }), (res, reload) => {
    function renderList() {
      return h('div', null,
        h('div', { class: 'page-h' }, h('h1', null, 'Thông báo'),
          h('div', { class: 'actions' },
            canBroadcast && h('button', { class: 'btn primary', onclick: () => openBroadcastDialog(app, { onDone: reload }) }, '+ Thông báo nhóm'),
            h('label', { class: 'filter check' }, h('input', { type: 'checkbox', checked: unreadOnly, onchange: (e) => { unreadOnly = e.target.checked; page = 1; run(); } }), h('span', null, 'Chỉ chưa đọc')),
            h('button', { class: 'btn', disabled: !res.unread, onclick: async () => {
              const prevUnread = res.unread;
              const now = new Date().toISOString();
              const prevItems = res.items.map((n) => ({ ...n }));
              res.unread = 0;
              res.items.forEach((n) => { if (!n.readAt) n.readAt = now; });
              if (unreadOnly) { res.items = []; res.total = 0; }
              mount(root, renderList());
              try {
                await api.call('notification.markAllRead');
                toast('Đã đánh dấu tất cả là đã đọc', 'ok');
              } catch (e) {
                res.unread = prevUnread;
                res.items = prevItems;
                toast(e.message, 'error');
                reload();
              }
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
}
