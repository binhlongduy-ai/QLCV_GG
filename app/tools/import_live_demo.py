#!/usr/bin/env python3
"""
Chuyển đổi file .xlsx tải từ Google Sheet QLCV_CBTD_DB thành dữ liệu Demo (frontend/demo/backend.bundle.js).
Chỉ dùng thư viện chuẩn Python (zipfile, xml.etree.ElementTree), không cần cài thêm gói ngoài.

Cách dùng:
  python tools/import_live_demo.py "C:\\Users\\Admin\\Downloads\\QLCV_CBTD_DB.xlsx"
"""
from datetime import datetime, timedelta
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile

NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
TARGET_TABS = ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'TaskUpdates', 'Notifications', 'AuditLogs', 'LoginLogs']
DATE_ONLY_COLS = {'due_at'}
DATE_TIME_COLS = {'created_at', 'updated_at', 'completed_at', 'archived_at', 'assigned_at', 'submitted_at', 'reviewed_at', 'read_at'}


def excel_serial_to_str(val, date_only=False):
    s = str(val or '').strip()
    if not s:
        return ''
    if re.match(r'^\d{4}-\d{2}-\d{2}', s):
        return s[:10] if date_only else s
    if re.match(r'^\d+(\.\d+)?$', s):
        num = float(s)
        if 30000 <= num <= 70000:
            dt = datetime(1899, 12, 30) + timedelta(days=num)
            return dt.strftime('%Y-%m-%d') if date_only else dt.strftime('%Y-%m-%dT%H:%M:%SZ')
    return s


def col_idx(ref):
    m = re.match(r'([A-Z]+)', ref or '')
    if not m:
        return 0
    n = 0
    for ch in m.group(1):
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def read_shared_strings(zf):
    if 'xl/sharedStrings.xml' not in zf.namelist():
        return []
    root = ET.fromstring(zf.read('xl/sharedStrings.xml'))
    out = []
    for si in root.findall(f'{{{NS_MAIN}}}si'):
        parts = [t.text or '' for t in si.iter(f'{{{NS_MAIN}}}t')]
        out.append(''.join(parts))
    return out


def sheet_map(zf):
    wb = ET.fromstring(zf.read('xl/workbook.xml'))
    rels = ET.fromstring(zf.read('xl/_rels/workbook.xml.rels'))
    rid_to_target = {}
    for rel in rels:
        rid_to_target[rel.attrib['Id']] = rel.attrib['Target'].lstrip('/')
    mapping = {}
    for sh in wb.findall(f'.//{{{NS_MAIN}}}sheet'):
        name = sh.attrib['name']
        rid = sh.attrib[f'{{{NS_REL}}}id']
        target = rid_to_target.get(rid, '')
        if not target.startswith('xl/'):
            target = 'xl/' + target
        mapping[name] = target
    return mapping


def cell_val(c, sst):
    t = c.attrib.get('t', '')
    if t == 'inlineStr':
        parts = [el.text or '' for el in c.iter(f'{{{NS_MAIN}}}t')]
        return ''.join(parts)
    v_el = c.find(f'{{{NS_MAIN}}}v')
    if v_el is None or v_el.text is None:
        return ''
    raw = v_el.text
    if t == 's':
        idx = int(raw)
        return sst[idx] if 0 <= idx < len(sst) else ''
    if t == 'b':
        return 'TRUE' if raw == '1' else 'FALSE'
    return raw


def read_sheet_rows(zf, path, sst):
    root = ET.fromstring(zf.read(path))
    rows = []
    for r in root.findall(f'.//{{{NS_MAIN}}}sheetData/{{{NS_MAIN}}}row'):
        vals = {}
        max_c = -1
        for c in r.findall(f'{{{NS_MAIN}}}c'):
            idx = col_idx(c.attrib.get('r', ''))
            vals[idx] = cell_val(c, sst)
            if idx > max_c:
                max_c = idx
        if max_c >= 0:
            row = [vals.get(i, '') for i in range(max_c + 1)]
            if any(str(x).strip() != '' for x in row):
                rows.append(row)
    if not rows:
        return []
    headers = [str(h).strip() for h in rows[0]]
    out = []
    for r in rows[1:]:
        obj = {}
        for i, h in enumerate(headers):
            if h:
                v = r[i] if i < len(r) else ''
                if h in DATE_ONLY_COLS:
                    v = excel_serial_to_str(v, date_only=True)
                elif h in DATE_TIME_COLS:
                    v = excel_serial_to_str(v, date_only=False)
                obj[h] = v
        out.append(obj)
    return out


def main():
    if len(sys.argv) < 2:
        print('Cách dùng: python tools/import_live_demo.py <duong_dan_file.xlsx>')
        sys.exit(1)
    xlsx_path = sys.argv[1]
    if not os.path.exists(xlsx_path):
        print(f'Không tìm thấy file: {xlsx_path}')
        sys.exit(1)

    app_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with zipfile.ZipFile(xlsx_path, 'r') as zf:
        sst = read_shared_strings(zf)
        smap = sheet_map(zf)
        demo_data = {}
        for tab in TARGET_TABS:
            if tab in smap:
                demo_data[tab] = read_sheet_rows(zf, smap[tab], sst)
                print(f'Đã đọc {tab}: {len(demo_data[tab])} dòng')

    if not demo_data.get('Users'):
        print('Cảnh báo: Không thấy dữ liệu trong tab Users!')
        sys.exit(1)

    subprocess.check_call(['node', 'tools/build.js', 'demo'], cwd=app_dir)
    bundle_path = os.path.join(app_dir, 'frontend', 'demo', 'backend.bundle.js')
    with open(bundle_path, 'r', encoding='utf-8') as f:
        bundle = f.read()

    patch = (
        '\n// --- Live snapshot imported for Demo testing ---\n'
        '(function (Q) {\n'
        '  var liveDemo = ' + json.dumps(demo_data, ensure_ascii=False) + ';\n'
        '  if (Q && Q.SeedData) {\n'
        '    Object.keys(liveDemo).forEach(function (k) {\n'
        '      Q.SeedData.demo[k] = liveDemo[k];\n'
        '    });\n'
        '    if (Q.Dev && Q.Dev.reset) Q.Dev.reset();\n'
        '  }\n'
        '})(typeof QLCV !== "undefined" ? QLCV : globalThis.QLCV);\n'
    )
    with open(bundle_path, 'w', encoding='utf-8') as f:
        f.write(bundle + patch)

    print(f'Đã nạp dữ liệu Live vào Demo: {bundle_path}')


if __name__ == '__main__':
    main()
