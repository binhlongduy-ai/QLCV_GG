import { h, mount, swrLoader, emptyState, pager, statusBadge, priorityBadge, fmtDate, formDialog, confirmDialog, toast, L, lbl } from '../ui.js';
import * as api from '../api.js';
import * as cache from '../cache.js';
import { opts, userLabel, ORG_UNITS, restoreTask } from './shared.js';

/** Khôi phục một khách hàng đã lưu trữ (tự động khôi phục các công việc lưu trữ đi kèm). */
async function restoreCustomer(app, c, onDone) {
  const isAdmin = app.me && app.me.role && app.me.role.code === 'Admin';
  const needUnit = isAdmin && !c.orgUnit;
  const taskCount = Number(c.archivedTaskCount || 0);

  if (taskCount === 0 && !needUnit) {
    const ok = await confirmDialog(
      'Khôi phục khách hàng',
      `Khôi phục khách hàng "${c.name}" (${c.customerCode})? Khách hàng hiện không có công việc lưu trữ nào đi kèm.`,
      'Khôi phục',
      false
    );
    if (!ok) return;
    try {
      await api.call('customer.restore', { customerId: c.customerId });
      toast('Đã khôi phục khách hàng', 'ok');
      cache.clear();
      onDone();
    } catch (e) { toast(e.message, 'error'); }
    return;
  }

  let preview = { openCount: 0, completedCount: 0, invalidTasks: [], orgUnit: c.orgUnit || '' };
  if (taskCount > 0) {
    try {
      preview = await api.call('customer.restorePreview', { customerId: c.customerId });
    } catch (e) { toast(e.message, 'error'); return; }
  }

  let allUsers = [];
  if (preview.invalidTasks.length > 0 || needUnit) {
    try {
      const res = await api.callCached('user.options', {}, { ttl: 300000 });
      allUsers = (res && res.items) || [];
    } catch (e) { toast(e.message, 'error'); return; }
  }

  const targetUnit = preview.orgUnit || ((app.me && app.me.user && app.me.user.orgUnit) || '');
  const filterUsersForUnit = (unit) => (unit ? allUsers.filter((u) => u.orgUnit === unit) : allUsers);
  const initialUsers = filterUsersForUnit(targetUnit);

  const summaryParts = [];
  if (preview.openCount > 0) summaryParts.push(`${preview.openCount} việc đang mở`);
  if (preview.completedCount > 0) summaryParts.push(`${preview.completedCount} việc đã hoàn thành (giữ nguyên trạng thái)`);
  let intro = `Khôi phục khách hàng "${c.name}" (${c.customerCode})` +
    (summaryParts.length ? ` sẽ tự động khôi phục kèm ${summaryParts.join(' và ')}.` : '.');
  if (preview.invalidTasks.length > 0) {
    intro += ` Có ${preview.invalidTasks.length} công việc mở có CBTD cũ không còn hoạt động hoặc khác đơn vị — vui lòng chọn CBTD thay thế cùng đơn vị.`;
  }

  const fields = [];
  if (needUnit) {
    fields.push({
      name: 'orgUnit',
      label: 'Gắn đơn vị quản lý (tùy chọn)',
      type: 'select',
      value: '',
      options: [{ value: '', label: '— Giữ trống —' }, ...ORG_UNITS.map((u) => ({ value: u, label: u }))]
    });
  }
  if (preview.invalidTasks.length > 0 || needUnit) {
    fields.push({
      name: 'fallbackPrimaryUserId',
      label: preview.invalidTasks.length > 0 ? 'CBTD phụ trách thay thế' : 'CBTD phụ trách thay thế (nếu đổi đơn vị)',
      type: 'select',
      required: preview.invalidTasks.length > 0,
      value: '',
      options: opts(initialUsers, 'userId', userLabel, '— Chọn cán bộ —')
    });
  }

  const dlg = formDialog({
    title: 'Khôi phục khách hàng đã lưu trữ',
    submitLabel: 'Khôi phục',
    intro,
    fields,
    onSubmit: async (v, { requestId }) => {
      const payload = { customerId: c.customerId };
      if (needUnit && v.orgUnit) payload.orgUnit = v.orgUnit;
      if (v.fallbackPrimaryUserId) payload.fallbackPrimaryUserId = v.fallbackPrimaryUserId;
      const res = await api.call('customer.restore', payload, { requestId });
      toast(res.restoredTaskCount ? `Đã khôi phục khách hàng và ${res.restoredTaskCount} công việc` : 'Đã khôi phục khách hàng', 'ok');
      cache.clear();
      onDone();
    }
  });

  if (needUnit && dlg && dlg.el) {
    const unitSel = dlg.el.querySelector('select[name="orgUnit"]');
    const userSel = dlg.el.querySelector('select[name="fallbackPrimaryUserId"]');
    if (unitSel && userSel) {
      unitSel.addEventListener('change', () => {
        const filtered = filterUsersForUnit(unitSel.value);
        const cur = userSel.value;
        userSel.textContent = '';
        userSel.appendChild(h('option', { value: '' }, '— Chọn cán bộ —'));
        filtered.forEach((u) => userSel.appendChild(h('option', { value: u.userId }, userLabel(u))));
        userSel.value = filtered.some((u) => u.userId === cur) ? cur : '';
      });
    }
  }
}

