/* TỆP SINH TỰ ĐỘNG bởi tools/build.js – lõi backend chạy trong trình duyệt cho chế độ DEMO. */
/* ---- 00_Namespace.js ---- */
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

/* ---- 01_Util.js ---- */
/** Tiện ích: lỗi nghiệp vụ, kiểm tra đầu vào, ngày giờ, phân trang. */
(function (Q) {
  'use strict';

  function AppError(code, message, details) {
    this.name = 'AppError';
    this.code = code;
    this.message = message;
    this.details = details || null;
  }
  AppError.prototype = Object.create(Error.prototype);
  AppError.prototype.constructor = AppError;

  var U = Q.Util = { AppError: AppError };

  U.fail = function (code, message, details) { throw new AppError(code, message, details); };
  U.invalid = function (field, message) { throw new AppError('VALIDATION', message, { field: field }); };

  function isoNoMs(d) { return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  U.iso = isoNoMs;
  U.isoNow = function () { return isoNoMs(Q.Env.now()); };
  /** Ngày hiện tại theo múi giờ Việt Nam, dạng YYYY-MM-DD. */
  U.today = function () {
    return new Date(Q.Env.now().getTime() + Q.Config.TZ_OFFSET_MIN * 60000).toISOString().slice(0, 10);
  };
  U.pad = function (n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; };
  U.uniq = function (a) { var m = {}, o = []; a.forEach(function (x) { if (!m[x]) { m[x] = 1; o.push(x); } }); return o; };

  /** Chuẩn hóa để tìm kiếm không dấu. */
  U.norm = function (s) {
    return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  };

  var CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

  U.str = function (v, o) {
    o = o || {};
    var label = o.label || o.field || 'Giá trị';
    if (v === null || v === undefined) v = '';
    if (typeof v === 'number') v = String(v);
    if (typeof v !== 'string') U.invalid(o.field, label + ' không hợp lệ.');
    v = v.replace(CTRL, '').trim();
    if (o.required && !v) U.invalid(o.field, label + ' là bắt buộc.');
    if (v && o.min && v.length < o.min) U.invalid(o.field, label + ' tối thiểu ' + o.min + ' ký tự.');
    if (o.max && v.length > o.max) U.invalid(o.field, label + ' tối đa ' + o.max + ' ký tự.');
    if (v && o.pattern && !o.pattern.test(v)) U.invalid(o.field, label + ' không đúng định dạng.');
    return v;
  };

  U.oneOf = function (v, list, o) {
    o = o || {};
    if (v === undefined || v === null || v === '') {
      if (o.def !== undefined) return o.def;
      if (o.required) U.invalid(o.field, (o.label || o.field) + ' là bắt buộc.');
      return '';
    }
    if (list.indexOf(v) < 0) U.invalid(o.field, (o.label || o.field) + ' không hợp lệ.');
    return v;
  };

  U.ymd = function (v, o) {
    o = o || {};
    var s = U.str(v, { field: o.field, label: o.label, required: o.required });
    if (!s) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    var ok = false;
    if (m) {
      var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      ok = d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
    }
    if (!ok) U.invalid(o.field, (o.label || o.field) + ' phải có dạng YYYY-MM-DD.');
    return s;
  };

  /** Tiến độ lũy kế: chỉ nhận số nguyên 0–100 (chặn "50%", 150, -1, 50.5). */
  U.pct = function (v, o) {
    o = o || {};
    var n;
    if (typeof v === 'number') n = v;
    else if (typeof v === 'string' && /^\d{1,3}$/.test(v.trim())) n = parseInt(v, 10);
    else n = NaN;
    if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n > 100) {
      U.invalid(o.field || 'progressPct', 'Tiến độ phải là số nguyên từ 0 đến 100.');
    }
    return n;
  };

  U.email = function (v, o) {
    o = o || {};
    var s = U.str(v, { field: o.field, label: o.label || 'Email', required: true, max: 254 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) U.invalid(o.field, (o.label || 'Email') + ' không hợp lệ.');
    return s;
  };

  U.bool = function (v) { return v === true || v === 'true' || v === 'TRUE' || v === 1; };

  U.pageArgs = function (p) {
    var page = parseInt(p && p.page, 10), size = parseInt(p && p.pageSize, 10);
    if (!(page >= 1)) page = 1;
    if (!(size >= 1)) size = Q.Config.PAGE_SIZE;
    if (size > Q.Config.PAGE_SIZE_MAX) size = Q.Config.PAGE_SIZE_MAX;
    return { page: page, size: size };
  };

  U.paginate = function (items, p) {
    var a = U.pageArgs(p), start = (a.page - 1) * a.size;
    return { items: items.slice(start, start + a.size), page: a.page, pageSize: a.size, total: items.length };
  };

  U.sortBy = function (arr, keyFn, dir) {
    var m = dir === 'desc' ? -1 : 1;
    return arr.slice().sort(function (x, y) {
      var a = keyFn(x), b = keyFn(y);
      return a < b ? -m : a > b ? m : 0;
    });
  };

  /** Thoát ký tự đầu công thức (= + - @) chống CSV injection và bọc dấu ngoặc kép theo RFC 4180. */
  U.toCsvCell = function (v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  U.buildCsv = function (cols, rows) {
    return '\uFEFF' + [cols].concat(rows).map(function (r) { return r.map(U.toCsvCell).join(','); }).join('\r\n');
  };
})(QLCV);

/* ---- 02_Store.js ---- */
/**
 * Lớp lưu trữ dùng chung. Mọi quy tắc toàn vẹn nằm ở đây, độc lập với nơi lưu (Google Sheets / bộ nhớ / sau này là Postgres):
 *  - khóa chính duy nhất; sinh ID tuần tự bằng bộ đếm (không quét lại bảng mỗi lần ghi);
 *  - chỉ mục khóa chính và chỉ mục theo cột (findBy) được CẬP NHẬT TĂNG DẦN khi ghi, không dựng lại toàn bộ;
 *  - cột bất biến (immutable) không được sửa; AuditLogs chỉ được ghi thêm;
 *  - bộ nhớ đệm theo từng request, bản ghi trả về bị đóng băng (chống sửa nhầm).
 *
 * Driver cần cung cấp: read(table) -> [obj], append(table, obj), write(table, index, obj).
 * Tùy chọn: appendMany(table, [obj]) để ghi nhiều dòng trong một lượt gọi.
 * Vị trí (index) của một dòng trong mảng rows không đổi vì lớp này không xóa cứng dòng nào.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  function freeze(o) { return Object.freeze(o); }
  function keyOf(v) { return String(v); }

  /** Số thứ tự của một ID dạng PREFIX-123, hoặc null nếu không khớp. */
  function seqOf(def, id) {
    if (!def.prefix || typeof id !== 'string') return null;
    var m = new RegExp('^' + def.prefix + '-(\\d+)$').exec(id);
    return m ? parseInt(m[1], 10) : null;
  }

  Q.makeStore = function (driver) {
    var cache = {};
    var tailSeq = {};
    var batch = null;   // nếu khác null: gom insert theo bảng và gộp update theo từng dòng cho tới commitBatch()

    function load(t) {
      if (!Q.Schema.tables[t]) U.fail('INTERNAL', 'Bảng không tồn tại: ' + t);
      if (!cache[t]) {
        cache[t] = {
          rows: driver.read(t).map(function (r) { return freeze(Q.Schema.normalize(t, r)); }),
          pk: null,            // khóa chính -> vị trí, dựng lần đầu khi cần
          by: Object.create(null), // cột -> (giá trị -> danh sách vị trí), dựng theo yêu cầu
          seq: undefined       // số thứ tự lớn nhất đã dùng, dựng lần đầu khi cần
        };
      }
      return cache[t];
    }

    function pkMap(t) {
      var c = load(t), pk = Q.Schema.tables[t].pk;
      if (!pk) U.fail('INTERNAL', 'Bảng ' + t + ' không có khóa chính.');
      if (!c.pk) {
        c.pk = Object.create(null);
        c.rows.forEach(function (r, i) { c.pk[r[pk]] = i; });
      }
      return c.pk;
    }

    function seqOfTable(t, c) {
      if (c.seq === undefined) {
        var def = Q.Schema.tables[t], max = 0;
        c.rows.forEach(function (r) { var n = seqOf(def, r[def.pk]); if (n !== null && n > max) max = n; });
        c.seq = max;
      }
      return c.seq;
    }

    /** Thêm một dòng mới vào cuối và đưa vào mọi chỉ mục đang có. */
    function addRow(t, c, row) {
      var def = Q.Schema.tables[t], i = c.rows.length;
      c.rows.push(row);
      if (c.pk && def.pk) c.pk[row[def.pk]] = i;
      Object.keys(c.by).forEach(function (col) {
        var m = c.by[col], k = keyOf(row[col]);
        (m[k] = m[k] || []).push(i);
      });
      if (c.seq !== undefined && def.pk) {
        var n = seqOf(def, row[def.pk]);
        if (n !== null && n > c.seq) c.seq = n;
      }
    }

    /** Chèn vị trí i vào danh sách đã sắp tăng dần, để thứ tự kết quả luôn theo thứ tự dòng (như khi dựng mới). */
    function insertSorted(list, i) {
      var lo = 0, hi = list.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (list[mid] < i) lo = mid + 1; else hi = mid; }
      list.splice(lo, 0, i);
    }

    /** Sau khi sửa một dòng tại vị trí i: chỉ di chuyển vị trí trong những chỉ mục theo cột có giá trị đổi. */
    function reindexChanged(c, i, before, after) {
      Object.keys(c.by).forEach(function (col) {
        var ko = keyOf(before[col]), kn = keyOf(after[col]);
        if (ko === kn) return;
        var m = c.by[col], list = m[ko] || [], at = list.indexOf(i);
        if (at >= 0) list.splice(at, 1);
        m[kn] = m[kn] || [];
        insertSorted(m[kn], i);
      });
    }

    var S = {
      reset: function () { cache = {}; tailSeq = {}; batch = null; if (driver.reset) driver.reset(); },
      resetTables: function (tables) {
        if (!Array.isArray(tables)) { S.reset(); return; }
        tables.forEach(function (t) { delete cache[t]; delete tailSeq[t]; });
        batch = null;
      },
      beginBatch: function () { batch = { inserts: Object.create(null), updates: Object.create(null) }; },
      commitBatch: function () {
        if (!batch) return;
        var b = batch; batch = null;
        var touched = Object.create(null);
        Object.keys(b.updates).forEach(function (t) {
          var map = b.updates[t];
          var idxs = Object.keys(map).map(Number).sort(function (a, c) { return a - c; });
          if (!idxs.length) return;
          touched[t] = true;
          if (driver.writeMany) {
            // fill: dòng hiện tại trong bộ nhớ (đã mới nhất trong khóa) để driver gộp các dòng rải rác thành ít lượt ghi hơn.
            var fill = function (i) { var c = cache[t]; return c ? c.rows[i] : undefined; };
            driver.writeMany(t, idxs.map(function (idx) { return { index: idx, obj: map[idx] }; }), fill);
          } else {
            idxs.forEach(function (idx) { driver.write(t, idx, map[idx]); });
          }
        });
        Object.keys(b.inserts).forEach(function (t) {
          var rows = b.inserts[t].map(function (item) { return item.row; });
          if (!rows.length) return;
          touched[t] = true;
          if (driver.appendMany) driver.appendMany(t, rows);
          else rows.forEach(function (r) { driver.append(t, r); });
        });
        // Ghi xuyên bộ nhớ đệm: bảng trong bộ nhớ đã khớp Sheets sau khi ghi, nên nạp lại cache thay vì bắt request sau đọc lại Sheets.
        if (driver.syncCache) {
          Object.keys(touched).forEach(function (t) { if (cache[t]) driver.syncCache(t, cache[t].rows); });
        }
      },
      rollbackBatch: function () {
        if (!batch) return;
        batch = null;
        cache = {};
        if (driver.reset) driver.reset();
      },
      all: function (t) { return load(t).rows.slice(); },
      find: function (t, id) {
        if (id === undefined || id === null || id === '') return null;
        var i = pkMap(t)[id];
        return i === undefined ? null : load(t).rows[i];
      },
      where: function (t, pred) { return load(t).rows.filter(pred); },
      /** Tra theo cột bất kỳ bằng chỉ mục (dựng một lần cho mỗi request, sau đó giữ đồng bộ khi ghi). */
      findBy: function (t, col, val) {
        var c = load(t);
        if (!c.by[col]) {
          var m = Object.create(null);
          c.rows.forEach(function (r, i) { var k = keyOf(r[col]); (m[k] = m[k] || []).push(i); });
          c.by[col] = m;
        }
        return (c.by[col][keyOf(val)] || []).map(function (i) { return c.rows[i]; });
      },
      insert: function (t, obj) {
        var def = Q.Schema.tables[t], row = freeze(Q.Schema.normalize(t, obj)), c = load(t);
        if (def.pk && S.find(t, row[def.pk])) U.fail('CONFLICT', 'Khóa ' + row[def.pk] + ' đã tồn tại trong ' + t + '.');
        if (batch) {
          var list = batch.inserts[t] = batch.inserts[t] || [];
          list.push({ index: c.rows.length, row: row });
        } else {
          driver.append(t, row);
        }
        addRow(t, c, row);
        return row;
      },
      /**
       * Ghi nhiều dòng: kiểm tra trùng khóa TRƯỚC khi ghi dòng nào, rồi gọi driver.appendMany một lần (nếu có).
       */
      insertMany: function (t, objs) {
        var def = Q.Schema.tables[t], c = load(t), rows = [], seen = Object.create(null);
        objs.forEach(function (o) {
          var row = freeze(Q.Schema.normalize(t, o));
          if (def.pk) {
            var k = row[def.pk];
            if (seen[k] || S.find(t, k)) U.fail('CONFLICT', 'Khóa ' + k + ' đã tồn tại trong ' + t + '.');
            seen[k] = true;
          }
          rows.push(row);
        });
        if (!rows.length) return rows;
        if (batch) {
          var list = batch.inserts[t] = batch.inserts[t] || [];
          var base = c.rows.length;
          rows.forEach(function (r, k) { list.push({ index: base + k, row: r }); });
        } else {
          if (driver.appendMany) driver.appendMany(t, rows);
          else rows.forEach(function (r) { driver.append(t, r); });
        }
        rows.forEach(function (r) { addRow(t, c, r); });
        return rows;
      },
      update: function (t, id, patch) {
        var def = Q.Schema.tables[t];
        if (def.appendOnly) U.fail('INTERNAL', t + ' chỉ cho phép ghi thêm.');
        var c = load(t), i = pkMap(t)[id];
        if (i === undefined) U.fail('NOT_FOUND', 'Không tìm thấy bản ghi ' + id + ' trong ' + t + '.');
        var cur = c.rows[i];
        Object.keys(patch).forEach(function (k) {
          if (def.cols.indexOf(k) < 0) U.fail('INTERNAL', 'Cột không tồn tại: ' + t + '.' + k);
          if ((def.immutable || []).indexOf(k) >= 0 && String(patch[k]) !== String(cur[k])) {
            U.fail('INTERNAL', 'Cột bất biến không được sửa: ' + t + '.' + k);
          }
        });
        var merged = {};
        def.cols.forEach(function (k) { merged[k] = Object.prototype.hasOwnProperty.call(patch, k) ? patch[k] : cur[k]; });
        var row = freeze(Q.Schema.normalize(t, merged));
        if (batch) {
          var pending = batch.inserts[t];
          var hit = null;
          if (pending) {
            for (var p = 0; p < pending.length; p++) { if (pending[p].index === i) { hit = pending[p]; break; } }
          }
          if (hit) hit.row = row;
          else (batch.updates[t] = batch.updates[t] || Object.create(null))[i] = row;
        } else {
          driver.write(t, i, row);
        }
        c.rows[i] = row;
        if (def.pk && row[def.pk] !== cur[def.pk]) { c.pk = null; c.seq = undefined; }   // khóa đổi: dựng lại hai chỉ mục này
        reindexChanged(c, i, cur, row);
        return row;
      },
      /** ID tiếp theo dạng PREFIX-001 (không ghi gì; dùng ngay trước khi insert). */
      nextId: function (t) {
        var def = Q.Schema.tables[t];
        return def.prefix + '-' + U.pad(seqOfTable(t, load(t)) + 1, 3);
      },
      /** ID tiếp theo bằng readTail(1) cho bảng appendOnly (tránh đọc toàn bảng trên GAS). */
      nextIdTail: function (t) {
        if (cache[t] || !driver.readTail) return S.nextId(t);
        var def = Q.Schema.tables[t];
        if (tailSeq[t] === undefined) {
          var tail = driver.readTail(t, 1);
          var last = tail && tail.items && tail.items[0];
          var n = (last && def.pk) ? seqOf(def, last[def.pk]) : null;
          tailSeq[t] = n !== null ? n : (tail && typeof tail.total === 'number' ? tail.total : 0);
        }
        tailSeq[t] += 1;
        return def.prefix + '-' + U.pad(tailSeq[t], 3);
      },
      /** Ghi thêm 1 dòng cho bảng appendOnly mà không đọc toàn bảng nếu cache chưa nạp. */
      appendOnly: function (t, obj) {
        if (cache[t]) return S.insert(t, obj);
        var row = freeze(Q.Schema.normalize(t, obj));
        if (batch) {
          var list = batch.inserts[t] = batch.inserts[t] || [];
          list.push({ index: -1, row: row });
        } else {
          driver.append(t, row);
        }
        return row;
      },
      count: function (t) { return load(t).rows.length; },
      readTail: function (t, limit) {
        if (cache[t] || !driver.readTail) {
          var rows = S.all(t);
          return { items: rows.slice(-Math.max(1, limit || 50)).reverse(), total: rows.length };
        }
        var res = driver.readTail(t, limit);
        return { items: res.items.map(function (r) { return freeze(Q.Schema.normalize(t, r)); }), total: res.total };
      },
      clearTable: function (t) {
        if (driver.clearTable) driver.clearTable(t);
        if (batch) {
          delete batch.inserts[t];
          delete batch.updates[t];
        }
        cache[t] = { rows: [], pk: Object.create(null), by: Object.create(null), seq: 0 };
      },
      /** Thay thế toàn bộ bảng an toàn: chuẩn hóa & kiểm tra khóa chính trước khi ghi đè driver. */
      replaceTable: function (t, objs) {
        var def = Q.Schema.tables[t], list = objs || [];
        var seen = Object.create(null);
        var rows = list.map(function (o) {
          var row = freeze(Q.Schema.normalize(t, o || {}));
          if (def.pk) {
            if (!row[def.pk]) U.fail('INTERNAL', 'Thiếu khóa chính ' + t + '.' + def.pk);
            if (seen[row[def.pk]]) U.fail('INTERNAL', 'Trùng khóa chính ' + t + ':' + row[def.pk]);
            seen[row[def.pk]] = true;
          }
          return row;
        });
        if (!rows.length) {
          if (driver.clearTable) driver.clearTable(t);
        } else if (driver.replaceTable) {
          driver.replaceTable(t, rows);
        } else {
          if (driver.clearTable) driver.clearTable(t);
          if (driver.appendMany) driver.appendMany(t, rows);
          else rows.forEach(function (r) { driver.append(t, r); });
        }
        if (batch) {
          delete batch.inserts[t];
          delete batch.updates[t];
        }
        var c = { rows: [], pk: Object.create(null), by: Object.create(null), seq: undefined };
        rows.forEach(function (r) { addRow(t, c, r); });
        cache[t] = c;
        return rows;
      }
    };
    return S;
  };
})(QLCV);

/* ---- 10_Env_Gas.js ---- */
/**
 * Môi trường Google Apps Script. Chỉ kích hoạt khi chạy trên Apps Script (có SpreadsheetApp).
 * Cấu hình đọc từ Script Properties (không ghi cứng trong mã):
 *   SPREADSHEET_ID, GOOGLE_CLIENT_ID, ALLOWED_DOMAIN (tùy chọn), DIRECTOR_EMAILS (tùy chọn),
 *   ADMIN_EMAIL (khởi tạo), BACKUP_FOLDER_ID (tùy chọn), ALLOW_SEED (chỉ môi trường thử).
 */
(function (Q) {
  'use strict';
  if (typeof SpreadsheetApp === 'undefined' || typeof PropertiesService === 'undefined') return;
  var U = Q.Util;

  Q.Env = {
    runtime: 'gas',
    allowDemoTokens: false,           // Không bao giờ bật trên môi trường thật
    allowOpaqueTokens: false,         // chỉ bộ giả lập kiểm thử bật (token không phải JWT)
    now: function () { return new Date(); },
    prop: function (k) { return PropertiesService.getScriptProperties().getProperty(k); },
    lock: function (fn) {
      var lock = LockService.getScriptLock();
      try { lock.waitLock(20000); } catch (e) { U.fail('BUSY', 'Hệ thống đang bận, vui lòng thử lại sau giây lát.'); }
      try { return fn(); } finally { lock.releaseLock(); }
    },
    cacheGet: function (k) { return CacheService.getScriptCache().get(k); },
    cacheGetAll: function (keys) { return CacheService.getScriptCache().getAll(keys); },
    cachePut: function (k, v, sec) { CacheService.getScriptCache().put(k, v, Math.max(1, Math.min(21600, sec))); },
    cacheRemove: function (k) { CacheService.getScriptCache().remove(k); },
    sha256: function (s) {
      var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
      return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
    },
    fetchJson: function (url) {
      var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
      var json = null;
      try { json = JSON.parse(r.getContentText()); } catch (e) { /* để json = null */ }
      return { status: r.getResponseCode(), json: json };
    },
    postJson: function (url, payload, headers) {
      var r = UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json',
        headers: headers || {}, payload: JSON.stringify(payload || {}), muteHttpExceptions: true
      });
      var json = null;
      try { json = JSON.parse(r.getContentText()); } catch (e) { /* để json = null */ }
      return { status: r.getResponseCode(), json: json, text: r.getContentText() };
    },
    sendEmail: function (to, subject, body, htmlBody, opts) {
      if (typeof MailApp === 'undefined') return false;
      var arg = { to: to, subject: subject, body: body, htmlBody: htmlBody || undefined };
      if (opts && opts.name) arg.name = opts.name;
      if (opts && opts.replyTo) arg.replyTo = opts.replyTo;
      MailApp.sendEmail(arg);
      return true;
    },
    quotaLeft: function () {
      try { Q.Env._lastQuotaErr = ''; return typeof MailApp !== 'undefined' ? MailApp.getRemainingDailyQuota() : 100; }
      catch (e) { Q.Env._lastQuotaErr = String((e && e.message) || e); return null; }
    },
    uuid: function () { return Utilities.getUuid(); },
    sleep: function (ms) { Utilities.sleep(ms); },
    log: function (o) { console.log(JSON.stringify(o)); },
    logError: function (o) { console.error(JSON.stringify(o)); },
    flush: function () { SpreadsheetApp.flush(); }
  };
})(QLCV);

/* ---- 11_Driver_Sheet.js ---- */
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

