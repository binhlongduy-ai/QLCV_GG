'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadExport() {
  return import(pathToFileURL(path.join(__dirname, '..', 'frontend', 'js', 'export.js')).href);
}

test('buildCsvText: có UTF-8 BOM, giữ tiếng Việt, escape dấu phẩy và chặn formula injection', async () => {
  const { buildCsvText } = await loadExport();
  const csv = buildCsvText(['Họ tên', 'Ghi chú'], [
    ['Nguyễn Văn A', 'Phòng KHCN, Hà Nội'],
    ['Trần B', '=SUM(A1:A2)']
  ]);
  assert.ok(csv.startsWith('\uFEFFHọ tên,Ghi chú'));
  assert.ok(csv.includes('"Phòng KHCN, Hà Nội"'));
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});

test('buildXlsxBytes: tạo file ZIP OpenXML hợp lệ (nhiều sheet, tiếng Việt UTF-8)', async () => {
  const { buildXlsxBytes } = await loadExport();
  const bytes = buildXlsxBytes([
    { name: 'NguoiDung', headers: ['Mã', 'Họ tên', 'Số lượng'], rows: [['USR-001', 'Nguyễn Bình', 5]] },
    { name: 'CongViec', headers: ['Mã CV', 'Tiêu đề'], rows: [['CV-001', 'Thẩm định hồ sơ']] }
  ]);
  // Chữ ký ZIP PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
  const text = Buffer.from(bytes).toString('utf8');
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('xl/workbook.xml'));
  assert.ok(text.includes('http://schemas.openxmlformats.org/spreadsheetml/2006/main'));
  assert.ok(!text.includes('http://schemas.openxmlformats.org/spreadsheetml/2006/workbook'));
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('xl/worksheets/sheet2.xml'));
  assert.ok(text.includes('Nguyễn Bình'));
  assert.ok(text.includes('Thẩm định hồ sơ'));
});

test('fetchAllPages: lấy đủ nhiều trang qua API', async () => {
  const { fetchAllPages } = await loadExport();
  let calls = 0;
  const fakeApi = {
    async call(action, params) {
      calls++;
      assert.equal(action, 'user.list');
      if (params.page === 1) return { items: [{ id: 1 }, { id: 2 }], total: 3 };
      return { items: [{ id: 3 }], total: 3 };
    }
  };
  const items = await fetchAllPages(fakeApi, 'user.list');
  assert.equal(calls, 2);
  assert.deepEqual(items, [{ id: 1 }, { id: 2 }, { id: 3 }]);
});
