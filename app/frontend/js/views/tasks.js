import { h, mount, load, swrLoader, emptyState, pager, statusBadge, priorityBadge, mailStatusBadge, fmtDate, fmtDateTime, todayYmd, formDialog, confirmDialog, toast, L, lbl } from '../ui.js';
import * as api from '../api.js';
import * as cache from '../cache.js';
import * as workingSet from '../working-set.js';
import { opts, mapOptions, userLabel, updateItem, progressBar, ORG_UNITS, populateAssigneeFilter } from './shared.js';

const MAIL_POLL_MS = 180000;
const MAIL_POLL_MAX = 5;

/* ---------- Danh sách ---------- */
export async function taskListView(app, root, _p, query, afterRender) {
  const scoped = app.me.role.code === 'CBTD';
  const canFilterUnit = app.me && (app.me.role.code === 'Admin' || app.me.role.code === 'BGD');
  const canFilterAssignee = !scoped;
  const f = { q: '', status: query.status || '', priority: query.priority || '', orgUnit: query.orgUnit || '', assigneeUserId: query.assigneeUserId || '', overdue: query.overdue === '1', mine: false, page: 1 };
  const results = h('div');
  let timer;

  let mailTimer = null, currentIds = [], hasActiveMail = false, pollCount = 0;
  const mailSlots = new Map();
  const stopMailPoll = () => { if (mailTimer) { clearInterval(mailTimer); mailTimer = null; } };
  const applyMailMap = (items) => {
    const map = items || {};
    let active = false;
    mailSlots.forEach((slot, tid) => {
      const info = map[tid];
      slot.textContent = '';
      const b = mailStatusBadge(info);
      if (b) {
        if (info.lastError && info.status === 'FAILED') b.title = info.lastError;
        slot.appendChild(b);
        if (info.status === 'PENDING' || info.status === 'PROCESSING' || info.status === 'DEFERRED') active = true;
      }
    });
    hasActiveMail = active;
    if (!active) stopMailPoll();
  };
  const refreshMailStatus = async (force = false) => {
    if (!results.isConnected) { stopMailPoll(); return; }
    if (!currentIds.length) return;
    try {
      const r = await api.callCached('mail.status', { taskIds: currentIds }, { ttl: 45000, force });
      applyMailMap(r && r.items);
    } catch (e) { /* im lặng: không làm gián đoạn danh sách chính */ }
  };

  const fetchPage = swrLoader(results, (onData) => {
    const params = { q: f.q, status: f.status, priority: f.priority, orgUnit: f.orgUnit, assigneeUserId: f.assigneeUserId, overdue: f.overdue, mine: f.mine, page: f.page, pageSize: 20 };
    if (f.status === 'archived') return api.callSWR('task.list', params, onData, { ttl: 45000 });
    return workingSet.load((snap) => {
      if (!snap || snap.truncated) return api.callSWR('task.list', params, onData, { ttl: 45000 });
      onData(workingSet.queryTasks(snap, f, app.me && app.me.user ? app.me.user.userId : ''));
    }, { ttl: 45000 });
  }, (res) => renderResults(res));
  const set = (k, v) => { f[k] = v; f.page = 1; fetchPage(); };

  function renderResults(res) {
    stopMailPoll();
    mailSlots.clear();
    currentIds = [];
    if (!res.total) {
      const filtered = f.q || f.status || f.priority || f.orgUnit || f.assigneeUserId || f.overdue || f.mine;
      return emptyState(filtered ? 'Không có công việc nào khớp bộ lọc.' : 'Không có công việc nào bạn được phép xem.',
        filtered ? 'Thử bỏ bớt bộ lọc.' : scoped ? 'Bạn chưa được phân công. Hãy liên hệ KSV, hoặc tạo công việc nếu bạn là người phụ trách chính.' : 'Hãy tạo công việc đầu tiên.',
        !filtered && app.can('task.create') && h('a', { class: 'btn primary', href: '#/tasks/new' }, 'Tạo công việc'));
    }
    currentIds = res.items.map((t) => t.taskId);
    const out = h('div', null,
      h('table', { class: 'tbl rwd' },
        h('thead', null, h('tr', null, ['Mã', 'Công việc', 'Khách hàng', 'Phụ trách', 'Ưu tiên', 'Trạng thái', 'Hạn', 'Tiến độ'].map((c) => h('th', null, c)))),
        h('tbody', null, res.items.map((t) => {
          const slot = h('span', { class: 'mail-slot' });
          mailSlots.set(t.taskId, slot);
          return h('tr', { class: t.overdue ? 'late-row' : '' },
            h('td', { 'data-label': 'Mã' }, h('a', { href: '#/tasks/' + t.taskId }, t.taskCode)),
            h('td', { 'data-label': 'Công việc', class: 'wrap' }, h('a', { href: '#/tasks/' + t.taskId }, t.title), t.pendingUpdates ? h('span', { class: 'chip' }, t.pendingUpdates + ' chờ duyệt') : null),
            h('td', { 'data-label': 'Khách hàng' }, t.customer ? t.customer.name : '—'),
            h('td', { 'data-label': 'Phụ trách' }, t.primary ? t.primary.name : '—'),
            h('td', { 'data-label': 'Ưu tiên' }, priorityBadge(t.priority)),
            h('td', { 'data-label': 'Trạng thái' }, statusBadge(t.status), t.archived ? h('span', { class: 'chip' }, 'Đã lưu trữ') : null, ' ', slot),
            h('td', { 'data-label': 'Hạn', class: t.overdue ? 'late' : '' }, fmtDate(t.dueAt) + (t.overdue ? ' · quá hạn' : '')),
            h('td', { 'data-label': 'Tiến độ' }, progressBar(t.approvedProgress)));
        }))),
      pager(res, (p) => { f.page = p; fetchPage(); }));
    setTimeout(() => {
      pollCount = 0;
      if (res.mailStatuses) applyMailMap(res.mailStatuses);
      else refreshMailStatus(false);
      if (!res.mailStatuses || hasActiveMail) {
        mailTimer = setInterval(() => {
          if (!document.hidden && hasActiveMail) {
            if (++pollCount > MAIL_POLL_MAX) { stopMailPoll(); return; }
            refreshMailStatus(true);
          }
        }, MAIL_POLL_MS);
      }
    }, 0);
    return out;
  }

  const select = (name, label, o) => h('label', { class: 'filter' }, h('span', null, label),
    h('select', { onchange: (e) => set(name, e.target.value), value: f[name] }, o.map((x) => h('option', { value: x.value }, x.label))));

  const assigneeSel = canFilterAssignee
    ? h('select', { onchange: (e) => set('assigneeUserId', e.target.value), value: f.assigneeUserId }, h('option', { value: '' }, 'Tất cả cán bộ'))
    : null;
  const loadAssignees = () => canFilterAssignee && populateAssigneeFilter(assigneeSel, canFilterUnit ? f.orgUnit : (app.me.user && app.me.user.orgUnit) || '', f.assigneeUserId);

  mount(root, h('div', null,
    h('div', { class: 'page-h' }, h('h1', null, scoped ? 'Công việc của tôi' : 'Công việc'),
      h('div', { class: 'actions' },
        !canFilterUnit && h('span', { class: 'chip' }, 'Đơn vị: ' + ((app.me.user && app.me.user.orgUnit) || '—')),
        app.can('task.create') && h('a', { class: 'btn primary', href: '#/tasks/new' }, '+ Tạo công việc'))),
    h('div', { class: 'filters' },
      h('label', { class: 'filter grow' }, h('span', null, 'Tìm kiếm'), h('input', { type: 'search', placeholder: 'Mã, tiêu đề, khách hàng…', value: f.q, maxlength: 100,
        oninput: (e) => { clearTimeout(timer); const v = e.target.value; timer = setTimeout(() => set('q', v), 300); } })),
      canFilterUnit && h('label', { class: 'filter' }, h('span', null, 'Đơn vị'),
        h('select', { onchange: (e) => { f.orgUnit = e.target.value; f.assigneeUserId = ''; f.page = 1; loadAssignees(); fetchPage(); }, value: f.orgUnit },
          [{ value: '', label: 'Tất cả đơn vị' }, ...ORG_UNITS.map((u) => ({ value: u, label: u }))].map((x) => h('option', { value: x.value }, x.label)))),
      canFilterAssignee && h('label', { class: 'filter' }, h('span', null, 'Cán bộ (CBTD)'), assigneeSel),
      select('status', 'Trạng thái', [{ value: '', label: 'Tất cả' }, ...Object.entries(L.status).map(([value, label]) => ({ value, label })), { value: 'archived', label: 'Đã lưu trữ' }]),
      select('priority', 'Ưu tiên', [{ value: '', label: 'Tất cả' }, ...Object.entries(L.priority).map(([value, label]) => ({ value, label }))]),
      h('label', { class: 'filter check' }, h('input', { type: 'checkbox', checked: f.overdue, onchange: (e) => set('overdue', e.target.checked) }), h('span', null, 'Quá hạn')),
      !scoped && h('label', { class: 'filter check' }, h('input', { type: 'checkbox', onchange: (e) => set('mine', e.target.checked) }), h('span', null, 'Của tôi'))),
    results));
  loadAssignees();
  await fetchPage();
  if (afterRender) afterRender();
}

