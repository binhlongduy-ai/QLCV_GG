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
  var MAX_BUF = 120;
  var COLS = ['created_at', 'action', 'user_email', 'ok', 'code', 'ms', 'lock_ms', 'sheet_calls', 'retries_429'];

  var Perf = Q.Perf = {};

  function readBuf() {
    try {
      var raw = Q.Env.cacheGet(BUF_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function writeBuf(arr) {
    try {
      Q.Env.cachePut(BUF_KEY, JSON.stringify(arr.slice(-MAX_BUF)), 21600);
    } catch (e) { /* bỏ qua nếu CacheService đầy */ }
  }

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

  /** Xả toàn bộ buffer trong CacheService vào tab PerfLogs bằng một lượt setValues (có khóa trên GAS chống ghi trùng). */
  Perf.flush = function (writer) {
    var lock = null;
    if (typeof writer !== 'function' && typeof LockService !== 'undefined') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(5000)) return { flushed: 0, skippedBusy: true, summary: Perf.summarize([]) };
    }
    try {
      var buf = readBuf();
      if (!buf.length) return { flushed: 0, summary: Perf.summarize([]) };
      var summary = Perf.summarize(buf);
      if (summary.alerts.length && Q.Env && Q.Env.logError) {
        Q.Env.logError({ type: 'PERF_ALERT', alerts: summary.alerts, summary: summary });
      }
      var arrs = buf.map(function (r) {
        return [r.ts, r.action, r.user, r.ok ? 'TRUE' : 'FALSE', r.code, r.ms, r.lockMs, r.sheetCalls, r.retries429];
      });
      if (typeof writer === 'function') {
        writer(COLS, arrs);
      } else if (typeof SpreadsheetApp !== 'undefined' && Q.SheetDriver && Q.SheetDriver.book) {
        var ss = Q.SheetDriver.book();
        var sh = ss.getSheetByName('PerfLogs');
        if (!sh) {
          sh = ss.insertSheet('PerfLogs');
          sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#e8f0ec');
          sh.setFrozenRows(1);
        }
        sh.getRange(sh.getLastRow() + 1, 1, arrs.length, COLS.length).setValues(arrs);
      } else {
        return { flushed: 0, buffered: buf.length, summary: summary };
      }
      try { Q.Env.cacheRemove(BUF_KEY); } catch (e) { /* bỏ qua */ }
      return { flushed: arrs.length, summary: summary };
    } finally {
      if (lock) try { lock.releaseLock(); } catch (e) { /* bỏ qua */ }
    }
  };

  /** Đọc nhanh báo cáo KPI hiện tại từ buffer trong CacheService. */
  Perf.report = function () { return Perf.summarize(readBuf()); };
})(QLCV);
