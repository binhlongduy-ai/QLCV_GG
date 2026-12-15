import { h, mount, load, swrLoader, emptyState, pager, statusBadge, priorityBadge, fmtDate, formDialog, confirmDialog, badge, toast, L, lbl } from '../ui.js';
import * as api from '../api.js';
import * as workingSet from '../working-set.js';
import { mapOptions, ORG_UNITS, populateAssigneeFilter } from './shared.js';

function customerForm(app, c, onDone) {
  const edit = !!c;
  const canPickUnit = app.me.role.code === 'Admin' || app.me.role.code === 'BGD';
  formDialog({
    title: edit ? 'Sửa khách hàng' : 'Thêm khách hàng', submitLabel: edit ? 'Lưu' : 'Thêm',
    draftKey: 'customer_' + (c ? c.customerId : 'new'),
    intro: 'Không nhập dư nợ hay thông tin tín dụng chi tiết vào hệ thống này.',
    fields: [
      { name: 'name', label: 'Tên khách hàng', type: 'text', required: true, maxlength: 200, value: c && c.name },
      { name: 'type', label: 'Loại khách hàng', type: 'select', required: true, value: c ? c.type : 'personal', options: mapOptions(L.ctype) },
      // R17: chỉ hiện khi là doanh nghiệp
      { name: 'companyRepresentative', label: 'Người đại diện công ty', type: 'text', maxlength: 200, value: c && c.companyRepresentative, showIf: (v) => v.type === 'business' },
      { name: 'taxCode', label: 'Mã số thuế (MST)', type: 'text', maxlength: 20, value: c && c.taxCode, showIf: (v) => v.type === 'business' },
      { name: 'phone', label: 'Số điện thoại', type: 'tel', required: true, maxlength: 20, value: c && c.phone, inputmode: 'tel' },
      { name: 'email', label: 'Địa chỉ Email', type: 'email', maxlength: 254, value: c && c.email },
      canPickUnit && { name: 'orgUnit', label: 'Đơn vị quản lý', type: 'select', value: (c && c.orgUnit) || '', options: [{ value: '', label: '— Chọn đơn vị —' }, ...ORG_UNITS.map((u) => ({ value: u, label: u }))] },
      { name: 'status', label: 'Nhóm khách hàng', type: 'select', value: c ? c.status : 'new', options: mapOptions(L.cstatus) },
      !edit && { name: 'customerCode', label: 'Mã khách hàng (để trống để tự sinh)', type: 'text', maxlength: 30 }
    ].filter(Boolean),
    onSubmit: async (v, { requestId }) => {
      const p = {
        name: v.name, type: v.type, phone: v.phone, email: v.email || '', status: v.status,
        companyRepresentative: v.type === 'business' ? v.companyRepresentative : '',
        taxCode: v.type === 'business' ? (v.taxCode || '') : '',
        ...(canPickUnit ? { orgUnit: v.orgUnit || '' } : {})
      };
      if (edit) await api.call('customer.update', { customerId: c.customerId, expectedUpdatedAt: c.updatedAt, ...p }, { requestId });
      else await api.call('customer.create', { ...p, customerCode: v.customerCode || undefined }, { requestId });
      toast(edit ? 'Đã lưu' : 'Đã thêm khách hàng', 'ok'); onDone();
    }
  });
}

