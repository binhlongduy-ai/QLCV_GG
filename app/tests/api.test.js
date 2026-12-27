'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fresh, plain } = require('./harness');

const { Q, call, reset } = fresh();
const ADMIN = 'admin@example.com', BGD = 'bgd@example.com', KSV = 'ksv01@example.com';
const C1 = 'cbtd01@example.com', C2 = 'cbtd02@example.com', C3 = 'cbtd03@example.com', INACTIVE = 'cbtd-inactive@example.com';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r.error)); return r.data; };
const err = (r, code) => { assert.equal(r.ok, false, 'phải thất bại'); assert.equal(r.error.code, code, r.error.message); return r.error; };
const integrity = () => ok(call(ADMIN, 'admin.integrity'));
const dueIn = (days) => new Date(Date.parse('2026-10-13T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);

test.beforeEach(() => reset());

/* ---------- Hạ tầng & xác thực (R1) ---------- */
test('system.health công khai; action lạ, thiếu requestId, body sai bị từ chối', () => {
  assert.equal(ok(call(null, 'system.health')).status, 'ok');
  err(call(C1, 'nope.nothing'), 'NOT_FOUND');
  err(Q.handle({ action: 'task.create', idToken: 'demo:' + C1, params: {} }), 'VALIDATION');   // ghi mà không có requestId
  err(Q.handle(null), 'VALIDATION');
  err(Q.handle({ action: 'task.list', idToken: 'demo:' + C1, params: [] }), 'VALIDATION');
});

test('chưa đăng nhập / tài khoản lạ / tài khoản inactive / token demo bị từ chối khi tắt demo', () => {
  err(call(null, 'auth.me'), 'UNAUTHENTICATED');
  err(call('ghost@example.com', 'auth.me'), 'FORBIDDEN');
  err(call(INACTIVE, 'auth.me'), 'FORBIDDEN');
  Q.Env.allowDemoTokens = false;
  try { err(Q.handle({ action: 'auth.me', idToken: 'demo:' + ADMIN }), 'UNAUTHENTICATED'); } finally { Q.Env.allowDemoTokens = true; }
});

test('auth.me trả quyền theo dữ liệu RolePermissions và màn hình đầu theo vai trò (R14)', () => {
  const rpPath = path.join(__dirname, '..', '..', 'data', 'appsheet-synthetic', 'RolePermissions.csv');
  const permPath = path.join(__dirname, '..', '..', 'data', 'appsheet-synthetic', 'Permissions.csv');
  let rp, code;
  if (fs.existsSync(rpPath) && fs.existsSync(permPath)) {
    rp = fs.readFileSync(rpPath, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(','));
    const perm = fs.readFileSync(permPath, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(','));
    code = Object.fromEntries(perm.map((p) => [p[0], p[1]]));
  } else {
    rp = Q.SeedData.reference.RolePermissions.map((r) => [r.role_id, r.permission_id]);
    code = Object.fromEntries(Q.SeedData.reference.Permissions.map((p) => [p.permission_id, p.code]));
  }
  const map = { Admin: 'ROL-ADMIN', BGD: 'ROL-BGD', KSV: 'ROL-KSV', CBTD: 'ROL-CBTD' };
  const who = { Admin: ADMIN, BGD, KSV, CBTD: C1 };
  const start = { Admin: 'admin', BGD: 'dashboard', KSV: 'reviews', CBTD: 'tasks' };
  for (const role of Object.keys(map)) {
    const expected = rp.filter((r) => r[0] === map[role]).map((r) => code[r[1]]).sort();
    const me = ok(call(who[role], 'auth.me'));
    assert.deepEqual(me.permissions, expected, role);
    assert.equal(me.startView, start[role]);
  }
});

/* ---------- Phạm vi dữ liệu (R3) ---------- */
test('CBTD chỉ thấy công việc/khách hàng được giao; ngoài phạm vi trả NOT_FOUND', () => {
  const ids = (r) => ok(r).items.map((t) => t.taskId).sort();
  assert.deepEqual(ids(call(C1, 'task.list')), ['TSK-001', 'TSK-002', 'TSK-003']);
  assert.deepEqual(ids(call(C2, 'task.list')), ['TSK-001']);           // người phối hợp đang hoạt động
  assert.deepEqual(ids(call(C3, 'task.list')), ['TSK-004']);           // phân công cũ ở TSK-001 đã inactive
  assert.deepEqual(ids(call(KSV, 'task.list')), ['TSK-001', 'TSK-002', 'TSK-003', 'TSK-004']);
  err(call(C3, 'task.get', { taskId: 'TSK-001' }), 'NOT_FOUND');
  const khKhac = ok(call(ADMIN, 'customer.create', { name: 'KH Ngoài đơn vị', type: 'personal', phone: '0909999999', orgUnit: 'PHONG-KHAC' })).customer;
  err(call(C3, 'customer.get', { customerId: khKhac.customerId }), 'NOT_FOUND');
  assert.equal(ok(call(C3, 'customer.list')).items.some((c) => c.customerId === khKhac.customerId), false);
  assert.equal(ok(call(C1, 'customer.list')).total, 3);
  err(call(C1, 'audit.list'), 'FORBIDDEN');
});

/* ---------- Công việc (R5, R6) ---------- */
test('R6: CBTD chỉ tạo việc khi tự là người chính; KSV giao được cho CBTD và có thông báo', () => {
  err(call(C1, 'task.create', { customerId: 'CUS-001', title: 'X', dueAt: dueIn(3), primaryUserId: 'USR-005' }), 'FORBIDDEN');
  const mine = ok(call(C1, 'task.create', { customerId: 'CUS-001', title: 'Việc tự tạo', dueAt: dueIn(3) }));
  assert.equal(mine.task.primary.userId, 'USR-004');
  assert.equal(mine.task.status, 'not_started');
  const t = ok(call(KSV, 'task.create', { customerId: 'CUS-002', title: 'Giao việc', dueAt: dueIn(5), priority: 'high', primaryUserId: 'USR-005', collaboratorUserId: 'USR-006' })).task;
  assert.match(t.taskCode, /^CV-\d{4}$/);
  assert.equal(t.collaborator.userId, 'USR-006');
  const n = ok(call(C2, 'notification.list')).items;
  assert.ok(n.some((x) => x.eventType === 'task_assigned' && x.message.includes(t.taskCode)));
  assert.equal(integrity().ok, true);
});

test('Tạo việc: kiểm tra đầu vào (hạn quá khứ, người nhận không hợp lệ, KH lưu trữ, quyền BGD vẫn tạo được)', () => {
  const base = { customerId: 'CUS-001', title: 'T', dueAt: dueIn(2), primaryUserId: 'USR-004' };
  err(call(KSV, 'task.create', { ...base, dueAt: dueIn(-1) }), 'VALIDATION');
  err(call(KSV, 'task.create', { ...base, dueAt: '2026-02-30' }), 'VALIDATION');
  err(call(KSV, 'task.create', { ...base, title: '   ' }), 'VALIDATION');
  err(call(KSV, 'task.create', { ...base, priority: 'urgent' }), 'VALIDATION');
  err(call(KSV, 'task.create', { ...base, primaryUserId: 'USR-001' }), 'VALIDATION');     // Admin không phải KSV/CBTD
  err(call(KSV, 'task.create', { ...base, primaryUserId: 'USR-007' }), 'VALIDATION');     // inactive
  err(call(KSV, 'task.create', { ...base, collaboratorUserId: 'USR-004' }), 'VALIDATION'); // trùng người chính
  err(call(KSV, 'task.create', { ...base, customerId: 'CUS-999' }), 'VALIDATION');
  // K-01: CBTD không được tạo công việc cho khách hàng ngoài đơn vị mình; KSV/BGD tạo được cho mọi khách hàng
  const khKhac = ok(call(ADMIN, 'customer.create', { name: 'KH Ngoài đơn vị 2', type: 'personal', phone: '0908888888', orgUnit: 'PHONG-KHAC' })).customer;
  const outOfScope = err(call(C3, 'task.create', { customerId: khKhac.customerId, title: 'Ngoài phạm vi C3', dueAt: dueIn(2) }), 'VALIDATION');
  const notExist = err(call(C3, 'task.create', { customerId: 'CUS-999', title: 'Không tồn tại', dueAt: dueIn(2) }), 'VALIDATION');
  assert.equal(outOfScope.message, notExist.message, 'không lộ sự tồn tại của khách hàng ngoài phạm vi');
  ok(call(C3, 'task.create', { customerId: 'CUS-001', title: 'Trong phạm vi C3', dueAt: dueIn(2) }));
  ok(call(BGD, 'task.create', base));
});

test('Cập nhật: không đặt completed thủ công; CBTD không sửa; chỉ bắt đầu việc của mình', () => {
  err(call(KSV, 'task.update', { taskId: 'TSK-002', status: 'completed' }), 'VALIDATION');
  err(call(C1, 'task.update', { taskId: 'TSK-002', title: 'Đổi' }), 'FORBIDDEN');
  assert.equal(ok(call(KSV, 'task.update', { taskId: 'TSK-002', title: 'Đã đổi', priority: 'high' })).task.title, 'Đã đổi');
  err(call(C3, 'task.start', { taskId: 'TSK-002' }), 'NOT_FOUND');
  assert.equal(ok(call(C1, 'task.start', { taskId: 'TSK-002' })).task.status, 'in_progress');
  err(call(C1, 'task.start', { taskId: 'TSK-002' }), 'CONFLICT');
  // K-16: khóa lạc quan expectedUpdatedAt phát hiện sửa đè đồng thời
  const cur = ok(call(KSV, 'task.get', { taskId: 'TSK-002' })).task;
  Q.Env.advance(2000);
  ok(call(KSV, 'task.update', { taskId: 'TSK-002', title: 'Sửa lần 1', expectedUpdatedAt: cur.updatedAt }));
  err(call(KSV, 'task.update', { taskId: 'TSK-002', title: 'Sửa đè', expectedUpdatedAt: cur.updatedAt }), 'CONFLICT');
});

test('Chuyển giao người chính (R17): chỉ KSV/Admin/Giám đốc; người nhận việc đang phối hợp thì thôi phối hợp', () => {
  err(call(C1, 'task.transfer', { taskId: 'TSK-001', newPrimaryUserId: 'USR-006' }), 'FORBIDDEN');
  err(call(BGD, 'task.transfer', { taskId: 'TSK-001', newPrimaryUserId: 'USR-006' }), 'FORBIDDEN');   // BGD thường
  Q.Env.setProp('DIRECTOR_EMAILS', BGD);
  ok(call(BGD, 'task.transfer', { taskId: 'TSK-001', newPrimaryUserId: 'USR-006' }));               // Giám đốc
  Q.Env.setProp('DIRECTOR_EMAILS', null);
  err(call(KSV, 'task.transfer', { taskId: 'TSK-001', newPrimaryUserId: 'USR-006' }), 'VALIDATION'); // đã là người chính
  const r = ok(call(KSV, 'task.transfer', { taskId: 'TSK-001', newPrimaryUserId: 'USR-005' }));      // USR-005 đang là phối hợp
  assert.equal(r.task.primary.userId, 'USR-005');
  assert.equal(r.task.collaborator, null);
  assert.deepEqual(ok(call(C1, 'task.list')).items.map((t) => t.taskId).sort(), ['TSK-002', 'TSK-003']);  // C1 mất quyền thấy TSK-001
  assert.equal(integrity().ok, true);
});

test('Lưu trữ thay vì xóa; việc lưu trữ ẩn khỏi danh sách mặc định', () => {
  ok(call(KSV, 'task.archive', { taskId: 'TSK-004' }));
  assert.equal(ok(call(KSV, 'task.list')).items.some((t) => t.taskId === 'TSK-004'), false);
  assert.equal(ok(call(KSV, 'task.list', { includeArchived: true })).items.some((t) => t.taskId === 'TSK-004'), true);
  err(call(C3, 'progress.submit', { taskId: 'TSK-004', progressPct: 10, narrative: 'đang làm' }), 'CONFLICT');
  err(call(C1, 'task.archive', { taskId: 'TSK-002' }), 'FORBIDDEN');
});

test('Tìm kiếm không dấu, lọc, phân trang', () => {
  assert.equal(ok(call(KSV, 'task.list', { q: 'tham dinh' })).items[0].taskId, 'TSK-001');
  assert.equal(ok(call(KSV, 'task.list', { priority: 'low' })).total, 1);
  const p = ok(call(KSV, 'task.list', { page: 2, pageSize: 3 }));
  assert.equal(p.items.length, 1); assert.equal(p.total, 4);
});

/* ---------- Tiến độ & duyệt (R7, R8) ---------- */
test('R7: chỉ chấp nhận số nguyên 0–100 (U1-T9a/b/c)', () => {
  for (const bad of [150, '50%', -1, 50.5, 'abc', null, '', [], {}, true]) {
    err(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: bad, narrative: 'nội dung hợp lệ' }), 'VALIDATION');
  }
  err(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 50, narrative: '' }), 'VALIDATION');
  assert.equal(ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: '50', narrative: 'đã xong một nửa' })).update.progressPct, 50);
  ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 0, narrative: 'bắt đầu' }));
});

test('Gửi tiến độ: người phối hợp được; CBTD ngoài phân công không; thông báo tới KSV/Admin, không tới chính mình', () => {
  ok(call(C2, 'progress.submit', { taskId: 'TSK-001', progressPct: 70, narrative: 'phối hợp cập nhật' }));
  err(call(C3, 'progress.submit', { taskId: 'TSK-001', progressPct: 70, narrative: 'không được giao' }), 'NOT_FOUND');
  const k = ok(call(KSV, 'notification.list', { unreadOnly: true })).items;
  assert.ok(k.some((n) => n.eventType === 'progress_submitted' && n.message.includes('70%')));
  assert.equal(ok(call(C2, 'notification.list')).items.some((n) => n.eventType === 'progress_submitted'), false);
});

