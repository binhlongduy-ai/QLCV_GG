import { h, mount, swrLoader, emptyState, pager, fmtDate, fmtDateTime, badge, confirmDialog, toast } from '../ui.js';
import * as api from '../api.js';
import * as cache from '../cache.js';
import { approve, reject } from './shared.js';

export async function reviewsView(app, root) {
  let page = 1;
  const isAdmin = app.me.role.code === 'Admin';
  // Mở lại màn Chờ duyệt: hiện ngay danh sách đã lưu rồi cập nhật ngầm. Đổi trang gọi run() (= reload).
  const run = swrLoader(root, (onData) => api.callSWR('progress.pending', { page, pageSize: 20 }, onData, { ttl: 45000 }), (res, reload) => {
    const done = (u) => (ok) => {
      // Lỗi (ví dụ báo cáo vừa được người khác duyệt): bỏ bản đã lưu và tải lại ngầm.
      if (!ok) { cache.markStalePrefix('progress.'); reload(); return; }
      res.items = res.items.filter((x) => x.updateId !== u.updateId);
      res.total = Math.max(0, res.total - 1);
      if (!res.items.length && res.total > 0) reload();
      else mount(root, renderList());
    };
    const reconcile = async () => {
      if (!(await confirmDialog('Vá hệ quả duyệt dở', 'Hoàn tất các công việc đã được duyệt 100% nhưng chưa chuyển sang trạng thái Hoàn thành?', 'Thực hiện'))) return;
      try {
        const r = await api.call('admin.reconcile');
        toast(r.fixed.length ? `Đã vá ${r.fixed.length} báo cáo` : 'Không có dữ liệu duyệt dở cần vá', 'ok');
        reload();
      } catch (e) { toast(e.message, 'error'); }
    };
    const canReconcile = isAdmin && !(app.me && app.me.lockedActions && app.me.lockedActions['admin.reconcile']);
    function renderList() {
      return h('div', null,
        h('div', { class: 'page-h' }, h('h1', null, 'Báo cáo tiến độ chờ duyệt'),
          h('div', { class: 'actions' }, h('span', { class: 'muted' }, res.total + ' báo cáo'),
            canReconcile && h('button', { class: 'btn sm', onclick: reconcile }, 'Vá hệ quả duyệt dở'))),
        res.items.length
          ? h('div', { class: 'cards' }, res.items.map((u) => h('article', { class: 'card review' },
            h('div', { class: 'rv-h' },
              h('div', null, h('a', { href: '#/tasks/' + u.taskId }, u.task ? u.task.taskCode + ' · ' + u.task.title : u.taskId),
                h('div', { class: 'muted sm' }, 'Gửi bởi ' + u.submittedBy.name + ' · ' + fmtDateTime(u.submittedAt) + (u.task ? ' · hạn ' + fmtDate(u.task.dueAt) : ''))),
              h('div', { class: 'rv-pct' }, u.progressPct + '%', u.progressPct === 100 && badge('Hoàn thành khi duyệt', 'st-completed'))),
            h('p', { class: 'tl-n' }, u.narrative),
            u.ownSubmission
              ? h('div', { class: 'muted sm' }, 'Báo cáo do bạn gửi — cần người khác duyệt.')
              : h('div', { class: 'actions' },
                h('button', { class: 'btn primary', onclick: () => approve(u, done(u), app) }, 'Duyệt'),
                h('button', { class: 'btn danger', onclick: () => reject(u, done(u)) }, 'Từ chối')))))
          : emptyState('Không có báo cáo nào đang chờ duyệt.', 'Khi cán bộ gửi tiến độ mới, báo cáo sẽ xuất hiện ở đây và bạn sẽ nhận thông báo.'),
        pager(res, (p) => { page = p; run(); }));
    }
    return renderList();
  }, { loading: { variant: 'cards', rows: 3 } });
}
