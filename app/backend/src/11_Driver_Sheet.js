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

  var book = null, sheets = {}, rowNums = {}, stats = { calls: 0, cacheHits: 0, retries429: 0, err429: 0 }, verSeq = 0, warnedChunks = {};
  var CHUNK_CHARS = 85000, MAX_CHUNKS = 8;
  var BACKOFF_MS = [400, 1000, 2200];
  var GAP_MAX = 30, SPAN_MAX = 200;   // writeMany: khe tối đa giữa hai dòng cần ghi và số dòng tối đa trong một lượt gộp

  function isQuotaError(err) {
    var msg = String(err && (err.message || err) || '');
    return /429|quota|too many times|rate limit|service invoked|timed out|exceeded|try again/i.test(msg);
  }

  function pauseMs(ms) {
    if (Q.Env && typeof Q.Env.sleep === 'function') { Q.Env.sleep(ms); return; }
    if (typeof Utilities !== 'undefined' && Utilities.sleep) Utilities.sleep(ms);
  }

  /** Thử lại với exponential backoff + jitter khi Google Sheets báo lỗi hạn mức/429. */
  function withBackoff(fn) {
    for (var attempt = 0; ; attempt++) {
      try {
        return fn();
      } catch (err) {
        if (!isQuotaError(err)) throw err;
        if (attempt >= BACKOFF_MS.length) {
          stats.err429++;
          if (Q.Env && Q.Env.logError) Q.Env.logError({ type: 'SHEETS_429', attempts: attempt + 1, message: String(err && err.message || err) });
          U.fail('TOO_MANY_REQUESTS', 'Google Sheets đang quá tải (429), vui lòng thử lại sau ít giây.');
        }
        stats.retries429++;
        var jitter = Math.floor(Math.random() * 150);
        pauseMs(BACKOFF_MS[attempt] + jitter);
      }
    }
  }

  function openBook() {
    if (book) return book;
    var id = Q.Env.prop('SPREADSHEET_ID');
    stats.calls++;
    book = withBackoff(function () {
      return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    });
    if (!book) U.fail('INTERNAL', 'Chưa cấu hình SPREADSHEET_ID.');
    return book;
  }

  function sheetOf(t) {
    if (!sheets[t]) {
      stats.calls++;
      var ss = openBook();
      var sh = withBackoff(function () { return ss.getSheetByName(t); });
      if (!sh && t === 'LoginLogs') {
        // Tự tạo tab LoginLogs trên sổ dữ liệu cũ nếu chưa chạy lại bootstrapDatabase().
        var cols = Q.Schema.cols(t);
        sh = withBackoff(function () {
          var created = ss.insertSheet(t);
          created.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0ec');
          created.setFrozenRows(1);
          created.getRange(2, 1, Math.max(created.getMaxRows() - 1, 1), cols.length).setNumberFormat('@');
          return created;
        });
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

  function newVer() { return String(Date.now()) + '_' + (++verSeq); }

  /** Đánh dấu sự kiện cache bất thường (SKIP/ERR) trong 6 giờ để 55_Svc_Health.js đọc; không bao giờ làm lỗi request. */
  function markCacheEvent(t, kind) {
    try { Q.Env.cachePut('hev:' + t, kind + '|' + U.isoNow(), 21600); } catch (e) { /* bỏ qua */ }
  }

  function bumpVer(t) {
    try { Q.Env.cachePut('ver:' + t, newVer(), 21600); } catch (e) { /* bỏ qua */ }
  }

  /** Lấy khóa ver và toàn bộ các chunk của bảng trong một lần gọi CacheService.getAll. */
  function readWithVer(t) {
    var verKey = 'ver:' + t, tblKey = 'tbl:' + t, ver = null, map = null;
    try {
      if (Q.Env.cacheGetAll) {
        var keys = [verKey, tblKey];
        for (var i = 0; i < MAX_CHUNKS; i++) keys.push(tblKey + ':' + i);
        map = Q.Env.cacheGetAll(keys) || {};
        ver = map[verKey] || null;
      } else {
        ver = Q.Env.cacheGet(verKey);
      }
      if (!ver) {
        ver = newVer();
        Q.Env.cachePut(verKey, ver, 21600);
        return { ver: ver, hit: null };
      }
      var raw = map ? map[tblKey] : Q.Env.cacheGet(tblKey);
      if (!raw) return { ver: ver, hit: null };
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.ver !== ver) return { ver: ver, hit: null };
      var data = parsed;
      if (parsed.chunks) {
        var parts = [];
        for (var j = 0; j < parsed.chunks; j++) {
          var part = map ? map[tblKey + ':' + j] : Q.Env.cacheGet(tblKey + ':' + j);
          if (!part) return { ver: ver, hit: null };
          parts.push(part);
        }
        data = JSON.parse(parts.join(''));
      }
      if (data && Array.isArray(data.rows) && Array.isArray(data.rowNums)) {
        if (data.compact || (data.rows.length && Array.isArray(data.rows[0]))) {
          data.rows = data.rows.map(function (arr) { return rowToObj(t, arr); });
        }
        return { ver: ver, hit: data };
      }
    } catch (e) { /* hỏng cache: đọc lại từ Sheets */ }
    return { ver: ver, hit: null };
  }

  function writeCache(t, ver, rows, rns) {
    if (!ver) return;
    try {
      var tblKey = 'tbl:' + t, ttl = cacheTtl();
      var compactRows = rows.map(function (r) { return Q.Schema.toArray(t, r); });
      var single = JSON.stringify({ ver: ver, compact: 1, rows: compactRows, rowNums: rns });
      if (single.length <= CHUNK_CHARS) { Q.Env.cachePut(tblKey, single, ttl); return; }
      var payload = JSON.stringify({ compact: 1, rows: compactRows, rowNums: rns });
      var n = Math.ceil(payload.length / CHUNK_CHARS);
      if (n > MAX_CHUNKS) {
        Q.Env.logError({ warn: 'CACHE_SKIP', table: t, bytes: payload.length, chunks: n });
        markCacheEvent(t, 'SKIP');
        return;   // quá lớn cho CacheService: bỏ qua cache, đọc thẳng Sheets
      }
      var warnChunks = (Q.Config && Q.Config.CACHE_WARN_CHUNKS) || 6;
      if (n >= warnChunks && !warnedChunks[t + ':' + ver]) {
        warnedChunks[t + ':' + ver] = 1;
        Q.Env.logError({ warn: 'CACHE_NEAR_LIMIT', table: t, chunks: n, maxChunks: MAX_CHUNKS, bytes: payload.length });
      }
      for (var i = 0; i < n; i++) {
        Q.Env.cachePut(tblKey + ':' + i, payload.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS), ttl);
      }
      Q.Env.cachePut(tblKey, JSON.stringify({ ver: ver, chunks: n }), ttl);
    } catch (e) {
      Q.Env.logError({ warn: 'CACHE_ERR', table: t, message: String(e && e.message) });
      markCacheEvent(t, 'ERR');
    }
  }

  Q.SheetDriver = {
    reset: function () { book = null; sheets = {}; rowNums = {}; stats = { calls: 0, cacheHits: 0, retries429: 0, err429: 0 }; },
    /** Hằng số cache để giám sát (55_Svc_Health.js) dùng đúng giá trị của driver. */
    limits: function () { return { chunkChars: CHUNK_CHARS, maxChunks: MAX_CHUNKS }; },
    stats: function () { return { calls: stats.calls, cacheHits: stats.cacheHits, retries429: stats.retries429, err429: stats.err429 }; },
    invalidate: function (t) { if (t) bumpVer(t); },
    /** Đọc phiên bản ver:<bảng> hiện có trong CacheService (không ghi cachePut khi thiếu, mặc định '0'). */
    versions: function (tableList) {
      var list = tableList || [];
      if (!list.length) return '';
      var keys = list.map(function (t) { return 'ver:' + t; });
      var hit = (Q.Env.cacheGetAll ? Q.Env.cacheGetAll(keys) : null) || {};
      return keys.map(function (k) { return hit[k] || '0'; }).join('|');
    },
    read: function (t) {
      var res = readWithVer(t), ver = res.ver, hit = res.hit;
      if (hit) {
        rowNums[t] = hit.rowNums.slice();
        stats.cacheHits++;
        return hit.rows;
      }
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      stats.calls++;
      var last = withBackoff(function () { return sh.getLastRow(); });
      rowNums[t] = [];
      if (last < 1) {
        stats.calls++;
        verifyHeader(t, withBackoff(function () { return sh.getRange(1, 1, 1, n).getValues()[0]; }));
        writeCache(t, ver, [], []);
        return [];
      }
      stats.calls++;
      var all = withBackoff(function () { return sh.getRange(1, 1, last, n).getValues(); });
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
      var res = readWithVer(t), ver = res.ver, hit = res.hit;
      if (hit) {
        stats.cacheHits++;
        var n0 = Math.max(1, limit || 50);
        return { items: hit.rows.slice(-n0).reverse(), total: hit.rows.length };
      }
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      stats.calls++;
      var last = withBackoff(function () { return sh.getLastRow(); });
      if (last < 2) return { items: [], total: 0 };
      var total = last - 1, n0 = Math.max(1, limit || 50);
      // Nếu toàn bộ bảng nằm gọn trong cửa sổ `limit` (ví dụ <= 2000 dòng), đọc & nạp vào CacheService luôn để các lần sau tốn 0 lời gọi Sheets.
      if (total <= n0) {
        stats.calls++;
        var all = withBackoff(function () { return sh.getRange(1, 1, last, n).getValues(); });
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
      var vals = withBackoff(function () { return sh.getRange(start, 1, count, n).getValues(); }), out = [];
      for (var i = vals.length - 1; i >= 0; i--) {
        if (!vals[i].every(function (v) { return v === '' || v === null; })) out.push(rowToObj(t, vals[i]));
      }
      return { items: out, total: total };
    },
    append: function (t, obj) {
      var sh = sheetOf(t);
      stats.calls += 2;
      withBackoff(function () { sh.appendRow(Q.Schema.toArray(t, obj)); });
      (rowNums[t] = rowNums[t] || []).push(withBackoff(function () { return sh.getLastRow(); }));
      bumpVer(t);
    },
    /** Ghi nhiều dòng bằng MỘT lượt setValues (thay vì appendRow từng dòng). */
    appendMany: function (t, objs) {
      if (!objs.length) return;
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      // Trong khóa, bảng vừa được nạp lại (Store.resetTables) nên dòng cuối đã biết: bỏ lượt getLastRow thừa.
      var known = rowNums[t], start;
      if (known) {
        stats.calls += 1;
        start = (known.length ? known[known.length - 1] : 1) + 1;
      } else {
        stats.calls += 2;
        start = withBackoff(function () { return sh.getLastRow(); }) + 1;
      }
      var arrs = objs.map(function (o) { return Q.Schema.toArray(t, o); });
      withBackoff(function () { sh.getRange(start, 1, arrs.length, n).setValues(arrs); });
      rowNums[t] = rowNums[t] || [];
      for (var k = 0; k < arrs.length; k++) rowNums[t].push(start + k);
      bumpVer(t);
    },
    write: function (t, index, obj) {
      var sh = sheetOf(t), rn = rowNums[t] && rowNums[t][index];
      if (!rn) U.fail('INTERNAL', 'Không xác định được dòng cần ghi trong ' + t + '.');
      var arr = Q.Schema.toArray(t, obj);
      stats.calls++;
      withBackoff(function () { sh.getRange(rn, 1, 1, arr.length).setValues([arr]); });
      bumpVer(t);
    },
    /** Gom các dòng cập nhật có vị trí Sheet liên tiếp thành một lượt setValues (giảm lượt gọi API trong Env.lock). */
    writeMany: function (t, items, fill) {
      if (!items || !items.length) return;
      var sh = sheetOf(t), rns = rowNums[t], n = Q.Schema.cols(t).length;
      var sorted = items.slice().sort(function (a, b) { return a.index - b.index; });
      var blocks = [];
      sorted.forEach(function (it) {
        var rn = rns && rns[it.index];
        if (!rn) U.fail('INTERNAL', 'Không xác định được dòng cần ghi trong ' + t + '.');
        var arr = Q.Schema.toArray(t, it.obj), cur = blocks[blocks.length - 1];
        if (cur) {
          var nextRn = cur.rn + cur.arrs.length;
          if (rn === nextRn) { cur.arrs.push(arr); cur.lastIdx = it.index; return; }
          // Gộp qua khe nhỏ: ghi lại các dòng xen giữa bằng giá trị hiện có trong bộ nhớ (không có dòng trống giữa chúng trên Sheets).
          var gap = rn - nextRn;
          if (fill && gap > 0 && gap <= GAP_MAX && cur.arrs.length + gap + 1 <= SPAN_MAX && it.index - cur.lastIdx - 1 === gap) {
            var mid = [];
            for (var k = cur.lastIdx + 1; k < it.index; k++) {
              var fr = fill(k);
              if (!fr) { mid = null; break; }
              mid.push(Q.Schema.toArray(t, fr));
            }
            if (mid) {
              mid.forEach(function (m) { cur.arrs.push(m); });
              cur.arrs.push(arr);
              cur.lastIdx = it.index;
              return;
            }
          }
        }
        blocks.push({ rn: rn, arrs: [arr], lastIdx: it.index });
      });
      blocks.forEach(function (b) {
        stats.calls++;
        withBackoff(function () { sh.getRange(b.rn, 1, b.arrs.length, n).setValues(b.arrs); });
      });
      bumpVer(t);
    },
    /**
     * Ghi xuyên cache: sau khi ghi xong trong khóa, nạp lại bản sao CacheService của bảng bằng dữ liệu đã khớp Sheets
     * (ver mới đặt trước, nội dung bảng đặt sau; lỗi giữa chừng chỉ làm lần đọc sau trượt cache, không sai dữ liệu).
     */
    syncCache: function (t, rows) {
      var rns = rowNums[t];
      if (!rns || !rows || rns.length !== rows.length) return false;
      var ver = newVer();
      try { Q.Env.cachePut('ver:' + t, ver, 21600); } catch (e) { return false; }
      writeCache(t, ver, rows, rns.slice());
      return true;
    },
    clearTable: function (t) {
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      stats.calls++;
      var last = withBackoff(function () { return sh.getLastRow(); });
      if (last > 1) {
        stats.calls++;
        withBackoff(function () { sh.getRange(2, 1, last - 1, n).clearContent(); });
      }
      rowNums[t] = [];
      bumpVer(t);
    },
    /** Ghi đè toàn bộ bảng bằng danh sách objs trước khi xóa các dòng dư bên dưới (an toàn, không xóa trắng trước). */
    replaceTable: function (t, objs) {
      if (!objs || !objs.length) { this.clearTable(t); return; }
      var sh = sheetOf(t), n = Q.Schema.cols(t).length;
      var arrs = objs.map(function (o) { return Q.Schema.toArray(t, o); });
      stats.calls++;
      var last = withBackoff(function () { return sh.getLastRow(); });
      stats.calls++;
      withBackoff(function () { sh.getRange(2, 1, arrs.length, n).setValues(arrs); });
      var keepEnd = 1 + arrs.length;
      if (last > keepEnd) {
        stats.calls++;
        withBackoff(function () { sh.getRange(keepEnd + 1, 1, last - keepEnd, n).clearContent(); });
      }
      var nums = [];
      for (var k = 0; k < arrs.length; k++) nums.push(2 + k);
      rowNums[t] = nums;
      bumpVer(t);
    },
    book: openBook
  };

  if (Q.Env && Q.Env.runtime === 'gas') Q.Store = Q.makeStore(Q.SheetDriver);
})(QLCV);