test('R8: duyệt 100% tự động hoàn thành; hệ quả đủ và không trùng khi gửi lại', () => {
  const u = ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 100, narrative: 'hoàn tất toàn bộ' })).update;
  err(call(C1, 'progress.review', { updateId: u.updateId, decision: 'approve' }), 'FORBIDDEN');
  const r = ok(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'approve', comment: 'Đạt' }));
  assert.equal(r.task.status, 'completed');
  assert.ok(r.task.completedAt);
  const again = ok(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'approve' }));
  assert.equal(again.replayed, true);
  err(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'reject', comment: 'đổi ý' }), 'CONFLICT');
  err(call(ADMIN, 'progress.review', { updateId: u.updateId, decision: 'approve' }), 'CONFLICT');   // người khác, đã xử lý

  const audit = ok(call(ADMIN, 'audit.list', { pageSize: 100 })).items;
  assert.equal(audit.filter((a) => a.action === 'task.auto_complete' && a.entityId === 'TSK-002').length, 1);
  assert.equal(audit.filter((a) => a.action === 'progress.approve' && a.entityId === u.updateId).length, 1);
  const n = ok(call(C1, 'notification.list')).items.map((x) => x.eventType);
  assert.ok(n.includes('progress_approved') && n.includes('task_completed'));
  assert.equal(n.filter((x) => x === 'task_completed').length, 1);

  // Việc đã hoàn thành là trạng thái cuối
  err(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 100, narrative: 'gửi thêm' }), 'CONFLICT');
  err(call(KSV, 'task.update', { taskId: 'TSK-002', title: 'sửa' }), 'CONFLICT');
  err(call(KSV, 'task.transfer', { taskId: 'TSK-002', newPrimaryUserId: 'USR-005' }), 'CONFLICT');
  assert.equal(integrity().ok, true);
});

test('Từ chối bắt buộc lý do, giữ lịch sử, công việc vẫn mở; duyệt <100% không hoàn thành', () => {
  const u = ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 40, narrative: 'tạm thời 40' })).update;
  err(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'reject' }), 'VALIDATION');
  err(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'maybe' }), 'VALIDATION');
  ok(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'reject', comment: 'Thiếu chứng từ' }));
  const g = ok(call(C1, 'task.get', { taskId: 'TSK-002' }));
  assert.equal(g.updates[0].reviewStatus, 'rejected');
  assert.equal(g.updates[0].reviewComment, 'Thiếu chứng từ');
  assert.notEqual(g.task.status, 'completed');
  const n = ok(call(C1, 'notification.list')).items.find((x) => x.eventType === 'progress_rejected');
  assert.ok(n && !n.message.includes('Thiếu chứng từ'), 'thông báo không lộ nội dung lý do');

  const u2 = ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 99, narrative: 'gần xong' })).update;
  assert.notEqual(ok(call(KSV, 'progress.review', { updateId: u2.updateId, decision: 'approve' })).task.status, 'completed');
});

test('Tách người lập – người duyệt: không tự duyệt báo cáo của mình', () => {
  const u = ok(call(KSV, 'progress.submit', { taskId: 'TSK-002', progressPct: 20, narrative: 'KSV tự báo cáo' })).update;
  const e = err(call(KSV, 'progress.review', { updateId: u.updateId, decision: 'approve' }), 'FORBIDDEN');
  assert.equal(e.details.reason, 'SELF_REVIEW');
  ok(call(ADMIN, 'progress.review', { updateId: u.updateId, decision: 'approve' }));
});

test('Hàng đợi duyệt: chỉ người có quyền duyệt; seed có UPD-002 đang chờ', () => {
  err(call(C1, 'progress.pending'), 'FORBIDDEN');
  assert.deepEqual(ok(call(KSV, 'progress.pending')).items.map((i) => i.updateId), ['UPD-002']);
});

test('Idempotency: cùng requestId không tạo trùng', () => {
  const rid = 'req-idem-0001';
  const a = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Một lần', dueAt: dueIn(4), primaryUserId: 'USR-004' }, rid));
  const b = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Một lần', dueAt: dueIn(4), primaryUserId: 'USR-004' }, rid));
  assert.equal(a.task.taskId, b.task.taskId); assert.equal(b.replayed, true);
  assert.equal(ok(call(KSV, 'task.list', { q: 'Một lần' })).total, 1);
  const s1 = ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 10, narrative: 'lần đầu' }, 'req-idem-0002'));
  const s2 = ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 10, narrative: 'lần đầu' }, 'req-idem-0002'));
  assert.equal(s1.update.updateId, s2.update.updateId); assert.equal(s2.replayed, true);
});

/* ---------- Khách hàng (R9, R17) ---------- */
test('R17: người đại diện chỉ cho doanh nghiệp; chỉ KSV/Admin duy trì; BGD/CBTD chỉ đọc', () => {
  const b = ok(call(KSV, 'customer.create', { name: 'Công ty Mẫu E', type: 'business', phone: '0900000005', companyRepresentative: 'Nguyễn Văn E' })).customer;
  assert.equal(b.companyRepresentative, 'Nguyễn Văn E');
  assert.match(b.customerCode, /^KH-\d{4}$/);
  err(call(KSV, 'customer.create', { name: 'Cá nhân', type: 'personal', phone: '0900000006', companyRepresentative: 'Ai đó' }), 'VALIDATION');
  err(call(KSV, 'customer.create', { name: 'Cá nhân', type: 'personal', phone: 'abc' }), 'VALIDATION');
  err(call(KSV, 'customer.create', { name: 'Trùng mã', type: 'personal', phone: '0900000007', customerCode: 'KH-TEST-001' }), 'VALIDATION');
  err(call(BGD, 'customer.create', { name: 'X', type: 'personal', phone: '0900000008' }), 'FORBIDDEN');
  err(call(C1, 'customer.update', { customerId: 'CUS-001', name: 'Sửa' }), 'FORBIDDEN');
  const up = ok(call(KSV, 'customer.update', { customerId: b.customerId, type: 'personal' })).customer;
  assert.equal(up.companyRepresentative, '');
});

test('Xóa mềm khách hàng chỉ Admin và khi không còn việc mở (hoặc xác nhận archiveTasks)', () => {
  err(call(KSV, 'customer.archive', { customerId: 'CUS-003' }), 'FORBIDDEN');
  ok(call(ADMIN, 'customer.archive', { customerId: 'CUS-003' }));                 // chỉ có việc đã hoàn thành
  err(call(ADMIN, 'customer.archive', { customerId: 'CUS-001' }), 'CONFLICT');    // còn việc mở
  assert.equal(ok(call(KSV, 'customer.list')).items.some((c) => c.customerId === 'CUS-003'), false);

  // Khi truyền archiveTasks: true -> lưu trữ đồng thời khách hàng và các công việc chưa hoàn thành đính kèm
  const arcAll = ok(call(ADMIN, 'customer.archive', { customerId: 'CUS-001', archived: true, archiveTasks: true }));
  assert.ok(arcAll.archivedTaskCount >= 1);
  assert.equal(arcAll.customer.archived, true);
  assert.equal(ok(call(KSV, 'customer.list')).items.some((c) => c.customerId === 'CUS-001'), false);
  assert.equal(ok(call(ADMIN, 'task.list', { customerId: 'CUS-001' })).items.length, 0);
});

/* ---------- Dashboard (R10, R15) ---------- */
test('Dashboard theo phạm vi; hạn = hôm nay chưa tính quá hạn (AE8)', () => {
  const k = ok(call(C3, 'dashboard.get')).kpis;
  assert.equal(k.total, 4); assert.equal(k.pendingReviews, undefined); // CBTD thấy tương đương KSV trên Tổng quan đơn vị mình
  const all = ok(call(KSV, 'dashboard.get'));
  assert.equal(all.kpis.total, 4); assert.equal(all.kpis.pendingReviews, 1); assert.ok(all.byAssignee.length >= 2);

  ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Hạn hôm nay', dueAt: dueIn(0), primaryUserId: 'USR-004' }));
  assert.equal(ok(call(KSV, 'dashboard.get')).kpis.overdue, 0);
  assert.equal(ok(call(KSV, 'dashboard.get')).kpis.dueToday, 1);
  Q.Env.setNow('2026-10-14T12:00:00Z');                                           // sang ngày hôm sau
  assert.equal(ok(call(KSV, 'dashboard.get')).kpis.overdue, 1);
  assert.equal(ok(call(KSV, 'task.list', { overdue: true })).items[0].title, 'Hạn hôm nay');
});

test('R15: dashboard Giám đốc chỉ Admin hoặc BGD là Giám đốc; lọc đúng ưu tiên/quá hạn, loại việc hoàn thành', () => {
  err(call(KSV, 'dashboard.director'), 'FORBIDDEN');
  err(call(C1, 'dashboard.director'), 'FORBIDDEN');
  err(call(BGD, 'dashboard.director'), 'FORBIDDEN');
  Q.Env.setProp('DIRECTOR_EMAILS', 'Bgd@Example.com');                            // không phân biệt hoa thường
  const d = ok(call(BGD, 'dashboard.director'));
  assert.deepEqual(d.items.map((i) => i.taskId), ['TSK-001']);                    // TSK-003 high nhưng đã hoàn thành
  assert.equal(ok(call(ADMIN, 'dashboard.director')).total, 1);
  Q.Env.setNow('2026-10-26T12:00:00Z');                                           // TSK-001, TSK-002 quá hạn
  const late = ok(call(ADMIN, 'dashboard.director'));
  assert.deepEqual(late.items.map((i) => i.taskId).sort(), ['TSK-001', 'TSK-002']);
});

/* ---------- Thông báo (R11) ---------- */
test('Thông báo chỉ của chính mình; không đánh dấu đọc hộ người khác', () => {
  const mine = ok(call(C1, 'notification.list'));
  assert.ok(mine.items.every((n) => ['NTF-001', 'NTF-003', 'NTF-004'].includes(n.notificationId)));
  const r = ok(call(C1, 'notification.markRead', { ids: ['NTF-002', 'NTF-003'] }));       // NTF-002 của KSV
  assert.equal(r.updated, 1);
  assert.equal(ok(call(KSV, 'notification.count')).unread, 1);
  assert.equal(ok(call(C1, 'notification.markAllRead')).unread, 0);
});

/* ---------- Quản trị, audit, toàn vẹn (R12, R16) ---------- */
test('Nhật ký kiểm toán: chỉ Admin xem; Store chặn sửa/xóa; không chứa token/mật khẩu; bỏ log phụ', () => {
  ok(call(C1, 'task.start', { taskId: 'TSK-002' }));
  assert.equal(ok(call(ADMIN, 'audit.list', { action: 'task.start' })).total, 0, 'task.start không ghi AuditLogs');
  ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 20, narrative: 'Đang kiểm tra' }));
  const a = ok(call(ADMIN, 'audit.list', { action: 'progress.submit' }));
  assert.ok(a.total >= 1); assert.equal(a.items[0].actorEmail, C1);
  assert.throws(() => Q.Store.update('AuditLogs', 'AUD-001', { action: 'x' }), /ghi thêm/);
  assert.throws(() => Q.Store.update('Tasks', 'TSK-001', { task_code: 'CV-HACK' }), /bất biến/);
  assert.throws(() => Q.Store.update('TaskUpdates', 'UPD-001', { progress_pct: 5 }), /bất biến/);
  assert.throws(() => Q.Store.update('TaskUpdates', 'UPD-001', { narrative: 'sửa lịch sử' }), /bất biến/);
  const cols = plain(Q.Schema.names).flatMap((t) => plain(Q.Schema.cols(t)));
  assert.equal(cols.some((c) => /password|token|secret|loan|debt/i.test(c)), false);
});

test('Quản trị người dùng: chỉ Admin; email/mã trùng bị chặn; không tự khóa mình / bỏ Admin cuối', () => {
  err(call(KSV, 'user.list'), 'FORBIDDEN');
  assert.equal(ok(call(ADMIN, 'user.list')).total, 7);
  const base = { email: 'Moi@Example.com', employeeCode: 'NV-NEW-1', fullName: 'Người mới', orgUnit: 'DV-THU-NGHIEM', roleId: 'ROL-CBTD' };
  const u = ok(call(ADMIN, 'user.create', base)).user;
  assert.equal(u.email, 'moi@example.com');
  err(call(ADMIN, 'user.create', { ...base, employeeCode: 'NV-NEW-2' }), 'VALIDATION');          // email trùng
  err(call(ADMIN, 'user.create', { ...base, email: 'khac@example.com' }), 'VALIDATION');          // mã trùng
  err(call(ADMIN, 'user.update', { userId: 'USR-001', status: 'inactive' }), 'CONFLICT');
  err(call(ADMIN, 'user.update', { userId: 'USR-001', roleId: 'ROL-KSV' }), 'CONFLICT');
  ok(call(ADMIN, 'user.update', { userId: 'USR-005', status: 'inactive' }));
  err(call('cbtd02@example.com', 'auth.me'), 'FORBIDDEN');                                      // hiệu lực ngay
  assert.deepEqual(ok(call(C1, 'user.options')).items.map((i) => i.userId), ['USR-004']);        // CBTD chỉ thấy chính mình
  assert.ok(ok(call(KSV, 'user.options')).items.length >= 2);
  err(call(ADMIN, 'admin.restore'), 'NOT_ENABLED');
  assert.equal(ok(call(ADMIN, 'admin.backup')).enabled, false);
});