export async function customerListView(app, root) {
  const canFilterUnit = app.me && (app.me.role.code === 'Admin' || app.me.role.code === 'BGD');
  const canFilterAssignee = app.me && app.me.role.code !== 'CBTD';
  const f = { q: '', type: '', status: '', orgUnit: '', assigneeUserId: '', page: 1 };
  const results = h('div');
  let timer;
  const fetchPage = swrLoader(results, (onData) => {
    const params = { q: f.q, type: f.type, status: f.status, orgUnit: f.orgUnit, assigneeUserId: f.assigneeUserId, page: f.page, pageSize: 20 };
    return workingSet.load((snap) => {
      if (!snap || snap.truncated) return api.callSWR('customer.list', params, onData, { ttl: 60000 });
      onData(workingSet.queryCustomers(snap, f));
    }, { ttl: 60000 });
  }, (res) =>
      res.total ? h('div', null,
        h('table', { class: 'tbl rwd' }, h('thead', null, h('tr', null, ['Mã', 'Tên', 'Loại', 'Đơn vị', 'Nhóm'].map((x) => h('th', null, x)))),
          h('tbody', null, res.items.map((c) => h('tr', null,
            h('td', { 'data-label': 'Mã' }, h('a', { href: '#/customers/' + c.customerId }, c.customerCode)),
            h('td', { 'data-label': 'Tên', class: 'wrap' }, h('a', { href: '#/customers/' + c.customerId }, c.name)),
            h('td', { 'data-label': 'Loại' }, lbl(L.ctype, c.type)),
            h('td', { 'data-label': 'Đơn vị' }, c.orgUnit || '—'),
            h('td', { 'data-label': 'Nhóm' }, lbl(L.cstatus, c.status)))))),
        pager(res, (p) => { f.page = p; fetchPage(); }))
        : emptyState(f.q || f.type || f.status || f.orgUnit || f.assigneeUserId ? 'Không có khách hàng nào khớp.' : 'Không có khách hàng nào bạn được phép xem.',
          app.me.role.code === 'CBTD' ? 'Bạn chỉ thấy khách hàng thuộc đơn vị mình.' : app.can('customer.maintain') ? 'Hãy thêm khách hàng đầu tiên.' : null));
  const assigneeSel = canFilterAssignee
    ? h('select', { onchange: (e) => { f.assigneeUserId = e.target.value; f.page = 1; fetchPage(); } }, h('option', { value: '' }, 'Tất cả cán bộ'))
    : null;
  const loadAssignees = () => canFilterAssignee && populateAssigneeFilter(assigneeSel, canFilterUnit ? f.orgUnit : (app.me.user && app.me.user.orgUnit) || '', f.assigneeUserId);

  mount(root, h('div', null,
    h('div', { class: 'page-h' }, h('h1', null, 'Khách hàng'),
      h('div', { class: 'actions' },
        !canFilterUnit && h('span', { class: 'chip' }, 'Đơn vị: ' + ((app.me.user && app.me.user.orgUnit) || '—')),
        app.can('customer.maintain') && h('button', { class: 'btn primary', onclick: () => customerForm(app, null, fetchPage) }, '+ Thêm khách hàng'))),
    h('div', { class: 'filters' },
      h('label', { class: 'filter grow' }, h('span', null, 'Tìm kiếm'), h('input', { type: 'search', placeholder: 'Tên, mã, SĐT…', maxlength: 100,
        oninput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => { f.q = v; f.page = 1; fetchPage(); }, 300); } })),
      canFilterUnit && h('label', { class: 'filter' }, h('span', null, 'Đơn vị'), h('select', { onchange: (e) => { f.orgUnit = e.target.value; f.assigneeUserId = ''; f.page = 1; loadAssignees(); fetchPage(); } },
        [{ value: '', label: 'Tất cả đơn vị' }, ...ORG_UNITS.map((u) => ({ value: u, label: u }))].map((o) => h('option', { value: o.value }, o.label)))),
      canFilterAssignee && h('label', { class: 'filter' }, h('span', null, 'Cán bộ (CBTD)'), assigneeSel),
      h('label', { class: 'filter' }, h('span', null, 'Loại'), h('select', { onchange: (e) => { f.type = e.target.value; f.page = 1; fetchPage(); } },
        [{ value: '', label: 'Tất cả' }, ...Object.entries(L.ctype).map(([value, label]) => ({ value, label }))].map((o) => h('option', { value: o.value }, o.label)))),
      h('label', { class: 'filter' }, h('span', null, 'Nhóm khách hàng'), h('select', { onchange: (e) => { f.status = e.target.value; f.page = 1; fetchPage(); } },
        [{ value: '', label: 'Tất cả' }, ...Object.entries(L.cstatus).map(([value, label]) => ({ value, label }))].map((o) => h('option', { value: o.value }, o.label))))),
    results));
  loadAssignees();
  await fetchPage();
}

