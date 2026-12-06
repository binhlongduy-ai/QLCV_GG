/**
 * Giám sát sức khỏe CSDL (SYS_HEALTH): đo mức tăng dữ liệu trước khi nó làm chậm hệ thống, ghi 1 dòng/ngày vào tab
 * SYS_HEALTH và báo Admin qua hàng đợi EmailOutbox khi ở mức VÀNG/ĐỎ.
 *
 * Chỉ ĐO và CẢNH BÁO: không sửa, không xóa, không lưu trữ dữ liệu nào của nghiệp vụ.
 * Chạy bằng trigger dailyHealth() (17:30 giờ VN, để cửa sổ cờ cache 6 giờ còn phủ giờ hành chính).
 * Không ghi thông tin khách hàng hay nội dung thư: chỉ số dòng, phần trăm, số đếm.
 *
 * Các phép đo:
 *  1) Mức dùng "trần cache" từng bảng: ước tính dung lượng JSON nén của bảng so với 8 mảnh x 85.000 ký tự của
 *     11_Driver_Sheet.js. Từ 100% bảng bị bỏ qua cache và mỗi request đọc thẳng Sheets.
 *  2) Cờ sự kiện cache thực tế (hev:<bảng>) do driver đặt khi gặp CACHE_SKIP/CACHE_ERR trong 6 giờ qua.
 *  3) Tổng số ô của file so với trần Sheets (SHEETS_CELL_LIMIT), kể cả các tab Archive_* và PerfLogs.
 *  4) Mail: số thư đã dùng trong ngày so với hạn mức, thư FAILED/DEFERRED.
 *  5) Số trigger của dự án so với giới hạn 20.
 */
