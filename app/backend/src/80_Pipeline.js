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