/* ---- 12_Google_Auth.js ---- */
/**
 * Hạ tầng xác minh Google ID token (R1). Chỉ làm việc với mã đăng nhập:
 * kiểm tra aud/iss/email_verified/exp (+ hd nếu cấu hình) và trả về email đã chuẩn hóa.
 * Không biết gì về người dùng hay phân quyền – việc đó thuộc 21_Access.js.
 * Tối ưu (QLCV-15):
 *  - Tiền kiểm cấu trúc JWT ngoại tuyến (3 phần, iss, aud, exp) trước khi gọi UrlFetchApp.
 *  - Bộ nhớ đệm token hợp lệ (≤ TOKEN_CACHE_SEC) và cache âm (60 s) theo SHA-256 của token.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  var GoogleAuth = Q.GoogleAuth = {};
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function decodeBase64UrlUtf8(str) {
    var s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bytes = [], i = 0;
    while (i < s.length) {
      var a = B64.indexOf(s.charAt(i++)), b = B64.indexOf(s.charAt(i++));
      var c = B64.indexOf(s.charAt(i++)), d = B64.indexOf(s.charAt(i++));
      if (a < 0 || b < 0) return null;
      var n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
      bytes.push((n >> 16) & 255);
      if (c >= 0) bytes.push((n >> 8) & 255);
      if (d >= 0) bytes.push(n & 255);
    }
    var out = '';
    for (var j = 0; j < bytes.length; j++) out += '%' + ('0' + bytes[j].toString(16)).slice(-2);
    return decodeURIComponent(out);
  }

  /** Tiền kiểm ngoại tuyến cho chuỗi JWT có dấu '.': sai cấu trúc, sai aud/iss hoặc đã hết hạn thì từ chối ngay. */
  function precheckJwt(token, clientId, nowSec) {
    if (token.indexOf('.') < 0) return Q.Env.allowOpaqueTokens === true;   // token opaque chỉ do bộ giả lập kiểm thử bật
    var parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return false;
    try {
      var raw = decodeBase64UrlUtf8(parts[1]);
      if (!raw) return false;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return false;
      if (p.aud !== clientId) return false;
      if (['accounts.google.com', 'https://accounts.google.com'].indexOf(p.iss) < 0) return false;
      if (Number(p.exp) <= nowSec) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Trả về { email } đã xác minh, hoặc ném UNAUTHENTICATED / FORBIDDEN. */
  GoogleAuth.verify = function (idToken) {
    var Env = Q.Env;
    if (typeof idToken !== 'string' || !idToken || idToken.length > 4096) {
      U.fail('UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.');
    }
    if (Env.allowDemoTokens && idToken.indexOf('demo:') === 0) return { email: idToken.slice(5).toLowerCase() };

    var hash = Env.sha256(idToken), ck = 'tok:' + hash, nk = 'neg:' + hash;
    var hit = Env.cacheGet(ck);
    if (hit) { try { return JSON.parse(hit); } catch (e) { /* bỏ qua, xác minh lại */ } }
    if (Env.cacheGet(nk)) U.fail('UNAUTHENTICATED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');

    var clientId = Env.prop('GOOGLE_CLIENT_ID');
    if (!clientId) U.fail('INTERNAL', 'Máy chủ chưa cấu hình GOOGLE_CLIENT_ID.');
    var nowSec = Math.floor(Env.now().getTime() / 1000);
    if (!precheckJwt(idToken, clientId, nowSec)) {
      try { Env.cachePut(nk, '1', 60); } catch (e) { /* bỏ qua */ }
      U.fail('UNAUTHENTICATED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
    }

    // Trần số lần xác minh thất bại mỗi phút (chung cho mọi người gọi): Web App mở ẩn danh, token giả đúng dạng vẫn lọt
    // tiền kiểm vì Client ID là công khai, nên phải chặn trước khi cạn hạn mức UrlFetch trong ngày.
    var failKey = 'authfail:' + Math.floor(nowSec / 60);
    var fails = parseInt(Env.cacheGet(failKey) || '0', 10);
    if (fails >= Q.Config.AUTH_FAIL_PER_MIN) U.fail('TOO_MANY_REQUESTS', 'Hệ thống đang nhận quá nhiều lượt đăng nhập lỗi, vui lòng thử lại sau một phút.');
    function noteFailure() {
      try { Env.cachePut(nk, '1', 60); Env.cachePut(failKey, String(fails + 1), 70); } catch (e) { /* bỏ qua */ }
    }

    var r = Env.fetchJson('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
    if (r.status !== 200 || !r.json) {
      noteFailure();
      U.fail('UNAUTHENTICATED', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
    }

    var t = r.json;
    nowSec = Math.floor(Env.now().getTime() / 1000);
    function rejectAuth(msg) {
      noteFailure();
      U.fail('UNAUTHENTICATED', msg);
    }
    if (t.aud !== clientId) rejectAuth('Mã đăng nhập không dành cho ứng dụng này.');
    if (['accounts.google.com', 'https://accounts.google.com'].indexOf(t.iss) < 0) rejectAuth('Nhà phát hành mã đăng nhập không hợp lệ.');
    if (String(t.email_verified) !== 'true' || !t.email) rejectAuth('Email Google chưa được xác minh.');
    if (Number(t.exp) <= nowSec) rejectAuth('Phiên đăng nhập đã hết hạn.');
    var hd = Env.prop('ALLOWED_DOMAIN');
    if (hd && String(t.hd || '').toLowerCase() !== hd.toLowerCase()) U.fail('FORBIDDEN', 'Tài khoản không thuộc tổ chức được phép.');

    var out = { email: String(t.email).toLowerCase() };
    Env.cachePut(ck, JSON.stringify(out), Math.min(Q.Config.TOKEN_CACHE_SEC, Number(t.exp) - nowSec));
    return out;
  };
})(QLCV);

/* ---- 13_Perf.js ---- */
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

/* ---- 14_NotifyExternal.js ---- */
/**
 * Hạ tầng mẫu thư điện tử an toàn (không chứa thông tin khách hàng/tín dụng) & gửi SMS/Zalo ZNS.
 * - Mọi Email được xếp hàng qua MailService (50_Svc_Mail.js) vào EmailOutbox để gửi ngoài khóa ghi.
 * - SMS / Zalo ZNS gửi qua Webhook / eSMS / Zalo OA API (cấu hình qua Script Properties).
 */
(function (Q) {
  'use strict';

  var Ext = Q.NotifyExternal = {};

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function cleanOneLine(s, maxLen) {
    var out = String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    return maxLen && out.length > maxLen ? out.slice(0, maxLen - 1) + '…' : out;
  }

  function fmtDateVi(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(ymd || '—');
  }

  function daysText(dueYmd, todayYmd) {
    if (!dueYmd || !todayYmd) return '';
    var d1 = new Date(dueYmd + 'T00:00:00Z').getTime();
    var d0 = new Date(todayYmd + 'T00:00:00Z').getTime();
    var diff = Math.round((d1 - d0) / 86400000);
    if (diff < 0) return 'đã quá hạn ' + Math.abs(diff) + ' ngày';
    if (diff === 0) return 'hạn hôm nay';
    return 'còn ' + diff + ' ngày';
  }

  function priorityLabel(p) { return p === 'high' ? 'Cao' : p === 'low' ? 'Thấp' : 'Bình thường'; }
  function statusLabel(s) { return s === 'completed' ? 'Đã hoàn thành' : s === 'in_progress' ? 'Đang thực hiện' : 'Chưa làm'; }

  function wrapHtml(headerText, fullName, bodyBlocksHtml, ctaUrl, ctaLabel, footerText) {
    var cta = ctaUrl
      ? '<p style="margin-top:16px;"><a href="' + escHtml(ctaUrl) + '" style="display:inline-block;background:#1f4e79;color:#ffffff;padding:10px 18px;text-decoration:none;border-radius:4px;">' + escHtml(ctaLabel || 'Mở công việc') + '</a></p>'
      : '';
    var footer = footerText || 'Thư tự động từ hệ thống QLCV. Vui lòng không trả lời thư này; mọi trao đổi thực hiện trong ứng dụng.';
    return '<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#1f2933;">' +
      '<div style="background:#1f4e79;color:#ffffff;padding:12px 16px;font-size:16px;font-weight:bold;">QLCV – ' + escHtml(headerText) + '</div>' +
      '<div style="padding:16px;font-size:14px;line-height:1.5;">' +
      '<p>Kính gửi Anh/Chị ' + escHtml(fullName || '') + ',</p>' +
      bodyBlocksHtml + cta +
      '</div>' +
      '<div style="padding:12px 16px;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">' + escHtml(footer) + '</div>' +
      '</div>';
  }

  function infoTableHtml(rows) {
    return '<table style="border-collapse:collapse;width:100%;max-width:600px;margin:10px 0;">' +
      rows.map(function (r) {
        return '<tr><td style="padding:6px 10px;border:1px solid #e5e7eb;background:#f8fafc;font-weight:bold;width:155px;">' +
          escHtml(r[0]) + '</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">' + escHtml(r[1]) + '</td></tr>';
      }).join('') + '</table>';
  }

  /** Mẫu 1 – Giao việc mới (ASSIGN): chỉ chứa mã việc, tiêu đề, hạn, mức ưu tiên, phối hợp, link. */
  Ext.formatAssignEmail = function (d) {
    var t = d.task, title = cleanOneLine(t.title, 120);
    var dueVi = fmtDateVi(t.due_at), dTxt = daysText(t.due_at, d.today);
    var subject = cleanOneLine('[QLCV] Giao việc mới: ' + title + ' (hạn ' + dueVi + ')', 150);
    var taskUrl = d.appUrl ? (d.appUrl + '/#/tasks/' + t.task_id) : '';
    var coords = d.collaborator ? d.collaborator.full_name : 'Không có';
    var creator = d.actor ? d.actor.full_name : '—';

    var text = [
      'Kính gửi Anh/Chị ' + (d.recipientName || '') + ',',
      '',
      creator + ' vừa giao cho Anh/Chị một công việc trên hệ thống QLCV.',
      'Mã việc:          ' + t.task_code,
      'Nội dung:         ' + cleanOneLine(t.title, 200),
      'Hạn hoàn thành:   ' + dueVi + (dTxt ? ' (' + dTxt + ')' : ''),
      'Mức ưu tiên:      ' + priorityLabel(t.priority),
      'Người phối hợp:   ' + coords
    ];
    if (taskUrl) text.push('Mở công việc:     ' + taskUrl);
    text.push('', 'Thư tự động từ hệ thống QLCV. Vui lòng không trả lời thư này.');

    var block = '<p>' + escHtml(creator) + ' vừa giao cho Anh/Chị một công việc trên hệ thống QLCV.</p>' +
      infoTableHtml([
        ['Mã việc', t.task_code],
        ['Nội dung', cleanOneLine(t.title, 200)],
        ['Hạn hoàn thành', dueVi + (dTxt ? ' (' + dTxt + ')' : '')],
        ['Mức ưu tiên', priorityLabel(t.priority)],
        ['Người phối hợp', coords]
      ]);

    return { subject: subject, text: text.join('\n'), html: wrapHtml('Giao việc mới', d.recipientName, block, taskUrl, 'Mở công việc') };
  };

  /** Mẫu 2 – Nhắc việc (REMIND): không chứa thông tin khách hàng/tín dụng. */
  Ext.formatRemindEmail = function (d) {
    var t = d.task, title = cleanOneLine(t.title, 120);
    var dueVi = fmtDateVi(t.due_at), dTxt = daysText(t.due_at, d.today);
    var subject = cleanOneLine('[QLCV] Nhắc việc: ' + title + (dTxt ? ' – ' + dTxt : ''), 150);
    var taskUrl = d.appUrl ? (d.appUrl + '/#/tasks/' + t.task_id) : '';
    var sender = d.actor ? d.actor.full_name : '—';
    var note = cleanOneLine(d.note, 300);

    var text = [
      'Kính gửi Anh/Chị ' + (d.recipientName || '') + ',',
      '',
      sender + ' nhắc Anh/Chị về công việc dưới đây (lần nhắc thứ ' + (d.remindN || 1) + ' trong ngày).',
      'Mã việc:          ' + t.task_code,
      'Nội dung:         ' + cleanOneLine(t.title, 200),
      'Hạn hoàn thành:   ' + dueVi + (dTxt ? ' (' + dTxt + ')' : ''),
      'Mức ưu tiên:      ' + priorityLabel(t.priority),
      'Trạng thái:       ' + statusLabel(t.status) + ' (' + (t.approved_progress || 0) + '%)'
    ];
    if (note) text.push('Lời nhắn:         ' + note);
    if (taskUrl) text.push('Mở công việc:     ' + taskUrl);
    text.push('', 'Nếu đã hoàn thành, Anh/Chị vui lòng cập nhật trạng thái trong ứng dụng để không nhận thêm nhắc nhở.');

    var rows = [
      ['Mã việc', t.task_code],
      ['Nội dung', cleanOneLine(t.title, 200)],
      ['Hạn hoàn thành', dueVi + (dTxt ? ' (' + dTxt + ')' : '')],
      ['Mức ưu tiên', priorityLabel(t.priority)],
      ['Trạng thái', statusLabel(t.status) + ' (' + (t.approved_progress || 0) + '%)']
    ];
    if (note) rows.push(['Lời nhắn', note]);
    var block = '<p>' + escHtml(sender) + ' nhắc Anh/Chị về công việc dưới đây (lần nhắc thứ ' + (d.remindN || 1) + ' trong ngày).</p>' + infoTableHtml(rows);

    return { subject: subject, text: text.join('\n'), html: wrapHtml('Nhắc việc', d.recipientName, block, taskUrl, 'Mở công việc') };
  };

  /** Mẫu 3 – Digest quá hạn / đến hạn hôm nay / sắp đến hạn (tối đa 15 việc/nhóm). */
  Ext.formatDigestEmail = function (d) {
    var parts = [];
    if (d.overdue.length) parts.push(d.overdue.length + ' việc quá hạn');
    if (d.dueToday.length) parts.push(d.dueToday.length + ' đến hạn hôm nay');
    if (d.dueSoon.length) parts.push(d.dueSoon.length + ' sắp đến hạn');
    if (d.broadcasts && d.broadcasts.length) parts.push(d.broadcasts.length + ' thông báo nhóm');
    if (d.warnings && d.warnings.length) parts.push(d.warnings.length + ' cảnh báo');
    var dateVi = fmtDateVi(d.today);
    var subject = cleanOneLine('[QLCV] ' + dateVi + ': ' + parts.join(', '), 150);
    var listUrl = d.appUrl ? (d.appUrl + '/#/tasks') : '';

    var text = ['Kính gửi Anh/Chị ' + (d.recipientName || '') + ',', '', 'Tổng hợp thông tin cần lưu ý ngày ' + dateVi + ':'];
    var blocks = '<p>Tổng hợp thông tin cần lưu ý ngày <strong>' + escHtml(dateVi) + '</strong>:</p>';

    function addSection(title, items, diffLabelFn) {
      if (!items.length) return;
      var shown = items.slice(0, 15), extra = items.length - shown.length;
      text.push('', title + ' (' + items.length + ')');
      shown.forEach(function (it) {
        text.push('  ' + it.taskCode + ' | ' + cleanOneLine(it.title, 80) + ' | hạn ' + fmtDateVi(it.dueAt) + ' | ' + diffLabelFn(it) + ' | ' + it.roleText);
      });
      if (extra > 0) text.push('  ... và ' + extra + ' việc khác, xem trong ứng dụng.');

      blocks += '<h4 style="margin:14px 0 6px;color:#1f4e79;">' + escHtml(title + ' (' + items.length + ')') + '</h4>' +
        '<table style="border-collapse:collapse;width:100%;font-size:13px;">' +
        '<tr style="background:#f1f5f9;"><th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Mã</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Công việc</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Hạn</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Chênh lệch</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Vai trò</th></tr>' +
        shown.map(function (it) {
          return '<tr><td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(it.taskCode) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(cleanOneLine(it.title, 80)) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(fmtDateVi(it.dueAt)) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(diffLabelFn(it)) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(it.roleText) + '</td></tr>';
        }).join('') + '</table>';
      if (extra > 0) blocks += '<p style="font-size:12px;color:#6b7280;">… và ' + extra + ' việc khác, xem trong ứng dụng.</p>';
    }

    addSection('I. QUÁ HẠN', d.overdue, function (it) { return 'quá ' + Math.abs(it.diffDays) + ' ngày'; });
    addSection('II. ĐẾN HẠN HÔM NAY', d.dueToday, function () { return 'hôm nay'; });
    addSection('III. SẮP ĐẾN HẠN TRONG ' + (d.dueSoonDays || 2) + ' NGÀY', d.dueSoon, function (it) { return 'còn ' + it.diffDays + ' ngày'; });
    if (d.broadcasts && d.broadcasts.length) {
      text.push('', 'IV. THÔNG BÁO NHÓM MỚI (' + d.broadcasts.length + ')');
      blocks += '<h4 style="margin:14px 0 6px;color:#1f4e79;">' + escHtml('IV. THÔNG BÁO NHÓM MỚI (' + d.broadcasts.length + ')') + '</h4><ul style="margin:4px 0 10px;padding-left:18px;font-size:13px;">';
      d.broadcasts.slice(0, 15).forEach(function (b) {
        text.push('  - ' + b.message);
        blocks += '<li style="margin:3px 0;">' + escHtml(b.message) + '</li>';
      });
      blocks += '</ul>';
    }
    if (d.warnings && d.warnings.length) {
      text.push('', 'V. CẢNH BÁO ĐĂNG NHẬP & NHÂN SỰ');
      blocks += '<h4 style="margin:14px 0 6px;color:#9a3412;">V. CẢNH BÁO ĐĂNG NHẬP & NHÂN SỰ</h4><ul style="margin:4px 0 10px;padding-left:18px;font-size:13px;">';
      d.warnings.forEach(function (w) {
        text.push('  - ' + w);
        blocks += '<li style="margin:3px 0;">' + escHtml(w) + '</li>';
      });
      blocks += '</ul>';
    }
    if (listUrl) text.push('', 'Mở danh sách công việc: ' + listUrl);

    return { subject: subject, text: text.join('\n'), html: wrapHtml('Tổng hợp công việc hằng ngày', d.recipientName, blocks, listUrl, 'Mở danh sách công việc') };
  };

  /** Mẫu 4 – Cảnh báo quản trị viên khi quota gửi mail xuống thấp. */
  Ext.formatAdminAlertEmail = function (d) {
    var subject = cleanOneLine('[QLCV] Cảnh báo: hạn mức gửi mail còn ' + d.quotaLeft + ' lượt', 150);
    var lines = [
      'Hạn mức gửi mail hôm nay còn ' + d.quotaLeft + ' lượt (ngưỡng cảnh báo ' + d.alertAt + ').',
      'Thư đang chờ: ' + d.pending + '. Thư hoãn do hết hạn mức: ' + d.deferred + '. Thư lỗi: ' + d.failed + '.',
      'Giờ chạy gần nhất: ' + d.lastRun + '.'
    ];
    if (d.appUrl) lines.push('Xem chi tiết trong màn hình Quản trị: ' + d.appUrl + '/#/admin');
    return { subject: subject, text: lines.join('\n'), html: '' };
  };

  /** Mẫu 5 – Thông báo nhóm tới đơn vị (BROADCAST): đầy đủ nội dung, Reply-To về người tạo, link mở mục Thông báo. */
  Ext.formatBroadcastEmail = function (d) {
    var senderName = (d.actor && d.actor.full_name) || '—';
    var senderEmail = (d.actor && d.actor.email) || '';
    var unit = d.unit || '';
    var bodyMsg = String(d.message || '').trim();
    var subject = cleanOneLine('[QLCV] Thông báo nhóm (' + unit + ') – ' + senderName, 150);
    var notifyUrl = d.appUrl ? (d.appUrl + '/#/notifications') : '';
    var noteLine = 'Mail được gửi từ Hệ thống QLCV CBTD bởi ' + senderName +
      (senderEmail ? ' (' + senderEmail + '). Anh/Chị có thể bấm Trả lời (Reply) để phản hồi trực tiếp tới ' + senderEmail + '.' : '.');

    var text = [
      'Kính gửi Anh/Chị ' + (d.recipientName || '') + ',',
      '',
      senderName + ' vừa gửi thông báo nhóm tới đơn vị ' + unit + ':',
      '',
      bodyMsg,
      ''
    ];
    if (notifyUrl) text.push('Mở mục Thông báo trong QLCV CBTD: ' + notifyUrl);
    text.push('', noteLine);

    var safeMsgHtml = escHtml(bodyMsg).replace(/\r?\n/g, '<br>');
    var block = '<p><strong>' + escHtml(senderName) + '</strong> vừa gửi thông báo nhóm tới đơn vị <strong>' + escHtml(unit) + '</strong>:</p>' +
      '<div style="background:#f8fafc;border-left:4px solid #1f4e79;padding:12px 14px;margin:10px 0;color:#1f2933;">' + safeMsgHtml + '</div>' +
      infoTableHtml([
        ['Đơn vị nhận', unit],
        ['Người tạo thông báo', senderName],
        ['Email trả lời', senderEmail || '—']
      ]);

    return {
      subject: subject,
      text: text.join('\n'),
      html: wrapHtml('Thông báo nhóm · ' + unit, d.recipientName, block, notifyUrl, 'Mở mục Thông báo', noteLine)
    };
  };

  /** Mẫu 6 – Thông báo cấp tài khoản mới (WELCOME). */
  Ext.formatWelcomeEmail = function (d) {
    var u = d.user;
    var roleName = (d.role && d.role.name) ? d.role.name : ((d.role && d.role.code) || '—');
    var creator = d.actor ? d.actor.full_name : 'Quản trị viên';
    var loginUrl = d.appUrl ? String(d.appUrl).replace(/\/+$/, '') + '/' : '';
    var subject = cleanOneLine('[QLCV] Thông báo cấp tài khoản sử dụng hệ thống QLCV_CBTD', 150);

    var text = [
      'Kính gửi Anh/Chị ' + (u.full_name || '') + ',',
      '',
      creator + ' vừa tạo tài khoản sử dụng hệ thống Quản lý công việc (QLCV_CBTD) cho Anh/Chị.',
      'Email đăng nhập:  ' + u.email,
      'Mã cán bộ:        ' + u.employee_code,
      'Đơn vị:           ' + u.org_unit,
      'Vai trò:          ' + roleName
    ];
    if (loginUrl) text.push('Link đăng nhập:   ' + loginUrl);
    text.push('', 'Anh/Chị vui lòng mở link trên và bấm "Đăng nhập với Google" bằng đúng email ' + u.email + '.');

    var block = '<p>' + escHtml(creator) + ' vừa tạo tài khoản sử dụng hệ thống <strong>QLCV_CBTD</strong> cho Anh/Chị.</p>' +
      infoTableHtml([
        ['Email đăng nhập', u.email],
        ['Mã cán bộ', u.employee_code],
        ['Đơn vị', u.org_unit],
        ['Vai trò', roleName]
      ]) +
      '<p>Anh/Chị vui lòng truy cập hệ thống và bấm <strong>Đăng nhập với Google</strong> bằng đúng địa chỉ email trên.</p>';

    return {
      subject: subject,
      text: text.join('\n'),
      html: wrapHtml('Thông báo cấp tài khoản', u.full_name, block, loginUrl, 'Đăng nhập QLCV')
    };
  };

  function normPhone(tel) {
    var s = String(tel || '').replace(/[^\d+]/g, '');
    if (!s) return '';
    if (s.indexOf('0') === 0) s = '84' + s.slice(1);
    else if (s.indexOf('+') === 0) s = s.slice(1);
    return s;
  }

  function sendSmsOne(phone, smsText, payload) {
    var Env = Q.Env;
    var provider = String(Env.prop('SMS_PROVIDER') || '').trim().toLowerCase();
    if (!provider || provider === 'none') return { sent: false, status: 'not_configured' };
    var p = normPhone(phone);
    if (!p) return { sent: false, status: 'missing_phone' };

    if (provider === 'webhook') {
      var url = Env.prop('SMS_WEBHOOK_URL');
      if (!url || !Env.postJson) return { sent: false, status: 'missing_webhook_url' };
      var token = Env.prop('SMS_WEBHOOK_TOKEN');
      var r = Env.postJson(url, { phone: p, message: smsText, meta: payload }, token ? { Authorization: 'Bearer ' + token } : {});
      return { sent: r && r.status >= 200 && r.status < 300, status: r && r.status >= 200 && r.status < 300 ? 'sent' : 'error_' + (r && r.status) };
    }
    if (provider === 'esms') {
      var apiKey = Env.prop('ESMS_API_KEY'), secret = Env.prop('ESMS_SECRET_KEY'), brand = Env.prop('ESMS_BRANDNAME') || 'QLCV_CBTD';
      if (!apiKey || !secret || !Env.postJson) return { sent: false, status: 'missing_esms_keys' };
      var er = Env.postJson('https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/', {
        ApiKey: apiKey, SecretKey: secret, Phone: p, Content: smsText, Brandname: brand, SmsType: '2'
      });
      var ok = er && er.json && String(er.json.CodeResult) === '100';
      return { sent: !!ok, status: ok ? 'sent' : 'esms_error' };
    }
    if (provider === 'zalo_zns') {
      var oaToken = Env.prop('ZALO_OA_TOKEN'), tplId = Env.prop('ZALO_ZNS_TEMPLATE_ID');
      if (!oaToken || !tplId || !Env.postJson) return { sent: false, status: 'missing_zalo_keys' };
      var zr = Env.postJson('https://business.openapi.zalo.me/message/template', {
        phone: p, template_id: tplId, template_data: payload
      }, { access_token: oaToken });
      var zok = zr && zr.json && zr.json.error === 0;
      return { sent: !!zok, status: zok ? 'sent' : 'zalo_error' };
    }
    return { sent: false, status: 'unsupported_provider' };
  }

  /** Gửi SMS / Zalo ZNS cho CBTD chính và Người phối hợp (giai đoạn 1 giữ gửi trực tiếp). */
  Ext.sendSmsReminders = function (d) {
    var smsSent = 0, smsStatus = 'not_configured', seenPhone = {};
    var smsText = '[QLCV CBTD] Nhac viec ' + (d.late ? 'QUA HAN' : 'UU TIEN CAO') + ': ' + d.task.task_code + ' - ' + d.task.title + ' (han ' + d.task.due_at + ')';
    var smsPayload = { taskCode: d.task.task_code, title: d.task.title, dueAt: d.task.due_at, priority: d.task.priority };
    (d.smsRecipients || []).forEach(function (u) {
      if (!u || !u.phone) { if (smsStatus === 'not_configured') smsStatus = 'missing_phone'; return; }
      var p = normPhone(u.phone);
      if (!p || seenPhone[p]) return;
      seenPhone[p] = true;
      try {
        var sr = sendSmsOne(p, smsText, smsPayload);
        if (sr.sent) { smsSent++; smsStatus = 'sent'; }
        else if (smsStatus !== 'sent') smsStatus = sr.status;
      } catch (e) {
        if (smsStatus !== 'sent') smsStatus = 'error';
      }
    });
    if (!d.smsRecipients || !d.smsRecipients.length) smsStatus = 'no_recipients';
    return { smsSent: smsSent, smsStatus: smsStatus };
  };
})(QLCV);

/* ---- 20_Domain.js ---- */
/**
 * Miền nghiệp vụ (domain). Chỉ chứa quy tắc thuần: nhận dữ liệu đã đọc, trả về quyết định hoặc ném lỗi nghiệp vụ.
 * KHÔNG đọc/ghi dữ liệu, KHÔNG gọi môi trường (Env, Store). Mọi tầng khác phụ thuộc vào đây, không ngược lại.
 * Thông báo lỗi giữ nguyên từ phiên bản trước để giao diện và kiểm thử không đổi.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  var Domain = Q.Domain = {};

  /* ---------- Công việc ---------- */
  Domain.Task = {
    /** Đang mở: chưa hoàn thành và chưa lưu trữ. */
    isOpen: function (t) { return t.status !== 'completed' && !t.archived_at; },
    /** Trễ hạn: chưa hoàn thành và hạn trước ngày hôm nay (không xét lưu trữ; xem CODE_REVIEW). */
    isLate: function (t, today) { return t.status !== 'completed' && t.due_at < today; },
    /** Hoàn thành là trạng thái cuối và lưu trữ khóa mọi thay đổi. */
    assertEditable: function (t) {
      if (t.status === 'completed') U.fail('CONFLICT', 'Công việc đã hoàn thành, không thể thay đổi.');
      if (t.archived_at) U.fail('CONFLICT', 'Công việc đã được lưu trữ.');
    },
    /** R6: CBTD chỉ được tạo công việc mà chính mình là người phụ trách chính. */
    assertCbtdCreatesForSelf: function (scoped, primaryUserId, actorUserId) {
      if (scoped && primaryUserId !== actorUserId) {
        U.fail('FORBIDDEN', 'CBTD chỉ được tạo công việc do chính mình phụ trách chính.');
      }
    },
    /** Trạng thái "completed" chỉ đặt tự động khi duyệt 100% (R8), không đặt tay. */
    assertNotCompletedByHand: function (status) {
      if (status === 'completed') U.invalid('status', 'Trạng thái "Đã hoàn thành" chỉ được đặt khi duyệt tiến độ 100%.');
    }
  };

  /* ---------- Phân công ---------- */
  Domain.Assignment = {
    primaryOf: function (active) { return active.filter(function (a) { return a.assignment_role === 'primary'; })[0]; },
    collaboratorOf: function (active) { return active.filter(function (a) { return a.assignment_role === 'collaborator'; })[0]; },
    /** Người phối hợp không được trùng người phụ trách chính (đã kiểm tra khi tạo việc và khi đổi phối hợp). */
    assertCollaboratorDiffers: function (primary, userId) {
      if (primary && primary.user_id === userId) U.invalid('userId', 'Người phối hợp phải khác người phụ trách chính.');
    }
  };

  /* ---------- Tiến độ & duyệt (R7, R8, R10) ---------- */
  Domain.Progress = {
    /** Quyết định duyệt -> trạng thái báo cáo. */
    statusOf: function (decision) { return decision === 'approve' ? 'approved' : 'rejected'; },
    /** R8: duyệt 100% khi công việc chưa hoàn thành thì tự động hoàn thành. */
    completesTask: function (upd, task) {
      return upd.review_status === 'approved' && upd.progress_pct === 100 && task.status !== 'completed';
    },
    /** R10: người lập không được tự duyệt báo cáo của mình (trừ Admin). */
    assertNotSelfReview: function (upd, userId, allowSelf) {
      if (!allowSelf && upd.submitted_by_user_id === userId) {
        U.fail('FORBIDDEN', 'Không thể tự duyệt báo cáo do chính mình gửi.', { reason: 'SELF_REVIEW' });
      }
    }
  };

  /* ---------- Khách hàng (R17) ---------- */
  Domain.Customer = {
    /** Người đại diện công ty chỉ dành cho khách hàng doanh nghiệp. */
    assertRepresentativeAllowed: function (type, representative) {
      if (type === 'personal' && representative) {
        U.invalid('companyRepresentative', 'Chỉ khách hàng doanh nghiệp mới có người đại diện công ty.');
      }
    },
    /** Mã số thuế (MST) chỉ dành cho khách hàng doanh nghiệp. */
    assertTaxCodeAllowed: function (type, taxCode) {
      if (type === 'personal' && taxCode) {
        U.invalid('taxCode', 'Chỉ khách hàng doanh nghiệp mới có mã số thuế (MST).');
      }
    }
  };

  /* ---------- Người dùng & vai trò ---------- */
  Domain.User = {
    /**
     * Chống tự khóa: người đang đăng nhập không tự hạ quyền hoặc vô hiệu hóa Admin của chính mình,
     * và hệ thống luôn còn ít nhất một Admin đang hoạt động.
     * activeAdminCount là một hàm trả về số Admin hoạt động (chỉ gọi khi cần).
     */
    assertKeepsAnAdmin: function (actorId, target, adminRoleId, patch, activeAdminCount) {
      var losesAdmin = (patch.role_id && patch.role_id !== adminRoleId && target.role_id === adminRoleId) ||
        (patch.status === 'inactive' && target.role_id === adminRoleId);
      if (!losesAdmin) return;
      if (target.user_id === actorId) U.fail('CONFLICT', 'Không thể tự hạ quyền hoặc vô hiệu hóa tài khoản Admin của chính mình.');
      if (activeAdminCount() <= 1) U.fail('CONFLICT', 'Hệ thống phải còn ít nhất một Admin đang hoạt động.');
    },
    assertNotSelfDeactivate: function (actorId, targetId, patch) {
      if (targetId === actorId && patch.status === 'inactive') U.fail('CONFLICT', 'Không thể tự vô hiệu hóa tài khoản của mình.');
    }
  };

  /* ---------- Mã hiển thị ---------- */
  Domain.Codes = {
    /** Mã công việc hiển thị: CV-0001 từ TSK-1. */
    taskCodeFor: function (taskId) { return 'CV-' + U.pad(parseInt(taskId.split('-')[1], 10), 4); },
    /** Mã khách hàng tự sinh: KH-0001 từ CUS-1. */
    customerCodeFor: function (customerId) { return 'KH-' + U.pad(parseInt(customerId.split('-')[1], 10), 4); }
  };
})(QLCV);

/* ---- 21_Access.js ---- */
/**
 * Ứng dụng: xác thực người dùng và phân quyền (R1, R3).
 *  - Auth.authenticate: đổi ID token (Q.GoogleAuth) thành dòng Users đang hoạt động.
 *  - Q.Policy: ngữ cảnh quyền của người gọi (RBAC từ dữ liệu RolePermissions) và phạm vi bản ghi (CBTD chỉ thấy việc được giao).
 * Ẩn nút trên giao diện KHÔNG phải là phân quyền; mọi use case đều gọi Policy để kiểm tra lại.
 * Chỉ đọc dữ liệu qua Q.Repo, không chạm Q.Store trực tiếp.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  /**
   * Bộ nhớ đệm hồ sơ người dùng theo email (P3): request trúng cache không phải đọc trọn tab Users để xác thực.
   * Ghi xuyên: mọi thay đổi dòng Users qua API (user.update, số thông báo chưa đọc) gọi put() ngay,
   * nên cache luôn khớp dữ liệu. Chỉ sửa trực tiếp trên Sheets mới có độ trễ tối đa USER_CACHE_SEC giây.
   */
  var UserCache = Q.UserCache = {};
  function userKey(email) { return 'usr:' + Q.Env.sha256(String(email).toLowerCase()); }
  UserCache.get = function (email) {
    var hit = null;
    try { hit = Q.Env.cacheGet(userKey(email)); } catch (e) { return null; }
    if (!hit) return null;
    try { return Object.freeze(JSON.parse(hit)); } catch (e) { return null; }
  };
  UserCache.put = function (user) {
    if (!user || !user.email) return;
    if (Q.Repo && Q.Repo.deferCachePut) {
      Q.Repo.deferCachePut(userKey(user.email), JSON.stringify(user), Q.Config.USER_CACHE_SEC);
      return;
    }
    try { Q.Env.cachePut(userKey(user.email), JSON.stringify(user), Q.Config.USER_CACHE_SEC); } catch (e) { /* bộ nhớ đệm đầy: bỏ qua */ }
  };
  UserCache.clear = function (email) { try { Q.Env.cacheRemove(userKey(email)); } catch (e) { /* bỏ qua */ } };

  var Auth = Q.Auth = {};
  Auth.verifyToken = function (idToken) { return Q.GoogleAuth.verify(idToken); };

  /** Trả về dòng Users đang hoạt động ứng với token. */
  Auth.authenticate = function (idToken) {
    var id = Auth.verifyToken(idToken);
    var user = UserCache.get(id.email);
    if (!user) {
      user = Q.Repo.users.byEmail(id.email);
      if (user) UserCache.put(user);
    }
    if (!user) U.fail('FORBIDDEN', 'Tài khoản ' + id.email + ' chưa được cấp quyền sử dụng hệ thống.');
    if (user.status !== 'active') U.fail('FORBIDDEN', 'Tài khoản đã bị vô hiệu hóa.');
    return user;
  };

  var Policy = Q.Policy = {};

  /** Email được coi là Giám đốc (cấp thêm quyền task.transfer và dashboard.view_director). Điểm còn mở của plan. */
  function directorEmails() {
    return String(Q.Env.prop('DIRECTOR_EMAILS') || '').split(',')
      .map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  }

  var REF_KEY = 'ref:v1';

  /**
   * Vai trò và quyền (3 tab tham chiếu) gói gọn thành một khóa trong CacheService: các request sau không phải đọc 3 tab.
   * Hết hạn sau Q.Config.REF_CACHE_SEC giây; Policy.clearReference() xóa ngay (dùng sau khi nạp lại dữ liệu tham chiếu).
   */
  function loadReference() {
    var hit = Q.Env.cacheGet(REF_KEY);
    if (hit) { try { return JSON.parse(hit); } catch (e) { /* hỏng: đọc lại từ Sheets */ } }
    var ref = { roles: {}, byRole: {} }, codeById = {};
    Q.Repo.permissions.all().forEach(function (p) { codeById[p.permission_id] = p.code; });
    Q.Repo.roles.all().forEach(function (r) { ref.roles[r.role_id] = { code: r.code, name: r.name }; });
    Q.Repo.rolePermissions.all().forEach(function (rp) {
      var c = codeById[rp.permission_id];
      if (c) (ref.byRole[rp.role_id] = ref.byRole[rp.role_id] || []).push(c);
    });
    try { Q.Env.cachePut(REF_KEY, JSON.stringify(ref), Q.Config.REF_CACHE_SEC); } catch (e) { /* bộ nhớ đệm đầy: bỏ qua */ }
    return ref;
  }
  Policy.clearReference = function () { try { Q.Env.cacheRemove(REF_KEY); } catch (e) { /* bỏ qua */ } };

  /** Ngữ cảnh quyền của một người dùng: vai trò, tập quyền, cờ Giám đốc. */
  Policy.build = function (user) {
    var ref = loadReference(), role = ref.roles[user.role_id];
    if (!role) U.fail('FORBIDDEN', 'Vai trò của tài khoản không hợp lệ.');
    var perms = {};
    (ref.byRole[user.role_id] || []).forEach(function (code) { perms[code] = true; });
    var isDirector = role.code === 'BGD' && directorEmails().indexOf(user.email) >= 0;
    if (isDirector) { perms['task.transfer'] = true; perms['dashboard.view_director'] = true; }
    return { user: user, role: role.code, roleName: role.name, perms: perms, isDirector: isDirector };
  };

  Policy.has = function (ctx, code) { return ctx.perms[code] === true; };
  Policy.require = function (ctx, code) {
    if (!ctx.perms[code]) U.fail('FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.', { permission: code });
  };
  /** Phạm vi bị giới hạn: CBTD chỉ thấy công việc/khách hàng liên quan đến phân công của mình. */
  Policy.isScoped = function (ctx) { return ctx.role === 'CBTD'; };
  /** Phạm vi giới hạn theo phòng/đơn vị: KSV chỉ quản lý/theo dõi/duyệt công việc của CBTD cùng org_unit. */
  Policy.isUnitScoped = function (ctx) { return ctx.role === 'KSV'; };

  Policy.sameUnit = function (u1, u2) {
    var a = String(u1 || '').trim().toLowerCase();
    var b = String(u2 || '').trim().toLowerCase();
    return !!a && a === b;
  };

  /** Tập user_id thuộc một đơn vị (org_unit) bất kỳ. */
  Policy.usersInUnit = function (orgUnit) {
    var ids = {};
    Q.Repo.users.all().forEach(function (u) {
      if (Policy.sameUnit(u.org_unit, orgUnit)) ids[u.user_id] = true;
    });
    return ids;
  };

  /** Tập user_id thuộc cùng đơn vị (org_unit) với người gọi. */
  Policy.unitUserIds = function (ctx) { return Policy.usersInUnit(ctx.user.org_unit); };

  /** Công việc thuộc một đơn vị: có ít nhất 1 phân công hiệu lực (primary/collaborator) thuộc orgUnit. */
  Policy.taskIdsForUnit = function (orgUnit) {
    var users = Policy.usersInUnit(orgUnit), ids = {};
    Q.Repo.assignments.all().forEach(function (a) {
      if (a.active && users[a.user_id]) ids[a.task_id] = true;
    });
    return ids;
  };

  /** Công việc thuộc phạm vi đơn vị của người gọi. */
  Policy.unitTaskIds = function (ctx) { return Policy.taskIdsForUnit(ctx.user.org_unit); };

  /**
   * Quyền ghi trên công việc (sửa, chuyển giao, người phối hợp, lưu trữ, khôi phục): KSV chỉ khi người phụ trách
   * chính thuộc đơn vị mình. Có người phối hợp trong đơn vị chỉ cho quyền xem.
   */
  Policy.canWriteTask = function (ctx, taskId) {
    if (!Policy.isUnitScoped(ctx)) return true;
    var users = Policy.unitUserIds(ctx);
    return Q.Repo.assignments.forTask(taskId).some(function (a) {
      return a.active && a.assignment_role === 'primary' && !!users[a.user_id];
    });
  };
  Policy.assertCanWriteTask = function (ctx, taskId) {
    if (!Policy.canWriteTask(ctx, taskId)) {
      U.fail('FORBIDDEN', 'Công việc do đơn vị khác phụ trách chính: KSV chỉ được xem, không được sửa, chuyển giao hoặc lưu trữ.');
    }
  };

  /** Chặn KSV giao việc / chuyển giao cho cán bộ khác đơn vị. */
  Policy.assertUserInUnitScope = function (ctx, targetUser, field) {
    if (!Policy.isUnitScoped(ctx)) return;
    if (!targetUser || !Policy.sameUnit(ctx.user.org_unit, targetUser.org_unit)) {
      U.invalid(field, 'KSV chỉ được giao việc cho cán bộ (KSV/CBTD) cùng phòng/đơn vị.');
    }
  };

  /** Quy tắc người phối hợp: cùng đơn vị với người gọi/phụ trách chính HOẶC thuộc đơn vị Thẩm Định. */
  Policy.isAllowedCollaborator = function (ctx, primaryUser, targetUser) {
    if (!targetUser) return false;
    if (Policy.sameUnit(targetUser.org_unit, 'Thẩm Định')) return true;
    var baseUnit = Policy.isUnitScoped(ctx) ? ctx.user.org_unit : (primaryUser && primaryUser.org_unit);
    if (!baseUnit) return !Policy.isUnitScoped(ctx);
    return Policy.sameUnit(targetUser.org_unit, baseUnit);
  };

  Policy.assertCollaboratorInScope = function (ctx, primaryUser, targetUser, field) {
    if (!Policy.isAllowedCollaborator(ctx, primaryUser, targetUser)) {
      U.invalid(field, 'Người phối hợp phải thuộc cùng đơn vị hoặc đơn vị Thẩm Định.');
    }
  };

  /** Công việc mà người dùng đang được phân công (primary/collaborator còn hiệu lực). */
  Policy.assignedTaskIds = function (userId) {
    var ids = {};
    Q.Repo.assignments.activeForUser(userId).forEach(function (a) { ids[a.task_id] = true; });
    return ids;
  };
  Policy.isAssignee = function (ctx, taskId) { return !!Policy.assignedTaskIds(ctx.user.user_id)[taskId]; };

  Policy.visibleTasks = function (ctx) {
    var tasks = Q.Repo.tasks.all();
    if (Policy.isScoped(ctx)) {
      var mine = Policy.assignedTaskIds(ctx.user.user_id);
      return tasks.filter(function (t) { return mine[t.task_id]; });
    }
    if (Policy.isUnitScoped(ctx)) {
      var unit = Policy.unitTaskIds(ctx);
      return tasks.filter(function (t) { return unit[t.task_id]; });
    }
    return tasks;
  };

  /** Trả về công việc nếu nằm trong phạm vi; ngoài phạm vi trả NOT_FOUND để không lộ sự tồn tại. */
  Policy.taskOrFail = function (ctx, taskId) {
    var t = Q.Repo.tasks.find(taskId);
    if (!t) U.fail('NOT_FOUND', 'Không tìm thấy công việc.');
    if (Policy.isScoped(ctx) && !Policy.isAssignee(ctx, taskId)) U.fail('NOT_FOUND', 'Không tìm thấy công việc.');
    if (Policy.isUnitScoped(ctx) && !Policy.unitTaskIds(ctx)[taskId]) U.fail('NOT_FOUND', 'Không tìm thấy công việc.');
    return t;
  };

  function unitCustomerIds(ctx) {
    var unitTaskIds = Policy.unitTaskIds(ctx), ids = {};
    Q.Repo.tasks.all().forEach(function (t) {
      if (unitTaskIds[t.task_id]) ids[t.customer_id] = true;
    });
    return ids;
  }

  function canSeeUnitCustomer(ctx, c, fallbackTaskCustomerIds) {
    if (c.org_unit) return Policy.sameUnit(c.org_unit, ctx.user.org_unit);
    return !!(fallbackTaskCustomerIds && fallbackTaskCustomerIds[c.customer_id]);
  }

  /** Lọc danh sách khách hàng theo một đơn vị cụ thể (dùng cho Admin/BGD khi lọc). */
  Policy.filterCustomersByUnit = function (rows, orgUnit) {
    if (!orgUnit) return rows;
    var unitTaskIds = Policy.taskIdsForUnit(orgUnit), byTask = {};
    Q.Repo.tasks.all().forEach(function (t) { if (unitTaskIds[t.task_id]) byTask[t.customer_id] = true; });
    return rows.filter(function (c) {
      return c.org_unit ? Policy.sameUnit(c.org_unit, orgUnit) : !!byTask[c.customer_id];
    });
  };

  Policy.visibleCustomers = function (ctx) {
    var all = Q.Repo.customers.all();
    if (ctx.role === 'Admin' || ctx.role === 'BGD') return all;
    var byTask = unitCustomerIds(ctx);
    return all.filter(function (c) { return canSeeUnitCustomer(ctx, c, byTask); });
  };

  Policy.canSeeCustomer = function (ctx, id) {
    if (ctx.role === 'Admin' || ctx.role === 'BGD') return true;
    var c = Q.Repo.customers.find(id);
    if (!c) return false;
    return canSeeUnitCustomer(ctx, c, unitCustomerIds(ctx));
  };

  Policy.customerOrFail = function (ctx, id) {
    var c = Q.Repo.customers.find(id);
    if (!c || !Policy.canSeeCustomer(ctx, id)) U.fail('NOT_FOUND', 'Không tìm thấy khách hàng.');
    return c;
  };
})(QLCV);

