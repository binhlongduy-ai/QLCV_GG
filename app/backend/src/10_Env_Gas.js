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