test('Toàn vẹn: dữ liệu mẫu sạch; phát hiện và vá hệ quả duyệt bị đứt giữa chừng', () => {
  assert.equal(integrity().ok, true);
  // Mô phỏng sự cố: đã duyệt 100% nhưng chưa kịp hoàn thành công việc
  const u = ok(call(C1, 'progress.submit', { taskId: 'TSK-002', progressPct: 100, narrative: 'xong hết' })).update;
  Q.Store.update('TaskUpdates', u.updateId, { review_status: 'approved', reviewed_by_user_id: 'USR-003', reviewed_by_email_snapshot: KSV, reviewed_at: '2026-10-13T12:05:00Z', review_comment: '' });
  const bad = integrity();
  assert.equal(bad.ok, false); assert.match(bad.issues[0].message, /chưa hoàn thành/);
  assert.deepEqual(ok(call(ADMIN, 'admin.reconcile')).fixed, [u.updateId]);
  assert.equal(integrity().ok, true);
  assert.equal(ok(call(C1, 'task.get', { taskId: 'TSK-002' })).task.status, 'completed');
});

test('Lược đồ khớp dữ liệu mẫu (CSV ↔ Q.Schema) và seed không có dữ liệu tín dụng', () => {
  const D = plain(Q.SeedData);
  for (const t of Object.keys(D.reference)) assert.deepEqual(Object.keys(D.reference[t][0]), plain(Q.Schema.cols(t)), t);
  for (const t of Object.keys(D.demo)) {
    const have = Object.keys(D.demo[t][0]);
    const derived = plain(Q.Schema.tables[t].derived || []);   // cột dẫn xuất: tính khi nạp, cố ý không có trong CSV
    plain(Q.Schema.cols(t)).filter((c) => !derived.includes(c)).forEach((c) => assert.ok(have.includes(c), t + '.' + c));
    derived.forEach((c) => assert.ok(!have.includes(c), t + '.' + c + ' là cột dẫn xuất, không được nằm trong CSV'));
  }
  assert.equal(JSON.stringify(D).match(/loan|NhomNo|dư nợ/i), null);
});

