'use strict';
/**
 * Kiểm thử SheetDriver (đường chạy thật trên Apps Script) bằng bộ giả lập Google.
 * Trọng tâm: ánh xạ vị trí dòng (rowNums) khi tab có dòng trống, ghi nhiều dòng, và ghi lại sau khi đọc lại.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { fakeGoogle } = require('./fake-gas');

const SRC = path.join(__dirname, '..', 'backend', 'src');

function bootGas() {
  const f = fakeGoogle({});
  const ctx = vm.createContext(f.g);
  fs.readdirSync(SRC).filter((x) => x.endsWith('.js')).sort()
    .forEach((x) => vm.runInContext(fs.readFileSync(path.join(SRC, x), 'utf8'), ctx, { filename: x }));
  return { Q: vm.runInContext('QLCV', ctx), sheets: f.sheets, cacheStats: f.cacheStats };
}

/** Các dòng dữ liệu (không tính tiêu đề) của một tab, dưới dạng đối tượng theo tiêu đề cột. */
function dataRows(Q, sheets, table) {
  const cols = Q.Schema.cols(table);
  return sheets[table].rows.slice(1).filter((r) => r && r.some((v) => v !== '' && v !== undefined))
    .map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] === undefined ? '' : r[i]])));
}

function customer(id, name) {
  return { customer_id: id, customer_code: 'KH-' + id.slice(-3), name, type: 'personal', phone: '0900000000', status: 'new',
    created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', company_representative: '', archived_at: '' };
}

test('bootstrap ghi đúng tiêu đề, dòng tham chiếu và Admin đầu tiên vào Sheets', () => {
  const { Q, sheets } = bootGas();
  Q.Setup.bootstrapDatabase();
  Q.Store.reset();
  assert.equal(dataRows(Q, sheets, 'Roles').length, Q.SeedData.reference.Roles.length);
  assert.equal(dataRows(Q, sheets, 'RolePermissions').length, Q.SeedData.reference.RolePermissions.length);
  const admin = dataRows(Q, sheets, 'Users');
  assert.equal(admin.length, 1);
  assert.equal(admin[0].email, 'boss@bank.vn');
  assert.equal(sheets.Users.rows[0][0], 'user_id', 'tiêu đề tab Users phải đúng thứ tự cột');
});

test('dòng trống ở giữa tab: cập nhật đúng dòng sau khi đọc lại, và dòng mới nối sau dòng cuối', () => {
  const { Q, sheets } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.insertMany('Customers', [customer('CUS-001', 'An'), customer('CUS-002', 'Bình'), customer('CUS-003', 'Cường')]);
  assert.equal(sheets.Customers.rows[1][2], 'An');   // dòng 2
  assert.equal(sheets.Customers.rows[3][2], 'Cường'); // dòng 4

  // Người dùng xóa trắng dòng 3 (CUS-002) trực tiếp trên Sheets.
  sheets.Customers.rows[2] = sheets.Customers.rows[2].map(() => '');

  Q.Store.reset();                                     // request mới: đọc lại từ Sheets
  assert.deepEqual(JSON.parse(JSON.stringify(Q.Store.all('Customers').map((c) => c.customer_id))), ['CUS-001', 'CUS-003']);
  Q.Store.update('Customers', 'CUS-003', { name: 'Cường (đã sửa)', updated_at: '2026-10-05T00:00:00Z' });
  assert.equal(sheets.Customers.rows[3][2], 'Cường (đã sửa)', 'phải ghi đúng dòng 4');
  assert.equal(sheets.Customers.rows[2].every((v) => v === ''), true, 'dòng 3 vẫn trống');

  Q.Store.insertMany('Customers', [customer('CUS-004', 'Dung')]);
  assert.equal(sheets.Customers.rows[4][2], 'Dung', 'dòng mới nối sau dòng cuối cùng (dòng 5)');
});

test('ghi rồi sửa trong cùng một request: dòng vừa thêm vẫn được cập nhật đúng vị trí', () => {
  const { Q, sheets } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.insert('Customers', customer('CUS-001', 'Ban đầu'));
  Q.Store.update('Customers', 'CUS-001', { name: 'Sau khi sửa' });
  assert.equal(sheets.Customers.rows[1][2], 'Sau khi sửa');
  Q.Store.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-001').name, 'Sau khi sửa');
});

test('nextId đọc số lớn nhất từ Sheets và tiếp tục sau dòng trống', () => {
  const { Q, sheets } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.insertMany('Customers', [customer('CUS-007', 'A'), customer('CUS-002', 'B')]);
  sheets.Customers.rows[1] = sheets.Customers.rows[1].map(() => '');   // xóa CUS-007
  Q.Store.reset();
  assert.equal(Q.Store.nextId('Customers'), 'CUS-003');
});

test('exponential backoff: thử lại khi Sheets báo lỗi 429/quota và báo TOO_MANY_REQUESTS khi quá ngưỡng', () => {
  const { Q, sheets } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.insert('Customers', customer('CUS-001', 'Alpha'));

  const sleeps = [];
  Q.Env.sleep = (ms) => sleeps.push(ms);

  // Mô phỏng lỗi 429 2 lần liên tiếp rồi thành công ở lần thứ 3
  const origGetRange = sheets.Customers.getRange.bind(sheets.Customers);
  let failCount = 2;
  sheets.Customers.getRange = (...args) => {
    if (failCount > 0) {
      failCount--;
      throw new Error('Service invoked too many times for one day (429)');
    }
    return origGetRange(...args);
  };
  Q.SheetDriver.reset();
  Q.SheetDriver.invalidate('Customers');
  const rows = Q.SheetDriver.read('Customers');
  assert.equal(rows.length, 1);
  assert.equal(sleeps.length, 2);
  assert.ok(sleeps[1] > sleeps[0], 'thời gian chờ tăng dần theo backoff');
  assert.equal(Q.SheetDriver.stats().retries429, 2);

  // Mô phỏng lỗi 429 vượt quá số lần thử lại (4 lần liên tiếp) -> TOO_MANY_REQUESTS
  sheets.Customers.getRange = () => { throw new Error('429 Rate Limit Exceeded'); };
  Q.SheetDriver.reset();
  Q.SheetDriver.invalidate('Customers');
  assert.throws(() => Q.SheetDriver.read('Customers'), (e) => e && e.code === 'TOO_MANY_REQUESTS');
  assert.equal(Q.SheetDriver.stats().err429, 1);
});

test('CacheService.getAll lấy ver và nhiều chunk của bảng trong một lần gọi', () => {
  const { Q, cacheStats } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  // Chèn đủ nhiều dòng (~100 KB JSON) để kích hoạt chia mảnh (> CHUNK_CHARS = 85000)
  const batch = [];
  for (let i = 1; i <= 420; i++) {
    batch.push(customer('CUS-' + String(i).padStart(3, '0'), 'Khách hàng thử nghiệm chia mảnh số ' + i + ' ' + 'X'.repeat(80)));
  }
  Q.Store.insertMany('Customers', batch);

  // Lần đọc 1: cache miss -> ghi vào cache dạng nhiều chunks
  Q.SheetDriver.reset();
  const r1 = Q.SheetDriver.read('Customers');
  assert.equal(r1.length, 420);

  // Lần đọc 2: cache hit -> chỉ gọi cacheGetAll đúng 1 lần, 0 lần cacheGet, 0 lần Sheets
  const getsBefore = cacheStats.gets;
  const getAllsBefore = cacheStats.getAlls;
  Q.SheetDriver.reset();
  const r2 = Q.SheetDriver.read('Customers');
  assert.equal(r2.length, 420);
  assert.equal(Q.SheetDriver.stats().cacheHits, 1);
  assert.equal(Q.SheetDriver.stats().calls, 0);
  assert.equal(cacheStats.getAlls - getAllsBefore, 1, 'phải lấy ver và mọi chunk trong 1 lần getAll');
  assert.equal(cacheStats.gets - getsBefore, 0, 'không được gọi cacheGet lẻ tẻ');

  // Khi invalidate (bumpVer), lần đọc tiếp theo phải miss cache cũ
  Q.SheetDriver.invalidate('Customers');
  Q.SheetDriver.reset();
  const r3 = Q.SheetDriver.read('Customers');
  assert.equal(r3.length, 420);
  assert.equal(Q.SheetDriver.stats().cacheHits, 0);
  assert.ok(Q.SheetDriver.stats().calls > 0);
});

test('Theo dõi trần cache: phát cảnh báo CACHE_NEAR_LIMIT khi bảng đạt >= 6 chunks', () => {
  const { Q } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  const warns = [];
  Q.Env.logError = (o) => warns.push(o);

  // Tạo payload ~560 KB sau nén (~7 chunks, >= CACHE_WARN_CHUNKS = 6 và <= MAX_CHUNKS = 8)
  const batch = [];
  for (let i = 1; i <= 1650; i++) {
    batch.push(customer('CUS-' + String(i).padStart(4, '0'), 'Khách hàng kiểm tra trần cache ' + i + ' ' + 'Y'.repeat(240)));
  }
  Q.Store.insertMany('Customers', batch);
  Q.SheetDriver.reset();
  Q.SheetDriver.read('Customers');

  const near = warns.filter((w) => w && w.warn === 'CACHE_NEAR_LIMIT');
  assert.equal(near.length, 1);
  assert.equal(near[0].table, 'Customers');
  assert.ok(near[0].chunks >= 6 && near[0].chunks <= 8);
});

test('writeMany gom các dòng cập nhật liên tiếp thành một lượt gọi Sheets', () => {
  const { Q } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.insertMany('Customers', [
    customer('CUS-001', 'KH 1'), customer('CUS-002', 'KH 2'), customer('CUS-003', 'KH 3'),
    customer('CUS-004', 'KH 4'), customer('CUS-005', 'KH 5')
  ]);
  Q.Store.reset();
  Q.SheetDriver.reset();
  Q.Store.beginBatch();
  Q.Store.update('Customers', 'CUS-001', { name: 'KH 1 mới' });
  Q.Store.update('Customers', 'CUS-002', { name: 'KH 2 mới' });
  Q.Store.update('Customers', 'CUS-003', { name: 'KH 3 mới' });
  Q.Store.update('Customers', 'CUS-005', { name: 'KH 5 mới' });
  const callsBefore = Q.SheetDriver.stats().calls;
  Q.Store.commitBatch();
  const writeCalls = Q.SheetDriver.stats().calls - callsBefore;
  assert.equal(writeCalls, 1, '3 dòng liên tiếp + 1 dòng rời cách 1 dòng được gộp qua khe thành 1 lượt setValues');

  Q.Store.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-002').name, 'KH 2 mới');
  assert.equal(Q.Store.find('Customers', 'CUS-004').name, 'KH 4', 'dòng xen giữa được ghi lại nguyên vẹn');
  assert.equal(Q.Store.find('Customers', 'CUS-005').name, 'KH 5 mới');
});

test('writeMany không gộp qua khe lớn hơn GAP_MAX (giữ 2 lượt)', () => {
  const { Q } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  const rows = [];
  for (let i = 1; i <= 60; i++) rows.push(customer('CUS-' + String(i).padStart(3, '0'), 'KH ' + i));
  Q.Store.insertMany('Customers', rows);
  Q.Store.reset();
  Q.SheetDriver.reset();
  Q.Store.beginBatch();
  Q.Store.update('Customers', 'CUS-001', { name: 'đầu' });
  Q.Store.update('Customers', 'CUS-060', { name: 'cuối' });
  const before = Q.SheetDriver.stats().calls;
  Q.Store.commitBatch();
  assert.equal(Q.SheetDriver.stats().calls - before, 2);
  Q.Store.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-030').name, 'KH 30');
  assert.equal(Q.Store.find('Customers', 'CUS-060').name, 'cuối');
});

test('ghi xuyên cache: request sau commit đọc bảng với 0 lượt Sheets và cache khớp Sheets', () => {
  const { Q } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.beginBatch();
  Q.Store.insert('Customers', customer('CUS-001', 'KH 1'));
  Q.Store.insert('Customers', customer('CUS-002', 'KH 2'));
  Q.Store.commitBatch();
  Q.Store.beginBatch();
  Q.Store.update('Customers', 'CUS-001', { name: 'KH 1 mới' });
  Q.Store.commitBatch();

  Q.Store.reset();
  Q.SheetDriver.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-001').name, 'KH 1 mới');
  assert.equal(Q.Store.find('Customers', 'CUS-002').name, 'KH 2');
  const st = Q.SheetDriver.stats();
  assert.equal(st.calls, 0, 'đọc sau ghi không chạm Sheets');
  assert.ok(st.cacheHits >= 1);

  // Cache khớp dữ liệu thật: xóa ver để buộc đọc lại Sheets và so sánh
  Q.SheetDriver.invalidate('Customers');
  Q.Store.reset();
  Q.SheetDriver.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-001').name, 'KH 1 mới');
  assert.ok(Q.SheetDriver.stats().calls > 0);
});

test('rollbackBatch không sinh cache sai: dữ liệu hủy không xuất hiện ở request sau', () => {
  const { Q } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.beginBatch();
  Q.Store.insert('Customers', customer('CUS-001', 'KH 1'));
  Q.Store.commitBatch();
  Q.Store.reset();
  Q.Store.beginBatch();
  Q.Store.update('Customers', 'CUS-001', { name: 'sẽ hủy' });
  Q.Store.insert('Customers', customer('CUS-002', 'KH 2'));
  Q.Store.rollbackBatch();
  Q.Store.reset();
  Q.SheetDriver.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-001').name, 'KH 1');
  assert.equal(Q.Store.find('Customers', 'CUS-002'), null);
});

test('appendMany khi đã biết dòng cuối bỏ lượt getLastRow và vẫn ghi đúng vị trí', () => {
  const { Q } = bootGas();
  Q.Setup.ensureTabs();
  Q.Store.reset();
  Q.Store.insertMany('Customers', [customer('CUS-001', 'KH 1'), customer('CUS-002', 'KH 2')]);
  Q.SheetDriver.reset();
  Q.Store.reset();
  Q.Store.all('Customers');   // nạp rowNums (cache hit hoặc đọc Sheets)
  Q.Store.beginBatch();
  Q.Store.insert('Customers', customer('CUS-003', 'KH 3'));
  const before = Q.SheetDriver.stats().calls;
  Q.Store.commitBatch();
  assert.equal(Q.SheetDriver.stats().calls - before, 1);
  Q.Store.reset();
  assert.equal(Q.Store.find('Customers', 'CUS-003').name, 'KH 3');
  assert.equal(Q.Store.all('Customers').length, 3);
});
