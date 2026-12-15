import { h, mount, swrLoader, kpi, emptyState, statusBadge, priorityBadge, fmtDate, formDialog, toast, lbl, L } from '../ui.js';
import * as api from '../api.js';
import * as workingSet from '../working-set.js';
import { openBroadcastDialog, populateAssigneeFilter } from './shared.js';

function remindDialog(t, onDone) {
  formDialog({
    title: 'Nhắc việc / Cảnh báo tiến độ',
    submitLabel: 'Gửi nhắc việc',
    intro: `Gửi thông báo nhắc việc tới CBTD phụ trách và người phối hợp cho ${t.taskCode}: ${t.title}.`,
    fields: [{ name: 'note', label: 'Nội dung nhắc nhở (tùy chọn)', type: 'textarea', maxlength: 500 }],
    onSubmit: async (v, { requestId }) => {
      const r = await api.call('task.remind', { taskId: t.taskId, note: v.note }, { requestId });
      const smsTxt = r.smsSent ? `, ${r.smsSent} SMS` : '';
      toast(`Đã nhắc việc (${r.notified || 0} thông báo app, ${r.emailsSent || 0} email${smsTxt})`, 'ok');
      if (r.emailWarning) toast(r.emailWarning, 'info');
      onDone && onDone();
    }
  });
}

function taskRow(t, canRemind, onDone) {
  const showRemind = canRemind && t.status !== 'completed' && (t.priority === 'high' || t.overdue);
  return h('div', { class: 'row-link' },
    h('a', { class: 'rl-main', href: '#/tasks/' + t.taskId },
      h('div', { class: 'rl-t' }, t.taskCode + ' · ' + t.title),
      h('div', { class: 'muted sm' }, (t.customer ? t.customer.name : '') + (t.primary ? ' · ' + t.primary.name : '') + (t.collaborator ? ' (Phối hợp: ' + t.collaborator.name + ')' : ''))),
    h('div', { class: 'rl-side' },
      priorityBadge(t.priority),
      statusBadge(t.status),
      t.status === 'in_progress' && h('span', { class: 'chip' }, `${t.approvedProgress || 0}%`),
      h('span', { class: t.overdue ? 'due late' : 'due' }, 'Hạn ' + fmtDate(t.dueAt) + (t.overdue ? ' (quá hạn)' : '')),
      showRemind && h('button', { class: 'btn sm', onclick: () => remindDialog(t, onDone) }, 'Nhắc việc')));
}

function statusBar(byStatus) {
  const total = byStatus.reduce((s, x) => s + x.count, 0);
  if (!total) return null;
  return h('div', { class: 'card' }, h('h3', null, 'Phân bổ theo trạng thái'),
    h('div', { class: 'stack', role: 'img', 'aria-label': byStatus.map((x) => `${lbl(L.status, x.status)}: ${x.count}`).join(', ') },
      byStatus.filter((x) => x.count).map((x) => { const seg = h('div', { class: 'seg st-' + x.status }, x.count); seg.style.flex = String(x.count); return seg; })),
    h('div', { class: 'legend' }, byStatus.map((x) => h('span', null, h('i', { class: 'dot st-' + x.status }), lbl(L.status, x.status) + ' (' + x.count + ')'))));
}