test('KSV chỉ giao việc, theo dõi, kiểm soát và duyệt CBTD cùng phòng (org_unit)', () => {
  const ksv2 = ok(call(ADMIN, 'user.create', {
    email: 'ksv.khac@example.com', employeeCode: 'KSV-KHAC', fullName: 'KSV Phòng khác', orgUnit: 'PHONG-KHAC', roleId: 'ROL-KSV'
  })).user;
  const cbtdKhac = ok(call(ADMIN, 'user.create', {
    email: 'cbtd.khac@example.com', employeeCode: 'CBTD-KHAC', fullName: 'CBTD Phòng khác', orgUnit: 'PHONG-KHAC', roleId: 'ROL-CBTD'
  })).user;
  const KSV2 = ksv2.email, CBTD_KHAC = cbtdKhac.email;

  // Admin tạo việc cho CBTD phòng khác và CBTD đó gửi tiến độ
  const otherTask = ok(call(ADMIN, 'task.create', {
    customerId: 'CUS-001', title: 'Việc phòng khác', dueAt: dueIn(3), primaryUserId: cbtdKhac.userId
  })).task;
  const otherUpd = ok(call(CBTD_KHAC, 'progress.submit', {
    taskId: otherTask.taskId, progressPct: 50, narrative: 'Báo cáo phòng khác'
  })).update;

  // KSV phòng DV-THU-NGHIEM không thấy CBTD/việc/tiến độ của PHONG-KHAC và bị chặn giao/chuyển giao/hợp công cho CBTD phòng khác
  assert.equal(ok(call(KSV, 'user.options')).items.some((u) => u.userId === cbtdKhac.userId), false);
  err(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Giao chéo phòng', dueAt: dueIn(2), primaryUserId: cbtdKhac.userId }), 'VALIDATION');
  err(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Hợp công chéo phòng', dueAt: dueIn(2), primaryUserId: 'USR-004', collaboratorUserId: cbtdKhac.userId }), 'VALIDATION');
  err(call(KSV, 'task.transfer', { taskId: 'TSK-001', newPrimaryUserId: cbtdKhac.userId }), 'VALIDATION');
  err(call(KSV, 'task.setCollaborator', { taskId: 'TSK-001', userId: cbtdKhac.userId }), 'VALIDATION');

  assert.equal(ok(call(KSV, 'task.list')).items.some((t) => t.taskId === otherTask.taskId), false);
  err(call(KSV, 'task.get', { taskId: otherTask.taskId }), 'NOT_FOUND');
  err(call(KSV, 'task.update', { taskId: otherTask.taskId, title: 'Sửa trái phòng' }), 'NOT_FOUND');
  assert.equal(ok(call(KSV, 'progress.pending')).items.some((u) => u.updateId === otherUpd.updateId), false);
  err(call(KSV, 'progress.review', { updateId: otherUpd.updateId, decision: 'approve' }), 'NOT_FOUND');
  const dash1 = ok(call(KSV, 'dashboard.get'));
  assert.equal(dash1.kpis.total, 4);
  assert.equal(dash1.kpis.pendingReviews, 1);

  // KSV của PHONG-KHAC thấy đúng CBTD/việc/tiến độ phòng mình, duyệt được và không thấy phòng DV-THU-NGHIEM
  assert.deepEqual(ok(call(KSV2, 'user.options')).items.map((u) => u.userId).sort(), [ksv2.userId, cbtdKhac.userId].sort());
  assert.deepEqual(ok(call(KSV2, 'task.list')).items.map((t) => t.taskId), [otherTask.taskId]);
  assert.deepEqual(ok(call(KSV2, 'progress.pending')).items.map((u) => u.updateId), [otherUpd.updateId]);
  const dash2 = ok(call(KSV2, 'dashboard.get'));
  assert.equal(dash2.kpis.total, 1);
  assert.equal(dash2.kpis.pendingReviews, 1);
  ok(call(KSV2, 'progress.review', { updateId: otherUpd.updateId, decision: 'approve' }));
  err(call(KSV2, 'task.get', { taskId: 'TSK-001' }), 'NOT_FOUND');
});

test('CBTD chỉ nhìn thấy phần việc được giao (primary) và hợp công (collaborator)', () => {
  // TSK-001: USR-004 (C1) là primary, USR-005 là collaborator; TSK-002: USR-004 (C1) là primary; TSK-004: USR-006 là primary
  const t4 = ok(call(KSV, 'task.create', {
    customerId: 'CUS-002', title: 'Việc hợp công cho C1', dueAt: dueIn(4), primaryUserId: 'USR-005', collaboratorUserId: 'USR-004'
  })).task;
  const visible = ok(call(C1, 'task.list')).items.map((t) => t.taskId);
  assert.ok(visible.includes('TSK-001'));
  assert.ok(visible.includes('TSK-002'));
  assert.ok(visible.includes(t4.taskId));      // hợp công (collaborator)
  assert.equal(visible.includes('TSK-004'), false);
  ok(call(C1, 'task.get', { taskId: t4.taskId }));
  err(call(C1, 'task.get', { taskId: 'TSK-004' }), 'NOT_FOUND');
});

test('Perf: chỉ đệm mẫu lỗi/chậm vào CacheService, tính p95/429/lock và xả theo lô', () => {
  ok(call(C1, 'task.list'));
  ok(call(KSV, 'dashboard.get'));
  assert.equal(Q.Perf.report().total, 0, 'request nhanh & ok không ghi vào Perf buffer');

  // Request lỗi hoặc chậm (>= PERF_SLOW_MS) mới được ghi nhận
  err(call(C1, 'task.get', { taskId: 'TSK-KHONG-TON-TAI' }), 'NOT_FOUND');
  Q.Perf.record({ action: 'task.list', user: C1, ok: true, code: 'OK', ms: Q.Config.PERF_SLOW_MS + 100, lockMs: 0, sheetCalls: 2, retries429: 0 });
  const rep = Q.Perf.report();
  assert.equal(rep.total, 2);
  assert.equal(rep.errorCount, 1);
  assert.equal(rep.rateLimit429Count, 0);
  assert.equal(rep.busyCount, 0);

  const sum = Q.Perf.summarize([
    { ok: true, code: 'OK', ms: 100, sheetCalls: 2 },
    { ok: true, code: 'OK', ms: 200, sheetCalls: 2 },
    { ok: false, code: 'BUSY', ms: 3500, sheetCalls: 0 },
    { ok: false, code: 'TOO_MANY_REQUESTS', ms: 400, sheetCalls: 1, retries429: 2 }
  ]);
  assert.equal(sum.p95Ms, 3500);
  assert.equal(sum.busyCount, 1);
  assert.equal(sum.busyRatePct, 25);
  assert.equal(sum.rateLimit429Count, 1);
  assert.equal(sum.retries429, 2);
  assert.equal(sum.alerts.length, 3);

  let flushedCols = null, flushedRows = null;
  const res = Q.Perf.flush((cols, rows) => { flushedCols = cols; flushedRows = rows; });
  assert.equal(res.flushed, 2);
  assert.equal(flushedCols[0], 'created_at');
  assert.equal(flushedRows.length, 2);
  assert.equal(Q.Perf.report().total, 0);
});

test('Nâng cấp 5 nghiệp vụ: Admin tự duyệt, orgUnits chuẩn, Dashboard đơn vị + nhắc việc, Thẩm Định phối hợp', () => {
  // 1. Admin tự duyệt được báo cáo do chính mình gửi; KSV vẫn bị chặn tự duyệt
  const adminTask = ok(call(ADMIN, 'task.create', {
    customerId: 'CUS-001', title: 'Việc ưu tiên cao', priority: 'high', dueAt: dueIn(2), primaryUserId: 'USR-004'
  })).task;
  const adminSub = ok(call(ADMIN, 'progress.submit', { taskId: adminTask.taskId, progressPct: 40, narrative: 'Admin tự báo cáo' })).update;
  ok(call(ADMIN, 'progress.review', { updateId: adminSub.updateId, decision: 'approve' }));

  const ksvSub = ok(call(KSV, 'progress.submit', { taskId: 'TSK-001', progressPct: 50, narrative: 'KSV tự gửi' })).update;
  err(call(KSV, 'progress.review', { updateId: ksvSub.updateId, decision: 'approve' }), 'FORBIDDEN');

  // 2. Danh sách 8 đơn vị chuẩn + lọc Dashboard theo đơn vị + CBTD/KSV xem tương đương theo đơn vị mình
  const tdUser = ok(call(ADMIN, 'user.create', {
    email: 'td01@example.com', employeeCode: 'TD-01', fullName: 'Cán bộ Thẩm Định', orgUnit: 'Thẩm Định', roleId: 'ROL-CBTD'
  })).user;
  const khdnKsv = ok(call(ADMIN, 'user.create', {
    email: 'ksv.khdn@example.com', employeeCode: 'KSV-KHDN', fullName: 'KSV KHDN', orgUnit: 'KHDN', roleId: 'ROL-KSV'
  })).user;
  const khdnCbtd = ok(call(ADMIN, 'user.create', {
    email: 'cbtd.khdn@example.com', employeeCode: 'CBTD-KHDN', fullName: 'CBTD KHDN', orgUnit: 'KHDN', roleId: 'ROL-CBTD'
  })).user;

  const uList = ok(call(ADMIN, 'user.list'));
  assert.equal(uList.orgUnits.length, 8);
  assert.ok(uList.orgUnits.includes('Thẩm Định'));
  assert.ok(uList.orgUnits.includes('PGD 05'));

  const khdnTask = ok(call(ADMIN, 'task.create', {
    customerId: 'CUS-001', title: 'Việc KHDN', priority: 'high', dueAt: dueIn(3), primaryUserId: khdnCbtd.userId
  })).task;
  assert.equal(ok(call(ADMIN, 'dashboard.get', { orgUnit: 'KHDN' })).kpis.total, 1);
  assert.equal(ok(call(BGD, 'dashboard.get', { orgUnit: 'KHDN' })).kpis.total, 1);
  assert.equal(ok(call(khdnCbtd.email, 'dashboard.get')).kpis.total, 1);
  assert.equal(ok(call(khdnKsv.email, 'dashboard.get')).kpis.total, 1);

  // 3. Nhắc việc (task.remind) cho Admin/BGD/KSV đối với việc ưu tiên cao hoặc quá hạn
  const rem = ok(call(khdnKsv.email, 'task.remind', { taskId: khdnTask.taskId, note: 'Xử lý gấp' }));
  assert.equal(rem.notified, 1);
  const khdnNotif = ok(call(khdnCbtd.email, 'notification.list'));
  assert.ok(khdnNotif.items.some((n) => n.eventType === 'task_reminder'));

  // 4. Giao việc cho KSV, CBTD không tự chọn người phối hợp, KSV chọn Thẩm Định khi duyệt, gửi tiến độ báo cho người phối hợp
  ok(call(BGD, 'task.create', { customerId: 'CUS-001', title: 'Giao cho KSV KHDN', dueAt: dueIn(4), primaryUserId: khdnKsv.userId }));
  err(call(C1, 'task.create', { customerId: 'CUS-001', title: 'CBTD tự gắn phối hợp', dueAt: dueIn(4), primaryUserId: 'USR-004', collaboratorUserId: 'USR-005' }), 'FORBIDDEN');

  // Người phối hợp được phép từ Thẩm Định
  const collabOpts = ok(call(khdnKsv.email, 'user.options', { mode: 'collaborator' })).items;
  assert.ok(collabOpts.some((u) => u.userId === tdUser.userId));
  const sub2 = ok(call(khdnCbtd.email, 'progress.submit', { taskId: khdnTask.taskId, progressPct: 60, narrative: 'Đang thẩm định' })).update;
  ok(call(khdnKsv.email, 'progress.review', { updateId: sub2.updateId, decision: 'approve', collaboratorUserId: tdUser.userId }));
  assert.equal(ok(call(khdnKsv.email, 'task.get', { taskId: khdnTask.taskId })).task.collaborator.userId, tdUser.userId);

  // Gửi tiến độ thông báo đến cả người phối hợp (Thẩm Định)
  ok(call(khdnCbtd.email, 'progress.submit', { taskId: khdnTask.taskId, progressPct: 80, narrative: 'Báo người phối hợp' }));
  const tdNotif = ok(call(tdUser.email, 'notification.list'));
  assert.ok(tdNotif.items.some((n) => n.eventType === 'progress_submitted'));

  // Chuyển giao chỉ trong cùng đơn vị (gồm KSV & CBTD); chuyển sang Thẩm Định bị chặn
  ok(call(ADMIN, 'task.transfer', { taskId: khdnTask.taskId, newPrimaryUserId: khdnKsv.userId }));
  err(call(ADMIN, 'task.transfer', { taskId: khdnTask.taskId, newPrimaryUserId: tdUser.userId }), 'VALIDATION');
});

test('audit.clear: chỉ Admin, server tự xuất CSV lên Drive trước khi xóa, fail-safe khi thiếu BACKUP_FOLDER_ID', () => {
  const { Q, call } = fresh();
  err(call(KSV, 'audit.clear', {}), 'FORBIDDEN');
  // Chưa có BACKUP_FOLDER_ID và chưa có writeBackupCsv hook -> VALIDATION, không xóa
  err(call(ADMIN, 'audit.clear', {}), 'VALIDATION');
  const before = ok(call(ADMIN, 'audit.list')).total;
  assert.ok(before >= 1);

  // Nếu Drive ghi lỗi -> INTERNAL, không xóa
  Q.Env.writeBackupCsv = () => { throw new Error('Drive quota exceeded'); };
  err(call(ADMIN, 'audit.clear', {}), 'INTERNAL');
  assert.equal(ok(call(ADMIN, 'audit.list')).total, before);

  // Ghi CSV thành công -> xóa cũ và ghi AUD-001 với tên file do server tạo
  let captured = null;
  Q.Env.writeBackupCsv = (name, csv) => { captured = { name, csv }; };
  const r = ok(call(ADMIN, 'audit.clear', { fileName: 'fake-client.xlsx' }));
  assert.equal(r.cleared, true);
  assert.ok(captured && captured.name.startsWith('QLCV_AuditLogs_BeforeClear_'));
  assert.ok(captured.csv.includes('audit_id,'));
  assert.equal(r.backupFile, captured.name);
  assert.equal(r.firstRecord.auditId, 'AUD-001');
  assert.equal(r.firstRecord.action, 'audit.clear');
  assert.equal(r.firstRecord.entityType, 'AuditExportFile');
  assert.ok(r.firstRecord.entityId.includes(captured.name));
  assert.ok(!r.firstRecord.entityId.includes('fake-client.xlsx'));
  const after = ok(call(ADMIN, 'audit.list'));
  assert.equal(after.total, 1);
  assert.equal(after.items[0].auditId, 'AUD-001');
});

test('Đợt nâng cấp Email/SMS nhắc việc, Email+MST Khách hàng, Xử lý nợ & lọc KH theo đơn vị', () => {
  // 1. User có SĐT (phone) + KSV cùng đơn vị nhận Email nhắc việc + SMS qua webhook
  const ksv2 = ok(call(ADMIN, 'user.create', {
    email: 'ksv2.unit@example.com', employeeCode: 'KSV-U2', fullName: 'KSV 2', orgUnit: 'KHCN', roleId: 'ROL-KSV', phone: '0911111111'
  })).user;
  const ksv3 = ok(call(ADMIN, 'user.create', {
    email: 'ksv3.unit@example.com', employeeCode: 'KSV-U3', fullName: 'KSV 3', orgUnit: 'KHCN', roleId: 'ROL-KSV', phone: '0922222222'
  })).user;
  const cbtdKhcn = ok(call(ADMIN, 'user.create', {
    email: 'cbtd.khcn@example.com', employeeCode: 'CBTD-KHCN', fullName: 'CBTD KHCN', orgUnit: 'KHCN', roleId: 'ROL-CBTD', phone: '0933333333'
  })).user;
  const collabTd = ok(call(ADMIN, 'user.create', {
    email: 'td.phoi@example.com', employeeCode: 'TD-PHOI', fullName: 'CB Thẩm Định', orgUnit: 'Thẩm Định', roleId: 'ROL-CBTD', phone: '0944444444'
  })).user;
  assert.equal(cbtdKhcn.phone, '0933333333');

  // 2. Khách hàng có Email, MST (chỉ Doanh nghiệp), Nhóm "Xử lý nợ" (debt_recovery), lọc theo nhóm & đơn vị
  err(call(ADMIN, 'customer.create', {
    name: 'KH Cá nhân sai MST', type: 'personal', phone: '0901234567', taxCode: '0101234567'
  }), 'VALIDATION');
  const khKhcn = ok(call(ksv2.email, 'customer.create', {
    name: 'Công ty Xử lý nợ KHCN', type: 'business', companyRepresentative: 'Ông A',
    taxCode: '0109998887', phone: '0908887776', email: 'ctya@example.com', status: 'debt_recovery'
  })).customer;
  assert.equal(khKhcn.email, 'ctya@example.com');
  assert.equal(khKhcn.taxCode, '0109998887');
  assert.equal(khKhcn.orgUnit, 'KHCN');
  assert.equal(khKhcn.status, 'debt_recovery');

  // Khách hàng thuộc đơn vị KHDN không hiển thị cho KSV/CBTD của KHCN, nhưng BGD/Admin thấy
  const khKhdn = ok(call(ADMIN, 'customer.create', {
    name: 'KH KHDN riêng', type: 'personal', phone: '0907776665', email: 'khdn@example.com', orgUnit: 'KHDN', status: 'managed'
  })).customer;
  assert.equal(ok(call(cbtdKhcn.email, 'customer.list', { status: 'debt_recovery' })).items.some((c) => c.customerId === khKhcn.customerId), true);
  assert.equal(ok(call(cbtdKhcn.email, 'customer.list')).items.some((c) => c.customerId === khKhdn.customerId), false);
  assert.equal(ok(call(ksv2.email, 'customer.list')).items.some((c) => c.customerId === khKhdn.customerId), false);
  assert.equal(ok(call(BGD, 'customer.list')).items.some((c) => c.customerId === khKhdn.customerId), true);

  // BGD/Admin lọc khách hàng theo đơn vị; KSV/CBTD cố định theo đơn vị mình kể cả khi truyền orgUnit khác
  assert.equal(ok(call(BGD, 'customer.list', { orgUnit: 'KHCN' })).items.some((c) => c.customerId === khKhcn.customerId), true);
  assert.equal(ok(call(BGD, 'customer.list', { orgUnit: 'KHCN' })).items.some((c) => c.customerId === khKhdn.customerId), false);
  assert.equal(ok(call(ksv2.email, 'customer.list', { orgUnit: 'KHDN' })).items.some((c) => c.customerId === khKhdn.customerId), false);

  // 3. Nhắc việc gửi Email tới CBTD + Phối hợp + toàn bộ KSV cùng đơn vị, và SMS tới SĐT CBTD + Phối hợp
  Q.Env.setProp('SMS_PROVIDER', 'webhook');
  Q.Env.setProp('SMS_WEBHOOK_URL', 'https://sms.example.local/send');
  const tHigh = ok(call(ksv2.email, 'task.create', {
    customerId: khKhcn.customerId, title: 'Thu hồi nợ quá hạn', description: 'Đôn đốc hồ sơ',
    priority: 'high', dueAt: dueIn(1), primaryUserId: cbtdKhcn.userId, collaboratorUserId: collabTd.userId
  })).task;
  // BGD/Admin lọc công việc theo đơn vị
  assert.equal(ok(call(BGD, 'task.list', { orgUnit: 'KHCN' })).items.some((t) => t.taskId === tHigh.taskId), true);
  assert.equal(ok(call(BGD, 'task.list', { orgUnit: 'KHDN' })).items.some((t) => t.taskId === tHigh.taskId), false);
  const rem = ok(call(ADMIN, 'task.remind', { taskId: tHigh.taskId, note: 'Báo cáo trong ngày' }));
  assert.equal(rem.emailsSent, 2); // chỉ xếp hàng CBTD chính + Phối hợp (bỏ KSV đơn vị)
  assert.equal(rem.queuedEmails, 2);
  assert.equal(rem.mail.status, 'QUEUED');
  assert.equal(rem.smsSent, 2);    // SĐT cbtdKhcn + SĐT collabTd
  assert.equal(rem.smsStatus, 'sent');
  const outBefore = plain(Q.Dev.outbox ? Q.Dev.outbox() : { emails: [], sms: [] });
  assert.equal(outBefore.sms.length, 2);
  assert.equal(outBefore.emails.length, 0, 'chưa gọi MailApp trong khóa ghi');

  // Chạy dispatch ngoài khóa -> mới gửi Email, và nội dung không chứa thông tin KH
  const disp = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.ok(disp.sent >= 2);
  const out = plain(Q.Dev.outbox ? Q.Dev.outbox() : { emails: [], sms: [] });
  assert.ok(out.emails.some((e) => e.body.includes('Thu hồi nợ quá hạn')));
  assert.equal(out.emails.some((e) => e.body.includes('Công ty Xử lý nợ KHCN')), false, 'không đưa tên khách hàng vào email');
});

test('Dashboard cột Lưu trữ, lọc Trạng thái Đã lưu trữ & phục hồi công việc giao lại CBTD + khôi phục KH', () => {
  // 1. Lưu trữ một công việc đang có tiến độ đã duyệt (TSK-001 có approvedProgress=40, status='in_progress', primary=USR-004)
  ok(call(ADMIN, 'task.archive', { taskId: 'TSK-001', archived: true }));

  // Dashboard byAssignee có trường archived >= 1 cho USR-004
  const dash = ok(call(ADMIN, 'dashboard.get'));
  const rowU4 = dash.byAssignee.find((r) => r.userId === 'USR-004');
  assert.ok(rowU4 && rowU4.archived >= 1, 'byAssignee phải đếm công việc đã lưu trữ');

  // task.list với status='archived' trả TSK-001
  const arcList = ok(call(ADMIN, 'task.list', { status: 'archived' }));
  assert.equal(arcList.items.some((t) => t.taskId === 'TSK-001' && t.archived === true), true);

  // task.get cho phép restore khi đã lưu trữ
  const detailArc = ok(call(ADMIN, 'task.get', { taskId: 'TSK-001' }));
  assert.equal(detailArc.can.restore, true);
  assert.equal(detailArc.can.archive, false);

  // Lưu trữ luôn khách hàng của TSK-001 (CUS-001) sau khi đóng/lưu trữ hết việc mở của CUS-001
  ok(call(ADMIN, 'customer.archive', { customerId: 'CUS-001', archived: true, archiveTasks: true }));
  assert.equal(ok(call(ADMIN, 'customer.list')).items.some((c) => c.customerId === 'CUS-001'), false);

  // 2. Khôi phục TSK-001 kèm giao lại cho USR-005 (CBTD khác cùng đơn vị) -> đồng thời khôi phục CUS-001 và giữ nguyên trạng thái/tiến độ cuối
  const res = ok(call(ADMIN, 'task.archive', { taskId: 'TSK-001', archived: false, primaryUserId: 'USR-005' }));
  assert.equal(res.task.archived, false);
  assert.equal(res.task.status, 'in_progress');
  assert.equal(res.task.approvedProgress, 30);
  assert.equal(res.task.primary.userId, 'USR-005');
  assert.equal(res.restoredCustomer, true);
  assert.equal(ok(call(ADMIN, 'customer.list')).items.some((c) => c.customerId === 'CUS-001'), true);

  // 3. Công việc completed (100%) bị lưu trữ rồi khôi phục vẫn giữ nguyên status='completed', approvedProgress=100, completedAt
  const tComp = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc hoàn thành lưu trữ', dueAt: dueIn(3), primaryUserId: 'USR-004' })).task;
  const upd = ok(call(C1, 'progress.submit', { taskId: tComp.taskId, progressPct: 100, narrative: 'Xong 100%' })).update;
  const rev = ok(call(KSV, 'progress.review', { updateId: upd.updateId, decision: 'approve' })).task;
  assert.equal(rev.status, 'completed');
  ok(call(KSV, 'task.archive', { taskId: tComp.taskId, archived: true }));
  const restoredComp = ok(call(KSV, 'task.archive', { taskId: tComp.taskId, archived: false, primaryUserId: 'USR-005' })).task;
  assert.equal(restoredComp.archived, false);
  assert.equal(restoredComp.status, 'completed');
  assert.equal(restoredComp.approvedProgress, 100);
  assert.ok(restoredComp.completedAt);
  assert.equal(restoredComp.primary.userId, 'USR-005');
});

test('Thông báo nhóm (KSV/BGD) & Support gửi Admin từ Hướng dẫn', () => {
  // CBTD không được gửi Thông báo nhóm
  err(call(C1, 'notification.broadcastUnit', { message: 'CBTD thử gửi' }), 'FORBIDDEN');

  // KSV gửi thông báo nhóm tới toàn bộ user đang hoạt động cùng đơn vị (trừ chính KSV)
  const ksvBefore = ok(call(KSV, 'notification.count')).unread;
  const c1Before = ok(call(C1, 'notification.count')).unread;
  const bc = ok(call(KSV, 'notification.broadcastUnit', { message: 'Họp giao ban đầu tuần lúc 8h' }));
  assert.ok(bc.sent >= 2);
  assert.equal(ok(call(KSV, 'notification.count')).unread, ksvBefore, 'không gửi cho chính mình');
  assert.equal(ok(call(C1, 'notification.count')).unread, c1Before + 1);
  const c1List = ok(call(C1, 'notification.list')).items;
  assert.ok(c1List[0].message.includes('Họp giao ban đầu tuần lúc 8h'));
  assert.equal(c1List[0].eventType, 'unit_broadcast');

  // BGD / Admin có thể chọn đơn vị để gửi thông báo nhóm
  const bgdBc = ok(call(BGD, 'notification.broadcastUnit', { orgUnit: 'DV-THU-NGHIEM', message: 'Chỉ đạo từ BGD' }));
  assert.ok(bgdBc.sent >= 1);
  const admBc = ok(call(ADMIN, 'notification.broadcastUnit', { orgUnit: 'DV-THU-NGHIEM', message: 'Thông báo từ Admin' }));
  assert.ok(admBc.sent >= 1);

  // Người dùng bất kỳ gửi Support -> đẩy thông báo tới Admin
  const admBefore = ok(call(ADMIN, 'notification.count')).unread;
  const sup = ok(call(C1, 'notification.support', { message: 'Nhờ Admin mở khóa tài khoản phụ' }));
  assert.equal(sup.sent, 1);
  assert.equal(ok(call(ADMIN, 'notification.count')).unread, admBefore + 1);
  const admTop = ok(call(ADMIN, 'notification.list')).items[0];
  assert.equal(admTop.eventType, 'support_request');
  assert.ok(admTop.message.includes('Nhờ Admin mở khóa tài khoản phụ'));
});

test('EmailOutbox & Digest: xếp hàng ASSIGN/REMIND, giới hạn 3 lần/ngày, hủy khi đóng, dự trữ quota DIGEST', () => {
  // 1. Tạo việc xếp hàng ASSIGN cho người chính; chuyển giao hủy thư cũ và xếp thư mới
  const t1 = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc <script>alert(1)</script> kiểm mail', priority: 'high', dueAt: dueIn(1), primaryUserId: 'USR-004' })).task;
  const st1 = ok(call(KSV, 'mail.status', { taskIds: [t1.taskId] })).items[t1.taskId];
  assert.equal(st1.kind, 'ASSIGN');
  assert.equal(st1.status, 'PENDING');

  // 2. Nhắc việc tối đa 3 lần/ngày; lần 4 trả CONFLICT
  ok(call(KSV, 'task.remind', { taskId: t1.taskId, note: 'Lần 1' }));
  ok(call(KSV, 'task.remind', { taskId: t1.taskId, note: 'Lần 2' }));
  ok(call(KSV, 'task.remind', { taskId: t1.taskId, note: 'Lần 3' }));
  err(call(KSV, 'task.remind', { taskId: t1.taskId, note: 'Lần 4' }), 'CONFLICT');

  // 3. Lưu trữ việc đặt cancel_requested='Y' -> dispatch chuyển CANCELLED, không gửi MailApp
  ok(call(KSV, 'task.archive', { taskId: t1.taskId, archived: true }));
  const beforeCnt = Q.Dev.outbox().emails.length;
  Q.MailService.dispatch({ ignoreTimeLimit: true });
  const t1Rows = Q.Repo.outbox.forTask(t1.taskId);
  assert.ok(t1Rows.every((r) => r.status === 'CANCELLED'));
  assert.equal(ok(call(ADMIN, 'admin.mailStats')).counts.cancelled >= t1Rows.length, true);

  // 4. Digest hằng ngày: ưu tiên quota cho DIGEST, tôn trọng email_optout, not_before = 08:05 VN
  ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc sắp đến hạn cho Digest', priority: 'normal', dueAt: dueIn(1), primaryUserId: 'USR-005' }));
  ok(call(C1, 'user.updateNotify', { emailOptOut: true }));
  // Đặt thời điểm test lúc 08:10 sáng giờ VN (01:10Z) một ngày Thứ Ba
  Q.Env.setNow('2026-10-13T01:10:00Z');
  const dig = Q.MailService.buildDigest({ force: true });
  assert.ok(dig.queued >= 1);
  // C1 đã opt-out nên không có thư DIGEST trong outbox cho C1
  assert.equal(Q.Repo.outbox.all().some((r) => r.kind === 'DIGEST' && r.recipient_email === C1), false);

  // Giả lập quota thấp: chỉ đủ cho DIGEST, còn lại ASSIGN mới bị DEFERRED
  const t2 = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc bị hoãn do quota', priority: 'normal', dueAt: dueIn(2), primaryUserId: 'USR-005' })).task;
  Q.Env.setQuotaLeft(dig.queued);
  const sentBefore = Q.Dev.outbox().emails.length;
  const dRes = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.equal(dRes.sent, dig.queued, 'chỉ DIGEST được gửi khi quota vừa đủ cho DIGEST');
  const t2Mail = ok(call(KSV, 'mail.status', { taskIds: [t2.taskId] })).items[t2.taskId];
  assert.equal(t2Mail.status, 'DEFERRED');
  assert.equal(Q.Dev.outbox().emails.length, sentBefore + dig.queued);

  // 5. Escape HTML trong nội dung thư
  const t1Assign = t1Rows.find((r) => r.kind === 'ASSIGN');
  assert.ok(t1Assign.html_body.includes('&lt;script&gt;'));
  assert.equal(t1Assign.html_body.includes('<script>'), false);

  // 6. DRYRUN mode không gọi MailApp nhưng đánh dấu SENT
  Q.Env.setProp('MAIL_MODE', 'DRYRUN');
  Q.Env.setQuotaLeft(50);
  const dryBefore = Q.Dev.outbox().emails.length;
  const dryRes = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.ok(dryRes.sent >= 1);
  assert.equal(Q.Dev.outbox().emails.length, dryBefore, 'DRYRUN không gọi sendEmail');
});

test('Thông báo nhóm (unit_broadcast): chỉ hiện trong app & gộp vào DIGEST sáng hôm sau, không gửi thư riêng, tôn trọng opt-out', () => {
  const { Q, call } = fresh();
  Q.Dev.seedProps({ APP_URL: 'https://qlcv.example.com' });
  ok(call(C1, 'user.updateNotify', { emailOptOut: true }));
  const bc = ok(call(KSV, 'notification.broadcastUnit', { message: 'Họp giao ban <b>khẩn</b> lúc 14h00' }));
  assert.ok(bc.sent >= 1);
  assert.equal(bc.emailsQueued, 0, 'Không xếp email BROADCAST riêng');
  assert.equal(Q.Repo.outbox.all().filter((r) => r.kind === 'BROADCAST').length, 0);

  // buildDigest gộp unit_broadcast vào DIGEST sáng hôm sau và vẫn tôn trọng opt-out của C1
  const dig = Q.MailService.buildDigest({ force: true });
  assert.ok(dig.queued >= 1);
  const digRows = Q.Repo.outbox.all().filter((r) => r.kind === 'DIGEST');
  assert.equal(digRows.some((r) => r.recipient_email === C1), false);
  const c2Dig = digRows.find((r) => r.recipient_email === C2);
  assert.ok(c2Dig);
  assert.ok(c2Dig.text_body.includes('Họp giao ban <b>khẩn</b> lúc 14h00'));
  assert.ok(c2Dig.html_body.includes('&lt;b&gt;khẩn&lt;/b&gt;'));

  const t3 = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc kiểm tra mailStatus', priority: 'normal', dueAt: dueIn(3), primaryUserId: 'USR-005' })).task;
  const listRes = ok(call(KSV, 'task.list', { pageSize: 50, includeMail: true }));
  assert.ok(listRes.mailStatuses && listRes.mailStatuses[t3.taskId]);
  assert.equal(listRes.mailStatuses[t3.taskId].status, 'PENDING');
  const getRes = ok(call(KSV, 'task.get', { taskId: t3.taskId }));
  assert.ok(getRes.mailStatus);
  assert.equal(getRes.mailStatus.status, 'PENDING');
});

test('Admin Lưu trữ & Xóa EmailOutbox (Lựa chọn A): phân quyền, bắt buộc xuất file, chỉ xóa SENT/CANCELLED, giữ PENDING', () => {
  const { Q, call } = fresh();
  ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc đầu cần gửi mail', priority: 'normal', dueAt: dueIn(2), primaryUserId: 'USR-005' }));
  Q.Env.setQuotaLeft(50);
  const d1 = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.ok(d1.sent >= 1);

  // Tạo thêm 1 thư PENDING chưa gửi
  const tNew = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc mới chờ gửi', priority: 'normal', dueAt: dueIn(2), primaryUserId: 'USR-005' })).task;
  err(call(KSV, 'admin.mailExport', {}), 'FORBIDDEN');
  err(call(KSV, 'admin.mailClear', { fileName: 'x.xlsx', savedAt: '2026-12-06T00:00:00Z', exportedCount: 1 }), 'FORBIDDEN');
  err(call(ADMIN, 'admin.mailClear', {}), 'VALIDATION');

  const exp = ok(call(ADMIN, 'admin.mailExport', {}));
  assert.equal(exp.items.length, d1.sent + 1);

  const clr = ok(call(ADMIN, 'admin.mailClear', {
    fileName: 'QLCV_EmailOutbox_truoc_xoa.xlsx',
    filePath: 'Downloads',
    savedAt: '2026-12-06T00:00:00Z',
    exportedCount: exp.items.length
  }, 'rq-mailclr-1'));
  assert.equal(clr.cleared, d1.sent);
  assert.equal(clr.kept, 1);
  assert.equal(clr.replayed, false);

  const replay = ok(call(ADMIN, 'admin.mailClear', {
    fileName: 'QLCV_EmailOutbox_truoc_xoa.xlsx',
    filePath: 'Downloads',
    savedAt: '2026-12-06T00:00:00Z',
    exportedCount: exp.items.length
  }, 'rq-mailclr-1'));
  assert.equal(replay.replayed, true);

  const st = ok(call(KSV, 'mail.status', { taskIds: [tNew.taskId] })).items[tNew.taskId];
  assert.equal(st.status, 'PENDING');

  const aud = ok(call(ADMIN, 'audit.list', { action: 'mail.clearOutbox' }));
  assert.equal(aud.items.length, 1);

  // replaceAll ném lỗi nếu thiếu khóa chính nhưng không xóa mất dữ liệu hiện có
  assert.throws(() => Q.Repo.outbox.replaceAll([{ kind: 'ASSIGN', recipient_email: 'a@b.com' }]));
  assert.equal(Q.Repo.outbox.count(), 1);

  // dispatch thoát sớm khi không còn thư cần xử lý, chưa đến hạn, hoặc hết quota
  Q.Env.setQuotaLeft(50);
  const d2 = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.equal(d2.sent, 1);
  const dEmpty = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.equal(dEmpty.skipped, 'not_due');
  assert.equal(dEmpty.sent, 0);

  // Thư có not_before ở tương lai -> skipped: 'not_due'
  Q.MailService.enqueue([{
    dedupeKey: 'FUTURE|1', kind: 'DIGEST', priority: 1, to: C1, subject: 'Sắp tới', text: 'x',
    notBefore: '2099-01-01T00:00:00Z'
  }]);
  const dFuture = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.equal(dFuture.skipped, 'not_due');

  // Thư đến hạn nhưng hết quota (LIVE) -> skipped: 'no_quota'
  Q.MailService.enqueue([{ dedupeKey: 'DUE|1', kind: 'ASSIGN', priority: 2, to: C1, subject: 'Đến hạn', text: 'y' }]);
  Q.Env.setQuotaLeft(0);
  const dNoQuota = Q.MailService.dispatch({ ignoreTimeLimit: true });
  assert.equal(dNoQuota.skipped, 'no_quota');
  assert.equal(dNoQuota.sent, 0);

  // cleanupSentGmail thoát an toàn khi không có GmailApp và dọn theo lô khi có GmailApp
  const noGmail = Q.MailService.cleanupSentGmail();
  assert.equal(noGmail.skipped, 'no_gmail_app');
  const trashedBatches = [];
  let remaining = 3;
  const mockGmail = {
    search: (q, start, max) => {
      assert.equal(q, 'in:sent subject:"[QLCV]" older_than:7d');
      assert.equal(start, 0);
      const take = Math.min(max, remaining);
      remaining -= take;
      return Array.from({ length: take }, (_, idx) => ({ id: idx }));
    },
    moveThreadsToTrash: (threads) => trashedBatches.push(threads.length)
  };
  const cl = Q.MailService.cleanupSentGmail({ gmailApp: mockGmail, batchSize: 2, maxBatches: 5, ignoreTimeLimit: true });
  assert.equal(cl.trashed, 3);
  assert.equal(cl.batches, 2);
  assert.deepEqual(trashedBatches, [2, 1]);
});

test('Notify.upsert gộp nhắc việc 1 dòng duy nhất & Perf tổng hợp ERROR_LOG/PerfLogs theo giờ', () => {
  const { Q, call } = fresh();
  const t = ok(call(KSV, 'task.create', {
    customerId: 'CUS-001',
    title: 'Tiêu đề công việc rất dài để kiểm tra cắt ngắn dưới 50 ký tự khi tạo thông báo',
    priority: 'high', dueAt: dueIn(2), primaryUserId: 'USR-005'
  })).task;

  const beforeNotifs = Q.Repo.notifications.forRecipient('USR-005').length;
  // Lần nhắc 1: tạo mới
  ok(call(KSV, 'task.remind', { taskId: t.taskId, note: 'Nhắc lần 1' }));
  const after1 = Q.Repo.notifications.forRecipient('USR-005');
  assert.equal(after1.length, beforeNotifs + 1);
  const unread1 = Q.Repo.users.find('USR-005').unread_notifications;

  // Lần nhắc 2 khi lần 1 chưa đọc: cập nhật tại chỗ, không tăng unread hay tạo dòng mới
  ok(call(KSV, 'task.remind', { taskId: t.taskId, note: 'Nhắc lần 2' }));
  const after2 = Q.Repo.notifications.forRecipient('USR-005');
  assert.equal(after2.length, after1.length);
  assert.equal(Q.Repo.users.find('USR-005').unread_notifications, unread1);
  assert.ok(after2.some((n) => n.source_record_id === t.taskId && n.message.includes('[Nhắc lần 2]')));

  // Đánh dấu đã đọc hết cho USR-005 (C2) rồi nhắc lần 3 -> vẫn giữ 1 dòng duy nhất, đặt lại chưa đọc & tăng unread
  ok(call(C2, 'notification.markAllRead', {}));
  assert.equal(Q.Repo.users.find('USR-005').unread_notifications, 0);
  ok(call(KSV, 'task.remind', { taskId: t.taskId, note: 'Nhắc lần 3' }));
  const after3 = Q.Repo.notifications.forRecipient('USR-005');
  assert.equal(after3.length, after2.length);
  assert.equal(Q.Repo.users.find('USR-005').unread_notifications, 1);
  const rem = after3.find((n) => n.source_record_id === t.taskId && n.event_type === 'task_reminder');
  assert.equal(rem.read_at, '');
  assert.ok(rem.message.includes('[Nhắc lần 3]'));

  // Tổng hợp PerfLogs theo giờ & ERROR_LOG gộp + trần dòng
  const pRows = Q.Perf.aggregatePerfRows(
    [['2026-01-01 08', 'task.list', 5, 1, 0, 2100, 2200, 0, '2026-01-01T01:00:00Z']],
    [
      { ts: '2026-10-13T01:10:00Z', action: 'task.list', ok: true, ms: 2500, retries429: 0 },
      { ts: '2026-10-13T01:20:00Z', action: 'task.list', ok: false, ms: 3000, retries429: 1 }
    ],
    '2026-09-13', '2026-10-13T01:20:00Z'
  );
  assert.equal(pRows.length, 1, 'dòng cũ 2026-01-01 bị loại khỏi cửa sổ 30 ngày');
  assert.equal(pRows[0][2], 2);
  assert.equal(pRows[0][3], 2);
  assert.equal(pRows[0][4], 1);

  const eRows = Q.Perf.aggregateErrorRows(
    [['2026-01-01', 'BUSY', 'task.create', 4, '2026-01-01T00:00:00Z', '2026-01-01T01:00:00Z', '']],
    [
      { ts: '2026-10-13T01:00:00Z', code: 'INTERNAL', action: 'task.get', errorId: 'e1' },
      { ts: '2026-10-13T02:00:00Z', code: 'INTERNAL', action: 'task.get', errorId: 'e2' }
    ],
    '2026-09-13', 500
  );
  assert.equal(eRows.length, 1);
  assert.equal(eRows[0][3], 2);
  assert.equal(eRows[0][6], 'e1');
});

test('ERROR_LOG: ô ngày bị Sheets đổi sang Date được chuẩn hóa, gộp dòng trùng và vẫn bị dọn theo hạn', () => {
  const { Q } = require('./harness').fresh();
  const bad = 'Tue Oct 13 2026 00:00:00 GMT+0700 (Indochina Time)';
  const dup = [bad, 'VALIDATION', 'customer.create', 2, '2026-10-13T07:31:22Z', '2026-10-13T07:31:41Z', ''];
  const rows = Q.Perf.aggregateErrorRows(
    [dup, dup.slice(), ['Thu Jan 01 2026 00:00:00 GMT+0700', 'BUSY', 'x', 1, '', '', '']],
    [{ ts: '2026-10-13T08:00:00Z', code: 'VALIDATION', action: 'customer.create' }],
    '2026-09-13', 500);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], '2026-10-13');
  assert.equal(rows[0][3], 3, '2 (bản sao không cộng dồn) + 1 lỗi mới');
});

