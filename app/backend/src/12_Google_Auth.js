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