export async function restoreView(app, root) {
  const isAdmin = app.me && app.me.role && app.me.role.code === 'Admin';
  const myUnit = (app.me && app.me.user && app.me.user.orgUnit) || '';
  const f = { tab: 'customers', q: '', orgUnit: '', page: 1 };
  const results = h('div');
  let timer;

  const fetchPage = swrLoader(results, (onData) => {
    if (f.tab === 'customers') {
      return api.callSWR('customer.list', { archivedOnly: true, q: f.q, orgUnit: isAdmin ? f.orgUnit : '', page: f.page, pageSize: 20 }, onData, { ttl: 30000 });
    }
    return api.callSWR('task.list', { status: 'archived', q: f.q, orgUnit: isAdmin ? f.orgUnit : '', page: f.page, pageSize: 20 }, onData, { ttl: 30000 });
  }, (res) => {
    if (f.tab === 'customers') {
      return res.total ? h('div', null,
        h('table', { class: 'tbl rwd' },
          h('thead', null, h('tr', null, ['Mã', 'Tên khách hàng', 'Loại', 'Đơn vị', 'Việc lưu trữ', ''].map((x) => h('th', null, x)))),
          h('tbody', null, res.items.map((c) => h('tr', null,
            h('td', { 'data-label': 'Mã' }, c.customerCode),
            h('td', { 'data-label': 'Tên khách hàng', class: 'wrap' }, h('a', { href: '#/customers/' + c.customerId }, c.name)),
            h('td', { 'data-label': 'Loại' }, lbl(L.ctype, c.type)),
            h('td', { 'data-label': 'Đơn vị' }, c.orgUnit || '—'),
            h('td', { 'data-label': 'Việc lưu trữ' }, String(c.archivedTaskCount || 0)),
            h('td', { class: 'num' }, h('button', { class: 'btn sm primary', onclick: () => restoreCustomer(app, c, fetchPage) }, 'Khôi phục')))))),
        pager(res, (p) => { f.page = p; fetchPage(); }))
        : emptyState('Không có khách hàng nào đang lưu trữ.', f.q || f.orgUnit ? 'Hãy thử bỏ bộ lọc tìm kiếm hoặc đơn vị.' : null);
    }
    return res.total ? h('div', null,
      h('table', { class: 'tbl rwd' },
        h('thead', null, h('tr', null, ['Mã', 'Công việc', 'Khách hàng', 'CBTD chính', 'Trạng thái', 'Hạn', ''].map((x) => h('th', null, x)))),
        h('tbody', null, res.items.map((t) => h('tr', null,
          h('td', { 'data-label': 'Mã' }, t.taskCode),
          h('td', { 'data-label': 'Công việc', class: 'wrap' }, h('a', { href: '#/tasks/' + t.taskId }, t.title), ' ', priorityBadge(t.priority)),
          h('td', { 'data-label': 'Khách hàng', class: 'wrap' }, t.customerName || '—'),
          h('td', { 'data-label': 'CBTD chính' }, t.primary ? t.primary.name : '—'),
          h('td', { 'data-label': 'Trạng thái' }, statusBadge(t.status)),
          h('td', { 'data-label': 'Hạn' }, fmtDate(t.dueAt)),
          h('td', { class: 'num' }, h('button', { class: 'btn sm primary', onclick: () => restoreTask(t, () => { cache.clear(); fetchPage(); }) }, 'Khôi phục')))))),
      pager(res, (p) => { f.page = p; fetchPage(); }))
      : emptyState('Không có công việc nào đang lưu trữ.', f.q || f.orgUnit ? 'Hãy thử bỏ bộ lọc tìm kiếm hoặc đơn vị.' : null);
  });

  const unitSel = isAdmin ? h('select', {
    onchange: (e) => { f.orgUnit = e.target.value; f.page = 1; fetchPage(); }
  }) : null;

  const syncUnitOptions = () => {
    if (!unitSel) return;
    if (f.tab === 'tasks' && f.orgUnit === '__EMPTY__') f.orgUnit = '';
    const options = [
      { value: '', label: 'Tất cả đơn vị' },
      ...ORG_UNITS.map((u) => ({ value: u, label: u })),
      ...(f.tab === 'customers' ? [{ value: '__EMPTY__', label: 'Chưa gắn đơn vị' }] : [])
    ];
    unitSel.textContent = '';
    options.forEach((o) => unitSel.appendChild(h('option', { value: o.value }, o.label)));
    unitSel.value = f.orgUnit;
  };

  const tabBtns = {};
  const switchTab = (tab) => {
    if (f.tab === tab) return;
    f.tab = tab;
    f.page = 1;
    Object.entries(tabBtns).forEach(([k, b]) => { b.className = k === tab ? 'btn sm primary' : 'btn sm'; });
    syncUnitOptions();
    fetchPage();
  };
  tabBtns.customers = h('button', { class: 'btn sm primary', onclick: () => switchTab('customers') }, 'Khách hàng đã lưu trữ');
  tabBtns.tasks = h('button', { class: 'btn sm', onclick: () => switchTab('tasks') }, 'Công việc đã lưu trữ');

  syncUnitOptions();
  mount(root, h('div', null,
    h('div', { class: 'page-h' }, h('h1', null, 'Khôi phục dữ liệu'),
      h('div', { class: 'actions' }, !isAdmin && h('span', { class: 'chip' }, 'Đơn vị: ' + (myUnit || '—')))),
    h('div', { class: 'actions gap-b' }, tabBtns.customers, tabBtns.tasks),
    h('div', { class: 'filters' },
      h('label', { class: 'filter grow' }, h('span', null, 'Tìm kiếm'), h('input', {
        type: 'search', placeholder: 'Tên, mã…', maxlength: 100,
        oninput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => { f.q = v; f.page = 1; fetchPage(); }, 300); }
      })),
      unitSel && h('label', { class: 'filter' }, h('span', null, 'Đơn vị'), unitSel)),
    results));

  await fetchPage();
}
