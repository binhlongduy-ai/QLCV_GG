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
    /** Ghi thêm một dòng; trả null nếu khóa đã tồn tại. */
    log: function (ctx, action, entityType, entityId, key) {
      if (Q.Audit.has(key)) return null;
      return Q.Repo.audit.insert({
        audit_id: Q.Repo.audit.nextId(),
        actor_user_id: ctx.user.user_id,
        actor_email_snapshot: ctx.user.email,
        action: action, entity_type: entityType, entity_id: entityId,
        request_or_event_key: key, created_at: U.isoNow()
      });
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
      try { if (Q.Env.cachePut) Q.Env.cachePut(notifCacheKey(key), '1', (Q.Config && Q.Config.IDEMP_CACHE_SEC) || 21600); } catch (e) { /* bỏ qua */ }
      Q.Derived.onNotificationCreated(recipientId);
      return n;
    },
    /** Gộp nhắc việc: nếu người nhận còn thông báo chưa đọc cùng việc thì cập nhật tại chỗ; ngược lại tạo dòng mới. */
    upsertRemind: function (recipientId, taskId, message, remindCount) {
      var existing = Q.Repo.notifications.forRecipient(recipientId);
      var unreadSame = null, maxSeq = 0;
      var prefix = 'evt-task_reminder-' + taskId + '-' + recipientId;
      existing.forEach(function (r) {
        if (r.event_type === 'task_reminder' && r.source_record_id === taskId) {
          if (!r.read_at) unreadSame = r;
          var k = String(r.request_or_event_key || '');
          if (k === prefix) {
            if (maxSeq < 1) maxSeq = 1;
          } else if (k.indexOf(prefix + '-') === 0) {
            var seq = parseInt(k.slice(prefix.length + 1), 10) || 0;
            if (seq > maxSeq) maxSeq = seq;
          }
        }
      });
      var tag = remindCount && remindCount > 1 ? ' [Nhắc lần ' + remindCount + ']' : '';
      var body = String(message + tag).slice(0, 260);
      if (unreadSame) {
        return Q.Repo.notifications.update(unreadSame.notification_id, { message: body, created_at: U.isoNow() });
      }
      var nextKey = maxSeq === 0 ? prefix : (prefix + '-' + (maxSeq + 1));
      var n = Q.Repo.notifications.insert({
        notification_id: Q.Repo.notifications.nextId(),
        recipient_user_id: recipientId, event_type: 'task_reminder', source_record_id: taskId,
        request_or_event_key: nextKey, message: body, created_at: U.isoNow(), read_at: ''
      });
      Q.Derived.onNotificationCreated(recipientId);
      return n;
    }
  };
})(QLCV);
