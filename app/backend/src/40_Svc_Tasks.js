/**
 * Use case: công việc và phân công (R5, R6, R17). Ghi dữ liệu đều idempotent theo requestId.
 * Quy tắc thuần nằm ở Q.Domain; truy cập dữ liệu qua Q.Repo; DTO qua Q.Presenters.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, E = Q.Enums, L = Q.Config.LIMITS, D = Q.Domain;

  function dtoOf(ctx, taskId) { return Q.Presenters.tasks(ctx, [Q.Repo.tasks.find(taskId)])[0]; }
  function optOutWarning(users) {
    var names = (users || []).filter(function (u) {
      return u && String(u.email_optout || '').toUpperCase() === 'Y';
    }).map(function (u) { return u.full_name; });
    return names.length ? ('Lưu ý: ' + names.join(', ') + ' đang tắt nhận Email tự động.') : '';
  }

  var T = Q.TaskService = {};

  /** Danh sách có lọc, tìm kiếm không dấu, sắp xếp và phân trang. Chỉ dựng DTO cho trang đang xem. */
  T.list = function (ctx, p) {
    P.require(ctx, 'task.view');
    p = p || {};
    var today = U.today(), tasks = P.visibleTasks(ctx);
    if (p.status === 'archived') {
      P.require(ctx, 'data.restore');
      tasks = tasks.filter(function (t) { return !!t.archived_at; });
    } else {
      if (U.bool(p.includeArchived)) P.require(ctx, 'data.restore');
      if (!U.bool(p.includeArchived)) tasks = tasks.filter(function (t) { return !t.archived_at; });
      if (p.status) tasks = tasks.filter(function (t) { return t.status === p.status; });
    }
    if (p.priority) tasks = tasks.filter(function (t) { return t.priority === p.priority; });
    if (p.customerId) tasks = tasks.filter(function (t) { return t.customer_id === p.customerId; });
    if ((ctx.role === 'Admin' || ctx.role === 'BGD') && p.orgUnit) {
      var unitIds = P.taskIdsForUnit(p.orgUnit);
      tasks = tasks.filter(function (t) { return !!unitIds[t.task_id]; });
    }
    if (U.bool(p.overdue)) tasks = tasks.filter(function (t) { return D.Task.isLate(t, today); });
    if (U.bool(p.mine)) { var mine = P.assignedTaskIds(ctx.user.user_id); tasks = tasks.filter(function (t) { return mine[t.task_id]; }); }
    if (p.assigneeUserId) { var theirs = P.assignedTaskIds(p.assigneeUserId); tasks = tasks.filter(function (t) { return theirs[t.task_id]; }); }

    if (p.q) {
      var q = U.norm(String(p.q).slice(0, 100));
      tasks = tasks.filter(function (t) {
        var c = Q.Repo.customers.find(t.customer_id);
        return U.norm(t.title + ' ' + t.task_code + ' ' + (c ? c.name : '')).indexOf(q) >= 0;
      });
    }
    var rank = { high: 0, normal: 1, low: 2 }, dir = p.dir === 'desc' ? 'desc' : 'asc';
    var keyFns = {
      dueAt: function (t) { return t.due_at + t.task_code; },
      createdAt: function (t) { return t.created_at + t.task_code; },
      updatedAt: function (t) { return t.updated_at + t.task_code; },
      priority: function (t) { return rank[t.priority] + t.due_at; }
    };
    var by = keyFns[p.sortBy] ? p.sortBy : 'dueAt';
    if (!p.sortBy) dir = 'asc';
    var m = dir === 'desc' ? -1 : 1;
    var openFirst = !p.status && (!p.sortBy || (p.sortBy === 'dueAt' && dir !== 'desc'));
    var keyed = tasks.map(function (t) {
      var prefix = openFirst ? (t.status === 'completed' ? '1|' : '0|') : '';
      return { t: t, k: prefix + keyFns[by](t) };
    });   // khóa tính một lần/dòng
    keyed.sort(function (x, y) { return x.k < y.k ? -m : x.k > y.k ? m : 0; });
    var page = U.paginate(keyed.map(function (e) { return e.t; }), p);
    page.items = Q.Presenters.tasks(ctx, page.items);
    page.mailStatuses = (U.bool(p.includeMail) && Q.MailService) ? Q.MailService.statusMap(page.items.map(function (t) { return t.taskId; })) : {};
    return page;
  };

  /** Chi tiết công việc kèm lịch sử tiến độ, danh sách phân công và cờ "can" cho giao diện. */
  T.get = function (ctx, p) {
    P.require(ctx, 'task.view');
    var t = P.taskOrFail(ctx, p && p.taskId);
    var updates = Q.Repo.updates.forTask(t.task_id);
    var history = Q.Repo.assignments.forTask(t.task_id).map(function (a) {
      var u = Q.Repo.users.find(a.user_id);
      return { assignmentId: a.assignment_id, userId: a.user_id, name: u ? u.full_name : a.assignee_email_snapshot,
        role: a.assignment_role, assignedAt: a.assigned_at, active: a.active };
    });
    var me = ctx.user.user_id;
    var mineActive = history.some(function (h) { return h.userId === me && h.active; });
    var open = D.Task.isOpen(t);
    var cust = Q.Repo.customers.find(t.customer_id);
    var writable = P.canWriteTask(ctx, t.task_id);
    var out = {
      task: Q.Presenters.tasks(ctx, [t])[0],
      mailStatus: (Q.MailService ? Q.MailService.statusMap([t.task_id])[t.task_id] : null) || null,
      updates: Q.Presenters.updates(U.sortBy(updates, function (u) { return u.submitted_at + u.update_id; }, 'desc')),
      assignments: history,
      can: {
        start: open && t.status === 'not_started' && P.has(ctx, 'task.start') && (!P.isScoped(ctx) || mineActive),
        submitProgress: open && P.has(ctx, 'progress.submit') && (!P.isScoped(ctx) || mineActive),
        edit: writable && open && P.has(ctx, 'task.update'),
        transfer: writable && open && P.has(ctx, 'task.transfer'),
        archive: writable && !t.archived_at && P.has(ctx, 'task.update'),
        restore: writable && !!t.archived_at && P.has(ctx, 'data.restore'),
        review: P.has(ctx, 'progress.review'),
        remind: open && ['Admin', 'BGD', 'KSV'].indexOf(ctx.role) >= 0 && (t.priority === 'high' || D.Task.isLate(t, U.today()))
      }
    };
    if (!writable) out.can.write = false;   // chỉ gắn khi bị hạn chế, để giao diện không tự bật lại nút
    if (cust && String(cust.phone || '') === '0000000000') {
      out.customerContact = { customerId: cust.customer_id, code: cust.customer_code, name: cust.name, type: cust.type, phone: cust.phone, email: cust.email || '', taxCode: cust.tax_code || '' };
    }
    return out;
  };

  /** Tạo công việc (R6: CBTD chỉ tạo khi là người phụ trách chính). Thử lại cùng requestId trả về việc đã tạo. */
  T.create = function (ctx, p, meta) {
    P.require(ctx, 'task.create');
    var key = 'evt-task.create-' + meta.requestId;
    var existing = Q.Audit.find(key);
    if (existing) return { task: dtoOf(ctx, existing.entity_id), replayed: true };

    var title = U.str(p.title, { field: 'title', label: 'Tiêu đề', required: true, max: L.title });
    var description = U.str(p.description, { field: 'description', label: 'Mô tả', max: L.description });
    var priority = U.oneOf(p.priority, E.priority, { field: 'priority', label: 'Mức ưu tiên', def: 'normal' });
    var dueAt = U.ymd(p.dueAt, { field: 'dueAt', label: 'Hạn xử lý', required: true });
    if (dueAt < U.today()) U.invalid('dueAt', 'Hạn xử lý không được nằm trong quá khứ.');

    var customer = Q.Repo.customers.find(p.customerId);
    if (!customer || customer.archived_at || !P.canSeeCustomer(ctx, customer.customer_id)) {
      U.invalid('customerId', 'Khách hàng không tồn tại hoặc đã lưu trữ.');
    }
    if (P.isScoped(ctx) && !p.primaryUserId) p.primaryUserId = ctx.user.user_id;
    if (!p.primaryUserId) U.invalid('primaryUserId', 'Cần chọn cán bộ phụ trách chính.');
    D.Task.assertCbtdCreatesForSelf(P.isScoped(ctx), p.primaryUserId, ctx.user.user_id);
    var primary = Q.Assignments.assigneeOrFail(p.primaryUserId, 'primaryUserId');
    P.assertUserInUnitScope(ctx, primary, 'primaryUserId');
    var collab = null;
    if (p.collaboratorUserId) {
      if (P.isScoped(ctx)) U.fail('FORBIDDEN', 'CBTD không tự chọn cán bộ phối hợp; do KSV đơn vị phân công.');
      if (p.collaboratorUserId === p.primaryUserId) U.invalid('collaboratorUserId', 'Người phối hợp phải khác người phụ trách chính.');
      collab = Q.Assignments.assigneeOrFail(p.collaboratorUserId, 'collaboratorUserId');
      P.assertCollaboratorInScope(ctx, primary, collab, 'collaboratorUserId');
    }

    var id = Q.Repo.tasks.nextId(), now = U.isoNow();
    var task = Q.Repo.tasks.insert({
      task_id: id, task_code: D.Codes.taskCodeFor(id), customer_id: customer.customer_id,
      title: title, description: description, status: 'not_started', priority: priority, due_at: dueAt,
      created_by_user_id: ctx.user.user_id, completed_at: '', created_at: now, updated_at: now, archived_at: '',
      approved_progress: 0, pending_updates: 0
    });
    Q.Audit.log(ctx, 'task.create', 'Task', task.task_id, key);
    Q.Assignments.addAssignment(ctx, task, primary, 'primary');
    if (collab) Q.Assignments.addAssignment(ctx, task, collab, 'collaborator');
    if (Q.MailService) Q.MailService.enqueueAssign(ctx, task, primary, collab, { versionTag: 'v1' });
    var resCreate = { task: dtoOf(ctx, task.task_id), replayed: false };
    var warnCreate = optOutWarning([primary, collab]);
    if (warnCreate) resCreate.emailWarning = warnCreate;
    return resCreate;
  };

  /** Sửa thông tin công việc; "hoàn thành" không đặt được bằng tay (R8). Hỗ trợ khóa lạc quan (K-16). */
  T.update = function (ctx, p, meta) {
    P.require(ctx, 'task.update');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    D.Task.assertEditable(task);
    if (p.expectedUpdatedAt && String(p.expectedUpdatedAt) !== String(task.updated_at)) {
      U.fail('CONFLICT', 'Công việc vừa được người khác cập nhật. Vui lòng tải lại.', { current: dtoOf(ctx, task.task_id) });
    }
    var patch = {}, changed = [];
    if (p.title !== undefined) { patch.title = U.str(p.title, { field: 'title', label: 'Tiêu đề', required: true, max: L.title }); changed.push('title'); }
    if (p.description !== undefined) { patch.description = U.str(p.description, { field: 'description', label: 'Mô tả', max: L.description }); changed.push('description'); }
    if (p.priority !== undefined) { patch.priority = U.oneOf(p.priority, E.priority, { field: 'priority', label: 'Mức ưu tiên', required: true }); changed.push('priority'); }
    if (p.dueAt !== undefined) { patch.due_at = U.ymd(p.dueAt, { field: 'dueAt', label: 'Hạn xử lý', required: true }); changed.push('dueAt'); }
    if (p.status !== undefined) {
      D.Task.assertNotCompletedByHand(p.status);
      patch.status = U.oneOf(p.status, E.manualTaskStatus, { field: 'status', label: 'Trạng thái', required: true });
      changed.push('status');
    }
    if (!changed.length) U.invalid(null, 'Không có thay đổi nào để lưu.');
    patch.updated_at = U.isoNow();
    Q.Repo.tasks.update(task.task_id, patch);
    Q.Audit.log(ctx, 'task.update', 'Task', task.task_id, 'evt-task.update-' + meta.requestId);
    return { task: dtoOf(ctx, task.task_id) };
  };

  /** CBTD được giao bắt đầu công việc: not_started -> in_progress. */
  T.start = function (ctx, p, meta) {
    P.require(ctx, 'task.start');
    var task = P.taskOrFail(ctx, p.taskId);
    D.Task.assertEditable(task);
    if (P.isScoped(ctx) && !P.isAssignee(ctx, task.task_id)) U.fail('FORBIDDEN', 'Bạn không được giao công việc này.');
    if (task.status !== 'not_started') U.fail('CONFLICT', 'Công việc đã được bắt đầu.');
    Q.Repo.tasks.update(task.task_id, { status: 'in_progress', updated_at: U.isoNow() });
    return { task: dtoOf(ctx, task.task_id) };
  };

  /** R17: chuyển giao người thực hiện chính. */
  T.transfer = function (ctx, p, meta) {
    P.require(ctx, 'task.transfer');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    D.Task.assertEditable(task);
    var next = Q.Assignments.assigneeOrFail(p.newPrimaryUserId, 'newPrimaryUserId');
    P.assertUserInUnitScope(ctx, next, 'newPrimaryUserId');
    var active = Q.Assignments.activeOf(task.task_id);
    var cur = D.Assignment.primaryOf(active);
    var curUser = cur && Q.Repo.users.find(cur.user_id);
    if (curUser && !P.sameUnit(curUser.org_unit, next.org_unit)) {
      U.invalid('newPrimaryUserId', 'Chỉ được chuyển giao cho cán bộ (KSV/CBTD) trong cùng đơn vị.');
    }
    if (cur && cur.user_id === next.user_id) U.invalid('newPrimaryUserId', 'Người này đang là người phụ trách chính.');
    var key = 'evt-task.transfer-' + meta.requestId;
    if (Q.Audit.has(key)) return { task: dtoOf(ctx, task.task_id), replayed: true };

    active.forEach(function (a) {
      // Người nhận việc đang là người phối hợp thì thôi phối hợp để không trùng vai.
      if (a.assignment_role === 'primary' || a.user_id === next.user_id) Q.Assignments.deactivate(a);
    });
    Q.Assignments.addAssignment(ctx, task, next, 'primary');
    var upTask = Q.Repo.tasks.update(task.task_id, { updated_at: U.isoNow() });
    Q.Audit.log(ctx, 'task.transfer', 'Task', task.task_id, key);
    if (Q.MailService) {
      Q.MailService.cancelForTask(task.task_id);
      var activeAfter = Q.Assignments.activeOf(task.task_id);
      var colAfter = D.Assignment.collaboratorOf(activeAfter);
      Q.MailService.enqueueAssign(ctx, upTask, next, colAfter ? Q.Repo.users.find(colAfter.user_id) : null, { versionTag: upTask.updated_at });
    }
    var resTr = { task: dtoOf(ctx, task.task_id), replayed: false };
    var warnTr = optOutWarning([next]);
    if (warnTr) resTr.emailWarning = warnTr;
    return resTr;
  };

  /** Đặt hoặc gỡ người phối hợp (một người tối đa). */
  T.setCollaborator = function (ctx, p, meta) {
    P.require(ctx, 'task.update');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    D.Task.assertEditable(task);
    var active = Q.Assignments.activeOf(task.task_id);
    var primary = D.Assignment.primaryOf(active);
    var oldC = D.Assignment.collaboratorOf(active);
    var next = null;
    var primaryUser = primary && Q.Repo.users.find(primary.user_id);
    if (p.userId) {
      next = Q.Assignments.assigneeOrFail(p.userId, 'userId');
      P.assertCollaboratorInScope(ctx, primaryUser, next, 'userId');
      D.Assignment.assertCollaboratorDiffers(primary, next.user_id);
      if (oldC && oldC.user_id === next.user_id) return { task: dtoOf(ctx, task.task_id) };
    }
    if (oldC) Q.Assignments.deactivate(oldC);
    if (next) Q.Assignments.addAssignment(ctx, task, next, 'collaborator');
    var upCol = Q.Repo.tasks.update(task.task_id, { updated_at: U.isoNow() });
    Q.Audit.log(ctx, 'task.update', 'Task', task.task_id, 'evt-task.collab-' + meta.requestId);
    if (Q.MailService && next && primaryUser) Q.MailService.enqueueAssign(ctx, upCol, primaryUser, next, { versionTag: upCol.updated_at });
    var resCol = { task: dtoOf(ctx, task.task_id) };
    var warnCol = optOutWarning([next]);
    if (warnCol) resCol.emailWarning = warnCol;
    return resCol;
  };

  /** Lưu trữ / khôi phục (không xóa cứng). Khi khôi phục: giữ trạng thái & tiến độ cuối, cho phép giao lại CBTD và đồng thời khôi phục khách hàng nếu đang lưu trữ. */
  T.archive = function (ctx, p, meta) {
    var archive = p.archived === undefined ? true : U.bool(p.archived);
    P.require(ctx, archive ? 'task.update' : 'data.restore');
    var task = P.taskOrFail(ctx, p.taskId);
    P.assertCanWriteTask(ctx, task.task_id);
    if (archive && !!task.archived_at) return { task: dtoOf(ctx, task.task_id) };
    if (!archive && !task.archived_at) return { task: dtoOf(ctx, task.task_id) };

    var now = U.isoNow();
    if (archive) {
      Q.Repo.tasks.update(task.task_id, { archived_at: now, updated_at: now });
      Q.Audit.log(ctx, 'task.archive', 'Task', task.task_id, 'evt-task.archive-' + meta.requestId);
      if (Q.MailService) Q.MailService.cancelForTask(task.task_id);
      return { task: dtoOf(ctx, task.task_id) };
    }

    var cust = Q.Repo.customers.find(task.customer_id);
    if (cust && !P.canSeeCustomer(ctx, cust.customer_id)) {
      U.fail('NOT_FOUND', 'Không tìm thấy khách hàng.');
    }

    var active = Q.Assignments.activeOf(task.task_id);
    var curPrimary = D.Assignment.primaryOf(active);
    var curCollab = D.Assignment.collaboratorOf(active);
    var primaryUser = curPrimary ? Q.Repo.users.find(curPrimary.user_id) : null;

    if (p.primaryUserId && (!curPrimary || curPrimary.user_id !== p.primaryUserId)) {
      var nextPrimary = Q.Assignments.assigneeOrFail(p.primaryUserId, 'primaryUserId');
      P.assertUserInUnitScope(ctx, nextPrimary, 'primaryUserId');
      active.forEach(function (a) {
        if (a.assignment_role === 'primary' || a.user_id === nextPrimary.user_id) Q.Assignments.deactivate(a);
      });
      Q.Assignments.addAssignment(ctx, task, nextPrimary, 'primary');
      Q.Audit.log(ctx, 'task.transfer', 'Task', task.task_id, 'evt-task.restore-transfer-' + meta.requestId);
      primaryUser = nextPrimary;
      active = Q.Assignments.activeOf(task.task_id);
      curCollab = D.Assignment.collaboratorOf(active);
    } else if (!primaryUser || primaryUser.status !== 'active') {
      U.invalid('primaryUserId', 'CBTD phụ trách chính hiện không còn hoạt động; vui lòng chọn CBTD khác.');
    }

    if (p.collaboratorUserId !== undefined) {
      var nextCollabId = p.collaboratorUserId || '';
      var curCollabId = curCollab ? curCollab.user_id : '';
      if (nextCollabId !== curCollabId) {
        if (curCollab) Q.Assignments.deactivate(curCollab);
        if (nextCollabId) {
          var nextCollab = Q.Assignments.assigneeOrFail(nextCollabId, 'collaboratorUserId');
          P.assertCollaboratorInScope(ctx, primaryUser, nextCollab, 'collaboratorUserId');
          D.Assignment.assertCollaboratorDiffers(D.Assignment.primaryOf(active), nextCollab.user_id);
          Q.Assignments.addAssignment(ctx, task, nextCollab, 'collaborator');
        }
      }
    }

    Q.Repo.tasks.update(task.task_id, { archived_at: '', updated_at: now });
    Q.Audit.log(ctx, 'task.restore', 'Task', task.task_id, 'evt-task.archive-' + meta.requestId);

    var restoredCustomer = false;
    if (cust && cust.archived_at) {
      Q.Repo.customers.update(cust.customer_id, { archived_at: '', updated_at: now });
      Q.Audit.log(ctx, 'customer.restore', 'Customer', cust.customer_id, 'evt-task.restore-cust-' + cust.customer_id + '-' + meta.requestId);
      restoredCustomer = true;
    }

    var out = { task: dtoOf(ctx, task.task_id) };
    if (restoredCustomer) out.restoredCustomer = true;
    return out;
  };

  /** Nhắc việc / cảnh báo đến CBTD và người phối hợp đối với việc ưu tiên cao hoặc quá hạn (Admin/BGD/KSV). */
  T.remind = function (ctx, p, meta) {
    if (['Admin', 'BGD', 'KSV'].indexOf(ctx.role) < 0) {
      U.fail('FORBIDDEN', 'Bạn không có quyền gửi nhắc việc.');
    }
    var task = P.taskOrFail(ctx, p && p.taskId);
    D.Task.assertEditable(task);
    var late = D.Task.isLate(task, U.today());
    if (task.priority !== 'high' && !late) {
      U.fail('CONFLICT', 'Chỉ gửi nhắc việc đối với công việc ưu tiên cao hoặc quá hạn.');
    }
    var key = 'evt-task.remind-' + meta.requestId;
    if (Q.Audit.has(key)) return { notified: 0, emailsSent: 0, smsSent: 0, smsStatus: 'replayed', replayed: true };
    var note = U.str(p && p.note, { field: 'note', label: 'Ghi chú nhắc việc', max: 500 });
    var active = Q.Assignments.activeOf(task.task_id), sent = 0, seen = {}, notifyIds = [];
    var tag = late ? 'Quá hạn' : 'Ưu tiên cao';
    var shortTitle = Q.Notify.shortText ? Q.Notify.shortText(task.title, 50) : String(task.title || '').slice(0, 50);
    var shortNote = note ? (Q.Notify.shortText ? Q.Notify.shortText(note, 80) : note.slice(0, 80)) : '';
    var msg = 'Nhắc [' + tag + '] ' + task.task_code + ': ' + shortTitle + ' (hạn ' + task.due_at + ')' + (shortNote ? ' — ' + shortNote : '');

    var primaryA = D.Assignment.primaryOf(active), collabA = D.Assignment.collaboratorOf(active);
    var primaryUser = primaryA ? Q.Repo.users.find(primaryA.user_id) : null;
    var unit = (primaryUser && primaryUser.org_unit) || ctx.user.org_unit || '';

    var mailUsers = [], smsRecipients = [];
    active.forEach(function (a) {
      var u = Q.Repo.users.find(a.user_id);
      if (u && u.status === 'active') {
        mailUsers.push(u);
        smsRecipients.push(u);
      }
      if (a.user_id === ctx.user.user_id || seen[a.user_id]) return;
      seen[a.user_id] = true;
      notifyIds.push(a.user_id);
    });

    // KSV cùng đơn vị vẫn nhận thông báo trong app (không gửi Email để tiết kiệm quota 100 lượt/ngày).
    var ksvRoleId = Q.Repo.roles.idByCode('KSV');
    if (unit && ksvRoleId) {
      Q.Repo.users.byRole(ksvRoleId).forEach(function (ku) {
        if (ku.status !== 'active' || !P.sameUnit(ku.org_unit, unit)) return;
        if (ku.user_id !== ctx.user.user_id && !seen[ku.user_id]) {
          seen[ku.user_id] = true;
          notifyIds.push(ku.user_id);
        }
      });
    }

    var mailRes = Q.MailService ? Q.MailService.enqueueRemind(ctx, task, mailUsers, note) : { queued: 0, remindCount: 1 };
    var remindTag = mailRes.remindCount && mailRes.remindCount > 1 ? ' [Nhắc lần ' + mailRes.remindCount + ']' : '';
    var remindMsg = msg + remindTag;
    notifyIds.forEach(function (uid) {
      if (Q.Notify.upsert ? Q.Notify.upsert(uid, 'task_reminder', task.task_id, remindMsg) : Q.Notify.send(uid, 'task_reminder', task.task_id, remindMsg)) {
        sent++;
      }
    });
    var smsRes = { smsSent: 0, smsStatus: 'not_configured' };
    if (Q.NotifyExternal && Q.NotifyExternal.sendSmsReminders) {
      if (meta && meta.postLock && Q.Env.runtime === 'gas') {
        meta.postLock(function () {
          Q.NotifyExternal.sendSmsReminders({ task: task, late: late, smsRecipients: smsRecipients });
        });
        smsRes = { smsSent: 0, smsStatus: 'queued' };
      } else {
        smsRes = Q.NotifyExternal.sendSmsReminders({ task: task, late: late, smsRecipients: smsRecipients });
      }
    }

    Q.Audit.log(ctx, 'task.remind', 'Task', task.task_id, key);
    var resRem = {
      notified: sent,
      emailsSent: mailRes.queued,
      queuedEmails: mailRes.queued,
      remindCount: mailRes.remindCount,
      mail: { status: mailRes.queued ? 'QUEUED' : 'SKIPPED' },
      smsSent: smsRes.smsSent,
      smsStatus: smsRes.smsStatus,
      replayed: false
    };
    var warnRem = optOutWarning(mailUsers);
    if (warnRem) resRem.emailWarning = warnRem;
    return resRem;
  };
})(QLCV);
