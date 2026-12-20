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
