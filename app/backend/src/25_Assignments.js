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
      Q.Audit.log(ctx, 'task.assign', 'TaskAssignee', a.assignment_id, 'evt-task.assign-' + a.assignment_id);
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