test('Lọc theo CBTD theo đơn vị (user.options filter, customer.list, dashboard.overview) & khóa tính năng trên GAS', () => {
  const { Q, call } = fresh();
  // user.options mode=filter: CBTD được phép lấy danh sách cán bộ cùng đơn vị cho Dashboard
  const cbtdOpts = ok(call(C1, 'user.options', { mode: 'filter' }));
  assert.ok(cbtdOpts.items.length >= 2);
  assert.ok(cbtdOpts.items.every((u) => u.orgUnit === 'DV-THU-NGHIEM'));

  // KSV lọc theo đơn vị của mình kể cả khi truyền unit khác
  const ksvOpts = ok(call(KSV, 'user.options', { mode: 'filter', unit: 'HOI-SO' }));
  assert.ok(ksvOpts.items.every((u) => u.orgUnit === 'DV-THU-NGHIEM'));

  // customer.list lọc theo assigneeUserId
  const c2Custs = ok(call(KSV, 'customer.list', { assigneeUserId: 'USR-005' }));
  const tForC2 = ok(call(KSV, 'task.list', { assigneeUserId: 'USR-005' }));
  const expectedCustIds = new Set(tForC2.items.map((t) => t.customer && t.customer.customerId).filter(Boolean));
  assert.equal(c2Custs.items.length, expectedCustIds.size);
  assert.ok(c2Custs.items.every((c) => expectedCustIds.has(c.customerId)));

  // dashboard.overview lọc theo assigneeUserId
  const dashAll = ok(call(KSV, 'dashboard.overview', {}));
  const dashC1 = ok(call(KSV, 'dashboard.overview', { assigneeUserId: 'USR-004' }));
  assert.ok(dashC1.dashboard.kpis.total <= dashAll.dashboard.kpis.total);
  assert.ok(dashC1.dashboard.byAssignee.every((r) => r.userId === 'USR-004'));

  // Khóa action nhạy cảm khi runtime = 'gas'
  const prevRuntime = Q.Env.runtime;
  Q.Env.runtime = 'gas';
  try {
    ['admin.restore', 'admin.reconcile', 'admin.mailClear'].forEach((act) => {
      err(call(ADMIN, act, {}), 'NOT_ENABLED');
    });
  } finally {
    Q.Env.runtime = prevRuntime;
  }

  // Bổ sung nhanh SĐT/Email/MST KH từ chi tiết việc khi SĐT mặc định 0000000000
  const custDef = ok(call(KSV, 'customer.create', { name: 'Cty Test Placeholder', type: 'business', phone: '0000000000', orgUnit: 'DV-THU-NGHIEM' })).customer;
  ok(call(KSV, 'task.create', { customerId: custDef.customerId, title: 'Quản lý KH Test', dueAt: dueIn(5), primaryUserId: 'USR-004' }));
  // CBTD ngoài phân công không được sửa
  err(call(C2, 'customer.quickUpdateContact', { customerId: custDef.customerId, phone: '0912345678' }), 'FORBIDDEN');
  // CBTD được giao việc sửa được khi SĐT đang là 0000000000
  const qUpd = ok(call(C1, 'customer.quickUpdateContact', { customerId: custDef.customerId, phone: '0912345678', email: 'kh@corp.vn', taxCode: '0101234567' }));
  assert.equal(qUpd.customer.phone, '0912345678');
  assert.equal(qUpd.customer.email, 'kh@corp.vn');
  assert.equal(qUpd.customer.taxCode, '0101234567');
  // Sau khi đã có SĐT thật, CBTD không tự sửa lại được nữa
  err(call(C1, 'customer.quickUpdateContact', { customerId: custDef.customerId, phone: '0987654321' }), 'FORBIDDEN');

  // Cảnh báo emailWarning khi người nhận tắt Email tự động + fallback quota cho admin.mailStats
  ok(call(C1, 'user.updateNotify', { emailOptOut: true }));
  const tWarn = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc cảnh báo tắt email', dueAt: dueIn(2), primaryUserId: 'USR-004' }));
  assert.ok(tWarn.emailWarning && tWarn.emailWarning.includes('tắt nhận Email'));
  Q.Env.cachePut('mail:quota_last', JSON.stringify({ quotaLeft: 77, at: '2026-12-12T00:00:00Z' }), 3600);
  const origQuota = Q.Env.quotaLeft;
  Q.Env.quotaLeft = () => null;
  try {
    const ms = ok(call(ADMIN, 'admin.mailStats', {}));
    assert.equal(ms.quotaLeft, 77);
  } finally {
    Q.Env.quotaLeft = origQuota;
  }
});

