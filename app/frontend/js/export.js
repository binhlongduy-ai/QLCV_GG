// Xuất dữ liệu trực tiếp trên trình duyệt ra .xlsx (OpenXML ZIP chuẩn) và .csv (UTF-8 BOM)
// Không dùng thư viện CDN ngoài để tuân thủ nghiêm CSP script-src 'self'.

const enc = new TextEncoder();

// --- CRC32 cho chuẩn ZIP ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u16(v) { return [v & 0xff, (v >>> 8) & 0xff]; }
function u32(v) { return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]; }

/** Đóng gói danh sách { name, data (Uint8Array) } thành file ZIP (STORED, không nén). */
function buildZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = e.data;
    const crc = crc32(data);
    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    lh.set([
      0x50, 0x4b, 0x03, 0x04, // signature
      20, 0,                  // version needed (2.0)
      0, 0x08,                // UTF-8 filename flag (bit 11)
      0, 0,                   // compression: 0 (STORED)
      0, 0, 0x21, 0x58,       // mod time & date (2024-01-01)
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(nameBytes.length),
      0, 0                    // extra len
    ], 0);
    lh.set(nameBytes, 30);
    locals.push(lh, data);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    ch.set([
      0x50, 0x4b, 0x01, 0x02,
      20, 0, 20, 0,
      0, 0x08,
      0, 0,
      0, 0, 0x21, 0x58,
      ...u32(crc),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(nameBytes.length),
      0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0,
      ...u32(offset)
    ], 0);
    ch.set(nameBytes, 46);
    centrals.push(ch);

    offset += lh.length + data.length;
  }

  let cdSize = 0;
  for (const c of centrals) cdSize += c.length;
  const eocd = new Uint8Array([
    0x50, 0x4b, 0x05, 0x06,
    0, 0, 0, 0,
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(cdSize),
    ...u32(offset),
    0, 0
  ]);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of locals) { out.set(part, pos); pos += part.length; }
  for (const part of centrals) { out.set(part, pos); pos += part.length; }
  out.set(eocd, pos);
  return out;
}

function xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
}

function colRef(idx) {
  let s = '', n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function safeSheetName(name, used) {
  let clean = String(name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let out = clean, k = 2;
  while (used.has(out.toLowerCase())) {
    const suf = ' ' + k++;
    out = clean.slice(0, 31 - suf.length) + suf;
  }
  used.add(out.toLowerCase());
  return out;
}

function buildWorksheetXml(headers, rows) {
  const widths = headers.map((h) => String(h || '').length + 4);
  for (const row of rows) {
    for (let c = 0; c < headers.length; c++) {
      const len = String(row[c] == null ? '' : row[c]).length + 2;
      if (len > widths[c]) widths[c] = len;
    }
  }
  const colsXml = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(Math.max(w, 10), 48)}" customWidth="1"/>`).join('');

  const allRows = [headers, ...rows];
  const rowsXml = allRows.map((row, rIdx) => {
    const rNum = rIdx + 1;
    const isHeader = rIdx === 0;
    const cells = headers.map((_, cIdx) => {
      const val = row[cIdx];
      const ref = colRef(cIdx) + rNum;
      if (!isHeader && typeof val === 'number' && Number.isFinite(val)) {
        return `<c r="${ref}" t="n"><v>${val}</v></c>`;
      }
      const txt = xmlEsc(val == null ? '' : val);
      const style = isHeader ? ' s="1"' : '';
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${txt}</t></is></c>`;
    }).join('');
    return `<row r="${rNum}">${cells}</row>`;
  }).join('');

  const lastCol = colRef(Math.max(headers.length - 1, 0));
  const lastRow = Math.max(allRows.length, 1);
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `<autoFilter ref="A1:${lastCol}${lastRow}"/>` +
    '</worksheet>';
}

/** Tạo Uint8Array của file .xlsx chuẩn OpenXML từ [{ name, headers, rows }]. */
export function buildXlsxBytes(sheets) {
  const used = new Set();
  const list = sheets.map((s) => ({
    name: safeSheetName(s.name, used),
    headers: s.headers,
    rows: s.rows || []
  }));

  const entries = [
    {
      name: '[Content_Types].xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
        '</Types>'
      )
    },
    {
      name: '_rels/.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>'
      )
    },
    {
      name: 'xl/workbook.xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' +
        list.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>'
      )
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>'
      )
    },
    {
      name: 'xl/styles.xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F0EC"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>'
      )
    }
  ];

  list.forEach((s, i) => {
    entries.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: enc.encode(buildWorksheetXml(s.headers, s.rows))
    });
  });

  return buildZip(entries);
}

/** Tạo chuỗi CSV có UTF-8 BOM để Excel hiển thị đúng tiếng Việt có dấu. */
export function buildCsvText(headers, rows) {
  const escCell = (v) => {
    let s = String(v == null ? '' : v);
    if (/^[=+@]/.test(s)) s = "'" + s; // chống CSV formula injection
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const lines = [headers.map(escCell).join(',')];
  for (const r of rows || []) lines.push(headers.map((_, i) => escCell(r[i])).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Lấy toàn bộ các trang từ API phân trang (tối đa 100 dòng/trang). */
export async function fetchAllPages(api, action, params = {}) {
  const all = [];
  let page = 1;
  while (true) {
    const res = await api.call(action, { ...params, page, pageSize: 100 });
    const items = (res && res.items) || [];
    all.push(...items);
    const total = Number(res && res.total) || all.length;
    if (!items.length || all.length >= total) break;
    page++;
  }
  return all;
}

export function exportFile({ filenameBase, format, sheetName, headers, rows }) {
  const ts = stamp();
  if (format === 'csv') {
    const csv = buildCsvText(headers, rows);
    downloadBlob(`${filenameBase}_${ts}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  } else {
    const bytes = buildXlsxBytes([{ name: sheetName || filenameBase, headers, rows }]);
    downloadBlob(`${filenameBase}_${ts}.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
}

export function exportMultiXlsx(filenameBase, sheets) {
  const bytes = buildXlsxBytes(sheets);
  downloadBlob(`${filenameBase}_${stamp()}.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

function fmtLocalNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Xuất file bắt buộc (ưu tiên hộp thoại chọn thư mục lưu nếu trình duyệt hỗ trợ); trả về thông tin file đã lưu. */
export async function saveExportFile({ filenameBase, format = 'xlsx', sheetName, headers, rows }) {
  const ts = stamp();
  const ext = format === 'csv' ? 'csv' : 'xlsx';
  const fileName = `${filenameBase}_${ts}.${ext}`;
  const mime = format === 'csv'
    ? 'text/csv;charset=utf-8'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const payload = format === 'csv'
    ? buildCsvText(headers, rows)
    : buildXlsxBytes([{ name: sheetName || filenameBase, headers, rows }]);
  const blob = new Blob([payload], { type: mime });

  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: ext.toUpperCase(), accept: { [mime.split(';')[0]]: ['.' + ext] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return {
        cancelled: false,
        fileName: handle.name || fileName,
        filePath: 'Thư mục người dùng chọn lưu',
        savedAt: fmtLocalNow()
      };
    } catch (e) {
      if (e && e.name === 'AbortError') return { cancelled: true };
    }
  }
  downloadBlob(fileName, blob);
  return {
    cancelled: false,
    fileName,
    filePath: 'Thư mục Tải xuống (Downloads)',
    savedAt: fmtLocalNow()
  };
}
