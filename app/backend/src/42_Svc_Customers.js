/**
 * Use case: khách hàng (R9, R17). Không có dư nợ, nhóm nợ hay thông tin tín dụng (R9, R13).
 * Trường "Người đại diện công ty" chỉ có ở khách hàng doanh nghiệp (R17). Xóa = lưu trữ (xóa mềm).
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, L = Q.Config.LIMITS, E = Q.Enums, D = Q.Domain;

  /** Kiểm tra và chuẩn hóa các trường khách hàng từ tham số. partial=true: chỉ các trường có mặt trong p. */
  function fields(p, partial) {
    var out = {};
    function has(k) { return p[k] !== undefined; }
    if (!partial || has('name')) out.name = U.str(p.name, { field: 'name', label: 'Tên khách hàng', required: true, max: L.name });
    if (!partial || has('type')) out.type = U.oneOf(p.type, E.customerType, { field: 'type', label: 'Loại khách hàng', required: true });
    if (!partial || has('phone')) out.phone = U.str(p.phone, { field: 'phone', label: 'Số điện thoại', required: true, max: L.phone, pattern: /^[0-9+\s().-]{8,20}$/ });
    if (has('email')) out.email = p.email ? U.email(p.email, { field: 'email' }) : '';
    if (has('taxCode')) out.tax_code = U.str(p.taxCode, { field: 'taxCode', label: 'Mã số thuế', max: 20, pattern: /^[0-9-]{10,20}$/ });
    if (has('orgUnit')) out.org_unit = U.str(p.orgUnit, { field: 'orgUnit', label: 'Đơn vị', max: L.org });
    if (!partial || has('status')) out.status = U.oneOf(p.status, E.customerStatus, { field: 'status', label: 'Nhóm khách hàng', def: 'new' });
    if (has('companyRepresentative')) out.company_representative = U.str(p.companyRepresentative, { field: 'companyRepresentative', label: 'Người đại diện', max: L.name });
    return out;
  }

  var C = Q.CustomerService = {};

  C.list = function (ctx, p) {
    P.require(ctx, 'customer.view');
    p = p || {};
    var archivedOnly = U.bool(p.archivedOnly);
    var includeArchived = U.bool(p.includeArchived);
    if (archivedOnly || includeArchived) P.require(ctx, 'data.restore');
    var rows = P.visibleCustomers(ctx);
    if (archivedOnly) {
      rows = rows.filter(function (c) { return !!c.archived_at; });
    } else if (!includeArchived) {
      rows = rows.filter(function (c) { return !c.archived_at; });
    }
    if (ctx.role === 'Admin' && p.orgUnit === '__EMPTY__') {
      rows = rows.filter(function (c) { return !c.org_unit; });
    } else if ((ctx.role === 'Admin' || ctx.role === 'BGD') && p.orgUnit) {
      rows = P.filterCustomersByUnit(rows, p.orgUnit);
    }
    if (p.assigneeUserId) {
      var targetUser = Q.Repo.users.find(p.assigneeUserId);
      if (!targetUser || (P.isUnitScoped(ctx) && !P.sameUnit(targetUser.org_unit, ctx.user.org_unit))) {
        rows = [];
      } else {
        var theirTaskIds = P.assignedTaskIds(p.assigneeUserId);
        var custIdsForUser = {};
        Q.Repo.tasks.all().forEach(function (t) {
          if (!t.archived_at && theirTaskIds[t.task_id]) custIdsForUser[t.customer_id] = true;
        });
        rows = rows.filter(function (c) { return !!custIdsForUser[c.customer_id]; });
      }
    }
    if (p.type) rows = rows.filter(function (c) { return c.type === p.type; });
    if (p.status) rows = rows.filter(function (c) { return c.status === p.status; });
    if (p.q) {
      var q = U.norm(String(p.q).slice(0, 100));
      rows = rows.filter(function (c) { return U.norm(c.name + ' ' + c.customer_code + ' ' + c.phone).indexOf(q) >= 0; });
    }
    rows = U.sortBy(rows, function (c) { return U.norm(c.name); }, 'asc');
    var page = U.paginate(rows, p);
    page.items = page.items.map(function (c) {
      var dto = Q.Presenters.customer(c);
      if (archivedOnly) {
        dto.archivedTaskCount = Q.Repo.tasks.byCustomer(c.customer_id).filter(function (t) { return !!t.archived_at; }).length;
      }
      return dto;
    });
    return page;
  };

  C.get = function (ctx, p) {
    P.require(ctx, 'customer.view');
    var c = P.customerOrFail(ctx, p && p.customerId);
    var tasks = P.visibleTasks(ctx).filter(function (t) { return t.customer_id === c.customer_id && !t.archived_at; });
    return { customer: Q.Presenters.customer(c), tasks: Q.Presenters.tasks(ctx, tasks) };
  };

  C.create = function (ctx, p, meta) {
    P.require(ctx, 'customer.maintain');
    var key = 'evt-customer.create-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) return { customer: Q.Presenters.customer(Q.Repo.customers.find(dup.entity_id)), replayed: true };

    var f = fields(p, false);
    D.Customer.assertRepresentativeAllowed(f.type, f.company_representative);
    D.Customer.assertTaxCodeAllowed(f.type, f.tax_code);
    if (ctx.role !== 'Admin' && ctx.role !== 'BGD') f.org_unit = ctx.user.org_unit || '';
    var id = Q.Repo.customers.nextId(), code;
    if (p.customerCode) {
      code = U.str(p.customerCode, { field: 'customerCode', label: 'Mã khách hàng', max: 30, pattern: /^[A-Za-z0-9_-]{3,30}$/ });
    } else {
      code = D.Codes.customerCodeFor(id);
    }
    if (Q.Repo.customers.byCode(code).length) U.invalid('customerCode', 'Mã khách hàng đã tồn tại.');
    var now = U.isoNow();
    var c = Q.Repo.customers.insert({
      customer_id: id, customer_code: code, name: f.name, type: f.type, phone: f.phone, status: f.status,
      created_at: now, updated_at: now, company_representative: f.company_representative || '', archived_at: '',
      email: f.email || '', tax_code: f.tax_code || '', org_unit: f.org_unit || ''
    });
    Q.Audit.log(ctx, 'customer.create', 'Customer', c.customer_id, key);
    return { customer: Q.Presenters.customer(c), replayed: false };
  };

  C.update = function (ctx, p, meta) {
    P.require(ctx, 'customer.maintain');
    var c = P.customerOrFail(ctx, p.customerId);
    if (c.archived_at) U.fail('CONFLICT', 'Khách hàng đã được lưu trữ.');
    if (p.expectedUpdatedAt && String(p.expectedUpdatedAt) !== String(c.updated_at)) {
      U.fail('CONFLICT', 'Thông tin khách hàng vừa được người khác cập nhật. Vui lòng tải lại.', { current: Q.Presenters.customer(c) });
    }
    var f = fields(p, true);
    var type = f.type || c.type;
    if (type === 'personal') {
      D.Customer.assertRepresentativeAllowed(type, f.company_representative);
      D.Customer.assertTaxCodeAllowed(type, f.tax_code);
      if (f.type === 'personal') { f.company_representative = ''; f.tax_code = ''; }   // đổi sang cá nhân thì xóa trường doanh nghiệp
    }
    if (ctx.role !== 'Admin' && ctx.role !== 'BGD') delete f.org_unit;
    if (!Object.keys(f).length) U.invalid(null, 'Không có thay đổi nào để lưu.');
    f.updated_at = U.isoNow();
    var up = Q.Repo.customers.update(c.customer_id, f);
    Q.Audit.log(ctx, 'customer.update', 'Customer', c.customer_id, 'evt-customer.update-' + meta.requestId);
    return { customer: Q.Presenters.customer(up) };
  };

  /** Lưu trữ khách hàng: mặc định chặn khi còn công việc mở trừ khi truyền archiveTasks=true. */
  C.archive = function (ctx, p, meta) {
    P.require(ctx, 'customer.delete');
    var c = Q.Repo.customers.find(p.customerId);
    if (!c) U.fail('NOT_FOUND', 'Không tìm thấy khách hàng.');
    var open = Q.Repo.tasks.byCustomer(c.customer_id).filter(function (t) { return D.Task.isOpen(t); });
    var archive = p.archived === undefined ? true : U.bool(p.archived);
    var archiveTasks = U.bool(p.archiveTasks);
    if (archive && open.length && !archiveTasks) U.fail('CONFLICT', 'Khách hàng còn ' + open.length + ' công việc chưa hoàn thành, không thể lưu trữ.');
    if (archive === !!c.archived_at && !(archive && archiveTasks && open.length)) return { customer: Q.Presenters.customer(c) };
    var now = U.isoNow(), archivedTaskCount = 0;
    if (archive && archiveTasks && open.length) {
      open.forEach(function (t) { P.assertCanWriteTask(ctx, t.task_id); });
      open.forEach(function (t) {
        Q.Repo.tasks.update(t.task_id, { archived_at: now, updated_at: now });
        Q.Audit.log(ctx, 'task.archive', 'Task', t.task_id, 'evt-customer.archive-task-' + t.task_id + '-' + meta.requestId);
      });
      archivedTaskCount = open.length;
    }
    var up = archive === !!c.archived_at ? c : Q.Repo.customers.update(c.customer_id, { archived_at: archive ? now : '', updated_at: now });
    if (archive !== !!c.archived_at) {
      Q.Audit.log(ctx, archive ? 'customer.archive' : 'customer.restore', 'Customer', c.customer_id, 'evt-customer.archive-' + meta.requestId);
    }
    var out = { customer: Q.Presenters.customer(up) };
    if (archivedTaskCount > 0) out.archivedTaskCount = archivedTaskCount;
    return out;
  };

  /** Kiểm tra trước các công việc lưu trữ đi kèm khi khôi phục khách hàng. */
  function inspectCustomerRestore(c, targetUnit) {
    var archivedTasks = Q.Repo.tasks.byCustomer(c.customer_id).filter(function (t) { return !!t.archived_at; });
    var openCount = 0, completedCount = 0, invalidTasks = [];
    archivedTasks.forEach(function (t) {
      if (t.status !== 'completed') {
        openCount++;
        var active = Q.Assignments.activeOf(t.task_id);
        var primary = D.Assignment.primaryOf(active);
        var primaryUser = primary ? Q.Repo.users.find(primary.user_id) : null;
        var reason = '';
        if (!primaryUser) reason = 'missing_primary';
        else if (primaryUser.status !== 'active') reason = 'inactive_primary';
        else if (targetUnit && !P.sameUnit(primaryUser.org_unit, targetUnit)) reason = 'cross_unit_primary';
        if (reason) {
          invalidTasks.push({
            taskId: t.task_id,
            taskCode: t.task_code,
            title: t.title,
            reason: reason,
            primaryUserId: primaryUser ? primaryUser.user_id : '',
            primaryName: primaryUser ? primaryUser.full_name : ''
          });
        }
      } else {
        completedCount++;
      }
    });
    return { archivedTasks: archivedTasks, openCount: openCount, completedCount: completedCount, invalidTasks: invalidTasks };
  }

  /** Xem trước số công việc lưu trữ và danh sách việc mở cần giao lại CBTD trước khi khôi phục khách hàng. */
  C.restorePreview = function (ctx, p) {
    P.require(ctx, 'data.restore');
    var c = P.customerOrFail(ctx, p && p.customerId);
    var targetUnit = P.isUnitScoped(ctx) ? (c.org_unit || ctx.user.org_unit || '') : (c.org_unit || '');
    var info = inspectCustomerRestore(c, targetUnit);
    return {
      customerId: c.customer_id,
      orgUnit: c.org_unit || '',
      openCount: info.openCount,
      completedCount: info.completedCount,
      invalidTasks: info.invalidTasks
    };
  };

  /** Khôi phục khách hàng đã lưu trữ kèm toàn bộ công việc lưu trữ (Tasks trước, Customers sau cùng). */
  C.restore = function (ctx, p, meta) {
    P.require(ctx, 'data.restore');
    var c = P.customerOrFail(ctx, p && p.customerId);
    var key = 'evt-customer.restore-' + meta.requestId;
    if (Q.Audit.has(key)) return { customer: Q.Presenters.customer(c), replayed: true };
    if (!c.archived_at) return { customer: Q.Presenters.customer(c), restoredTaskCount: 0 };

    var nextOrgUnit = '';
    if (p.orgUnit !== undefined && p.orgUnit !== '') {
      if (ctx.role !== 'Admin') U.fail('FORBIDDEN', 'Chỉ Admin mới được gắn đơn vị khi khôi phục khách hàng.');
      if (c.org_unit) U.invalid('orgUnit', 'Khách hàng đã có đơn vị.');
      nextOrgUnit = U.oneOf(p.orgUnit, E.orgUnits, { field: 'orgUnit', label: 'Đơn vị', required: true });
    }
    var targetUnit = P.isUnitScoped(ctx) ? (c.org_unit || ctx.user.org_unit || '') : (nextOrgUnit || c.org_unit || '');
    var info = inspectCustomerRestore(c, targetUnit);
    // Khôi phục khách hàng cũng khôi phục (và có thể giao lại) công việc nên áp cùng quyền ghi.
    info.archivedTasks.forEach(function (t) { P.assertCanWriteTask(ctx, t.task_id); });

    var fallbackUser = null;
    if (info.invalidTasks.length > 0) {
      if (!p.fallbackPrimaryUserId) {
        U.invalid('fallbackPrimaryUserId', 'Vui lòng chọn CBTD phụ trách thay thế cho các công việc đang mở.');
      }
      fallbackUser = Q.Assignments.assigneeOrFail(p.fallbackPrimaryUserId, 'fallbackPrimaryUserId');
      if (targetUnit && !P.sameUnit(fallbackUser.org_unit, targetUnit)) {
        U.invalid('fallbackPrimaryUserId', 'CBTD thay thế phải thuộc đơn vị ' + targetUnit + '.');
      }
    }

    var invalidMap = {};
    info.invalidTasks.forEach(function (it) { invalidMap[it.taskId] = true; });
    var now = U.isoNow(), restoredTaskCount = 0;

    info.archivedTasks.forEach(function (t) {
      var active = Q.Assignments.activeOf(t.task_id);
      if (invalidMap[t.task_id] && fallbackUser) {
        active.forEach(function (a) {
          if (a.assignment_role === 'primary' || a.user_id === fallbackUser.user_id) Q.Assignments.deactivate(a);
        });
        Q.Assignments.addAssignment(ctx, t, fallbackUser, 'primary');
        Q.Audit.log(ctx, 'task.transfer', 'Task', t.task_id, 'evt-customer.restore-transfer-' + t.task_id + '-' + meta.requestId);
        active = Q.Assignments.activeOf(t.task_id);
      }
      var col = D.Assignment.collaboratorOf(active);
      if (col) {
        var colUser = Q.Repo.users.find(col.user_id);
        if (!colUser || colUser.status !== 'active' || (targetUnit && !P.sameUnit(colUser.org_unit, targetUnit))) {
          Q.Assignments.deactivate(col);
        }
      }
      Q.Repo.tasks.update(t.task_id, { archived_at: '', updated_at: now });
      Q.Audit.log(ctx, 'task.restore', 'Task', t.task_id, 'evt-customer.restore-task-' + t.task_id + '-' + meta.requestId);
      restoredTaskCount++;
    });

    var custPatch = { archived_at: '', updated_at: now };
    if (nextOrgUnit) custPatch.org_unit = nextOrgUnit;
    var up = Q.Repo.customers.update(c.customer_id, custPatch);
    Q.Audit.log(ctx, 'customer.restore', 'Customer', c.customer_id, key);
    return { customer: Q.Presenters.customer(up), restoredTaskCount: restoredTaskCount };
  };

  /** Bổ sung nhanh SĐT / Email / MST từ màn hình Chi tiết công việc khi KH đang dùng SĐT mặc định 0000000000. */
  C.quickUpdateContact = function (ctx, p, meta) {
    var c = P.customerOrFail(ctx, p && p.customerId);
    if (c.archived_at) U.fail('CONFLICT', 'Khách hàng đã được lưu trữ.');
    var canMaintain = P.has(ctx, 'customer.maintain');
    if (!canMaintain) {
      if (String(c.phone || '') !== '0000000000') {
        U.fail('FORBIDDEN', 'Chỉ KSV/Admin mới được sửa khách hàng đã có số điện thoại thật.');
      }
      var theirTaskIds = P.assignedTaskIds(ctx.user.user_id);
      var hasOpen = Q.Repo.tasks.byCustomer(c.customer_id).some(function (t) { return D.Task.isOpen(t) && !!theirTaskIds[t.task_id]; });
      if (!hasOpen) U.fail('FORBIDDEN', 'Bạn không phụ trách công việc nào đang mở của khách hàng này.');
    }
    var patch = {};
    patch.phone = U.str(p.phone, { field: 'phone', label: 'Số điện thoại', required: true, max: L.phone, pattern: /^[0-9+\s().-]{8,20}$/ });
    if (p.email !== undefined) patch.email = p.email ? U.email(p.email, { field: 'email' }) : '';
    if (p.taxCode !== undefined) {
      var tax = U.str(p.taxCode, { field: 'taxCode', label: 'Mã số thuế', max: 20, pattern: /^[0-9-]{10,20}$/ });
      D.Customer.assertTaxCodeAllowed(c.type, tax);
      patch.tax_code = tax;
    }
    patch.updated_at = U.isoNow();
    var up = Q.Repo.customers.update(c.customer_id, patch);
    Q.Audit.log(ctx, 'customer.quickUpdateContact', 'Customer', c.customer_id, 'evt-customer.quickUpdateContact-' + meta.requestId);
    return { customer: Q.Presenters.customer(up) };
  };
})(QLCV);
