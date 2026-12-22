/**
 * Điểm vào và bảng định tuyến (composition root của lõi backend).
 * Một endpoint duy nhất: POST { action, idToken, params, requestId } -> { ok, data | error, meta }.
 * Bảng ACTIONS là nơi DUY NHẤT nối tên action với use case; thêm nghiệp vụ = thêm dòng ở đây.
 *
 * Giao thức cho trình duyệt: gửi Content-Type: text/plain (request "đơn giản" nên không cần preflight CORS –
 * Apps Script Web App không trả được header CORS cho OPTIONS). Token đặt trong body, KHÔNG đặt trên URL.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  // write=true: chạy trong khóa script + bắt buộc requestId để thử lại an toàn. auth=false: công khai.
  var ACTIONS = {
    'system.health': { auth: false, fn: function () { return { status: 'ok', app: Q.Config.APP, version: Q.Config.VERSION, buildId: Q.Config.BUILD_ID, runtime: Q.Env.runtime, time: U.isoNow() }; } },
    'auth.me': { fn: Q.DashboardService.me },
    'app.bootstrap': { fn: Q.DashboardService.bootstrap },

    'dashboard.get': { fn: Q.DashboardService.get },
    'dashboard.director': { fn: Q.DashboardService.director },
    'dashboard.overview': { fn: Q.DashboardService.overview },
    'workspace.snapshot': { fn: Q.DashboardService.snapshot },

    'task.list': { fn: Q.TaskService.list },
    'task.get': { fn: Q.TaskService.get },
    'task.create': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.TaskService.create },
    'task.update': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'AuditLogs'], fn: Q.TaskService.update },
    'task.start': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'AuditLogs'], fn: Q.TaskService.start },
    'task.transfer': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.TaskService.transfer },
    'task.setCollaborator': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.TaskService.setCollaborator },
    'task.archive': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.TaskService.archive },
    'task.remind': { write: true, tables: ['Users', 'Tasks', 'TaskAssignees', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.TaskService.remind },

    'progress.submit': { write: true, tables: ['Users', 'Tasks', 'TaskAssignees', 'TaskUpdates', 'Notifications', 'AuditLogs'], fn: Q.ProgressService.submit },
    'progress.review': { write: true, tables: ['Users', 'Tasks', 'TaskAssignees', 'TaskUpdates', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.ProgressService.review },
    'progress.pending': { fn: Q.ProgressService.pending },

    'customer.list': { fn: Q.CustomerService.list },
    'customer.get': { fn: Q.CustomerService.get },
    'customer.create': { write: true, tables: ['Users', 'Customers', 'AuditLogs'], fn: Q.CustomerService.create },
    'customer.update': { write: true, tables: ['Users', 'Customers', 'AuditLogs'], fn: Q.CustomerService.update },
    'customer.quickUpdateContact': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'AuditLogs'], fn: Q.CustomerService.quickUpdateContact },
    'customer.archive': { write: true, tables: ['Users', 'Customers', 'Tasks', 'AuditLogs'], fn: Q.CustomerService.archive },
    'customer.restorePreview': { fn: Q.CustomerService.restorePreview },
    'customer.restore': { write: true, tables: ['Users', 'Customers', 'Tasks', 'TaskAssignees', 'Notifications', 'AuditLogs'], fn: Q.CustomerService.restore },

    'notification.list': { fn: Q.NotificationService.list },
    'notification.count': { fn: Q.NotificationService.count },
    'notification.markRead': { write: true, tables: ['Users', 'Notifications'], fn: Q.NotificationService.markRead },
    'notification.markAllRead': { write: true, tables: ['Users', 'Notifications'], fn: Q.NotificationService.markAllRead },
    'notification.broadcastUnit': { write: true, tables: ['Users', 'Roles', 'Notifications', 'EmailOutbox', 'AuditLogs'], fn: Q.NotificationService.broadcastUnit },
    'notification.support': { write: true, tables: ['Users', 'Roles', 'Notifications', 'AuditLogs'], fn: Q.NotificationService.support },

    'user.options': { fn: Q.UserService.options },
    'user.list': { fn: Q.UserService.list },
    'user.create': { write: true, tables: ['Users', 'AuditLogs', 'EmailOutbox'], fn: Q.UserService.create },
    'user.update': { write: true, tables: ['Users', 'AuditLogs'], fn: Q.UserService.update },
    'user.updateNotify': { write: true, tables: ['Users', 'AuditLogs'], fn: Q.MailService.updateNotify },

    'mail.status': { fn: Q.MailService.status },
    'mail.retry': { write: true, tables: ['Users', 'Tasks', 'TaskAssignees', 'EmailOutbox', 'AuditLogs'], fn: Q.MailService.retry },
    'admin.mailStats': { fn: Q.MailService.adminStats },
    'admin.mailExport': { fn: Q.MailService.adminExport },
    'admin.mailClear': { write: true, tables: ['Users', 'EmailOutbox', 'AuditLogs'], fn: Q.MailService.adminClear },

    'audit.list': { fn: Q.AuditService.list },
    'audit.clear': { write: true, tables: ['Users', 'AuditLogs'], fn: Q.AuditService.clear },
    'login.record': { write: true, noLock: true, tables: ['Users', 'LoginLogs'], fn: Q.LoginService.record },
    'login.list': { fn: Q.LoginService.list },
    'admin.integrity': { fn: Q.IntegrityService.check },
    'admin.reconcile': { write: true, tables: ['Users', 'Tasks', 'TaskAssignees', 'TaskUpdates', 'Notifications', 'AuditLogs'], fn: Q.IntegrityService.reconcile },
    'admin.backup': { write: true, tables: ['Users', 'AuditLogs'], fn: Q.MaintenanceService.backup },
    'admin.restore': { write: true, tables: ['Users'], fn: Q.MaintenanceService.restore }
  };

  /** Xử lý một request đã parse (dùng cho cả Apps Script, demo trình duyệt và kiểm thử). */
  Q.handle = function (body) {
    if (Q.Env.runtime === 'gas' && body && body.action && Q.Config && Q.Config.LOCKED_ACTIONS && Q.Config.LOCKED_ACTIONS[body.action]) {
      return { ok: false, error: { code: 'NOT_ENABLED', message: 'Tính năng này đang tạm khóa để giảm tải và bảo vệ dữ liệu trên hệ thống Live.', details: null }, meta: {} };
    }
    return Q.Pipeline.run(body, ACTIONS);
  };
  Q.actions = function () { return Object.keys(ACTIONS); };

  // ---- Điểm vào của Apps Script Web App ----
  function out(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  }
  Q.doPost = function (e) {
    if (e && !e.postData && e.triggerUid) {
      console.warn('doPost triggered by non-HTTP event, ignoring');
      return;
    }
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > Q.Config.MAX_BODY_BYTES) {
      return out({ ok: false, error: { code: 'VALIDATION', message: 'Nội dung yêu cầu trống hoặc quá lớn.' } });
    }
    var body;
    try { body = JSON.parse(raw); } catch (err) { return out({ ok: false, error: { code: 'VALIDATION', message: 'Yêu cầu không phải JSON hợp lệ.' } }); }
    return out(Q.handle(body));
  };
  Q.doGet = function () { return out(Q.handle({ action: 'system.health' })); };
})(QLCV);

// Hàm toàn cục bắt buộc của Apps Script
function doPost(e) { return QLCV.doPost(e); }
function doGet(e) { return QLCV.doGet(e); }