/* ---------- Tạo mới (mở hộp thoại trên nền danh sách) ---------- */
export async function taskNewView(app, root, p, query) {
  const scoped = app.me.role.code === 'CBTD';
  const preCustId = (query && query.customerId) ? String(query.customerId) : '';
  // Dùng cache 5 phút cho user.options và 2 phút cho customer.list (QLCV-06).
  const lookups = Promise.all([
    api.callCached('customer.list', { pageSize: 100 }, { ttl: 120000 }),
    api.callCached('user.options', {}, { ttl: 300000 }),
    scoped ? Promise.resolve({ items: [] }) : api.callCached('user.options', { mode: 'collaborator' }, { ttl: 300000 }),
    preCustId ? api.call('customer.get', { customerId: preCustId }).catch(() => null) : Promise.resolve(null)
  ]);
  lookups.catch(() => {});
  await taskListView(app, root, p, query, async () => {
    try {
      const [cust, users, collabs, preCustRes] = await lookups;
      const selectedCust = (preCustRes && preCustRes.customer)
        || (preCustId ? cust.items.find((c) => c.customerId === preCustId) : null);
      if (selectedCust && !cust.items.some((c) => c.customerId === selectedCust.customerId)) {
        cust.items = [selectedCust, ...cust.items];
      }
      if (!cust.items.length) { toast('Chưa có khách hàng nào để gắn công việc. Hãy nhờ KSV tạo khách hàng trước.', 'error'); app.go('#/tasks'); return; }
      const custIntro = selectedCust
        ? `Khách hàng: ${selectedCust.name} (${selectedCust.customerCode}) · ${lbl(L.ctype, selectedCust.type)}${selectedCust.phone ? ' · SĐT ' + selectedCust.phone : ''}${selectedCust.orgUnit ? ' · ' + selectedCust.orgUnit : ''} · ${lbl(L.cstatus, selectedCust.status)}.`
        : '';
      const roleIntro = scoped ? 'Bạn sẽ là người phụ trách chính của công việc này. Cán bộ phối hợp sẽ do KSV đơn vị phân công khi phê duyệt.' : '';
      const d = formDialog({
        title: 'Tạo công việc', submitLabel: 'Tạo công việc', draftKey: preCustId ? null : 'task_new',
        intro: [custIntro, roleIntro].filter(Boolean).join(' ') || null,
        fields: [
          { name: 'customerId', label: 'Khách hàng', type: 'select', required: true, value: selectedCust ? selectedCust.customerId : '',
            options: opts(cust.items, 'customerId', (c) => `${c.name} (${c.customerCode})`, '— Chọn khách hàng —'),
            hint: cust.total > cust.items.length ? `Đang hiển thị ${cust.items.length}/${cust.total} khách hàng đầu; dùng ô tìm bên trên nếu cần tìm thêm.` : null },
          { name: 'title', label: 'Tiêu đề', type: 'text', required: true, maxlength: 200 },
          { name: 'description', label: 'Mô tả', type: 'textarea', maxlength: 2000 },
          { name: 'priority', label: 'Mức ưu tiên', type: 'select', value: 'normal', options: mapOptions(L.priority) },
          { name: 'dueAt', label: 'Hạn xử lý', type: 'date', required: true, min: todayYmd() },
          { name: 'primaryUserId', label: 'Cán bộ phụ trách chính', type: 'select', required: true, value: scoped ? app.me.user.userId : '',
            options: opts(users.items, 'userId', userLabel, scoped ? undefined : '— Chọn cán bộ —') },
          { name: 'collaboratorUserId', label: 'Cán bộ phối hợp (tùy chọn)', type: 'select',
            readonly: scoped,
            hint: scoped ? 'CBTD không tự chọn người phối hợp; do KSV đơn vị bổ sung khi phê duyệt.' : 'Gồm KSV/CBTD cùng đơn vị + toàn bộ cán bộ Thẩm Định.',
            options: opts(collabs.items, 'userId', userLabel, '— Không —') }
        ],
        onSubmit: async (v, { requestId }) => {
          const r = await api.call('task.create', { customerId: v.customerId, title: v.title, description: v.description, priority: v.priority,
            dueAt: v.dueAt, primaryUserId: v.primaryUserId || undefined, collaboratorUserId: scoped ? undefined : (v.collaboratorUserId || undefined) }, { requestId });
          toast('Đã tạo công việc ' + r.task.taskCode, 'ok');
          if (r.emailWarning) toast(r.emailWarning, 'info');
          app.go('#/tasks/' + r.task.taskId);
        }
      });
      // Khi Admin/BGD đổi cán bộ phụ trách chính, cập nhật lại danh sách người phối hợp theo đúng đơn vị + Thẩm Định.
      if (!scoped) {
        const pSel = d.el.querySelector('select[name="primaryUserId"]');
        const cSel = d.el.querySelector('select[name="collaboratorUserId"]');
        if (pSel && cSel) {
          pSel.addEventListener('change', async () => {
            const pUser = users.items.find((u) => u.userId === pSel.value);
            const r = await api.callCached('user.options', { mode: 'collaborator', unit: pUser ? pUser.orgUnit : '' }, { ttl: 300000 });
            const list = (r.items || []).filter((u) => u.userId !== pSel.value);
            cSel.textContent = '';
            opts(list, 'userId', userLabel, '— Không —').forEach((o) => cSel.appendChild(h('option', { value: o.value }, o.label)));
          });
        }
      }
      // QLCV-25: Nếu có > 100 khách hàng, thêm ô tìm kiếm phía máy chủ để chọn được mọi khách hàng.
      if (cust.total > cust.items.length) {
        const formEl = d.el.querySelector('form.form');
        const selEl = formEl && formEl.querySelector('select');
        if (formEl && selEl) {
          let searchTimer;
          const setCustomerOpts = (items) => {
            const cur = selEl.value;
            selEl.textContent = '';
            opts(items, 'customerId', (c) => `${c.name} (${c.customerCode})`, '— Chọn khách hàng —')
              .forEach((o) => selEl.appendChild(h('option', { value: o.value }, o.label)));
            if (cur && items.some((c) => c.customerId === cur)) selEl.value = cur;
          };
          const searchBox = h('label', { class: 'field' },
            h('span', { class: 'f-l' }, 'Tìm nhanh khách hàng'),
            h('input', {
              type: 'search', placeholder: 'Gõ ≥ 2 ký tự (tên, mã, SĐT)…', maxlength: 100,
              oninput: (e) => {
                clearTimeout(searchTimer);
                const q = e.target.value.trim();
                searchTimer = setTimeout(async () => {
                  try {
                    if (!q) { setCustomerOpts(cust.items); return; }
                    if (q.length < 2) return;
                    const found = await api.call('customer.list', { q, pageSize: 50 });
                    setCustomerOpts(found.items);
                  } catch (err) { /* giữ nguyên danh sách hiện tại */ }
                }, 250);
              }
            }));
          formEl.insertBefore(searchBox, formEl.firstChild);
        }
      }
      d.el.addEventListener('close', () => { if (location.hash.startsWith('#/tasks/new')) app.go('#/tasks'); });
    } catch (e) { toast(e.message, 'error'); app.go('#/tasks'); }
  });
}