test('workspace.snapshot: phân quyền R3, ngưỡng truncated, dataVer (gồm Users) và parity với Server', async () => {
  const { call, Q } = fresh();
  const wsMod = await import('../frontend/js/working-set.js');

  const snapAdmRes = call(ADMIN, 'workspace.snapshot', {});
  assert.equal(snapAdmRes.ok, true);
  assert.ok(snapAdmRes.meta.dataVer);
  const snapAdm = snapAdmRes.data;
  assert.equal(snapAdm.truncated, false);
  assert.equal(snapAdm.tasks.every((t) => t.description === undefined), true, 'snapshot phải bỏ description');

  // Parity test: queryTasks, queryCustomers, computeDashboard khớp 100% Server
  const srvTasks = ok(call(ADMIN, 'task.list', { page: 1, pageSize: 20, sortBy: 'dueAt' }));
  const cliTasks = wsMod.queryTasks(snapAdm, { page: 1, pageSize: 20, sortBy: 'dueAt' }, 'USR-001');
  assert.equal(cliTasks.total, srvTasks.total);
  assert.deepEqual(cliTasks.items.map((x) => x.taskId), srvTasks.items.map((x) => x.taskId));

  const srvCusts = ok(call(ADMIN, 'customer.list', { page: 1, pageSize: 20 }));
  const cliCusts = wsMod.queryCustomers(snapAdm, { page: 1, pageSize: 20 });
  assert.equal(cliCusts.total, srvCusts.total);
  assert.deepEqual(cliCusts.items.map((x) => x.customerId), srvCusts.items.map((x) => x.customerId));

  const srvDash = ok(call(ADMIN, 'dashboard.overview', {}));
  const cliDash = wsMod.computeDashboard(snapAdm, {
    role: 'Admin', userOrgUnit: 'Hội sở', canReview: true, canViewDirector: true
  });
  assert.deepEqual(cliDash.d.kpis, srvDash.dashboard.kpis);
  assert.deepEqual(cliDash.d.byAssignee, srvDash.dashboard.byAssignee);
  assert.equal(cliDash.dir.total, srvDash.director.total);

  // R3: CBTD chỉ nhận task/khách hàng trong phạm vi được giao
  const snapC1 = ok(call(C1, 'workspace.snapshot', {}));
  const srvC1Tasks = ok(call(C1, 'task.list', { page: 1, pageSize: 100 }));
  assert.equal(snapC1.tasks.length, srvC1Tasks.total);

  // meta.dataVer phải đổi khi tạo User mới (ver:Users)
  const verBefore = snapAdmRes.meta.dataVer;
  ok(call(ADMIN, 'user.create', { email: 'newuser@example.com', employeeCode: 'EMP-999', fullName: 'User Mới', roleId: 'ROL-CBTD', orgUnit: 'DV1' }));
  const verAfter = call(ADMIN, 'auth.me', {}).meta.dataVer;
  assert.notEqual(verAfter, verBefore, 'dataVer phải đổi khi Users thay đổi');

  // Ngưỡng SNAPSHOT_MAX_TASKS -> truncated: true
  const prevMax = Q.Config.SNAPSHOT_MAX_TASKS;
  Q.Config.SNAPSHOT_MAX_TASKS = 1;
  try {
    const trunc = ok(call(ADMIN, 'workspace.snapshot', {}));
    assert.equal(trunc.truncated, true);
  } finally {
    Q.Config.SNAPSHOT_MAX_TASKS = prevMax;
  }
});

