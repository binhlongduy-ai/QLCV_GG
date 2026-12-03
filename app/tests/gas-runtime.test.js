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
  assert.equal(b.f.sheets.Permissions.rows.length - 1, 15);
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
  for (const a of ['user.create', 'customer.create', 'task.create', 'task.assign', 'progress.submit', 'progress.approve', 'task.auto_complete']) assert.ok(audit.includes(a), a);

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
  c.run('seedDemoData()');
  assert.equal(c.f.sheets.Tasks.rows.length - 1, 4);
  assert.equal(c.f.sheets.Users.rows[1][1], 'boss@bank.vn');       // Admin mẫu đổi sang email người cài đặt
  assert.throws(() => c.run('seedDemoData()'), /đã có dữ liệu/);
  assert.equal(c.run('checkIntegrity().ok'), true);
});

test('tối ưu đọc Sheets (cache đọc-qua theo bảng) + tiền kiểm JWT + app.bootstrap + meta.unread', () => {
  const b = boot({ props: { ALLOW_SEED: 'true' } });
  b.run('seedDemoData()');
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
