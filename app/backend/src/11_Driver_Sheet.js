/**
 * Driver Google Sheets cho Q.makeStore.
 * - Mỗi tab = một bảng; hàng 1 là tiêu đề, được kiểm tra khớp lược đồ khi đọc từ Sheets.
 * - Mọi cột định dạng văn bản ('@') nên ngày ISO và "=..." không bị Sheets tự diễn giải.
 * - Tối ưu tốc độ (QLCV-01):
 *    1) Đọc 2 lượt (getLastRow + getRange(1..last)) thay vì 3–4 lượt mỗi tab.
 *    2) Cache đọc-qua (read-through) theo bảng trong CacheService gắn khóa phiên bản ver:<bảng>,
 *       có tự chia mảnh khi vượt ngưỡng ~85 KB; cache hit tốn 0 lời gọi Sheets.
 *    3) Ghi xong tăng ver:<bảng> (trong khóa) nên request kế tiếp luôn nhận dữ liệu mới nhất.
 */
(function (Q) {
  'use strict';
  if (typeof SpreadsheetApp === 'undefined') return;
  var U = Q.Util;

  var book = null, sheets = {}, rowNums = {}, stats = { calls: 0, cacheHits: 0 }, verSeq = 0;
  var CHUNK_CHARS = 85000, MAX_CHUNKS = 8;

  function openBook() {
    if (book) return book;
    var id = Q.Env.prop('SPREADSHEET_ID');
    stats.calls++;
    book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    if (!book) U.fail('INTERNAL', 'Chưa cấu hình SPREADSHEET_ID.');
    return book;
  }

  function sheetOf(t) {
    if (!sheets[t]) {
      stats.calls++;
      var ss = openBook();
      var sh = ss.getSheetByName(t);
      if (!sh && t === 'LoginLogs') {
        // Tự tạo tab LoginLogs trên sổ dữ liệu cũ nếu chưa chạy lại bootstrapDatabase().
        var cols = Q.Schema.cols(t);
        sh = ss.insertSheet(t);
        sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0ec');
        sh.setFrozenRows(1);
        sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), cols.length).setNumberFormat('@');
      }
      if (!sh) U.fail('INTERNAL', 'Thiếu tab "' + t + '". Hãy chạy bootstrapDatabase().');
      sheets[t] = sh;
    }
    return sheets[t];
  }

  function verifyHeader(t, head) {
    var cols = Q.Schema.cols(t);
    for (var i = 0; i < cols.length; i++) {
      if (String(head[i]) !== cols[i]) U.fail('INTERNAL', 'Tab "' + t + '" sai tiêu đề cột ' + (i + 1) + ': cần "' + cols[i] + '".');
    }
  }

  function rowToObj(t, arr) {
    var o = {};
    Q.Schema.cols(t).forEach(function (c, i) { o[c] = arr[i]; });
    return Q.Schema.normalize(t, o);
  }

  function cacheTtl() { return (Q.Config && Q.Config.TABLE_CACHE_SEC) || 300; }

  function getVer(t) {
    try {
      var v = Q.Env.cacheGet('ver:' + t);
      if (!v) { v = String(Date.now()) + '_' + (++verSeq); Q.Env.cachePut('ver:' + t, v, 21600); }
      return v;
    } catch (e) { return null; }
  }

  function bumpVer(t) {
    try { Q.Env.cachePut('ver:' + t, String(Date.now()) + '_' + (++verSeq), 21600); } catch (e) { /* bỏ qua */ }
  }

  function readCache(t, ver) {
    if (!ver) return null;
    try {
      var key = 'tbl:' + t + ':' + ver, raw = Q.Env.cacheGet(key);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.chunks) {
        var parts = [];
        for (var i = 0; i < parsed.chunks; i++) {
          var part = Q.Env.cacheGet(key + ':' + i);
          if (!part) return null;
          parts.push(part);
        }
        parsed = JSON.parse(parts.join(''));
      }
      if (parsed && Array.isArray(parsed.rows) && Array.isArray(parsed.rowNums)) return parsed;
    } catch (e) { /* hỏng cache: đọc lại từ Sheets */ }
    return null;
  }

  function writeCache(t, ver, rows, rns) {
    if (!ver) return;
    try {
      var key = 'tbl:' + t + ':' + ver, ttl = cacheTtl();
      var payload = JSON.stringify({ rows: rows, rowNums: rns });
      if (payload.length <= CHUNK_CHARS) { Q.Env.cachePut(key, payload, ttl); return; }
      var n = Math.ceil(payload.length / CHUNK_CHARS);
      if (n > MAX_CHUNKS) {
        Q.Env.logError({ warn: 'CACHE_SKIP', table: t, bytes: payload.length, chunks: n });
        return;   // quá lớn cho CacheService: bỏ qua cache, đọc thẳng Sheets
      }
      for (var i = 0; i < n; i++) {
        Q.Env.cachePut(key + ':' + i, payload.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS), ttl);
      }
      Q.Env.cachePut(key, JSON.stringify({ chunks: n }), ttl);
    } catch (e) {
      Q.Env.logError({ warn: 'CACHE_ERR', table: t, message: String(e && e.message) });
    }
  }

  Q.SheetDriver = {
    reset: function () { book = null; sheets = {}; rowNums = {}; stats = { calls: 0, cacheHits: 0 }; },
    stats: function () { return { calls: stats.calls, cacheHits: stats.cacheHits }; },
    invalidate: function (t) { if (t) bumpVer(t); },
    read: function (t) {
      var ver = getVer(t), hit = readCache(t, ver);
      if (hit) {
        rowNums[t] = hit.rowNums.slice();
        stats.cacheHits++;
        return hit.rows;
      }
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      stats.calls++;
      var last = sh.getLastRow();
      rowNums[t] = [];
      if (last < 1) {
        stats.calls++;
        verifyHeader(t, sh.getRange(1, 1, 1, n).getValues()[0]);
        writeCache(t, ver, [], []);
        return [];
      }
      stats.calls++;
      var all = sh.getRange(1, 1, last, n).getValues();
      verifyHeader(t, all[0]);
      var out = [];
      for (var i = 1; i < all.length; i++) {
        var arr = all[i];
        var blank = arr.every(function (v) { return v === '' || v === null; });
        if (blank) continue;
        out.push(rowToObj(t, arr));
        rowNums[t].push(i + 1);
      }
      writeCache(t, ver, out, rowNums[t]);
      return out;
    },
    /** Đọc tối đa `limit` dòng cuối cùng của tab (ưu tiên CacheService trước, chỉ đọc đuôi Sheets khi cache miss/skip, K-10). */
    readTail: function (t, limit) {
      var ver = getVer(t), hit = readCache(t, ver);
      if (hit) {
        stats.cacheHits++;
        var n0 = Math.max(1, limit || 50);
        return { items: hit.rows.slice(-n0).reverse(), total: hit.rows.length };
      }
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      stats.calls++;
      var last = sh.getLastRow();
      if (last < 2) return { items: [], total: 0 };
      var total = last - 1, n0 = Math.max(1, limit || 50);
      // Nếu toàn bộ bảng nằm gọn trong cửa sổ `limit` (ví dụ <= 2000 dòng), đọc & nạp vào CacheService luôn để các lần sau tốn 0 lời gọi Sheets.
      if (total <= n0) {
        stats.calls++;
        var all = sh.getRange(1, 1, last, n).getValues();
        verifyHeader(t, all[0]);
        rowNums[t] = [];
        var rows = [];
        for (var j = 1; j < all.length; j++) {
          if (all[j].every(function (v) { return v === '' || v === null; })) continue;
          rows.push(rowToObj(t, all[j]));
          rowNums[t].push(j + 1);
        }
        writeCache(t, ver, rows, rowNums[t]);
        return { items: rows.slice(-n0).reverse(), total: rows.length };
      }
      var count = Math.min(n0, total);
      var start = last - count + 1;
      stats.calls++;
      var vals = sh.getRange(start, 1, count, n).getValues(), out = [];
      for (var i = vals.length - 1; i >= 0; i--) {
        if (!vals[i].every(function (v) { return v === '' || v === null; })) out.push(rowToObj(t, vals[i]));
      }
      return { items: out, total: total };
    },
    append: function (t, obj) {
      var sh = sheetOf(t);
      stats.calls += 2;
      sh.appendRow(Q.Schema.toArray(t, obj));
      (rowNums[t] = rowNums[t] || []).push(sh.getLastRow());
      bumpVer(t);
    },
    /** Ghi nhiều dòng bằng MỘT lượt setValues (thay vì appendRow từng dòng). */
    appendMany: function (t, objs) {
      if (!objs.length) return;
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      stats.calls += 2;
      var start = sh.getLastRow() + 1, arrs = objs.map(function (o) { return Q.Schema.toArray(t, o); });
      sh.getRange(start, 1, arrs.length, n).setValues(arrs);
      rowNums[t] = rowNums[t] || [];
      for (var k = 0; k < arrs.length; k++) rowNums[t].push(start + k);
      bumpVer(t);
    },
    write: function (t, index, obj) {
      var sh = sheetOf(t), rn = rowNums[t] && rowNums[t][index];
      if (!rn) U.fail('INTERNAL', 'Không xác định được dòng cần ghi trong ' + t + '.');
      var arr = Q.Schema.toArray(t, obj);
      stats.calls++;
      sh.getRange(rn, 1, 1, arr.length).setValues([arr]);
      bumpVer(t);
    },
    book: openBook
  };

  if (Q.Env && Q.Env.runtime === 'gas') Q.Store = Q.makeStore(Q.SheetDriver);
})(QLCV);