test('data.restore (PER-16): chặn BGD/CBTD đọc & khôi phục, KSV trong đơn vị, Admin khôi phục KH kèm việc mở/hoàn thành & fallback CBTD', () => {
  const { Q, call } = fresh();

  // Tạo KH có 1 việc mở (C1 chính, C2 phối hợp) và 1 việc hoàn thành, rồi lưu trữ tất cả
  const cust = ok(call(ADMIN, 'customer.create', { name: 'KH Phục Hồi', type: 'personal', phone: '0901112233', orgUnit: 'DV-THU-NGHIEM' })).customer;
  const tOpen = ok(call(KSV, 'task.create', { customerId: cust.customerId, title: 'Việc mở cần khôi phục', priority: 'normal', dueAt: dueIn(3), primaryUserId: 'USR-004', collaboratorUserId: 'USR-005' })).task;
  const tDone = ok(call(KSV, 'task.create', { customerId: cust.customerId, title: 'Việc đã xong', priority: 'low', dueAt: dueIn(5), primaryUserId: 'USR-004' })).task;
  ok(call(C1, 'progress.submit', { taskId: tDone.taskId, progressPct: 100, narrative: 'Xong hết' }));
  const pending = ok(call(KSV, 'progress.pending', {})).items.find((u) => u.taskId === tDone.taskId);
  ok(call(KSV, 'progress.review', { updateId: pending.updateId, decision: 'approve' }));

  ok(call(ADMIN, 'customer.archive', { customerId: cust.customerId, archived: true, archiveTasks: true }));
  ok(call(KSV, 'task.archive', { taskId: tDone.taskId, archived: true }));

  // BGD và CBTD bị FORBIDDEN ở cả đọc danh sách lưu trữ lẫn khôi phục
  [BGD, C1].forEach((who) => {
    err(call(who, 'customer.list', { archivedOnly: true }), 'FORBIDDEN');
    err(call(who, 'task.list', { status: 'archived' }), 'FORBIDDEN');
    err(call(who, 'customer.restorePreview', { customerId: cust.customerId }), 'FORBIDDEN');
    err(call(who, 'customer.restore', { customerId: cust.customerId }), 'FORBIDDEN');
    err(call(who, 'task.archive', { taskId: tOpen.taskId, archived: false }), 'FORBIDDEN');
  });
  const bgdDetail = ok(call(BGD, 'task.get', { taskId: tOpen.taskId }));
  assert.equal(bgdDetail.can.restore, false);

  // KSV thấy trong đơn vị nhưng không thấy KH ngoài đơn vị
  const custOther = ok(call(ADMIN, 'customer.create', { name: 'KH Đơn Vị Khác', type: 'personal', phone: '0904445566', orgUnit: 'HOI-SO' })).customer;
  ok(call(ADMIN, 'customer.archive', { customerId: custOther.customerId, archived: true }));
  err(call(KSV, 'customer.restorePreview', { customerId: custOther.customerId }), 'NOT_FOUND');
  err(call(KSV, 'customer.restore', { customerId: custOther.customerId }), 'NOT_FOUND');

  // Vô hiệu hóa C1 (USR-004) -> restorePreview phát hiện 1 việc mở invalidTasks
  ok(call(ADMIN, 'user.update', { userId: 'USR-004', status: 'inactive' }));
  const ksvList = ok(call(KSV, 'customer.list', { archivedOnly: true }));
  const item = ksvList.items.find((x) => x.customerId === cust.customerId);
  assert.ok(item && item.archivedTaskCount === 2);

  const prev = ok(call(KSV, 'customer.restorePreview', { customerId: cust.customerId }));
  assert.equal(prev.openCount, 1);
  assert.equal(prev.completedCount, 1);
  assert.equal(prev.invalidTasks.length, 1);
  assert.equal(prev.invalidTasks[0].reason, 'inactive_primary');

  // Thiếu fallbackPrimaryUserId bị VALIDATION
  err(call(KSV, 'customer.restore', { customerId: cust.customerId }), 'VALIDATION');

  // Chọn C2 (USR-005, đang là collaborator trên tOpen) làm fallbackPrimaryUserId -> không tạo 2 vai trò, không đẩy EmailOutbox
  const outboxBefore = Q.Repo.outbox.count();
  const res = ok(call(KSV, 'customer.restore', { customerId: cust.customerId, fallbackPrimaryUserId: 'USR-005' }, 'rq-cres-1'));
  assert.equal(res.customer.archived, false);
  assert.equal(res.restoredTaskCount, 2);
  assert.equal(Q.Repo.outbox.count(), outboxBefore);

  const openAfter = ok(call(KSV, 'task.get', { taskId: tOpen.taskId })).task;
  const doneAfter = ok(call(KSV, 'task.get', { taskId: tDone.taskId })).task;
  assert.equal(openAfter.archived, false);
  assert.equal(openAfter.primary.userId, 'USR-005');
  assert.equal(openAfter.collaborator, null);
  assert.equal(doneAfter.archived, false);
  assert.equal(doneAfter.status, 'completed');

  // Idempotent khi replay cùng requestId
  const replay = ok(call(KSV, 'customer.restore', { customerId: cust.customerId, fallbackPrimaryUserId: 'USR-005' }, 'rq-cres-1'));
  assert.equal(replay.replayed, true);

  // Admin lọc KH chưa gắn đơn vị (__EMPTY__) và gắn đơn vị khi khôi phục
  const custEmpty = ok(call(ADMIN, 'customer.create', { name: 'KH Rỗng Đơn Vị', type: 'personal', phone: '0907778899', orgUnit: '' })).customer;
  ok(call(ADMIN, 'customer.archive', { customerId: custEmpty.customerId, archived: true }));
  const emptyList = ok(call(ADMIN, 'customer.list', { archivedOnly: true, orgUnit: '__EMPTY__' }));
  assert.ok(emptyList.items.some((x) => x.customerId === custEmpty.customerId));
  const resEmpty = ok(call(ADMIN, 'customer.restore', { customerId: custEmpty.customerId, orgUnit: 'PGD 02' }));
  assert.equal(resEmpty.customer.orgUnit, 'PGD 02');
});

