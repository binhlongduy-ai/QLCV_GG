'use strict';
/**
 * Kiểm thử giám sát SYS_HEALTH (55_Svc_Health.js): đo trần cache, ghi 1 dòng/ngày, cờ sự kiện cache, báo Admin qua EmailOutbox.
 * Chỉ ĐO và CẢNH BÁO: kiểm tra cả việc không đụng vào dữ liệu nghiệp vụ.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'backend', 'src');
const { fakeGoogle } = require('./fake-gas');
const { loadBackend, plain } = require('./harness');

function boot(opts) {
  const f = fakeGoogle(opts);
  const ctx = vm.createContext(f.g);
  fs.readdirSync(SRC).filter((x) => x.endsWith('.js')).sort()
    .forEach((x) => vm.runInContext(fs.readFileSync(path.join(SRC, x), 'utf8'), ctx, { filename: x }));
  const Q = vm.runInContext('QLCV', ctx);
  return { Q, f, run: (code) => vm.runInContext(code, ctx) };
}

/** Điền n dòng thông báo giả (đủ dài như thông báo thật) thẳng vào tab Notifications. */
function fillNotifications(b, n) {
  const sh = b.f.sheets.Notifications, cols = b.Q.Schema.cols('Notifications').length;
  for (let i = 0; i < n; i++) {
    const row = new Array(cols).fill('');
    row[0] = 'NTF-' + String(i + 1).padStart(5, '0'); row[1] = 'USR-001'; row[2] = 'task_assigned'; row[3] = 'ASG-' + (i + 1);
    row[4] = 'evt-task_assigned-ASG-' + (i + 1) + '-USR-001';
    row[5] = 'Bạn được giao công việc TSK-0123 "Thu thập hồ sơ vay khách hàng" bởi Nguyễn Văn A';
    row[6] = '2026-12-05T08:15:22Z';
    sh.rows[1 + i] = row;
  }
}

test('SYS_HEALTH: dailyHealth ghi 1 dòng XANH/ngày và ghi đè khi chạy lại trong cùng ngày', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  const r1 = b.run('dailyHealth()');
  assert.equal(r1.level, 'GREEN', JSON.stringify(r1.alerts));
  const sh = b.f.sheets.SYS_HEALTH;
  assert.ok(sh, 'phải tạo tab SYS_HEALTH');
  assert.deepEqual(plain(sh.rows[0]), plain(b.Q.HealthService.COLS));
  assert.equal(sh.getLastRow(), 2);
  b.run('dailyHealth()');
  assert.equal(sh.getLastRow(), 2, 'chạy lại cùng ngày phải ghi đè, không thêm dòng');
  assert.equal(sh.rows[1][1], 'GREEN');
  const qOut = b.Q.Repo.outbox.all().filter((m) => m.kind === 'ADMIN_ALERT');
  assert.equal(qOut.length, 0, 'mức XANH không gửi thư');
});

test('SYS_HEALTH: bảng vượt trần cache => ĐỎ, ghi cảnh báo, báo Admin đúng 1 thư/ngày, không sửa dữ liệu', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  fillNotifications(b, 4000);
  const before = b.f.sheets.Notifications.getLastRow();
  const r = b.run('dailyHealth()');
  assert.equal(r.level, 'RED');
  assert.ok(r.alerts.some((a) => /Notifications/.test(a) && /vượt trần/.test(a)), r.alerts.join('\n'));
  assert.ok(r.measure.tables.Notifications.cachePct >= 100);
  assert.equal(b.f.sheets.Notifications.getLastRow(), before, 'chỉ đo, không đụng dữ liệu nghiệp vụ');
  assert.equal(r.notified.queued, 1);
  b.run('dailyHealth()');
  const alerts = b.Q.Repo.outbox.all().filter((m) => m.kind === 'ADMIN_ALERT');
  assert.equal(alerts.length, 1, 'cùng ngày không xếp thêm thư trùng');
  assert.equal(alerts[0].recipient_email, 'boss@bank.vn');
  assert.match(alerts[0].subject, /ĐỎ/);
  assert.doesNotMatch(alerts[0].text_body, /Nguyễn Văn A/, 'thư cảnh báo không chứa nội dung dữ liệu');
});

test('SYS_HEALTH: cờ CACHE_SKIP/CACHE_ERR do driver đặt được nhận diện và báo ĐỎ', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  b.Q.Env.cachePut('hev:AuditLogs', 'ERR|2026-12-06T10:00:00Z', 600);
  const r = b.run('dailyHealth()');
  assert.equal(r.level, 'RED');
  assert.ok(r.alerts.some((a) => /AuditLogs/.test(a) && /CACHE_ERR/.test(a)));
  assert.deepEqual(plain(r.measure.cacheEvents), ['AuditLogs=ERR|2026-12-06T10:00:00Z']);
});

test('SYS_HEALTH: hạn mức thư và dọn dòng cũ của chính tab SYS_HEALTH', () => {
  const b = boot({});
  b.run('bootstrapDatabase()');
  b.f.g.MailApp.getRemainingDailyQuota = () => 10;   // đã dùng 90/100
  let r = b.run('dailyHealth()');
  assert.equal(r.level, 'RED');
  assert.ok(r.alerts.some((a) => /90\/100/.test(a)), r.alerts.join('\n'));
  // Giữ tối đa HEALTH_KEEP_ROWS dòng: đẩy nhiều ngày vào rồi chạy lại
  b.Q.Config.HEALTH_KEEP_ROWS = 3;
  const sh = b.f.sheets.SYS_HEALTH;
  for (let d = 1; d <= 6; d++) sh.rows.push(['2026-11-0' + d, 'GREEN']);
  b.run('dailyHealth()');
  assert.ok(sh.getLastRow() - 1 <= 3, 'phải cắt còn tối đa 3 dòng dữ liệu, hiện ' + (sh.getLastRow() - 1));
});

test('SYS_HEALTH: môi trường bộ nhớ (Node/demo) đo được nhưng không ghi tab', () => {
  const Q = loadBackend();
  const res = Q.HealthService.measure();
  assert.ok(['GREEN', 'YELLOW', 'RED'].includes(res.level));
  assert.ok(res.tables.Tasks && res.tables.Tasks.rows > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(Q.HealthService.record(res))), { recorded: false, reason: 'not_gas' });
});

test('SYS_HEALTH: driver đặt cờ hev:<bảng> khi bảng vượt trần cache (CACHE_SKIP) và Health đọc được', () => {
  const b = boot();
  b.run('bootstrapDatabase()');
  fillNotifications(b, 4000);
  b.Q.Store.reset();
  b.run('QLCV.Repo.notifications.all().length');
  const flag = b.Q.Env.cacheGet('hev:Notifications');
  assert.match(String(flag), /^SKIP\|/);
  const r = b.run('dailyHealth()');
  assert.ok(r.alerts.some((a) => /Notifications/.test(a) && /CACHE_SKIP/.test(a)), r.alerts.join('\n'));
});
