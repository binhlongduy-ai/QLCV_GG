'use strict';
/**
 * Kiểm thử chính sách lưu trữ & dọn dẹp Notifications (45_Svc_Notifications.js & 95_Setup.js):
 * - Đã đọc quá 14 ngày (theo read_at) -> xóa; mới đọc < 14 ngày (dù created_at > 14 ngày) -> giữ.
 * - Chưa đọc quá 60 ngày (theo created_at) -> xóa; chưa đọc <= 60 ngày -> giữ.
 * - Giới hạn mỗi user: 50 bản mới nhất + tối đa 100 bản chưa đọc.
 * - Tính lại Users.unread_notifications sau khi dọn & chạy qua purgeNotifications().
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'backend', 'src');
const { fakeGoogle } = require('./fake-gas');

function boot(opts) {
  const f = fakeGoogle(opts);
  const ctx = vm.createContext(f.g);
  fs.readdirSync(SRC).filter((x) => x.endsWith('.js')).sort()
    .forEach((x) => vm.runInContext(fs.readFileSync(path.join(SRC, x), 'utf8'), ctx, { filename: x }));
  const Q = vm.runInContext('QLCV', ctx);
  return { Q, f, run: (code) => vm.runInContext(code, ctx) };
}

function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

test('NotificationService.purge() xóa đúng theo read_at (14d), created_at chưa đọc (60d) và giới hạn 50/100', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  const { Q } = b;
  const cols = Q.Schema.cols('Notifications');
  const admId = Q.Repo.users.all()[0].user_id;

  const rows = [
    // 1. Đã đọc cách đây 20 ngày -> XÓA
    ['NTF-R-OLD', admId, 'task_assigned', 'TSK-1', 'k-r-old', 'Đã đọc 20 ngày', isoDaysAgo(25), isoDaysAgo(20)],
    // 2. Tạo cách đây 30 ngày nhưng mới đọc cách đây 5 ngày -> GIỮ (vì kiểm tra theo read_at < 14 ngày)
    ['NTF-R-RECENT', admId, 'task_assigned', 'TSK-2', 'k-r-recent', 'Mới đọc 5 ngày', isoDaysAgo(30), isoDaysAgo(5)],
    // 3. Chưa đọc cách đây 65 ngày -> XÓA
    ['NTF-U-OLD', admId, 'task_assigned', 'TSK-3', 'k-u-old', 'Chưa đọc 65 ngày', isoDaysAgo(65), ''],
    // 4. Chưa đọc cách đây 45 ngày -> GIỮ (trong ngưỡng 60 ngày)
    ['NTF-U-45D', admId, 'task_assigned', 'TSK-4', 'k-u-45d', 'Chưa đọc 45 ngày', isoDaysAgo(45), '']
  ];

  const sh = b.f.sheets.Notifications;
  rows.forEach((r) => sh.rows.push(r));
  Q.Repo.resetTables(['Users', 'Notifications']);
  Q.Derived.recomputeAll();
  assert.equal(Q.Repo.users.find(admId).unread_notifications, 2);

  const res = b.run('purgeNotifications()');
  assert.equal(res.removed, 2);
  assert.equal(res.kept, 2);

  const leftIds = sh.rows.slice(1).map((r) => r[cols.indexOf('notification_id')]).filter(Boolean);
  assert.deepEqual(leftIds, ['NTF-U-45D', 'NTF-R-RECENT']);
  assert.equal(Q.Repo.users.find(admId).unread_notifications, 1);
});

test('NotificationService.purge() giữ tối đa 50 mới nhất + tới 100 chưa đọc mỗi user', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  const { Q } = b;
  const admId = Q.Repo.users.all()[0].user_id;
  const sh = b.f.sheets.Notifications;

  // Thêm 110 thông báo chưa đọc (trong 10 ngày) + 10 thông báo đã đọc cũ hơn (trong 12 ngày)
  for (let i = 1; i <= 110; i++) {
    const id = 'NTF-U-' + String(i).padStart(3, '0');
    sh.rows.push([id, admId, 'task_assigned', 'TSK-' + i, 'ku-' + i, 'Unread ' + i, isoDaysAgo(1 + i * 0.05), '']);
  }
  for (let j = 1; j <= 10; j++) {
    const id = 'NTF-R-' + String(j).padStart(3, '0');
    sh.rows.push([id, admId, 'task_assigned', 'TSK-R-' + j, 'kr-' + j, 'Read ' + j, isoDaysAgo(10 + j * 0.1), isoDaysAgo(1)]);
  }
  if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.SheetDriver.invalidate('Notifications');

  const res = b.run('purgeNotifications()');
  const remaining = Q.Repo.notifications.forRecipient(admId);
  const remUnread = remaining.filter((r) => !r.read_at).length;
  assert.equal(res.removed, 20);
  assert.equal(res.kept, 100);
  assert.equal(remUnread, 100);
  assert.equal(remaining.length, 100);
  assert.equal(Q.Repo.users.find(admId).unread_notifications, 100);
});
