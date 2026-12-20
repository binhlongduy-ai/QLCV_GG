'use strict';
/**
 * Quy tắc "chỉ thông báo đúng người có trách nhiệm trong cùng đơn vị" cho thông báo Tiến độ chờ duyệt
 * (Q.Assignments.reviewersFor, 25_Assignments.js):
 *  - Mọi KSV đang hoạt động cùng đơn vị với người gửi báo cáo (so sánh org_unit không phân biệt hoa thường/khoảng trắng).
 *  - Đơn vị không có KSV đang hoạt động -> mọi Admin đang hoạt động.
 *  - Không bao giờ gửi sang KSV đơn vị khác; không gồm chính người gửi.
 *  - Người được giao (kể cả người phối hợp khác đơn vị) vẫn nhận thông báo về công việc của mình.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { fresh } = require('./harness');

const { Q, call, reset } = fresh();
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r.error)); return r.data; };
const ids = (users) => Array.from(users, (u) => String(u.user_id)).sort();

test.beforeEach(() => reset());

/** Thêm người dùng đang hoạt động trực tiếp vào kho (bỏ qua API để dựng tình huống nhiều đơn vị). */
function addUser(id, role, unit, status) {
  Q.Store.insert('Users', {
    user_id: id, email: id.toLowerCase() + '@example.com', employee_code: id, full_name: id, role_id: role,
    org_unit: unit, status: status || 'active', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z',
    unread_notifications: 0
  });
}

test('chỉ KSV cùng đơn vị nhận; KSV đơn vị khác và Admin không nhận', () => {
  addUser('USR-101', 'ROL-KSV', 'PGD 02');
  addUser('USR-102', 'ROL-KSV', 'pgd 02 ');          // cùng đơn vị, khác hoa thường/khoảng trắng
  addUser('USR-103', 'ROL-KSV', 'KHDN');
  addUser('USR-104', 'ROL-KSV', 'PGD 02', 'inactive');
  addUser('USR-105', 'ROL-CBTD', 'PGD 02');
  const submitter = Q.Store.find('Users', 'USR-105');
  assert.deepEqual(ids(Q.Assignments.reviewersFor(submitter)), ['USR-101', 'USR-102']);
});

test('đơn vị không có KSV: chỉ Admin nhận, không lan sang KSV đơn vị khác', () => {
  addUser('USR-111', 'ROL-CBTD', 'KHCN');
  addUser('USR-112', 'ROL-KSV', 'KHDN');
  const admins = ids(Q.Store.all('Users').filter((u) => u.role_id === 'ROL-ADMIN' && u.status === 'active'));
  assert.deepEqual(ids(Q.Assignments.reviewersFor(Q.Store.find('Users', 'USR-111'))), admins);
});

test('Admin gửi báo cáo từ đơn vị không có KSV: Admin khác nhận, không gồm chính mình, không lan sang KSV', () => {
  addUser('USR-121', 'ROL-ADMIN', 'Hội sở');
  addUser('USR-122', 'ROL-ADMIN', 'Hội sở');
  addUser('USR-123', 'ROL-KSV', 'PGD 02');
  const got = ids(Q.Assignments.reviewersFor(Q.Store.find('Users', 'USR-121')));
  assert.ok(got.indexOf('USR-121') < 0, 'không gồm người gửi');
  assert.ok(got.indexOf('USR-123') < 0, 'không gửi KSV đơn vị khác');
  assert.ok(got.indexOf('USR-122') >= 0, 'Admin khác nhận');
});