/* ---- 22_Repositories.js ---- */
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

/* ---- 23_Presenters.js ---- */
/**
 * Tầng trình bày (adapter ra ngoài): chuyển bản ghi lưu trữ thành DTO trả về cho giao diện.
 * Mọi tên trường DTO (camelCase) và cấu trúc JSON giữ nguyên hợp đồng API (xem docs/API.md).
 * Không ghi dữ liệu. Chỉ tra đúng các dòng liên quan qua chỉ mục, không quét cả bảng cho mỗi bản ghi.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  /** Tham chiếu người dùng cho giao diện; người không còn trong bảng vẫn hiện được theo mã. */
  function userRef(id) {
    var u = Q.Repo.users.find(id);
    return u ? { userId: u.user_id, name: u.full_name } : { userId: id, name: id || '' };
  }

  var Presenters = Q.Presenters = {};

  Presenters.userRef = userRef;

  Presenters.tasks = function (ctx, tasks) {
    var today = U.today();
    return tasks.map(function (t) {
      var p = null, c = null, k = Q.Repo.customers.find(t.customer_id);
      Q.Repo.assignments.forTask(t.task_id).forEach(function (a) {
        if (!a.active) return;
        if (a.assignment_role === 'primary') p = a; else c = a;
      });
      return {
        taskId: t.task_id, taskCode: t.task_code, title: t.title, description: t.description,
        status: t.status, priority: t.priority, dueAt: t.due_at,
        overdue: Q.Domain.Task.isOpen(t) && Q.Domain.Task.isLate(t, today),
        archived: !!t.archived_at,
        customer: k ? { customerId: k.customer_id, code: k.customer_code, name: k.name } : null,
        primary: p ? userRef(p.user_id) : null,
        collaborator: c ? userRef(c.user_id) : null,
        createdBy: userRef(t.created_by_user_id),
        createdAt: t.created_at, updatedAt: t.updated_at, completedAt: t.completed_at || null,
        // Số liệu dẫn xuất lưu trên Tasks (26_Derived.js): không phải đọc trọn TaskUpdates cho mỗi danh sách.
        approvedProgress: t.approved_progress || 0, pendingUpdates: t.pending_updates || 0
      };
    });
  };

  Presenters.updates = function (updates) {
    return updates.map(function (u) {
      return {
        updateId: u.update_id, taskId: u.task_id, progressPct: u.progress_pct, narrative: u.narrative,
        submittedBy: userRef(u.submitted_by_user_id), submittedAt: u.submitted_at,
        reviewStatus: u.review_status,
        reviewedBy: u.reviewed_by_user_id ? userRef(u.reviewed_by_user_id) : null,
        reviewedAt: u.reviewed_at || null, reviewComment: u.review_comment || ''
      };
    });
  };

  Presenters.customer = function (c) {
    return {
      customerId: c.customer_id, customerCode: c.customer_code, name: c.name, type: c.type, phone: c.phone,
      email: c.email || '', taxCode: c.tax_code || '', orgUnit: c.org_unit || '',
      status: c.status, companyRepresentative: c.company_representative || '',
      archived: !!c.archived_at, createdAt: c.created_at, updatedAt: c.updated_at
    };
  };

  Presenters.user = function (u, roles) {
    var r = roles ? roles[u.role_id] : null;
    return {
      userId: u.user_id, email: u.email, employeeCode: u.employee_code, fullName: u.full_name,
      phone: u.phone || '',
      roleId: u.role_id, roleCode: r ? r.code : '', orgUnit: u.org_unit, status: u.status,
      createdAt: u.created_at, updatedAt: u.updated_at
    };
  };
})(QLCV);

/* ---- 24_Activity.js ---- */
/**
 * Ứng dụng: nhật ký kiểm toán (R12) và thông báo trong ứng dụng (R11).
 * Cả hai đều idempotent theo khóa sự kiện: ghi lại cùng một khóa sẽ không tạo dòng thứ hai.
 * Nội dung KHÔNG chứa dữ liệu khách hàng nhạy cảm, token hay mật khẩu.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  /** Nhật ký chỉ được ghi thêm. Cache khóa gần đây trong CacheService để phát hiện thử lại nhanh hơn. */
  function idempKey(key) { return 'audk:' + Q.Env.sha256(String(key)); }
  Q.Audit = {
    /** Dòng nhật ký đã ghi với khóa này (dùng để chống ghi trùng khi thử lại), hoặc null. */
    find: function (key) {
      try {
        var hit = Q.Env.cacheGet(idempKey(key));
        if (hit) return JSON.parse(hit);
      } catch (e) { /* bỏ qua, tra từ bảng */ }
      // Chỉ tra cửa sổ dòng gần nhất (K-10): thử lại xảy ra trong vài chục giây, không cần quét toàn bảng.
      var rec = Q.Repo.audit.recentByKey(key);
      if (rec) {
        try {
          Q.Env.cachePut(idempKey(key), JSON.stringify({ audit_id: rec.audit_id, entity_id: rec.entity_id }), (Q.Config && Q.Config.IDEMP_CACHE_SEC) || 21600);
        } catch (e) { /* bỏ qua */ }
      }
      return rec;
    },
    has: function (key) { return Q.Audit.find(key) !== null; },
    /** Ghi thêm một dòng; trả null nếu khóa đã tồn tại. Dùng readTail(1) + appendOnly để không đọc toàn bảng AuditLogs. */
    log: function (ctx, action, entityType, entityId, key) {
      if (Q.Audit.has(key)) return null;
      var idFn = Q.Repo.audit.nextIdTail || Q.Repo.audit.nextId;
      var insFn = Q.Repo.audit.appendOnly || Q.Repo.audit.insert;
      var rec = insFn({
        audit_id: idFn(),
        actor_user_id: ctx.user.user_id,
        actor_email_snapshot: ctx.user.email,
        action: action, entity_type: entityType, entity_id: entityId,
        request_or_event_key: key, created_at: U.isoNow()
      });
      if (rec) {
        Q.Repo.deferCachePut(idempKey(key), JSON.stringify({ audit_id: rec.audit_id, entity_id: rec.entity_id }), (Q.Config && Q.Config.IDEMP_CACHE_SEC) || 21600);
      }
      return rec;
    }
  };

  function notifCacheKey(key) { return 'ntfk:' + Q.Env.sha256(String(key)); }
  Q.Notify = {
    /** Rút gọn chuỗi (như task.title <= 50 ký tự) để dòng Notifications gọn và hạn chế lọt thông tin. */
    shortText: function (s, maxLen) {
      var str = String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
      var lim = maxLen || 50;
      return str.length > lim ? str.slice(0, lim - 1) + '…' : str;
    },
    /** Khóa khử trùng lặp: evt-<loại>-<bản ghi nguồn>-<người nhận> (kèm cache CacheService). */
    send: function (recipientId, eventType, sourceId, message) {
      var key = 'evt-' + eventType + '-' + sourceId + '-' + recipientId;
      try {
        if (Q.Env.cacheGet && Q.Env.cacheGet(notifCacheKey(key))) return null;
      } catch (e) { /* bỏ qua */ }
      if (Q.Repo.notifications.byKey(key).length) {
        try { if (Q.Env.cachePut) Q.Env.cachePut(notifCacheKey(key), '1', (Q.Config && Q.Config.IDEMP_CACHE_SEC) || 21600); } catch (e) { /* bỏ qua */ }
        return null;
      }
      var n = Q.Repo.notifications.insert({
        notification_id: Q.Repo.notifications.nextId(),
        recipient_user_id: recipientId, event_type: eventType, source_record_id: sourceId,
        request_or_event_key: key, message: String(message).slice(0, 260), created_at: U.isoNow(), read_at: ''
      });
      Q.Repo.deferCachePut(notifCacheKey(key), '1', (Q.Config && Q.Config.IDEMP_CACHE_SEC) || 21600);
      Q.Derived.onNotificationCreated(recipientId);
      return n;
    },
    /** Khóa khử trùng lặp có cập nhật (ví dụ nhắc việc): luôn giữ 1 dòng duy nhất, ghi đè nội dung & đặt lại chưa đọc. */
    upsert: function (recipientId, eventType, sourceId, message) {
      var key = 'evt-' + eventType + '-' + sourceId + '-' + recipientId;
      var body = String(message).slice(0, 260);
      var now = U.isoNow();
      var found = Q.Repo.notifications.byKey(key);
      if (found.length) {
        var prev = found[0];
        var wasRead = !!prev.read_at;
        var updated = Q.Repo.notifications.update(prev.notification_id, { message: body, created_at: now, read_at: '' });
        if (wasRead) Q.Derived.onNotificationCreated(recipientId);
        return updated;
      }
      var n = Q.Repo.notifications.insert({
        notification_id: Q.Repo.notifications.nextId(),
        recipient_user_id: recipientId, event_type: eventType, source_record_id: sourceId,
        request_or_event_key: key, message: body, created_at: now, read_at: ''
      });
      Q.Repo.deferCachePut(notifCacheKey(key), '1', (Q.Config && Q.Config.IDEMP_CACHE_SEC) || 21600);
      Q.Derived.onNotificationCreated(recipientId);
      return n;
    }
  };
})(QLCV);

/* ---- 25_Assignments.js ---- */
/**
 * Ứng dụng: phân công công việc và xác định người nhận thông báo duyệt.
 * Quy tắc "một người phụ trách chính, tối đa một người phối hợp" được kiểm tra ở Domain.Assignment và tại use case;
 * module này chỉ thực hiện thao tác phân công (thêm/gỡ) kèm nhật ký và thông báo.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  Q.Assignments = {
    /**
     * Những người cần được thông báo khi có tiến độ chờ duyệt ("người có trách nhiệm trong cùng đơn vị"):
     * - Mọi KSV đang hoạt động cùng đơn vị (org_unit) với người gửi báo cáo.
     * - Nếu đơn vị đó không có KSV nào đang hoạt động: mọi Admin đang hoạt động (để không bỏ sót).
     * - Không bao giờ gửi sang KSV của đơn vị khác; không gồm chính người gửi.
     * Người được giao trong công việc (kể cả người phối hợp Thẩm Định) được thông báo riêng tại use case.
     */
    reviewersFor: function (submitter) {
      var ksvRoleId = Q.Repo.roles.idByCode('KSV');
      var adminRoleId = Q.Repo.roles.idByCode('Admin');
      var others = Q.Repo.users.all().filter(function (u) { return u.status === 'active' && u.user_id !== submitter.user_id; });
      var unitKsv = others.filter(function (u) {
        return u.role_id === ksvRoleId && Q.Policy.sameUnit(u.org_unit, submitter.org_unit);
      });
      if (unitKsv.length) return unitKsv;
      return others.filter(function (u) { return u.role_id === adminRoleId; });
    },

    activeOf: function (taskId) { return Q.Repo.assignments.activeForTask(taskId); },

    /** Người dùng KSV hoặc CBTD đang hoạt động hợp lệ để phân công; sai thì báo lỗi VALIDATION tại trường field. */
    assigneeOrFail: function (userId, field) {
      var u = Q.Repo.users.find(userId);
      var role = u && Q.Repo.roles.find(u.role_id);
      if (!u || u.status !== 'active' || !role || (role.code !== 'CBTD' && role.code !== 'KSV')) {
        U.invalid(field, 'Người được giao phải là KSV hoặc CBTD đang hoạt động.');
      }
      return u;
    },

    /** Thêm phân công, ghi nhật ký và thông báo người được giao (trừ khi tự phân công cho mình). */
    addAssignment: function (ctx, task, user, role) {
      var a = Q.Repo.assignments.insert({
        assignment_id: Q.Repo.assignments.nextId(), task_id: task.task_id, user_id: user.user_id,
        assignee_email_snapshot: user.email, assignment_role: role, assigned_at: U.isoNow(), active: true
      });
      if (user.user_id !== ctx.user.user_id) {
        var shortTitle = Q.Notify.shortText ? Q.Notify.shortText(task.title, 50) : String(task.title || '').slice(0, 50);
        Q.Notify.send(user.user_id, 'task_assigned', a.assignment_id, 'Giao việc ' + task.task_code + ': ' + shortTitle);
      }
      return a;
    },

    /** Gỡ phân công: đặt active = false, không xóa dòng (giữ lịch sử). */
    deactivate: function (a) { return Q.Repo.assignments.update(a.assignment_id, { active: false }); }
  };
})(QLCV);

/* ---- 26_Derived.js ---- */
/**
 * Ứng dụng: duy trì số liệu dẫn xuất (tối ưu đọc, P1/P2 trong docs/REVIEW_TEAM.md).
 *  - Tasks.approved_progress = tiến độ lớn nhất trong các báo cáo đã duyệt của công việc.
 *  - Tasks.pending_updates   = số báo cáo đang chờ duyệt của công việc.
 *  - Users.unread_notifications = số thông báo chưa đọc của người dùng.
 * Nguồn sự thật vẫn là TaskUpdates và Notifications; các cột này chỉ là bản tóm tắt để màn hình danh sách,
 * dashboard và auth.me không phải đọc trọn hai bảng lớn đó. Cập nhật tăng dần tại đúng chỗ đổi trạng thái;
 * expected()/recomputeAll() tính lại từ nguồn để kiểm tra toàn vẹn và sửa lệch.
 * Không đổi updated_at (số liệu dẫn xuất không phải thay đổi nghiệp vụ).
 */
(function (Q) {
  'use strict';

  var Derived = Q.Derived = {};

  /** Một báo cáo tiến độ mới được gửi (luôn ở trạng thái pending). */
  Derived.onSubmitted = function (taskId) {
    var t = Q.Repo.tasks.find(taskId);
    if (t) Q.Repo.tasks.update(taskId, { pending_updates: (t.pending_updates || 0) + 1 });
  };

  /** Một báo cáo chuyển từ pending sang approved/rejected (chỉ gọi ở lần chuyển đầu tiên, không gọi khi thử lại). */
  Derived.onReviewed = function (taskId, status, pct) {
    var t = Q.Repo.tasks.find(taskId);
    if (!t) return;
    var patch = { pending_updates: Math.max(0, (t.pending_updates || 0) - 1) };
    if (status === 'approved') patch.approved_progress = Math.max(t.approved_progress || 0, pct || 0);
    Q.Repo.tasks.update(taskId, patch);
  };

  /** Một thông báo chưa đọc được tạo cho người nhận. */
  Derived.onNotificationCreated = function (userId) {
    var u = Q.Repo.users.find(userId);
    if (!u) return;
    Q.UserCache.put(Q.Repo.users.update(userId, { unread_notifications: (u.unread_notifications || 0) + 1 }));
  };

  /** n thông báo vừa được đánh dấu đã đọc. Trả về số chưa đọc còn lại. */
  Derived.onNotificationsRead = function (userId, n) {
    var u = Q.Repo.users.find(userId);
    if (!u) return 0;
    var left = Math.max(0, (u.unread_notifications || 0) - n);
    if (n > 0) Q.UserCache.put(Q.Repo.users.update(userId, { unread_notifications: left }));
    return left;
  };

  /** Giá trị đúng tính lại từ bảng nguồn: { tasks: {task_id: {approved, pending}}, users: {user_id: unread} }. */
  Derived.expected = function () {
    var tasks = {}, users = {};
    Q.Repo.updates.all().forEach(function (u) {
      var c = tasks[u.task_id] = tasks[u.task_id] || { approved: 0, pending: 0 };
      if (u.review_status === 'approved') c.approved = Math.max(c.approved, u.progress_pct || 0);
      if (u.review_status === 'pending') c.pending++;
    });
    Q.Repo.notifications.all().forEach(function (n) {
      if (!n.read_at) users[n.recipient_user_id] = (users[n.recipient_user_id] || 0) + 1;
    });
    return { tasks: tasks, users: users };
  };

  /** Ghi lại các giá trị lệch so với nguồn. Trả về số dòng đã sửa. */
  Derived.recomputeAll = function () {
    var exp = Derived.expected(), fixed = { tasks: 0, users: 0 };
    Q.Repo.tasks.all().forEach(function (t) {
      var c = exp.tasks[t.task_id] || { approved: 0, pending: 0 };
      if (t.approved_progress !== c.approved || t.pending_updates !== c.pending) {
        Q.Repo.tasks.update(t.task_id, { approved_progress: c.approved, pending_updates: c.pending });
        fixed.tasks++;
      }
    });
    Q.Repo.users.all().forEach(function (u) {
      var want = exp.users[u.user_id] || 0;
      if (u.unread_notifications !== want) {
        Q.UserCache.put(Q.Repo.users.update(u.user_id, { unread_notifications: want }));
        fixed.users++;
      }
    });
    return fixed;
  };
})(QLCV);

/* ---- 40_Svc_Tasks.js ---- */
/**
 * Use case: công việc và phân công (R5, R6, R17). Ghi dữ liệu đều idempotent theo requestId.
 * Quy tắc thuần nằm ở Q.Domain; truy cập dữ liệu qua Q.Repo; DTO qua Q.Presenters.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, E = Q.Enums, L = Q.Config.LIMITS, D = Q.Domain;

  function dtoOf(ctx, taskId) { return Q.Presenters.tasks(ctx, [Q.Repo.tasks.find(taskId)])[0]; }
  function optOutWarning(users) {
    var names = (users || []).filter(function (u) {
      return u && String(u.email_optout || '').toUpperCase() === 'Y';
    }).map(function (u) { return u.full_name; });
    return names.length ? ('Lưu ý: ' + names.join(', ') + ' đang tắt nhận Email tự động.') : '';
  }

  var T = Q.TaskService = {};

  /** Danh sách có lọc, tìm kiếm không dấu, sắp xếp và phân trang. Chỉ dựng DTO cho trang đang xem. */
  T.list = function (ctx, p) {
    P.require(ctx, 'task.view');
    p = p || {};
    var today = U.today(), tasks = P.visibleTasks(ctx);
    if (p.status === 'archived') {
      P.require(ctx, 'data.restore');
      tasks = tasks.filter(function (t) { return !!t.archived_at; });
    } else {
      if (U.bool(p.includeArchived)) P.require(ctx, 'data.restore');
      if (!U.bool(p.includeArchived)) tasks = tasks.filter(function (t) { return !t.archived_at; });
      if (p.status) tasks = tasks.filter(function (t) { return t.status === p.status; });
    }
    if (p.priority) tasks = tasks.filter(function (t) { return t.priority === p.priority; });
    if (p.customerId) tasks = tasks.filter(function (t) { return t.customer_id === p.customerId; });
    if ((ctx.role === 'Admin' || ctx.role === 'BGD') && p.orgUnit) {
      var unitIds = P.taskIdsForUnit(p.orgUnit);
      tasks = tasks.filter(function (t) { return !!unitIds[t.task_id]; });
    }
    if (U.bool(p.overdue)) tasks = tasks.filter(function (t) { return D.Task.isLate(t, today); });
    if (U.bool(p.mine)) { var mine = P.assignedTaskIds(ctx.user.user_id); tasks = tasks.filter(function (t) { return mine[t.task_id]; }); }
    if (p.assigneeUserId) { var theirs = P.assignedTaskIds(p.assigneeUserId); tasks = tasks.filter(function (t) { return theirs[t.task_id]; }); }

    if (p.q) {
      var q = U.norm(String(p.q).slice(0, 100));
      tasks = tasks.filter(function (t) {
        var c = Q.Repo.customers.find(t.customer_id);
        return U.norm(t.title + ' ' + t.task_code + ' ' + (c ? c.name : '')).indexOf(q) >= 0;
      });
    }
    var rank = { high: 0, normal: 1, low: 2 }, dir = p.dir === 'desc' ? 'desc' : 'asc';
    var keyFns = {
      dueAt: function (t) { return t.due_at + t.task_code; },
      createdAt: function (t) { return t.created_at + t.task_code; },
      updatedAt: function (t) { return t.updated_at + t.task_code; },
      priority: function (t) { return rank[t.priority] + t.due_at; }
    };
    var by = keyFns[p.sortBy] ? p.sortBy : 'dueAt';
    if (!p.sortBy) dir = 'asc';
    var m = dir === 'desc' ? -1 : 1;
    var openFirst = !p.status && (!p.sortBy || (p.sortBy === 'dueAt' && dir !== 'desc'));
    var keyed = tasks.map(function (t) {
      var prefix = openFirst ? (t.status === 'completed' ? '1|' : '0|') : '';
      return { t: t, k: prefix + keyFns[by](t) };
    });   // khóa tính một lần/dòng
    keyed.sort(function (x, y) { return x.k < y.k ? -m : x.k > y.k ? m : 0; });
    var page = U.paginate(keyed.map(function (e) { return e.t; }), p);
    page.items = Q.Presenters.tasks(ctx, page.items);
    page.mailStatuses = (U.bool(p.includeMail) && Q.MailService) ? Q.MailService.statusMap(page.items.map(function (t) { return t.taskId; })) : {};
    return page;
  };

  /** Chi tiết công việc kèm lịch sử tiến độ, danh sách phân công và cờ "can" cho giao diện. */
  T.get = function (ctx, p) {
    P.require(ctx, 'task.view');
    var t = P.taskOrFail(ctx, p && p.taskId);
    var updates = Q.Repo.updates.forTask(t.task_id);
    var history = Q.Repo.assignments.forTask(t.task_id).map(function (a) {
      var u = Q.Repo.users.find(a.user_id);
      return { assignmentId: a.assignment_id, userId: a.user_id, name: u ? u.full_name : a.assignee_email_snapshot,
        role: a.assignment_role, assignedAt: a.assigned_at, active: a.active };
    });
    var me = ctx.user.user_id;
    var mineActive = history.some(function (h) { return h.userId === me && h.active; });
    var open = D.Task.isOpen(t);
    var cust = Q.Repo.customers.find(t.customer_id);
    var writable = P.canWriteTask(ctx, t.task_id);
    var out = {
      task: Q.Presenters.tasks(ctx, [t])[0],
      mailStatus: (Q.MailService ? Q.MailService.statusMap([t.task_id])[t.task_id] : null) || null,
      updates: Q.Presenters.updates(U.sortBy(updates, function (u) { return u.submitted_at + u.update_id; }, 'desc')),
      assignments: history,
      can: {
        start: open && t.status === 'not_started' && P.has(ctx, 'task.start') && (!P.isScoped(ctx) || mineActive),
        submitProgress: open && P.has(ctx, 'progress.submit') && (!P.isScoped(ctx) || mineActive),
        edit: writable && open && P.has(ctx, 'task.update'),
        transfer: writable && open && P.has(ctx, 'task.transfer'),
        archive: writable && !t.archived_at && P.has(ctx, 'task.update'),
        restore: writable && !!t.archived_at && P.has(ctx, 'data.restore'),
        review: P.has(ctx, 'progress.review'),
        remind: open && ['Admin', 'BGD', 'KSV'].indexOf(ctx.role) >= 0 && (t.priority === 'high' || D.Task.isLate(t, U.today()))
      }
    };
    if (!writable) out.can.write = false;   // chỉ gắn khi bị hạn chế, để giao diện không tự bật lại nút
    if (cust && String(cust.phone || '') === '0000000000') {
      out.customerContact = { customerId: cust.customer_id, code: cust.customer_code, name: cust.name, type: cust.type, phone: cust.phone, email: cust.email || '', taxCode: cust.tax_code || '' };
    }
    return out;
  };

  /** Tạo công việc (R6: CBTD chỉ tạo khi là người phụ trách chính). Thử lại cùng requestId trả về việc đã tạo. */
  T.create = function (ctx, p, meta) {
    P.require(ctx, 'task.create');
    var key = 'evt-task.create-' + meta.requestId;
    var existing = Q.Audit.find(key);
    if (existing) return { task: dtoOf(ctx, existing.entity_id), replayed: true };

    var title = U.str(p.title, { field: 'title', label: 'Tiêu đề', required: true, max: L.title });
    var description = U.str(p.description, { field: 'description', label: 'Mô tả', max: L.description });
    var priority = U.oneOf(p.priority, E.priority, { field: 'priority', label: 'Mức ưu tiên', def: 'normal' });
    var dueAt = U.ymd(p.dueAt, { field: 'dueAt', label: 'Hạn xử lý', required: true });
    if (dueAt < U.today()) U.invalid('dueAt', 'Hạn xử lý không được nằm trong quá khứ.');

    var customer = Q.Repo.customers.find(p.customerId);
    if (!customer || customer.archived_at || !P.canSeeCustomer(ctx, customer.customer_id)) {
      U.invalid('customerId', 'Khách hàng không tồn tại hoặc đã lưu trữ.');
    }
    if (P.isScoped(ctx) && !p.primaryUserId) p.primaryUserId = ctx.user.user_id;
    if (!p.primaryUserId) U.invalid('primaryUserId', 'Cần chọn cán bộ phụ trách chính.');
    D.Task.assertCbtdCreatesForSelf(P.isScoped(ctx), p.primaryUserId, ctx.user.user_id);
    var primary = Q.Assignments.assigneeOrFail(p.primaryUserId, 'primaryUserId');
    P.assertUserInUnitScope(ctx, primary, 'primaryUserId');
    var collab = null;
    if (p.collaboratorUserId) {
      if (P.isScoped(ctx)) U.fail('FORBIDDEN', 'CBTD không tự chọn cán bộ phối hợp; do KSV đơn vị phân công.');
      if (p.collaboratorUserId === p.primaryUserId) U.invalid('collaboratorUserId', 'Người phối hợp phải khác người phụ trách chính.');
      collab = Q.Assignments.assigneeOrFail(p.collaboratorUserId, 'collaboratorUserId');
      P.assertCollaboratorInScope(ctx, primary, collab, 'collaboratorUserId');
    }

    var id = Q.Repo.tasks.nextId(), now = U.isoNow();
    var task = Q.Repo.tasks.insert({
      task_id: id, task_code: D.Codes.taskCodeFor(id), customer_id: customer.customer_id,
      title: title, description: description, status: 'not_started', priority: priority, due_at: dueAt,
      created_by_user_id: ctx.user.user_id, completed_at: '', created_at: now, updated_at: now, archived_at: '',
      approved_progress: 0, pending_updates: 0
    });
    Q.Audit.log(ctx, 'task.create', 'Task', task.task_id, key);
    Q.Assignments.addAssignment(ctx, task, primary, 'primary');
    if (collab) Q.Assignments.addAssignment(ctx, task, collab, 'collaborator');
    if (Q.MailService) Q.MailService.enqueueAssign(ctx, task, primary, collab, { versionTag: 'v1' });
    var resCreate = { task: dtoOf(ctx, task.task_id), replayed: false };
    var warnCreate = optOutWarning([primary, collab]);
    if (warnCreate) resCreate.emailWarning = warnCreate;
    return resCreate;
  };

  /** Sửa thông tin công việc; "hoàn thành" không đặt được bằng tay (R8). Hỗ trợ khóa lạc quan (K-16). */
  T.update = function (ctx, p, meta) {
    P.require(ctx, 'task.update');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    D.Task.assertEditable(task);
    if (p.expectedUpdatedAt && String(p.expectedUpdatedAt) !== String(task.updated_at)) {
      U.fail('CONFLICT', 'Công việc vừa được người khác cập nhật. Vui lòng tải lại.', { current: dtoOf(ctx, task.task_id) });
    }
    var patch = {}, changed = [];
    if (p.title !== undefined) { patch.title = U.str(p.title, { field: 'title', label: 'Tiêu đề', required: true, max: L.title }); changed.push('title'); }
    if (p.description !== undefined) { patch.description = U.str(p.description, { field: 'description', label: 'Mô tả', max: L.description }); changed.push('description'); }
    if (p.priority !== undefined) { patch.priority = U.oneOf(p.priority, E.priority, { field: 'priority', label: 'Mức ưu tiên', required: true }); changed.push('priority'); }
    if (p.dueAt !== undefined) { patch.due_at = U.ymd(p.dueAt, { field: 'dueAt', label: 'Hạn xử lý', required: true }); changed.push('dueAt'); }
    if (p.status !== undefined) {
      D.Task.assertNotCompletedByHand(p.status);
      patch.status = U.oneOf(p.status, E.manualTaskStatus, { field: 'status', label: 'Trạng thái', required: true });
      changed.push('status');
    }
    if (!changed.length) U.invalid(null, 'Không có thay đổi nào để lưu.');
    patch.updated_at = U.isoNow();
    Q.Repo.tasks.update(task.task_id, patch);
    Q.Audit.log(ctx, 'task.update', 'Task', task.task_id, 'evt-task.update-' + meta.requestId);
    return { task: dtoOf(ctx, task.task_id) };
  };

  /** CBTD được giao bắt đầu công việc: not_started -> in_progress. */
  T.start = function (ctx, p, meta) {
    P.require(ctx, 'task.start');
    var task = P.taskOrFail(ctx, p.taskId);
    D.Task.assertEditable(task);
    if (P.isScoped(ctx) && !P.isAssignee(ctx, task.task_id)) U.fail('FORBIDDEN', 'Bạn không được giao công việc này.');
    if (task.status !== 'not_started') U.fail('CONFLICT', 'Công việc đã được bắt đầu.');
    Q.Repo.tasks.update(task.task_id, { status: 'in_progress', updated_at: U.isoNow() });
    return { task: dtoOf(ctx, task.task_id) };
  };

  /** R17: chuyển giao người thực hiện chính. */
  T.transfer = function (ctx, p, meta) {
    P.require(ctx, 'task.transfer');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    D.Task.assertEditable(task);
    var next = Q.Assignments.assigneeOrFail(p.newPrimaryUserId, 'newPrimaryUserId');
    P.assertUserInUnitScope(ctx, next, 'newPrimaryUserId');
    var active = Q.Assignments.activeOf(task.task_id);
    var cur = D.Assignment.primaryOf(active);
    var curUser = cur && Q.Repo.users.find(cur.user_id);
    if (curUser && !P.sameUnit(curUser.org_unit, next.org_unit)) {
      U.invalid('newPrimaryUserId', 'Chỉ được chuyển giao cho cán bộ (KSV/CBTD) trong cùng đơn vị.');
    }
    if (cur && cur.user_id === next.user_id) U.invalid('newPrimaryUserId', 'Người này đang là người phụ trách chính.');
    var key = 'evt-task.transfer-' + meta.requestId;
    if (Q.Audit.has(key)) return { task: dtoOf(ctx, task.task_id), replayed: true };

    active.forEach(function (a) {
      // Người nhận việc đang là người phối hợp thì thôi phối hợp để không trùng vai.
      if (a.assignment_role === 'primary' || a.user_id === next.user_id) Q.Assignments.deactivate(a);
    });
    Q.Assignments.addAssignment(ctx, task, next, 'primary');
    var upTask = Q.Repo.tasks.update(task.task_id, { updated_at: U.isoNow() });
    Q.Audit.log(ctx, 'task.transfer', 'Task', task.task_id, key);
    if (Q.MailService) {
      Q.MailService.cancelForTask(task.task_id);
      var activeAfter = Q.Assignments.activeOf(task.task_id);
      var colAfter = D.Assignment.collaboratorOf(activeAfter);
      Q.MailService.enqueueAssign(ctx, upTask, next, colAfter ? Q.Repo.users.find(colAfter.user_id) : null, { versionTag: upTask.updated_at });
    }
    var resTr = { task: dtoOf(ctx, task.task_id), replayed: false };
    var warnTr = optOutWarning([next]);
    if (warnTr) resTr.emailWarning = warnTr;
    return resTr;
  };

  /** Đặt hoặc gỡ người phối hợp (một người tối đa). */
  T.setCollaborator = function (ctx, p, meta) {
    P.require(ctx, 'task.update');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    D.Task.assertEditable(task);
    var active = Q.Assignments.activeOf(task.task_id);
    var primary = D.Assignment.primaryOf(active);
    var oldC = D.Assignment.collaboratorOf(active);
    var next = null;
    var primaryUser = primary && Q.Repo.users.find(primary.user_id);
    if (p.userId) {
      next = Q.Assignments.assigneeOrFail(p.userId, 'userId');
      P.assertCollaboratorInScope(ctx, primaryUser, next, 'userId');
      D.Assignment.assertCollaboratorDiffers(primary, next.user_id);
      if (oldC && oldC.user_id === next.user_id) return { task: dtoOf(ctx, task.task_id) };
    }
    if (oldC) Q.Assignments.deactivate(oldC);
    if (next) Q.Assignments.addAssignment(ctx, task, next, 'collaborator');
    var upCol = Q.Repo.tasks.update(task.task_id, { updated_at: U.isoNow() });
    Q.Audit.log(ctx, 'task.update', 'Task', task.task_id, 'evt-task.collab-' + meta.requestId);
    if (Q.MailService && next && primaryUser) Q.MailService.enqueueAssign(ctx, upCol, primaryUser, next, { versionTag: upCol.updated_at });
    var resCol = { task: dtoOf(ctx, task.task_id) };
    var warnCol = optOutWarning([next]);
    if (warnCol) resCol.emailWarning = warnCol;
    return resCol;
  };

  /** Lưu trữ / khôi phục (không xóa cứng). Khi khôi phục: giữ trạng thái & tiến độ cuối, cho phép giao lại CBTD và đồng thời khôi phục khách hàng nếu đang lưu trữ. */
  T.archive = function (ctx, p, meta) {
    var archive = p.archived === undefined ? true : U.bool(p.archived);
    P.require(ctx, archive ? 'task.update' : 'data.restore');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    if (archive && !!task.archived_at) return { task: dtoOf(ctx, task.task_id) };
    if (!archive && !task.archived_at) return { task: dtoOf(ctx, task.task_id) };

    var now = U.isoNow();
    if (archive) {
      Q.Repo.tasks.update(task.task_id, { archived_at: now, updated_at: now });
      Q.Audit.log(ctx, 'task.archive', 'Task', task.task_id, 'evt-task.archive-' + meta.requestId);
      if (Q.MailService) Q.MailService.cancelForTask(task.task_id);
      return { task: dtoOf(ctx, task.task_id) };
    }

    var cust = Q.Repo.customers.find(task.customer_id);
    if (cust && !P.canSeeCustomer(ctx, cust.customer_id)) {
      U.fail('NOT_FOUND', 'Không tìm thấy khách hàng.');
    }

    var active = Q.Assignments.activeOf(task.task_id);
    var curPrimary = D.Assignment.primaryOf(active);
    var curCollab = D.Assignment.collaboratorOf(active);
    var primaryUser = curPrimary ? Q.Repo.users.find(curPrimary.user_id) : null;

    if (p.primaryUserId && (!curPrimary || curPrimary.user_id !== p.primaryUserId)) {
      var nextPrimary = Q.Assignments.assigneeOrFail(p.primaryUserId, 'primaryUserId');
      P.assertUserInUnitScope(ctx, nextPrimary, 'primaryUserId');
      active.forEach(function (a) {
        if (a.assignment_role === 'primary' || a.user_id === nextPrimary.user_id) Q.Assignments.deactivate(a);
      });
      Q.Assignments.addAssignment(ctx, task, nextPrimary, 'primary');
      Q.Audit.log(ctx, 'task.transfer', 'Task', task.task_id, 'evt-task.restore-transfer-' + meta.requestId);
      primaryUser = nextPrimary;
      active = Q.Assignments.activeOf(task.task_id);
      curCollab = D.Assignment.collaboratorOf(active);
    } else if (!primaryUser || primaryUser.status !== 'active') {
      U.invalid('primaryUserId', 'CBTD phụ trách chính hiện không còn hoạt động; vui lòng chọn CBTD khác.');
    }

    if (p.collaboratorUserId !== undefined) {
      var nextCollabId = p.collaboratorUserId || '';
      var curCollabId = curCollab ? curCollab.user_id : '';
      if (nextCollabId !== curCollabId) {
        if (curCollab) Q.Assignments.deactivate(curCollab);
        if (nextCollabId) {
          var nextCollab = Q.Assignments.assigneeOrFail(nextCollabId, 'collaboratorUserId');
          P.assertCollaboratorInScope(ctx, primaryUser, nextCollab, 'collaboratorUserId');
          D.Assignment.assertCollaboratorDiffers(D.Assignment.primaryOf(active), nextCollab.user_id);
          Q.Assignments.addAssignment(ctx, task, nextCollab, 'collaborator');
        }
      }
    }

    Q.Repo.tasks.update(task.task_id, { archived_at: '', updated_at: now });
    Q.Audit.log(ctx, 'task.restore', 'Task', task.task_id, 'evt-task.archive-' + meta.requestId);

    var restoredCustomer = false;
    if (cust && cust.archived_at) {
      Q.Repo.customers.update(cust.customer_id, { archived_at: '', updated_at: now });
      Q.Audit.log(ctx, 'customer.restore', 'Customer', cust.customer_id, 'evt-task.restore-cust-' + cust.customer_id + '-' + meta.requestId);
      restoredCustomer = true;
    }

    var out = { task: dtoOf(ctx, task.task_id) };
    if (restoredCustomer) out.restoredCustomer = true;
    return out;
  };

  /** Nhắc việc / cảnh báo đến CBTD và người phối hợp đối với việc ưu tiên cao hoặc quá hạn (Admin/BGD/KSV). */
  T.remind = function (ctx, p, meta) {
    if (['Admin', 'BGD', 'KSV'].indexOf(ctx.role) < 0) {
      U.fail('FORBIDDEN', 'Bạn không có quyền gửi nhắc việc.');
    }
    var task = P.taskOrFail(ctx, p && p.taskId);
    D.Task.assertEditable(task);
    var late = D.Task.isLate(task, U.today());
    if (task.priority !== 'high' && !late) {
      U.fail('CONFLICT', 'Chỉ gửi nhắc việc đối với công việc ưu tiên cao hoặc quá hạn.');
    }
    var key = 'evt-task.remind-' + meta.requestId;
    if (Q.Audit.has(key)) return { notified: 0, emailsSent: 0, smsSent: 0, smsStatus: 'replayed', replayed: true };
    var note = U.str(p && p.note, { field: 'note', label: 'Ghi chú nhắc việc', max: 500 });
    var active = Q.Assignments.activeOf(task.task_id), sent = 0, seen = {}, notifyIds = [];
    var tag = late ? 'Quá hạn' : 'Ưu tiên cao';
    var shortTitle = Q.Notify.shortText ? Q.Notify.shortText(task.title, 50) : String(task.title || '').slice(0, 50);
    var shortNote = note ? (Q.Notify.shortText ? Q.Notify.shortText(note, 80) : note.slice(0, 80)) : '';
    var msg = 'Nhắc [' + tag + '] ' + task.task_code + ': ' + shortTitle + ' (hạn ' + task.due_at + ')' + (shortNote ? ' — ' + shortNote : '');

    var primaryA = D.Assignment.primaryOf(active), collabA = D.Assignment.collaboratorOf(active);
    var primaryUser = primaryA ? Q.Repo.users.find(primaryA.user_id) : null;
    var unit = (primaryUser && primaryUser.org_unit) || ctx.user.org_unit || '';

    var mailUsers = [], smsRecipients = [];
    active.forEach(function (a) {
      var u = Q.Repo.users.find(a.user_id);
      if (u && u.status === 'active') {
        mailUsers.push(u);
        smsRecipients.push(u);
      }
      if (a.user_id === ctx.user.user_id || seen[a.user_id]) return;
      seen[a.user_id] = true;
      notifyIds.push(a.user_id);
    });

    // KSV cùng đơn vị vẫn nhận thông báo trong app (không gửi Email để tiết kiệm quota 100 lượt/ngày).
    var ksvRoleId = Q.Repo.roles.idByCode('KSV');
    if (unit && ksvRoleId) {
      Q.Repo.users.byRole(ksvRoleId).forEach(function (ku) {
        if (ku.status !== 'active' || !P.sameUnit(ku.org_unit, unit)) return;
        if (ku.user_id !== ctx.user.user_id && !seen[ku.user_id]) {
          seen[ku.user_id] = true;
          notifyIds.push(ku.user_id);
        }
      });
    }

    var mailRes = Q.MailService ? Q.MailService.enqueueRemind(ctx, task, mailUsers, note) : { queued: 0, remindCount: 1 };
    var remindTag = mailRes.remindCount && mailRes.remindCount > 1 ? ' [Nhắc lần ' + mailRes.remindCount + ']' : '';
    var remindMsg = msg + remindTag;
    notifyIds.forEach(function (uid) {
      if (Q.Notify.upsert ? Q.Notify.upsert(uid, 'task_reminder', task.task_id, remindMsg) : Q.Notify.send(uid, 'task_reminder', task.task_id, remindMsg)) {
        sent++;
      }
    });
    var smsRes = { smsSent: 0, smsStatus: 'not_configured' };
    if (Q.NotifyExternal && Q.NotifyExternal.sendSmsReminders) {
      if (meta && meta.postLock && Q.Env.runtime === 'gas') {
        meta.postLock(function () {
          Q.NotifyExternal.sendSmsReminders({ task: task, late: late, smsRecipients: smsRecipients });
        });
        smsRes = { smsSent: 0, smsStatus: 'queued' };
      } else {
        smsRes = Q.NotifyExternal.sendSmsReminders({ task: task, late: late, smsRecipients: smsRecipients });
      }
    }

    Q.Audit.log(ctx, 'task.remind', 'Task', task.task_id, key);
    var resRem = {
      notified: sent,
      emailsSent: mailRes.queued,
      queuedEmails: mailRes.queued,
      remindCount: mailRes.remindCount,
      mail: { status: mailRes.queued ? 'QUEUED' : 'SKIPPED' },
      smsSent: smsRes.smsSent,
      smsStatus: smsRes.smsStatus,
      replayed: false
    };
    var warnRem = optOutWarning(mailUsers);
    if (warnRem) resRem.emailWarning = warnRem;
    return resRem;
  };
})(QLCV);

