/**
 * Khởi tạo & vận hành trên Google Sheets (chạy từ trình soạn thảo Apps Script hoặc menu "QLCV").
 * Đây là công cụ quản trị một lần/định kỳ, không phải đường xử lý request; ghi dữ liệu qua Q.Repo.
 *  1) Đặt Script Properties:  SPREADSHEET_ID (nếu script không gắn sổ), GOOGLE_CLIENT_ID, ADMIN_EMAIL,
 *     tùy chọn ALLOWED_DOMAIN, DIRECTOR_EMAILS, BACKUP_FOLDER_ID.
 *  2) Chạy bootstrapDatabase()  -> tạo 10 tab, nạp Roles/Permissions/RolePermissions, tạo Admin đầu tiên.
 *  3) (Chỉ môi trường thử) đặt ALLOW_SEED=true rồi chạy seedDemoData().
 *  4) installTriggers() -> sao lưu hằng ngày.
 * Không nạp dữ liệu khách hàng thật cho tới khi qua cổng bảo mật/chủ dữ liệu (R13).
 */
(function (Q) {
  'use strict';
  var U = Q.Util;
  if (typeof SpreadsheetApp === 'undefined') { Q.Setup = {}; return; }

  var Setup = Q.Setup = {};

  function book() { return Q.SheetDriver.book(); }

  var PAD_ROWS = 20;

  /** Cắt cột thừa và hàng trống thừa (giữ lại PAD_ROWS dòng đệm), đồng thời xóa conditional formatting (giữ file thuần dữ liệu). */
  function trimSheet(sh, expectedCols, padRows) {
    var pad = padRows === undefined ? PAD_ROWS : padRows;
    if (typeof sh.clearConditionalFormatRules === 'function') sh.clearConditionalFormatRules();
    if (typeof sh.getMaxColumns === 'function' && typeof sh.deleteColumns === 'function') {
      var maxC = sh.getMaxColumns();
      if (maxC > expectedCols) sh.deleteColumns(expectedCols + 1, maxC - expectedCols);
    }
    if (typeof sh.deleteRows === 'function') {
      var keepR = Math.max(sh.getLastRow() + pad, 2), maxR = sh.getMaxRows();
      if (maxR > keepR) sh.deleteRows(keepR + 1, maxR - keepR);
    }
  }

  /** Quét công thức / IMPORTRANGE trong vùng dữ liệu để cảnh báo (không tự xóa dữ liệu). */
  function findFormulaWarnings(sh, tableName, colsLen) {
    var last = sh.getLastRow();
    if (last < 1) return [];
    var rg = sh.getRange(1, 1, last, colsLen);
    if (typeof rg.getFormulas !== 'function') return [];
    var formulas = rg.getFormulas(), count = 0, sample = null;
    for (var r = 0; r < formulas.length; r++) {
      for (var c = 0; c < formulas[r].length; c++) {
        if (formulas[r][c]) {
          count++;
          if (!sample) sample = 'R' + (r + 1) + 'C' + (c + 1);
        }
      }
    }
    return count ? ['Cảnh báo: tab ' + tableName + ' có ' + count + ' ô chứa công thức (ví dụ ' + sample + '). File DB chỉ nên chứa dữ liệu thuần.'] : [];
  }

  /** Tạo đủ các tab theo lược đồ; kiểm tra tiêu đề cột của tab đã có (sai thì dừng, không ghi đè). */
  Setup.ensureTabs = function () {
    var ss = book(), report = [];
    Q.Schema.names.forEach(function (t) {
      var cols = Q.Schema.cols(t), sh = ss.getSheetByName(t);
      if (!sh) { sh = ss.insertSheet(t); report.push('Tạo tab ' + t); }
      var head = sh.getRange(1, 1, 1, cols.length).getValues()[0];
      var empty = head.every(function (v) { return v === ''; });
      // Di trú bổ sung: tab cũ có đúng các cột đầu, chỉ thiếu cột mới ở cuối -> thêm tiêu đề cột thiếu (không đụng dữ liệu).
      var n = 0;
      while (n < cols.length && String(head[n]) !== '') n++;
      var prefixOk = n > 0 && cols.slice(0, n).every(function (c, i) { return String(head[i]) === c; }) &&
        head.slice(n).every(function (v) { return v === ''; });
      if (empty) {
        sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0ec');
        sh.setFrozenRows(1);
      } else if (prefixOk && n < cols.length) {
        sh.getRange(1, n + 1, 1, cols.length - n).setValues([cols.slice(n)]).setFontWeight('bold').setBackground('#e8f0ec');
        report.push('Thêm cột vào tab ' + t + ': ' + cols.slice(n).join(', '));
      } else {
        cols.forEach(function (c, i) { if (String(head[i]) !== c) throw new Error('Tab ' + t + ' sai cột ' + (i + 1) + ': cần "' + c + '", đang là "' + head[i] + '".'); });
      }
      // Cắt ô/cột thừa + xóa conditional formatting trước khi định dạng văn bản '@' trên vùng thực tế.
      trimSheet(sh, cols.length, PAD_ROWS);
      sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), cols.length).setNumberFormat('@');
      findFormulaWarnings(sh, t, cols.length).forEach(function (w) { report.push(w); });
      if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.SheetDriver.invalidate(t);
    });
    var def = ss.getSheetByName('Sheet1');
    if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
    return report;
  };

  /** Dọn ô/cột thừa và conditional formatting trên toàn bộ các tab dữ liệu. */
  Setup.trimAllSheets = function () {
    var ss = book(), warnings = [];
    Q.Schema.names.forEach(function (t) {
      var sh = ss.getSheetByName(t), cols = Q.Schema.cols(t);
      if (!sh) return;
      trimSheet(sh, cols.length, PAD_ROWS);
      sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), cols.length).setNumberFormat('@');
      findFormulaWarnings(sh, t, cols.length).forEach(function (w) { warnings.push(w); });
    });
    Q.Env.flush();
    return { ok: true, warnings: warnings };
  };

  /** Nạp bảng tham chiếu (vai trò, quyền) khi bảng còn trống, rồi xóa bộ nhớ đệm vai trò/quyền. */
  Setup.loadReference = function () {
    var R = Q.SeedData.reference;
    ['Roles', 'Permissions', 'RolePermissions'].forEach(function (t) {
      if (Q.Repo.of(t).count() === 0) Q.Repo.of(t).insertMany(R[t]);
    });
    Q.Policy.clearReference();
  };

  Setup.bootstrapDatabase = function () {
    Q.Store.reset();
    var report = Setup.ensureTabs();
    Q.Store.reset();
    Setup.loadReference();
    var adminEmail = (Q.Env.prop('ADMIN_EMAIL') || '').trim().toLowerCase();
    if (Q.Repo.users.count() === 0) {
      if (!adminEmail) throw new Error('Đặt Script Property ADMIN_EMAIL trước khi bootstrap.');
      var now = U.isoNow();
      Q.Repo.users.insert({ user_id: 'USR-001', email: U.email(adminEmail), employee_code: 'ADMIN-001', full_name: 'Quản trị hệ thống',
        role_id: 'ROL-ADMIN', org_unit: 'HOI-SO', status: 'active', created_at: now, updated_at: now, unread_notifications: 0 });
      report.push('Tạo Admin đầu tiên: ' + adminEmail);
    }
    var fixed = Q.Derived.recomputeAll();   // điền số liệu dẫn xuất cho dữ liệu có sẵn (kể cả sau khi thêm cột)
    if (fixed.tasks || fixed.users) report.push('Tính lại số liệu dẫn xuất: ' + fixed.tasks + ' công việc, ' + fixed.users + ' người dùng');
    if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.Schema.names.forEach(function (t) { Q.SheetDriver.invalidate(t); });
    console.log(report.join('\n') || 'Cơ sở dữ liệu đã sẵn sàng.');
    return report;
  };

  /** Chỉ cho môi trường thử: nạp dữ liệu tổng hợp (data/appsheet-synthetic). Từ chối nếu đã có dữ liệu. */
  Setup.seedDemoData = function () {
    if (Q.Env.prop('ALLOW_SEED') !== 'true') throw new Error('Từ chối: cần ALLOW_SEED=true (chỉ môi trường thử, dữ liệu tổng hợp).');
    if (Q.Env.runtime === 'gas' && Q.Config && Q.Config.LOCK_TEST_TOOLS) {
      throw new Error('Từ chối: công cụ nạp dữ liệu mẫu đã bị khóa trên Live (LOCK_TEST_TOOLS=true).');
    }
    Q.Store.reset();
    Setup.ensureTabs();
    Q.Store.reset();
    ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'TaskUpdates', 'Notifications', 'AuditLogs'].forEach(function (t) {
      if (Q.Repo.of(t).count() > 0) throw new Error('Từ chối: tab ' + t + ' đã có dữ liệu.');
    });
    Setup.loadReference();
    var adminEmail = (Q.Env.prop('ADMIN_EMAIL') || '').trim().toLowerCase();
    var D = Q.SeedData.demo;
    Object.keys(D).forEach(function (t) {
      Q.Repo.of(t).insertMany(D[t].map(function (r) {
        // Cho phép đăng nhập thử bằng tài khoản Admin thật của người cài đặt.
        if (t === 'Users' && r.user_id === 'USR-001' && adminEmail) { r = Object.assign({}, r, { email: adminEmail }); }
        return r;
      }));
    });
    Q.Derived.recomputeAll();   // dữ liệu mẫu (CSV) không có cột dẫn xuất: tính từ TaskUpdates và Notifications
    console.log('Đã nạp dữ liệu tổng hợp.');
  };

  /** Chạy kiểm tra toàn vẹn dưới quyền Admin đầu tiên (dùng từ trình soạn thảo). */
  Setup.checkIntegrity = function () {
    Q.Store.reset();
    var admin = Q.Repo.users.byRole(Q.Repo.roles.idByCode('Admin'))[0];
    var res = Q.IntegrityService.check({ perms: { 'user.manage': true }, user: admin });
    console.log(JSON.stringify(res, null, 2));
    return res;
  };

  /** Chỉ chủ sở hữu được sửa trực tiếp các tab (R4). */
  Setup.protectSheets = function () {
    var me = Session.getEffectiveUser();
    Q.Schema.names.forEach(function (t) {
      var sh = book().getSheetByName(t), prot = sh.protect().setDescription('QLCV: chỉ chủ sở hữu được sửa trực tiếp (R4)');
      prot.addEditor(me);
      prot.removeEditors(prot.getEditors().filter(function (u) { return u.getEmail() !== me.getEmail(); }));
      if (prot.canDomainEdit()) prot.setDomainEdit(false);
    });
  };

  Setup.installTriggers = function () {
    var owner = (Q.Env.prop('TRIGGER_OWNER_EMAIL') || '').trim().toLowerCase();
    if (owner && typeof Session !== 'undefined') {
      var runner = '';
      try { runner = String((Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || '')).trim().toLowerCase(); } catch (e) { /* bỏ qua */ }
      if (runner !== owner) {
        var warnMsg = 'Cảnh báo bảo mật: Chỉ tài khoản ' + owner + ' mới được phép cài đặt/quản lý trigger (tài khoản hiện tại: ' + (runner || 'không xác định') + ').';
        (console.warn || console.log)(warnMsg);
        throw new Error(warnMsg);
      }
    }
    var managed = { dailyBackup: 1, dailyLogCleanup: 1, keepWarm: 1, flushPerfLogs: 1, archiveOldLogs: 1, checkInactiveUsers: 1, buildDigest: 1, dispatchMail: 1, dailyHealth: 1, cleanupSentGmail: 1, purgeNotifications: 1 };
    ScriptApp.getProjectTriggers().forEach(function (tr) {
      if (managed[tr.getHandlerFunction()]) ScriptApp.deleteTrigger(tr);
    });
    ScriptApp.newTrigger('dailyLogCleanup').timeBased().everyDays(1).atHour(1).create();
    ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(2).create();
    ScriptApp.newTrigger('keepWarm').timeBased().everyMinutes(5).create();
    ScriptApp.newTrigger('archiveOldLogs').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
    ScriptApp.newTrigger('cleanupSentGmail').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(4).create();
    ScriptApp.newTrigger('purgeNotifications').timeBased().everyDays(1).atHour(4).nearMinute(10).create();
    ScriptApp.newTrigger('checkInactiveUsers').timeBased().everyDays(1).atHour(7).nearMinute(30).create();
    ScriptApp.newTrigger('buildDigest').timeBased().everyDays(1).atHour(7).nearMinute(45).create();
    ScriptApp.newTrigger('dispatchMail').timeBased().everyMinutes(5).create();
    ScriptApp.newTrigger('dailyHealth').timeBased().everyDays(1).atHour(22).create();
  };

  Setup.showConfig = function () {
    var hasClient = !!Q.Env.prop('GOOGLE_CLIENT_ID'), hasBackup = !!Q.Env.prop('BACKUP_FOLDER_ID');
    var warnings = [];
    if (!hasClient) warnings.push('Thiếu GOOGLE_CLIENT_ID: đăng nhập Google sẽ báo lỗi INTERNAL.');
    if (!hasBackup) warnings.push('Thiếu BACKUP_FOLDER_ID: sao lưu thủ công/tự động sẽ báo lỗi để tránh lưu vào gốc Drive.');
    var out = { spreadsheet: Q.Env.prop('SPREADSHEET_ID') || '(gắn sổ)', clientId: hasClient,
      allowedDomain: Q.Env.prop('ALLOWED_DOMAIN') || '(không giới hạn)', directors: Q.Env.prop('DIRECTOR_EMAILS') || '(chưa đặt)',
      backupFolder: Q.Env.prop('BACKUP_FOLDER_ID') || '(CHƯA ĐẶT - bắt buộc)', triggerOwner: Q.Env.prop('TRIGGER_OWNER_EMAIL') || '(chưa khóa)', allowSeed: Q.Env.prop('ALLOW_SEED') === 'true',
      version: Q.Config.VERSION, buildId: Q.Config.BUILD_ID, warnings: warnings };
    console.log(JSON.stringify(out, null, 2));
    return out;
  };

  /** Lưu trữ AuditLogs, Notifications đã đọc và công việc đã đóng cũ hơn ARCHIVE_DAYS / TASK_ARCHIVE_DAYS sang tab Archive_* (K-12). */
  Setup.archiveOldLogs = function () {
    return Q.Env.lock(function () {
      var ss = book(), nowMs = Q.Env.now().getTime();
      var days = (Q.Config && Q.Config.ARCHIVE_DAYS) || 90;
      var taskDays = (Q.Config && Q.Config.TASK_ARCHIVE_DAYS) || days;
      var mailDays = (Q.Config && Q.Config.MAIL_ARCHIVE_DAYS) || 30;
      var cutoff = new Date(nowMs - days * 86400000).toISOString();
      var taskCutoff = new Date(nowMs - taskDays * 86400000).toISOString();
      var mailCutoff = new Date(nowMs - mailDays * 86400000).toISOString();
      var moved = { AuditLogs: 0, Notifications: 0, EmailOutbox: 0, Tasks: 0, TaskAssignees: 0, TaskUpdates: 0 };

      function moveRows(t, shouldArchive) {
        var sh = ss.getSheetByName(t);
        if (!sh || sh.getLastRow() < 2) return 0;
        var cols = Q.Schema.cols(t), n = cols.length;
        var vals = sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues();
        var archiveRows = [], keepRows = [];
        vals.forEach(function (r) {
          if (r.every(function (v) { return v === '' || v === null; })) return;
          if (shouldArchive(r, cols)) archiveRows.push(r); else keepRows.push(r);
        });
        if (!archiveRows.length) return 0;
        var arcName = 'Archive_' + t, arc = ss.getSheetByName(arcName) || ss.insertSheet(arcName);
        if (arc.getLastRow() === 0) arc.getRange(1, 1, 1, n).setValues([cols]).setFontWeight('bold');
        arc.getRange(arc.getLastRow() + 1, 1, archiveRows.length, n).setValues(archiveRows);
        if (keepRows.length) {
          sh.getRange(2, 1, keepRows.length, n).setValues(keepRows);
          if (vals.length > keepRows.length) {
            sh.getRange(2 + keepRows.length, 1, vals.length - keepRows.length, n).clearContent();
          }
        } else {
          sh.getRange(2, 1, vals.length, n).clearContent();
        }
        trimSheet(sh, n, PAD_ROWS);
        if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.SheetDriver.invalidate(t);
        return archiveRows.length;
      }

      // Lưu trữ công việc đã đóng (completed hoặc archived) quá taskDays kèm TaskAssignees & TaskUpdates để giữ toàn vẹn.
      var tCols = Q.Schema.cols('Tasks'), idIdx = tCols.indexOf('task_id'), stIdx = tCols.indexOf('status'),
        compIdx = tCols.indexOf('completed_at'), arcIdx = tCols.indexOf('archived_at'), updIdx = tCols.indexOf('updated_at');
      var archivedTaskIds = {};
      moved.Tasks = moveRows('Tasks', function (r) {
        var st = String(r[stIdx] || ''), arcAt = String(r[arcIdx] || '');
        if (st !== 'completed' && !arcAt) return false;
        var ts = arcAt || String(r[compIdx] || '') || String(r[updIdx] || '');
        if (ts && ts < taskCutoff) {
          archivedTaskIds[String(r[idIdx] || '')] = 1;
          return true;
        }
        return false;
      });
      if (moved.Tasks > 0) {
        ['TaskAssignees', 'TaskUpdates'].forEach(function (child) {
          var tidIdx = Q.Schema.cols(child).indexOf('task_id');
          moved[child] = moveRows(child, function (r) { return !!archivedTaskIds[String(r[tidIdx] || '')]; });
        });
      }

      // Lưu trữ thư EmailOutbox đã hoàn tất (SENT/CANCELLED) cũ hơn MAIL_ARCHIVE_DAYS để giữ bảng nhẹ.
      var mCols = Q.Schema.cols('EmailOutbox'), mStIdx = mCols.indexOf('status'),
        mSentIdx = mCols.indexOf('sent_at'), mCreIdx = mCols.indexOf('created_at');
      moved.EmailOutbox = moveRows('EmailOutbox', function (r) {
        var st = String(r[mStIdx] || '');
        if (st !== 'SENT' && st !== 'CANCELLED') return false;
        var ts = String(r[mSentIdx] || '') || String(r[mCreIdx] || '');
        return !!(ts && ts < mailCutoff);
      });

      Q.Env.flush();
      console.log('Đã lưu trữ: ' + JSON.stringify(moved));
      return moved;
    });
  };

  /** Dọn thông báo cũ trực tiếp (không lưu Archive) & cắt ô thừa trên sheet Notifications. */
  Setup.purgeNotifications = function () {
    return Q.Env.lock(function () {
      Q.Repo.resetTables(['Users', 'Notifications']);
      Q.Repo.beginBatch();
      var res = Q.NotificationService.purge();
      if (res.removed > 0) {
        Q.Repo.commitBatch();
        Q.Env.flush();
        var sh = book().getSheetByName('Notifications');
        if (sh) trimSheet(sh, Q.Schema.cols('Notifications').length, PAD_ROWS);
        if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.SheetDriver.invalidate('Notifications');
      } else {
        Q.Repo.commitBatch();
      }
      return res;
    });
  };

  /**
   * Dọn tự động hằng ngày ngoài giờ (01:00):
   * - AuditLogs: thao tác nghiệp vụ thường giữ 30 ngày (AUDIT_RETENTION_DAYS), thao tác quản trị giữ 365 ngày (AUDIT_ADMIN_RETENTION_DAYS); quá hạn xuất CSV lên Drive rồi xóa.
   * - LoginLogs: giữ 5 lần truy cập gần nhất mỗi user (LOGIN_KEEP_PER_USER), cũ hơn xuất CSV lên Drive rồi xóa.
   */
  var ADMIN_AUDIT_ACTIONS = {
    'user.create': 1, 'user.update': 1, 'user.unlock': 1, 'user.auto_deactivate': 1,
    'audit.clear': 1,
    'admin.reconcile': 1, 'admin.backup': 1,
    'mail.clearOutbox': 1
  };

  Setup.dailyLogCleanup = function (opts) {
    opts = opts || {};
    return Q.Env.lock(function () {
      var ss = book(), nowMs = Q.Env.now().getTime(), today = U.today();
      var auditDays = (Q.Config && Q.Config.AUDIT_RETENTION_DAYS) || 30;
      var adminAuditDays = (Q.Config && Q.Config.AUDIT_ADMIN_RETENTION_DAYS) || 365;
      var keepPerUser = (Q.Config && Q.Config.LOGIN_KEEP_PER_USER) || 5;
      var auditCutoff = new Date(nowMs - auditDays * 86400000).toISOString();
      var adminAuditCutoff = new Date(nowMs - adminAuditDays * 86400000).toISOString();
      var folderId = (opts.folderId !== undefined ? opts.folderId : (Q.Env.prop('BACKUP_FOLDER_ID') || '')).trim();

      function writeCsv(filename, csv) {
        if (typeof opts.driveWriter === 'function') { opts.driveWriter(filename, csv); return true; }
        if (!folderId || typeof DriveApp === 'undefined') return false;
        DriveApp.getFolderById(folderId).createFile(filename, csv, MimeType.CSV);
        return true;
      }

      function processTable(tableName, splitFn, filePrefix, tableOpts) {
        tableOpts = tableOpts || {};
        var sh = ss.getSheetByName(tableName);
        if (!sh || sh.getLastRow() < 2) return { kept: 0, exported: 0, removed: 0, file: null };
        var cols = Q.Schema.cols(tableName), n = cols.length;
        var vals = sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues().filter(function (r) {
          return !r.every(function (v) { return v === '' || v === null; });
        });
        var split = splitFn(vals, cols);
        if (!split.expired.length) return { kept: split.kept.length, exported: 0, removed: 0, file: null };

        var filename = null, exported = 0;
        if (!tableOpts.skipExport) {
          filename = filePrefix + '_' + today + '.csv';
          try {
            var okWrite = writeCsv(filename, U.buildCsv(cols, split.expired));
            if (!okWrite) {
              if (Q.Env.logError) Q.Env.logError({ warn: 'LOG_CLEANUP_SKIP', table: tableName, reason: 'missing_backup_folder' });
              return { kept: vals.length, exported: 0, removed: 0, skipped: 'missing_backup_folder' };
            }
            exported = split.expired.length;
          } catch (err) {
            if (Q.Env.logError) Q.Env.logError({ warn: 'LOG_CLEANUP_DRIVE_ERR', table: tableName, message: String((err && err.message) || err) });
            return { kept: vals.length, exported: 0, removed: 0, error: String((err && err.message) || err) };
          }
        }

        if (split.kept.length) {
          sh.getRange(2, 1, split.kept.length, n).setValues(split.kept);
          if (vals.length > split.kept.length) sh.getRange(2 + split.kept.length, 1, vals.length - split.kept.length, n).clearContent();
        } else {
          sh.getRange(2, 1, vals.length, n).clearContent();
        }
        trimSheet(sh, n, PAD_ROWS);
        if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.SheetDriver.invalidate(tableName);
        return { kept: split.kept.length, exported: exported, removed: split.expired.length, file: filename };
      }

      var auditRes = processTable('AuditLogs', function (vals, cols) {
        var tsIdx = cols.indexOf('created_at'), actIdx = cols.indexOf('action');
        var kept = [], expired = [];
        vals.forEach(function (r) {
          var ts = String(r[tsIdx] || '');
          var act = String(r[actIdx] || '');
          var cutoff = ADMIN_AUDIT_ACTIONS[act] ? adminAuditCutoff : auditCutoff;
          if (ts && ts < cutoff) expired.push(r); else kept.push(r);
        });
        return { kept: kept, expired: expired };
      }, 'QLCV_AuditLogs_Archive');

      var loginRes = processTable('LoginLogs', function (vals, cols) {
        var uidIdx = cols.indexOf('user_id'), tsIdx = cols.indexOf('created_at'), idIdx = cols.indexOf('login_id');
        var byUser = {};
        vals.forEach(function (r) {
          var uid = String(r[uidIdx] || '_unknown');
          if (!byUser[uid]) byUser[uid] = [];
          byUser[uid].push(r);
        });
        var kept = [], expired = [];
        Object.keys(byUser).forEach(function (uid) {
          var list = byUser[uid].slice().sort(function (a, b) {
            var ka = String(a[tsIdx] || '') + String(a[idIdx] || '');
            var kb = String(b[tsIdx] || '') + String(b[idIdx] || '');
            return ka > kb ? -1 : ka < kb ? 1 : 0;
          });
          list.forEach(function (r, idx) {
            if (idx < keepPerUser) kept.push(r); else expired.push(r);
          });
        });
        kept.sort(function (a, b) {
          var ka = String(a[tsIdx] || '') + String(a[idIdx] || '');
          var kb = String(b[tsIdx] || '') + String(b[idIdx] || '');
          return ka < kb ? -1 : ka > kb ? 1 : 0;
        });
        return { kept: kept, expired: expired };
      }, 'QLCV_LoginLogs_Archive', { skipExport: true });

      Q.Env.flush();
      return { audit: auditRes, login: loginRes };
    });
  };

  /** Chuyển các dòng AuditLogs cũ ghi nhận actor_user_id='SYSTEM' / 'system@qlcv.local' sang tài khoản TRIGGER_OWNER_EMAIL hoặc Admin. */
  Setup.fixSystemAuditActor = function () {
    return Q.Env.lock(function () {
      Q.Repo.resetCache();
      var propEmail = String((Q.Env.prop && Q.Env.prop('TRIGGER_OWNER_EMAIL')) || '').trim().toLowerCase();
      var adminRoleId = Q.Repo.roles.idByCode('Admin');
      var activeAdmins = Q.Repo.users.byRole(adminRoleId).filter(function (u) { return u.status === 'active'; });
      var sysUser = (propEmail && Q.Repo.users.byEmail(propEmail)) || activeAdmins[0] || Q.Repo.users.all()[0];
      if (!sysUser) throw new Error('Không tìm thấy tài khoản Users hợp lệ để gán actor_user_id.');
      var sysEmail = propEmail || sysUser.email;

      var ss = book();
      var sh = ss.getSheetByName('AuditLogs');
      if (!sh || sh.getLastRow() < 2) return { updated: 0, targetUserId: sysUser.user_id, email: sysEmail };
      var cols = Q.Schema.cols('AuditLogs'), n = cols.length;
      var uidIdx = cols.indexOf('actor_user_id'), emIdx = cols.indexOf('actor_email_snapshot');
      var range = sh.getRange(2, 1, sh.getLastRow() - 1, n);
      var vals = range.getValues();
      var updated = 0;
      vals.forEach(function (r) {
        var uid = String(r[uidIdx] || '').trim();
        var em = String(r[emIdx] || '').trim().toLowerCase();
        if (uid === 'SYSTEM' || em === 'system@qlcv.local') {
          r[uidIdx] = sysUser.user_id;
          r[emIdx] = sysEmail;
          updated++;
        }
      });
      if (updated > 0) {
        range.setValues(vals);
        if (Q.SheetDriver && Q.SheetDriver.invalidate) Q.SheetDriver.invalidate('AuditLogs');
      }
      Q.Env.flush();
      return { updated: updated, targetUserId: sysUser.user_id, email: sysEmail };
    });
  };

  /** Xếp hàng & gửi ngay email WELCOME cho các user được tạo trong ngày hôm nay (giờ VN). */
  Setup.sendWelcomeToday = function (targetYmd) {
    var ymd = targetYmd || U.today();
    var offsetMs = ((Q.Config && Q.Config.TZ_OFFSET_MIN) || 420) * 60000;
    function toVnYmd(iso) {
      var t = Date.parse(String(iso || ''));
      return isNaN(t) ? String(iso || '').slice(0, 10) : new Date(t + offsetMs).toISOString().slice(0, 10);
    }
    var queuedUsers = [];
    Q.Env.lock(function () {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      try {
        var rolesById = {};
        Q.Repo.roles.all().forEach(function (r) { rolesById[r.role_id] = r; });
        var adminRoleId = Q.Repo.roles.idByCode('Admin');
        var sysUser = Q.Repo.users.byRole(adminRoleId).filter(function (u) { return u.status === 'active'; })[0] || { full_name: 'Quản trị viên' };
        var matched = Q.Repo.users.all().filter(function (u) {
          return u.status === 'active' && toVnYmd(u.created_at) === ymd;
        });
        matched.forEach(function (u) {
          var added = Q.MailService.enqueueWelcome({ user: sysUser }, u, rolesById[u.role_id] || null);
          queuedUsers.push({ userId: u.user_id, email: u.email, fullName: u.full_name, queued: added });
        });
        Q.Repo.commitBatch();
        Q.Env.flush();
      } catch (e) {
        Q.Repo.rollbackBatch();
        throw e;
      }
    });
    var dispatchRes = queuedUsers.length ? Q.MailService.dispatch() : { sent: 0, failed: 0, deferred: 0 };
    return { date: ymd, users: queuedUsers, dispatch: dispatchRes };
  };

  /** Lưu trữ toàn bộ công việc chưa lưu trữ tại PGD 02 có tiêu đề bắt đầu bằng "QLKH V1". */
  Setup.archivePgd02QlkhV1 = function (opts) {
    opts = opts || {};
    var dryRun = !!opts.dryRun;
    return Q.Env.lock(function () {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      try {
        var propEmail = String((Q.Env.prop && Q.Env.prop('TRIGGER_OWNER_EMAIL')) || '').trim().toLowerCase();
        var adminRoleId = Q.Repo.roles.idByCode('Admin');
        var activeAdmins = Q.Repo.users.byRole(adminRoleId).filter(function (u) { return u.status === 'active'; });
        var actor = (propEmail && Q.Repo.users.byEmail(propEmail)) || activeAdmins[0] || Q.Repo.users.all()[0];
        if (!actor) throw new Error('Không tìm thấy tài khoản Admin hợp lệ để ghi nhật ký.');
        var ctx = Q.Policy.build(actor);

        var unitIds = Q.Policy.taskIdsForUnit('PGD 02');
        var nowIso = U.isoNow();
        var archived = [];

        Q.Repo.tasks.all().forEach(function (t) {
          if (t.archived_at) return;
          if (!unitIds[t.task_id]) return;
          var title = String(t.title || '').trim();
          if (title.toUpperCase().indexOf('QLKH V1') !== 0) return;

          var active = Q.Assignments.activeOf(t.task_id);
          var prim = Q.Domain.Assignment.primaryOf(active);
          var primUser = prim ? Q.Repo.users.find(prim.user_id) : null;

          if (!dryRun) {
            Q.Repo.tasks.update(t.task_id, { archived_at: nowIso, updated_at: nowIso });
            Q.Audit.log(ctx, 'task.archive', 'Task', t.task_id, 'evt-archive-pgd02-qlkhv1-' + t.task_id);
            if (Q.MailService) Q.MailService.cancelForTask(t.task_id);
          }
          archived.push({
            taskId: t.task_id,
            taskCode: t.task_code,
            title: t.title,
            status: t.status,
            dueAt: t.due_at,
            primaryName: primUser ? primUser.full_name : ''
          });
        });

        if (dryRun) {
          Q.Repo.rollbackBatch();
        } else {
          Q.Repo.commitBatch();
          Q.Env.flush();
          Q.Repo.flushPendingCache();
        }
        return { dryRun: dryRun, count: archived.length, tasks: archived };
      } catch (e) {
        Q.Repo.rollbackBatch();
        throw e;
      }
    });
  };
})(QLCV);