test('qua API: KSV đơn vị khác không nhận; người phối hợp Thẩm Định vẫn nhận vì được giao', () => {
  addUser('USR-131', 'ROL-KSV', 'KHDN');
  addUser('USR-132', 'ROL-CBTD', 'Thẩm Định');
  ok(call('ksv01@example.com', 'task.create', {
    title: 'Việc có phối hợp Thẩm Định', customerId: 'CUS-001', primaryUserId: 'USR-004',
    collaboratorUserId: 'USR-132', dueAt: '2026-12-01'
  }));
  const task = Q.Store.all('Tasks').filter((t) => t.title === 'Việc có phối hợp Thẩm Định')[0];
  const upd = ok(call('cbtd01@example.com', 'progress.submit', { taskId: task.task_id, progressPct: 40, narrative: 'Báo cáo kiểm thử phạm vi' })).update;
  const recipients = Q.Store.all('Notifications')
    .filter((n) => n.event_type === 'progress_submitted' && n.source_record_id === upd.updateId)
    .map((n) => String(n.recipient_user_id));
  const sorted = Array.from(recipients).sort();
  assert.deepEqual(sorted, ['USR-003', 'USR-132']);   // KSV cùng đơn vị + người phối hợp; không Admin, không KSV KHDN
});

test('KSV chỉ ghi được công việc có người phụ trách chính thuộc đơn vị mình; đơn vị phối hợp chỉ xem', () => {
  const me = Q.Store.find('Users', 'USR-002');            // ksv01
  addUser('USR-141', 'ROL-CBTD', me.org_unit);
  addUser('USR-142', 'ROL-CBTD', me.org_unit);
  const admin = ids(Q.Store.all('Users').filter((u) => u.role_id === 'ROL-ADMIN'))[0];
  const adminEmail = Q.Store.find('Users', admin).email;
  const created = ok(call(adminEmail, 'task.create', {
    title: 'Việc của Thẩm Định, PGD phối hợp', customerId: 'CUS-001', primaryUserId: 'USR-141',
    collaboratorUserId: 'USR-142', dueAt: '2026-12-30', priority: 'normal'
  }, 'ksv-write-create'));
  const taskId = created.task.taskId;
  // Người phụ trách chính chuyển đơn vị; người phối hợp ở lại đơn vị của KSV.
  Q.Store.update('Users', 'USR-141', { org_unit: 'Thẩm Định' });

  const seen = ok(call('ksv01@example.com', 'task.get', { taskId }));
  assert.equal(seen.can.write, false);
  assert.equal(seen.can.edit || seen.can.transfer || seen.can.archive || seen.can.restore, false);

  const attempts = [
    ['task.update', { taskId, expectedUpdatedAt: seen.task.updatedAt, title: 'Đổi tên' }],
    ['task.transfer', { taskId, newPrimaryUserId: 'USR-142' }],
    ['task.setCollaborator', { taskId, userId: null }],
    ['task.archive', { taskId, archived: true }]
  ];
  attempts.forEach(([action, params], i) => {
    const r = call('ksv01@example.com', action, params, 'ksv-write-deny-' + i);
    assert.equal(r.ok, false, action);
    assert.equal(r.error.code, 'FORBIDDEN', action);
  });

  ok(call(adminEmail, 'task.archive', { taskId, archived: true }, 'ksv-write-admin'));
  const restore = call('ksv01@example.com', 'task.archive', { taskId, archived: false, primaryUserId: 'USR-142' }, 'ksv-write-restore');
  assert.equal(restore.error.code, 'FORBIDDEN');
});

test('KSV vẫn sửa và lưu trữ được việc đơn vị mình phụ trách chính', () => {
  const me = Q.Store.find('Users', 'USR-002');
  addUser('USR-151', 'ROL-CBTD', me.org_unit);
  const created = ok(call('ksv01@example.com', 'task.create', {
    title: 'Việc của đơn vị', customerId: 'CUS-001', primaryUserId: 'USR-151', dueAt: '2026-12-30', priority: 'normal'
  }, 'ksv-own-create'));
  const taskId = created.task.taskId;
  const seen = ok(call('ksv01@example.com', 'task.get', { taskId }));
  assert.equal(seen.can.write, undefined);
  assert.equal(seen.can.edit, true);
  ok(call('ksv01@example.com', 'task.update', { taskId, expectedUpdatedAt: seen.task.updatedAt, title: 'Tên mới' }, 'ksv-own-update'));
  ok(call('ksv01@example.com', 'task.archive', { taskId, archived: true }, 'ksv-own-archive'));
});
