/**
 * Tác vụ kiểm tra không đăng nhập hằng ngày:
 * - Cảnh báo mỗi 7 ngày (7, 14, 21, 28 ngày) qua email tới User và toàn bộ KSV cùng đơn vị (bỏ qua email_optout).
 * - Khóa tài khoản chạm mốc >= 30 ngày (status = 'inactive', bảo vệ Admin cuối cùng), đẩy việc đang mở về Người giao việc
 *   (hoặc người phối hợp / KSV cùng đơn vị), và gửi thông báo in-app + email tới User bị khóa, KSV cùng đơn vị, Admin và BGD.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, D = Q.Domain;

  var Inactivity = Q.InactivityService = {};
  var WARN_STEP_DAYS = 7;
  var LOCK_DAYS = 30;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function vnYmdOf(iso) {
    if (!iso) return '';
    var ms = Date.parse(iso);
    if (!isFinite(ms)) return String(iso).slice(0, 10);
    return new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
  }

  function diffDaysYmd(ymdA, ymdB) {
    if (!ymdA || !ymdB) return 0;
    var a = Date.parse(ymdA + 'T00:00:00Z');
    var b = Date.parse(ymdB + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return 0;
    return Math.floor((a - b) / 86400000);
  }

  function validEmail(u) {
    var e = u && u.email ? String(u.email).trim().toLowerCase() : '';
    return EMAIL_RE.test(e) ? e : '';
  }

  function maxIso(a, b) {
    if (!a) return b || '';
    if (!b) return a;
    return String(a) >= String(b) ? a : b;
  }

  function formatWarnUserEmail(u, days, milestone, appUrl) {
    var subject = '[QLCV] Cảnh báo ' + milestone + ' ngày chưa đăng nhập hệ thống';
    var linkHtml = appUrl ? '<p><a href="' + esc(appUrl) + '">Đăng nhập QLCV CBTD</a></p>' : '';
    var html = '<p>Kính gửi <b>' + esc(u.full_name) + '</b> (' + esc(u.employee_code) + '),</p>' +
      '<p>Hệ thống ghi nhận tài khoản của bạn đã <b>' + days + ' ngày</b> chưa đăng nhập.</p>' +
      '<p>Vui lòng đăng nhập để tiếp tục sử dụng. Nếu không đăng nhập đủ <b>' + LOCK_DAYS + ' ngày</b>, tài khoản sẽ tự động bị khóa và công việc đang mở sẽ được chuyển giao.</p>' +
      linkHtml;
    var text = 'Kinh gui ' + u.full_name + ',\nTai khoan cua ban da ' + days + ' ngay chua dang nhap he thong QLCV CBTD. Neu du ' + LOCK_DAYS + ' ngay khong dang nhap, tai khoan se tu dong bi khoa.' + (appUrl ? '\nDang nhap: ' + appUrl : '');
    return { subject: subject, html: html, text: text };
  }

  function formatWarnKsvEmail(ksv, unit, rows, appUrl) {
    var subject = '[QLCV] Cảnh báo nhân sự ' + (unit || 'đơn vị') + ' chưa đăng nhập (' + rows.length + ' tài khoản)';
    var lis = rows.map(function (r) {
      return '<li><b>' + esc(r.user.full_name) + '</b> (' + esc(r.user.employee_code) + '): ' + r.days + ' ngày (mốc ' + r.milestone + ' ngày)</li>';
    }).join('');
    var html = '<p>Kính gửi <b>' + esc(ksv.full_name) + '</b>,</p>' +
      '<p>Các tài khoản sau thuộc đơn vị <b>' + esc(unit || '—') + '</b> đã quá hạn đăng nhập định kỳ:</p><ul>' + lis + '</ul>' +
      '<p>Tài khoản chạm mốc ' + LOCK_DAYS + ' ngày không đăng nhập sẽ tự động bị khóa.</p>' +
      (appUrl ? '<p><a href="' + esc(appUrl) + '">Mở QLCV CBTD</a></p>' : '');
    var text = 'Kinh gui ' + ksv.full_name + ',\nNhan su don vi ' + (unit || '') + ' chua dang nhap:\n' +
      rows.map(function (r) { return '- ' + r.user.full_name + ' (' + r.user.employee_code + '): ' + r.days + ' ngay'; }).join('\n');
    return { subject: subject, html: html, text: text };
  }

  function formatLockUserEmail(u, days, appUrl) {
    var subject = '[QLCV] Tài khoản của bạn đã bị khóa do ' + LOCK_DAYS + ' ngày không đăng nhập';
    var html = '<p>Kính gửi <b>' + esc(u.full_name) + '</b> (' + esc(u.employee_code) + '),</p>' +
      '<p>Do không đăng nhập hệ thống trong <b>' + days + ' ngày</b> (vượt ngưỡng ' + LOCK_DAYS + ' ngày), tài khoản của bạn đã tự động chuyển sang trạng thái <b>vô hiệu hóa (khóa)</b>.</p>' +
      '<p>Các công việc đang mở của bạn đã được chuyển giao lại cho Người giao việc / KSV đơn vị. Vui lòng liên hệ Quản trị viên (Admin) khi cần mở khóa lại.</p>' +
      (appUrl ? '<p><a href="' + esc(appUrl) + '">QLCV CBTD</a></p>' : '');
    var text = 'Kinh gui ' + u.full_name + ',\nTai khoan cua ban da bi khoa do ' + days + ' ngay khong dang nhap. Cong viec dang mo da duoc chuyen giao. Lien he Admin de mo khoa.';
    return { subject: subject, html: html, text: text };
  }

  function formatLockManagerEmail(rec, lockedEntries, appUrl) {
    var subject = '[QLCV] Thông báo khóa ' + lockedEntries.length + ' tài khoản quá hạn ' + LOCK_DAYS + ' ngày không đăng nhập';
    var lis = lockedEntries.map(function (e) {
      var u = e.user;
      var note = 'đã chuyển giao ' + e.reassignedCount + ' việc mở';
      if (e.unassignedCount > 0) note += ', còn ' + e.unassignedCount + ' việc chưa có người nhận thay thế';
      return '<li><b>' + esc(u.full_name) + '</b> (' + esc(u.employee_code) + ' · ' + esc(u.org_unit || '—') + '): ' + e.days + ' ngày không đăng nhập — ' + note + '</li>';
    }).join('');
    var html = '<p>Kính gửi <b>' + esc(rec.full_name) + '</b>,</p>' +
      '<p>Hệ thống vừa tự động khóa các tài khoản sau do không đăng nhập từ ' + LOCK_DAYS + ' ngày trở lên:</p><ul>' + lis + '</ul>' +
      (appUrl ? '<p><a href="' + esc(appUrl) + '">Mở QLCV CBTD</a></p>' : '');
    var text = 'Kinh gui ' + rec.full_name + ',\nHe thong da khoa cac tai khoan:\n' +
      lockedEntries.map(function (e) {
        return '- ' + e.user.full_name + ' (' + e.user.employee_code + ', ' + (e.user.org_unit || '-') + '): ' + e.days + ' ngay, chuyen giao ' + e.reassignedCount + ' viec';
      }).join('\n');
    return { subject: subject, html: html, text: text };
  }

  /**
   * Chạy kiểm tra cảnh báo 7 ngày và khóa 30 ngày không đăng nhập.
   * @param {Object} [opts] { dryRun?: boolean, immediateMail?: boolean }
   */
  Inactivity.run = function (opts) {
    opts = opts || {};
    var dryRun = opts.dryRun !== undefined ? !!opts.dryRun : (String(Q.Env.prop('INACTIVITY_MODE') || '').toUpperCase() === 'DRYRUN');

    return Q.Env.lock(function () {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      try {
        var nowIso = U.isoNow();
        var today = U.today();
        var notBefore = opts.immediateMail ? '' : (today + 'T01:05:00Z');
        var appUrl = (Q.Env.prop('APP_URL') || '').trim();
        var sysCtx = { user: { user_id: 'SYSTEM', full_name: 'Hệ thống', email: 'system@qlcv.local' }, role: 'Admin' };

        // 1) Tổng hợp mốc đăng nhập thành công gần nhất và mốc mở khóa thủ công gần nhất
        var lastLoginByUser = {};
        Q.Repo.loginLogs.all().forEach(function (r) {
          if (r.status === 'success' && r.user_id && r.created_at) {
            lastLoginByUser[r.user_id] = maxIso(lastLoginByUser[r.user_id], r.created_at);
          }
        });
        var lastUnlockByUser = {};
        Q.Repo.audit.all().forEach(function (a) {
          if (a.action === 'user.unlock' && a.entity_id && a.created_at) {
            lastUnlockByUser[a.entity_id] = maxIso(lastUnlockByUser[a.entity_id], a.created_at);
          }
        });
        var existingOutboxKeys = {};
        Q.Repo.outbox.all().forEach(function (m) {
          if (m.dedupe_key) existingOutboxKeys[m.dedupe_key] = true;
        });

        var rolesById = {};
        Q.Repo.roles.all().forEach(function (r) { rolesById[r.role_id] = r.code; });
        var allUsers = Q.Repo.users.all();
        var activeUsers = allUsers.filter(function (u) { return u.status === 'active'; });

        var activeAdmins = [], activeBgds = [], activeKsvsByUnit = {};
        activeUsers.forEach(function (u) {
          var rc = rolesById[u.role_id] || '';
          if (rc === 'Admin') activeAdmins.push(u);
          else if (rc === 'BGD') activeBgds.push(u);
          else if (rc === 'KSV' && u.org_unit) {
            var uk = String(u.org_unit).trim().toLowerCase();
            (activeKsvsByUnit[uk] = activeKsvsByUnit[uk] || []).push(u);
          }
        });
        Object.keys(activeKsvsByUnit).forEach(function (k) {
          activeKsvsByUnit[k].sort(function (a, b) { return a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0; });
        });
        var activeAdminCount = activeAdmins.length;

        function ksvsForUnit(orgUnit) {
          if (!orgUnit) return [];
          return activeKsvsByUnit[String(orgUnit).trim().toLowerCase()] || [];
        }
        function isEligiblePrimary(u) {
          if (!u || u.status !== 'active') return false;
          var rc = rolesById[u.role_id] || '';
          return rc === 'CBTD' || rc === 'KSV';
        }

        var openTasks = Q.Repo.tasks.all().filter(function (t) { return t.status !== 'completed' && !t.archived_at; });
        var tasksById = {};
        openTasks.forEach(function (t) { tasksById[t.task_id] = t; });

        var warned = [], ksvWarnBuckets = {}, locked = [], skippedAdmins = [];

        activeUsers.forEach(function (u) {
          var roleCode = rolesById[u.role_id] || '';
          var anchorIso = maxIso(maxIso(lastLoginByUser[u.user_id], u.created_at), lastUnlockByUser[u.user_id]);
          var anchorYmd = vnYmdOf(anchorIso);
          var days = diffDaysYmd(today, anchorYmd);
          if (days < WARN_STEP_DAYS) return;

          if (days < LOCK_DAYS) {
            var milestone = Math.floor(days / WARN_STEP_DAYS) * WARN_STEP_DAYS;
            var warnKey = 'INACT_WARN|' + u.user_id + '|' + anchorYmd + '|' + milestone;
            var isNewWarn = !existingOutboxKeys[warnKey];
            warned.push({ userId: u.user_id, email: u.email, days: days, milestone: milestone, queued: isNewWarn });

            var uEmail = validEmail(u);
            if (isNewWarn && uEmail && Q.MailService) {
              var wMsg = formatWarnUserEmail(u, days, milestone, appUrl);
              Q.MailService.enqueue([{
                dedupeKey: warnKey, kind: 'INACT_WARN', priority: 2, taskId: '',
                to: uEmail, subject: wMsg.subject, html: wMsg.html, text: wMsg.text, notBefore: notBefore
              }]);
              existingOutboxKeys[warnKey] = true;
            }
            if (isNewWarn && u.org_unit) {
              ksvsForUnit(u.org_unit).forEach(function (ksv) {
                if (ksv.user_id === u.user_id) return;
                if (!ksvWarnBuckets[ksv.user_id]) ksvWarnBuckets[ksv.user_id] = { ksv: ksv, unit: u.org_unit, rows: [] };
                ksvWarnBuckets[ksv.user_id].rows.push({ user: u, days: days, milestone: milestone });
              });
            }
            return;
          }

          // >= 30 ngày: bảo vệ Admin cuối cùng
          if (roleCode === 'Admin' && activeAdminCount <= 1) {
            skippedAdmins.push({ userId: u.user_id, email: u.email, days: days });
            return;
          }
          if (roleCode === 'Admin') activeAdminCount--;

          // Khóa tài khoản + ghi xuyên UserCache + AuditLogs
          var up = Q.Repo.users.update(u.user_id, { status: 'inactive', updated_at: nowIso });
          Q.UserCache.put(up);
          Q.Audit.log(sysCtx, 'user.auto_deactivate', 'User', u.user_id, 'evt-inact-lock-' + u.user_id + '-' + today);

          // Chuyển giao công việc đang mở của user bị khóa
          var reassignedCount = 0, unassignedCount = 0;
          var myAssigns = Q.Repo.assignments.activeForUser(u.user_id);
          myAssigns.forEach(function (a) {
            var task = tasksById[a.task_id];
            if (!task) return;
            if (a.assignment_role === 'collaborator') {
              Q.Assignments.deactivate(a);
              return;
            }
            if (a.assignment_role !== 'primary') return;

            var active = Q.Assignments.activeOf(task.task_id);
            var col = D.Assignment.collaboratorOf(active);
            var colUser = col ? Q.Repo.users.find(col.user_id) : null;
            var creator = task.created_by_user_id ? Q.Repo.users.find(task.created_by_user_id) : null;

            var nextPrimary = null;
            if (creator && creator.user_id !== u.user_id && isEligiblePrimary(creator)) {
              nextPrimary = creator;
            } else if (colUser && colUser.user_id !== u.user_id && isEligiblePrimary(colUser)) {
              nextPrimary = colUser;
            } else {
              var unitKsvs = ksvsForUnit(u.org_unit).filter(function (k) { return k.user_id !== u.user_id; });
              if (unitKsvs.length) nextPrimary = unitKsvs[0];
            }

            if (nextPrimary) {
              active.forEach(function (row) {
                if (row.assignment_role === 'primary' || row.user_id === nextPrimary.user_id) Q.Assignments.deactivate(row);
              });
              Q.Assignments.addAssignment(sysCtx, task, nextPrimary, 'primary');
              Q.Audit.log(sysCtx, 'task.transfer', 'Task', task.task_id, 'evt-inact-transfer-' + task.task_id + '-' + today);
              reassignedCount++;
            } else {
              unassignedCount++;
            }
          });

          // Email thông báo cho chính User bị khóa (bỏ qua email_optout)
          var lockEmail = validEmail(u);
          if (lockEmail && Q.MailService) {
            var luMsg = formatLockUserEmail(u, days, appUrl);
            Q.MailService.enqueue([{
              dedupeKey: 'INACT_LOCK_USER|' + u.user_id + '|' + today, kind: 'INACT_LOCK', priority: 2, taskId: '',
              to: lockEmail, subject: luMsg.subject, html: luMsg.html, text: luMsg.text, notBefore: notBefore
            }]);
          }

          locked.push({ user: up, days: days, reassignedCount: reassignedCount, unassignedCount: unassignedCount });
        });

        // Gửi email tổng hợp cảnh báo 7 ngày cho từng KSV trong đơn vị
        Object.keys(ksvWarnBuckets).forEach(function (ksvId) {
          var b = ksvWarnBuckets[ksvId];
          var em = validEmail(b.ksv);
          if (!em || !b.rows.length || !Q.MailService) return;
          var km = formatWarnKsvEmail(b.ksv, b.unit, b.rows, appUrl);
          Q.MailService.enqueue([{
            dedupeKey: 'INACT_WARN_KSV|' + ksvId + '|' + today, kind: 'INACT_WARN', priority: 2, taskId: '',
            to: em, subject: km.subject, html: km.html, text: km.text, notBefore: notBefore
          }]);
        });

        // Gửi thông báo in-app + email tổng hợp khi có user bị khóa 30 ngày tới KSV cùng đơn vị, Admin và BGD
        if (locked.length) {
          var mgrBuckets = {};
          function addMgr(rec, entry) {
            if (!rec || rec.status !== 'active' || rec.user_id === entry.user.user_id) return;
            if (!mgrBuckets[rec.user_id]) mgrBuckets[rec.user_id] = { user: rec, entries: [], seen: {} };
            if (!mgrBuckets[rec.user_id].seen[entry.user.user_id]) {
              mgrBuckets[rec.user_id].seen[entry.user.user_id] = true;
              mgrBuckets[rec.user_id].entries.push(entry);
            }
          }
          locked.forEach(function (entry) {
            var u = entry.user;
            var notifRecs = {}, notifList = [];
            ksvsForUnit(u.org_unit).concat(activeAdmins, activeBgds).forEach(function (r) {
              if (!r || r.status !== 'active' || r.user_id === u.user_id || notifRecs[r.user_id]) return;
              notifRecs[r.user_id] = true;
              notifList.push(r);
              addMgr(r, entry);
            });
            var msg = 'Đã tự động khóa tài khoản ' + u.full_name + ' (' + u.employee_code + ') do ' + entry.days + ' ngày không đăng nhập; chuyển giao ' + entry.reassignedCount + ' việc mở.';
            notifList.forEach(function (r) { Q.Notify.send(r.user_id, 'user_auto_locked', u.user_id, msg); });
          });

          Object.keys(mgrBuckets).forEach(function (uid) {
            var mb = mgrBuckets[uid];
            var em = validEmail(mb.user);
            if (!em || !mb.entries.length || !Q.MailService) return;
            var lm = formatLockManagerEmail(mb.user, mb.entries, appUrl);
            Q.MailService.enqueue([{
              dedupeKey: 'INACT_LOCK_MGR|' + uid + '|' + today, kind: 'INACT_LOCK', priority: 2, taskId: '',
              to: em, subject: lm.subject, html: lm.html, text: lm.text, notBefore: notBefore
            }]);
          });
        }

        if (dryRun) {
          Q.Repo.rollbackBatch();
          return { dryRun: true, warned: warned, locked: locked.map(function (x) { return { userId: x.user.user_id, days: x.days, reassignedCount: x.reassignedCount }; }), skippedAdmins: skippedAdmins };
        }
        Q.Repo.commitBatch();
        Q.Env.flush();
        return { dryRun: false, warned: warned, locked: locked.map(function (x) { return { userId: x.user.user_id, days: x.days, reassignedCount: x.reassignedCount }; }), skippedAdmins: skippedAdmins };
      } catch (e) {
        Q.Repo.rollbackBatch();
        throw e;
      }
    });
  };
})(QLCV);
