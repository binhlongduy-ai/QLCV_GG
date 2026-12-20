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
