/** Use case: tra cứu nhật ký kiểm toán (R12). Chỉ đọc; không có thao tác sửa hay xóa. */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy;

  var Audit = Q.AuditService = {};

  Audit.list = function (ctx, p) {
    P.require(ctx, 'audit.view');
    p = p || {};
    var pageNo = Math.max(1, parseInt(p.page, 10) || 1);
    var pageSize = Math.min(Q.Config.PAGE_SIZE_MAX, Math.max(1, parseInt(p.pageSize, 10) || Q.Config.PAGE_SIZE));
    var unfiltered = !p.action && !p.actorUserId && !p.entityId && !p.from && !p.to;
    // K-10: Khi xem trang 1 không lọc trên GAS, đọc nhanh phần đuôi thay vì toàn bộ tab.
    if (unfiltered && pageNo === 1 && Q.Env.runtime === 'gas') {
      var tail = Q.Repo.audit.tail(pageSize);
      return {
        items: tail.items.map(function (a) {
          return { auditId: a.audit_id, actorUserId: a.actor_user_id, actorEmail: a.actor_email_snapshot, action: a.action,
            entityType: a.entity_type, entityId: a.entity_id, createdAt: a.created_at };
        }),
        total: tail.total, page: 1, pageSize: pageSize, totalPages: Math.max(1, Math.ceil(tail.total / pageSize))
      };
    }
    var rows = Q.Repo.audit.all();
    if (p.action) rows = rows.filter(function (a) { return a.action === p.action; });
    if (p.actorUserId) rows = rows.filter(function (a) { return a.actor_user_id === p.actorUserId; });
    if (p.entityId) rows = rows.filter(function (a) { return a.entity_id === p.entityId; });
    if (p.from) rows = rows.filter(function (a) { return a.created_at.slice(0, 10) >= p.from; });
    if (p.to) rows = rows.filter(function (a) { return a.created_at.slice(0, 10) <= p.to; });
    rows = U.sortBy(rows, function (a) { return a.created_at + a.audit_id; }, 'desc');
    var page = U.paginate(rows, p);
    page.items = page.items.map(function (a) {
      return { auditId: a.audit_id, actorUserId: a.actor_user_id, actorEmail: a.actor_email_snapshot, action: a.action,
        entityType: a.entity_type, entityId: a.entity_id, createdAt: a.created_at };
    });
    return page;
  };

  /** Xóa toàn bộ nhật ký kiểm toán sau khi máy chủ tự xuất CSV lên Google Drive (BACKUP_FOLDER_ID), rồi ghi dòng đầu tiên. */
  Audit.clear = function (ctx, p, meta) {
    P.require(ctx, 'user.manage');
    var key = 'evt-audit.clear-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) {
      return {
        cleared: true,
        replayed: true,
        firstRecord: {
          auditId: dup.audit_id, actorEmail: dup.actor_email_snapshot,
          action: dup.action, entityType: dup.entity_type, entityId: dup.entity_id, createdAt: dup.created_at
        }
      };
    }

    var nowIso = U.isoNow();
    var cols = Q.Schema.cols('AuditLogs');
    var existing = Q.Repo.audit.all();
    var csvRows = existing.map(function (r) {
      return cols.map(function (c) { return r[c] === undefined || r[c] === null ? '' : r[c]; });
    });
    var csv = U.buildCsv(cols, csvRows);
    var stamp = nowIso.replace(/[:]/g, '-').replace(/\.\d+Z$/, 'Z');
    var serverFileName = 'QLCV_AuditLogs_BeforeClear_' + stamp + '.csv';

    if (Q.Env && typeof Q.Env.writeBackupCsv === 'function') {
      try {
        Q.Env.writeBackupCsv(serverFileName, csv);
      } catch (e) {
        U.fail('INTERNAL', 'Không thể sao lưu AuditLogs lên Drive trước khi xóa: ' + String((e && e.message) || e));
      }
    } else {
      var folderId = String((Q.Env && Q.Env.prop && Q.Env.prop('BACKUP_FOLDER_ID')) || '').trim();
      if (!folderId) U.fail('VALIDATION', 'Chưa cấu hình BACKUP_FOLDER_ID nên không thể sao lưu AuditLogs trước khi xóa.');
      if (typeof DriveApp === 'undefined') U.fail('INTERNAL', 'DriveApp không khả dụng để sao lưu AuditLogs.');
      try {
        DriveApp.getFolderById(folderId).createFile(serverFileName, csv, MimeType.CSV);
      } catch (err) {
        U.fail('INTERNAL', 'Lỗi sao lưu AuditLogs lên Google Drive: ' + String((err && err.message) || err));
      }
    }

    Q.Repo.audit.clearAll();
    var info = serverFileName + ' | Google Drive (BACKUP_FOLDER_ID) | ' + nowIso + ' (' + existing.length + ' dòng)';
    var rec = Q.Audit.log(ctx, 'audit.clear', 'AuditExportFile', info, key);
    return {
      cleared: true,
      replayed: false,
      backupFile: serverFileName,
      exportedCount: existing.length,
      firstRecord: {
        auditId: rec.audit_id, actorEmail: rec.actor_email_snapshot,
        action: rec.action, entityType: rec.entity_type, entityId: rec.entity_id, createdAt: rec.created_at
      }
    };
  };
})(QLCV);