export async function customerDetailView(app, root, [customerId]) {
  await load(root, () => api.call('customer.get', { customerId }), ({ customer: c, tasks }, reload) => h('div', null,
    h('a', { class: 'back', href: '#/customers' }, '‹ Khách hàng'),
    h('div', { class: 'page-h' }, h('div', null, h('div', { class: 'muted' }, c.customerCode), h('h1', null, c.name)),
      h('div', { class: 'actions' },
        !c.archived && app.can('task.create') && h('a', { class: 'btn primary', href: '#/tasks/new?customerId=' + encodeURIComponent(c.customerId) }, '+ Tạo việc'),
        app.can('customer.maintain') && !c.archived && h('button', { class: 'btn', onclick: () => customerForm(app, c, reload) }, 'Sửa'),
        app.can('customer.delete') && h('button', { class: 'btn danger', onclick: async () => {
          if (c.archived) {
            if (!(await confirmDialog('Khôi phục khách hàng', 'Khôi phục khách hàng này?', 'Đồng ý', false))) return;
            try { await api.call('customer.archive', { customerId, archived: false }); toast('Đã khôi phục khách hàng', 'ok'); } catch (e) { toast(e.message, 'error'); }
            reload();
            return;
          }
          const openCount = tasks.filter((t) => t.status !== 'completed' && !t.archived).length;
          if (openCount > 0) {
            if (!(await confirmDialog('Lưu trữ khách hàng & công việc đính kèm', 'Khách hàng còn ' + openCount + ' công việc chưa xử lý xong. Bạn có muốn lưu trữ đồng thời cả khách hàng và ' + openCount + ' công việc này không?', 'Lưu trữ tất cả', true))) return;
            try {
              const res = await api.call('customer.archive', { customerId, archived: true, archiveTasks: true });
              toast(res.archivedTaskCount ? 'Đã lưu trữ khách hàng và ' + res.archivedTaskCount + ' công việc đính kèm' : 'Đã lưu trữ khách hàng', 'ok');
            } catch (e) { toast(e.message, 'error'); }
            reload();
            return;
          }
          if (!(await confirmDialog('Lưu trữ khách hàng', 'Khách hàng sẽ ẩn khỏi danh sách (không xóa cứng).', 'Đồng ý', true))) return;
          try {
            await api.call('customer.archive', { customerId, archived: true });
            toast('Đã lưu trữ khách hàng', 'ok');
          } catch (e) {
            if (e && e.code === 'CONFLICT') {
              if (await confirmDialog('Lưu trữ khách hàng & công việc đính kèm', e.message + ' Bạn có muốn lưu trữ đồng thời các công việc chưa xử lý xong đính kèm không?', 'Lưu trữ tất cả', true)) {
                try {
                  const res2 = await api.call('customer.archive', { customerId, archived: true, archiveTasks: true });
                  toast(res2.archivedTaskCount ? 'Đã lưu trữ khách hàng và ' + res2.archivedTaskCount + ' công việc đính kèm' : 'Đã lưu trữ khách hàng', 'ok');
                } catch (e2) { toast(e2.message, 'error'); }
              }
            } else {
              toast(e.message, 'error');
            }
          }
          reload();
        } }, c.archived ? 'Khôi phục' : 'Lưu trữ'))),
    c.archived && h('div', { class: 'notice' }, 'Khách hàng này đã được lưu trữ.'),
    h('div', { class: 'card' }, h('dl', { class: 'metas' },
      h('div', { class: 'meta' }, h('dt', null, 'Loại'), h('dd', null, lbl(L.ctype, c.type))),
      c.type === 'business' && h('div', { class: 'meta' }, h('dt', null, 'Người đại diện'), h('dd', null, c.companyRepresentative || '—')),
      c.type === 'business' && h('div', { class: 'meta' }, h('dt', null, 'Mã số thuế (MST)'), h('dd', null, c.taxCode || '—')),
      h('div', { class: 'meta' }, h('dt', null, 'Điện thoại'), h('dd', null, c.phone || '—')),
      h('div', { class: 'meta' }, h('dt', null, 'Email'), h('dd', null, c.email || '—')),
      h('div', { class: 'meta' }, h('dt', null, 'Đơn vị'), h('dd', null, c.orgUnit || '—')),
      h('div', { class: 'meta' }, h('dt', null, 'Nhóm'), h('dd', null, lbl(L.cstatus, c.status))))),
    h('div', { class: 'card' }, h('h3', null, 'Công việc liên quan'),
      tasks.length ? h('div', { class: 'list' }, tasks.map((t) => h('a', { class: 'row-link', href: '#/tasks/' + t.taskId },
        h('div', { class: 'rl-main' }, h('div', { class: 'rl-t' }, t.taskCode + ' · ' + t.title), h('div', { class: 'muted sm' }, t.primary ? t.primary.name : '')),
        h('div', { class: 'rl-side' }, priorityBadge(t.priority), statusBadge(t.status), h('span', { class: t.overdue ? 'due late' : 'due' }, 'Hạn ' + fmtDate(t.dueAt))))))
        : emptyState('Chưa có công việc nào gắn với khách hàng này.'))));
}
