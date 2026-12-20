/**
 * Hạ tầng: đo lường hiệu năng và cảnh báo KPI (p95, lỗi 429, lỗi khóa BUSY).
 * - Chỉ đệm các mẫu lỗi (!ok), có retry 429, hoặc request chậm (>= PERF_SLOW_MS) vào CacheService (perf:buf)
 *   để tránh đọc/ghi CacheService ở mọi request bình thường.
 * - Xả theo lô bằng trigger flushPerfLogs() (có khóa chống ghi trùng) bằng MỘT lượt setValues vào tab PerfLogs.
 * - Cảnh báo qua Env.logError khi p95 > 3000ms, có lỗi 429 (> 0), hoặc tỷ lệ lỗi khóa BUSY > 1%.
 */
(function (Q) {
  'use strict';
  var BUF_KEY = 'perf:buf';
  var ERR_BUF_KEY = 'err:buf';
  var MAX_BUF = 120;
  var COLS = ['created_at', 'action', 'user_email', 'ok', 'code', 'ms', 'lock_ms', 'sheet_calls', 'retries_429'];
  var PERF_AGG_COLS = ['date_hour', 'action', 'total', 'slow_count', 'error_count', 'p95_ms', 'max_ms', 'retries_429', 'updated_at'];
  var ERR_COLS = ['date', 'code', 'action', 'count', 'first_at', 'last_at', 'sample_error_id'];

  var Perf = Q.Perf = {};

  function vnIso(iso) {
    var ms = Date.parse(String(iso || '')) || Date.now();
    var off = ((Q.Config && Q.Config.TZ_OFFSET_MIN) || 420) * 60000;
    return new Date(ms + off).toISOString();
  }
  function vnYmd(iso) { return vnIso(iso).slice(0, 10); }
  function vnDateHour(iso) { return vnIso(iso).slice(0, 13).replace('T', ' '); }
  /** Ô khóa ngày/giờ đọc từ Sheets: Sheets có thể đã đổi chuỗi thành Date (hoặc còn lại chuỗi "Sun Dec 06 2026 ..."). */
  function keyText(v, toKey) {
    if (v === null || v === undefined || v === '') return '';
    var isDate = Object.prototype.toString.call(v) === '[object Date]';
    if (!isDate && /^\d{4}-\d{2}-\d{2}/.test(String(v))) return String(v);
    var d = isDate ? v : new Date(String(v));
    return isNaN(d.getTime()) ? String(v) : toKey(d.toISOString());
  }
  function timeText(v) {
    return Object.prototype.toString.call(v) === '[object Date]' ? v.toISOString().replace(/\.\d{3}Z$/, 'Z') : String(v || '');
  }

  function readJsonBuf(key) {
    try {
      var raw = Q.Env.cacheGet(key);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function readBuf() { return readJsonBuf(BUF_KEY); }
  function writeJsonBuf(key, arr) {
    try { Q.Env.cachePut(key, JSON.stringify(arr.slice(-MAX_BUF)), 21600); } catch (e) { /* bỏ qua */ }
  }
  function writeBuf(arr) { writeJsonBuf(BUF_KEY, arr); }

  /** Tính thống kê KPI và kiểm tra ngưỡng cảnh báo trên một mảng mẫu. */
  Perf.summarize = function (rows) {
    rows = rows || [];
    var total = rows.length;
    if (!total) {
      return { total: 0, okCount: 0, errorCount: 0, busyCount: 0, busyRatePct: 0, rateLimit429Count: 0, retries429: 0, p50Ms: 0, p95Ms: 0, avgMs: 0, avgSheetCalls: 0, alerts: [] };
    }
    var msList = [], okCount = 0, busyCount = 0, err429Count = 0, retries429 = 0, msSum = 0, callsSum = 0;
    for (var i = 0; i < total; i++) {
      var r = rows[i];
      var ms = Number(r.ms) || 0;
      msList.push(ms);
      msSum += ms;
      callsSum += Number(r.sheetCalls) || 0;
      retries429 += Number(r.retries429) || 0;
      if (r.ok) okCount++;
      if (r.code === 'BUSY') busyCount++;
      if (r.code === 'TOO_MANY_REQUESTS') err429Count++;
    }
    msList.sort(function (a, b) { return a - b; });
    var p50Ms = msList[Math.min(total - 1, Math.floor(total * 0.50))];
    var p95Ms = msList[Math.min(total - 1, Math.ceil(total * 0.95) - 1)];
    var busyRatePct = Math.round(busyCount * 10000 / total) / 100;
    var alerts = [];
    if (p95Ms > 3000) alerts.push('p95=' + p95Ms + 'ms > 3000ms');
    if (err429Count > 0 || retries429 > 0) alerts.push('429/quota: err=' + err429Count + ', retry=' + retries429);
    if (busyRatePct > 1) alerts.push('lock_busy=' + busyRatePct + '% > 1%');
    return {
      total: total, okCount: okCount, errorCount: total - okCount,
      busyCount: busyCount, busyRatePct: busyRatePct,
      rateLimit429Count: err429Count, retries429: retries429,
      p50Ms: p50Ms, p95Ms: p95Ms,
      avgMs: Math.round(msSum / total),
      avgSheetCalls: Math.round(callsSum * 100 / total) / 100,
      alerts: alerts
    };
  };

  /** Ghi nhận mẫu lỗi hoặc mẫu chậm vào buffer trong CacheService; xả theo lịch bằng trigger flushPerfLogs(). */
  Perf.record = function (entry) {
    if (!Q.Env || !entry) return;
    try {
      var slowMs = (Q.Config && Q.Config.PERF_SLOW_MS) || 2000;
      var ms = Number(entry.ms) || 0;
      var retries429 = Number(entry.retries429) || 0;
      if (entry.ok && ms < slowMs && retries429 === 0) return;

      var buf = readBuf();
      buf.push({
        ts: entry.ts || (Q.Util ? Q.Util.isoNow() : new Date().toISOString()),
        action: String(entry.action || ''),
        user: String(entry.user || ''),
        ok: !!entry.ok,
        code: String(entry.code || (entry.ok ? 'OK' : 'INTERNAL')),
        ms: ms,
        lockMs: Number(entry.lockMs) || 0,
        sheetCalls: Number(entry.sheetCalls) || 0,
        retries429: retries429
      });
      writeBuf(buf);
    } catch (e) { /* đo lường không bao giờ được làm lỗi request chính */ }
  };

  /** Ghi nhận mẫu lỗi gộp vào buffer riêng (err:buf) để xả vào tab ERROR_LOG (giữ stack trong Cloud logs). */
  Perf.recordError = function (entry) {
    if (!Q.Env || !entry || !entry.code || entry.code === 'OK') return;
    try {
      var buf = readJsonBuf(ERR_BUF_KEY);
      buf.push({
        ts: entry.ts || (Q.Util ? Q.Util.isoNow() : new Date().toISOString()),
        code: String(entry.code),
        action: String(entry.action || ''),
        errorId: String(entry.errorId || '')
      });
      writeJsonBuf(ERR_BUF_KEY, buf);
    } catch (e) { /* bỏ qua */ }
  };

  /** Tổng hợp buffer hiệu năng theo (date_hour, action) + gộp vào bảng hiện có, giữ tối đa PERF_ARCHIVE_DAYS ngày. */
  Perf.aggregatePerfRows = function (existingRows, buf, cutoffYmd, nowIso) {
    var slowMs = (Q.Config && Q.Config.PERF_SLOW_MS) || 2000;
    var byKey = {}, order = [];
    (existingRows || []).forEach(function (r) {
      var dh = keyText(r[0], vnDateHour);
      if (!dh || dh.slice(0, 10) < cutoffYmd) return;
      var k = dh + '|' + String(r[1] || '');
      var row = [dh, String(r[1] || ''), Number(r[2]) || 0, Number(r[3]) || 0, Number(r[4]) || 0,
        Number(r[5]) || 0, Number(r[6]) || 0, Number(r[7]) || 0, timeText(r[8])];
      var prev = byKey[k];
      if (!prev) { byKey[k] = row; order.push(k); return; }
      if (prev[2] === row[2] && prev[8] === row[8]) return;   // bản sao y hệt của cùng một dòng
      prev[2] += row[2]; prev[3] += row[3]; prev[4] += row[4];
      prev[5] = Math.max(prev[5], row[5]); prev[6] = Math.max(prev[6], row[6]); prev[7] += row[7];
      if (row[8] > prev[8]) prev[8] = row[8];
    });
    var groups = {};
    (buf || []).forEach(function (r) {
      var dh = vnDateHour(r.ts), act = String(r.action || '');
      var k = dh + '|' + act;
      if (!groups[k]) groups[k] = { dh: dh, act: act, ms: [], slow: 0, err: 0, r429: 0 };
      var g = groups[k], ms = Number(r.ms) || 0;
      g.ms.push(ms);
      if (ms >= slowMs) g.slow++;
      if (!r.ok) g.err++;
      g.r429 += Number(r.retries429) || 0;
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k];
      g.ms.sort(function (a, b) { return a - b; });
      var p95 = g.ms[Math.min(g.ms.length - 1, Math.ceil(g.ms.length * 0.95) - 1)] || 0;
      var maxMs = g.ms[g.ms.length - 1] || 0;
      if (!byKey[k]) {
        byKey[k] = [g.dh, g.act, g.ms.length, g.slow, g.err, p95, maxMs, g.r429, nowIso];
        order.push(k);
      } else {
        var cur = byKey[k];
        cur[2] += g.ms.length;
        cur[3] += g.slow;
        cur[4] += g.err;
        cur[5] = Math.max(cur[5], p95);
        cur[6] = Math.max(cur[6], maxMs);
        cur[7] += g.r429;
        cur[8] = nowIso;
      }
    });
    return order.map(function (k) { return byKey[k]; });
  };

  /** Tổng hợp buffer lỗi vào ERROR_LOG theo (date, code, action), giữ 30 ngày và trần ERROR_LOG_MAX_ROWS (500 dòng). */
  Perf.aggregateErrorRows = function (existingRows, errBuf, cutoffYmd, maxRows) {
    var byKey = {}, order = [];
    (existingRows || []).forEach(function (r) {
      var d = keyText(r[0], vnYmd);
      if (!d || d < cutoffYmd) return;
      var k = d + '|' + String(r[1] || '') + '|' + String(r[2] || '');
      var row = [d, String(r[1] || ''), String(r[2] || ''), Number(r[3]) || 0,
        timeText(r[4]), timeText(r[5]), String(r[6] || '')];
      var prev = byKey[k];
      if (!prev) { byKey[k] = row; order.push(k); return; }
      // Cùng khoảng thời gian = bản sao do lỗi gộp trước đây (không cộng dồn); khác khoảng = hai phần của cùng một ngày.
      if (prev[4] === row[4] && prev[5] === row[5]) prev[3] = Math.max(prev[3], row[3]);
      else {
        prev[3] += row[3];
        if (row[4] && (!prev[4] || row[4] < prev[4])) prev[4] = row[4];
        if (row[5] > prev[5]) prev[5] = row[5];
      }
      if (!prev[6]) prev[6] = row[6];
    });
    (errBuf || []).forEach(function (e) {
      var d = vnYmd(e.ts), code = String(e.code || ''), act = String(e.action || '');
      var k = d + '|' + code + '|' + act;
      if (!byKey[k]) {
        byKey[k] = [d, code, act, 1, e.ts || '', e.ts || '', e.errorId || ''];
        order.push(k);
      } else {
        var cur = byKey[k];
        cur[3] += 1;
        if (!cur[4] || (e.ts && e.ts < cur[4])) cur[4] = e.ts;
        if (!cur[5] || (e.ts && e.ts > cur[5])) cur[5] = e.ts;
        if (!cur[6] && e.errorId) cur[6] = e.errorId;
      }
    });
    var rows = order.map(function (k) { return byKey[k]; });
    var lim = maxRows || 500;
    return rows.length > lim ? rows.slice(rows.length - lim) : rows;
  };

  function writeAggSheet(ss, name, cols, rows) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0ec');
      sh.setFrozenRows(1);
    } else {
      var head = sh.getRange(1, 1, 1, cols.length).getValues()[0];
      if (String(head[0]) !== cols[0]) {
        sh.clearContents();
        sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0ec');
        sh.setFrozenRows(1);
      }
    }
    var last = sh.getLastRow();
    if (rows.length) {
      sh.getRange(2, 1, rows.length, 1).setNumberFormat('@');   // cột khóa ngày giữ dạng văn bản
      sh.getRange(2, 1, rows.length, cols.length).setValues(rows);
      if (last > 1 + rows.length) sh.getRange(2 + rows.length, 1, last - 1 - rows.length, cols.length).clearContent();
    } else if (last > 1) {
      sh.getRange(2, 1, last - 1, cols.length).clearContent();
    }
  }

  /** Xả toàn bộ buffer PerfLogs (tổng hợp theo giờ) & ERROR_LOG (gộp theo ngày/mã/action) vào Google Sheets. */
  Perf.flush = function (writer) {
    if (!readBuf().length && !readJsonBuf(ERR_BUF_KEY).length) {
      return { flushed: 0, errorsFlushed: 0, summary: Perf.summarize([]) };
    }
    var lock = null;
    if (typeof writer !== 'function' && typeof LockService !== 'undefined') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(5000)) return { flushed: 0, skippedBusy: true, summary: Perf.summarize([]) };
    }
    try {
      var buf = readBuf(), errBuf = readJsonBuf(ERR_BUF_KEY);
      if (!buf.length && !errBuf.length) return { flushed: 0, errorsFlushed: 0, summary: Perf.summarize([]) };
      var summary = Perf.summarize(buf);
      if (summary.alerts.length && Q.Env && Q.Env.logError) {
        Q.Env.logError({ type: 'PERF_ALERT', alerts: summary.alerts, summary: summary });
      }
      if (typeof writer === 'function') {
        var arrs = buf.map(function (r) {
          return [r.ts, r.action, r.user, r.ok ? 'TRUE' : 'FALSE', r.code, r.ms, r.lockMs, r.sheetCalls, r.retries429];
        });
        writer(COLS, arrs);
        try { Q.Env.cacheRemove(BUF_KEY); Q.Env.cacheRemove(ERR_BUF_KEY); } catch (e) { /* bỏ qua */ }
        return { flushed: arrs.length, errorsFlushed: errBuf.length, summary: summary };
      }
      if (typeof SpreadsheetApp !== 'undefined' && Q.SheetDriver && Q.SheetDriver.book) {
        var ss = Q.SheetDriver.book();
        var keepDays = (Q.Config && Q.Config.PERF_ARCHIVE_DAYS) || 30;
        var maxErrRows = (Q.Config && Q.Config.ERROR_LOG_MAX_ROWS) || 500;
        var nowIso = Q.Util ? Q.Util.isoNow() : new Date().toISOString();
        var cutoffYmd = vnYmd(new Date(Date.now() - keepDays * 86400000).toISOString());

        if (buf.length) {
          var pSh = ss.getSheetByName('PerfLogs');
          var pExisting = (pSh && pSh.getLastRow() > 1 && String(pSh.getRange(1, 1).getValue()) === PERF_AGG_COLS[0])
            ? pSh.getRange(2, 1, pSh.getLastRow() - 1, PERF_AGG_COLS.length).getValues() : [];
          var pRows = Perf.aggregatePerfRows(pExisting, buf, cutoffYmd, nowIso);
          writeAggSheet(ss, 'PerfLogs', PERF_AGG_COLS, pRows);
        }
        if (errBuf.length) {
          var eSh = ss.getSheetByName('ERROR_LOG');
          var eExisting = (eSh && eSh.getLastRow() > 1 && String(eSh.getRange(1, 1).getValue()) === ERR_COLS[0])
            ? eSh.getRange(2, 1, eSh.getLastRow() - 1, ERR_COLS.length).getValues() : [];
          var eRows = Perf.aggregateErrorRows(eExisting, errBuf, cutoffYmd, maxErrRows);
          writeAggSheet(ss, 'ERROR_LOG', ERR_COLS, eRows);
        }
      } else {
        return { flushed: 0, buffered: buf.length, errorsBuffered: errBuf.length, summary: summary };
      }
      try { Q.Env.cacheRemove(BUF_KEY); Q.Env.cacheRemove(ERR_BUF_KEY); } catch (e) { /* bỏ qua */ }
      return { flushed: buf.length, errorsFlushed: errBuf.length, summary: summary };
    } finally {
      if (lock) try { lock.releaseLock(); } catch (e) { /* bỏ qua */ }
    }
  };

  /** Đọc nhanh báo cáo KPI và buffer lỗi hiện tại từ CacheService. */
  Perf.report = function () { return Perf.summarize(readBuf()); };
  Perf.errorReport = function () { return readJsonBuf(ERR_BUF_KEY); };
})(QLCV);