// ---- Hàm toàn cục để chọn trong trình soạn thảo / menu ----
function bootstrapDatabase() { return QLCV.Setup.bootstrapDatabase(); }
function seedDemoData() { return QLCV.Setup.seedDemoData(); }
function checkIntegrity() { return QLCV.Setup.checkIntegrity(); }
function fixSystemAuditActor() {
  var r = QLCV.Setup.fixSystemAuditActor();
  console.log('fixSystemAuditActor: ' + JSON.stringify(r));
  return r;
}
function sendWelcomeToday() {
  var r = QLCV.Setup.sendWelcomeToday();
  console.log('sendWelcomeToday: ' + JSON.stringify(r));
  return r;
}
function archivePgd02QlkhV1() {
  var r = QLCV.Setup.archivePgd02QlkhV1({ dryRun: false });
  console.log('archivePgd02QlkhV1: ' + JSON.stringify(r));
  return r;
}
function protectSheets() { return QLCV.Setup.protectSheets(); }
function installTriggers() { return QLCV.Setup.installTriggers(); }
function showConfig() { return QLCV.Setup.showConfig(); }
function dailyBackup() {
  QLCV.Env.flush();
  return QLCV.Backup.run('daily');
}
function purgeNotifications() {
  var r = QLCV.Setup.purgeNotifications();
  console.log('purgeNotifications: ' + JSON.stringify(r));
  return r;
}
function archiveOldLogs() { return QLCV.Setup.archiveOldLogs(); }
function dailyLogCleanup() { var r = QLCV.Setup.dailyLogCleanup(); console.log('dailyLogCleanup: ' + JSON.stringify(r)); return r; }
function trimAllSheets() { return QLCV.Setup.trimAllSheets(); }
function flushPerfLogs() { return QLCV.Perf ? QLCV.Perf.flush() : { flushed: 0 }; }
function perfReport() { var r = QLCV.Perf ? QLCV.Perf.report() : null; console.log(JSON.stringify(r, null, 2)); return r; }
function keepWarm() {
  if (QLCV.Perf && QLCV.Perf.flush && QLCV.Env && QLCV.Env.prop && QLCV.Env.prop('ENABLE_PERF_RECORD') !== 'false') {
    try { QLCV.Perf.flush(); } catch (e) { /* bỏ qua */ }
  }
  return QLCV.Config.VERSION;
}
function buildDigest() { var r = QLCV.MailService ? QLCV.MailService.buildDigest() : { queued: 0 }; console.log('buildDigest: ' + JSON.stringify(r)); return r; }
function checkInactiveUsers() { var r = QLCV.InactivityService ? QLCV.InactivityService.run() : { skipped: 'missing' }; console.log('checkInactiveUsers: ' + JSON.stringify(r)); return r; }
function dispatchMail() { var r = QLCV.MailService ? QLCV.MailService.dispatch() : { sent: 0 }; console.log('dispatchMail: ' + JSON.stringify(r)); return r; }
function cleanupSentGmail() { var r = QLCV.MailService ? QLCV.MailService.cleanupSentGmail() : { trashed: 0 }; console.log('cleanupSentGmail: ' + JSON.stringify(r)); return r; }
function dailyHealth() { var r = QLCV.HealthService ? QLCV.HealthService.run() : { level: 'n/a' }; console.log('dailyHealth: ' + JSON.stringify({ level: r.level, alerts: r.alerts, notified: r.notified, errors: r.errors })); return r; }
function checkMailQuota() { var q = MailApp.getRemainingDailyQuota(); console.log('MailApp quota left: ' + q); return q; }
function onEdit(e) {
  try {
    if (e && e.range && QLCV.SheetDriver && QLCV.SheetDriver.invalidate) {
      QLCV.SheetDriver.invalidate(e.range.getSheet().getName());
    }
  } catch (err) { /* bỏ qua */ }
}
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('QLCV')
      .addItem('Khởi tạo cơ sở dữ liệu', 'bootstrapDatabase')
      .addItem('Kiểm tra toàn vẹn', 'checkIntegrity')
      .addItem('Khóa quyền sửa trực tiếp các tab', 'protectSheets')
      .addItem('Cài sao lưu hằng ngày', 'installTriggers')
      .addItem('Dọn ô thừa & định dạng', 'trimAllSheets')
      .addItem('Kiểm tra sức khỏe CSDL (SYS_HEALTH)', 'dailyHealth')
      .addItem('Hiển thị cấu hình', 'showConfig')
      .addToUi();
  } catch (e) { /* không có UI (chạy độc lập) */ }
}
