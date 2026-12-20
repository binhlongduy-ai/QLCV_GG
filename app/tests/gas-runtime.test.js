'use strict';
/**
 * Kiểm thử đường chạy Apps Script thật (Env_Gas + Driver Sheets + Setup + xác minh Google ID token)
 * bằng bộ giả lập SpreadsheetApp/PropertiesService/UrlFetchApp... Không cần mạng hay tài khoản Google.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SRC = path.join(__dirname, '..', 'backend', 'src');

const { fakeGoogle } = require('./fake-gas');

function boot(opts) {
  const f = fakeGoogle(opts);
  const ctx = vm.createContext(f.g);
  fs.readdirSync(SRC).filter((x) => x.endsWith('.js')).sort()
    .forEach((x) => vm.runInContext(fs.readFileSync(path.join(SRC, x), 'utf8'), ctx, { filename: x }));
  const Q = vm.runInContext('QLCV', ctx);
  Q.Env.allowOpaqueTokens = true;   // kiểm thử dùng token dạng tên ngắn
  const post = (body) => JSON.parse(Q.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const goodToken = (name, email, extra = {}) => {
    f.tokens[name] = { aud: f.props.GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', email, email_verified: 'true',
      exp: String(Math.floor(Date.now() / 1000) + 3600), ...extra };
    return name;
  };
  return { Q, ctx, f, post, goodToken, run: (code) => vm.runInContext(code, ctx) };
}

test('Môi trường Apps Script được nhận diện; lõi bộ nhớ không chen vào', () => {
  const b = boot();
  assert.equal(b.Q.Env.runtime, 'gas');
  assert.equal(b.Q.Env.allowDemoTokens, false);
  assert.equal(b.Q.Dev, undefined);
  assert.equal(JSON.parse(b.Q.doGet().text).data.status, 'ok');
});

test('bootstrapDatabase tạo 10 tab đúng tiêu đề, định dạng văn bản, nạp tham chiếu và Admin đầu tiên', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  assert.deepEqual(Object.keys(b.f.sheets).sort(), Array.from(b.Q.Schema.names).sort());
  for (const t of b.Q.Schema.names) {
    assert.deepEqual(JSON.parse(JSON.stringify(b.f.sheets[t].rows[0])), JSON.parse(JSON.stringify(b.Q.Schema.cols(t))), t);
    assert.ok(b.f.sheets[t].formats > 0 && b.f.sheets[t].frozen === 1, t);
  }
  assert.equal(b.f.sheets.Roles.rows.length - 1, 4);
  assert.equal(b.f.sheets.Permissions.rows.length - 1, 16);
  assert.equal(b.f.sheets.Users.rows[1][1], 'boss@bank.vn');
  b.run('bootstrapDatabase()');                                    // chạy lại không nhân đôi dữ liệu
  assert.equal(b.f.sheets.Roles.rows.length - 1, 4);
  assert.equal(b.f.sheets.Users.rows.length - 1, 1);
});

test('Sai tiêu đề tab bị phát hiện thay vì ghi nhầm cột', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  b.f.sheets.Tasks.rows[0][3] = 'tieu_de';
  const r = b.post({ action: 'task.list', idToken: b.goodToken('t1', 'boss@bank.vn') });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'INTERNAL');
  assert.doesNotMatch(JSON.stringify(r), /at \w+.*\.js/, 'không lộ stack trace');
});

test('Xác minh Google ID token: aud, iss, email_verified, exp, hd; cache; tài khoản chưa cấp quyền', () => {
  const b = boot({ props: { ALLOWED_DOMAIN: 'bank.vn' } });
  b.run('bootstrapDatabase()');
  const me = (tok) => b.post({ action: 'auth.me', idToken: tok });

  const ok = me(b.goodToken('ok1', 'boss@bank.vn', { hd: 'bank.vn' }));
  assert.equal(ok.ok, true); assert.equal(ok.data.role.code, 'Admin');
  const n = b.f.fetches();
  assert.equal(me('ok1').ok, true); assert.equal(b.f.fetches(), n, 'lần 2 dùng cache, không gọi Google');

  assert.equal(me('khong-ton-tai').error.code, 'UNAUTHENTICATED');
  assert.equal(me(b.goodToken('aud', 'boss@bank.vn', { hd: 'bank.vn', aud: 'app-khac' })).error.code, 'UNAUTHENTICATED');
  assert.equal(me(b.goodToken('iss', 'boss@bank.vn', { hd: 'bank.vn', iss: 'https://evil.example' })).error.code, 'UNAUTHENTICATED');
  assert.equal(me(b.goodToken('unv', 'boss@bank.vn', { hd: 'bank.vn', email_verified: 'false' })).error.code, 'UNAUTHENTICATED');
  assert.equal(me(b.goodToken('exp', 'boss@bank.vn', { hd: 'bank.vn', exp: String(Math.floor(Date.now() / 1000) - 5) })).error.code, 'UNAUTHENTICATED');
  assert.equal(me(b.goodToken('hd', 'boss@bank.vn', { hd: 'gmail.com' })).error.code, 'FORBIDDEN');
  assert.equal(me(b.goodToken('nouser', 'ai-do@bank.vn', { hd: 'bank.vn' })).error.code, 'FORBIDDEN');
  assert.equal(me('demo:boss@bank.vn').error.code, 'UNAUTHENTICATED', 'token demo không được chấp nhận trên Apps Script');
  assert.equal(me(undefined).error.code, 'UNAUTHENTICATED');
});

test('Luồng nghiệp vụ end-to-end trên Sheets giả lập: ghi đúng dòng, chỉ-ghi-thêm, cập nhật tại chỗ', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  const admin = b.goodToken('adm', 'boss@bank.vn'); let n = 0;
  const call = (tok, action, params) => b.post({ action, idToken: tok, params, requestId: 'req-e2e-' + String(++n).padStart(4, '0') });

  const rolesById = {}; b.f.sheets.Roles.rows.slice(1).forEach((r) => { rolesById[r[1]] = r[0]; });
  const mk = (email, code, role) => call(admin, 'user.create', { email, employeeCode: code, fullName: code, orgUnit: 'DV1', roleId: rolesById[role] });
  assert.equal(mk('ksv@bank.vn', 'KSV1', 'KSV').ok, true);
  const cb = mk('cb@bank.vn', 'CB1', 'CBTD'); assert.equal(cb.ok, true);
  const ksv = b.goodToken('ksv', 'ksv@bank.vn'), cbt = b.goodToken('cb', 'cb@bank.vn');

  const cust = call(ksv, 'customer.create', { name: 'Công ty Thử nghiệm', type: 'business', phone: '0900000000', companyRepresentative: 'Đại diện' });
  assert.equal(cust.ok, true, JSON.stringify(cust.error));
  const due = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const task = call(ksv, 'task.create', { customerId: cust.data.customer.customerId, title: 'Việc thật', dueAt: due, primaryUserId: cb.data.user.userId });
  assert.equal(task.ok, true, JSON.stringify(task.error));
  const taskId = task.data.task.taskId;

  const sub = call(cbt, 'progress.submit', { taskId, progressPct: 100, narrative: 'hoàn tất công việc' });
  assert.equal(sub.ok, true, JSON.stringify(sub.error));
  const rev = call(ksv, 'progress.review', { updateId: sub.data.update.updateId, decision: 'approve' });
  assert.equal(rev.ok, true, JSON.stringify(rev.error));
  assert.equal(rev.data.task.status, 'completed');

  // Trạng thái trên "sổ": hoàn thành, một dòng TaskUpdates được cập nhật tại chỗ (không nhân đôi)
  const t = b.f.sheets.Tasks.rows; assert.equal(t.length, 2); assert.equal(t[1][5], 'completed'); assert.ok(t[1][9]);
  assert.equal(b.f.sheets.TaskUpdates.rows.length, 2);
  assert.equal(b.f.sheets.TaskUpdates.rows[1][7], 'approved');
  assert.equal(b.f.sheets.TaskAssignees.rows[1][6], 'TRUE');          // bool lưu dạng TRUE/FALSE
  assert.equal(b.f.sheets.TaskUpdates.rows[1][2], 100);                // số nguyên
  const audit = b.f.sheets.AuditLogs.rows.slice(1).map((r) => r[3]);
  for (const a of ['user.create', 'customer.create', 'task.create', 'progress.submit', 'progress.approve', 'task.auto_complete']) assert.ok(audit.includes(a), a);
  assert.equal(audit.includes('task.assign'), false, 'task.assign không còn ghi trùng AuditLogs');

  assert.equal(b.run('checkIntegrity().ok'), true);
  assert.equal(call(admin, 'admin.restore').error.code, 'NOT_ENABLED');
});

test('Khóa bận trả BUSY; lỗi không lường trước trả INTERNAL kèm mã tham chiếu, không lộ stack', () => {
  const b = boot({ lockBusy: true });
  b.run('bootstrapDatabase()');
  const adm = b.goodToken('adm', 'boss@bank.vn');
  const r = b.post({ action: 'user.create', idToken: adm, params: {}, requestId: 'req-busy-0001' });
  assert.equal(r.error.code, 'BUSY');

  const b2 = boot();
  const raw = JSON.parse(b2.Q.doPost({ postData: { contents: '{không phải json' } }).text);
  assert.equal(raw.error.code, 'VALIDATION');
  assert.equal(JSON.parse(b2.Q.doPost({ postData: { contents: 'x'.repeat(70000) } }).text).error.code, 'VALIDATION');
});

test('seedDemoData bị chặn khi thiếu ALLOW_SEED hoặc đã có dữ liệu', () => {
  const b = boot();
  assert.throws(() => b.run('seedDemoData()'), /ALLOW_SEED/);
  const c = boot({ props: { ALLOW_SEED: 'true' } });
  c.run('QLCV.Config.LOCK_TEST_TOOLS = false; seedDemoData()');
  assert.equal(c.f.sheets.Tasks.rows.length - 1, 4);
  assert.equal(c.f.sheets.Users.rows[1][1], 'boss@bank.vn');       // Admin mẫu đổi sang email người cài đặt
  assert.throws(() => c.run('seedDemoData()'), /đã có dữ liệu/);
  assert.equal(c.run('checkIntegrity().ok'), true);
});

test('tối ưu đọc Sheets (cache đọc-qua theo bảng) + tiền kiểm JWT + app.bootstrap + meta.unread', () => {
  const b = boot({ props: { ALLOW_SEED: 'true' } });
  b.run('QLCV.Config.LOCK_TEST_TOOLS = false; seedDemoData()');
  const cb = b.goodToken('cb1', 'cbtd01@example.com');
  const adm = b.goodToken('adm1', 'boss@bank.vn');

  // 1) app.bootstrap trả hồ sơ + danh sách việc đầu tiên trong 1 request, kèm meta.unread
  const bootCb = b.post({ action: 'app.bootstrap', idToken: cb });
  assert.equal(bootCb.ok, true);
  assert.equal(bootCb.data.me.startView, 'tasks');
  assert.ok(Array.isArray(bootCb.data.initial.tasks.items) && bootCb.data.initial.tasks.items.length > 0);
  assert.equal(typeof bootCb.meta.unread, 'number');

  // 2) Đọc lần 2 trúng CacheService bảng -> 0 lời gọi Sheets
  const r2 = b.post({ action: 'task.list', idToken: cb, params: { page: 1, pageSize: 20 } });
  assert.equal(r2.ok, true);
  assert.equal(r2.meta.sheetCalls, 0, 'task.list lần 2 phải đọc 0 lần từ Sheets');
  assert.ok(r2.meta.sheetCacheHits > 0);

  // 3) Ghi qua task.create tự tăng ver:Tasks -> lần đọc kế thấy ngay việc mới
  const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const created = b.post({ action: 'task.create', idToken: cb, params: { customerId: 'CUS-001', title: 'Việc kiểm cache', dueAt: due }, requestId: 'req-cache-0001' });
  assert.equal(created.ok, true, JSON.stringify(created.error));
  const r3 = b.post({ action: 'task.list', idToken: cb, params: { page: 1, pageSize: 20 } });
  assert.ok(r3.data.items.some((t) => t.title === 'Việc kiểm cache'), 'sau ghi phải thấy ngay dữ liệu mới');

  // 4) Tiền kiểm JWT ngoại tuyến (expired / sai aud) không tốn UrlFetch, token sai lặp lại dùng cache âm
  const f0 = b.f.fetches();
  const expPayload = Buffer.from(JSON.stringify({
    aud: b.f.props.GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', email: 'boss@bank.vn',
    email_verified: true, exp: Math.floor(Date.now() / 1000) - 60
  })).toString('base64url');
  const expiredJwt = 'eyJhbGciOiJSUzI1NiJ9.' + expPayload + '.sig';
  assert.equal(b.post({ action: 'auth.me', idToken: expiredJwt }).error.code, 'UNAUTHENTICATED');
  assert.equal(b.f.fetches(), f0, 'JWT hết hạn bị chặn ngoại tuyến, 0 UrlFetch');

  assert.equal(b.post({ action: 'auth.me', idToken: 'bad-opaque-1' }).error.code, 'UNAUTHENTICATED');
  const f1 = b.f.fetches();
  assert.equal(b.post({ action: 'auth.me', idToken: 'bad-opaque-1' }).error.code, 'UNAUTHENTICATED');
  assert.equal(b.f.fetches(), f1, 'token sai lặp lại dùng cache âm, không gọi lại UrlFetch');

  // Admin bootstrap không quét admin.integrity
  const bootAdm = b.post({ action: 'app.bootstrap', idToken: adm });
  assert.equal(bootAdm.data.me.startView, 'admin');
  assert.ok(bootAdm.data.initial.adminUsers.counts.active > 0);

  // K-07: Thiếu BACKUP_FOLDER_ID thì từ chối sao lưu vào gốc Drive
  const bakErr = b.post({ action: 'admin.backup', idToken: adm, requestId: 'req-bak-missing-01' });
  assert.equal(bakErr.ok, false);
  assert.equal(bakErr.error.code, 'INTERNAL');

  // K-08: Thiếu GOOGLE_CLIENT_ID thì báo lỗi cấu hình thật INTERNAL
  const bNoCid = boot({ props: { GOOGLE_CLIENT_ID: '' } });
  const cidErr = bNoCid.post({ action: 'auth.me', idToken: 'opaque-token' });
  assert.equal(cidErr.ok, false);
  assert.equal(cidErr.error.code, 'INTERNAL');

  // K-10: readTail ưu tiên CacheService khi AuditLogs đã vào cache (0 lời gọi Sheets)
  const a1 = b.post({ action: 'audit.list', idToken: adm, params: { page: 1, pageSize: 20 } });
  assert.equal(a1.ok, true);
  // Nạp AuditLogs vào CacheService thông qua task.create rồi đọc audit.list lần 2
  b.post({ action: 'task.create', idToken: cb, params: { customerId: 'CUS-001', title: 'Kiểm tail cache', dueAt: due }, requestId: 'req-tail-0001' });
  const a2 = b.post({ action: 'audit.list', idToken: adm, params: { page: 1, pageSize: 20 } });
  assert.equal(a2.ok, true);
  assert.ok(a2.data.items.length > 0);
  const a3 = b.post({ action: 'audit.list', idToken: adm, params: { page: 1, pageSize: 20 } });
  assert.equal(a3.ok, true);
  assert.equal(a3.meta.sheetCalls, 0, 'audit.list trang 1 trúng CacheService phải tốn 0 lời gọi Sheets');
});

test('Env.flush() chạy bên trong khóa và installTriggers() tạo đủ trigger không trùng', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  const adm = b.goodToken('adm', 'boss@bank.vn');

  // 1. Theo dõi thứ tự Env.flush() so với Env.lock()
  const events = [];
  const origLock = b.Q.Env.lock;
  const origFlush = b.Q.Env.flush;
  b.Q.Env.lock = (fn) => {
    events.push('lock_enter');
    try { return origLock(fn); } finally { events.push('lock_exit'); }
  };
  b.Q.Env.flush = () => {
    events.push('flush');
    return origFlush();
  };
  const r = b.post({ action: 'customer.create', idToken: adm, params: { name: 'KH Test Lock', type: 'personal', phone: '0911222333' }, requestId: 'req-lock-flush-01' });
  assert.equal(r.ok, true);
  assert.deepEqual(events, ['lock_enter', 'flush', 'lock_exit'], 'Env.flush() phải chạy bên trong Env.lock()');

  // 2. installTriggers() tạo đủ 10 trigger (gồm checkInactiveUsers 07:30, purgeNotifications 04:10, dailyHealth & cleanupSentGmail) và chạy lại không nhân đôi
  b.run('installTriggers()');
  b.run('installTriggers()');
  const fns = b.f.triggers.map((t) => t.getHandlerFunction()).sort();
  assert.deepEqual(fns, ['archiveOldLogs', 'buildDigest', 'checkInactiveUsers', 'cleanupSentGmail', 'dailyBackup', 'dailyHealth', 'dailyLogCleanup', 'dispatchMail', 'keepWarm', 'purgeNotifications']);

  // 3. Khóa TRIGGER_OWNER_EMAIL: tài khoản khác bị cảnh báo và chặn khi gọi installTriggers()
  b.f.props.TRIGGER_OWNER_EMAIL = 'trigger-owner@example.com';
  b.ctx.Session = {
    getEffectiveUser: () => ({ getEmail: () => 'other@example.com' }),
    getActiveUser: () => ({ getEmail: () => 'other@example.com' })
  };
  assert.throws(() => b.run('installTriggers()'), /trigger-owner@example\.com/);
  b.ctx.Session = {
    getEffectiveUser: () => ({ getEmail: () => 'trigger-owner@example.com' }),
    getActiveUser: () => ({ getEmail: () => 'trigger-owner@example.com' })
  };
  b.run('installTriggers()');
});

test('Tối ưu DB Sheets: cắt ô/cột thừa, cảnh báo công thức và lưu trữ công việc đã đóng kèm bảng con', () => {
  const b = boot();
  b.run('bootstrapDatabase()');

  // 1. ensureTabs cắt cột đúng cols.length, cắt hàng trống thừa (pad 20) và xóa conditional formatting
  const shTasks = b.f.sheets.Tasks;
  assert.equal(shTasks.getMaxColumns(), b.Q.Schema.cols('Tasks').length);
  assert.ok(shTasks.getMaxRows() <= 25, 'hàng trống thừa phải được cắt bỏ');
  assert.equal(shTasks.getConditionalFormatRulesCount(), 0);

  // Phát hiện công thức / IMPORTRANGE khi chạy trimAllSheets()
  b.f.sheets.Customers.rows[1] = b.Q.Schema.cols('Customers').map(() => '');
  b.f.sheets.Customers.rows[1][0] = 'CUS-999';
  b.f.sheets.Customers.rows[1][2] = '=IMPORTRANGE("id","A1")';
  const trimRes = b.run('trimAllSheets()');
  assert.equal(trimRes.warnings.length, 1);
  assert.match(trimRes.warnings[0], /Customers/);
  b.f.sheets.Customers.rows.splice(1, 1);

  // 2. archiveOldLogs() chuyển công việc đã đóng > 90 ngày kèm TaskAssignees & TaskUpdates sang Archive_*
  const adm = b.goodToken('adm', 'boss@bank.vn');
  const roleCb = b.f.sheets.Roles.rows.slice(1).find((r) => r[1] === 'CBTD')[0];
  const cbUser = b.post({ action: 'user.create', idToken: adm, params: { email: 'cb-arc@bank.vn', employeeCode: 'CB-ARC', fullName: 'CB Archive', orgUnit: 'KHCN', roleId: roleCb }, requestId: 'req-arc-u1' });
  assert.equal(cbUser.ok, true, JSON.stringify(cbUser.error));
  const cust = b.post({ action: 'customer.create', idToken: adm, params: { name: 'KH Archive', type: 'personal', phone: '0901234567' }, requestId: 'req-arc-c1' });
  assert.equal(cust.ok, true, JSON.stringify(cust.error));
  const due = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const tOld = b.post({ action: 'task.create', idToken: adm, params: { customerId: cust.data.customer.customerId, title: 'Việc cũ đã đóng', dueAt: due, primaryUserId: cbUser.data.user.userId }, requestId: 'req-arc-t1' });
  assert.equal(tOld.ok, true, JSON.stringify(tOld.error));
  const tOpen = b.post({ action: 'task.create', idToken: adm, params: { customerId: cust.data.customer.customerId, title: 'Việc đang mở', dueAt: due, primaryUserId: cbUser.data.user.userId }, requestId: 'req-arc-t2' });
  assert.equal(tOpen.ok, true, JSON.stringify(tOpen.error));

  // Giả lập việc tOld đã hoàn thành cách đây 120 ngày trực tiếp trên sheet Tasks
  const tCols = b.Q.Schema.cols('Tasks');
  const oldRow = b.f.sheets.Tasks.rows.find((r) => r[0] === tOld.data.task.taskId);
  oldRow[tCols.indexOf('status')] = 'completed';
  const pastIso = new Date(Date.now() - 120 * 86400000).toISOString();
  oldRow[tCols.indexOf('completed_at')] = pastIso;
  oldRow[tCols.indexOf('updated_at')] = pastIso;

  const moved = b.run('archiveOldLogs()');
  assert.equal(moved.Tasks, 1);
  assert.equal(moved.TaskAssignees, 1);
  assert.equal(b.f.sheets.Tasks.getLastRow(), 2, 'chỉ còn tiêu đề + 1 việc đang mở');
  assert.equal(b.f.sheets.Archive_Tasks.getLastRow(), 2);
  assert.equal(b.f.sheets.Archive_TaskAssignees.getLastRow(), 2);
  assert.equal(b.run('checkIntegrity().ok'), true, 'toàn vẹn dữ liệu vẫn đạt sau khi lưu trữ công việc đã đóng');
});

test('Mặc định production: token không phải JWT bị từ chối ngoại tuyến, 0 UrlFetch', () => {
  const b = boot();
  b.Q.Setup.bootstrapDatabase();
  b.Q.Env.allowOpaqueTokens = false;
  const n = b.f.fetches();
  for (let i = 0; i < 30; i++) assert.equal(b.post({ action: 'auth.me', idToken: 'rac-' + i }).error.code, 'UNAUTHENTICATED');
  assert.equal(b.f.fetches(), n);
});

test('JWT giả đúng dạng: số lần gọi tokeninfo bị chặn ở AUTH_FAIL_PER_MIN mỗi phút', () => {
  const b = boot();
  b.Q.Setup.bootstrapDatabase();
  b.Q.Env.allowOpaqueTokens = false;
  const fixed = new Date('2026-10-13T12:00:00Z');
  b.Q.Env.now = () => fixed;
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged = (i) => enc({ alg: 'RS256' }) + '.' + enc({ aud: b.f.props.GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com',
    exp: Math.floor(fixed.getTime() / 1000) + 600, n: i }) + '.chuky';
  const n = b.f.fetches();
  const codes = [];
  for (let i = 0; i < 25; i++) codes.push(b.post({ action: 'auth.me', idToken: forged(i) }).error.code);
  assert.equal(b.f.fetches() - n, b.Q.Config.AUTH_FAIL_PER_MIN);
  assert.equal(codes[24], 'TOO_MANY_REQUESTS');
});

test('dailyLogCleanup: xuất CSV lên Drive rồi xóa AuditLogs > 30 ngày & giữ 5 LoginLogs gần nhất/user', () => {
  const b = boot();
  b.Q.Setup.bootstrapDatabase();
  const fixedNow = new Date('2026-12-12T18:00:00Z'); // 01:00 VN ngày 13/12
  b.Q.Env.now = () => fixedNow;

  // Chèn AuditLogs: 1 dòng cũ (>30 ngày) và 1 dòng mới (<30 ngày)
  b.Q.Repo.audit.insert({ audit_id: 'AUD-OLD', actor_user_id: 'USR-001', actor_email_snapshot: 'a@b.vn', action: 'task.create', entity_type: 'Task', entity_id: 'TSK-1', request_or_event_key: 'k1', created_at: '2026-10-01T00:00:00Z' });
  b.Q.Repo.audit.insert({ audit_id: 'AUD-NEW', actor_user_id: 'USR-001', actor_email_snapshot: 'a@b.vn', action: 'task.create', entity_type: 'Task', entity_id: 'TSK-2', request_or_event_key: 'k2', created_at: '2026-12-10T00:00:00Z' });

  // Chèn 7 LoginLogs cho USR-001 -> phải giữ 5 bản mới nhất, xuất CSV 2 bản cũ nhất
  for (let i = 1; i <= 7; i++) {
    b.Q.Repo.loginLogs.insert({ login_id: 'LGN-00' + i, user_id: 'USR-001', email: 'boss@bank.vn', full_name: 'Admin', role_code: 'Admin', status: 'success', source: 'web', request_key: 'rk-' + i, created_at: '2026-12-0' + i + 'T08:00:00Z' });
  }
  b.Q.Env.flush();

  // Nếu thiếu BACKUP_FOLDER_ID -> AuditLogs giữ nguyên (không xóa nếu chưa xuất CSV), còn LoginLogs vẫn cắt trực tiếp về 5 dòng/user
  const skipRes = b.Q.Setup.dailyLogCleanup();
  assert.equal(skipRes.audit.skipped, 'missing_backup_folder');
  assert.equal(b.f.sheets.AuditLogs.rows.length - 1, 2);
  assert.equal(skipRes.login.removed, 2);
  assert.equal(skipRes.login.kept, 5);
  assert.equal(b.f.sheets.LoginLogs.rows.slice(1).filter((r) => r[0]).length, 5);

  // Khi Drive ghi CSV thành công -> xuất AuditLogs cũ lên Drive rồi xóa; LoginLogs đã giữ đúng 5 bản mới nhất
  const files = {};
  const okRes = b.Q.Setup.dailyLogCleanup({ driveWriter: (name, csv) => { files[name] = csv; } });
  assert.equal(okRes.audit.exported, 1);
  assert.equal(okRes.audit.kept, 1);
  assert.equal(okRes.login.exported, 0);
  assert.equal(okRes.login.kept, 5);
  assert.ok(files['QLCV_AuditLogs_Archive_2026-12-13.csv'].includes('AUD-OLD'));
  assert.equal(files['QLCV_LoginLogs_Archive_2026-12-13.csv'], undefined);
  assert.equal(b.f.sheets.AuditLogs.rows.slice(1).filter((r) => r[0]).length, 1);
  assert.equal(b.f.sheets.LoginLogs.rows.slice(1).filter((r) => r[0]).length, 5);
});

test('Tối ưu AuditLogs (nextIdTail + appendOnly không đọc cả bảng) và login.record (noLock bỏ qua ScriptLock)', () => {
  const opts = { lockBusy: false };
  const b = boot(opts);
  b.Q.Setup.bootstrapDatabase();
  const admTok = b.goodToken('adm-nolock', 'boss@bank.vn');

  // Chèn sẵn 2 dòng AuditLogs (AUD-041, AUD-042) và đặt AUDIT_DEDUP_WINDOW = 1 để mô phỏng bảng lớn (> cửa sổ dedup)
  b.Q.Config.AUDIT_DEDUP_WINDOW = 1;
  b.Q.Repo.audit.insert({
    audit_id: 'AUD-041', actor_user_id: 'USR-001', actor_email_snapshot: 'boss@bank.vn',
    action: 'task.create', entity_type: 'Task', entity_id: 'TSK-0', request_or_event_key: 'rk-41',
    created_at: '2026-12-12T00:59:00Z',
  });
  b.Q.Repo.audit.insert({
    audit_id: 'AUD-042', actor_user_id: 'USR-001', actor_email_snapshot: 'boss@bank.vn',
    action: 'task.create', entity_type: 'Task', entity_id: 'TSK-1', request_or_event_key: 'rk-42',
    created_at: '2026-12-12T01:00:00Z',
  });
  b.Q.Env.flush();
  b.Q.Store.reset();

  // Theo dõi AuditLogs.getRange -> không được phép đọc toàn bảng (r===1 && nr>1) khi ghi log mới
  const shAudit = b.f.sheets.AuditLogs;
  const origGetRange = shAudit.getRange;
  let auditFullReads = 0;
  shAudit.getRange = (r, c, nr = 1, nc = 1) => {
    if (r === 1 && nr > 1) auditFullReads++;
    return origGetRange(r, c, nr, nc);
  };
  const entry = b.Q.Audit.log({ user: { user_id: 'USR-001', email: 'boss@bank.vn' } }, 'task.create', 'Task', 'TSK-2', 'rk-43');
  b.Q.Env.flush();
  assert.equal(auditFullReads, 0, 'Q.Audit.log không được đọc toàn bảng AuditLogs');
  assert.equal(entry.audit_id, 'AUD-043', 'nextIdTail phải nối tiếp AUD-042 -> AUD-043');

  // Bật lockBusy = true (mọi action có khóa đều bị timeout) -> login.record vẫn thành công nhờ noLock: true
  opts.lockBusy = true;
  const res = b.post({ action: 'login.record', idToken: admTok, requestId: 'req-login-nolock-1', params: { source: 'web' } });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  assert.match(res.data.login.loginId, /^LGN-\d{8}-[a-z0-9]{6}$/);
  assert.equal(b.f.sheets.LoginLogs.rows.length - 1, 1);

  // Gọi trùng Q.Audit.log với cùng key 'rk-43' -> phải trúng CacheService ngay, 0 lần gọi getRange lên Sheets
  let sheetReadsAfter = 0;
  shAudit.getRange = (r, c, nr = 1, nc = 1) => { sheetReadsAfter++; return origGetRange(r, c, nr, nc); };
  const dup = b.Q.Audit.log({ user: { user_id: 'USR-001', email: 'boss@bank.vn' } }, 'task.create', 'Task', 'TSK-2', 'rk-43');
  assert.equal(dup, null);
  assert.equal(sheetReadsAfter, 0, 'Khóa chống trùng phải được đưa vào cache ngay khi ghi');
});

test('dailyLogCleanup: giữ nhóm thao tác quản trị 365 ngày, nhóm thường giữ 30 ngày', () => {
  const b = boot();
  b.Q.Setup.bootstrapDatabase();
  const fixedNow = new Date('2026-12-12T18:00:00Z'); // 01:00 VN ngày 13/12
  b.Q.Env.now = () => fixedNow;

  // Nghiệp vụ thường cũ 100 ngày -> xóa; quản trị cũ 100 ngày -> giữ; quản trị cũ 400 ngày -> xóa
  b.Q.Repo.audit.insert({ audit_id: 'AUD-TASK-100D', actor_user_id: 'USR-001', actor_email_snapshot: 'a@b.vn', action: 'task.create', entity_type: 'Task', entity_id: 'TSK-1', request_or_event_key: 'k-t1', created_at: '2026-09-01T00:00:00Z' });
  b.Q.Repo.audit.insert({ audit_id: 'AUD-ADM-100D', actor_user_id: 'USR-001', actor_email_snapshot: 'a@b.vn', action: 'user.update', entity_type: 'User', entity_id: 'USR-002', request_or_event_key: 'k-a1', created_at: '2026-09-01T00:00:00Z' });
  b.Q.Repo.audit.insert({ audit_id: 'AUD-ADM-400D', actor_user_id: 'USR-001', actor_email_snapshot: 'a@b.vn', action: 'admin.backup', entity_type: 'System', entity_id: 'bak-1', request_or_event_key: 'k-a2', created_at: '2025-11-01T00:00:00Z' });
  b.Q.Env.flush();

  const files = {};
  const res = b.Q.Setup.dailyLogCleanup({ driveWriter: (name, csv) => { files[name] = csv; } });
  assert.equal(res.audit.kept, 1);
  assert.equal(res.audit.exported, 2);
  const csv = files['QLCV_AuditLogs_Archive_2026-12-13.csv'];
  assert.ok(csv.includes('AUD-TASK-100D'));
  assert.ok(csv.includes('AUD-ADM-400D'));
  assert.ok(!csv.includes('AUD-ADM-100D'));
  const keptIds = b.f.sheets.AuditLogs.rows.slice(1).filter((r) => r[0]).map((r) => r[0]);
  assert.deepEqual(keptIds, ['AUD-ADM-100D']);
});

test('task.list không đọc EmailOutbox mặc định và meta.dataVer đổi khi ghi bảng lõi', () => {
  const b = boot();
  b.Q.Setup.bootstrapDatabase();
  const admTok = b.goodToken('adm-ws', 'boss@bank.vn');

  const shOutbox = b.f.sheets.EmailOutbox;
  let outboxReads = 0;
  if (shOutbox) {
    const origGetRange = shOutbox.getRange;
    shOutbox.getRange = (r, c, nr = 1, nc = 1) => { outboxReads++; return origGetRange(r, c, nr, nc); };
  }
  const r1 = b.post({ action: 'task.list', idToken: admTok, params: { page: 1, pageSize: 20 } });
  assert.equal(r1.ok, true);
  assert.equal(outboxReads, 0, 'task.list mặc định không được đọc EmailOutbox');
  assert.deepEqual(r1.data.mailStatuses, {});
  assert.ok(r1.meta.dataVer);

  const ver1 = r1.meta.dataVer;
  const rCust = b.post({ action: 'customer.create', idToken: admTok, requestId: 'req-ws-cust-1', params: { name: 'KH Test WS', type: 'personal', phone: '0901234567' } });
  assert.equal(rCust.ok, true);
  assert.notEqual(rCust.meta.dataVer, ver1, 'meta.dataVer phải đổi sau khi ghi Customers');
});