/* ---- 41_Svc_Progress.js ---- */
/**
 * Use case: tiến độ và phê duyệt (R7, R8, R10).
 * - TaskUpdates chỉ ghi thêm; duyệt chỉ đổi các cột duyệt (Repo/Store chặn sửa cột bất biến).
 * - Duyệt 100% tự động hoàn thành công việc (R8); hoàn thành là trạng thái cuối.
 * - Người duyệt không được trùng người gửi (R10).
 * - Hệ quả của một lần duyệt được làm lại an toàn khi thử lại hoặc sự cố giữa chừng (ensureReviewEffects idempotent).
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, L = Q.Config.LIMITS, D = Q.Domain;

  var G = Q.ProgressService = {};

  G.submit = function (ctx, p, meta) {
    P.require(ctx, 'progress.submit');
    var key = 'evt-progress.submit-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) return { update: Q.Presenters.updates([Q.Repo.updates.find(dup.entity_id)])[0], replayed: true };

    var task = P.taskOrFail(ctx, p.taskId);
    if (task.archived_at) U.fail('CONFLICT', 'Công việc đã được lưu trữ.');
    if (task.status === 'completed') U.fail('CONFLICT', 'Công việc đã hoàn thành, không nhận thêm tiến độ.');
    if (P.isScoped(ctx) && !P.isAssignee(ctx, task.task_id)) U.fail('FORBIDDEN', 'Bạn không được giao công việc này.');

    var pct = U.pct(p.progressPct, { field: 'progressPct' });
    var narrative = U.str(p.narrative, { field: 'narrative', label: 'Nội dung diễn giải', required: true, min: 5, max: L.narrative });

    var u = Q.Repo.updates.insert({
      update_id: Q.Repo.updates.nextId(), task_id: task.task_id, progress_pct: pct, narrative: narrative,
      submitted_by_user_id: ctx.user.user_id, submitted_by_email_snapshot: ctx.user.email, submitted_at: U.isoNow(),
      review_status: 'pending', reviewed_by_user_id: '', reviewed_by_email_snapshot: '', reviewed_at: '', review_comment: ''
    });
    Q.Derived.onSubmitted(task.task_id);
    Q.Audit.log(ctx, 'progress.submit', 'TaskUpdate', u.update_id, key);
    var notified = {};
    Q.Assignments.reviewersFor(ctx.user).forEach(function (r) {
      notified[r.user_id] = true;
      Q.Notify.send(r.user_id, 'progress_submitted', u.update_id,
        'Có cập nhật tiến độ mới cần duyệt cho ' + task.task_code + ' (' + pct + '%)');
    });
    // Thông báo đến cả người phụ trách chính & cán bộ phối hợp (trừ chính người gửi).
    Q.Assignments.activeOf(task.task_id).forEach(function (a) {
      if (a.user_id === ctx.user.user_id || notified[a.user_id]) return;
      notified[a.user_id] = true;
      Q.Notify.send(a.user_id, 'progress_submitted', u.update_id,
        'Công việc ' + task.task_code + ' có báo cáo tiến độ mới (' + pct + '%).');
    });
    return { update: Q.Presenters.updates([u])[0], replayed: false };
  };

  /** Làm (hoặc làm lại) mọi hệ quả của một lần duyệt; mỗi bước đều idempotent theo khóa sự kiện. */
  function ensureReviewEffects(ctx, upd) {
    var task = Q.Repo.tasks.find(upd.task_id);
    var approved = upd.review_status === 'approved';
    Q.Audit.log(ctx, approved ? 'progress.approve' : 'progress.reject', 'TaskUpdate', upd.update_id, 'evt-review-' + upd.update_id);
    Q.Notify.send(upd.submitted_by_user_id, approved ? 'progress_approved' : 'progress_rejected', upd.update_id,
      approved ? 'Cập nhật tiến độ của bạn cho ' + task.task_code + ' đã được duyệt.'
        : 'Cập nhật tiến độ cho ' + task.task_code + ' bị từ chối. Vui lòng kiểm tra lý do trong ứng dụng và gửi lại.');

    if (D.Progress.completesTask(upd, task)) {
      var now = U.isoNow();
      Q.Repo.tasks.update(task.task_id, { status: 'completed', completed_at: now, updated_at: now });
      Q.Audit.log(ctx, 'task.auto_complete', 'Task', task.task_id, 'evt-autocomplete-' + task.task_id);
      var ids = {};
      Q.Assignments.activeOf(task.task_id).forEach(function (a) { ids[a.user_id] = true; });
      ids[upd.submitted_by_user_id] = true;
      delete ids[ctx.user.user_id];
      Object.keys(ids).forEach(function (uid) {
        Q.Notify.send(uid, 'task_completed', task.task_id, 'Công việc ' + task.task_code + ' đã hoàn thành 100%.');
      });
      if (Q.MailService) Q.MailService.cancelForTask(task.task_id);
    }
  }
  G._ensureReviewEffects = ensureReviewEffects;

  /** Duyệt hoặc từ chối. Gửi lại cùng quyết định bởi cùng người duyệt được coi là thử lại an toàn. */
  G.review = function (ctx, p) {
    P.require(ctx, 'progress.review');
    var decision = U.oneOf(p.decision, ['approve', 'reject'], { field: 'decision', label: 'Quyết định', required: true });
    var comment = U.str(p.comment, { field: 'comment', label: 'Lý do', max: L.comment, required: decision === 'reject', min: decision === 'reject' ? 3 : 0 });
    var upd = Q.Repo.updates.find(p.updateId);
    if (!upd) U.fail('NOT_FOUND', 'Không tìm thấy báo cáo tiến độ.');
    P.taskOrFail(ctx, upd.task_id);
    D.Progress.assertNotSelfReview(upd, ctx.user.user_id, ctx.role === 'Admin');
    var want = D.Progress.statusOf(decision);

    if (upd.review_status !== 'pending') {
      if (upd.review_status === want && upd.reviewed_by_user_id === ctx.user.user_id) {
        ensureReviewEffects(ctx, upd);
        return { update: Q.Presenters.updates([Q.Repo.updates.find(upd.update_id)])[0], task: Q.Presenters.tasks(ctx, [Q.Repo.tasks.find(upd.task_id)])[0], replayed: true };
      }
      U.fail('CONFLICT', 'Báo cáo này đã được xử lý trước đó.');
    }
    var done = Q.Repo.updates.update(upd.update_id, {
      review_status: want, reviewed_by_user_id: ctx.user.user_id, reviewed_by_email_snapshot: ctx.user.email,
      reviewed_at: U.isoNow(), review_comment: comment
    });
    Q.Derived.onReviewed(done.task_id, want, done.progress_pct);
    ensureReviewEffects(ctx, done);
    // KSV/Admin có thể thêm hoặc đổi cán bộ phối hợp ngay khi phê duyệt (nếu việc chưa hoàn thành).
    if (decision === 'approve' && p.collaboratorUserId !== undefined) {
      var curTask = Q.Repo.tasks.find(done.task_id);
      if (curTask && curTask.status !== 'completed') {
        var active = Q.Assignments.activeOf(curTask.task_id);
        var primary = D.Assignment.primaryOf(active);
        var primaryUser = primary && Q.Repo.users.find(primary.user_id);
        var oldC = D.Assignment.collaboratorOf(active);
        var nextC = null;
        if (p.collaboratorUserId) {
          nextC = Q.Assignments.assigneeOrFail(p.collaboratorUserId, 'collaboratorUserId');
          P.assertCollaboratorInScope(ctx, primaryUser, nextC, 'collaboratorUserId');
          D.Assignment.assertCollaboratorDiffers(primary, nextC.user_id);
        }
        if (oldC && (!nextC || oldC.user_id !== nextC.user_id)) Q.Assignments.deactivate(oldC);
        if (nextC && (!oldC || oldC.user_id !== nextC.user_id)) Q.Assignments.addAssignment(ctx, curTask, nextC, 'collaborator');
      }
    }
    return { update: Q.Presenters.updates([Q.Repo.updates.find(upd.update_id)])[0], task: Q.Presenters.tasks(ctx, [Q.Repo.tasks.find(upd.task_id)])[0], replayed: false };
  };

  /** Hàng đợi duyệt: báo cáo đang chờ, cũ nhất trước. */
  G.pending = function (ctx, p) {
    P.require(ctx, 'progress.review');
    var list = Q.Repo.updates.pending();
    if (P.isUnitScoped(ctx)) {
      var unitTasks = P.unitTaskIds(ctx);
      list = list.filter(function (u) { return !!unitTasks[u.task_id]; });
    }
    var tasks = {};
    Q.Repo.tasks.all().forEach(function (t) { tasks[t.task_id] = t; });
    var items = Q.Presenters.updates(U.sortBy(list, function (u) { return u.submitted_at + u.update_id; }, 'asc')).map(function (d) {
      var t = tasks[d.taskId];
      var tdto = t ? Q.Presenters.tasks(ctx, [t])[0] : null;
      d.task = tdto ? {
        taskId: tdto.taskId, taskCode: tdto.taskCode, title: tdto.title, dueAt: tdto.dueAt,
        primary: tdto.primary, collaborator: tdto.collaborator
      } : null;
      d.ownSubmission = ctx.role === 'Admin' ? false : (d.submittedBy.userId === ctx.user.user_id);
      return d;
    });
    return U.paginate(items, p);
  };
})(QLCV);

/* ---- 42_Svc_Customers.js ---- */
/**
 * Use case: khách hàng (R9, R17). Không có dư nợ, nhóm nợ hay thông tin tín dụng (R9, R13).
 * Trường "Người đại diện công ty" chỉ có ở khách hàng doanh nghiệp (R17). Xóa = lưu trữ (xóa mềm).
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, L = Q.Config.LIMITS, E = Q.Enums, D = Q.Domain;

  /** Kiểm tra và chuẩn hóa các trường khách hàng từ tham số. partial=true: chỉ các trường có mặt trong p. */
  function fields(p, partial) {
    var out = {};
    function has(k) { return p[k] !== undefined; }
    if (!partial || has('name')) out.name = U.str(p.name, { field: 'name', label: 'Tên khách hàng', required: true, max: L.name });
    if (!partial || has('type')) out.type = U.oneOf(p.type, E.customerType, { field: 'type', label: 'Loại khách hàng', required: true });
    if (!partial || has('phone')) out.phone = U.str(p.phone, { field: 'phone', label: 'Số điện thoại', required: true, max: L.phone, pattern: /^[0-9+\s().-]{8,20}$/ });
    if (has('email')) out.email = p.email ? U.email(p.email, { field: 'email' }) : '';
    if (has('taxCode')) out.tax_code = U.str(p.taxCode, { field: 'taxCode', label: 'Mã số thuế', max: 20, pattern: /^[0-9-]{10,20}$/ });
    if (has('orgUnit')) out.org_unit = U.str(p.orgUnit, { field: 'orgUnit', label: 'Đơn vị', max: L.org });
    if (!partial || has('status')) out.status = U.oneOf(p.status, E.customerStatus, { field: 'status', label: 'Nhóm khách hàng', def: 'new' });
    if (has('companyRepresentative')) out.company_representative = U.str(p.companyRepresentative, { field: 'companyRepresentative', label: 'Người đại diện', max: L.name });
    return out;
  }

  var C = Q.CustomerService = {};

  C.list = function (ctx, p) {
    P.require(ctx, 'customer.view');
    p = p || {};
    var archivedOnly = U.bool(p.archivedOnly);
    var includeArchived = U.bool(p.includeArchived);
    if (archivedOnly || includeArchived) P.require(ctx, 'data.restore');
    var rows = P.visibleCustomers(ctx);
    if (archivedOnly) {
      rows = rows.filter(function (c) { return !!c.archived_at; });
    } else if (!includeArchived) {
      rows = rows.filter(function (c) { return !c.archived_at; });
    }
    if (ctx.role === 'Admin' && p.orgUnit === '__EMPTY__') {
      rows = rows.filter(function (c) { return !c.org_unit; });
    } else if ((ctx.role === 'Admin' || ctx.role === 'BGD') && p.orgUnit) {
      rows = P.filterCustomersByUnit(rows, p.orgUnit);
    }
    if (p.assigneeUserId) {
      var targetUser = Q.Repo.users.find(p.assigneeUserId);
      if (!targetUser || (P.isUnitScoped(ctx) && !P.sameUnit(targetUser.org_unit, ctx.user.org_unit))) {
        rows = [];
      } else {
        var theirTaskIds = P.assignedTaskIds(p.assigneeUserId);
        var custIdsForUser = {};
        Q.Repo.tasks.all().forEach(function (t) {
          if (!t.archived_at && theirTaskIds[t.task_id]) custIdsForUser[t.customer_id] = true;
        });
        rows = rows.filter(function (c) { return !!custIdsForUser[c.customer_id]; });
      }
    }
    if (p.type) rows = rows.filter(function (c) { return c.type === p.type; });
    if (p.status) rows = rows.filter(function (c) { return c.status === p.status; });
    if (p.q) {
      var q = U.norm(String(p.q).slice(0, 100));
      rows = rows.filter(function (c) { return U.norm(c.name + ' ' + c.customer_code + ' ' + c.phone).indexOf(q) >= 0; });
    }
    rows = U.sortBy(rows, function (c) { return U.norm(c.name); }, 'asc');
    var page = U.paginate(rows, p);
    page.items = page.items.map(function (c) {
      var dto = Q.Presenters.customer(c);
      if (archivedOnly) {
        dto.archivedTaskCount = Q.Repo.tasks.byCustomer(c.customer_id).filter(function (t) { return !!t.archived_at; }).length;
      }
      return dto;
    });
    return page;
  };

  C.get = function (ctx, p) {
    P.require(ctx, 'customer.view');
    var c = P.customerOrFail(ctx, p && p.customerId);
    var tasks = P.visibleTasks(ctx).filter(function (t) { return t.customer_id === c.customer_id && !t.archived_at; });
    return { customer: Q.Presenters.customer(c), tasks: Q.Presenters.tasks(ctx, tasks) };
  };

  C.create = function (ctx, p, meta) {
    P.require(ctx, 'customer.maintain');
    var key = 'evt-customer.create-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) return { customer: Q.Presenters.customer(Q.Repo.customers.find(dup.entity_id)), replayed: true };

    var f = fields(p, false);
    D.Customer.assertRepresentativeAllowed(f.type, f.company_representative);
    D.Customer.assertTaxCodeAllowed(f.type, f.tax_code);
    if (ctx.role !== 'Admin' && ctx.role !== 'BGD') f.org_unit = ctx.user.org_unit || '';
    var id = Q.Repo.customers.nextId(), code;
    if (p.customerCode) {
      code = U.str(p.customerCode, { field: 'customerCode', label: 'Mã khách hàng', max: 30, pattern: /^[A-Za-z0-9_-]{3,30}$/ });
    } else {
      code = D.Codes.customerCodeFor(id);
    }
    if (Q.Repo.customers.byCode(code).length) U.invalid('customerCode', 'Mã khách hàng đã tồn tại.');
    var now = U.isoNow();
    var c = Q.Repo.customers.insert({
      customer_id: id, customer_code: code, name: f.name, type: f.type, phone: f.phone, status: f.status,
      created_at: now, updated_at: now, company_representative: f.company_representative || '', archived_at: '',
      email: f.email || '', tax_code: f.tax_code || '', org_unit: f.org_unit || ''
    });
    Q.Audit.log(ctx, 'customer.create', 'Customer', c.customer_id, key);
    return { customer: Q.Presenters.customer(c), replayed: false };
  };

  C.update = function (ctx, p, meta) {
    P.require(ctx, 'customer.maintain');
    var c = P.customerOrFail(ctx, p.customerId);
    if (c.archived_at) U.fail('CONFLICT', 'Khách hàng đã được lưu trữ.');
    if (p.expectedUpdatedAt && String(p.expectedUpdatedAt) !== String(c.updated_at)) {
      U.fail('CONFLICT', 'Thông tin khách hàng vừa được người khác cập nhật. Vui lòng tải lại.', { current: Q.Presenters.customer(c) });
    }
    var f = fields(p, true);
    var type = f.type || c.type;
    if (type === 'personal') {
      D.Customer.assertRepresentativeAllowed(type, f.company_representative);
      D.Customer.assertTaxCodeAllowed(type, f.tax_code);
      if (f.type === 'personal') { f.company_representative = ''; f.tax_code = ''; }   // đổi sang cá nhân thì xóa trường doanh nghiệp
    }
    if (ctx.role !== 'Admin' && ctx.role !== 'BGD') delete f.org_unit;
    if (!Object.keys(f).length) U.invalid(null, 'Không có thay đổi nào để lưu.');
    f.updated_at = U.isoNow();
    var up = Q.Repo.customers.update(c.customer_id, f);
    Q.Audit.log(ctx, 'customer.update', 'Customer', c.customer_id, 'evt-customer.update-' + meta.requestId);
    return { customer: Q.Presenters.customer(up) };
  };

  /** Lưu trữ khách hàng: mặc định chặn khi còn công việc mở trừ khi truyền archiveTasks=true. */
  C.archive = function (ctx, p, meta) {
    P.require(ctx, 'customer.delete');
    var c = Q.Repo.customers.find(p.customerId);
    if (!c) U.fail('NOT_FOUND', 'Không tìm thấy khách hàng.');
    var open = Q.Repo.tasks.byCustomer(c.customer_id).filter(function (t) { return D.Task.isOpen(t); });
    var archive = p.archived === undefined ? true : U.bool(p.archived);
    var archiveTasks = U.bool(p.archiveTasks);
    if (archive && open.length && !archiveTasks) U.fail('CONFLICT', 'Khách hàng còn ' + open.length + ' công việc chưa hoàn thành, không thể lưu trữ.');
    if (archive === !!c.archived_at && !(archive && archiveTasks && open.length)) return { customer: Q.Presenters.customer(c) };
    var now = U.isoNow(), archivedTaskCount = 0;
    if (archive && archiveTasks && open.length) {
      open.forEach(function (t) { P.assertCanWriteTask(ctx, t.task_id); });
      open.forEach(function (t) {
        Q.Repo.tasks.update(t.task_id, { archived_at: now, updated_at: now });
        Q.Audit.log(ctx, 'task.archive', 'Task', t.task_id, 'evt-customer.archive-task-' + t.task_id + '-' + meta.requestId);
      });
      archivedTaskCount = open.length;
    }
    var up = archive === !!c.archived_at ? c : Q.Repo.customers.update(c.customer_id, { archived_at: archive ? now : '', updated_at: now });
    if (archive !== !!c.archived_at) {
      Q.Audit.log(ctx, archive ? 'customer.archive' : 'customer.restore', 'Customer', c.customer_id, 'evt-customer.archive-' + meta.requestId);
    }
    var out = { customer: Q.Presenters.customer(up) };
    if (archivedTaskCount > 0) out.archivedTaskCount = archivedTaskCount;
    return out;
  };

  /** Kiểm tra trước các công việc lưu trữ đi kèm khi khôi phục khách hàng. */
  function inspectCustomerRestore(c, targetUnit) {
    var archivedTasks = Q.Repo.tasks.byCustomer(c.customer_id).filter(function (t) { return !!t.archived_at; });
    var openCount = 0, completedCount = 0, invalidTasks = [];
    archivedTasks.forEach(function (t) {
      if (t.status !== 'completed') {
        openCount++;
        var active = Q.Assignments.activeOf(t.task_id);
        var primary = D.Assignment.primaryOf(active);
        var primaryUser = primary ? Q.Repo.users.find(primary.user_id) : null;
        var reason = '';
        if (!primaryUser) reason = 'missing_primary';
        else if (primaryUser.status !== 'active') reason = 'inactive_primary';
        else if (targetUnit && !P.sameUnit(primaryUser.org_unit, targetUnit)) reason = 'cross_unit_primary';
        if (reason) {
          invalidTasks.push({
            taskId: t.task_id,
            taskCode: t.task_code,
            title: t.title,
            reason: reason,
            primaryUserId: primaryUser ? primaryUser.user_id : '',
            primaryName: primaryUser ? primaryUser.full_name : ''
          });
        }
      } else {
        completedCount++;
      }
    });
    return { archivedTasks: archivedTasks, openCount: openCount, completedCount: completedCount, invalidTasks: invalidTasks };
  }

  /** Xem trước số công việc lưu trữ và danh sách việc mở cần giao lại CBTD trước khi khôi phục khách hàng. */
  C.restorePreview = function (ctx, p) {
    P.require(ctx, 'data.restore');
    var c = P.customerOrFail(ctx, p && p.customerId);
    var targetUnit = P.isUnitScoped(ctx) ? (c.org_unit || ctx.user.org_unit || '') : (c.org_unit || '');
    var info = inspectCustomerRestore(c, targetUnit);
    return {
      customerId: c.customer_id,
      orgUnit: c.org_unit || '',
      openCount: info.openCount,
      completedCount: info.completedCount,
      invalidTasks: info.invalidTasks
    };
  };

  /** Khôi phục khách hàng đã lưu trữ kèm toàn bộ công việc lưu trữ (Tasks trước, Customers sau cùng). */
  C.restore = function (ctx, p, meta) {
    P.require(ctx, 'data.restore');
    var c = P.customerOrFail(ctx, p && p.customerId);
    var key = 'evt-customer.restore-' + meta.requestId;
    if (Q.Audit.has(key)) return { customer: Q.Presenters.customer(c), replayed: true };
    if (!c.archived_at) return { customer: Q.Presenters.customer(c), restoredTaskCount: 0 };

    var nextOrgUnit = '';
    if (p.orgUnit !== undefined && p.orgUnit !== '') {
      if (ctx.role !== 'Admin') U.fail('FORBIDDEN', 'Chỉ Admin mới được gắn đơn vị khi khôi phục khách hàng.');
      if (c.org_unit) U.invalid('orgUnit', 'Khách hàng đã có đơn vị.');
      nextOrgUnit = U.oneOf(p.orgUnit, E.orgUnits, { field: 'orgUnit', label: 'Đơn vị', required: true });
    }
    var targetUnit = P.isUnitScoped(ctx) ? (c.org_unit || ctx.user.org_unit || '') : (nextOrgUnit || c.org_unit || '');
    var info = inspectCustomerRestore(c, targetUnit);
    // Khôi phục khách hàng cũng khôi phục (và có thể giao lại) công việc nên áp cùng quyền ghi.
    info.archivedTasks.forEach(function (t) { P.assertCanWriteTask(ctx, t.task_id); });

    var fallbackUser = null;
    if (info.invalidTasks.length > 0) {
      if (!p.fallbackPrimaryUserId) {
        U.invalid('fallbackPrimaryUserId', 'Vui lòng chọn CBTD phụ trách thay thế cho các công việc đang mở.');
      }
      fallbackUser = Q.Assignments.assigneeOrFail(p.fallbackPrimaryUserId, 'fallbackPrimaryUserId');
      if (targetUnit && !P.sameUnit(fallbackUser.org_unit, targetUnit)) {
        U.invalid('fallbackPrimaryUserId', 'CBTD thay thế phải thuộc đơn vị ' + targetUnit + '.');
      }
    }

    var invalidMap = {};
    info.invalidTasks.forEach(function (it) { invalidMap[it.taskId] = true; });
    var now = U.isoNow(), restoredTaskCount = 0;

    info.archivedTasks.forEach(function (t) {
      var active = Q.Assignments.activeOf(t.task_id);
      if (invalidMap[t.task_id] && fallbackUser) {
        active.forEach(function (a) {
          if (a.assignment_role === 'primary' || a.user_id === fallbackUser.user_id) Q.Assignments.deactivate(a);
        });
        Q.Assignments.addAssignment(ctx, t, fallbackUser, 'primary');
        Q.Audit.log(ctx, 'task.transfer', 'Task', t.task_id, 'evt-customer.restore-transfer-' + t.task_id + '-' + meta.requestId);
        active = Q.Assignments.activeOf(t.task_id);
      }
      var col = D.Assignment.collaboratorOf(active);
      if (col) {
        var colUser = Q.Repo.users.find(col.user_id);
        if (!colUser || colUser.status !== 'active' || (targetUnit && !P.sameUnit(colUser.org_unit, targetUnit))) {
          Q.Assignments.deactivate(col);
        }
      }
      Q.Repo.tasks.update(t.task_id, { archived_at: '', updated_at: now });
      Q.Audit.log(ctx, 'task.restore', 'Task', t.task_id, 'evt-customer.restore-task-' + t.task_id + '-' + meta.requestId);
      restoredTaskCount++;
    });

    var custPatch = { archived_at: '', updated_at: now };
    if (nextOrgUnit) custPatch.org_unit = nextOrgUnit;
    var up = Q.Repo.customers.update(c.customer_id, custPatch);
    Q.Audit.log(ctx, 'customer.restore', 'Customer', c.customer_id, key);
    return { customer: Q.Presenters.customer(up), restoredTaskCount: restoredTaskCount };
  };

  /** Bổ sung nhanh SĐT / Email / MST từ màn hình Chi tiết công việc khi KH đang dùng SĐT mặc định 0000000000. */
  C.quickUpdateContact = function (ctx, p, meta) {
    var c = P.customerOrFail(ctx, p && p.customerId);
    if (c.archived_at) U.fail('CONFLICT', 'Khách hàng đã được lưu trữ.');
    var canMaintain = P.has(ctx, 'customer.maintain');
    if (!canMaintain) {
      if (String(c.phone || '') !== '0000000000') {
        U.fail('FORBIDDEN', 'Chỉ KSV/Admin mới được sửa khách hàng đã có số điện thoại thật.');
      }
      var theirTaskIds = P.assignedTaskIds(ctx.user.user_id);
      var hasOpen = Q.Repo.tasks.byCustomer(c.customer_id).some(function (t) { return D.Task.isOpen(t) && !!theirTaskIds[t.task_id]; });
      if (!hasOpen) U.fail('FORBIDDEN', 'Bạn không phụ trách công việc nào đang mở của khách hàng này.');
    }
    var patch = {};
    patch.phone = U.str(p.phone, { field: 'phone', label: 'Số điện thoại', required: true, max: L.phone, pattern: /^[0-9+\s().-]{8,20}$/ });
    if (p.email !== undefined) patch.email = p.email ? U.email(p.email, { field: 'email' }) : '';
    if (p.taxCode !== undefined) {
      var tax = U.str(p.taxCode, { field: 'taxCode', label: 'Mã số thuế', max: 20, pattern: /^[0-9-]{10,20}$/ });
      D.Customer.assertTaxCodeAllowed(c.type, tax);
      patch.tax_code = tax;
    }
    patch.updated_at = U.isoNow();
    var up = Q.Repo.customers.update(c.customer_id, patch);
    Q.Audit.log(ctx, 'customer.quickUpdateContact', 'Customer', c.customer_id, 'evt-customer.quickUpdateContact-' + meta.requestId);
    return { customer: Q.Presenters.customer(up) };
  };
})(QLCV);