export async function dashboardView(app, root) {
  const role = app.me.role.code;
  const canFilterUnit = role === 'Admin' || role === 'BGD';
  const canRemind = role === 'Admin' || role === 'BGD' || role === 'KSV';
  let orgUnit = canFilterUnit ? '' : (app.me.user.orgUnit || '');
  let assigneeUserId = '';

  const render = swrLoader(root, (onData) => {
    const params = { ...(orgUnit ? { orgUnit } : {}), ...(assigneeUserId ? { assigneeUserId } : {}) };
    if (role === 'CBTD') {
      return api.callSWR('dashboard.overview', params, (res) => onData({ d: res.dashboard, dir: res.director }), { ttl: 45000 });
    }
    return workingSet.load((snap) => {
      if (!snap || snap.truncated) {
        return api.callSWR('dashboard.overview', params, (res) => onData({ d: res.dashboard, dir: res.director }), { ttl: 45000 });
      }
      onData(workingSet.computeDashboard(snap, {
        orgUnit, assigneeUserId, role,
        userOrgUnit: app.me.user.orgUnit || '',
        canReview: app.can('progress.review'),
        canViewDirector: app.can('dashboard.view_director')
      }));
    }, { ttl: 45000 });
  }, ({ d, dir }, reload) => {
    const k = d.kpis;
    const unitQs = canFilterUnit && orgUnit ? '&orgUnit=' + encodeURIComponent(orgUnit) : '';
    const cbtdQs = role !== 'CBTD' && assigneeUserId ? '&assigneeUserId=' + encodeURIComponent(assigneeUserId) : '';
    const qs = unitQs + cbtdQs;
    const qsFirst = qs ? '?' + qs.slice(1) : '';
    // KSV và CBTD hiển thị tương đương tại Tổng quan theo đơn vị; Admin/BGD xem toàn bộ hoặc lọc theo đơn vị + CBTD.
    const cards = [
      kpi('Tổng công việc', k.total, { href: '#/tasks' + qsFirst }),
      kpi('Đang thực hiện', k.inProgress, { href: '#/tasks?status=in_progress' + qs }),
      kpi('Quá hạn', k.overdue, { tone: k.overdue ? 'bad' : '', href: '#/tasks?overdue=1' + qs }),
      kpi('Tỷ lệ hoàn thành', k.completionRate + '%', { hint: k.completed + '/' + k.total }),
      k.pendingReviews !== undefined && kpi('Chờ duyệt', k.pendingReviews, { tone: k.pendingReviews ? 'warn' : '', href: '#/reviews' }),
      kpi('Khách hàng', k.customers, { href: '#/customers' })
    ].filter(Boolean);

    const units = d.orgUnits || [];
    const assigneeSel = h('select', {
      value: assigneeUserId,
      onchange: (e) => { assigneeUserId = e.target.value; render(); }
    }, h('option', { value: '' }, 'Tất cả cán bộ'));
    populateAssigneeFilter(assigneeSel, canFilterUnit ? orgUnit : (d.selectedOrgUnit || app.me.user.orgUnit || ''), assigneeUserId);
    const headerSide = h('div', { class: 'actions' },
      canFilterUnit
        ? h('label', { class: 'filter' }, h('span', null, 'Đơn vị'),
            h('select', {
              value: orgUnit,
              onchange: (e) => { orgUnit = e.target.value; assigneeUserId = ''; render(); }
            }, [h('option', { value: '' }, 'Tất cả đơn vị'), ...units.map((u) => h('option', { value: u }, u))]))
        : h('span', { class: 'chip' }, 'Đơn vị: ' + (d.selectedOrgUnit || app.me.user.orgUnit || 'Chưa phân đơn vị')),
      h('label', { class: 'filter' }, h('span', null, 'Cán bộ (CBTD)'), assigneeSel));
    const leftSide = h('div', { class: 'page-h-left' },
      h('h1', null, 'Tổng quan'),
      canRemind && h('button', { class: 'btn primary', onclick: () => openBroadcastDialog(app, { defaultUnit: orgUnit, onDone: reload }) }, '+ Thông báo nhóm'));

    const body = [
      h('div', { class: 'page-h page-h-dash' }, leftSide, headerSide),
      h('div', { class: 'kpis' }, cards)
    ];

    if (!k.total) {
      body.push(emptyState('Không có công việc nào trong phạm vi đơn vị.',
        'Hãy tạo công việc mới hoặc chọn đơn vị khác.',
        app.can('task.create') && h('a', { class: 'btn primary', href: '#/tasks/new' }, 'Tạo công việc')));
    } else {
      const grid = h('div', { class: 'grid2' }, statusBar(d.byStatus));
      if (d.byAssignee && d.byAssignee.length) {
        grid.appendChild(h('div', { class: 'card' }, h('h3', null, 'Khối lượng theo cán bộ phụ trách'),
          h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Cán bộ'), h('th', { class: 'num' }, 'Đang mở'), h('th', { class: 'num' }, 'Quá hạn'), h('th', { class: 'num' }, 'Lưu trữ'))),
            h('tbody', null, d.byAssignee.map((r) => h('tr', null, h('td', { 'data-label': 'Cán bộ' }, r.name), h('td', { class: 'num', 'data-label': 'Đang mở' }, r.open),
              h('td', { class: 'num' + (r.overdue ? ' late' : ''), 'data-label': 'Quá hạn' }, r.overdue),
              h('td', { class: 'num', 'data-label': 'Lưu trữ' }, r.archived || 0)))))));
      }
      body.push(grid);
      if (dir) {
        body.push(h('section', { class: 'card' },
          h('h3', null, 'Công việc ưu tiên cần chỉ đạo'),
          h('p', { class: 'muted sm' }, `Mức ưu tiên cao hoặc quá hạn, chưa hoàn thành — ${dir.total} việc (${dir.highOpen} ưu tiên cao, ${dir.overdue} quá hạn).`),
          dir.items.length ? h('div', { class: 'list' }, dir.items.map((t) => taskRow(t, canRemind, reload))) : emptyState('Không có công việc ưu tiên hoặc quá hạn.', 'Mọi việc đang theo kế hoạch.')));
      }
      body.push(h('section', { class: 'card' }, h('h3', null, 'Sắp đến hạn'),
        d.upcoming.length ? h('div', { class: 'list' }, d.upcoming.map((t) => taskRow(t, canRemind, reload))) : emptyState('Không có việc đang mở.')));
    }
    return h('div', null, body);
  }, { loading: { variant: 'kpis', rows: 6 } });
}
