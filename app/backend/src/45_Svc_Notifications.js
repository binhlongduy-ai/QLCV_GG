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
    var emailsQueued = Q.MailService && Q.MailService.enqueueBroadcast
      ? Q.MailService.enqueueBroadcast(ctx, unit, recipients, message, meta.requestId)
      : 0;
    Q.Audit.log(ctx, 'notification.broadcastUnit', 'Unit', unit, key);
    return { sent: sent, emailsQueued: emailsQueued, unit: unit, replayed: false };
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