(function (Q) {
  'use strict';

  var Health = Q.HealthService = {};

  // Hằng số của driver (11_Driver_Sheet.js); lấy từ driver khi có để không lệch.
  var DEFAULT_CHUNK_CHARS = 85000, DEFAULT_MAX_CHUNKS = 8, SAMPLE_ROWS = 200;
  var RANK = { GREEN: 0, YELLOW: 1, RED: 2 };
  var LABEL = { GREEN: 'XANH', YELLOW: 'VÀNG', RED: 'ĐỎ' };
  var SHEET = 'SYS_HEALTH';
  var COLS = ['date', 'level', 'cells_used', 'cells_pct', 'sheets', 'archive_rows', 'perf_rows', 'mail_used_today',
    'mail_quota_left', 'mail_pending', 'mail_deferred', 'mail_failed', 'triggers', 'cache_events', 'alerts', 'detail'];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function cfg(key, def) {
    var v = Q.Config && Q.Config[key];
    return v === undefined || v === null ? def : v;
  }

  function levelOf(value, warn, red) { return value >= red ? 'RED' : value >= warn ? 'YELLOW' : 'GREEN'; }
  function worse(a, b) { return RANK[b] > RANK[a] ? b : a; }

  function vnYmd(date) {
    var off = (cfg('TZ_OFFSET_MIN', 420)) * 60000;
    return new Date(date.getTime() + off).toISOString().slice(0, 10);
  }
  function vnYmdOfIso(iso) {
    var t = Date.parse(String(iso || ''));
    return isFinite(t) ? vnYmd(new Date(t)) : '';
  }

  function onGas() {
    return typeof SpreadsheetApp !== 'undefined' && Q.SheetDriver && typeof Q.SheetDriver.book === 'function';
  }

  function cacheLimits() {
    var lim = Q.SheetDriver && Q.SheetDriver.limits ? Q.SheetDriver.limits() : null;
    return { chunkChars: (lim && lim.chunkChars) || DEFAULT_CHUNK_CHARS, maxChunks: (lim && lim.maxChunks) || DEFAULT_MAX_CHUNKS };
  }

  /** Số dòng dữ liệu và độ dài JSON trung bình của một dòng (lấy mẫu các dòng cuối) cho một bảng nghiệp vụ. */
  function sizeOfTable(book, t) {
    var cols = Q.Schema.cols(t), n = cols.length;
    if (book) {
      var sh = book.getSheetByName(t);
      if (!sh) return { rows: 0, avgChars: 0, missing: true };
      var last = sh.getLastRow(), rows = Math.max(0, last - 1);
      if (!rows) return { rows: 0, avgChars: 0 };
      var take = Math.min(SAMPLE_ROWS, rows);
      var vals = sh.getRange(last - take + 1, 1, take, n).getValues(), sum = 0;
      vals.forEach(function (r) { sum += JSON.stringify(r).length; });
      return { rows: rows, avgChars: Math.round(sum / take) };
    }
    var all = Q.Repo.of(t).all(), cnt = all.length;
    if (!cnt) return { rows: 0, avgChars: 0 };
    var sample = all.slice(-SAMPLE_ROWS), s2 = 0;
    sample.forEach(function (r) { s2 += JSON.stringify(Q.Schema.toArray(t, r)).length; });
    return { rows: cnt, avgChars: Math.round(s2 / sample.length) };
  }

  /** Đếm dòng của một tab ngoài lược đồ (Archive_*, PerfLogs, SYS_HEALTH). */
  function lastDataRow(sh) { return Math.max(0, sh.getLastRow() - 1); }

  Health.measure = function () {
    var now = Q.Env.now(), date = vnYmd(now), alerts = [], level = 'GREEN', errors = [];
    function flag(lv, msg) { level = worse(level, lv); if (lv !== 'GREEN') alerts.push('[' + LABEL[lv] + '] ' + msg); }

    var book = null;
    if (onGas()) { try { book = Q.SheetDriver.book(); } catch (e) { errors.push('book: ' + String(e && e.message || e)); } }
    var lim = cacheLimits(), capChars = lim.chunkChars * lim.maxChunks;
    var warnPct = cfg('HEALTH_WARN_PCT', 60), redPct = cfg('HEALTH_RED_PCT', 85);

    // 1) Bảng nghiệp vụ so với trần cache + cờ sự kiện cache thực tế.
    var tables = {}, cacheEvents = [];
    var skip = { Roles: 1, Permissions: 1, RolePermissions: 1 };
    Q.Schema.names.forEach(function (t) {
      if (skip[t]) return;
      try {
        var sz = sizeOfTable(book, t);
        if (sz.missing) { tables[t] = { rows: 0, cachePct: 0, missing: true }; return; }
        var pct = Math.round(sz.rows * (sz.avgChars + 1) * 100 / capChars);
        tables[t] = { rows: sz.rows, avgChars: sz.avgChars, cachePct: pct };
        var lv = levelOf(pct, warnPct, redPct);
        if (lv === 'RED' && pct >= 100) flag('RED', 'Bảng ' + t + ' ước tính ' + pct + '% trần cache (' + sz.rows + ' dòng): vượt trần, mỗi request đọc thẳng Sheets. Cần lưu trữ dữ liệu cũ.');
        else if (lv !== 'GREEN') flag(lv, 'Bảng ' + t + ' ước tính ' + pct + '% trần cache (' + sz.rows + ' dòng).');
      } catch (e) { errors.push(t + ': ' + String(e && e.message || e)); }
      var ev = null;
      try { ev = Q.Env.cacheGet('hev:' + t); } catch (e2) { /* bỏ qua */ }
      if (ev) {
        cacheEvents.push(t + '=' + ev);
        var kind = String(ev).split('|')[0];
        flag('RED', 'Bảng ' + t + ' gặp ' + (kind === 'ERR' ? 'CACHE_ERR (ghi cache thất bại, kiểm tra kích thước mảnh theo byte với chữ có dấu)' : 'CACHE_SKIP (quá trần cache)') + ' trong 6 giờ qua.');
      }
    });

    // 2) Tổng số ô của file và các tab lưu trữ/đo lường.
    var cells = 0, sheetCount = 0, archiveRows = 0, perfRows = 0;
    if (book) {
      try {
        book.getSheets().forEach(function (sh) {
          sheetCount++;
          cells += sh.getMaxRows() * sh.getMaxColumns();
          var nm = sh.getName ? sh.getName() : sh.name;
          if (String(nm).indexOf('Archive_') === 0) archiveRows += lastDataRow(sh);
          if (nm === 'PerfLogs') perfRows = lastDataRow(sh);
        });
      } catch (e) { errors.push('cells: ' + String(e && e.message || e)); }
    } else {
      Object.keys(tables).forEach(function (t) { cells += (tables[t].rows + 1) * Q.Schema.cols(t).length; sheetCount++; });
    }
    var cellLimit = cfg('SHEETS_CELL_LIMIT', 10000000);
    var cellsPct = Math.round(cells * 1000 / cellLimit) / 10;
    var cl = levelOf(cellsPct, cfg('CELLS_WARN_PCT', 50), cfg('CELLS_RED_PCT', 70));
    if (cl !== 'GREEN') flag(cl, 'File DB dùng ' + cellsPct + '% trần ' + cellLimit + ' ô (kể cả tab Archive_* và PerfLogs).');
    if (archiveRows >= cfg('ARCHIVE_WARN_ROWS', 50000)) flag('YELLOW', 'Các tab Archive_* đã có ' + archiveRows + ' dòng nằm cùng file DB; cần xuất ra file lưu trữ riêng.');
    if (perfRows >= cfg('PERFLOG_WARN_ROWS', 20000)) flag('YELLOW', 'PerfLogs đã có ' + perfRows + ' dòng và chưa có chính sách xóa.');

    // 3) Mail.
    var mail = { pending: 0, deferred: 0, failed: 0, sentToday: 0, quotaLeft: null, used: 0 };
    try {
      Q.Repo.outbox.all().forEach(function (r) {
        var st = String(r.status || 'PENDING');
        if (st === 'PENDING' || st === 'PROCESSING') mail.pending++;
        else if (st === 'DEFERRED') mail.deferred++;
        else if (st === 'FAILED') mail.failed++;
        else if (st === 'SENT' && vnYmdOfIso(r.sent_at) === date) mail.sentToday++;
      });
      mail.quotaLeft = Q.Env.quotaLeft ? Q.Env.quotaLeft() : null;
    } catch (e) { errors.push('mail: ' + String(e && e.message || e)); }
    var dailyLimit = cfg('MAIL_DAILY_LIMIT', 100);
    mail.used = mail.quotaLeft !== null && mail.quotaLeft !== undefined ? Math.max(0, dailyLimit - mail.quotaLeft) : mail.sentToday;
    var ml = levelOf(mail.used, cfg('MAIL_WARN_USED', 60), cfg('MAIL_RED_USED', 85));
    if (ml !== 'GREEN') flag(ml, 'Đã dùng ' + mail.used + '/' + dailyLimit + ' hạn mức gửi thư trong ngày.');
    if (mail.failed > 0) flag('YELLOW', mail.failed + ' thư ở trạng thái FAILED, cần xem Quản trị → Hệ thống.');
    if (mail.deferred > 0) flag('YELLOW', mail.deferred + ' thư đang DEFERRED do hạn mức/thời gian.');

    // 4) Trigger của dự án.
    var triggers = null;
    try { if (typeof ScriptApp !== 'undefined') triggers = ScriptApp.getProjectTriggers().length; } catch (e) { errors.push('triggers: ' + String(e && e.message || e)); }
    if (triggers !== null && triggers >= cfg('TRIGGER_WARN', 16)) flag('YELLOW', 'Dự án có ' + triggers + '/20 trigger.');

    // 5) Thông báo: số chưa đọc quá 30 ngày và số dòng lớn nhất theo người.
    var notifStaleUnread = 0, notifMaxPerUser = 0;
    try {
      var staleCut = new Date(now.getTime() - cfg('NOTIF_UNREAD_DAYS', 30) * 86400000).toISOString();
      var byU = {};
      Q.Repo.notifications.all().forEach(function (n) {
        var uid = n.recipient_user_id || '_';
        byU[uid] = (byU[uid] || 0) + 1;
        if (byU[uid] > notifMaxPerUser) notifMaxPerUser = byU[uid];
        if (!n.read_at && n.created_at && String(n.created_at) < staleCut) notifStaleUnread++;
      });
      if (notifStaleUnread > 0) flag('YELLOW', notifStaleUnread + ' thông báo chưa đọc quá ' + cfg('NOTIF_UNREAD_DAYS', 30) + ' ngày.');
      if (notifMaxPerUser > cfg('NOTIF_MAX_UNREAD', 100)) flag('YELLOW', 'Thông báo nhiều nhất theo người: ' + notifMaxPerUser + ' dòng.');
    } catch (e) { errors.push('notif: ' + String(e && e.message || e)); }

    // 6) ERROR_LOG: cảnh báo VÀNG nếu một mã lỗi vượt ngưỡng >= ERROR_ALERT_DAILY (10 lần/ngày).
    var maxErrToday = 0;
    if (book) {
      try {
        var errSh = book.getSheetByName('ERROR_LOG');
        if (errSh && errSh.getLastRow() > 1) {
          var errThreshold = cfg('ERROR_ALERT_DAILY', 10);
          errSh.getRange(2, 1, errSh.getLastRow() - 1, 4).getValues().forEach(function (r) {
            if (String(r[0] || '') !== date) return;
            var cnt = Number(r[3]) || 0;
            if (cnt > maxErrToday) maxErrToday = cnt;
            if (cnt >= errThreshold) {
              flag('YELLOW', 'ERROR_LOG: lỗi ' + r[1] + ' (' + (r[2] || '-') + ') xảy ra ' + cnt + ' lần trong ngày.');
            }
          });
        }
      } catch (e) { errors.push('error_log: ' + String(e && e.message || e)); }
    }

    return {
      date: date, level: level, cells: cells, cellsPct: cellsPct, sheets: sheetCount, archiveRows: archiveRows, perfRows: perfRows,
      mail: mail, triggers: triggers, cacheEvents: cacheEvents, tables: tables,
      notifStaleUnread: notifStaleUnread, notifMaxPerUser: notifMaxPerUser, maxErrToday: maxErrToday,
      alerts: alerts, errors: errors
    };
  };

  function detailOf(res) {
    var d = {};
    Object.keys(res.tables).forEach(function (t) { d[t] = [res.tables[t].rows, res.tables[t].cachePct]; });
    d._notif = [res.notifStaleUnread || 0, res.notifMaxPerUser || 0];
    d._errMax = res.maxErrToday || 0;
    return JSON.stringify(d);
  }

  function rowOf(res) {
    return [res.date, res.level, res.cells, res.cellsPct, res.sheets, res.archiveRows, res.perfRows, res.mail.used,
      res.mail.quotaLeft === null || res.mail.quotaLeft === undefined ? '' : res.mail.quotaLeft, res.mail.pending, res.mail.deferred,
      res.mail.failed, res.triggers === null ? '' : res.triggers, res.cacheEvents.join(' ; '), res.alerts.join('\n'), detailOf(res)];
  }

  /** Ghi (hoặc ghi đè) dòng của ngày vào tab SYS_HEALTH; giữ tối đa HEALTH_KEEP_ROWS dòng gần nhất. Chỉ chạy trên Apps Script. */
  Health.record = function (res) {
    if (!onGas()) return { recorded: false, reason: 'not_gas' };
    var book = Q.SheetDriver.book(), keep = cfg('HEALTH_KEEP_ROWS', 400);
    var sh = book.getSheetByName(SHEET);
    if (!sh) {
      sh = book.insertSheet(SHEET);
      sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#e8f0ec');
      if (sh.setFrozenRows) sh.setFrozenRows(1);
      sh.getRange(2, 1, keep + 20, COLS.length).setNumberFormat('@');
    }
    var row = rowOf(res).map(function (v) { return v === null || v === undefined ? '' : (typeof v === 'number' ? v : String(v)); });
    var last = sh.getLastRow(), target = last + 1, replaced = false;
    if (last >= 2 && String(sh.getRange(last, 1, 1, 1).getValues()[0][0]).slice(0, 10) === res.date) { target = last; replaced = true; }
    sh.getRange(target, 1, 1, COLS.length).setValues([row]);
    var over = sh.getLastRow() - 1 - keep;
    if (over > 0 && typeof sh.deleteRows === 'function') sh.deleteRows(2, over);
    return { recorded: true, replaced: replaced };
  };

  function textOf(res) {
    var lines = ['Mức tổng thể: ' + LABEL[res.level] + ' (ngày ' + res.date + ')', ''];
    res.alerts.forEach(function (a) { lines.push('- ' + a); });
    lines.push('', 'Chi tiết xem tab SYS_HEALTH trong file DB. Thư này không chứa dữ liệu khách hàng.');
    return lines.join('\n');
  }

  /** Báo Admin qua EmailOutbox: ĐỎ mỗi ngày một thư; VÀNG tối đa một thư mỗi tuần (khóa chống trùng theo ngày/tuần). */
  Health.notify = function (res) {
    if (res.level === 'GREEN') return { queued: 0, reason: 'green' };
    if (String(Q.Env.prop('MAIL_ENABLED') || 'Y').toUpperCase() === 'N') return { queued: 0, reason: 'mail_disabled' };
    var admin = String(Q.Env.prop('ADMIN_EMAIL') || '').trim().toLowerCase();
    if (!admin || !EMAIL_RE.test(admin)) return { queued: 0, reason: 'no_admin_email' };
    var dayMs = Date.parse(res.date + 'T00:00:00Z'), dow = new Date(dayMs).getUTCDay();   // 0 = Chủ nhật
    var monday = new Date(dayMs - ((dow + 6) % 7) * 86400000).toISOString().slice(0, 10);
    var key = res.level === 'RED' ? 'HEALTH|RED|' + res.date : 'HEALTH|YELLOW|' + monday;
    var subject = '[QLCV] Cảnh báo sức khỏe CSDL: ' + LABEL[res.level];
    return Q.Env.lock(function () {
      Q.Repo.resetTables(['EmailOutbox']);
      Q.Repo.beginBatch();
      try {
        var n = Q.MailService.enqueue([{ dedupeKey: key, kind: 'ADMIN_ALERT', priority: 1, to: admin, subject: subject, text: textOf(res) }]);
        Q.Repo.commitBatch();
        Q.Env.flush();
        return { queued: n, key: key };
      } catch (e) {
        Q.Repo.rollbackBatch();
        throw e;
      }
    });
  };

  /** Đo → ghi SYS_HEALTH → báo Admin. Không ném lỗi ra ngoài trigger. */
  Health.run = function (opts) {
    opts = opts || {};
    var res = Health.measure(), rec = null, note = null;
    try { rec = Health.record(res); } catch (e) { res.errors.push('record: ' + String(e && e.message || e)); }
    if (opts.notify !== false) {
      try { note = Health.notify(res); } catch (e) { res.errors.push('notify: ' + String(e && e.message || e)); }
    }
    if (res.errors.length && Q.Env.logError) Q.Env.logError({ warn: 'HEALTH_ERRORS', errors: res.errors.slice(0, 10) });
    return { level: res.level, date: res.date, alerts: res.alerts, recorded: rec, notified: note, errors: res.errors, measure: res };
  };

  Health.COLS = COLS.slice();
})(QLCV);
