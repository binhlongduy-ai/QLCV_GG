/**
 * QLCV_CBTD – Lõi backend.
 * Chạy nguyên bản trên: Google Apps Script (V8), trình duyệt (chế độ demo) và Node (kiểm thử).
 * Các tệp được nạp theo thứ tự số; mọi module gắn vào không gian tên QLCV.
 * Lược đồ khớp docs/appsheet/data-dictionary.md (10 tab) + 3 cột mở rộng ghi ở Q.Schema.extensions.
 */
var QLCV = (typeof QLCV !== 'undefined' && QLCV) ? QLCV : {};

(function (Q) {
  'use strict';

  Q.Config = {
    APP: 'QLCV_CBTD',
    VERSION: '1.1.0',
    BUILD_ID: 'perf-login-20261227', // commit chứa mã backend này; cập nhật tay khi backend đổi (K-09)
    AUDIT_DEDUP_WINDOW: 300,       // số dòng AuditLogs gần nhất để chống ghi trùng (K-10)
    TZ_OFFSET_MIN: 420,            // Asia/Ho_Chi_Minh = UTC+7, không có DST
    PAGE_SIZE: 20,
    PAGE_SIZE_MAX: 100,
    MAX_BODY_BYTES: 64 * 1024,
    RATE_LIMIT_PER_MIN: 240,
    TOKEN_CACHE_SEC: 1800,
    AUTH_FAIL_PER_MIN: 10,         // trần xác minh token thất bại mỗi phút: tối đa ~14.400 UrlFetch/ngày do token rác
    USER_CACHE_SEC: 300,           // hồ sơ người dùng theo email; cập nhật qua API ghi xuyên ngay, sửa trực tiếp trên Sheets có hiệu lực sau tối đa chừng này giây
    REF_CACHE_SEC: 21600,          // bảng tham chiếu (vai trò/quyền) ít đổi (6 giờ), có Policy.clearReference() khi nạp lại
    TABLE_CACHE_SEC: 1800,         // cache đọc-qua từng bảng theo khóa phiên bản ver:<bảng> trong CacheService
    CACHE_WARN_CHUNKS: 6,          // cảnh báo sớm khi bảng đạt số chunk này (trần MAX_CHUNKS = 8)
    IDEMP_CACHE_SEC: 21600,        // cache nhanh khóa chống ghi trùng (6 giờ)
    ARCHIVE_DAYS: 90,              // lưu trữ công việc đã đóng cũ hơn số ngày này
    AUDIT_RETENTION_DAYS: 30,      // giữ AuditLogs nghiệp vụ thường tối đa 30 ngày trong DB (cũ hơn xuất CSV lên Drive rồi xóa)
    AUDIT_ADMIN_RETENTION_DAYS: 365, // giữ AuditLogs thao tác quản trị (user.*, audit.*, admin.*, mail.clearOutbox) tối đa 365 ngày trong DB
    LOGIN_KEEP_PER_USER: 5,        // giữ 5 lần đăng nhập gần nhất/user trong LoginLogs (cũ hơn xóa trực tiếp khi dọn hằng ngày)
    LOGIN_COOLDOWN_SEC: 300,       // giãn cách tối thiểu (giây) giữa 2 lần ghi LoginLogs cùng user + nguồn
    TASK_ARCHIVE_DAYS: 90,         // lưu trữ công việc đã đóng (completed/archived) cũ hơn số ngày này
    MAIL_ARCHIVE_DAYS: 14,         // lưu trữ EmailOutbox đã xử lý xong (SENT/CANCELLED) cũ hơn số ngày này
    MAIL_TRASH_OLDER_DAYS: 7,      // tự động chuyển thư đã gửi trên Gmail cũ hơn số ngày này vào Thùng rác
    NOTIF_READ_DAYS: 14,           // xóa thông báo đã đọc cũ hơn số ngày này (không lưu Archive)
    NOTIF_UNREAD_DAYS: 60,         // xóa thông báo chưa đọc cũ hơn số ngày này
    NOTIF_MAX_PER_USER: 50,        // mỗi người giữ tối đa số thông báo mới nhất này
    NOTIF_MAX_UNREAD: 100,         // mỗi người giữ tối đa thông báo chưa đọc
    PERF_ARCHIVE_DAYS: 30,         // giữ dòng tổng hợp PerfLogs và ERROR_LOG tối đa số ngày này
    ERROR_LOG_MAX_ROWS: 500,       // trần số dòng tối đa của tab ERROR_LOG
    ERROR_ALERT_DAILY: 10,         // ngưỡng cảnh báo VÀNG trên SYS_HEALTH khi 1 mã lỗi vượt mức/ngày
    PERF_SLOW_MS: 2000,            // ngưỡng ms coi là request chậm để ghi nhận vào PerfLogs
    ROW_WARN_THRESHOLD: 15000,     // cảnh báo dung lượng khi tab vượt ngưỡng dòng
    BACKUP_RETENTION_DAYS: 30,
    MAIL_BATCH_SIZE: 20,
    MAIL_LOW_PRIORITY_DAILY_CAP: 20,
    MAIL_MAX_ATTEMPTS: 3,
    MAIL_LEASE_MIN: 10,
    MAIL_QUOTA_ALERT_AT: 15,
    MAIL_REMIND_MAX_PER_DAY: 3,
    MAIL_DUE_SOON_DAYS: 2,
    // Giám sát SYS_HEALTH (55_Svc_Health.js): ngưỡng phần trăm so với trần cache từng bảng / trần ô file / hạn mức thư.
    HEALTH_WARN_PCT: 60,           // bảng đạt % này của trần cache (8 mảnh x 85.000 ký tự) -> VÀNG
    HEALTH_RED_PCT: 85,            // đạt % này -> ĐỎ (từ 100% bảng bị bỏ qua cache)
    SHEETS_CELL_LIMIT: 10000000,   // trần ô của một file Google Sheets (kiến thức chung, cần kiểm chứng lại với tài liệu Google hiện hành)
    CELLS_WARN_PCT: 50,
    CELLS_RED_PCT: 70,
    MAIL_DAILY_LIMIT: 100,         // Gmail thường: 100 người nhận/ngày (Google Apps Script Quotas)
    MAIL_WARN_USED: 60,
    MAIL_RED_USED: 85,
    ARCHIVE_WARN_ROWS: 50000,      // tổng dòng các tab Archive_* nằm cùng file DB
    PERFLOG_WARN_ROWS: 20000,
    TRIGGER_WARN: 16,              // giới hạn 20 trigger/người dùng/script
    HEALTH_KEEP_ROWS: 400,         // số dòng SYS_HEALTH giữ lại (~1 năm làm việc)
    LOCK_TEST_TOOLS: true,         // khóa công cụ test/benchmark/seed trên môi trường Live
    ENABLE_PERF_RECORD: false,     // tắt ghi Perf.record trên mỗi request để giảm tải Live (vẫn giữ ERROR_LOG)
    LOCKED_ACTIONS: { 'admin.restore': 1, 'admin.reconcile': 1, 'admin.mailClear': 1 },
    SNAPSHOT_MAX_TASKS: 2500,      // trần số task Active cho workspace.snapshot (vượt sẽ fallback server)
    LIMITS: { title: 200, description: 2000, narrative: 2000, comment: 1000, name: 200, phone: 20, org: 100 }
  };

  Q.Enums = {
    taskStatus: ['not_started', 'in_progress', 'completed'],
    manualTaskStatus: ['not_started', 'in_progress'],   // 'completed' chỉ đặt tự động theo R8
    priority: ['high', 'normal', 'low'],
    customerType: ['personal', 'business'],
    customerStatus: ['new', 'managed', 'debt_recovery'],
    reviewStatus: ['pending', 'approved', 'rejected'],
    assignmentRole: ['primary', 'collaborator'],
    userStatus: ['active', 'inactive'],
    roleCodes: ['Admin', 'BGD', 'KSV', 'CBTD'],
    orgUnits: ['BGD', 'KHDN', 'KHCN', 'Thẩm Định', 'PGD 01', 'PGD 02', 'PGD 03', 'PGD 05']
  };

  var REVIEW_FIELDS = ['review_status', 'reviewed_by_user_id', 'reviewed_by_email_snapshot', 'reviewed_at', 'review_comment'];

  var tables = {
    Roles: { cols: ['role_id', 'code', 'name', 'description'], pk: 'role_id', reference: true },
    Permissions: { cols: ['permission_id', 'code', 'name', 'description'], pk: 'permission_id', reference: true },
    RolePermissions: { cols: ['role_id', 'permission_id', 'created_at'], pk: null, reference: true },
    Users: {
      cols: ['user_id', 'email', 'employee_code', 'full_name', 'role_id', 'org_unit', 'status', 'created_at', 'updated_at',
        'unread_notifications', 'phone', 'email_optout'],
      pk: 'user_id', prefix: 'USR', immutable: ['user_id', 'email', 'created_at'],
      derived: ['unread_notifications']   // tính từ Notifications (26_Derived.js), không có trong CSV/từ điển dữ liệu
    },
    Customers: {
      cols: ['customer_id', 'customer_code', 'name', 'type', 'phone', 'status', 'created_at', 'updated_at',
        'company_representative', 'archived_at', 'email', 'tax_code', 'org_unit'],
      pk: 'customer_id', prefix: 'CUS', immutable: ['customer_id', 'created_at']
    },
    Tasks: {
      cols: ['task_id', 'task_code', 'customer_id', 'title', 'description', 'status', 'priority', 'due_at',
        'created_by_user_id', 'completed_at', 'created_at', 'updated_at', 'archived_at',
        'approved_progress', 'pending_updates'],
      pk: 'task_id', prefix: 'TSK', immutable: ['task_id', 'task_code', 'created_by_user_id', 'created_at'],
      derived: ['approved_progress', 'pending_updates']   // tính từ TaskUpdates (26_Derived.js)
    },
    TaskAssignees: {
      cols: ['assignment_id', 'task_id', 'user_id', 'assignee_email_snapshot', 'assignment_role', 'assigned_at', 'active'],
      pk: 'assignment_id', prefix: 'ASG',
      immutable: ['assignment_id', 'task_id', 'user_id', 'assignee_email_snapshot', 'assignment_role', 'assigned_at']
    },
    TaskUpdates: {
      cols: ['update_id', 'task_id', 'progress_pct', 'narrative', 'submitted_by_user_id', 'submitted_by_email_snapshot',
        'submitted_at', 'review_status', 'reviewed_by_user_id', 'reviewed_by_email_snapshot', 'reviewed_at', 'review_comment'],
      pk: 'update_id', prefix: 'UPD',
      immutable: ['update_id', 'task_id', 'progress_pct', 'narrative', 'submitted_by_user_id', 'submitted_by_email_snapshot', 'submitted_at'],
      reviewFields: REVIEW_FIELDS
    },
    Notifications: {
      cols: ['notification_id', 'recipient_user_id', 'event_type', 'source_record_id', 'request_or_event_key', 'message',
        'created_at', 'read_at'],
      pk: 'notification_id', prefix: 'NTF',
      immutable: ['notification_id', 'recipient_user_id', 'event_type', 'source_record_id', 'request_or_event_key']
    },
    AuditLogs: {
      cols: ['audit_id', 'actor_user_id', 'actor_email_snapshot', 'action', 'entity_type', 'entity_id', 'request_or_event_key', 'created_at'],
      pk: 'audit_id', prefix: 'AUD', appendOnly: true
    },
    LoginLogs: {
      cols: ['login_id', 'user_id', 'email', 'full_name', 'role_code', 'status', 'source', 'request_key', 'created_at'],
      pk: 'login_id', prefix: 'LGN', appendOnly: true
    },
    EmailOutbox: {
      cols: ['msg_id', 'dedupe_key', 'kind', 'task_id', 'recipient_email', 'subject', 'html_body', 'text_body',
        'priority', 'not_before', 'status', 'attempts', 'lease_until', 'sent_at', 'last_error',
        'cancel_requested', 'retry_requested', 'created_at', 'sender_name', 'reply_to'],
      pk: 'msg_id', prefix: 'MSG',
      immutable: ['msg_id', 'dedupe_key', 'kind', 'created_at']
    }
  };

  var INT_COLS = {
    'TaskUpdates.progress_pct': 1, 'Tasks.approved_progress': 1, 'Tasks.pending_updates': 1,
    'Users.unread_notifications': 1, 'EmailOutbox.priority': 1, 'EmailOutbox.attempts': 1
  };
  var BOOL_COLS = { 'TaskAssignees.active': 1 };

  function isoNoMs(d) { return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }

  function toInt(v) {
    if (v === '' || v === null || v === undefined) return null;
    var n = typeof v === 'number' ? v : parseInt(v, 10);
    return isFinite(n) ? Math.round(n) : null;
  }
  function toBool(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
  function toText(v) {
    if (typeof v === 'string') return v;                 // đường nhanh: phần lớn ô là chuỗi
    if (v === null || v === undefined) return '';
    if (Object.prototype.toString.call(v) === '[object Date]') return isoNoMs(v);
    return String(v);
  }
  /** Bộ chuyển đổi theo cột, chọn MỘT lần cho mỗi bảng (trước đây nối chuỗi "Bảng.cột" cho từng ô của từng dòng). */
  var CONVERTERS = {};
  function convertersOf(t) {
    if (!CONVERTERS[t]) {
      CONVERTERS[t] = tables[t].cols.map(function (c) {
        var key = t + '.' + c;
        return INT_COLS[key] ? toInt : BOOL_COLS[key] ? toBool : toText;
      });
    }
    return CONVERTERS[t];
  }

  Q.Schema = {
    tables: tables,
    /** Cột mở rộng so với data-dictionary.md (cần bổ sung vào từ điển khi nghiệp vụ chấp thuận). */
    extensions: [
      'Tasks.archived_at — lưu trữ thay vì xóa cứng (PER-03, R5)',
      'Customers.archived_at — xóa mềm (PER-08)',
      'Customers.company_representative — Người đại diện công ty (R17)',
      'Tasks.approved_progress, Tasks.pending_updates — số liệu dẫn xuất từ TaskUpdates (tối ưu đọc, xem 26_Derived.js)',
      'Users.unread_notifications — số thông báo chưa đọc, dẫn xuất từ Notifications (xem 26_Derived.js)'
    ],
    names: Object.keys(tables),
    cols: function (t) { return tables[t].cols; },
    normalize: function (t, obj) {
      var cols = tables[t].cols, conv = convertersOf(t), out = {};
      for (var i = 0; i < cols.length; i++) out[cols[i]] = conv[i](obj[cols[i]]);
      return out;
    },
    toArray: function (t, obj) {
      return tables[t].cols.map(function (c) {
        var key = t + '.' + c, v = obj[c];
        if (BOOL_COLS[key]) return v ? 'TRUE' : 'FALSE';
        if (INT_COLS[key]) return (v === null || v === undefined) ? '' : v;
        return v === null || v === undefined ? '' : v;
      });
    }
  };
})(QLCV);