/* ---- 43_Svc_Users.js ---- */
/**
 * Use case: quản lý người dùng (R12, R16). Xóa người dùng KHÔNG được phép (giữ lịch sử); chỉ vô hiệu hóa.
 * Chống tự khóa và luôn giữ ít nhất một Admin hoạt động nằm ở Q.Domain.User.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, L = Q.Config.LIMITS, E = Q.Enums, D = Q.Domain;

  function roleMap() { var m = {}; Q.Repo.roles.all().forEach(function (r) { m[r.role_id] = r; }); return m; }
  function activeAdmins() {
    return Q.Repo.users.byRole(Q.Repo.roles.idByCode('Admin')).filter(function (u) { return u.status === 'active'; });
  }

  /** Đếm người dùng hoạt động theo vai trò trên TOÀN BỘ bảng (không phụ thuộc trang đang xem). */
  function userCounts(users, roles) {
    var c = { active: 0, byRole: {} };
    users.forEach(function (u) {
      if (u.status !== 'active') return;
      c.active++;
      var r = roles[u.role_id];
      if (r) c.byRole[r.code] = (c.byRole[r.code] || 0) + 1;
    });
    return c;
  }

  var Users = Q.UserService = {};

  Users.list = function (ctx, p) {
    P.require(ctx, 'user.manage');
    p = p || {};
    var roles = roleMap(), rows = Q.Repo.users.all();
    if (p.status) rows = rows.filter(function (u) { return u.status === p.status; });
    if (p.roleCode) rows = rows.filter(function (u) { return roles[u.role_id] && roles[u.role_id].code === p.roleCode; });
    if (p.q) { var q = U.norm(String(p.q).slice(0, 100)); rows = rows.filter(function (u) { return U.norm(u.full_name + ' ' + u.email + ' ' + u.employee_code).indexOf(q) >= 0; }); }
    rows = U.sortBy(rows, function (u) { return u.user_id; }, 'asc');
    var page = U.paginate(rows, p);
    page.items = page.items.map(function (u) { return Q.Presenters.user(u, roles); });
    page.roles = Object.keys(roles).map(function (k) { return { roleId: roles[k].role_id, code: roles[k].code, name: roles[k].name }; });
    page.orgUnits = Q.Enums.orgUnits.slice();
    page.counts = userCounts(Q.Repo.users.all(), roles);
    return page;
  };

  /** Danh sách chọn người thực hiện: BGD/Admin thấy toàn bộ KSV+CBTD; KSV thấy KSV+CBTD cùng phòng (+ Thẩm Định khi chọn phối hợp); CBTD chỉ thấy chính mình (hoặc cùng phòng khi mode='filter' trên Dashboard). */
  Users.options = function (ctx, p) {
    p = p || {};
    var cbtdId = Q.Repo.roles.idByCode('CBTD'), ksvId = Q.Repo.roles.idByCode('KSV');
    var isFilter = p.mode === 'filter';
    var isCollab = p.mode === 'collaborator';
    if (!isFilter && !P.isScoped(ctx) && !(P.has(ctx, 'task.create') || P.has(ctx, 'task.transfer') || P.has(ctx, 'task.update') || P.has(ctx, 'progress.review'))) {
      U.fail('FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
    }
    if (P.isScoped(ctx) && !isCollab && !isFilter) {
      return { items: [{ userId: ctx.user.user_id, fullName: ctx.user.full_name, orgUnit: ctx.user.org_unit, employeeCode: ctx.user.employee_code, roleCode: 'CBTD' }] };
    }
    var roles = roleMap();
    var allAssignees = Q.Repo.users.byRole(cbtdId).concat(Q.Repo.users.byRole(ksvId)).filter(function (u) { return u.status === 'active'; });
    var unitScoped = P.isUnitScoped(ctx) || P.isScoped(ctx);
    var baseUnit = unitScoped ? ctx.user.org_unit : (p.unit || '');
    if (!baseUnit && p.primaryUserId) {
      var pu = Q.Repo.users.find(p.primaryUserId);
      if (pu) baseUnit = pu.org_unit;
    }
    var list = allAssignees.filter(function (u) {
      if (isCollab) {
        if (P.sameUnit(u.org_unit, 'Thẩm Định')) return true;
        return baseUnit ? P.sameUnit(u.org_unit, baseUnit) : !unitScoped;
      }
      if (unitScoped) return P.sameUnit(u.org_unit, ctx.user.org_unit);
      return baseUnit ? P.sameUnit(u.org_unit, baseUnit) : true;
    });
    list = U.sortBy(list, function (u) { return u.org_unit + u.full_name; }, 'asc');
    return {
      items: list.map(function (u) {
        var r = roles[u.role_id];
        return { userId: u.user_id, fullName: u.full_name, orgUnit: u.org_unit, employeeCode: u.employee_code, roleCode: r ? r.code : '' };
      })
    };
  };

  Users.create = function (ctx, p, meta) {
    P.require(ctx, 'user.manage');
    var key = 'evt-user.create-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) return { user: Q.Presenters.user(Q.Repo.users.find(dup.entity_id), roleMap()), replayed: true };

    var email = U.email(p.email, { field: 'email' });
    var code = U.str(p.employeeCode, { field: 'employeeCode', label: 'Mã cán bộ', required: true, max: 30, pattern: /^[A-Za-z0-9_-]+$/ });
    var name = U.str(p.fullName, { field: 'fullName', label: 'Họ tên', required: true, max: L.name });
    var org = U.str(p.orgUnit, { field: 'orgUnit', label: 'Đơn vị', required: true, max: L.org });
    var phone = p.phone ? U.str(p.phone, { field: 'phone', label: 'Số điện thoại', max: L.phone, pattern: /^[0-9+\s().-]{8,20}$/ }) : '';
    var role = Q.Repo.roles.find(p.roleId);
    if (!role) U.invalid('roleId', 'Vai trò không hợp lệ.');
    if (Q.Repo.users.findBy('email', email).length) U.invalid('email', 'Email đã tồn tại.');
    if (Q.Repo.users.byEmployeeCode(code).length) U.invalid('employeeCode', 'Mã cán bộ đã tồn tại.');
    var now = U.isoNow();
    var u = Q.Repo.users.insert({
      user_id: Q.Repo.users.nextId(), email: email, employee_code: code, full_name: name, role_id: role.role_id,
      org_unit: org, status: 'active', created_at: now, updated_at: now, unread_notifications: 0, phone: phone
    });
    Q.Audit.log(ctx, 'user.create', 'User', u.user_id, key);
    if (Q.MailService && Q.MailService.enqueueWelcome) {
      Q.MailService.enqueueWelcome(ctx, u, role);
    }
    return { user: Q.Presenters.user(u, roleMap()), replayed: false };
  };

  Users.update = function (ctx, p, meta) {
    P.require(ctx, 'user.manage');
    var u = Q.Repo.users.find(p.userId);
    if (!u) U.fail('NOT_FOUND', 'Không tìm thấy người dùng.');
    var patch = {};
    if (p.fullName !== undefined) patch.full_name = U.str(p.fullName, { field: 'fullName', label: 'Họ tên', required: true, max: L.name });
    if (p.orgUnit !== undefined) patch.org_unit = U.str(p.orgUnit, { field: 'orgUnit', label: 'Đơn vị', required: true, max: L.org });
    if (p.employeeCode !== undefined) {
      patch.employee_code = U.str(p.employeeCode, { field: 'employeeCode', label: 'Mã cán bộ', required: true, max: 30, pattern: /^[A-Za-z0-9_-]+$/ });
      var same = Q.Repo.users.findBy('employee_code', patch.employee_code).filter(function (x) { return x.user_id !== u.user_id; });
      if (same.length) U.invalid('employeeCode', 'Mã cán bộ đã tồn tại.');
    }
    if (p.roleId !== undefined) { if (!Q.Repo.roles.find(p.roleId)) U.invalid('roleId', 'Vai trò không hợp lệ.'); patch.role_id = p.roleId; }
    if (p.phone !== undefined) patch.phone = p.phone ? U.str(p.phone, { field: 'phone', label: 'Số điện thoại', max: L.phone, pattern: /^[0-9+\s().-]{8,20}$/ }) : '';
    if (p.status !== undefined) patch.status = U.oneOf(p.status, E.userStatus, { field: 'status', label: 'Trạng thái', required: true });
    if (!Object.keys(patch).length) U.invalid(null, 'Không có thay đổi nào để lưu.');

    D.User.assertKeepsAnAdmin(ctx.user.user_id, u, Q.Repo.roles.idByCode('Admin'), patch, function () { return activeAdmins().length; });
    D.User.assertNotSelfDeactivate(ctx.user.user_id, u.user_id, patch);

    patch.updated_at = U.isoNow();
    var wasInactive = u.status !== 'active';
    var up = Q.Repo.users.update(u.user_id, patch);
    Q.UserCache.put(up);   // ghi xuyên: đổi trạng thái/vai trò có hiệu lực ngay ở request kế tiếp
    Q.Audit.log(ctx, 'user.update', 'User', u.user_id, 'evt-user.update-' + meta.requestId);
    if (wasInactive && up.status === 'active') {
      Q.Audit.log(ctx, 'user.unlock', 'User', u.user_id, 'evt-user.unlock-' + meta.requestId);
    }
    return { user: Q.Presenters.user(up, roleMap()) };
  };
})(QLCV);

/* ---- 44_Svc_Dashboard.js ---- */
/**
 * Use case: bảng điều khiển (R10, R15) và thông tin phiên làm việc (auth.me).
 * Mọi số liệu tính động trên đúng tập bản ghi người dùng được phép xem (R3) – không có bảng tổng hợp tĩnh.
 * Không có số liệu tín dụng (dư nợ, nhóm nợ). Thông báo nằm ở 45_Svc_Notifications.js.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, D = Q.Domain;

  /** Số chưa đọc lấy từ dòng Users của người gọi (26_Derived.js), không đọc trọn Notifications. */
  function unreadCount(ctx) { return ctx.user.unread_notifications || 0; }

  var Dash = Q.DashboardService = {};

  /** Thông tin phiên: người dùng, vai trò, quyền, màn hình bắt đầu theo vai trò (R14). */
  Dash.me = function (ctx) {
    var start = ctx.role === 'CBTD' ? 'tasks' : ctx.role === 'KSV' ? 'reviews' : ctx.role === 'Admin' ? 'admin' : 'dashboard';
    var lockedActions = {};
    if (Q.Env.runtime === 'gas' && Q.Config && Q.Config.LOCKED_ACTIONS) {
      Object.keys(Q.Config.LOCKED_ACTIONS).forEach(function (k) {
        if (Q.Config.LOCKED_ACTIONS[k]) lockedActions[k] = true;
      });
    }
    return {
      user: { userId: ctx.user.user_id, email: ctx.user.email, fullName: ctx.user.full_name,
        employeeCode: ctx.user.employee_code, orgUnit: ctx.user.org_unit,
        emailOptOut: String(ctx.user.email_optout || '').toUpperCase() === 'Y' },
      role: { code: ctx.role, name: ctx.roleName },
      permissions: Object.keys(ctx.perms).sort(),
      lockedActions: lockedActions,
      isDirector: ctx.isDirector,
      startView: start,
      unreadNotifications: unreadCount(ctx),
      today: U.today(), serverTime: U.isoNow(), version: Q.Config.VERSION, buildId: Q.Config.BUILD_ID
    };
  };

  function dashboardTasksFor(ctx, orgUnit, assigneeUserId) {
    var unit = (ctx.role === 'KSV' || ctx.role === 'CBTD') ? (ctx.user.org_unit || '') : (orgUnit || '');
    if ((ctx.role === 'KSV' || ctx.role === 'CBTD') && !unit) {
      return { tasks: [], selectedOrgUnit: '', selectedAssigneeUserId: '' };
    }
    var tasks = Q.Repo.tasks.all().filter(function (t) { return !t.archived_at; });
    if (unit) {
      var unitIds = P.taskIdsForUnit(unit);
      tasks = tasks.filter(function (t) { return !!unitIds[t.task_id]; });
    }
    var selectedAssignee = '';
    if (assigneeUserId) {
      var targetUser = Q.Repo.users.find(assigneeUserId);
      if (!targetUser || (unit && !P.sameUnit(targetUser.org_unit, unit))) {
        tasks = [];
      } else {
        var theirIds = P.assignedTaskIds(assigneeUserId);
        tasks = tasks.filter(function (t) { return !!theirIds[t.task_id]; });
        selectedAssignee = assigneeUserId;
      }
    }
    return { tasks: tasks, selectedOrgUnit: unit, selectedAssigneeUserId: selectedAssignee };
  }

  /** Số liệu chung trên phạm vi đơn vị (Admin/BGD lọc theo đơn vị hoặc xem tất cả; KSV & CBTD xem tương đương theo đơn vị mình). */
  Dash.get = function (ctx, p) {
    P.require(ctx, 'dashboard.view');
    p = p || {};
    var today = U.today();
    var scoped = dashboardTasksFor(ctx, p.orgUnit, p.assigneeUserId);
    var tasks = scoped.tasks;
    var open = tasks.filter(function (t) { return t.status !== 'completed'; });
    function n(status) { return tasks.filter(function (t) { return t.status === status; }).length; }
    var overdue = open.filter(function (t) { return t.due_at < today; });   // hạn = hôm nay chưa tính quá hạn
    var custIds = {};
    tasks.forEach(function (t) { custIds[t.customer_id] = true; });
    var customerCount = (scoped.selectedOrgUnit || p.assigneeUserId)
      ? Q.Repo.customers.all().filter(function (c) { return !c.archived_at && custIds[c.customer_id]; }).length
      : Q.Repo.customers.all().filter(function (c) { return !c.archived_at; }).length;
    var kpis = {
      inProgress: n('in_progress'), notStarted: n('not_started'), completed: n('completed'),
      overdue: overdue.length, total: tasks.length,
      dueToday: open.filter(function (t) { return t.due_at === today; }).length,
      completionRate: tasks.length ? Math.round(n('completed') * 100 / tasks.length) : 0,
      customers: customerCount
    };
    var out = {
      kpis: kpis, today: today,
      orgUnits: Q.Enums.orgUnits.slice(),
      selectedOrgUnit: scoped.selectedOrgUnit,
      byStatus: [
        { status: 'not_started', count: kpis.notStarted }, { status: 'in_progress', count: kpis.inProgress },
        { status: 'completed', count: kpis.completed }]
    };

    var unitIds = scoped.selectedOrgUnit ? P.taskIdsForUnit(scoped.selectedOrgUnit) : null;
    if (P.has(ctx, 'progress.review')) {
      kpis.pendingReviews = tasks.reduce(function (s, t) { return s + (t.pending_updates || 0); }, 0);
    }
    var rows = {};
    Q.Repo.assignments.all().forEach(function (a) {
      if (!a.active || a.assignment_role !== 'primary') return;
      if (unitIds && !unitIds[a.task_id]) return;
      if (p.assigneeUserId && a.user_id !== p.assigneeUserId) return;
      var t = Q.Repo.tasks.find(a.task_id), u = Q.Repo.users.find(a.user_id);
      if (!t) return;
      var archived = !!t.archived_at;
      if (!archived && t.status === 'completed') return;
      var r = rows[a.user_id] = rows[a.user_id] || { userId: a.user_id, name: u ? u.full_name : a.user_id, open: 0, overdue: 0, archived: 0 };
      if (archived) {
        r.archived++;
      } else {
        r.open++;
        if (t.due_at < today) r.overdue++;
      }
    });
    out.byAssignee = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return (b.open - a.open) || (b.archived - a.archived); });
    var soon = U.sortBy(open, function (t) { return t.due_at + t.task_code; }, 'asc').slice(0, 5);
    out.upcoming = Q.Presenters.tasks(ctx, soon);
    return out;
  };

  /** R15 – công việc ưu tiên cho Giám đốc: (ưu tiên cao HOẶC quá hạn) VÀ chưa hoàn thành. */
  Dash.director = function (ctx, p) {
    P.require(ctx, 'dashboard.view_director');
    p = p || {};
    var today = U.today();
    var scoped = dashboardTasksFor(ctx, p.orgUnit, p.assigneeUserId);
    var rows = scoped.tasks.filter(function (t) {
      return D.Task.isOpen(t) && (t.priority === 'high' || D.Task.isLate(t, today));
    });
    rows = U.sortBy(rows, function (t) { return (t.due_at < today ? '0' : '1') + t.due_at + t.task_code; }, 'asc');
    var dtos = Q.Presenters.tasks(ctx, rows);
    return {
      today: today, total: dtos.length,
      highOpen: dtos.filter(function (d) { return d.priority === 'high'; }).length,
      overdue: dtos.filter(function (d) { return d.overdue; }).length,
      items: dtos
    };
  };

  /**
   * Tổng quan trong MỘT request: số liệu chung, và phần của Giám đốc nếu người dùng có quyền.
   * Thay cho hai lời gọi dashboard.get + dashboard.director (mỗi lời gọi phải xác thực và nạp lại dữ liệu).
   */
  Dash.overview = function (ctx, p) {
    return {
      dashboard: Dash.get(ctx, p),
      director: P.has(ctx, 'dashboard.view_director') ? Dash.director(ctx, p) : null
    };
  };

  /**
   * Khởi động ứng dụng trong MỘT request duy nhất (QLCV-05):
   * trả về hồ sơ phiên (me) + dữ liệu của màn hình mặc định theo vai trò (giảm 3 request -> 1 request).
   */
  Dash.bootstrap = function (ctx) {
    var me = Dash.me(ctx), initial = {};
    if (me.startView === 'tasks' && P.has(ctx, 'task.view')) {
      initial.tasks = Q.TaskService.list(ctx, { page: 1, pageSize: 20 });
    } else if (me.startView === 'reviews' && P.has(ctx, 'progress.review')) {
      initial.reviews = Q.ProgressService.pending(ctx, { page: 1, pageSize: 20 });
    } else if (me.startView === 'dashboard' && P.has(ctx, 'dashboard.view')) {
      initial.overview = Dash.overview(ctx);
    } else if (me.startView === 'admin' && P.has(ctx, 'user.manage')) {
      initial.adminUsers = Q.UserService.list(ctx, { pageSize: 1 });
    }
    return { me: me, initial: initial };
  };

  var SNAPSHOT_TABLES = ['Tasks', 'Customers', 'TaskAssignees', 'Users'];
  function readDataVer() {
    var drv = Q.SheetDriver || Q.MemoryDriver;
    return (drv && drv.versions) ? drv.versions(SNAPSHOT_TABLES) : '0|0|0|0';
  }
  Q._metaProvider = function () { return { dataVer: readDataVer() }; };

  /**
   * Snapshot gọn cho Working Set phía trình duyệt (KSV / BGD / Admin):
   * - Chỉ trả bản ghi Active trong phạm vi quyền (R3), bỏ description để giữ payload nhẹ.
   * - Kèm archivedByAssignee[orgUnit][userId] để tính cột Lưu trữ trên Tổng quan khớp 100% Dash.get.
   */
  Dash.snapshot = function (ctx) {
    if (!P.has(ctx, 'task.view') && !P.has(ctx, 'customer.view') && !P.has(ctx, 'dashboard.view')) {
      P.require(ctx, 'dashboard.view');
    }
    var dataVer = readDataVer();
    var today = U.today();
    var maxTasks = (Q.Config && Q.Config.SNAPSHOT_MAX_TASKS) || 2500;
    var visibleTasks = P.has(ctx, 'task.view') ? P.visibleTasks(ctx) : [];
    var activeTasks = [], archivedTasks = [];
    visibleTasks.forEach(function (t) {
      if (t.archived_at) archivedTasks.push(t); else activeTasks.push(t);
    });
    if (activeTasks.length > maxTasks) {
      return { truncated: true, dataVer: dataVer, today: today };
    }

    var referencedUsers = {};
    var taskDtos = Q.Presenters.tasks(ctx, activeTasks).map(function (dto) {
      delete dto.description;
      var unitMap = {};
      Q.Repo.assignments.forTask(dto.taskId).forEach(function (a) {
        if (!a.active) return;
        referencedUsers[a.user_id] = true;
        var u = Q.Repo.users.find(a.user_id);
        if (u && u.org_unit) unitMap[u.org_unit] = true;
      });
      dto.orgUnits = Object.keys(unitMap);
      return dto;
    });

    var archivedByAssignee = {};
    archivedTasks.forEach(function (t) {
      Q.Repo.assignments.forTask(t.task_id).forEach(function (a) {
        if (!a.active || a.assignment_role !== 'primary') return;
        referencedUsers[a.user_id] = true;
        var u = Q.Repo.users.find(a.user_id);
        var ou = (u && u.org_unit) ? u.org_unit : '';
        if (!archivedByAssignee[ou]) archivedByAssignee[ou] = {};
        archivedByAssignee[ou][a.user_id] = (archivedByAssignee[ou][a.user_id] || 0) + 1;
      });
    });

    var visibleCustomers = P.has(ctx, 'customer.view') ? P.visibleCustomers(ctx) : [];
    var customerDtos = visibleCustomers.filter(function (c) { return !c.archived_at; }).map(function (c) {
      return {
        customerId: c.customer_id, customerCode: c.customer_code, name: c.name, type: c.type,
        phone: c.phone, email: c.email || '', taxCode: c.tax_code || '',
        orgUnit: c.org_unit || '', status: c.status,
        companyRepresentative: c.company_representative || '', updatedAt: c.updated_at
      };
    });

    var rolesById = {};
    Q.Repo.roles.all().forEach(function (r) { rolesById[r.role_id] = r.code; });
    var scopedUnit = P.isScoped(ctx) ? ctx.user.org_unit : '';
    var users = Q.Repo.users.all().filter(function (u) {
      if (referencedUsers[u.user_id]) return true;
      if (u.status !== 'active') return false;
      return !scopedUnit || P.sameUnit(u.org_unit, scopedUnit);
    }).map(function (u) {
      return {
        userId: u.user_id, fullName: u.full_name, employeeCode: u.employee_code || '',
        orgUnit: u.org_unit || '', roleCode: rolesById[u.role_id] || '', status: u.status
      };
    });

    return {
      truncated: false,
      dataVer: dataVer,
      today: today,
      isDirector: !!ctx.isDirector,
      orgUnits: Q.Enums.orgUnits.slice(),
      tasks: taskDtos,
      customers: customerDtos,
      archivedByAssignee: archivedByAssignee,
      users: users
    };
  };
})(QLCV);

/* ---- 45_Svc_Notifications.js ---- */
/**
 * Use case: thông báo trong ứng dụng (R11). Mỗi người chỉ thấy và đánh dấu được thông báo gửi đến chính mình.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy;

  /** Số chưa đọc lấy từ dòng Users của người gọi (26_Derived.js), không đọc trọn Notifications. */
  function unreadCount(ctx) { return ctx.user.unread_notifications || 0; }

  var N = Q.NotificationService = {};

  /** Xác định đường dẫn điều hướng từ loại sự kiện và bản ghi gốc (K-06). */
  function targetHashOf(r, canReview) {
    var id = r.source_record_id, ev = r.event_type;
    if (ev === 'task_completed' || ev === 'task_reminder') return '#/tasks/' + id;
    if (ev === 'unit_broadcast' || ev === 'support_request') return '#/notifications';
    if (ev === 'task_assigned') {
      var a = Q.Repo.assignments.find(id);
      return a ? '#/tasks/' + a.task_id : '#/tasks';
    }
    if (ev === 'progress_submitted') {
      if (canReview) return '#/reviews';
      var u0 = Q.Repo.updates.find(id);
      return u0 ? '#/tasks/' + u0.task_id : '#/tasks';
    }
    if (ev === 'progress_approved' || ev === 'progress_rejected') {
      var u = Q.Repo.updates.find(id);
      return u ? '#/tasks/' + u.task_id : '#/tasks';
    }
    return '#/tasks';
  }

  N.list = function (ctx, p) {
    P.require(ctx, 'notification.view');
    p = p || {};
    var canReview = P.has(ctx, 'progress.review');
    var rows = Q.Repo.notifications.forRecipient(ctx.user.user_id);
    if (U.bool(p.unreadOnly)) rows = rows.filter(function (r) { return !r.read_at; });
    rows = U.sortBy(rows, function (r) { return r.created_at + r.notification_id; }, 'desc');
    var page = U.paginate(rows, p);
    page.items = page.items.map(function (r) {
      return { notificationId: r.notification_id, eventType: r.event_type, sourceRecordId: r.source_record_id,
        targetHash: targetHashOf(r, canReview),
        message: r.message, createdAt: r.created_at, readAt: r.read_at || null };
    });
    page.unread = unreadCount(ctx);
    return page;
  };

  N.count = function (ctx) { P.require(ctx, 'notification.view'); return { unread: unreadCount(ctx) }; };

  N.markRead = function (ctx, p) {
    P.require(ctx, 'notification.view');
    var ids = Array.isArray(p.ids) ? p.ids.slice(0, 100) : [];
    var now = U.isoNow(), n = 0;
    ids.forEach(function (id) {
      var r = Q.Repo.notifications.find(id);
      // Chỉ chủ nhận mới đánh dấu được; id của người khác bị bỏ qua, không báo lỗi để không lộ sự tồn tại.
      if (r && r.recipient_user_id === ctx.user.user_id && !r.read_at) { Q.Repo.notifications.update(id, { read_at: now }); n++; }
    });
    return { updated: n, unread: n ? Q.Derived.onNotificationsRead(ctx.user.user_id, n) : unreadCount(ctx) };
  };

  N.markAllRead = function (ctx) {
    P.require(ctx, 'notification.view');
    var now = U.isoNow(), n = 0;
    Q.Repo.notifications.forRecipient(ctx.user.user_id).forEach(function (r) {
      if (!r.read_at) { Q.Repo.notifications.update(r.notification_id, { read_at: now }); n++; }
    });
    Q.Derived.onNotificationsRead(ctx.user.user_id, n);
    return { updated: n, unread: 0 };
  };

  /** KSV/BGD/Admin gửi thông báo nhóm tới toàn bộ cán bộ đang hoạt động trong cùng đơn vị (hoặc đơn vị chọn đối với BGD/Admin). */
  N.broadcastUnit = function (ctx, p, meta) {
    if (['KSV', 'BGD', 'Admin'].indexOf(ctx.role) < 0) {
      U.fail('FORBIDDEN', 'Chỉ KSV, Ban Giám đốc hoặc Admin mới có quyền gửi thông báo nhóm.');
    }
    var key = 'evt-notification.broadcastUnit-' + meta.requestId;
    if (Q.Audit.has(key)) return { sent: 0, unit: '', replayed: true };

    var message = U.str(p && p.message, { field: 'message', label: 'Nội dung thông báo', required: true, max: 250 });
    var unit = (ctx.role === 'KSV' || !(p && p.orgUnit))
      ? String(ctx.user.org_unit || '').trim()
      : U.str(p.orgUnit, { field: 'orgUnit', label: 'Đơn vị', required: true, max: Q.Config.LIMITS.org });
    if (!unit) U.invalid('orgUnit', 'Tài khoản chưa được gán đơn vị để gửi thông báo nhóm.');

    var recipients = Q.Repo.users.all().filter(function (u) {
      return u.status === 'active' && u.user_id !== ctx.user.user_id && P.sameUnit(u.org_unit, unit);
    });
    if (!recipients.length) U.fail('CONFLICT', 'Không có cán bộ nào khác đang hoạt động trong đơn vị ' + unit + ' để nhận thông báo.');

    var fullMsg = '[Thông báo nhóm · ' + unit + '] ' + ctx.user.full_name + ': ' + message;
    var sent = 0;
    recipients.forEach(function (u) {
      if (Q.Notify.send(u.user_id, 'unit_broadcast', meta.requestId, fullMsg)) sent++;
    });
    Q.Audit.log(ctx, 'notification.broadcastUnit', 'Unit', unit, key);
    return { sent: sent, emailsQueued: 0, unit: unit, replayed: false };
  };

  /** Người dùng gửi thông báo hỗ trợ trực tiếp tới toàn bộ Admin đang hoạt động. */
  N.support = function (ctx, p, meta) {
    var key = 'evt-notification.support-' + meta.requestId;
    if (Q.Audit.has(key)) return { sent: 0, replayed: true };

    var message = U.str(p && p.message, { field: 'message', label: 'Nội dung cần hỗ trợ', required: true, max: 250 });
    var adminRoleId = Q.Repo.roles.idByCode('Admin');
    var admins = Q.Repo.users.byRole(adminRoleId).filter(function (u) { return u.status === 'active'; });
    if (!admins.length) U.fail('CONFLICT', 'Hiện chưa có quản trị viên đang hoạt động.');

    var fullMsg = '[Hỗ trợ · ' + ctx.role + ' · ' + (ctx.user.org_unit || '—') + '] ' + ctx.user.full_name + ': ' + message;
    var sent = 0;
    admins.forEach(function (a) {
      if (Q.Notify.send(a.user_id, 'support_request', meta.requestId, fullMsg)) sent++;
    });
    Q.Audit.log(ctx, 'notification.support', 'Support', ctx.user.user_id, key);
    return { sent: sent, replayed: false };
  };

  /**
   * Dọn thông báo cũ trực tiếp (không lưu Archive) & giới hạn theo người, rồi tính lại Users.unread_notifications.
   * - Đã đọc quá NOTIF_READ_DAYS (theo read_at) -> xóa.
   * - Chưa đọc quá NOTIF_UNREAD_DAYS (theo created_at) -> xóa.
   * - Mỗi user giữ tối đa NOTIF_MAX_PER_USER mới nhất, cộng chưa đọc tối đa NOTIF_MAX_UNREAD.
   */
  N.purge = function () {
    var nowMs = Q.Env.now().getTime();
    var readDays = (Q.Config && Q.Config.NOTIF_READ_DAYS) || 14;
    var unreadDays = (Q.Config && Q.Config.NOTIF_UNREAD_DAYS) || 60;
    var maxPerUser = (Q.Config && Q.Config.NOTIF_MAX_PER_USER) || 50;
    var maxUnread = (Q.Config && Q.Config.NOTIF_MAX_UNREAD) || 100;
    var readCut = new Date(nowMs - readDays * 86400000).toISOString();
    var unreadCut = new Date(nowMs - unreadDays * 86400000).toISOString();

    var all = Q.Repo.notifications.all();
    if (!all.length) return { removed: 0, kept: 0, total: 0 };

    var byUser = {};
    all.forEach(function (n) {
      if (n.read_at && String(n.read_at) < readCut) return;
      var ts = String(n.created_at || '');
      if (!n.read_at && ts && ts < unreadCut) return;
      var uid = n.recipient_user_id || '_';
      (byUser[uid] = byUser[uid] || []).push(n);
    });

    var kept = [];
    Object.keys(byUser).forEach(function (uid) {
      var list = byUser[uid].slice().sort(function (a, b) {
        var ka = String(a.created_at || '') + a.notification_id;
        var kb = String(b.created_at || '') + b.notification_id;
        return ka > kb ? -1 : ka < kb ? 1 : 0;
      });
      var unreadKept = 0, totalKept = 0;
      list.forEach(function (n) {
        if (!n.read_at) {
          if (unreadKept < maxUnread && (totalKept < maxPerUser || unreadKept < maxUnread)) {
            kept.push(n);
            unreadKept++;
            totalKept++;
          }
        } else if (totalKept < maxPerUser) {
          kept.push(n);
          totalKept++;
        }
      });
    });

    kept.sort(function (a, b) {
      var ka = String(a.created_at || '') + a.notification_id;
      var kb = String(b.created_at || '') + b.notification_id;
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    var removed = all.length - kept.length;
    if (removed > 0) {
      Q.Repo.notifications.replaceAll(kept.map(function (n) { return Object.assign({}, n); }));
      Q.Derived.recomputeAll();
    }
    return { removed: removed, kept: kept.length, total: all.length };
  };
})(QLCV);

/* ---- 46_Svc_Audit.js ---- */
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