/* ---------- Chi tiết ---------- */
export async function taskDetailView(app, root, [taskId]) {
  const detailKey = { taskId };
  // Mở lại công việc đã xem: hiện ngay bản đã lưu, đồng thời tải bản mới ngầm (SWR).
  swrLoader(root, (onData) => api.callSWR('task.get', detailKey, onData, { ttl: 30000 }), (d, reload) => {
    // Cập nhật tại chỗ bằng dữ liệu máy chủ vừa trả về, không tải lại cả trang.
    // revalidate=true: phần không có trong kết quả (lịch sử phân công, quyền thao tác) được tải lại ngầm, nội dung vẫn hiện.
    const commit = (revalidate) => {
      cache.set('task.get', detailKey, d);
      if (revalidate) { cache.markStale('task.get', detailKey); reload(); }
      else mount(root, renderDetail());
    };
    // Tải lại ngầm, giữ nội dung đang hiện (dùng sau lỗi hoặc khi kết quả không đủ để cập nhật tại chỗ).
    const refresh = () => { cache.markStale('task.get', detailKey); reload(); };
    const applyTask = (nextTask) => {
      d.task = nextTask;
      d.can.start = nextTask.status === 'not_started' && !nextTask.archived && d.can.start;
      d.can.archive = !nextTask.archived && app.can('task.update');
      d.can.restore = !!nextTask.archived && app.can('task.update');
    };
    const patchTask = (nextTask) => { applyTask(nextTask); commit(false); };
    let busy = false;
    const act = async (fn, okMsg, onOk) => {
      if (busy) return;
      busy = true;
      // Khóa các nút hành động trong lúc gửi để không bấm lặp.
      const btns = Array.from(root.querySelectorAll('.page-h .actions button'));
      btns.forEach((b) => { b.disabled = true; });
      try {
        const res = await fn();
        if (okMsg) toast(okMsg, 'ok');
        if (onOk && res && res.task) { onOk(res.task); return; }
        refresh();
      } catch (e) { toast(e.message, 'error'); refresh(); }
      finally { busy = false; btns.forEach((b) => { b.disabled = false; }); }
    };
    const onSubmitted = (r) => {
      if (!(r && r.update)) { refresh(); return; }
      d.updates = [r.update, ...d.updates.filter((x) => x.updateId !== r.update.updateId)];
      commit(false);
    };
    const onTaskChanged = (r) => { if (r && r.task) applyTask(r.task); commit(true); };
    const onReviewed = (ok, r) => {
      if (!(ok && r && r.update)) { refresh(); return; }
      d.updates = d.updates.map((x) => (x.updateId === r.update.updateId ? r.update : x));
      if (r.task) applyTask(r.task);
      commit(true);
    };

    let detailMailTimer = null, detailPollCount = 0;
    const stopDetailMailPoll = () => { if (detailMailTimer) { clearInterval(detailMailTimer); detailMailTimer = null; } };
    const mailBox = h('span', { class: 'muted' }, 'Đang kiểm tra…');
    const canRetryMail = app.me && (app.me.role.code === 'Admin' || app.can('task.update'));
    const isMailActive = (info) => !!(info && (info.status === 'PENDING' || info.status === 'PROCESSING' || info.status === 'DEFERRED'));
    const applyDetailMail = (info) => {
      d.mailStatus = info || null;
      mailBox.textContent = '';
      if (!info) { mailBox.textContent = 'Chưa có thư'; stopDetailMailPoll(); return; }
      mailBox.appendChild(mailStatusBadge(info));
      if (info.status === 'FAILED' && info.lastError) {
        mailBox.appendChild(h('span', { class: 'muted sm' }, ' · ' + info.lastError));
      }
      if (info.status === 'FAILED' && canRetryMail) {
        const retryBtn = h('button', {
          class: 'btn sm gap-l',
          onclick: async () => {
            retryBtn.disabled = true;
            try {
              await api.call('mail.retry', { msgId: info.msgId });
              toast('Đã đưa thư vào hàng đợi gửi lại', 'ok');
              refreshDetailMail(true);
            } catch (e) { toast(e.message || 'Không gửi lại được', 'error'); retryBtn.disabled = false; }
          }
        }, 'Gửi lại');
        mailBox.appendChild(retryBtn);
      }
      if (!isMailActive(info)) stopDetailMailPoll();
    };
    const refreshDetailMail = async (force = false) => {
      // Dừng khi màn hình đã vẽ lại (mailBox cũ bị gỡ) hoặc người dùng đã rời trang.
      if (!mailBox.isConnected) { stopDetailMailPoll(); return; }
      try {
        const r = await api.callCached('mail.status', { taskIds: [taskId] }, { ttl: 45000, force });
        applyDetailMail(r && r.items && r.items[taskId]);
      } catch (e) { mailBox.textContent = '—'; stopDetailMailPoll(); }
    };

    function renderDetail() {
      stopDetailMailPoll();
      const t = d.task, can = d.can;
      const buttons = [
        can.start && h('button', { class: 'btn primary', onclick: () => {
          patchTask({ ...t, status: 'in_progress' });
          act(() => api.call('task.start', { taskId }), 'Đã chuyển sang Đang thực hiện', patchTask);
        } }, 'Bắt đầu thực hiện'),
        can.submitProgress && h('button', { class: 'btn primary', onclick: () => submitProgress(t, onSubmitted) }, 'Gửi tiến độ'),
        can.edit && h('button', { class: 'btn', onclick: () => editTask(t, patchTask) }, 'Sửa'),
        can.transfer && h('button', { class: 'btn', onclick: () => transfer(t, onTaskChanged) }, 'Chuyển giao người chính'),
        can.edit && h('button', { class: 'btn', onclick: () => collaborator(t, onTaskChanged) }, 'Người phối hợp'),
        can.remind && h('button', { class: 'btn', onclick: () => remindTask(t, refresh) }, 'Nhắc việc'),
        can.archive && h('button', { class: 'btn', onclick: async () => { if (await confirmDialog('Lưu trữ công việc',
          'Công việc sẽ ẩn khỏi danh sách mặc định nhưng lịch sử vẫn được giữ.', 'Đồng ý')) act(() => api.call('task.archive', { taskId, archived: true }), 'Đã lưu trữ', patchTask); } }, 'Lưu trữ'),
        can.restore && h('button', { class: 'btn primary', onclick: () => restoreTask(t, onTaskChanged) }, 'Khôi phục')
      ].filter(Boolean);

      const custContact = d.customerContact || null;
      const canQuickUpdateCust = !!(custContact && custContact.phone === '0000000000' &&
        (app.can('customer.maintain') || d.assignments.some((a) => a.active && a.userId === (app.me && app.me.user && app.me.user.userId))));
      const quickUpdateCust = () => {
        const cust = custContact;
        formDialog({
          title: 'Bổ sung liên hệ khách hàng',
          submitLabel: 'Lưu thông tin',
          intro: `Khách hàng ${cust.name} (${cust.code}) đang dùng SĐT mặc định 0000000000. Vui lòng cập nhật thông tin thực tế.`,
          fields: [
            { name: 'phone', label: 'Số điện thoại thực tế', type: 'tel', required: true, maxlength: 20, inputmode: 'tel', placeholder: 'VD: 0912345678 hoặc 0243...' },
            { name: 'email', label: 'Email khách hàng', type: 'email', maxlength: 254, value: cust.email || '' },
            cust.type === 'business' && { name: 'taxCode', label: 'Mã số thuế (MST)', type: 'text', maxlength: 20, value: cust.taxCode || '' }
          ].filter(Boolean),
          onSubmit: async (v, { requestId }) => {
            const r = await api.call('customer.quickUpdateContact', {
              customerId: cust.customerId,
              phone: v.phone,
              email: v.email || '',
              ...(cust.type === 'business' ? { taxCode: v.taxCode || '' } : {})
            }, { requestId });
            toast('Đã cập nhật SĐT/Email/MST khách hàng', 'ok');
            if (!(r && r.customer && r.customer.phone === '0000000000')) d.customerContact = null;
            commit(false);
          }
        });
      };

      const meta = (k, v) => h('div', { class: 'meta' }, h('dt', null, k), h('dd', null, v));
      setTimeout(() => {
        detailPollCount = 0;
        if (d.mailStatus !== undefined) applyDetailMail(d.mailStatus);
        else refreshDetailMail(false);
        if (d.mailStatus === undefined || isMailActive(d.mailStatus)) {
          detailMailTimer = setInterval(() => {
            if (!document.hidden) {
              if (++detailPollCount > MAIL_POLL_MAX) { stopDetailMailPoll(); return; }
              refreshDetailMail(true);
            }
          }, MAIL_POLL_MS);
        }
      }, 0);
      return h('div', null,
        h('a', { class: 'back', href: '#/tasks' }, '‹ Danh sách công việc'),
        h('div', { class: 'page-h' }, h('div', null, h('div', { class: 'muted' }, t.taskCode), h('h1', null, t.title)), h('div', { class: 'actions' }, buttons)),
        t.archived && h('div', { class: 'notice' }, 'Công việc này đã được lưu trữ.'),
        t.status === 'completed' && h('div', { class: 'notice ok' }, 'Đã hoàn thành lúc ' + fmtDateTime(t.completedAt) + '. Đây là trạng thái cuối, không thể mở lại.'),
        canQuickUpdateCust && h('div', { class: 'notice' },
          'Khách hàng đang dùng SĐT mặc định 0000000000. ',
          h('button', { class: 'btn sm primary gap-l', onclick: quickUpdateCust }, 'Bổ sung SĐT/Email/MST')),
        h('div', { class: 'grid2' },
          h('div', { class: 'card' }, h('h3', null, 'Thông tin'),
            h('dl', { class: 'metas' },
              meta('Trạng thái', statusBadge(t.status)), meta('Ưu tiên', priorityBadge(t.priority)),
              meta('Hạn xử lý', h('span', { class: t.overdue ? 'late' : '' }, fmtDate(t.dueAt) + (t.overdue ? ' · quá hạn' : ''))),
              meta('Khách hàng', t.customer ? (app.can('customer.view') ? h('a', { href: '#/customers/' + t.customer.customerId }, `${t.customer.name} (${t.customer.code})`) : t.customer.name) : '—'),
              meta('Người tạo', t.createdBy.name), meta('Tạo lúc', fmtDateTime(t.createdAt)),
              meta('Thông báo email', mailBox)),
            t.description && h('p', { class: 'desc' }, t.description),
            h('h4', null, 'Tiến độ đã được duyệt'), progressBar(t.approvedProgress)),
          h('div', { class: 'card' }, h('h3', null, 'Phân công'),
            h('ul', { class: 'plain' }, d.assignments.map((a) => h('li', { class: a.active ? '' : 'muted' },
              a.name + ' — ' + lbl(L.assign, a.role) + (a.active ? '' : ' (đã gỡ)') + ' · từ ' + fmtDateTime(a.assignedAt)))))),
        h('div', { class: 'card' }, h('h3', null, 'Lịch sử tiến độ'),
          d.updates.length ? h('ol', { class: 'timeline' }, d.updates.map((u) => updateItem(app, u, onReviewed)))
            : emptyState('Chưa có báo cáo tiến độ.', can.submitProgress ? 'Bấm "Gửi tiến độ" để báo cáo kết quả.' : null)));
    }
    return renderDetail();
  }, { loading: { variant: 'cards', rows: 3 } });

  function submitProgress(t, onDone) {
    formDialog({
      title: 'Gửi báo cáo tiến độ', submitLabel: 'Gửi báo cáo', draftKey: 'progress_' + t.taskId,
      intro: 'Tiến độ là phần trăm lũy kế (0–100). Báo cáo sau khi gửi không thể sửa; cần bổ sung thì gửi báo cáo mới.',
      fields: [
        { name: 'progressPct', label: 'Tiến độ lũy kế', type: 'range', min: 0, max: 100, step: 1, value: t.approvedProgress, required: true },
        { name: 'narrative', label: 'Diễn giải kết quả', type: 'textarea', required: true, maxlength: 2000 }
      ],
      onSubmit: async (v, { requestId }) => { const r = await api.call('progress.submit', { taskId: t.taskId, progressPct: Number(v.progressPct), narrative: v.narrative }, { requestId }); toast('Đã gửi báo cáo, chờ KSV duyệt', 'ok'); onDone(r); }
    });
  }

  function editTask(t, onPatched) {
    formDialog({
      title: 'Sửa công việc', draftKey: 'task_edit_' + t.taskId,
      fields: [
        { name: 'title', label: 'Tiêu đề', type: 'text', required: true, value: t.title, maxlength: 200 },
        { name: 'description', label: 'Mô tả', type: 'textarea', value: t.description, maxlength: 2000 },
        { name: 'priority', label: 'Mức ưu tiên', type: 'select', value: t.priority, options: mapOptions(L.priority) },
        { name: 'dueAt', label: 'Hạn xử lý', type: 'date', required: true, value: t.dueAt },
        { name: 'status', label: 'Trạng thái', type: 'select', value: t.status, hint: 'Trạng thái "Đã hoàn thành" chỉ được đặt tự động khi duyệt tiến độ 100%.',
          options: opts([['not_started', 'Chưa làm'], ['in_progress', 'Đang thực hiện']].map(([k, v]) => ({ k, v })), 'k', 'v') }
      ],
      onSubmit: async (v, { requestId }) => { const r = await api.call('task.update', { taskId: t.taskId, expectedUpdatedAt: t.updatedAt, title: v.title, description: v.description, priority: v.priority, dueAt: v.dueAt, status: v.status }, { requestId }); toast('Đã lưu', 'ok'); onPatched(r.task); }
    });
  }

  async function pickUsers(params = {}) { return (await api.callCached('user.options', params, { ttl: 300000 })).items; }

  function remindTask(t, onDone) {
    formDialog({
      title: 'Nhắc việc / Cảnh báo tiến độ', submitLabel: 'Gửi nhắc việc',
      intro: `Gửi thông báo nhắc việc tới CBTD phụ trách và người phối hợp cho ${t.taskCode}.`,
      fields: [{ name: 'note', label: 'Nội dung nhắc nhở (tùy chọn)', type: 'textarea', maxlength: 500 }],
      onSubmit: async (v, { requestId }) => {
        const r = await api.call('task.remind', { taskId: t.taskId, note: v.note }, { requestId });
        const smsTxt = r.smsSent ? `, ${r.smsSent} SMS` : '';
        toast(`Đã nhắc việc (${r.notified || 0} thông báo app, ${r.emailsSent || 0} email${smsTxt})`, 'ok');
        if (r.emailWarning) toast(r.emailWarning, 'info');
        onDone(r);
      }
    });
  }

  async function transfer(t, onDone) {
    const primaryId = t.primary && t.primary.userId;
    const users = (await pickUsers({ primaryUserId: primaryId || '' })).filter((u) => !primaryId || u.userId !== primaryId);
    formDialog({
      title: 'Chuyển giao người phụ trách chính', submitLabel: 'Chuyển giao',
      intro: 'Chỉ chuyển giao cho KSV hoặc CBTD trong cùng đơn vị. Nếu người đó đang phối hợp, họ sẽ chuyển thành người chính.',
      fields: [{ name: 'newPrimaryUserId', label: 'Cán bộ nhận việc', type: 'select', required: true, options: opts(users, 'userId', userLabel, '— Chọn cán bộ —') }],
      onSubmit: async (v, { requestId }) => { const r = await api.call('task.transfer', { taskId: t.taskId, newPrimaryUserId: v.newPrimaryUserId }, { requestId }); toast('Đã chuyển giao', 'ok'); if (r.emailWarning) toast(r.emailWarning, 'info'); onDone(r); }
    });
  }

  async function collaborator(t, onDone) {
    const primaryId = t.primary && t.primary.userId;
    const users = (await pickUsers({ mode: 'collaborator', primaryUserId: primaryId || '' })).filter((u) => !primaryId || u.userId !== primaryId);
    formDialog({
      title: 'Người phối hợp',
      intro: 'Danh sách gồm KSV/CBTD cùng đơn vị và toàn bộ cán bộ Thẩm Định.',
      fields: [{ name: 'userId', label: 'Cán bộ phối hợp', type: 'select', value: t.collaborator ? t.collaborator.userId : '', options: opts(users, 'userId', userLabel, '— Không có —') }],
      onSubmit: async (v, { requestId }) => { const r = await api.call('task.setCollaborator', { taskId: t.taskId, userId: v.userId || null }, { requestId }); toast('Đã cập nhật', 'ok'); if (r.emailWarning) toast(r.emailWarning, 'info'); onDone(r); }
    });
  }

  async function restoreTask(t, onDone) {
    const primaryId = t.primary && t.primary.userId;
    const [users, collabs] = await Promise.all([
      pickUsers({}),
      pickUsers({ mode: 'collaborator', primaryUserId: primaryId || '' })
    ]);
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
        onDone(res);
      }
    });
  }
}
