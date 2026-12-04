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
})(QLCV);