/* ---- 47_Svc_Integrity.js ---- */
/**
 * Use case: kiểm tra toàn vẹn dữ liệu và vá hệ quả duyệt bị đứt (admin.reconcile).
 * Cùng bộ quy tắc với tools/appsheet/check-integrity.js. Chỉ quản trị viên (user.manage) được dùng.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy;

  var Integrity = Q.IntegrityService = {};

  /** Quét toàn bộ dữ liệu và trả về danh sách vấn đề (tối đa 200 dòng). */
  Integrity.check = function (ctx) {
    P.require(ctx, 'user.manage');
    var issues = [];
    function bad(t, id, msg) { issues.push({ table: t, id: id, message: msg }); }
    function all(t) { return Q.Repo.of(t).all(); }
    function find(t, id) { return Q.Repo.of(t).find(id); }

    Q.Schema.names.forEach(function (t) {
      var def = Q.Schema.tables[t];
      if (def.pk) {
        var seen = {};
        all(t).forEach(function (r) { if (seen[r[def.pk]]) bad(t, r[def.pk], 'Khóa chính trùng'); seen[r[def.pk]] = 1; });
      }
    });
    function uniq(t, col) {
      var seen = {};
      all(t).forEach(function (r) { var v = String(r[col]); if (seen[v]) bad(t, r[Q.Schema.tables[t].pk], col + ' trùng: ' + v); seen[v] = 1; });
    }
    uniq('Users', 'email'); uniq('Users', 'employee_code'); uniq('Customers', 'customer_code'); uniq('Tasks', 'task_code');
    uniq('Notifications', 'request_or_event_key'); uniq('AuditLogs', 'request_or_event_key');

    function ref(t, col, pt) {
      all(t).forEach(function (r) {
        var v = r[col];
        if (v && !find(pt, v)) bad(t, r[Q.Schema.tables[t].pk] || '-', col + ' trỏ tới ' + pt + ' không tồn tại: ' + v);
      });
    }
    ref('Users', 'role_id', 'Roles'); ref('Tasks', 'customer_id', 'Customers'); ref('Tasks', 'created_by_user_id', 'Users');
    ref('TaskAssignees', 'task_id', 'Tasks'); ref('TaskAssignees', 'user_id', 'Users');
    ref('TaskUpdates', 'task_id', 'Tasks'); ref('TaskUpdates', 'submitted_by_user_id', 'Users'); ref('TaskUpdates', 'reviewed_by_user_id', 'Users');
    ref('Notifications', 'recipient_user_id', 'Users'); ref('AuditLogs', 'actor_user_id', 'Users');

    all('Tasks').forEach(function (t) {
      var act = Q.Assignments.activeOf(t.task_id);
      var prim = act.filter(function (a) { return a.assignment_role === 'primary'; });
      var col = act.filter(function (a) { return a.assignment_role === 'collaborator'; });
      if (prim.length !== 1) bad('Tasks', t.task_id, 'Phải có đúng 1 người phụ trách chính đang hoạt động (hiện ' + prim.length + ')');
      if (col.length > 1) bad('Tasks', t.task_id, 'Có hơn 1 người phối hợp đang hoạt động');
      if (prim[0] && col[0] && prim[0].user_id === col[0].user_id) bad('Tasks', t.task_id, 'Người phụ trách chính trùng người phối hợp');
      if (t.status === 'completed' && !t.completed_at) bad('Tasks', t.task_id, 'Đã hoàn thành nhưng thiếu completed_at');
      if (t.status !== 'completed' && t.completed_at) bad('Tasks', t.task_id, 'Chưa hoàn thành nhưng có completed_at');
    });
    all('TaskUpdates').forEach(function (u) {
      if (u.progress_pct === null || u.progress_pct < 0 || u.progress_pct > 100) bad('TaskUpdates', u.update_id, 'Tiến độ ngoài 0–100');
      if (u.review_status !== 'pending' && (!u.reviewed_by_user_id || !u.reviewed_at)) bad('TaskUpdates', u.update_id, 'Đã duyệt/từ chối nhưng thiếu người duyệt hoặc thời điểm');
      if (u.review_status === 'pending' && u.reviewed_by_user_id) bad('TaskUpdates', u.update_id, 'Đang chờ duyệt nhưng đã có người duyệt');
      if (u.review_status === 'rejected' && !u.review_comment) bad('TaskUpdates', u.update_id, 'Từ chối nhưng thiếu lý do');
      var t = find('Tasks', u.task_id);
      if (t && u.review_status === 'approved' && u.progress_pct === 100 && t.status !== 'completed') {
        bad('TaskUpdates', u.update_id, 'Đã duyệt 100% nhưng công việc chưa hoàn thành (có thể sửa bằng admin.reconcile)');
      }
    });
    // Số liệu dẫn xuất (26_Derived.js) phải khớp nguồn; lệch thì sửa bằng admin.reconcile.
    var exp = Q.Derived.expected();
    all('Tasks').forEach(function (t) {
      var c = exp.tasks[t.task_id] || { approved: 0, pending: 0 };
      if (t.approved_progress !== c.approved) bad('Tasks', t.task_id, 'approved_progress lệch: ' + t.approved_progress + ' (đúng: ' + c.approved + ')');
      if (t.pending_updates !== c.pending) bad('Tasks', t.task_id, 'pending_updates lệch: ' + t.pending_updates + ' (đúng: ' + c.pending + ')');
    });
    all('Users').forEach(function (u) {
      var want = exp.users[u.user_id] || 0;
      if (u.unread_notifications !== want) bad('Users', u.user_id, 'unread_notifications lệch: ' + u.unread_notifications + ' (đúng: ' + want + ')');
    });
    var tableCounts = {}, warnings = [];
    var limit = (Q.Config && Q.Config.ROW_WARN_THRESHOLD) || 15000;
    Q.Schema.names.forEach(function (t) {
      var cnt = all(t).length;
      tableCounts[t] = cnt;
      if ((t === 'AuditLogs' || t === 'Notifications' || t === 'LoginLogs') && cnt >= limit) {
        warnings.push('Tab ' + t + ' có ' + cnt + ' dòng (ngưỡng ' + limit + '). Nên chạy archiveOldLogs() để lưu trữ dữ liệu cũ.');
      }
    });
    return { ok: issues.length === 0, issueCount: issues.length, issues: issues.slice(0, 200), tableCounts: tableCounts, warnings: warnings, checkedAt: U.isoNow() };
  };

  /** Vá các hệ quả duyệt bị đứt giữa chừng (an toàn, idempotent). */
  Integrity.reconcile = function (ctx) {
    P.require(ctx, 'user.manage');
    var fixed = [];
    Q.Repo.updates.all().forEach(function (u) {
      var t = Q.Repo.tasks.find(u.task_id);
      if (t && u.review_status === 'approved' && u.progress_pct === 100 && t.status !== 'completed') {
        Q.ProgressService._ensureReviewEffects(ctx, u);
        fixed.push(u.update_id);
      }
    });
    var derived = Q.Derived.recomputeAll();
    if (fixed.length || derived.tasks || derived.users) Q.Audit.log(ctx, 'admin.reconcile', 'System', 'reconcile', 'evt-reconcile-' + Q.Env.uuid());
    return { fixed: fixed };
  };
})(QLCV);

/* ---- 48_Svc_Maintenance.js ---- */
/**
 * Use case: bảo trì (R16): sao lưu thủ công và khôi phục.
 * Khôi phục bị khóa trên môi trường sản xuất cho tới khi hoàn tất kiểm thử U7.
 * Phần kỹ thuật sao lưu (sao chép file Drive, dọn bản cũ) nằm ở 98_Backup.js.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy;

  var Maint = Q.MaintenanceService = {};

  Maint.backup = function (ctx) {
    P.require(ctx, 'user.manage');
    if (Q.Env.runtime !== 'gas') return { enabled: false, message: 'Sao lưu chỉ khả dụng trên môi trường Google Workspace.' };
    var res = Q.Backup.run('manual');
    Q.Audit.log(ctx, 'admin.backup', 'System', res.fileId, 'evt-backup-' + Q.Env.uuid());
    return res;
  };

  Maint.restore = function (ctx) {
    P.require(ctx, 'user.manage');
    U.fail('NOT_ENABLED', 'Khôi phục dữ liệu bị khóa trên môi trường sản xuất cho tới khi hoàn tất kiểm thử U7. Hãy thực hiện theo operations-runbook.');
  };
})(QLCV);

/* ---- 49_Svc_LoginLogs.js ---- */
/**
 * Use case: nhật ký đăng nhập (LoginLogs), độc lập hoàn toàn với AuditLogs.
 * Chỉ ghi thêm; không lưu token hay mật khẩu. Chỉ quản trị viên (audit.view) được xem.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy;

  var Login = Q.LoginService = {};

  function dto(r) {
    return {
      loginId: r.login_id, userId: r.user_id, email: r.email, fullName: r.full_name,
      roleCode: r.role_code, status: r.status, source: r.source, createdAt: r.created_at
    };
  }

  /** Ghi nhận một lượt đăng nhập của người dùng hiện tại (idempotent theo requestId + cooldown 5 phút). */
  Login.record = function (ctx, p, meta) {
    p = p || {};
    var key = 'lgn-' + meta.requestId;
    var existing = Q.Repo.loginLogs.recentByKey(key);
    if (existing) return { login: dto(existing), replayed: true };

    var src = U.str(p.source || 'web', { field: 'source', label: 'Nguồn', max: 30 }) || 'web';
    var cooldownMs = ((Q.Config && Q.Config.LOGIN_COOLDOWN_SEC) || 300) * 1000;
    var nowMs = Q.Env.now().getTime();
    var recent = Q.Repo.loginLogs.tail(30).items || [];
    for (var i = recent.length - 1; i >= 0; i--) {
      var r = recent[i];
      if (r.user_id === ctx.user.user_id && r.source === src && r.status === 'success') {
        var rMs = Date.parse(r.created_at);
        if (isFinite(rMs) && nowMs - rMs < cooldownMs) {
          return { login: dto(r), replayed: true };
        }
        break;
      }
    }

    var loginId = 'LGN-' + U.today().replace(/-/g, '') + '-' + Q.Env.uuid().slice(0, 6);
    var insFn = Q.Repo.loginLogs.appendOnly || Q.Repo.loginLogs.insert;
    var rec = insFn({
      login_id: loginId,
      user_id: ctx.user.user_id,
      email: ctx.user.email,
      full_name: ctx.user.full_name,
      role_code: ctx.role,
      status: 'success',
      source: src,
      request_key: key,
      created_at: U.isoNow()
    });
    return { login: dto(rec), replayed: false };
  };

  /** Danh sách lịch sử đăng nhập (chỉ Admin có quyền audit.view). */
  Login.list = function (ctx, p) {
    P.require(ctx, 'audit.view');
    p = p || {};
    var pageNo = Math.max(1, parseInt(p.page, 10) || 1);
    var pageSize = Math.min(Q.Config.PAGE_SIZE_MAX, Math.max(1, parseInt(p.pageSize, 10) || Q.Config.PAGE_SIZE));
    var unfiltered = !p.q && !p.roleCode && !p.from && !p.to;
    if (unfiltered && pageNo === 1 && Q.Env.runtime === 'gas') {
      var tail = Q.Repo.loginLogs.tail(pageSize);
      return {
        items: tail.items.map(dto),
        total: tail.total, page: 1, pageSize: pageSize,
        totalPages: Math.max(1, Math.ceil(tail.total / pageSize))
      };
    }
    var rows = Q.Repo.loginLogs.all();
    if (p.roleCode) rows = rows.filter(function (r) { return r.role_code === p.roleCode; });
    if (p.from) rows = rows.filter(function (r) { return r.created_at.slice(0, 10) >= p.from; });
    if (p.to) rows = rows.filter(function (r) { return r.created_at.slice(0, 10) <= p.to; });
    if (p.q) {
      var q = U.norm(String(p.q).slice(0, 100));
      rows = rows.filter(function (r) { return U.norm(r.full_name + ' ' + r.email + ' ' + r.source).indexOf(q) >= 0; });
    }
    rows = U.sortBy(rows, function (r) { return r.created_at + r.login_id; }, 'desc');
    var page = U.paginate(rows, p);
    page.items = page.items.map(dto);
    return page;
  };
})(QLCV);

