import { h, mount, load, listLoader, emptyState, pager, kpi, badge, fmtDateTime, formDialog, confirmDialog, toast, L, lbl } from '../ui.js';
import * as api from '../api.js';
import { opts, mapOptions } from './shared.js';
import { fetchAllPages, exportFile, exportMultiXlsx, saveExportFile } from '../export.js';

const SRC_LABELS = { web: 'Web', pwa: 'PWA', 'android-app': 'Android App', demo: 'Demo' };

const DATASETS = {
  users: {
    filename: 'QLCV_NguoiDung',
    sheetName: 'NguoiDung',
    action: 'user.list',
    headers: ['Mã người dùng', 'Mã cán bộ', 'Họ tên', 'Email', 'Số điện thoại', 'Vai trò', 'Đơn vị', 'Trạng thái', 'Ngày tạo', 'Cập nhật'],
    mapRow: (u) => [u.userId, u.employeeCode, u.fullName, u.email, u.phone || '', lbl(L.role, u.roleCode), u.orgUnit, lbl(L.ustatus, u.status), fmtDateTime(u.createdAt), fmtDateTime(u.updatedAt)]
  },
  tasks: {
    filename: 'QLCV_CongViec',
    sheetName: 'CongViec',
    action: 'task.list',
    defaultParams: { includeArchived: true },
    headers: ['Mã CV', 'Tiêu đề', 'Khách hàng', 'Mã KH', 'Phụ trách chính', 'Phối hợp', 'Ưu tiên', 'Trạng thái', 'Tiến độ duyệt (%)', 'Chờ duyệt', 'Hạn xử lý', 'Quá hạn', 'Lưu trữ', 'Ngày tạo', 'Hoàn thành'],
    mapRow: (t) => [
      t.taskCode, t.title, t.customer ? t.customer.name : '', t.customer ? t.customer.code : '',
      t.primary ? t.primary.name : '', t.collaborator ? t.collaborator.name : '',
      lbl(L.priority, t.priority), lbl(L.tstatus, t.status),
      Number(t.approvedProgress || 0), Number(t.pendingUpdates || 0),
      t.dueAt || '', t.overdue ? 'Có' : 'Không', t.archived ? 'Đã lưu trữ' : '',
      fmtDateTime(t.createdAt), t.completedAt ? fmtDateTime(t.completedAt) : ''
    ]
  },
  customers: {
    filename: 'QLCV_KhachHang',
    sheetName: 'KhachHang',
    action: 'customer.list',
    defaultParams: { includeArchived: true },
    headers: ['Mã KH', 'Tên khách hàng', 'Loại', 'Số điện thoại', 'Email', 'MST', 'Đơn vị', 'Nhóm KH', 'Người đại diện', 'Lưu trữ', 'Ngày tạo', 'Cập nhật'],
    mapRow: (c) => [
      c.customerCode, c.name, lbl(L.ctype, c.type), c.phone || '', c.email || '', c.taxCode || '', c.orgUnit || '',
      lbl(L.cstatus, c.status), c.companyRepresentative || '', c.archived ? 'Đã lưu trữ' : '', fmtDateTime(c.createdAt), fmtDateTime(c.updatedAt)
    ]
  },
  audit: {
    filename: 'QLCV_NhatKyKiemToan',
    sheetName: 'NhatKyKiemToan',
    action: 'audit.list',
    headers: ['Mã nhật ký', 'Thời điểm', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Mã đối tượng'],
    mapRow: (a) => [a.auditId, fmtDateTime(a.createdAt), a.actorEmail, lbl(L.audit, a.action), a.entityType, a.entityId]
  },
  logins: {
    filename: 'QLCV_NhatKyDangNhap',
    sheetName: 'NhatKyDangNhap',
    action: 'login.list',
    headers: ['Mã đăng nhập', 'Thời điểm', 'Họ tên', 'Email', 'Vai trò', 'Nguồn', 'Trạng thái'],
    mapRow: (r) => [r.loginId, fmtDateTime(r.createdAt), r.fullName, r.email, lbl(L.role, r.roleCode), SRC_LABELS[r.source] || r.source || 'Web', r.status === 'success' ? 'Thành công' : r.status]
  }
};

async function runExport(btn, key, format, extraParams = {}) {
  const ds = DATASETS[key];
  if (!ds) return;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Đang tải…';
  try {
    const items = await fetchAllPages(api, ds.action, { ...(ds.defaultParams || {}), ...extraParams });
    exportFile({
      filenameBase: ds.filename,
      format,
      sheetName: ds.sheetName,
      headers: ds.headers,
      rows: items.map(ds.mapRow)
    });
    toast(`Đã xuất ${items.length} dòng (${format.toUpperCase()})`, 'ok');
  } catch (e) {
    toast(e.message || 'Không xuất được dữ liệu', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
}

async function runExportAll(btn) {
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Đang tổng hợp…';
  try {
    const order = ['users', 'tasks', 'customers', 'audit', 'logins'];
    const sheets = [];
    for (const k of order) {
      const ds = DATASETS[k];
      const items = await fetchAllPages(api, ds.action, ds.defaultParams || {});
      sheets.push({ name: ds.sheetName, headers: ds.headers, rows: items.map(ds.mapRow) });
    }
    exportMultiXlsx('QLCV_ToanBoDuLieu', sheets);
    toast('Đã xuất file Excel tổng hợp 5 bảng', 'ok');
  } catch (e) {
    toast(e.message || 'Không xuất được dữ liệu', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
}

function exportButtons(key, getParams) {
  return [
    h('button', { class: 'btn sm', onclick: (e) => runExport(e.currentTarget, key, 'xlsx', getParams ? getParams() : {}) }, 'Xuất .xlsx'),
    h('button', { class: 'btn sm', onclick: (e) => runExport(e.currentTarget, key, 'csv', getParams ? getParams() : {}) }, 'Xuất .csv')
  ];
}

function exportCard() {
  const rows = [
    ['users', '1. Danh sách người dùng (Users)'],
    ['tasks', '2. Danh sách công việc (Tasks)'],
    ['customers', '3. Danh sách khách hàng (Customers)'],
    ['audit', '4a. Nhật ký kiểm toán (AuditLogs)'],
    ['logins', '4b. Nhật ký đăng nhập (LoginLogs)']
  ];
  return h('div', { class: 'card' },
    h('div', { class: 'page-h' },
      h('h3', null, 'Xuất dữ liệu ra Excel / CSV'),
      h('button', { class: 'btn primary sm', onclick: (e) => runExportAll(e.currentTarget) }, 'Tải tất cả 5 bảng (.xlsx)')),
    h('p', { class: 'muted sm' }, 'Tải trực tiếp dữ liệu live mới nhất về máy (không cần mở Google Sheet).'),
    h('table', { class: 'tbl rwd' },
      h('tbody', null, rows.map(([k, label]) => h('tr', null,
        h('td', { 'data-label': 'Danh mục' }, label),
        h('td', null, h('div', { class: 'actions' }, ...exportButtons(k))))))));
}

const tabs = (active) => h('div', { class: 'tabs' }, [
  ['#/admin', 'Tổng quan', 'home'],
  ['#/admin/users', 'Người dùng', 'users'],
  ['#/admin/audit', 'Nhật ký kiểm toán', 'audit'],
  ['#/admin/logins', 'Nhật ký đăng nhập', 'logins'],
  ['#/admin/system', 'Hệ thống', 'system']
].map(([href, text, k]) => h('a', { href, class: k === active ? 'on' : '' }, text)));

export async function adminHomeView(app, root) {
  await load(root, async () => {
    // QLCV-31: Không tự quét admin.integrity (nặng nhất hệ thống) mỗi lần mở trang Quản trị.
    return api.callCached('user.list', { pageSize: 1 }, { ttl: 60000 });
  }, (users) => {
    const c = users.counts;
    return h('div', null, h('h1', null, 'Quản trị'), tabs('home'),
      h('div', { class: 'kpis' }, kpi('Người dùng hoạt động', c.active, { href: '#/admin/users' }),
        ...['Admin', 'BGD', 'KSV', 'CBTD'].map((r) => kpi(lbl(L.role, r), c.byRole[r] || 0)),
        kpi('Toàn vẹn dữ liệu', 'Kiểm tra →', { hint: 'Mở tab Hệ thống để quét', href: '#/admin/system' })),
      exportCard());
  }, { loading: { variant: 'kpis', rows: 6 } });
}

export async function adminUsersView(app, root) {
  let page = 1, q = '', timer;
  const results = h('div');
  let roles = [], orgUnits = ['BGD', 'KHDN', 'KHCN', 'Thẩm Định', 'Phòng Giao dịch số 01', 'Phòng Giao dịch số 02', 'Phòng Giao dịch số 03', 'Phòng Giao dịch số 05'];
  const form = (u, done) => {
    const unitOpts = (cur) => {
      const base = orgUnits.map((x) => ({ value: x, label: x }));
      if (cur && !orgUnits.includes(cur)) base.unshift({ value: cur, label: cur + ' (cũ)' });
      return [{ value: '', label: '— Chọn đơn vị —' }, ...base];
    };
    const dlg = formDialog({
      title: u ? 'Sửa người dùng' : 'Thêm người dùng', submitLabel: u ? 'Lưu' : 'Thêm',
      intro: u ? 'Email không đổi được vì được lưu làm bằng chứng trong lịch sử. Không xóa người dùng; chỉ vô hiệu hóa.' : 'Email phải là tài khoản Google đăng nhập của cán bộ.',
      fields: [
        { name: 'email', label: 'Email Google', type: 'email', required: true, value: u && u.email, maxlength: 254, ...(u ? { readonly: true } : {}) },
        { name: 'employeeCode', label: 'Mã cán bộ', type: 'text', required: true, value: u && u.employeeCode, maxlength: 30 },
        { name: 'fullName', label: 'Họ tên', type: 'text', required: true, value: u && u.fullName, maxlength: 200 },
        { name: 'phone', label: 'Số điện thoại (SMS/Zalo)', type: 'tel', value: u && u.phone, maxlength: 20, inputmode: 'tel' },
        { name: 'roleId', label: 'Vai trò', type: 'select', required: true, value: u && u.roleId, options: opts(roles, 'roleId', (r) => lbl(L.role, r.code), '— Chọn vai trò —') },
        { name: 'orgUnit', label: 'Đơn vị', type: 'select', required: true, value: u && u.orgUnit, options: unitOpts(u && u.orgUnit) },
        u && { name: 'status', label: 'Trạng thái', type: 'select', value: u.status, options: mapOptions(L.ustatus) }
      ].filter(Boolean),
      onSubmit: async (v, { requestId }) => {
        if (u) await api.call('user.update', { userId: u.userId, employeeCode: v.employeeCode, fullName: v.fullName, phone: v.phone || '', orgUnit: v.orgUnit, roleId: v.roleId, status: v.status }, { requestId });
        else await api.call('user.create', { email: v.email, employeeCode: v.employeeCode, fullName: v.fullName, phone: v.phone || '', orgUnit: v.orgUnit, roleId: v.roleId }, { requestId });
        toast('Đã lưu', 'ok'); done();
      }
    });
    const roleSel = dlg.el.querySelector('select[name="roleId"]');
    const unitSel = dlg.el.querySelector('select[name="orgUnit"]');
    if (roleSel && unitSel) {
      const syncAdminUnit = () => {
        const r = roles.find((x) => x.roleId === roleSel.value);
        const isAdm = r && r.code === 'Admin';
        if (isAdm && !Array.from(unitSel.options).some((o) => o.value === 'Hội sở')) {
          unitSel.insertBefore(h('option', { value: 'Hội sở' }, 'Hội sở (Admin)'), unitSel.options[1] || null);
        }
      };
      roleSel.addEventListener('change', syncAdminUnit);
      syncAdminUnit();
    }
  };
  const fetchPage = listLoader(results, () => api.callCached('user.list', { q, page, pageSize: 20 }, { ttl: 60000 }), (res) => {
    roles = res.roles;
    if (res.orgUnits && res.orgUnits.length) orgUnits = res.orgUnits;
    return res.total ? h('div', null,
        h('table', { class: 'tbl rwd' }, h('thead', null, h('tr', null, ['Mã', 'Họ tên', 'Email', 'Điện thoại', 'Vai trò', 'Đơn vị', 'Trạng thái', ''].map((x) => h('th', null, x)))),
          h('tbody', null, res.items.map((u) => h('tr', { class: u.status === 'inactive' ? 'muted' : '' },
            h('td', { 'data-label': 'Mã' }, u.employeeCode), h('td', { 'data-label': 'Họ tên' }, u.fullName), h('td', { 'data-label': 'Email', class: 'wrap' }, u.email),
            h('td', { 'data-label': 'Điện thoại' }, u.phone || '—'),
            h('td', { 'data-label': 'Vai trò' }, lbl(L.role, u.roleCode)), h('td', { 'data-label': 'Đơn vị' }, u.orgUnit),
            h('td', { 'data-label': 'Trạng thái' }, badge(lbl(L.ustatus, u.status), u.status === 'active' ? 'st-in_progress' : 'st-not_started')),
            h('td', null, h('button', { class: 'btn sm', onclick: () => form(u, fetchPage) }, 'Sửa')))))),
        pager(res, (p) => { page = p; fetchPage(); })) : emptyState('Không có người dùng nào khớp.');
  });
  mount(root, h('div', null, h('div', { class: 'page-h' }, h('h1', null, 'Quản trị'),
    h('div', { class: 'actions' }, ...exportButtons('users', () => ({ q })), h('button', { class: 'btn primary', onclick: () => form(null, fetchPage) }, '+ Thêm người dùng'))),
    tabs('users'),
    h('div', { class: 'filters' }, h('label', { class: 'filter grow' }, h('span', null, 'Tìm kiếm'), h('input', { type: 'search', placeholder: 'Tên, email, mã cán bộ…', maxlength: 100,
      oninput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => { q = v; page = 1; fetchPage(); }, 300); } }))),
    results));
  await fetchPage();
}

export async function adminAuditView(app, root) {
  const f = { action: '', from: '', to: '', page: 1 };
  const results = h('div');
  const fetchPage = listLoader(results, () => api.call('audit.list', { action: f.action, from: f.from, to: f.to, page: f.page, pageSize: 50 }), (res) =>
      res.total ? h('div', null,
        h('table', { class: 'tbl rwd' }, h('thead', null, h('tr', null, ['Thời điểm', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Mã'].map((x) => h('th', null, x)))),
          h('tbody', null, res.items.map((a) => h('tr', null, h('td', { 'data-label': 'Thời điểm' }, fmtDateTime(a.createdAt)), h('td', { 'data-label': 'Người thực hiện', class: 'wrap' }, a.actorEmail),
            h('td', { 'data-label': 'Hành động' }, lbl(L.audit, a.action)), h('td', { 'data-label': 'Đối tượng' }, a.entityType), h('td', { 'data-label': 'Mã' }, a.entityId))))),
        pager(res, (p) => { f.page = p; fetchPage(); })) : emptyState('Không có bản ghi nhật ký nào khớp.'));
  const set = (k) => (e) => { f[k] = e.target.value; f.page = 1; fetchPage(); };
  const clearAuditLogs = async (btn) => {
    const okConfirm = await confirmDialog(
      'Xóa nhật ký kiểm toán',
      'Hệ thống BẮT BUỘC xuất toàn bộ Nhật ký kiểm toán ra file Excel (.xlsx) trước khi xóa. Sau khi xóa, dòng đầu tiên của Nhật ký mới sẽ ghi lại tên file, nơi lưu và ngày giờ xuất để kiểm soát phiên xóa gần nhất. Bạn có chắc muốn tiếp tục?',
      'Xuất file & Xóa nhật ký'
    );
    if (!okConfirm) return;
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Đang xuất file…';
    try {
      const ds = DATASETS.audit;
      const items = await fetchAllPages(api, ds.action, {});
      const saved = await saveExportFile({
        filenameBase: 'QLCV_NhatKyKiemToan_truoc_xoa',
        format: 'xlsx',
        sheetName: ds.sheetName,
        headers: ds.headers,
        rows: items.map(ds.mapRow)
      });
      if (saved.cancelled) {
        toast('Đã hủy xóa nhật ký do chưa lưu file.', 'info');
        return;
      }
      btn.textContent = 'Đang xóa…';
      await api.call('audit.clear', {
        fileName: saved.fileName,
        filePath: saved.filePath,
        savedAt: saved.savedAt,
        exportedCount: items.length
      });
      toast(`Đã xuất ${items.length} dòng và xóa nhật ký. Đã ghi vết dòng đầu tiên.`, 'ok');
      f.page = 1;
      await fetchPage();
    } catch (e) {
      toast(e.message || 'Không thể xóa nhật ký', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  };
  mount(root, h('div', null, h('div', { class: 'page-h' }, h('h1', null, 'Quản trị'),
    h('div', { class: 'actions' }, ...exportButtons('audit', () => ({ action: f.action, from: f.from, to: f.to })),
      h('button', { class: 'btn sm danger', onclick: (e) => clearAuditLogs(e.currentTarget) }, 'Xóa nhật ký'))), tabs('audit'),
    h('p', { class: 'muted sm' }, 'Nhật ký chỉ được ghi thêm; không có thao tác sửa hay xóa. Không chứa dữ liệu khách hàng, token hay mật khẩu.'),
    h('div', { class: 'filters' },
      h('label', { class: 'filter' }, h('span', null, 'Hành động'), h('select', { onchange: set('action') }, [h('option', { value: '' }, 'Tất cả'), ...Object.entries(L.audit).map(([k, v]) => h('option', { value: k }, v))])),
      h('label', { class: 'filter' }, h('span', null, 'Từ ngày'), h('input', { type: 'date', onchange: set('from') })),
      h('label', { class: 'filter' }, h('span', null, 'Đến ngày'), h('input', { type: 'date', onchange: set('to') }))),
    results));
  await fetchPage();
}

export async function adminLoginsView(app, root) {
  const f = { q: '', roleCode: '', from: '', to: '', page: 1 };
  const results = h('div');
  let timer;
  const SRC = SRC_LABELS;
  const fetchPage = listLoader(results, () => api.call('login.list', { q: f.q, roleCode: f.roleCode, from: f.from, to: f.to, page: f.page, pageSize: 50 }), (res) =>
    res.total ? h('div', null,
      h('table', { class: 'tbl rwd' }, h('thead', null, h('tr', null, ['Thời điểm', 'Họ tên', 'Email', 'Vai trò', 'Nguồn', 'Trạng thái'].map((x) => h('th', null, x)))),
        h('tbody', null, res.items.map((r) => h('tr', null,
          h('td', { 'data-label': 'Thời điểm' }, fmtDateTime(r.createdAt)),
          h('td', { 'data-label': 'Họ tên' }, r.fullName),
          h('td', { 'data-label': 'Email', class: 'wrap' }, r.email),
          h('td', { 'data-label': 'Vai trò' }, lbl(L.role, r.roleCode)),
          h('td', { 'data-label': 'Nguồn' }, SRC[r.source] || r.source || 'Web'),
          h('td', { 'data-label': 'Trạng thái' }, badge(r.status === 'success' ? 'Thành công' : r.status, r.status === 'success' ? 'st-completed' : 'st-not_started')))))),
      pager(res, (p) => { f.page = p; fetchPage(); })) : emptyState('Chưa có bản ghi đăng nhập nào khớp.'));
  const set = (k) => (e) => { f[k] = e.target.value; f.page = 1; fetchPage(); };
  mount(root, h('div', null, h('div', { class: 'page-h' }, h('h1', null, 'Quản trị'), h('div', { class: 'actions' }, ...exportButtons('logins', () => ({ q: f.q, roleCode: f.roleCode, from: f.from, to: f.to })))), tabs('logins'),
    h('p', { class: 'muted sm' }, 'Nhật ký đăng nhập độc lập với nhật ký kiểm toán nghiệp vụ; chỉ ghi thêm, không lưu token hay mật khẩu.'),
    h('div', { class: 'filters' },
      h('label', { class: 'filter grow' }, h('span', null, 'Tìm kiếm'), h('input', { type: 'search', placeholder: 'Họ tên, email…', maxlength: 100,
        oninput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => { f.q = v; f.page = 1; fetchPage(); }, 300); } })),
      h('label', { class: 'filter' }, h('span', null, 'Vai trò'), h('select', { onchange: set('roleCode') },
        [h('option', { value: '' }, 'Tất cả'), ...['Admin', 'BGD', 'KSV', 'CBTD'].map((c) => h('option', { value: c }, lbl(L.role, c)))])),
      h('label', { class: 'filter' }, h('span', null, 'Từ ngày'), h('input', { type: 'date', onchange: set('from') })),
      h('label', { class: 'filter' }, h('span', null, 'Đến ngày'), h('input', { type: 'date', onchange: set('to') }))),
    results));
  await fetchPage();
}

export async function adminSystemView(app, root) {
  await load(root, async () => {
    const [integ, mail] = await Promise.all([
      api.call('admin.integrity'),
      api.call('admin.mailStats').catch((e) => ({ error: e.message || 'Không tải được thống kê email', counts: {} }))
    ]);
    return { integ, mail };
  }, ({ integ, mail }, reload) => {
    const run = async (action, okMsg, confirm) => {
      if (confirm && !(await confirmDialog(confirm.title, confirm.text, 'Thực hiện'))) return;
      try { const r = await api.call(action); toast(typeof okMsg === 'function' ? okMsg(r) : okMsg, 'ok'); } catch (e) { toast(e.message, 'error'); }
      reload();
    };
    const mc = (mail && mail.counts) || {};
    const mailWarn = (mail && (mail.error || mail.warning)) || '';
    const outboxCols = ['Mã thư', 'Loại', 'Mã CV', 'Người nhận', 'Tiêu đề', 'Trạng thái', 'Số lần thử', 'Giờ gửi', 'Lỗi', 'Tên người gửi', 'Reply-To', 'Ngày tạo'];
    const mapOutboxRow = (x) => [x.msgId, x.kind, x.taskId, x.to, x.subject, x.status, x.attempts, x.sentAt ? fmtDateTime(x.sentAt) : '', x.lastError, x.senderName, x.replyTo, fmtDateTime(x.createdAt)];
    const exportOutboxOnly = async (btn) => {
      const orig = btn.textContent;
      btn.disabled = true; btn.textContent = 'Đang xuất…';
      try {
        const res = await api.call('admin.mailExport');
        const items = (res && res.items) || [];
        exportFile({ filenameBase: 'QLCV_EmailOutbox', format: 'xlsx', sheetName: 'EmailOutbox', headers: outboxCols, rows: items.map(mapOutboxRow) });
        toast(`Đã xuất ${items.length} dòng EmailOutbox (.xlsx)`, 'ok');
      } catch (e) { toast(e.message || 'Không xuất được EmailOutbox', 'error'); }
      finally { btn.disabled = false; btn.textContent = orig; }
    };
    const archiveAndClearOutbox = async (btn) => {
      const okConfirm = await confirmDialog(
        'Lưu trữ & Xóa EmailOutbox',
        'Hệ thống BẮT BUỘC xuất toàn bộ bảng EmailOutbox ra file Excel (.xlsx) trước khi xóa. Sau khi lưu file, hệ thống chỉ xóa các thư đã kết thúc (SENT, CANCELLED) và tự động giữ lại các thư đang chờ/lỗi (PENDING, PROCESSING, DEFERRED, FAILED). Bạn có chắc muốn tiếp tục?',
        'Xuất file & Xóa thư đã xong',
        true
      );
      if (!okConfirm) return;
      const orig = btn.textContent;
      btn.disabled = true; btn.textContent = 'Đang xuất file…';
      try {
        const res = await api.call('admin.mailExport');
        const items = (res && res.items) || [];
        const saved = await saveExportFile({
          filenameBase: 'QLCV_EmailOutbox_truoc_xoa',
          format: 'xlsx',
          sheetName: 'EmailOutbox',
          headers: outboxCols,
          rows: items.map(mapOutboxRow)
        });
        if (saved.cancelled) { toast('Đã hủy xóa EmailOutbox do chưa lưu file.', 'info'); return; }
        btn.textContent = 'Đang xóa…';
        const clr = await api.call('admin.mailClear', {
          fileName: saved.fileName,
          filePath: saved.filePath,
          savedAt: saved.savedAt,
          exportedCount: items.length
        });
        toast(`Đã lưu trữ ${items.length} dòng, xóa ${clr.cleared} thư đã xong (giữ ${clr.kept} thư chờ/lỗi).`, 'ok');
        reload();
      } catch (e) { toast(e.message || 'Không thể xóa EmailOutbox', 'error'); }
      finally { btn.disabled = false; btn.textContent = orig; }
    };
    const mailCard = h('div', { class: 'card' },
      h('div', { class: 'page-h' }, h('h3', null, 'Hàng đợi Email & Quota Gmail'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn sm', onclick: (e) => exportOutboxOnly(e.currentTarget) }, 'Xuất .xlsx'),
          h('button', { class: 'btn sm danger', onclick: (e) => archiveAndClearOutbox(e.currentTarget) }, 'Lưu trữ & Xóa'),
          h('button', { class: 'btn sm', onclick: reload }, 'Làm mới'))),
      mailWarn && h('p', { class: 'notice bad' }, mailWarn),
      h('div', { class: 'kpis' },
        kpi('Quota Gmail còn lại', mail && mail.quotaLeft !== null && mail.quotaLeft !== undefined ? mail.quotaLeft : '—', { tone: mail && mail.quotaLeft !== null && mail.quotaLeft < 15 ? 'late' : undefined }),
        kpi('Chờ gửi', mc.pending || 0),
        kpi('Đang gửi', mc.processing || 0),
        kpi('Hoãn hạn mức', mc.deferred || 0),
        kpi('Đã gửi', mc.sent || 0),
        kpi('Lỗi gửi mail', mc.failed || 0, { tone: (mc.failed || 0) > 0 ? 'late' : undefined })),
      mail && mail.failed && mail.failed.length
        ? h('div', { style: 'margin-top:12px' },
            h('h4', null, 'Thư lỗi gần nhất (tối đa 30)'),
            h('table', { class: 'tbl rwd' },
              h('thead', null, h('tr', null, ['Mã thư', 'Loại', 'Công việc', 'Người nhận', 'Lỗi', 'Thời điểm', ''].map((x) => h('th', null, x)))),
              h('tbody', null, mail.failed.map((f) => h('tr', null,
                h('td', { 'data-label': 'Mã thư' }, f.msgId),
                h('td', { 'data-label': 'Loại' }, f.kind),
                h('td', { 'data-label': 'Công việc' }, f.taskId ? h('a', { href: '#/tasks/' + f.taskId }, f.taskId) : '—'),
                h('td', { 'data-label': 'Người nhận', class: 'wrap' }, f.to),
                h('td', { 'data-label': 'Lỗi', class: 'wrap' }, f.lastError || '—'),
                h('td', { 'data-label': 'Thời điểm' }, fmtDateTime(f.createdAt)),
                h('td', null, h('button', {
                  class: 'btn sm',
                  onclick: async (e) => {
                    const btn = e.currentTarget;
                    btn.disabled = true;
                    try {
                      await api.call('mail.retry', { msgId: f.msgId });
                      toast('Đã đưa thư ' + f.msgId + ' vào hàng đợi gửi lại', 'ok');
                      reload();
                    } catch (err) { toast(err.message || 'Không gửi lại được', 'error'); btn.disabled = false; }
                  }
                }, 'Gửi lại')))))))
        : h('p', { class: 'muted sm' }, 'Không có thư lỗi trong hàng đợi.'));
    return h('div', null, h('h1', null, 'Quản trị'), tabs('system'),
      mailCard,
      h('div', { class: 'card' }, h('h3', null, 'Kiểm tra toàn vẹn dữ liệu'),
        h('p', { class: integ.ok ? 'notice ok' : 'notice bad' }, integ.ok ? 'Không phát hiện lỗi toàn vẹn.' : integ.issueCount + ' vấn đề cần xử lý.'),
        integ.warnings && integ.warnings.length ? h('ul', { class: 'plain' }, integ.warnings.map((w) => h('li', { class: 'muted sm' }, '⚠️ ' + w))) : null,
        !integ.ok && h('ul', { class: 'plain' }, integ.issues.map((i) => h('li', null, `${i.table} ${i.id}: ${i.message}`))),
        h('p', { class: 'muted sm' }, 'Kiểm tra lúc ' + fmtDateTime(integ.checkedAt)),
        h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: reload }, 'Kiểm tra lại'),
          h('button', { class: 'btn', onclick: () => run('admin.reconcile', (r) => r.fixed.length ? `Đã vá ${r.fixed.length} báo cáo` : 'Không có dữ liệu duyệt dở cần vá', { title: 'Vá hệ quả duyệt dở', text: 'Hoàn tất các công việc đã được duyệt 100% nhưng chưa chuyển sang hoàn thành. An toàn khi chạy lại.' }) }, 'Vá hệ quả duyệt dở'))),
      h('div', { class: 'card' }, h('h3', null, 'Sao lưu & khôi phục'),
        h('p', { class: 'muted' }, 'Hệ thống tự sao lưu hằng ngày (nếu đã cài trigger). Bạn có thể sao lưu thủ công ngay bây giờ.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', onclick: () => run('admin.backup', (r) => r.enabled === false ? r.message : 'Đã tạo bản sao lưu ' + r.name) }, 'Sao lưu ngay'),
          h('button', { class: 'btn', onclick: () => run('admin.restore', 'Đã khôi phục', { title: 'Khôi phục dữ liệu', text: 'Thao tác này sẽ ghi đè dữ liệu hiện tại bằng bản sao lưu được chọn. Bạn có chắc muốn tiếp tục?' }) }, 'Khôi phục…')),
        h('p', { class: 'muted sm' }, 'Khôi phục đang bị khóa trên môi trường sản xuất cho tới khi hoàn tất kiểm thử U7 (xem operations-runbook).')),
      exportCard(),
      h('div', { class: 'card' }, h('h3', null, 'Phiên bản'), h('p', null, `Máy chủ ${app.me.version}${app.me.buildId ? ' (' + app.me.buildId + ')' : ''} · ngày hệ thống ${app.me.today}`)));
  });
}