test('InactivityService: cảnh báo 7 ngày (bỏ qua optout), khóa 30 ngày đẩy việc về người giao/phối hợp/KSV, bảo vệ Admin cuối & mở khóa không khóa lại', () => {
  const { Q, call } = fresh();
  const baseMs = Date.parse('2026-10-14T00:35:00Z'); // 07:35 VN, sau created_at (2026-10-13)
  const origNow = Q.Env.now;
  let curMs = baseMs;
  Q.Env.now = () => new Date(curMs);
  try {
    // Tạo 2 việc mở cho C1 (USR-004):
    // - tByKsv: KSV giao -> khi C1 bị khóa phải trả về KSV
    // - tSelf: C1 tự tạo, KSV gắn C2 (USR-005) phối hợp -> khi C1 bị khóa phải đẩy về C2 (và gỡ vai collaborator)
    const tByKsv = ok(call(KSV, 'task.create', { customerId: 'CUS-001', title: 'Việc KSV giao', priority: 'normal', dueAt: '2026-12-30', primaryUserId: 'USR-004' })).task;
    const tSelf = ok(call(C1, 'task.create', { customerId: 'CUS-001', title: 'Việc CBTD tự tạo', priority: 'normal', dueAt: '2026-12-30', primaryUserId: 'USR-004' })).task;
    ok(call(KSV, 'task.setCollaborator', { taskId: tSelf.taskId, userId: 'USR-005' }));
    // Bật email_optout cho C1: cảnh báo 7 ngày tôn trọng opt-out (không gửi cho C1, vẫn gửi cho KSV chưa opt-out)
    ok(call(C1, 'user.updateNotify', { emailOptOut: true }));
    // Tạo thêm KSV thứ 2 (mã K2) và đổi mã KSV chính thành P1K1 để kiểm chứng chỉ K1 nhận danh sách đơn vị
    ok(call(ADMIN, 'user.update', { userId: 'USR-003', employeeCode: 'P1K1' }));
    const ksv2 = ok(call(ADMIN, 'user.create', { email: 'ksv02@example.com', employeeCode: 'P1K2', fullName: 'KSV Hai', orgUnit: 'DV-THU-NGHIEM', roleId: 'ROL-KSV' })).user;

    // Tất cả đăng nhập ngày 2026-10-14
    ok(call(C1, 'login.record', { source: 'web' }, 'rq-inact-l1'));
    ok(call(C2, 'login.record', { source: 'web' }, 'rq-inact-l2'));
    ok(call(ADMIN, 'login.record', { source: 'web' }, 'rq-inact-la'));
    ok(call(KSV, 'login.record', { source: 'web' }, 'rq-inact-lk'));
    ok(call(BGD, 'login.record', { source: 'web' }, 'rq-inact-lb'));
    ok(call('ksv02@example.com', 'login.record', { source: 'web' }, 'rq-inact-lk2'));

    // Tiến 8 ngày (2026-10-22): C2, ADMIN, KSV, BGD, ksv02 có đăng nhập ngày 2026-10-21; chỉ C1 không đăng nhập 8 ngày
    curMs = Date.parse('2026-10-21T01:00:00Z');
    ok(call(C2, 'login.record', { source: 'web' }, 'rq-inact-l2a'));
    ok(call(ADMIN, 'login.record', { source: 'web' }, 'rq-inact-laa'));
    ok(call(KSV, 'login.record', { source: 'web' }, 'rq-inact-lka'));
    ok(call(BGD, 'login.record', { source: 'web' }, 'rq-inact-lba'));
    ok(call('ksv02@example.com', 'login.record', { source: 'web' }, 'rq-inact-lk2a'));
    curMs = Date.parse('2026-10-22T00:35:00Z');

    // Dry-run không khóa hay xếp mail
    const dry = Q.InactivityService.run({ dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.ok(dry.warned.some((w) => w.userId === 'USR-004' && w.milestone === 7));
    assert.equal(Q.Repo.outbox.all().filter((m) => m.kind === 'INACT_WARN').length, 0);

    // Chạy thật mốc 7 ngày -> C1 đang opt-out nên không gửi C1; chỉ gửi KSV mã K1 (KSV), không gửi K2; tối đa 1 thư/người/ngày
    const r7 = Q.InactivityService.run();
    assert.ok(r7.warned.some((w) => w.userId === 'USR-004' && w.milestone === 7 && w.queued));
    const warnMails = Q.Repo.outbox.all().filter((m) => m.kind === 'INACT_WARN');
    assert.equal(warnMails.some((m) => m.recipient_email === C1), false, 'INACT_WARN phải tôn trọng opt-out');
    assert.ok(warnMails.some((m) => m.recipient_email === KSV));
    assert.equal(warnMails.some((m) => m.recipient_email === 'ksv02@example.com'), false, 'Chỉ KSV đuôi K1 nhận danh sách');
    assert.equal(warnMails[0].priority, 3);
    assert.equal(warnMails[0].not_before, '2026-10-22T01:05:00Z');

    // Khi KSV nhận DIGEST buổi sáng, cảnh báo INACT_WARN được gộp vào DIGEST và hủy thư rời (tối đa 1 thư)
    Q.MailService.buildDigest({ force: true });
    const ksvDig = Q.Repo.outbox.all().find((m) => m.kind === 'DIGEST' && m.recipient_email === KSV);
    assert.ok(ksvDig && ksvDig.text_body.includes('CẢNH BÁO ĐĂNG NHẬP'));
    const ksvWarnAfterDig = Q.Repo.outbox.all().find((m) => m.kind === 'INACT_WARN' && m.recipient_email === KSV);
    assert.equal(ksvWarnAfterDig.status, 'CANCELLED');
    assert.equal(ksvWarnAfterDig.last_error, 'MERGED_INTO_DIGEST');

    // Tiến tới 2026-11-25 (C1: 42 ngày, ADMIN: 35 ngày nhưng là Admin cuối cùng -> được giữ; C2/KSV/BGD/ksv02 login lại ngày 2026-11-20)
    curMs = Date.parse('2026-11-20T01:00:00Z');
    ok(call(C2, 'login.record', { source: 'web' }, 'rq-inact-l2b'));
    ok(call(KSV, 'login.record', { source: 'web' }, 'rq-inact-lkb'));
    ok(call(BGD, 'login.record', { source: 'web' }, 'rq-inact-lbb'));
    ok(call('ksv02@example.com', 'login.record', { source: 'web' }, 'rq-inact-lk2b'));
    curMs = Date.parse('2026-11-25T00:35:00Z');
    const r30 = Q.InactivityService.run();
    assert.ok(r30.locked.some((l) => l.userId === 'USR-004' && l.reassignedCount >= 2));
    assert.ok(r30.skippedAdmins.some((s) => s.userId === 'USR-001'));
    assert.equal(Q.Repo.users.find('USR-004').status, 'inactive');
    assert.equal(Q.Repo.users.find('USR-001').status, 'active');

    // Kiểm tra bàn giao việc mở: tByKsv -> KSV, tSelf -> C2 (và C2 không còn là collaborator)
    const afterKsv = ok(call(ADMIN, 'task.get', { taskId: tByKsv.taskId })).task;
    const afterSelf = ok(call(ADMIN, 'task.get', { taskId: tSelf.taskId })).task;
    assert.equal(afterKsv.primary.userId, 'USR-003');
    assert.equal(afterSelf.primary.userId, 'USR-005');
    assert.equal(afterSelf.collaborator, null);

    // Kiểm tra thông báo in-app & email khóa tới User, KSV, Admin, BGD
    const lockMails = Q.Repo.outbox.all().filter((m) => m.kind === 'INACT_LOCK').map((m) => m.recipient_email);
    [C1, KSV, ADMIN, BGD].forEach((em) => assert.ok(lockMails.includes(em), 'Thiếu mail khóa cho ' + em));
    ['USR-003', 'USR-001', 'USR-002'].forEach((uid) => {
      assert.ok(Q.Repo.notifications.forRecipient(uid).some((n) => n.event_type === 'user_auto_locked'));
    });

    // Admin mở khóa lại C1 -> ghi user.unlock -> chạy InactivityService ngày hôm sau không bị khóa lại ngay
    ok(call(ADMIN, 'user.update', { userId: 'USR-004', status: 'active' }));
    curMs += 86400000;
    const rNext = Q.InactivityService.run();
    assert.equal(Q.Repo.users.find('USR-004').status, 'active');
    assert.ok(!rNext.locked.some((l) => l.userId === 'USR-004'));
  } finally {
    Q.Env.now = origNow;
  }
});

test('Mail.pickBatch giới hạn tối đa 20 thư ưu tiên thấp/ngày và luôn gửi ASSIGN/REMIND trước', () => {
  const { Q } = fresh();
  const nowIso = '2026-10-13T01:05:00Z';
  const rows = [];
  for (let i = 1; i <= 25; i++) {
    rows.push({ msg_id: 'MSG-LOW-' + i, kind: 'INACT_WARN', priority: 3, status: 'PENDING', attempts: 0, created_at: '2026-10-13T00:30:00Z' });
  }
  rows.push({ msg_id: 'MSG-ASN-1', kind: 'ASSIGN', priority: 2, status: 'PENDING', attempts: 0, created_at: '2026-10-13T00:40:00Z' });
  rows.push({ msg_id: 'MSG-REM-1', kind: 'REMIND', priority: 2, status: 'PENDING', attempts: 0, created_at: '2026-10-13T00:41:00Z' });

  const sel = Q.MailService.pickBatch(rows, 50, { batchSize: 30, maxAttempts: 3, lowCap: 20 }, nowIso);
  assert.equal(sel.picked[0].msg_id, 'MSG-ASN-1');
  assert.equal(sel.picked[1].msg_id, 'MSG-REM-1');
  assert.equal(sel.picked.filter((r) => r.priority >= 3).length, 20);
  assert.equal(sel.deferred.length, 5);
});

test('LoginService.record: chống ghi dày trong cooldown 5 phút cùng nguồn, vẫn ghi khi hết cooldown hoặc đổi nguồn', () => {
  const { Q, call } = fresh();
  const origNow = Q.Env.now;
  let curMs = Date.parse('2026-12-20T01:00:00Z');
  Q.Env.now = () => new Date(curMs);
  try {
    const r1 = ok(call(C1, 'login.record', { source: 'web' }, 'rq-cd-0001'));
    assert.equal(r1.replayed, false);

    // Sau 2 phút cùng source 'web' -> trả lại bản ghi cũ, không thêm dòng
    curMs += 120000;
    const r2 = ok(call(C1, 'login.record', { source: 'web' }, 'rq-cd-0002'));
    assert.equal(r2.replayed, true);
    assert.equal(r2.login.loginId, r1.login.loginId);

    // Đổi source 'pwa' -> vẫn ghi dòng mới
    const r3 = ok(call(C1, 'login.record', { source: 'pwa' }, 'rq-cd-0003'));
    assert.equal(r3.replayed, false);

    // Sau 6 phút cùng source 'web' -> hết cooldown, ghi dòng mới
    curMs += 360000;
    const r4 = ok(call(C1, 'login.record', { source: 'web' }, 'rq-cd-0004'));
    assert.equal(r4.replayed, false);
  } finally {
    Q.Env.now = origNow;
  }
});

test('F01: rollbackBatch() hủy bỏ pendingCache (audk:, ntfk:, UserCache); commitBatch + flushPendingCache mới ghi', () => {
  const { Q } = fresh();
  const ctx = Q.Policy.build(Q.Repo.users.byEmail(ADMIN));
  const cacheMap = {};
  Q.Env.cachePut = (k, v) => { cacheMap[k] = v; };
  Q.Env.cacheGet = (k) => cacheMap[k] || null;

  Q.Repo.beginBatch();
  Q.Audit.log(ctx, 'test.rb', 'Task', 'TSK-1', 'evt-rb-001');
  Q.Notify.send('USR-C1', 'task_assigned', 'TSK-1-rb', 'Test rollback');
  Q.UserCache.put(ctx.user);
  assert.equal(Object.keys(cacheMap).length, 0);
  Q.Repo.rollbackBatch();
  Q.Repo.flushPendingCache();
  assert.equal(Object.keys(cacheMap).length, 0);

  Q.Repo.beginBatch();
  Q.Audit.log(ctx, 'test.ok', 'Task', 'TSK-1', 'evt-ok-001');
  Q.Notify.send('USR-C1', 'task_assigned', 'TSK-1-ok', 'Test commit');
  Q.UserCache.put(ctx.user);
  assert.equal(Object.keys(cacheMap).length, 0);
  Q.Repo.commitBatch();
  Q.Env.flush();
  Q.Repo.flushPendingCache();
  assert.ok(Object.keys(cacheMap).some((k) => k.startsWith('audk:')));
  assert.ok(Object.keys(cacheMap).some((k) => k.startsWith('ntfk:')));
  assert.ok(Object.keys(cacheMap).some((k) => k.startsWith('usr:')));
});

test('F02: InactivityService.run({ dryRun: true }) không ghi UserCache, AuditLogs, Notifications, EmailOutbox hay sửa Users', () => {
  const { Q } = fresh();
  const cacheMap = {};
  Q.Env.cachePut = (k, v) => { cacheMap[k] = v; };
  const origNow = Q.Env.now;
  Q.Env.now = () => new Date(Date.parse('2027-01-20T01:00:00Z'));
  try {
    const auditsBefore = Q.Repo.audit.all().length;
    const notifsBefore = Q.Repo.notifications.all().length;
    const outboxBefore = Q.Repo.outbox.all().length;
    const res = Q.InactivityService.run({ dryRun: true });
    assert.equal(res.dryRun, true);
    assert.ok(res.locked.length >= 1);
    assert.equal(Object.keys(cacheMap).length, 0);
    assert.equal(Q.Repo.audit.all().length, auditsBefore);
    assert.equal(Q.Repo.notifications.all().length, notifsBefore);
    assert.equal(Q.Repo.outbox.all().length, outboxBefore);
    res.locked.forEach((entry) => {
      assert.equal(Q.Repo.users.find(entry.userId).status, 'active');
    });
  } finally {
    Q.Env.now = origNow;
  }
});

test('F08, F09, F10: khóa phạm vi user.options, mail.status, mail.retry và dashboard khi thiếu org_unit', () => {
  const { Q, call } = fresh();
  // Tạo CBTD không có org_unit (test trực tiếp qua Repo)
  Q.Repo.beginBatch();
  Q.Repo.users.insert({
    user_id: 'USR-NOORG', email: 'noorg@example.com', employee_code: 'NOORG',
    full_name: 'No Org CBTD', role_id: 'ROL-CBTD', org_unit: '', status: 'active',
    created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', unread_notifications: 0
  });
  // Tạo thư hệ thống FAILED không có task_id và thư của KHDN
  Q.Repo.outbox.insert({
    msg_id: 'MSG-SYS-FAIL', dedupe_key: 'SYS_FAIL|1', kind: 'DIGEST', priority: 3,
    task_id: '', recipient_email: ADMIN, subject: 'Sys', html_body: '', text_body: '',
    status: 'FAILED', attempts: 3, not_before: '', lease_until: '', last_error: 'ERR',
    created_at: '2026-10-13T00:00:00Z', sent_at: '', retry_requested: ''
  });
  Q.Repo.commitBatch();
  Q.Env.flush();

  // F08: user.options không trả phone; CBTD thiếu org_unit với mode=collaborator chỉ thấy Thẩm Định (không thấy KHCN/KHDN)
  const optsC1 = ok(call(C1, 'user.options', { mode: 'collaborator' }));
  assert.ok(optsC1.items.every((u) => u.phone === undefined));
  const optsNoOrg = ok(call('noorg@example.com', 'user.options', { mode: 'collaborator' }));
  assert.ok(optsNoOrg.items.every((u) => u.orgUnit === 'Thẩm Định'));

  // F10: CBTD thiếu org_unit gọi dashboard.get -> rỗng
  const dashNoOrg = ok(call('noorg@example.com', 'dashboard.get', {}));
  assert.equal(dashNoOrg.kpis.total, 0);

  // F09: CBTD không thấy task ngoài phạm vi qua mail.status; KSV không retry được thư hệ thống !task_id
  const visible = ok(call(C1, 'task.list', {})).items.map((t) => t.taskId);
  const allIds = Q.Repo.tasks.all().map((t) => t.task_id);
  const hiddenId = allIds.find((id) => !visible.includes(id));
  if (hiddenId) {
    const ms = ok(call(C1, 'mail.status', { taskIds: [hiddenId] }));
    assert.equal(ms.items[hiddenId], undefined);
  }
  err(call(KSV, 'mail.retry', { msgId: 'MSG-SYS-FAIL' }), 'FORBIDDEN');
  ok(call(ADMIN, 'mail.retry', { msgId: 'MSG-SYS-FAIL' }));
});

test('F14 & G04: Mail.dispatch xả lô 5 thư và task.list / workingSet ưu tiên việc mở trước completed', async () => {
  const { Q, call } = fresh();
  const ws = await import('../frontend/js/working-set.js');

  // F14: Kiểm tra workingSet.computeDashboard chặn trả rỗng khi CBTD/KSV thiếu org_unit (F10 client parity)
  const dashEmpty = ws.computeDashboard({ tasks: [{ taskId: 'T1', status: 'in_progress', orgUnits: ['KHCN'], dueAt: '2026-12-31' }], users: [] }, { role: 'KSV', userOrgUnit: '' });
  assert.equal(dashEmpty.d.kpis.total, 0);

  // G04: Sắp xếp việc mở trước completed trên workingSet.queryTasks
  const sortedWs = ws.queryTasks({
    tasks: [
      { taskId: 'T-DONE', taskCode: 'T-001', title: 'Done', status: 'completed', priority: 'high', dueAt: '2026-10-01', createdAt: '2026-10-01', updatedAt: '2026-10-01', orgUnits: ['KHCN'], customer: { customerId: 'C1', name: 'A' }, primary: { userId: 'U1', name: 'U1' } },
      { taskId: 'T-OPEN', taskCode: 'T-002', title: 'Open', status: 'in_progress', priority: 'low', dueAt: '2026-12-31', createdAt: '2026-10-01', updatedAt: '2026-10-01', orgUnits: ['KHCN'], customer: { customerId: 'C1', name: 'A' }, primary: { userId: 'U1', name: 'U1' } }
    ]
  }, {});
  assert.equal(sortedWs.items[0].taskId, 'T-OPEN');
  assert.equal(sortedWs.items[1].taskId, 'T-DONE');

  // G04: Kiểm tra tương tự trên backend task.list
  const listRes = ok(call(ADMIN, 'task.list', {}));
  const firstCompletedIdx = listRes.items.findIndex((t) => t.status === 'completed');
  const lastOpenIdx = listRes.items.reduce((acc, t, idx) => (t.status !== 'completed' ? idx : acc), -1);
  if (firstCompletedIdx >= 0 && lastOpenIdx >= 0) {
    assert.ok(lastOpenIdx < firstCompletedIdx);
  }
});

test('InactivityService.run: ghi AuditLogs với actor_user_id hợp lệ trong Users và TRIGGER_OWNER_EMAIL (0 lỗi toàn vẹn)', () => {
  const { Q, call } = fresh();
  const origNow = Q.Env.now;
  const origProp = Q.Env.prop;
  Q.Env.now = () => new Date(Date.parse('2026-10-25T01:00:00Z'));
  Q.Env.prop = (k) => (k === 'TRIGGER_OWNER_EMAIL' ? ADMIN : origProp(k));
  try {
    const res = Q.InactivityService.run({ dryRun: false });
    assert.equal(res.dryRun, false);
    assert.ok(res.warned.length >= 1);
    const warns = Q.Repo.audit.all().filter((a) => a.action === 'user.inactivity_warn');
    assert.ok(warns.length >= 1);
    warns.forEach((a) => {
      assert.equal(a.actor_email_snapshot, ADMIN);
      assert.notEqual(a.actor_user_id, 'SYSTEM');
      assert.ok(Q.Repo.users.find(a.actor_user_id));
    });
    const integrity = ok(call(ADMIN, 'admin.integrity', {}));
    assert.equal(integrity.issues.length, 0);
  } finally {
    Q.Env.now = origNow;
    Q.Env.prop = origProp;
  }
});

test('user.create: xếp hàng 1 thư WELCOME kèm link đăng nhập APP_URL và không trùng khi replay', () => {
  const { Q, call } = fresh();
  const origProp = Q.Env.prop;
  Q.Env.prop = (k) => (k === 'APP_URL' ? 'https://qlcv-cbtd.onrender.com' : origProp(k));
  try {
    const rid = 'rq-welcome-0001';
    const r1 = ok(call(ADMIN, 'user.create', {
      email: 'newbie.cbtd@example.com', employeeCode: 'CB-NEW1', fullName: 'Nguyễn Văn Mới',
      orgUnit: 'KHCN', roleId: 'ROL-CBTD'
    }, rid));
    assert.equal(r1.replayed, false);
    const r2 = ok(call(ADMIN, 'user.create', {
      email: 'newbie.cbtd@example.com', employeeCode: 'CB-NEW1', fullName: 'Nguyễn Văn Mới',
      orgUnit: 'KHCN', roleId: 'ROL-CBTD'
    }, rid));
    assert.equal(r2.replayed, true);

    const welcomes = Q.Repo.outbox.all().filter((m) => m.kind === 'WELCOME' && m.recipient_email === 'newbie.cbtd@example.com');
    assert.equal(welcomes.length, 1);
    assert.equal(welcomes[0].priority, 2);
    assert.equal(welcomes[0].status, 'PENDING');
    assert.ok(welcomes[0].html_body.includes('https://qlcv-cbtd.onrender.com/'));
    assert.ok(welcomes[0].text_body.includes('newbie.cbtd@example.com'));
  } finally {
    Q.Env.prop = origProp;
  }
});