/* ---- 50_Svc_Mail.js ---- */
/**
 * Use case: hàng đợi EmailOutbox, Digest hằng ngày và điều phối gửi thư ngoài khóa ghi.
 * - Không chạm Q.Store trực tiếp (chỉ qua Q.Repo để giữ ranh giới kiến trúc).
 * - Ghi hàng đợi chạy cùng giao dịch trong Env.lock; gửi MailApp chạy ngoài khóa theo lô.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, D = Q.Domain, Ext = Q.NotifyExternal;

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var Mail = Q.MailService = {};

  function cfgInt(propKey, defVal) {
    var raw = Q.Env && Q.Env.prop ? Q.Env.prop(propKey) : null;
    var n = parseInt(raw, 10);
    return isFinite(n) && n > 0 ? n : defVal;
  }

  function cfgStr(propKey, defVal) {
    var raw = Q.Env && Q.Env.prop ? Q.Env.prop(propKey) : null;
    return raw !== null && raw !== undefined && String(raw).trim() !== '' ? String(raw).trim() : defVal;
  }

  function isOptOut(u) { return !u || String(u.email_optout || '').toUpperCase() === 'Y'; }
  function compactYmd(ymd) { return String(ymd || U.today()).replace(/-/g, ''); }
  function vnYmdOf(isoOrDate) {
    var ms = isoOrDate ? new Date(isoOrDate).getTime() : Q.Env.now().getTime();
    var off = ((Q.Config && Q.Config.TZ_OFFSET_MIN) || 420) * 60000;
    return new Date(ms + off).toISOString().slice(0, 10);
  }
  function vnDayOfWeek() {
    var off = ((Q.Config && Q.Config.TZ_OFFSET_MIN) || 420) * 60000;
    return new Date(Q.Env.now().getTime() + off).getUTCDay();   // 0 = Chủ nhật
  }

  function isQuotaErr(msg) { return /too many times|quota|limit|exceeded/i.test(String(msg || '')); }

  /** Xếp hàng các thư vào EmailOutbox (chống trùng theo dedupe_key). */
  Mail.enqueue = function (items) {
    if (!items || !items.length) return 0;
    var now = U.isoNow(), added = 0;
    items.forEach(function (it) {
      if (!it || !it.dedupeKey || !it.to) return;
      if (Q.Repo.outbox.byKey(it.dedupeKey)) return;
      Q.Repo.outbox.insert({
        msg_id: Q.Repo.outbox.nextId(),
        dedupe_key: it.dedupeKey,
        kind: it.kind,
        task_id: it.taskId || '',
        recipient_email: String(it.to).trim().toLowerCase(),
        subject: String(it.subject || '').slice(0, 150),
        html_body: it.html || '',
        text_body: it.text || '',
        priority: Number(it.priority) || 2,
        not_before: it.notBefore || '',
        status: 'PENDING',
        attempts: 0,
        lease_until: '',
        sent_at: '',
        last_error: '',
        cancel_requested: '',
        retry_requested: '',
        created_at: now,
        sender_name: it.senderName || '',
        reply_to: it.replyTo || ''
      });
      added++;
    });
    return added;
  };

  /** Đặt cờ hủy các thư còn chờ (chưa SENT/CANCELLED) của một công việc khi hoàn thành hoặc lưu trữ. */
  Mail.cancelForTask = function (taskId) {
    if (!taskId) return 0;
    var count = 0;
    Q.Repo.outbox.forTask(taskId).forEach(function (r) {
      if (r.status !== 'SENT' && r.status !== 'CANCELLED' && r.cancel_requested !== 'Y') {
        Q.Repo.outbox.update(r.msg_id, { cancel_requested: 'Y' });
        count++;
      }
    });
    return count;
  };

  /** Xếp thư ASSIGN cho người phụ trách chính khi giao việc / chuyển giao / cập nhật phối hợp. */
  Mail.enqueueAssign = function (ctx, task, primaryUser, collabUser, opts) {
    if (!primaryUser || !primaryUser.email || isOptOut(primaryUser)) return 0;
    var email = String(primaryUser.email).trim().toLowerCase();
    var today = U.today();
    var verTag = (opts && opts.versionTag) || task.updated_at || U.isoNow();
    var dedupeKey = 'ASSIGN|' + task.task_id + '|' + email + '|' + verTag;
    var msg = Ext.formatAssignEmail({
      task: task,
      recipientName: primaryUser.full_name,
      actor: ctx.user,
      collaborator: collabUser || null,
      today: today,
      appUrl: cfgStr('APP_URL', '')
    });
    return Mail.enqueue([{
      dedupeKey: dedupeKey, kind: 'ASSIGN', priority: 2, taskId: task.task_id,
      to: email, subject: msg.subject, html: msg.html, text: msg.text
    }]);
  };

  /** Xếp thư WELCOME kèm link đăng nhập cho tài khoản mới được tạo. */
  Mail.enqueueWelcome = function (ctx, user, role) {
    if (!user || !user.email) return 0;
    var email = String(user.email).trim().toLowerCase();
    var msg = Ext.formatWelcomeEmail({
      user: user,
      role: role || null,
      actor: ctx && ctx.user ? ctx.user : null,
      appUrl: cfgStr('APP_URL', '')
    });
    return Mail.enqueue([{
      dedupeKey: 'WELCOME|' + user.user_id,
      kind: 'WELCOME',
      priority: 2,
      taskId: '',
      to: email,
      subject: msg.subject,
      html: msg.html,
      text: msg.text
    }]);
  };

  /** Xếp thư REMIND cho Phụ trách chính & Phối hợp; tối đa MAIL_REMIND_MAX_PER_DAY lần/việc/ngày. */
  Mail.enqueueRemind = function (ctx, task, recipients, note) {
    var today = U.today(), dayCompact = compactYmd(today);
    var maxPerDay = cfgInt('REMIND_MAX_PER_DAY', (Q.Config && Q.Config.MAIL_REMIND_MAX_PER_DAY) || 3);
    var prefix = 'REMIND|' + task.task_id + '|';
    var dayMarker = '|' + dayCompact + '|';
    var maxSeq = 0;
    Q.Repo.outbox.forTask(task.task_id).forEach(function (r) {
      if (r.kind !== 'REMIND') return;
      var dk = String(r.dedupe_key || '');
      if (dk.indexOf(prefix) === 0 && dk.indexOf(dayMarker) > 0) {
        var seq = parseInt(dk.split('|').pop(), 10) || 0;
        if (seq > maxSeq) maxSeq = seq;
      }
    });
    var nextN = maxSeq + 1;
    if (nextN > maxPerDay) {
      U.fail('CONFLICT', 'Công việc này đã được nhắc đủ ' + maxPerDay + ' lần trong ngày.');
    }

    var items = [], seen = {};
    (recipients || []).forEach(function (u) {
      if (!u || !u.email || isOptOut(u)) return;
      var email = String(u.email).trim().toLowerCase();
      if (!email || seen[email]) return;
      seen[email] = true;
      var msg = Ext.formatRemindEmail({
        task: task,
        recipientName: u.full_name,
        actor: ctx.user,
        note: note || '',
        remindN: nextN,
        today: today,
        appUrl: cfgStr('APP_URL', '')
      });
      items.push({
        dedupeKey: 'REMIND|' + task.task_id + '|' + email + '|' + dayCompact + '|' + nextN,
        kind: 'REMIND', priority: 2, taskId: task.task_id,
        to: email, subject: msg.subject, html: msg.html, text: msg.text
      });
    });
    return { queued: Mail.enqueue(items), remindCount: nextN };
  };

  /** Thông báo nhóm chỉ hiển thị trong ứng dụng và gộp vào DIGEST sáng hôm sau, không gửi thư riêng. */
  Mail.enqueueBroadcast = function () { return 0; };

  /** Dựng digest hằng ngày (Thứ Hai – Thứ Bảy, not_before = 08:05 giờ VN). */
  Mail.buildDigest = function (opts) {
    opts = opts || {};
    if (!opts.force && vnDayOfWeek() === 0) return { skipped: 'sunday', queued: 0 };

    return Q.Env.lock(function () {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      try {
        var today = U.today(), dayCompact = compactYmd(today);
        var soonDays = cfgInt('DUE_SOON_DAYS', (Q.Config && Q.Config.MAIL_DUE_SOON_DAYS) || 2);
        var todayMs = new Date(today + 'T00:00:00Z').getTime();
        var soonLimit = new Date(todayMs + soonDays * 86400000).toISOString().slice(0, 10);
        // 08:05 giờ VN (UTC+7) = 01:05:00Z cùng ngày.
        var notBefore = today + 'T01:05:00Z';
        var appUrl = cfgStr('APP_URL', '');

        var dueTasks = Q.Repo.tasks.all().filter(function (t) {
          return D.Task.isOpen(t) && t.due_at && t.due_at <= soonLimit;
        });

        var cutoff24h = new Date(Q.Env.now().getTime() - 86400000).toISOString();
        var recentBroadcasts = Q.Repo.notifications.all().filter(function (n) {
          return n.event_type === 'unit_broadcast' && n.created_at && n.created_at >= cutoff24h;
        });

        var pendingWarnByEmail = {};
        Q.Repo.outbox.all().forEach(function (r) {
          if ((r.kind === 'INACT_WARN' || r.kind === 'INACT_LOCK') &&
              (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') &&
              r.cancel_requested !== 'Y' && vnYmdOf(Date.parse(r.created_at) || 0) === today) {
            var em = String(r.recipient_email || '').trim().toLowerCase();
            if (em) (pendingWarnByEmail[em] = pendingWarnByEmail[em] || []).push(r);
          }
        });

        if (!dueTasks.length && !recentBroadcasts.length) { Q.Repo.commitBatch(); return { queued: 0, recipients: 0 }; }

        var byUser = {};
        function ensureUserBucket(u) {
          if (!u || !u.email || u.status !== 'active' || isOptOut(u)) return null;
          if (!byUser[u.user_id]) byUser[u.user_id] = { user: u, overdue: [], dueToday: [], dueSoon: [], broadcasts: [], warnings: [], seenTask: {} };
          return byUser[u.user_id];
        }
        function pushToBucket(bucket, t, roleText) {
          if (!bucket || bucket.seenTask[t.task_id]) return;
          bucket.seenTask[t.task_id] = true;
          var diff = Math.round((new Date(t.due_at + 'T00:00:00Z').getTime() - todayMs) / 86400000);
          var item = { taskId: t.task_id, taskCode: t.task_code, title: t.title, dueAt: t.due_at, diffDays: diff, roleText: roleText };
          if (diff < 0) bucket.overdue.push(item);
          else if (diff === 0) bucket.dueToday.push(item);
          else bucket.dueSoon.push(item);
        }

        // 1) Gắn việc cho Phụ trách chính & Phối hợp; đồng thời gom việc theo đơn vị cho KSV.
        var ksvRoleId = Q.Repo.roles.idByCode('KSV');
        var ksvsByUnit = {};
        Q.Repo.users.byRole(ksvRoleId).forEach(function (u) {
          if (u.status === 'active' && u.org_unit) {
            var k = String(u.org_unit).trim().toLowerCase();
            (ksvsByUnit[k] = ksvsByUnit[k] || []).push(u);
          }
        });

        dueTasks.forEach(function (t) {
          var active = Q.Assignments.activeOf(t.task_id);
          var primaryUser = null;
          active.forEach(function (a) {
            var u = Q.Repo.users.find(a.user_id);
            if (a.assignment_role === 'primary') primaryUser = u;
            pushToBucket(ensureUserBucket(u), t, a.assignment_role === 'primary' ? 'Phụ trách' : 'Phối hợp');
          });
          if (primaryUser && primaryUser.org_unit) {
            var ksvs = ksvsByUnit[String(primaryUser.org_unit).trim().toLowerCase()] || [];
            ksvs.forEach(function (ksv) {
              pushToBucket(ensureUserBucket(ksv), t, 'KSV đơn vị');
            });
          }
        });

        recentBroadcasts.forEach(function (n) {
          var u = Q.Repo.users.find(n.recipient_user_id);
          var b = ensureUserBucket(u);
          if (b) b.broadcasts.push({ message: n.message, createdAt: n.created_at });
        });

        var items = [];
        Object.keys(byUser).forEach(function (uid) {
          var b = byUser[uid];
          if (!b.overdue.length && !b.dueToday.length && !b.dueSoon.length && !b.broadcasts.length) return;
          var email = String(b.user.email).trim().toLowerCase();
          var warnRows = pendingWarnByEmail[email] || [];
          warnRows.forEach(function (wr) {
            var lines = String(wr.text_body || wr.subject || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
            if (lines.length) b.warnings.push(lines.join(' — '));
            Q.Repo.outbox.update(wr.msg_id, { status: 'CANCELLED', last_error: 'MERGED_INTO_DIGEST' });
          });

          b.overdue.sort(function (x, y) { return x.diffDays - y.diffDays; });
          b.dueToday.sort(function (x, y) { return x.taskCode < y.taskCode ? -1 : 1; });
          b.dueSoon.sort(function (x, y) { return x.diffDays - y.diffDays; });
          var msg = Ext.formatDigestEmail({
            recipientName: b.user.full_name,
            overdue: b.overdue,
            dueToday: b.dueToday,
            dueSoon: b.dueSoon,
            broadcasts: b.broadcasts,
            warnings: b.warnings,
            dueSoonDays: soonDays,
            today: today,
            appUrl: appUrl
          });
          items.push({
            dedupeKey: 'DIGEST|' + email + '|' + dayCompact,
            kind: 'DIGEST', priority: 1, taskId: '',
            to: email, subject: msg.subject, html: msg.html, text: msg.text,
            notBefore: notBefore
          });
        });

        var queued = Mail.enqueue(items);
        Q.Repo.commitBatch();
        Q.Env.flush();
        return { queued: queued, recipients: items.length };
      } catch (err) {
        Q.Repo.rollbackBatch();
        throw err;
      }
    });
  };

  /** Thuật toán chọn lô gửi trong giới hạn quota, luôn ưu tiên dự trữ cho DIGEST. */
  Mail.pickBatch = function (rows, quota, cfg, nowIso) {
    var due = rows.filter(function (r) {
      return (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') &&
        (!r.not_before || r.not_before <= nowIso) &&
        (Number(r.attempts) || 0) < cfg.maxAttempts &&
        r.cancel_requested !== 'Y';
    });
    due.sort(function (a, b) {
      var pa = Number(a.priority) || 2, pb = Number(b.priority) || 2;
      if (pa !== pb) return pa - pb;
      return String(a.created_at || '') < String(b.created_at || '') ? -1 : 1;
    });
    var todayVn = vnYmdOf(Date.parse(nowIso) || Q.Env.now().getTime());
    var lowCap = (cfg && cfg.lowCap !== undefined) ? cfg.lowCap : cfgInt('LOW_PRIORITY_DAILY_CAP', (Q.Config && Q.Config.MAIL_LOW_PRIORITY_DAILY_CAP) || 20);
    var lowSentToday = rows.filter(function (r) {
      return (Number(r.priority) || 2) >= 3 && r.status === 'SENT' && vnYmdOf(Date.parse(r.sent_at) || 0) === todayVn;
    }).length;
    var lowLeft = Math.max(0, lowCap - lowSentToday);

    var reserve = due.filter(function (r) { return r.kind === 'DIGEST'; }).length;
    var left = Math.max(0, Number(quota) || 0), proactiveLeft = Math.max(0, left - reserve);
    var picked = [], deferred = [];
    due.forEach(function (r) {
      var isDigest = r.kind === 'DIGEST';
      var isLow = (Number(r.priority) || 2) >= 3;
      var pool = isDigest ? left : Math.min(left, proactiveLeft);
      if (pool < 1 || (isLow && lowLeft < 1)) { deferred.push(r); return; }
      if (picked.length >= cfg.batchSize) return;
      picked.push(r);
      left--;
      if (!isDigest) proactiveLeft--;
      if (isLow) lowLeft--;
    });
    return { picked: picked, deferred: deferred };
  };

  /** Kiểm tra nhanh hàng đợi trước khi lấy LockService: tách việc bảo trì trạng thái và thư đến hạn gửi. */
  function analyzeDispatchWork(rows, nowIso, todayVn, maxAttempts) {
    var hasMaint = false, hasDue = false;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if ((r.status === 'PROCESSING' && r.lease_until && r.lease_until < nowIso) ||
          (r.cancel_requested === 'Y' && r.status !== 'SENT') ||
          (r.retry_requested === 'Y' && r.status === 'FAILED') ||
          (r.kind === 'REMIND' && (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') && vnYmdOf(r.created_at) < todayVn)) {
        hasMaint = true;
      }
      if ((r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') &&
          r.cancel_requested !== 'Y' && (Number(r.attempts) || 0) < maxAttempts &&
          (!r.not_before || r.not_before <= nowIso)) {
        hasDue = true;
      }
      if (hasMaint && hasDue) break;
    }
    return { hasMaint: hasMaint, hasDue: hasDue };
  }

  /** Xử lý hàng đợi ngoài khóa ghi: thoát sớm nếu rỗng/chưa đến hạn/hết quota -> giữ chỗ -> gửi -> ghi 1 lần cuối lô. */
  Mail.dispatch = function (opts) {
    opts = opts || {};
    if (String(cfgStr('MAIL_ENABLED', 'Y')).toUpperCase() === 'N') return { skipped: 'disabled', sent: 0 };
    var mode = String(cfgStr('MAIL_MODE', 'LIVE')).toUpperCase();
    var cfg = {
      batchSize: cfgInt('BATCH_SIZE', (Q.Config && Q.Config.MAIL_BATCH_SIZE) || 20),
      maxAttempts: cfgInt('MAX_ATTEMPTS', (Q.Config && Q.Config.MAIL_MAX_ATTEMPTS) || 3),
      leaseMin: cfgInt('LEASE_MIN', (Q.Config && Q.Config.MAIL_LEASE_MIN) || 10),
      alertAt: cfgInt('QUOTA_ALERT_AT', (Q.Config && Q.Config.MAIL_QUOTA_ALERT_AT) || 15)
    };
    var tPre = Q.Env.now().getTime(), preIso = U.isoNow(), preDayVn = vnYmdOf(tPre);
    Q.Repo.resetCache();
    var preRows = Q.Repo.outbox.all();
    if (!preRows.length) return { skipped: 'empty', sent: 0 };
    var work = analyzeDispatchWork(preRows, preIso, preDayVn, cfg.maxAttempts);
    if (!work.hasMaint && !work.hasDue) return { skipped: 'not_due', sent: 0 };
    var preQuota = Q.Env.quotaLeft ? Q.Env.quotaLeft() : 100;
    if (!work.hasMaint && work.hasDue && mode !== 'DRYRUN' && preQuota !== null && preQuota <= 0) {
      return { skipped: 'no_quota', sent: 0 };
    }

    var lock = null;
    if (typeof LockService !== 'undefined') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(5000)) return { skipped: 'busy', sent: 0 };
    }

    var allowList = {};
    String(cfgStr('MAIL_TEST_ALLOWLIST', '')).split(',').forEach(function (s) {
      var em = s.trim().toLowerCase();
      if (em) allowList[em] = true;
    });
    var senderName = cfgStr('SENDER_NAME', 'QLCV CBTD');
    var replyTo = cfgStr('REPLY_TO', '');

    var t0 = Q.Env.now().getTime();
    var nowIso = U.isoNow();
    var todayVn = vnYmdOf(t0);
    var leaseUntil = new Date(t0 + cfg.leaseMin * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    var picked = [], quota = 100;

    try {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      quota = Q.Env.quotaLeft ? Q.Env.quotaLeft() : 100;
      var all = Q.Repo.outbox.all().map(function (r) { return Object.assign({}, r); });

      // 1) Thu hồi lease hết hạn, áp cờ hủy/gửi lại, hủy REMIND quá hạn từ ngày trước.
      all.forEach(function (r) {
        var patch = null;
        if (r.status === 'PROCESSING' && r.lease_until && r.lease_until < nowIso) {
          patch = { status: (Number(r.attempts) || 0) >= cfg.maxAttempts ? 'FAILED' : 'PENDING', lease_until: '', last_error: 'RECOVERED' };
        }
        if (r.cancel_requested === 'Y' && r.status !== 'SENT') {
          patch = Object.assign(patch || {}, { status: 'CANCELLED', cancel_requested: '' });
        } else if (r.retry_requested === 'Y' && r.status === 'FAILED') {
          patch = Object.assign(patch || {}, { status: 'PENDING', attempts: 0, retry_requested: '', last_error: '' });
        } else if (r.kind === 'REMIND' && (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') && vnYmdOf(r.created_at) < todayVn) {
          patch = Object.assign(patch || {}, { status: 'CANCELLED', last_error: 'EXPIRED_DAY' });
        }
        if (patch) {
          Q.Repo.outbox.update(r.msg_id, patch);
          Object.assign(r, patch);
        }
      });

      var sel = Mail.pickBatch(all, quota, cfg, nowIso);
      sel.deferred.forEach(function (r) {
        if (r.status !== 'DEFERRED') Q.Repo.outbox.update(r.msg_id, { status: 'DEFERRED' });
      });
      sel.picked.forEach(function (r) {
        var nextAtt = (Number(r.attempts) || 0) + 1;
        Q.Repo.outbox.update(r.msg_id, { status: 'PROCESSING', attempts: nextAtt, lease_until: leaseUntil });
        r.attempts = nextAtt;
        picked.push(r);
      });
      Q.Repo.commitBatch();
      Q.Env.flush();
    } catch (err) {
      Q.Repo.rollbackBatch();
      throw err;
    } finally {
      if (lock) { try { lock.releaseLock(); } catch (e) { /* bỏ qua */ } lock = null; }
    }

    // 2) Gửi thư ngoài khóa, ghi kết quả theo từng nhóm 5 thư.
    var sentCount = 0, failedCount = 0, deferredCount = 0, quotaStopped = false;
    var results = [];

    function flushResults() {
      if (!results.length) return;
      var wr = results.splice(0, results.length);
      Q.Env.lock(function () {
        Q.Repo.resetTables(['EmailOutbox']);
        Q.Repo.beginBatch();
        try {
          wr.forEach(function (x) { Q.Repo.outbox.update(x.msgId, x.patch); });
          Q.Repo.commitBatch();
          Q.Env.flush();
        } catch (e) { Q.Repo.rollbackBatch(); throw e; }
      });
    }

    for (var i = 0; i < picked.length; i++) {
      var r = picked[i];
      var elapsed = Q.Env.now().getTime() - t0;
      if (quotaStopped || (!opts.ignoreTimeLimit && elapsed > 270000)) {
        results.push({ msgId: r.msg_id, patch: { status: quotaStopped ? 'DEFERRED' : 'PENDING', lease_until: '' } });
        if (quotaStopped) deferredCount++;
        continue;
      }
      var to = String(r.recipient_email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(to)) {
        results.push({ msgId: r.msg_id, patch: { status: 'FAILED', lease_until: '', last_error: 'INVALID_EMAIL' } });
        failedCount++;
      } else if (mode === 'DRYRUN') {
        results.push({ msgId: r.msg_id, patch: { status: 'SENT', sent_at: U.isoNow(), lease_until: '', last_error: 'DRYRUN', html_body: '', text_body: '' } });
        sentCount++;
      } else if (mode === 'TEST' && !allowList[to]) {
        results.push({ msgId: r.msg_id, patch: { status: 'CANCELLED', lease_until: '', last_error: 'TEST_FILTERED' } });
      } else {
        try {
          Q.Env.sendEmail(to, r.subject, r.text_body, r.html_body, {
            name: r.sender_name || senderName,
            replyTo: (r.reply_to || replyTo) || undefined
          });
          results.push({ msgId: r.msg_id, patch: { status: 'SENT', sent_at: U.isoNow(), lease_until: '', last_error: '', html_body: '', text_body: '' } });
          sentCount++;
        } catch (err) {
          var msgErr = String((err && err.message) || err);
          if (isQuotaErr(msgErr)) {
            quotaStopped = true;
            results.push({ msgId: r.msg_id, patch: { status: 'DEFERRED', lease_until: '', last_error: msgErr.slice(0, 200) } });
            deferredCount++;
          } else if ((Number(r.attempts) || 0) >= cfg.maxAttempts) {
            results.push({ msgId: r.msg_id, patch: { status: 'FAILED', lease_until: '', last_error: msgErr.slice(0, 200) } });
            failedCount++;
          } else {
            var backoffMs = 5 * Math.pow(2, Number(r.attempts) || 1) * 60000;
            var nb = new Date(Q.Env.now().getTime() + backoffMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
            results.push({ msgId: r.msg_id, patch: { status: 'PENDING', not_before: nb, lease_until: '', last_error: msgErr.slice(0, 200) } });
          }
        }
      }
      if (results.length >= 5) flushResults();
    }
    flushResults();

    // 3) Cảnh báo quản trị viên khi quota còn thấp (tối đa 1 lần/ngày; gửi MailApp ngoài khóa ghi).
    var quotaAfter = Q.Env.quotaLeft ? Q.Env.quotaLeft() : quota;
    if (quotaAfter !== null && quotaAfter !== undefined && Q.Env.cachePut) {
      try { Q.Env.cachePut('mail:quota_last', JSON.stringify({ quotaLeft: quotaAfter, at: U.isoNow() }), 86400); } catch (e) { /* bỏ qua */ }
    }
    if (mode !== 'DRYRUN' && quotaAfter !== null && quotaAfter < cfg.alertAt) {
      var adminEmail = cfgStr('ADMIN_EMAIL', '');
      var alertKey = 'ADMIN_ALERT|' + compactYmd(todayVn);
      if (adminEmail && EMAIL_RE.test(adminEmail)) {
        var pendingAlert = null;
        Q.Env.lock(function () {
          Q.Repo.resetTables(['EmailOutbox']);
          if (!Q.Repo.outbox.byKey(alertKey)) {
            var rowsNow = Q.Repo.outbox.all();
            var alertMsg = Ext.formatAdminAlertEmail({
              quotaLeft: quotaAfter, alertAt: cfg.alertAt,
              pending: rowsNow.filter(function (x) { return x.status === 'PENDING'; }).length,
              deferred: rowsNow.filter(function (x) { return x.status === 'DEFERRED'; }).length,
              failed: rowsNow.filter(function (x) { return x.status === 'FAILED'; }).length,
              lastRun: U.isoNow(), appUrl: cfgStr('APP_URL', '')
            });
            Q.Repo.beginBatch();
            Mail.enqueue([{ dedupeKey: alertKey, kind: 'ADMIN_ALERT', priority: 1, to: adminEmail, subject: alertMsg.subject, text: alertMsg.text }]);
            var rec = Q.Repo.outbox.byKey(alertKey);
            if (rec) {
              // Đánh dấu SENT ngay trong Lock 1 để đảm bảo không bao giờ gửi trùng cảnh báo nếu Lock 2 gặp BUSY.
              Q.Repo.outbox.update(rec.msg_id, { status: 'SENT', sent_at: U.isoNow(), attempts: 1 });
              pendingAlert = { msgId: rec.msg_id, subject: alertMsg.subject, text: alertMsg.text };
            }
            Q.Repo.commitBatch();
            Q.Env.flush();
          }
        });
        if (pendingAlert) {
          try {
            Q.Env.sendEmail(adminEmail, pendingAlert.subject, pendingAlert.text, '', { name: senderName });
            Q.Env.lock(function () {
              Q.Repo.resetTables(['EmailOutbox']);
              Q.Repo.beginBatch();
              Q.Repo.outbox.update(pendingAlert.msgId, { text_body: '' });
              Q.Repo.commitBatch();
              Q.Env.flush();
            });
          } catch (e) { /* bỏ qua nếu hết hẳn quota */ }
        }
      }
    }

    return { sent: sentCount, failed: failedCount, deferred: deferredCount, quotaLeft: quotaAfter };
  };

  /** Trả về map trạng thái thư mới nhất theo danh sách taskIds (dùng chung cho task.list, task.get, mail.status). */
  Mail.statusMap = function (taskIds) {
    var ids = Array.isArray(taskIds) ? taskIds.slice(0, 100) : [];
    var out = {};
    ids.forEach(function (tid) {
      var rows = Q.Repo.outbox.forTask(tid);
      if (!rows.length) return;
      var latest = rows[rows.length - 1];
      out[tid] = { msgId: latest.msg_id, kind: latest.kind, status: latest.status || 'PENDING', sentAt: latest.sent_at || null, lastError: latest.last_error || '' };
    });
    return out;
  };

  /** Trả về trạng thái thư mới nhất cho danh sách taskIds trong phạm vi người gọi được xem (F09). */
  Mail.status = function (ctx, p) {
    P.require(ctx, 'task.view');
    var ids = Array.isArray(p && p.taskIds) ? p.taskIds : [];
    var vis = {};
    P.visibleTasks(ctx).forEach(function (t) { vis[t.task_id] = true; });
    var allowed = ids.filter(function (id) { return !!vis[id]; });
    return { items: Mail.statusMap(allowed) };
  };

  /** Đặt cờ gửi lại một thư FAILED (Admin hoặc người có quyền cập nhật công việc gắn với thư đó). */
  Mail.retry = function (ctx, p, meta) {
    if (ctx.role !== 'Admin' && !P.has(ctx, 'task.update')) U.fail('FORBIDDEN', 'Bạn không có quyền gửi lại thư.');
    var rec = Q.Repo.outbox.find(p && p.msgId);
    if (!rec) U.fail('NOT_FOUND', 'Không tìm thấy thư.');
    if (ctx.role !== 'Admin') {
      if (!rec.task_id) U.fail('FORBIDDEN', 'Bạn không có quyền gửi lại thư hệ thống.');
      P.taskOrFail(ctx, rec.task_id);
      P.assertCanWriteTask(ctx, rec.task_id);
    }
    if (rec.status !== 'FAILED') U.fail('CONFLICT', 'Chỉ có thể gửi lại thư đang ở trạng thái Lỗi.');
    Q.Repo.outbox.update(rec.msg_id, { retry_requested: 'Y' });
    return { ok: true, msgId: rec.msg_id };
  };

  /** Thống kê hàng đợi & quota cho Admin. */
  Mail.adminStats = function (ctx) {
    P.require(ctx, 'user.manage');
    var counts = { pending: 0, processing: 0, sent: 0, failed: 0, deferred: 0, cancelled: 0 };
    var failedList = [];
    var warning = '';
    try {
      var rows = Q.Repo.outbox.all();
      rows.forEach(function (r) {
        var k = String(r.status || 'PENDING').toLowerCase();
        if (counts[k] !== undefined) counts[k]++;
        if (r.status === 'FAILED') {
          failedList.push({ msgId: r.msg_id, kind: r.kind, taskId: r.task_id, to: r.recipient_email, lastError: r.last_error, createdAt: r.created_at });
        }
      });
    } catch (e) {
      warning = 'Chưa đọc được tab EmailOutbox (hãy chạy bootstrapDatabase() và Deploy bản mới): ' + String((e && e.message) || e);
    }
    var quota = null;
    try {
      quota = Q.Env.quotaLeft ? Q.Env.quotaLeft() : null;
    } catch (e) {
      quota = null;
    }
    if (quota !== null && quota !== undefined && Q.Env.cachePut) {
      try { Q.Env.cachePut('mail:quota_last', JSON.stringify({ quotaLeft: quota, at: U.isoNow() }), 86400); } catch (e) { /* bỏ qua */ }
    } else if (quota === null && Q.Env.cacheGet) {
      try {
        var cachedQuota = Q.Env.cacheGet('mail:quota_last');
        if (cachedQuota) {
          var parsedQ = JSON.parse(cachedQuota);
          if (parsedQ && typeof parsedQ.quotaLeft === 'number') quota = parsedQ.quotaLeft;
        }
      } catch (e) { /* bỏ qua */ }
    }
    return {
      quotaLeft: quota,
      counts: counts,
      failed: failedList.slice(-30).reverse(),
      warning: warning || undefined
    };
  };

  /** Xuất toàn bộ danh sách EmailOutbox để Admin lưu trữ trước khi xóa (chỉ Admin). */
  Mail.adminExport = function (ctx) {
    P.require(ctx, 'user.manage');
    var rows = Q.Repo.outbox.all();
    return {
      items: rows.map(function (r) {
        return {
          msgId: r.msg_id,
          kind: r.kind,
          taskId: r.task_id || '',
          to: r.recipient_email,
          subject: r.subject || '',
          status: r.status || 'PENDING',
          attempts: Number(r.attempts) || 0,
          sentAt: r.sent_at || '',
          lastError: r.last_error || '',
          senderName: r.sender_name || '',
          replyTo: r.reply_to || '',
          createdAt: r.created_at || ''
        };
      })
    };
  };

  /** Lưu trữ & xóa các thư đã kết thúc (SENT, CANCELLED) trong EmailOutbox; giữ lại thư chờ/lỗi (Lựa chọn A). */
  Mail.adminClear = function (ctx, p, meta) {
    P.require(ctx, 'user.manage');
    var key = 'evt-mail.clearOutbox-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) {
      return { cleared: 0, kept: Q.Repo.outbox.count(), replayed: true };
    }
    var fileName = U.str(p && p.fileName, { field: 'fileName', label: 'Tên file đã xuất', required: true, max: 200 });
    var filePath = U.str(p && p.filePath, { field: 'filePath', label: 'Đường dẫn / nơi lưu', max: 300 }) || 'Thư mục Tải xuống (Downloads)';
    var savedAt = U.str(p && p.savedAt, { field: 'savedAt', label: 'Ngày giờ lưu file', required: true, max: 60 });
    var exportedCount = Math.max(0, parseInt(p && p.exportedCount, 10) || 0);

    var all = Q.Repo.outbox.all().map(function (r) { return Object.assign({}, r); });
    var kept = all.filter(function (r) { return r.status !== 'SENT' && r.status !== 'CANCELLED'; });
    var cleared = all.length - kept.length;
    if (cleared > 0) {
      Q.Repo.outbox.replaceAll(kept);
    }
    var info = fileName + ' | ' + filePath + ' | ' + savedAt + ' (xuất ' + exportedCount + ', xóa ' + cleared + ', giữ ' + kept.length + ')';
    Q.Audit.log(ctx, 'mail.clearOutbox', 'EmailOutboxExport', info, key);
    return { cleared: cleared, kept: kept.length, replayed: false };
  };

  /** Chính người dùng bật/tắt nhận thư (email_optout). */
  Mail.updateNotify = function (ctx, p, meta) {
    var optOut = U.bool(p && p.emailOptOut) ? 'Y' : '';
    Q.Repo.users.update(ctx.user.user_id, { email_optout: optOut, updated_at: U.isoNow() });
    Q.UserCache.clear(ctx.user.email);
    return { emailOptOut: optOut === 'Y' };
  };

  /** Dọn thư [QLCV] đã gửi trên Gmail cũ hơn MAIL_TRASH_OLDER_DAYS (mặc định 7 ngày) theo lô 100 threads. */
  Mail.cleanupSentGmail = function (opts) {
    opts = opts || {};
    var gmail = opts.gmailApp || (typeof GmailApp !== 'undefined' ? GmailApp : null);
    if (!gmail) return { skipped: 'no_gmail_app', trashed: 0, batches: 0 };
    var days = cfgInt('MAIL_TRASH_OLDER_DAYS', (Q.Config && Q.Config.MAIL_TRASH_OLDER_DAYS) || 7);
    var query = cfgStr('MAIL_TRASH_QUERY', 'in:sent subject:"[QLCV]" older_than:' + days + 'd');
    var batchSize = Math.min(100, Math.max(1, Number(opts.batchSize) || 100));
    var maxBatches = Math.max(1, Number(opts.maxBatches) || 5);
    var t0 = Q.Env.now().getTime(), trashed = 0, batches = 0;

    for (var b = 0; b < maxBatches; b++) {
      if (!opts.ignoreTimeLimit && Q.Env.now().getTime() - t0 > 240000) break;
      var threads = gmail.search(query, 0, batchSize);
      if (!threads || !threads.length) break;
      gmail.moveThreadsToTrash(threads);
      trashed += threads.length;
      batches++;
      if (threads.length < batchSize) break;
    }
    return { trashed: trashed, batches: batches, query: query };
  };
})(QLCV);

/* ---- 51_Svc_Inactivity.js ---- */
/**
 * Tác vụ kiểm tra không đăng nhập hằng ngày:
 * - Cảnh báo mỗi 7 ngày (7, 14, 21, 28 ngày): tôn trọng email_optout, chỉ gửi danh sách đơn vị cho 1 KSV mã đuôi K1.
 * - Khóa tài khoản chạm mốc >= 30 ngày (status = 'inactive', bảo vệ Admin cuối cùng), đẩy việc đang mở về Người giao việc
 *   (hoặc người phối hợp / KSV cùng đơn vị), gửi thông báo in-app + email quản trị (bỏ qua email_optout) tới User bị khóa,
 *   KSV K1 cùng đơn vị, Admin và BGD.
 * - Gộp tối đa 1 thư cảnh báo / người nhận / ngày (priority = 3, nhúng vào DIGEST nếu người đó có DIGEST sáng).
 */
(function (Q) {
  'use strict';
  var U = Q.Util, D = Q.Domain;

  var Inactivity = Q.InactivityService = {};
  var WARN_STEP_DAYS = 7;
  var LOCK_DAYS = 30;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function isOptOut(u) {
    return u && String(u.email_optout || '').toUpperCase() === 'Y';
  }

  function vnYmdOf(iso) {
    if (!iso) return '';
    var ms = Date.parse(iso);
    if (!isFinite(ms)) return String(iso).slice(0, 10);
    return new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
  }

  function diffDaysYmd(ymdA, ymdB) {
    if (!ymdA || !ymdB) return 0;
    var a = Date.parse(ymdA + 'T00:00:00Z');
    var b = Date.parse(ymdB + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return 0;
    return Math.floor((a - b) / 86400000);
  }

  function validEmail(u) {
    var e = u && u.email ? String(u.email).trim().toLowerCase() : '';
    return EMAIL_RE.test(e) ? e : '';
  }

  function maxIso(a, b) {
    if (!a) return b || '';
    if (!b) return a;
    return String(a) >= String(b) ? a : b;
  }

  /** Hợp nhất toàn bộ phần cá nhân + đơn vị của một người nhận thành đúng 1 thư/ngày. */
  function formatConsolidatedEmail(bucket, appUrl) {
    var u = bucket.user;
    var hasLock = !!bucket.personalLock || bucket.mgrLocks.length > 0;
    var subject = hasLock
      ? '[QLCV] Thông báo khóa tài khoản quá hạn ' + LOCK_DAYS + ' ngày & cảnh báo đăng nhập'
      : '[QLCV] Cảnh báo không đăng nhập định kỳ';

    var htmlParts = ['<p>Kính gửi <b>' + esc(u.full_name) + '</b> (' + esc(u.employee_code) + '),</p>'];
    var textParts = ['Kính gửi ' + u.full_name + ' (' + u.employee_code + '),'];

    if (bucket.personalLock) {
      htmlParts.push('<p>Tài khoản của bạn đã tự động <b>khóa (vô hiệu hóa)</b> do ' + bucket.personalLock.days + ' ngày không đăng nhập. Công việc đang mở đã được chuyển giao lại; vui lòng liên hệ Admin để mở khóa.</p>');
      textParts.push('Tài khoản của bạn đã bị khóa do ' + bucket.personalLock.days + ' ngày không đăng nhập.');
    } else if (bucket.personalWarn) {
      var pw = bucket.personalWarn;
      htmlParts.push('<p>Tài khoản của bạn đã <b>' + pw.days + ' ngày</b> chưa đăng nhập (mốc ' + pw.milestone + ' ngày). Nếu đủ ' + LOCK_DAYS + ' ngày không đăng nhập, tài khoản sẽ tự động bị khóa.</p>');
      textParts.push('Tài khoản của bạn đã ' + pw.days + ' ngày chưa đăng nhập (mốc ' + pw.milestone + ' ngày).');
    }

    if (bucket.unitWarns.length) {
      htmlParts.push('<p><b>Danh sách nhân sự đơn vị chưa đăng nhập định kỳ:</b></p><ul>' +
        bucket.unitWarns.map(function (r) {
          return '<li><b>' + esc(r.user.full_name) + '</b> (' + esc(r.user.employee_code) + '): ' + r.days + ' ngày (mốc ' + r.milestone + ' ngày)</li>';
        }).join('') + '</ul>');
      textParts.push('Nhân sự đơn vị chưa đăng nhập: ' + bucket.unitWarns.map(function (r) {
        return r.user.full_name + ' (' + r.days + ' ngày)';
      }).join(', '));
    }

    if (bucket.mgrLocks.length) {
      htmlParts.push('<p><b>Danh sách tài khoản đã bị khóa (' + LOCK_DAYS + ' ngày không đăng nhập):</b></p><ul>' +
        bucket.mgrLocks.map(function (e) {
          return '<li><b>' + esc(e.user.full_name) + '</b> (' + esc(e.user.employee_code) + ' · ' + esc(e.user.org_unit || '—') + '): ' + e.days + ' ngày — chuyển giao ' + e.reassignedCount + ' việc mở</li>';
        }).join('') + '</ul>');
      textParts.push('Tài khoản đã bị khóa: ' + bucket.mgrLocks.map(function (e) {
        return e.user.full_name + ' (' + e.days + ' ngày, chuyển giao ' + e.reassignedCount + ' việc)';
      }).join(', '));
    }

    if (appUrl) htmlParts.push('<p><a href="' + esc(appUrl) + '">Mở QLCV CBTD</a></p>');
    return { subject: subject, html: htmlParts.join(''), text: textParts.join('\n') };
  }

  /**
   * Chạy kiểm tra cảnh báo 7 ngày và khóa 30 ngày không đăng nhập.
   * @param {Object} [opts] { dryRun?: boolean, immediateMail?: boolean }
   */
  Inactivity.run = function (opts) {
    opts = opts || {};
    var dryRun = opts.dryRun !== undefined ? !!opts.dryRun : (String(Q.Env.prop('INACTIVITY_MODE') || '').toUpperCase() === 'DRYRUN');

    return Q.Env.lock(function () {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      try {
        var nowIso = U.isoNow();
        var today = U.today();
        var notBefore = opts.immediateMail ? '' : (today + 'T01:05:00Z');
        var appUrl = (Q.Env.prop('APP_URL') || '').trim();

        var lastLoginByUser = {};
        Q.Repo.loginLogs.all().forEach(function (r) {
          if (r.status === 'success' && r.user_id && r.created_at) {
            lastLoginByUser[r.user_id] = maxIso(lastLoginByUser[r.user_id], r.created_at);
          }
        });
        var lastUnlockByUser = {};
        var warnedKeys = {};
        Q.Repo.audit.all().forEach(function (a) {
          if (a.action === 'user.unlock' && a.entity_id && a.created_at) {
            lastUnlockByUser[a.entity_id] = maxIso(lastUnlockByUser[a.entity_id], a.created_at);
          } else if (a.action === 'user.inactivity_warn' && a.request_or_event_key) {
            warnedKeys[a.request_or_event_key] = true;
          }
        });
        var existingOutboxKeys = {};
        Q.Repo.outbox.all().forEach(function (m) {
          if (m.dedupe_key) existingOutboxKeys[m.dedupe_key] = true;
        });

        var rolesById = {};
        Q.Repo.roles.all().forEach(function (r) { rolesById[r.role_id] = r.code; });
        var allUsers = Q.Repo.users.all();
        var activeUsers = allUsers.filter(function (u) { return u.status === 'active'; });

        var activeAdmins = [], activeBgds = [], activeKsvsByUnit = {};
        activeUsers.forEach(function (u) {
          var rc = rolesById[u.role_id] || '';
          if (rc === 'Admin') activeAdmins.push(u);
          else if (rc === 'BGD') activeBgds.push(u);
          else if (rc === 'KSV' && u.org_unit) {
            var uk = String(u.org_unit).trim().toLowerCase();
            (activeKsvsByUnit[uk] = activeKsvsByUnit[uk] || []).push(u);
          }
        });
        Object.keys(activeKsvsByUnit).forEach(function (k) {
          activeKsvsByUnit[k].sort(function (a, b) { return a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0; });
        });
        var activeAdminCount = activeAdmins.length;
        var propEmail = String((Q.Env.prop && Q.Env.prop('TRIGGER_OWNER_EMAIL')) || '').trim().toLowerCase();
        var sysUser = (propEmail && Q.Repo.users.byEmail(propEmail)) || activeAdmins[0] || allUsers[0];
        var sysEmail = propEmail || (sysUser && sysUser.email) || 'system@qlcv.example';
        var sysCtx = {
          user: {
            user_id: sysUser ? sysUser.user_id : 'USR-001',
            full_name: sysUser ? sysUser.full_name : 'Hệ thống',
            email: sysEmail
          },
          role: 'Admin'
        };

        function ksvsForUnit(orgUnit) {
          if (!orgUnit) return [];
          return activeKsvsByUnit[String(orgUnit).trim().toLowerCase()] || [];
        }
        /** Chỉ lấy 1 KSV đại diện đơn vị (mã đuôi K1, fallback KSV đầu tiên theo user_id). */
        function leadKsvForUnit(orgUnit) {
          var list = ksvsForUnit(orgUnit);
          if (!list.length) return null;
          for (var i = 0; i < list.length; i++) {
            if (/k1$/i.test(String(list[i].employee_code || '').trim())) return list[i];
          }
          return list[0];
        }
        function isEligiblePrimary(u) {
          if (!u || u.status !== 'active') return false;
          var rc = rolesById[u.role_id] || '';
          return rc === 'CBTD' || rc === 'KSV';
        }

        var openTasks = Q.Repo.tasks.all().filter(function (t) { return t.status !== 'completed' && !t.archived_at; });
        var tasksById = {};
        openTasks.forEach(function (t) { tasksById[t.task_id] = t; });

        var alertsByUser = {};
        function ensureAlert(u) {
          if (!u || !u.user_id) return null;
          if (!alertsByUser[u.user_id]) {
            alertsByUser[u.user_id] = { user: u, personalWarn: null, personalLock: null, unitWarns: [], mgrLocks: [], seenLock: {} };
          }
          return alertsByUser[u.user_id];
        }

        var warned = [], locked = [], skippedAdmins = [];

        activeUsers.forEach(function (u) {
          var roleCode = rolesById[u.role_id] || '';
          var anchorIso = maxIso(maxIso(lastLoginByUser[u.user_id], u.created_at), lastUnlockByUser[u.user_id]);
          var anchorYmd = vnYmdOf(anchorIso);
          var days = diffDaysYmd(today, anchorYmd);
          if (days < WARN_STEP_DAYS) return;

          if (days < LOCK_DAYS) {
            var milestone = Math.floor(days / WARN_STEP_DAYS) * WARN_STEP_DAYS;
            var warnEvtKey = 'evt-inact-warn-' + u.user_id + '-' + anchorYmd + '-' + milestone;
            var isNewWarn = !warnedKeys[warnEvtKey];
            warned.push({ userId: u.user_id, email: u.email, days: days, milestone: milestone, queued: isNewWarn });
            if (!isNewWarn) return;

            warnedKeys[warnEvtKey] = true;
            if (!dryRun) Q.Audit.log(sysCtx, 'user.inactivity_warn', 'User', u.user_id, warnEvtKey);

            // Tôn trọng email_optout cho cảnh báo 7 ngày
            if (!isOptOut(u)) {
              ensureAlert(u).personalWarn = { days: days, milestone: milestone, anchorYmd: anchorYmd };
            }
            var leadKsv = leadKsvForUnit(u.org_unit);
            if (leadKsv && leadKsv.user_id !== u.user_id && !isOptOut(leadKsv)) {
              ensureAlert(leadKsv).unitWarns.push({ user: u, days: days, milestone: milestone });
            }
            return;
          }

          // >= 30 ngày: bảo vệ Admin cuối cùng
          if (roleCode === 'Admin' && activeAdminCount <= 1) {
            skippedAdmins.push({ userId: u.user_id, email: u.email, days: days });
            return;
          }
          if (roleCode === 'Admin') activeAdminCount--;

          var up = dryRun ? u : Q.Repo.users.update(u.user_id, { status: 'inactive', updated_at: nowIso });
          if (!dryRun) {
            Q.UserCache.put(up);
            Q.Audit.log(sysCtx, 'user.auto_deactivate', 'User', u.user_id, 'evt-inact-lock-' + u.user_id + '-' + today);
          }

          var reassignedCount = 0, unassignedCount = 0;
          Q.Repo.assignments.activeForUser(u.user_id).forEach(function (a) {
            var task = tasksById[a.task_id];
            if (!task) return;
            if (a.assignment_role === 'collaborator') {
              if (!dryRun) Q.Assignments.deactivate(a);
              return;
            }
            if (a.assignment_role !== 'primary') return;

            var active = Q.Assignments.activeOf(task.task_id);
            var col = D.Assignment.collaboratorOf(active);
            var colUser = col ? Q.Repo.users.find(col.user_id) : null;
            var creator = task.created_by_user_id ? Q.Repo.users.find(task.created_by_user_id) : null;

            var nextPrimary = null;
            if (creator && creator.user_id !== u.user_id && isEligiblePrimary(creator)) {
              nextPrimary = creator;
            } else if (colUser && colUser.user_id !== u.user_id && isEligiblePrimary(colUser)) {
              nextPrimary = colUser;
            } else {
              var unitKsvs = ksvsForUnit(u.org_unit).filter(function (k) { return k.user_id !== u.user_id; });
              if (unitKsvs.length) nextPrimary = unitKsvs[0];
            }

            if (nextPrimary) {
              if (!dryRun) {
                active.forEach(function (row) {
                  if (row.assignment_role === 'primary' || row.user_id === nextPrimary.user_id) Q.Assignments.deactivate(row);
                });
                Q.Assignments.addAssignment(sysCtx, task, nextPrimary, 'primary');
                Q.Audit.log(sysCtx, 'task.transfer', 'Task', task.task_id, 'evt-inact-transfer-' + task.task_id + '-' + today);
              }
              reassignedCount++;
            } else {
              unassignedCount++;
            }
          });

          // Cảnh báo quản trị (khóa 30 ngày): bỏ qua email_optout cho User bị khóa
          ensureAlert(up).personalLock = { days: days };
          locked.push({ user: up, days: days, reassignedCount: reassignedCount, unassignedCount: unassignedCount });
        });

        // Khóa 30 ngày: thông báo in-app tới KSV cùng đơn vị, Admin, BGD; email quản trị tới KSV K1, Admin, BGD (bỏ qua opt-out)
        if (locked.length) {
          locked.forEach(function (entry) {
            var u = entry.user;
            var notifRecs = {}, notifList = [];
            ksvsForUnit(u.org_unit).concat(activeAdmins, activeBgds).forEach(function (r) {
              if (!r || r.status !== 'active' || r.user_id === u.user_id || notifRecs[r.user_id]) return;
              notifRecs[r.user_id] = true;
              notifList.push(r);
            });
            var msg = 'Đã tự động khóa tài khoản ' + u.full_name + ' (' + u.employee_code + ') do ' + entry.days + ' ngày không đăng nhập; chuyển giao ' + entry.reassignedCount + ' việc mở.';
            if (!dryRun) notifList.forEach(function (r) { Q.Notify.send(r.user_id, 'user_auto_locked', u.user_id, msg); });

            var mailTargets = [];
            var leadKsv = leadKsvForUnit(u.org_unit);
            if (leadKsv) mailTargets.push(leadKsv);
            mailTargets.concat(activeAdmins, activeBgds).forEach(function (r) {
              if (!r || r.status !== 'active' || r.user_id === u.user_id) return;
              var b = ensureAlert(r);
              if (!b.seenLock[u.user_id]) {
                b.seenLock[u.user_id] = true;
                b.mgrLocks.push(entry);
              }
            });
          });
        }

        // Xếp tối đa 1 thư/người nhận/ngày (priority = 3, nhúng vào DIGEST nếu có DIGEST buổi sáng)
        if (!dryRun) {
          Object.keys(alertsByUser).forEach(function (uid) {
            var b = alertsByUser[uid];
            if (!b.personalWarn && !b.personalLock && !b.unitWarns.length && !b.mgrLocks.length) return;
            var em = validEmail(b.user);
            if (!em || !Q.MailService) return;
            var dedupeKey = 'INACT_DAILY|' + uid + '|' + today;
            if (existingOutboxKeys[dedupeKey]) return;
            var hasLock = !!b.personalLock || b.mgrLocks.length > 0;
            var msg = formatConsolidatedEmail(b, appUrl);
            Q.MailService.enqueue([{
              dedupeKey: dedupeKey,
              kind: hasLock ? 'INACT_LOCK' : 'INACT_WARN',
              priority: 3,
              taskId: '',
              to: em,
              subject: msg.subject,
              html: msg.html,
              text: msg.text,
              notBefore: notBefore
            }]);
            existingOutboxKeys[dedupeKey] = true;
          });
        }

        if (dryRun) {
          Q.Repo.rollbackBatch();
          return { dryRun: true, warned: warned, locked: locked.map(function (x) { return { userId: x.user.user_id, days: x.days, reassignedCount: x.reassignedCount }; }), skippedAdmins: skippedAdmins };
        }
        Q.Repo.commitBatch();
        Q.Env.flush();
        Q.Repo.flushPendingCache();
        return { dryRun: false, warned: warned, locked: locked.map(function (x) { return { userId: x.user.user_id, days: x.days, reassignedCount: x.reassignedCount }; }), skippedAdmins: skippedAdmins };
      } catch (e) {
        Q.Repo.rollbackBatch();
        throw e;
      }
    });
  };
})(QLCV);

/* ---- 55_Svc_Health.js ---- */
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

/* ---- 80_Pipeline.js ---- */
/**
 * Lớp giao tiếp: đường xử lý chung của mọi request (không biết tới từng action cụ thể).
 *   1) kiểm tra hình dạng request (object, action, params, requestId);
 *   2) xác thực (Q.Auth) và giới hạn tần suất theo email;
 *   3) với thao tác GHI: chạy trong khóa script và dựng lại ngữ cảnh trong khóa (không quyết định trên dữ liệu cũ);
 *   4) đóng gói kết quả thành envelope { ok, data | error, meta } và ghi nhật ký vận hành.
 * Bảng action được truyền vào từ 90_Router.js; module này không phụ thuộc vào nghiệp vụ.
 * Không bao giờ ném lỗi ra ngoài: lỗi hệ thống trả INTERNAL kèm mã tham chiếu, không lộ stack.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;

  var REQ_ID = /^[A-Za-z0-9_-]{8,64}$/;

  /** Giới hạn số request mỗi phút theo người dùng (RATE_LIMIT_PER_MIN). */
  function throttle(email) {
    var Env = Q.Env, k = 'rl:' + Env.sha256(email) + ':' + Math.floor(Env.now().getTime() / 60000);
    var n = parseInt(Env.cacheGet(k) || '0', 10) + 1;
    if (n > Q.Config.RATE_LIMIT_PER_MIN) U.fail('TOO_MANY_REQUESTS', 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít giây.');
    Env.cachePut(k, String(n), 70);
  }

  var Pipeline = Q.Pipeline = Q.Pipeline || {};
  Pipeline.setMetaProvider = function (fn) { Q._metaProvider = fn; };

  /** Xử lý một request đã parse với bảng actions cho trước. Trả về envelope; không ném lỗi. */
  Pipeline.run = function (body, actions) {
    var Env = Q.Env, t0 = Env.now().getTime(), meta = { version: Q.Config.VERSION }, action = null, who = null;
    try {
      if (!body || typeof body !== 'object' || Array.isArray(body)) U.fail('VALIDATION', 'Yêu cầu không hợp lệ.');
      action = body.action;
      var def = typeof action === 'string' && Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
      if (!def) U.fail('NOT_FOUND', 'Hành động không tồn tại.');
      var params = body.params === undefined ? {} : body.params;
      if (!params || typeof params !== 'object' || Array.isArray(params)) U.fail('VALIDATION', 'Tham số không hợp lệ.');

      var requestId = body.requestId;
      if (requestId !== undefined && !REQ_ID.test(String(requestId))) U.fail('VALIDATION', 'requestId không hợp lệ.');
      if (def.write && !requestId) U.fail('VALIDATION', 'Thiếu requestId cho thao tác ghi.');
      meta.requestId = requestId || null;

      Q.Repo.resetCache();
      var ctx = null;
      if (def.auth !== false) {
        var user = Q.Auth.authenticate(body.idToken);
        who = user.email;
        throttle(who);
        ctx = Q.Policy.build(user);
      }
      var data;
      if (def.write && !def.noLock) {
        var postLock = [];
        data = Env.lock(function () {
          var lockT0 = Env.now().getTime();
          // Chỉ làm mới các tab mà action sử dụng (K-03, K-11), giữ lại bảng tham chiếu.
          if (def.tables) Q.Repo.resetTables(def.tables); else Q.Repo.resetCache();
          var fresh = who ? Q.Repo.users.byEmail(who) : null;
          if (!fresh || fresh.status !== 'active') U.fail('FORBIDDEN', 'Tài khoản không hợp lệ hoặc đã bị vô hiệu hóa.');
          ctx = Q.Policy.build(fresh);
          Q.Repo.beginBatch();
          try {
            var res = def.fn(ctx, params, {
              requestId: String(requestId),
              postLock: function (fn) { if (typeof fn === 'function') postLock.push(fn); }
            });
            Q.Repo.commitBatch();
            Env.flush();
            Q.Repo.flushPendingCache();
            meta.lockMs = Env.now().getTime() - lockT0;
            return res;
          } catch (err) {
            Q.Repo.rollbackBatch();
            if (who) Q.UserCache.clear(who);
            meta.lockMs = Env.now().getTime() - lockT0;
            throw err;
          }
        });
        for (var pi = 0; pi < postLock.length; pi++) {
          try { postLock[pi](); } catch (postErr) { Env.logError({ action: action, user: who, message: 'postLock: ' + String(postErr && postErr.message) }); }
        }
      } else {
        // Đọc: dùng bộ đệm đã nạp lúc xác thực (không đặt lại để khỏi đọc lại Users, Roles...).
        data = def.fn(ctx, params, { requestId: requestId });
      }
      meta.serverTime = U.isoNow();
      meta.ms = Env.now().getTime() - t0;
      var st = (Q.SheetDriver && Q.SheetDriver.stats) ? Q.SheetDriver.stats() : null;
      if (st) {
        meta.sheetCalls = st.calls;
        meta.sheetCacheHits = st.cacheHits;
        if (st.retries429) meta.retries429 = st.retries429;
      }
      if (ctx && ctx.user) {
        var cu = Q.UserCache.get(ctx.user.email);
        meta.unread = (cu ? cu.unread_notifications : ctx.user.unread_notifications) || 0;
        if (typeof Q._metaProvider === 'function') {
          var extra = Q._metaProvider(ctx);
          if (extra && extra.dataVer !== undefined) meta.dataVer = extra.dataVer;
        }
      }
      if (who) Env.log({ action: action, user: who, ok: true, ms: meta.ms, lockMs: meta.lockMs || 0, sheetCalls: meta.sheetCalls || 0 });
      if (!(Q.Env.runtime === 'gas' && Q.Config && Q.Config.ENABLE_PERF_RECORD === false) && Q.Perf && Q.Perf.record && action !== 'system.health') {
        Q.Perf.record({ ts: meta.serverTime, action: action, user: who || '', ok: true, code: 'OK', ms: meta.ms, lockMs: meta.lockMs || 0, sheetCalls: meta.sheetCalls || 0, retries429: (st && st.retries429) || 0 });
      }
      return { ok: true, data: data, meta: meta };
    } catch (e) {
      meta.serverTime = U.isoNow();
      var errMs = Env.now().getTime() - t0;
      var errSt = (Q.SheetDriver && Q.SheetDriver.stats) ? Q.SheetDriver.stats() : null;
      if (e instanceof U.AppError) {
        Env.log({ action: action, user: who, ok: false, code: e.code, ms: errMs });
        if (!(Q.Env.runtime === 'gas' && Q.Config && Q.Config.ENABLE_PERF_RECORD === false) && Q.Perf && Q.Perf.record) {
          Q.Perf.record({ ts: meta.serverTime, action: action, user: who || '', ok: false, code: e.code, ms: errMs, lockMs: meta.lockMs || 0, sheetCalls: (errSt && errSt.calls) || 0, retries429: (errSt && errSt.retries429) || 0 });
        }
        if (Q.Perf && Q.Perf.recordError) {
          Q.Perf.recordError({ ts: meta.serverTime, code: e.code, action: action || '' });
        }
        return { ok: false, error: { code: e.code, message: e.message, details: e.details }, meta: meta };
      }
      var errorId = Env.uuid().slice(0, 8);
      Env.logError({ errorId: errorId, action: action, user: who, message: String(e && e.message), stack: String(e && e.stack).slice(0, 800) });
      if (!(Q.Env.runtime === 'gas' && Q.Config && Q.Config.ENABLE_PERF_RECORD === false) && Q.Perf && Q.Perf.record) {
        Q.Perf.record({ ts: meta.serverTime, action: action, user: who || '', ok: false, code: 'INTERNAL', ms: errMs, lockMs: meta.lockMs || 0, sheetCalls: (errSt && errSt.calls) || 0, retries429: (errSt && errSt.retries429) || 0 });
      }
      if (Q.Perf && Q.Perf.recordError) {
        Q.Perf.recordError({ ts: meta.serverTime, code: 'INTERNAL', action: action || '', errorId: errorId });
      }
      return { ok: false, error: { code: 'INTERNAL', message: 'Lỗi hệ thống. Mã tham chiếu: ' + errorId + '. Nếu lặp lại, hãy báo quản trị viên.', details: null }, meta: meta };
    }
  };
})(QLCV);

/* ---- 90_Router.js ---- */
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

/* ---- 95_Setup.js ---- */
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

/* ---- 96_Seed.js ---- */
/* TỆP SINH TỰ ĐỘNG bởi tools/build.js từ data/appsheet-synthetic/*.csv – KHÔNG sửa tay.
 * Chỉ chứa dữ liệu tham chiếu (vai trò, quyền) và dữ liệu TỔNG HỢP (R13). Không có dữ liệu thật. */
QLCV.SeedData = {
 "reference": {
  "Roles": [
   {
    "role_id": "ROL-ADMIN",
    "code": "Admin",
    "name": "Quản trị",
    "description": "Quản lý người dùng và toàn bộ phạm vi thí điểm"
   },
   {
    "role_id": "ROL-BGD",
    "code": "BGD",
    "name": "Ban Giám đốc",
    "description": "Xem phạm vi thí điểm; tạo và giao việc; chỉ đọc khách hàng"
   },
   {
    "role_id": "ROL-KSV",
    "code": "KSV",
    "name": "Kiểm soát viên",
    "description": "Quản lý công việc; duyệt tiến độ; duy trì khách hàng"
   },
   {
    "role_id": "ROL-CBTD",
    "code": "CBTD",
    "name": "Cán bộ tín dụng",
    "description": "Xem và xử lý công việc được giao; gửi tiến độ"
   }
  ],
  "Permissions": [
   {
    "permission_id": "PER-01",
    "code": "task.view",
    "name": "Xem công việc",
    "description": "Xem công việc trong phạm vi được phép"
   },
   {
    "permission_id": "PER-02",
    "code": "task.create",
    "name": "Tạo công việc",
    "description": "Tạo công việc và giao người thực hiện"
   },
   {
    "permission_id": "PER-03",
    "code": "task.update",
    "name": "Cập nhật công việc",
    "description": "Cập nhật phân công và quản trị công việc; lưu trữ thay vì xóa cứng"
   },
   {
    "permission_id": "PER-04",
    "code": "task.transfer",
    "name": "Chuyển giao người thực hiện chính",
    "description": "Đổi CBTD chính của công việc"
   },
   {
    "permission_id": "PER-05",
    "code": "task.start",
    "name": "Bắt đầu công việc",
    "description": "Chuyển công việc được giao sang Đang thực hiện"
   },
   {
    "permission_id": "PER-06",
    "code": "customer.view",
    "name": "Xem khách hàng",
    "description": "Xem khách hàng trong phạm vi được phép"
   },
   {
    "permission_id": "PER-07",
    "code": "customer.maintain",
    "name": "Duy trì khách hàng",
    "description": "Tạo và cập nhật khách hàng; không xóa"
   },
   {
    "permission_id": "PER-08",
    "code": "customer.delete",
    "name": "Xóa khách hàng",
    "description": "Xóa khách hàng"
   },
   {
    "permission_id": "PER-09",
    "code": "progress.submit",
    "name": "Gửi tiến độ",
    "description": "Gửi cập nhật tiến độ cho công việc được giao"
   },
   {
    "permission_id": "PER-10",
    "code": "progress.review",
    "name": "Duyệt tiến độ",
    "description": "Duyệt hoặc từ chối cập nhật tiến độ"
   },
   {
    "permission_id": "PER-11",
    "code": "dashboard.view",
    "name": "Xem bảng điều khiển",
    "description": "Số liệu trong phạm vi được phép"
   },
   {
    "permission_id": "PER-12",
    "code": "dashboard.view_director",
    "name": "Bảng điều khiển Giám đốc",
    "description": "Có điều kiện; chờ xác nhận cho BGD"
   },
   {
    "permission_id": "PER-13",
    "code": "audit.view",
    "name": "Xem nhật ký kiểm toán",
    "description": "Xem nhật ký kiểm toán"
   },
   {
    "permission_id": "PER-14",
    "code": "notification.view",
    "name": "Xem thông báo",
    "description": "Xem thông báo của chính mình"
   },
   {
    "permission_id": "PER-15",
    "code": "user.manage",
    "name": "Quản lý người dùng",
    "description": "Quản lý người dùng; Backup và Restore"
   },
   {
    "permission_id": "PER-16",
    "code": "data.restore",
    "name": "Khôi phục dữ liệu đã lưu trữ",
    "description": "Khôi phục khách hàng và công việc đã lưu trữ"
   }
  ],
  "RolePermissions": [
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-01",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-02",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-03",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-04",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-05",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-06",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-07",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-08",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-09",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-10",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-11",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-12",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-13",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-14",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-15",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-ADMIN",
    "permission_id": "PER-16",
    "created_at": "2026-12-17T00:00:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-01",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-02",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-03",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-05",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-06",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-09",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-11",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-BGD",
    "permission_id": "PER-14",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-01",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-02",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-03",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-04",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-05",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-06",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-07",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-09",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-10",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-11",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-14",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-KSV",
    "permission_id": "PER-16",
    "created_at": "2026-12-17T00:00:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-01",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-02",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-05",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-06",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-09",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-11",
    "created_at": "2026-10-13T07:50:00Z"
   },
   {
    "role_id": "ROL-CBTD",
    "permission_id": "PER-14",
    "created_at": "2026-10-13T07:50:00Z"
   }
  ]
 },
 "demo": {
  "Users": [
   {
    "user_id": "USR-001",
    "email": "admin@example.com",
    "employee_code": "NV-TEST-001",
    "full_name": "Quản trị mẫu",
    "role_id": "ROL-ADMIN",
    "org_unit": "DV-THU-NGHIEM",
    "status": "active",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   },
   {
    "user_id": "USR-002",
    "email": "bgd@example.com",
    "employee_code": "NV-TEST-002",
    "full_name": "Ban giám đốc mẫu",
    "role_id": "ROL-BGD",
    "org_unit": "DV-THU-NGHIEM",
    "status": "active",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   },
   {
    "user_id": "USR-003",
    "email": "ksv01@example.com",
    "employee_code": "NV-TEST-003",
    "full_name": "KSV mẫu 01",
    "role_id": "ROL-KSV",
    "org_unit": "DV-THU-NGHIEM",
    "status": "active",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   },
   {
    "user_id": "USR-004",
    "email": "cbtd01@example.com",
    "employee_code": "NV-TEST-004",
    "full_name": "CBTD mẫu 01",
    "role_id": "ROL-CBTD",
    "org_unit": "DV-THU-NGHIEM",
    "status": "active",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   },
   {
    "user_id": "USR-005",
    "email": "cbtd02@example.com",
    "employee_code": "NV-TEST-005",
    "full_name": "CBTD mẫu 02",
    "role_id": "ROL-CBTD",
    "org_unit": "DV-THU-NGHIEM",
    "status": "active",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   },
   {
    "user_id": "USR-006",
    "email": "cbtd03@example.com",
    "employee_code": "NV-TEST-006",
    "full_name": "CBTD mẫu 03",
    "role_id": "ROL-CBTD",
    "org_unit": "DV-THU-NGHIEM",
    "status": "active",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   },
   {
    "user_id": "USR-007",
    "email": "cbtd-inactive@example.com",
    "employee_code": "NV-TEST-007",
    "full_name": "CBTD không hoạt động mẫu",
    "role_id": "ROL-CBTD",
    "org_unit": "DV-THU-NGHIEM",
    "status": "inactive",
    "created_at": "2026-10-13T07:50:00Z",
    "updated_at": "2026-10-13T07:50:00Z",
    "phone": "",
    "email_optout": ""
   }
  ],
  "Customers": [
   {
    "customer_id": "CUS-001",
    "customer_code": "KH-TEST-001",
    "name": "Khách hàng mẫu A",
    "type": "personal",
    "phone": "0900000001",
    "status": "managed",
    "created_at": "2026-10-13T07:52:00Z",
    "updated_at": "2026-10-13T07:52:00Z",
    "archived_at": "",
    "company_representative": "",
    "email": "",
    "tax_code": "",
    "org_unit": ""
   },
   {
    "customer_id": "CUS-002",
    "customer_code": "KH-TEST-002",
    "name": "Công ty mẫu B",
    "type": "business",
    "phone": "0900000002",
    "status": "new",
    "created_at": "2026-10-13T07:52:00Z",
    "updated_at": "2026-10-13T07:52:00Z",
    "archived_at": "",
    "company_representative": "Người đại diện mẫu B",
    "email": "",
    "tax_code": "0100123456",
    "org_unit": ""
   },
   {
    "customer_id": "CUS-003",
    "customer_code": "KH-TEST-003",
    "name": "Khách hàng mẫu C",
    "type": "personal",
    "phone": "0900000003",
    "status": "managed",
    "created_at": "2026-10-13T07:52:00Z",
    "updated_at": "2026-10-13T07:52:00Z",
    "archived_at": "",
    "company_representative": "",
    "email": "",
    "tax_code": "",
    "org_unit": ""
   }
  ],
  "Tasks": [
   {
    "task_id": "TSK-001",
    "task_code": "CV-TEST-001",
    "customer_id": "CUS-001",
    "title": "Thẩm định hồ sơ mẫu A",
    "description": "Thu thập và kiểm tra hồ sơ mẫu",
    "status": "in_progress",
    "priority": "high",
    "due_at": "2026-10-20",
    "created_by_user_id": "USR-003",
    "completed_at": "",
    "created_at": "2026-10-13T08:10:00Z",
    "updated_at": "2026-10-13T09:30:00Z",
    "archived_at": ""
   },
   {
    "task_id": "TSK-002",
    "task_code": "CV-TEST-002",
    "customer_id": "CUS-002",
    "title": "Kiểm tra tài sản bảo đảm mẫu B",
    "description": "Kiểm tra tài sản theo danh mục mẫu",
    "status": "not_started",
    "priority": "normal",
    "due_at": "2026-10-25",
    "created_by_user_id": "USR-004",
    "completed_at": "",
    "created_at": "2026-10-13T08:20:00Z",
    "updated_at": "2026-10-13T08:20:00Z",
    "archived_at": ""
   },
   {
    "task_id": "TSK-003",
    "task_code": "CV-TEST-003",
    "customer_id": "CUS-003",
    "title": "Thu thập hồ sơ tài chính mẫu C",
    "description": "Thu thập báo cáo tài chính mẫu",
    "status": "completed",
    "priority": "high",
    "due_at": "2026-10-10",
    "created_by_user_id": "USR-001",
    "completed_at": "2026-10-12T10:00:00Z",
    "created_at": "2026-10-09T09:00:00Z",
    "updated_at": "2026-10-12T10:00:00Z",
    "archived_at": ""
   },
   {
    "task_id": "TSK-004",
    "task_code": "CV-TEST-004",
    "customer_id": "CUS-001",
    "title": "Báo cáo tiến độ mẫu D",
    "description": "Báo cáo định kỳ mẫu",
    "status": "not_started",
    "priority": "low",
    "due_at": "2026-10-30",
    "created_by_user_id": "USR-002",
    "completed_at": "",
    "created_at": "2026-10-13T08:30:00Z",
    "updated_at": "2026-10-13T08:30:00Z",
    "archived_at": ""
   }
  ],
  "TaskAssignees": [
   {
    "assignment_id": "ASG-001",
    "task_id": "TSK-001",
    "user_id": "USR-004",
    "assignee_email_snapshot": "cbtd01@example.com",
    "assignment_role": "primary",
    "assigned_at": "2026-10-13T08:10:00Z",
    "active": "TRUE"
   },
   {
    "assignment_id": "ASG-002",
    "task_id": "TSK-001",
    "user_id": "USR-005",
    "assignee_email_snapshot": "cbtd02@example.com",
    "assignment_role": "collaborator",
    "assigned_at": "2026-10-13T08:12:00Z",
    "active": "TRUE"
   },
   {
    "assignment_id": "ASG-003",
    "task_id": "TSK-001",
    "user_id": "USR-006",
    "assignee_email_snapshot": "cbtd03@example.com",
    "assignment_role": "collaborator",
    "assigned_at": "2026-10-13T08:11:00Z",
    "active": "FALSE"
   },
   {
    "assignment_id": "ASG-004",
    "task_id": "TSK-002",
    "user_id": "USR-004",
    "assignee_email_snapshot": "cbtd01@example.com",
    "assignment_role": "primary",
    "assigned_at": "2026-10-13T08:20:00Z",
    "active": "TRUE"
   },
   {
    "assignment_id": "ASG-005",
    "task_id": "TSK-003",
    "user_id": "USR-004",
    "assignee_email_snapshot": "cbtd01@example.com",
    "assignment_role": "primary",
    "assigned_at": "2026-10-09T09:00:00Z",
    "active": "TRUE"
   },
   {
    "assignment_id": "ASG-006",
    "task_id": "TSK-004",
    "user_id": "USR-006",
    "assignee_email_snapshot": "cbtd03@example.com",
    "assignment_role": "primary",
    "assigned_at": "2026-10-13T08:30:00Z",
    "active": "TRUE"
   }
  ],
  "TaskUpdates": [
   {
    "update_id": "UPD-001",
    "task_id": "TSK-001",
    "progress_pct": "30",
    "narrative": "Đã thu thập giấy tờ cơ bản mẫu",
    "submitted_by_user_id": "USR-004",
    "submitted_by_email_snapshot": "cbtd01@example.com",
    "submitted_at": "2026-10-13T09:00:00Z",
    "review_status": "approved",
    "reviewed_by_user_id": "USR-003",
    "reviewed_by_email_snapshot": "ksv01@example.com",
    "reviewed_at": "2026-10-13T09:30:00Z",
    "review_comment": "Đạt"
   },
   {
    "update_id": "UPD-002",
    "task_id": "TSK-001",
    "progress_pct": "60",
    "narrative": "Đang đối chiếu hồ sơ mẫu",
    "submitted_by_user_id": "USR-005",
    "submitted_by_email_snapshot": "cbtd02@example.com",
    "submitted_at": "2026-10-13T10:00:00Z",
    "review_status": "pending",
    "reviewed_by_user_id": "",
    "reviewed_by_email_snapshot": "",
    "reviewed_at": "",
    "review_comment": ""
   },
   {
    "update_id": "UPD-003",
    "task_id": "TSK-003",
    "progress_pct": "80",
    "narrative": "Còn thiếu một chứng từ mẫu",
    "submitted_by_user_id": "USR-004",
    "submitted_by_email_snapshot": "cbtd01@example.com",
    "submitted_at": "2026-10-11T09:00:00Z",
    "review_status": "rejected",
    "reviewed_by_user_id": "USR-003",
    "reviewed_by_email_snapshot": "ksv01@example.com",
    "reviewed_at": "2026-10-11T11:00:00Z",
    "review_comment": "Cần bổ sung chứng từ"
   },
   {
    "update_id": "UPD-004",
    "task_id": "TSK-003",
    "progress_pct": "100",
    "narrative": "Hoàn thành hồ sơ mẫu",
    "submitted_by_user_id": "USR-004",
    "submitted_by_email_snapshot": "cbtd01@example.com",
    "submitted_at": "2026-10-12T09:00:00Z",
    "review_status": "approved",
    "reviewed_by_user_id": "USR-003",
    "reviewed_by_email_snapshot": "ksv01@example.com",
    "reviewed_at": "2026-10-12T10:00:00Z",
    "review_comment": "Đạt"
   }
  ],
  "Notifications": [
   {
    "notification_id": "NTF-001",
    "recipient_user_id": "USR-004",
    "event_type": "task_assigned",
    "source_record_id": "ASG-001",
    "request_or_event_key": "evt-assign-ASG-001",
    "message": "Bạn được giao công việc CV-TEST-001",
    "created_at": "2026-10-13T08:10:00Z",
    "read_at": "2026-10-13T08:15:00Z"
   },
   {
    "notification_id": "NTF-002",
    "recipient_user_id": "USR-003",
    "event_type": "progress_submitted",
    "source_record_id": "UPD-001",
    "request_or_event_key": "evt-submit-UPD-001",
    "message": "Có cập nhật tiến độ chờ duyệt CV-TEST-001",
    "created_at": "2026-10-13T09:00:00Z",
    "read_at": ""
   },
   {
    "notification_id": "NTF-003",
    "recipient_user_id": "USR-004",
    "event_type": "progress_approved",
    "source_record_id": "UPD-001",
    "request_or_event_key": "evt-review-UPD-001",
    "message": "Cập nhật tiến độ CV-TEST-001 đã được duyệt",
    "created_at": "2026-10-13T09:30:00Z",
    "read_at": ""
   },
   {
    "notification_id": "NTF-004",
    "recipient_user_id": "USR-004",
    "event_type": "progress_rejected",
    "source_record_id": "UPD-003",
    "request_or_event_key": "evt-review-UPD-003",
    "message": "Cập nhật tiến độ CV-TEST-003 bị từ chối; xem lý do trong ứng dụng",
    "created_at": "2026-10-11T11:00:00Z",
    "read_at": ""
   }
  ],
  "AuditLogs": [
   {
    "audit_id": "AUD-001",
    "actor_user_id": "USR-001",
    "actor_email_snapshot": "admin@example.com",
    "action": "user.create",
    "entity_type": "User",
    "entity_id": "USR-004",
    "request_or_event_key": "evt-aud-001",
    "created_at": "2026-10-13T07:55:00Z"
   },
   {
    "audit_id": "AUD-002",
    "actor_user_id": "USR-003",
    "actor_email_snapshot": "ksv01@example.com",
    "action": "customer.create",
    "entity_type": "Customer",
    "entity_id": "CUS-001",
    "request_or_event_key": "evt-aud-002",
    "created_at": "2026-10-13T08:00:00Z"
   },
   {
    "audit_id": "AUD-003",
    "actor_user_id": "USR-003",
    "actor_email_snapshot": "ksv01@example.com",
    "action": "task.create",
    "entity_type": "Task",
    "entity_id": "TSK-001",
    "request_or_event_key": "evt-aud-003",
    "created_at": "2026-10-13T08:10:00Z"
   },
   {
    "audit_id": "AUD-004",
    "actor_user_id": "USR-003",
    "actor_email_snapshot": "ksv01@example.com",
    "action": "task.assign",
    "entity_type": "TaskAssignee",
    "entity_id": "ASG-001",
    "request_or_event_key": "evt-aud-004",
    "created_at": "2026-10-13T08:10:00Z"
   },
   {
    "audit_id": "AUD-005",
    "actor_user_id": "USR-004",
    "actor_email_snapshot": "cbtd01@example.com",
    "action": "progress.submit",
    "entity_type": "TaskUpdate",
    "entity_id": "UPD-001",
    "request_or_event_key": "evt-aud-005",
    "created_at": "2026-10-13T09:00:00Z"
   },
   {
    "audit_id": "AUD-006",
    "actor_user_id": "USR-003",
    "actor_email_snapshot": "ksv01@example.com",
    "action": "progress.approve",
    "entity_type": "TaskUpdate",
    "entity_id": "UPD-001",
    "request_or_event_key": "evt-aud-006",
    "created_at": "2026-10-13T09:30:00Z"
   },
   {
    "audit_id": "AUD-007",
    "actor_user_id": "USR-003",
    "actor_email_snapshot": "ksv01@example.com",
    "action": "progress.reject",
    "entity_type": "TaskUpdate",
    "entity_id": "UPD-003",
    "request_or_event_key": "evt-aud-007",
    "created_at": "2026-10-11T11:00:00Z"
   },
   {
    "audit_id": "AUD-008",
    "actor_user_id": "USR-003",
    "actor_email_snapshot": "ksv01@example.com",
    "action": "task.auto_complete",
    "entity_type": "Task",
    "entity_id": "TSK-003",
    "request_or_event_key": "evt-aud-008",
    "created_at": "2026-10-12T10:00:00Z"
   }
  ]
 }
};

/* ---- 97_Bench.js ---- */
/**
 * Đo hiệu năng trên Apps Script thật. CHỈ ĐỌC dữ liệu (không ghi vào Sheets). Chạy từ trình soạn thảo: benchPerformance().
 * Kết quả (JSON) ghi vào Nhật ký thực thi và được trả về. Bật token demo chỉ trong phạm vi một lần chạy này
 * (biến nằm trong bộ nhớ của lần thực thi, tự mất khi kết thúc) để gọi Q.handle đầy đủ: xác thực → throttle → chính sách → hàm nghiệp vụ.
 */
(function (Q) {
  'use strict';
  if (typeof SpreadsheetApp === 'undefined') { Q.Bench = {}; return; }

  function stats(ms) {
    var s = ms.slice().sort(function (a, b) { return a - b; });
    var sum = ms.reduce(function (a, b) { return a + b; }, 0);
    return { n: ms.length, min: s[0], median: s[Math.floor(s.length / 2)], max: s[s.length - 1], avg: Math.round(sum / ms.length) };
  }
  function time(fn, n) {
    var ms = [];
    for (var i = 0; i < n; i++) { var t0 = Date.now(); fn(i); ms.push(Date.now() - t0); }
    return stats(ms);
  }

  Q.Bench = {
    /** spreadsheetId (tùy chọn): cần khi chạy qua API (clasp run), vì khi đó không có bảng tính "đang mở". Chỉ có hiệu lực trong lần chạy này. */
    run: function (spreadsheetId) {
      if (Q.Config && Q.Config.LOCK_TEST_TOOLS) {
        throw new Error('Công cụ Benchmark đã bị khóa trên Live để giảm tải (LOCK_TEST_TOOLS=true).');
      }
      if (!spreadsheetId) return Q.Bench.measure();
      var orig = Q.Env.prop;
      Q.Env.prop = function (k) { return k === 'SPREADSHEET_ID' ? spreadsheetId : orig(k); };
      try { return Q.Bench.measure(); } finally { Q.Env.prop = orig; }
    },
    measure: function () {
      var U = Q.Util, out = { version: Q.Config.VERSION, at: U.isoNow(), tables: {}, requests: {} };
      Q.Store.reset();
      var admin = Q.Store.all('Users').filter(function (u) { return u.role_id === 'ROL-ADMIN' && u.status === 'active'; })[0];
      if (!admin) throw new Error('Chưa có Admin hoạt động. Hãy chạy bootstrapDatabase().');

      // 1) Chi phí đọc từng tab (mỗi lần Store.reset rồi đọc lại hoàn toàn từ Sheets) + kích thước JSON thực tế.
      Q.Schema.names.forEach(function (t) {
        var rows = 0, bytes = 0;
        var st = time(function () {
          Q.Store.reset();
          var list = Q.Store.all(t);
          rows = list.length;
          bytes = JSON.stringify(list).length;
        }, 3);
        out.tables[t] = { rows: rows, bytes: bytes, readMs: st.median };
      });

      // 1b) So sánh XEN KẼ trong cùng lần chạy (loại bỏ dao động theo thời điểm): đọc tab kiểu cũ (3 lượt) và kiểu mới (2 lượt).
      var book = Q.SheetDriver.book(), ab = {};
      ['Users', 'Roles'].forEach(function (t) {
        var sh = book.getSheetByName(t), n = Q.Schema.cols(t).length, a = [], b = [];
        for (var i = 0; i < 6; i++) {
          var t0 = Date.now();                                   // kiểu cũ: tiêu đề, dòng cuối, dữ liệu
          sh.getRange(1, 1, 1, n).getValues();
          var last = sh.getLastRow();
          if (last > 1) sh.getRange(2, 1, last - 1, n).getValues();
          a.push(Date.now() - t0);
          t0 = Date.now();                                       // kiểu mới: dòng cuối, rồi tiêu đề + dữ liệu một lượt
          var last2 = sh.getLastRow();
          sh.getRange(1, 1, Math.max(last2, 1), n).getValues();
          b.push(Date.now() - t0);
        }
        ab[t] = { oldThreeCalls: stats(a), newTwoCalls: stats(b) };
      });
      out.readStrategyAB = ab;

      // 2) Bộ nhớ đệm vai trò/quyền: lạnh (xóa cache) so với ấm.
      var cold = time(function () { Q.Policy.clearReference(); Q.Store.reset(); Q.Policy.build(admin); }, 3);
      Q.Policy.build(admin);
      var warm = time(function () { Q.Store.reset(); Q.Policy.build(admin); }, 5);
      out.referenceCache = { coldBuildMs: cold, warmBuildMs: warm };
      var cc = time(function (i) { Q.Env.cachePut('bench:k', 'v' + i, 30); Q.Env.cacheGet('bench:k'); }, 5);
      out.cacheServiceRoundTripMs = cc;
      try { Q.Env.cacheRemove('bench:k'); } catch (e) { /* bỏ qua */ }

      // 3) Request đầy đủ qua Q.handle (token demo chỉ trong lần chạy này).
      var token = 'demo:' + admin.email, prev = Q.Env.allowDemoTokens;
      Q.Env.allowDemoTokens = true;
      try {
        function req(action, params) { var r = Q.handle({ action: action, idToken: token, params: params || {} }); if (!r.ok) throw new Error(action + ': ' + r.error.code); return r; }
        req('auth.me');   // làm nóng cache
        out.requests['auth.me'] = time(function () { req('auth.me'); }, 5);
        out.requests['task.list (20 dòng)'] = time(function () { req('task.list', { pageSize: 20 }); }, 5);
        out.requests['dashboard.get + dashboard.director (2 request, cách cũ)'] = time(function () { req('dashboard.get'); req('dashboard.director'); }, 5);
        out.requests['dashboard.overview (1 request, cách mới)'] = time(function () { req('dashboard.overview'); }, 5);
        Q.Policy.clearReference();
        out.requests['auth.me khi cache lạnh'] = time(function () { Q.Policy.clearReference(); req('auth.me'); }, 3);
      } finally { Q.Env.allowDemoTokens = prev; }

      console.log(JSON.stringify(out, null, 2));
      return out;
    }
  };
})(QLCV);

function benchPerformance(spreadsheetId) { return QLCV.Bench.run(spreadsheetId); }

/* ---- 98_Backup.js ---- */
/**
 * Hạ tầng sao lưu (R16): sao chép tab tính toán thành một bản Google Sheets trên Drive, và dọn bản cũ.
 * Chỉ chạy trên Apps Script (cần DriveApp). Use case gọi qua 48_Svc_Maintenance.js và dailyBackup() ở 95_Setup.js.
 */
(function (Q) {
  'use strict';
  var U = Q.Util;
  if (typeof SpreadsheetApp === 'undefined') { Q.Backup = {}; return; }

  function book() { return Q.SheetDriver.book(); }

  Q.Backup = {
    run: function (kind) {
      var folderId = Q.Env.prop('BACKUP_FOLDER_ID');
      if (!folderId) U.fail('INTERNAL', 'Chưa cấu hình BACKUP_FOLDER_ID trong Script Properties. Không tạo bản sao lưu ở thư mục gốc Drive.');
      var stamp = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMdd_HHmm');
      var file = DriveApp.getFileById(book().getId());
      var name = 'QLCV_backup_' + kind + '_' + stamp;
      var copy = file.makeCopy(name, DriveApp.getFolderById(folderId));
      var removed = Q.Backup.prune(folderId);
      return { enabled: true, fileId: copy.getId(), name: name, pruned: removed };
    },
    /** Đưa vào thùng rác bản sao lưu cũ hơn BACKUP_RETENTION_DAYS (chỉ trong thư mục sao lưu, theo tiền tố tên). */
    prune: function (folderId) {
      if (!folderId) return 0;
      var cutoff = Date.now() - Q.Config.BACKUP_RETENTION_DAYS * 86400000, n = 0;
      var it = DriveApp.getFolderById(folderId).getFiles();
      while (it.hasNext()) {
        var f = it.next();
        if (f.getName().indexOf('QLCV_backup_') === 0 && f.getDateCreated().getTime() < cutoff) { f.setTrashed(true); n++; }
      }
      return n;
    }
  };
})(QLCV);

/* ---- Env_Memory.js ---- */
/**
 * Môi trường bộ nhớ – dùng cho (1) kiểm thử Node, (2) chế độ demo trong trình duyệt.
 * KHÔNG đẩy lên Apps Script (nằm ngoài backend/src). Cho phép token "demo:<email>" – tuyệt đối không bật ở sản xuất.
 */
(function (Q) {
  'use strict';
  if (typeof SpreadsheetApp !== 'undefined') return;   // đang ở Apps Script: bỏ qua

  var props = {}, cache = {}, fixed = null, tables = {}, clock = 0, flushHook = null, outbox = { emails: [], sms: [] }, mailQuota = 100;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  Q.Env = {
    runtime: 'memory',
    allowDemoTokens: true,
    now: function () { return fixed ? new Date(fixed.getTime() + clock) : new Date(); },
    setNow: function (d) { fixed = d ? new Date(d) : null; clock = 0; },
    advance: function (ms) { clock += ms; },
    prop: function (k) { return Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null; },
    setProp: function (k, v) { if (v === null) delete props[k]; else props[k] = v; },
    lock: function (fn) { return fn(); },
    cacheGet: function (k) { var e = cache[k]; return e && e.exp > Date.now() ? e.v : null; },
    cacheGetAll: function (keys) {
      var out = {}, now = Date.now();
      (keys || []).forEach(function (k) { var e = cache[k]; if (e && e.exp > now) out[k] = e.v; });
      return out;
    },
    cachePut: function (k, v, sec) { cache[k] = { v: v, exp: Date.now() + sec * 1000 }; },
    cacheRemove: function (k) { delete cache[k]; },
    sha256: function (s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'h' + (h >>> 0).toString(16); },
    fetchJson: function () { return { status: 503, json: null }; },
    postJson: function (url, payload) { outbox.sms.push({ url: url, payload: payload }); return { status: 200, json: { ok: true } }; },
    sendEmail: function (to, subject, body, htmlBody, opts) {
      if (mailQuota <= 0) throw new Error('Service invoked too many times for one day: email');
      mailQuota--;
      outbox.emails.push({ to: to, subject: subject, body: body, htmlBody: htmlBody, name: opts && opts.name, replyTo: opts && opts.replyTo });
      return true;
    },
    quotaLeft: function () { return mailQuota; },
    setQuotaLeft: function (n) { mailQuota = Number(n); },
    uuid: function () { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); },
    log: function () {},
    logError: function (o) { if (Q.Env.verbose) console.error(JSON.stringify(o)); },
    flush: function () { if (flushHook) flushHook(); }
  };

  var verSeq = 0;
  function bumpVer(t) {
    if (!t) return;
    Q.Env.cachePut('ver:' + t, 'm' + (++verSeq), 21600);
  }

  Q.MemoryDriver = {
    read: function (t) { return clone(tables[t] || []); },
    append: function (t, row) { (tables[t] = tables[t] || []).push(clone(row)); bumpVer(t); },
    appendMany: function (t, rows) { rows.forEach(function (row) { (tables[t] = tables[t] || []).push(clone(row)); }); bumpVer(t); },
    write: function (t, i, row) { tables[t][i] = clone(row); bumpVer(t); },
    clearTable: function (t) { tables[t] = []; bumpVer(t); },
    versions: function (tableList) {
      var list = tableList || [];
      if (!list.length) return '';
      var keys = list.map(function (t) { return 'ver:' + t; });
      var hit = Q.Env.cacheGetAll(keys) || {};
      return keys.map(function (k) { return hit[k] || '0'; }).join('|');
    }
  };
  Q.Store = Q.makeStore(Q.MemoryDriver);

  Q.Dev = {
    /** Nạp lại dữ liệu mẫu (đồng bộ với tab trong Google Sheets). */
    reset: function () {
      tables = {}; cache = {}; verSeq = 0; outbox = { emails: [], sms: [] }; mailQuota = 100;
      Q.Schema.names.forEach(function (t) { tables[t] = []; });
      var R = Q.SeedData.reference, D = Q.SeedData.demo;
      Object.keys(R).forEach(function (t) { tables[t] = clone(R[t]); });
      Object.keys(D).forEach(function (t) { tables[t] = clone(D[t]); });
      Q.Store.reset();
      Q.Derived.recomputeAll();   // dữ liệu mẫu không có cột dẫn xuất
      Q.Store.reset();
    },
    dump: function () { return clone(tables); },
    load: function (snapshot) { tables = clone(snapshot); cache = {}; Q.Store.reset(); Q.Derived.recomputeAll(); Q.Store.reset(); },
    onFlush: function (fn) { flushHook = fn; },
    outbox: function () { return clone(outbox); },
    seedProps: function (o) { Object.keys(o).forEach(function (k) { props[k] = o[k]; }); }
  };
  Q.Dev.reset();
})(QLCV);
