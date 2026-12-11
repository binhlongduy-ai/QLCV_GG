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
    return {
      user: { userId: ctx.user.user_id, email: ctx.user.email, fullName: ctx.user.full_name,
        employeeCode: ctx.user.employee_code, orgUnit: ctx.user.org_unit,
        emailOptOut: String(ctx.user.email_optout || '').toUpperCase() === 'Y' },
      role: { code: ctx.role, name: ctx.roleName },
      permissions: Object.keys(ctx.perms).sort(),
      isDirector: ctx.isDirector,
      startView: start,
      unreadNotifications: unreadCount(ctx),
      today: U.today(), serverTime: U.isoNow(), version: Q.Config.VERSION, buildId: Q.Config.BUILD_ID
    };
  };

  function dashboardTasksFor(ctx, orgUnit, assigneeUserId) {
    var unit = (ctx.role === 'KSV' || ctx.role === 'CBTD') ? ctx.user.org_unit : (orgUnit || '');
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
})(QLCV);
