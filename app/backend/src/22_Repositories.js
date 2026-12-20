/**
 * Tầng adapter truy cập dữ liệu. Đây là điểm DUY NHẤT trong lõi nghiệp vụ được chạm tới Q.Store;
 * các use case và Policy chỉ làm việc qua Q.Repo, nên đổi nơi lưu (Sheets / bộ nhớ / PostgreSQL)
 * chỉ cần thay driver bên dưới, không sửa nghiệp vụ.
 * Q.Store được đọc lúc gọi (không lúc nạp), vì môi trường bộ nhớ được gắn sau khi các tệp này đã chạy.
 */
(function (Q) {
  'use strict';

  function S() { return Q.Store; }

  /** Các thao tác chung cho mọi bảng. */
  function repoOf(table) {
    return {
      table: table,
      all: function () { return S().all(table); },
      find: function (id) { return S().find(table, id); },
      where: function (pred) { return S().where(table, pred); },
      findBy: function (col, val) { return S().findBy(table, col, val); },
      insert: function (obj) { return S().insert(table, obj); },
      insertMany: function (objs) { return S().insertMany(table, objs); },
      update: function (id, patch) { return S().update(table, id, patch); },
      clearAll: function () { return S().clearTable(table); },
      replaceAll: function (objs) { return S().replaceTable(table, objs); },
      nextId: function () { return S().nextId(table); },
      count: function () { return S().count(table); }
    };
  }

  var Repo = Q.Repo = {
    users: repoOf('Users'),
    roles: repoOf('Roles'),
    permissions: repoOf('Permissions'),
    rolePermissions: repoOf('RolePermissions'),
    customers: repoOf('Customers'),
    tasks: repoOf('Tasks'),
    assignments: repoOf('TaskAssignees'),
    updates: repoOf('TaskUpdates'),
    notifications: repoOf('Notifications'),
    audit: repoOf('AuditLogs'),
    loginLogs: repoOf('LoginLogs'),
    outbox: repoOf('EmailOutbox')
  };

  var inBatch = false;
  var pendingCache = [];

  /** Xóa bộ nhớ đệm dữ liệu của mọi bảng cho request hiện tại (đầu mỗi request). */
  Repo.resetCache = function () { inBatch = false; pendingCache = []; S().reset(); };
  Repo.resetTables = function (tables) { inBatch = false; pendingCache = []; S().resetTables(tables); };
  Repo.beginBatch = function () { inBatch = true; pendingCache = []; S().beginBatch(); };
  Repo.commitBatch = function () { inBatch = false; S().commitBatch(); };
  Repo.rollbackBatch = function () { inBatch = false; pendingCache = []; S().rollbackBatch(); };

  /** Hoãn ghi CacheService cho tới sau khi commitBatch() + Env.flush() thành công (F01). */
  Repo.deferCachePut = function (key, val, sec) {
    if (!Q.Env || !Q.Env.cachePut) return;
    if (!inBatch) {
      try { Q.Env.cachePut(key, val, sec); } catch (e) { /* bỏ qua nếu CacheService lỗi */ }
      return;
    }
    pendingCache.push({ key: key, val: val, sec: sec });
  };
  Repo.flushPendingCache = function () {
    var list = pendingCache;
    pendingCache = [];
    if (!Q.Env || !Q.Env.cachePut || !list.length) return;
    for (var i = 0; i < list.length; i++) {
      try { Q.Env.cachePut(list[i].key, list[i].val, list[i].sec); } catch (e) { /* bỏ qua nếu CacheService lỗi */ }
    }
  };

  /** Repository của một bảng bất kỳ theo tên (dùng cho kiểm tra toàn vẹn quét mọi bảng). */
  Repo.of = repoOf;

  /* ---------- Truy vấn theo nghiệp vụ ---------- */
  Repo.users.byEmail = function (email) { return Repo.users.findBy('email', email)[0] || null; };
  Repo.users.byEmployeeCode = function (code) { return Repo.users.findBy('employee_code', code); };
  Repo.users.byRole = function (roleId) { return Repo.users.where(function (u) { return u.role_id === roleId; }); };

  Repo.roles.idByCode = function (code) {
    var r = Repo.roles.findBy('code', code)[0];
    return r ? r.role_id : null;
  };

  Repo.customers.byCode = function (code) { return Repo.customers.findBy('customer_code', code); };

  Repo.tasks.byCustomer = function (customerId) { return Repo.tasks.findBy('customer_id', customerId); };

  /** Toàn bộ phân công (kể cả đã gỡ) của một công việc. */
  Repo.assignments.forTask = function (taskId) { return Repo.assignments.findBy('task_id', taskId); };
  /** Phân công còn hiệu lực của một công việc. */
  Repo.assignments.activeForTask = function (taskId) {
    return Repo.assignments.forTask(taskId).filter(function (a) { return a.active; });
  };
  /** Phân công còn hiệu lực của một người dùng. */
  Repo.assignments.activeForUser = function (userId) {
    return Repo.assignments.findBy('user_id', userId).filter(function (a) { return a.active; });
  };

  Repo.updates.forTask = function (taskId) { return Repo.updates.findBy('task_id', taskId); };
  Repo.updates.pending = function () {
    return Repo.updates.where(function (u) { return u.review_status === 'pending'; });
  };

  Repo.notifications.forRecipient = function (userId) { return Repo.notifications.findBy('recipient_user_id', userId); };
  Repo.notifications.unreadFor = function (userId) {
    return Repo.notifications.forRecipient(userId).filter(function (n) { return !n.read_at; });
  };
  Repo.notifications.byKey = function (key) { return Repo.notifications.findBy('request_or_event_key', key); };

  Repo.audit.byKey = function (key) { return Repo.audit.findBy('request_or_event_key', key)[0] || null; };
  Repo.audit.tail = function (limit) { return S().readTail('AuditLogs', limit); };
  Repo.audit.nextIdTail = function () { return S().nextIdTail('AuditLogs'); };
  Repo.audit.appendOnly = function (row) { return S().appendOnly('AuditLogs', row); };
  /** Tra khóa trong cửa sổ dòng gần nhất (K-10). Khóa cũ hơn cửa sổ coi như chưa ghi. */
  Repo.audit.recentByKey = function (key) {
    var win = (Q.Config && Q.Config.AUDIT_DEDUP_WINDOW) || 300;
    var rows = Repo.audit.tail(win).items;
    for (var i = 0; i < rows.length; i++) if (rows[i].request_or_event_key === key) return rows[i];
    return null;
  };

  Repo.loginLogs.tail = function (limit) { return S().readTail('LoginLogs', limit); };
  Repo.loginLogs.appendOnly = function (row) { return S().appendOnly('LoginLogs', row); };
  Repo.loginLogs.recentByKey = function (key) {
    var win = (Q.Config && Q.Config.AUDIT_DEDUP_WINDOW) || 300;
    var rows = Repo.loginLogs.tail(win).items;
    for (var i = 0; i < rows.length; i++) if (rows[i].request_key === key) return rows[i];
    return null;
  };

  Repo.outbox.byKey = function (key) { return Repo.outbox.findBy('dedupe_key', key)[0] || null; };
  Repo.outbox.forTask = function (taskId) { return Repo.outbox.findBy('task_id', taskId); };
})(QLCV);
