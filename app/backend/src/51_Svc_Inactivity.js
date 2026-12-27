/**
 * Tác vụ kiểm tra không đăng nhập hằng ngày:
 * - Cảnh báo mỗi 7 ngày (7, 14, 21, 28 ngày): tôn trọng email_optout, chỉ gửi danh sách đơn vị cho 1 KSV mã đuôi K1.
 * - Khóa tài khoản chạm mốc >= 30 ngày (status = 'inactive', bảo vệ Admin cuối cùng), đẩy việc đang mở về Người giao việc
 *   (hoặc người phối hợp / KSV cùng đơn vị), gửi thông báo in-app + email quản trị (bỏ qua email_optout) tới User bị khóa,
 *   KSV K1 cùng đơn vị, Admin và BGD.
 * - Gộp tối đa 1 thư cảnh báo / người nhận / ngày (priority = 3, nhúng vào DIGEST nếu người đó có DIGEST sáng).
 */
(function (Q) {
  'use strict';
  var U = Q.Util, D = Q.Domain;

  var Inactivity = Q.InactivityService = {};
  var WARN_STEP_DAYS = 7;
  var LOCK_DAYS = 30;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function isOptOut(u) {
    return u && String(u.email_optout || '').toUpperCase() === 'Y';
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

  /** Hợp nhất toàn bộ phần cá nhân + đơn vị của một người nhận thành đúng 1 thư/ngày. */
  function formatConsolidatedEmail(bucket, appUrl) {
    var u = bucket.user;
    var hasLock = !!bucket.personalLock || bucket.mgrLocks.length > 0;
    var subject = hasLock
      ? '[QLCV] Thông báo khóa tài khoản quá hạn ' + LOCK_DAYS + ' ngày & cảnh báo đăng nhập'
      : '[QLCV] Cảnh báo không đăng nhập định kỳ';

    var htmlParts = ['<p>Kính gửi <b>' + esc(u.full_name) + '</b> (' + esc(u.employee_code) + '),</p>'];
    var textParts = ['Kính gửi ' + u.full_name + ' (' + u.employee_code + '),'];

    if (bucket.personalLock) {
      htmlParts.push('<p>Tài khoản của bạn đã tự động <b>khóa (vô hiệu hóa)</b> do ' + bucket.personalLock.days + ' ngày không đăng nhập. Công việc đang mở đã được chuyển giao lại; vui lòng liên hệ Admin để mở khóa.</p>');
      textParts.push('Tài khoản của bạn đã bị khóa do ' + bucket.personalLock.days + ' ngày không đăng nhập.');
    } else if (bucket.personalWarn) {
      var pw = bucket.personalWarn;
      htmlParts.push('<p>Tài khoản của bạn đã <b>' + pw.days + ' ngày</b> chưa đăng nhập (mốc ' + pw.milestone + ' ngày). Nếu đủ ' + LOCK_DAYS + ' ngày không đăng nhập, tài khoản sẽ tự động bị khóa.</p>');
      textParts.push('Tài khoản của bạn đã ' + pw.days + ' ngày chưa đăng nhập (mốc ' + pw.milestone + ' ngày).');
    }

    if (bucket.unitWarns.length) {
      htmlParts.push('<p><b>Danh sách nhân sự đơn vị chưa đăng nhập định kỳ:</b></p><ul>' +
        bucket.unitWarns.map(function (r) {
          return '<li><b>' + esc(r.user.full_name) + '</b> (' + esc(r.user.employee_code) + '): ' + r.days + ' ngày (mốc ' + r.milestone + ' ngày)</li>';
        }).join('') + '</ul>');
      textParts.push('Nhân sự đơn vị chưa đăng nhập: ' + bucket.unitWarns.map(function (r) {
        return r.user.full_name + ' (' + r.days + ' ngày)';
      }).join(', '));
    }

    if (bucket.mgrLocks.length) {
      htmlParts.push('<p><b>Danh sách tài khoản đã bị khóa (' + LOCK_DAYS + ' ngày không đăng nhập):</b></p><ul>' +
        bucket.mgrLocks.map(function (e) {
          return '<li><b>' + esc(e.user.full_name) + '</b> (' + esc(e.user.employee_code) + ' · ' + esc(e.user.org_unit || '—') + '): ' + e.days + ' ngày — chuyển giao ' + e.reassignedCount + ' việc mở</li>';
        }).join('') + '</ul>');
      textParts.push('Tài khoản đã bị khóa: ' + bucket.mgrLocks.map(function (e) {
        return e.user.full_name + ' (' + e.days + ' ngày, chuyển giao ' + e.reassignedCount + ' việc)';
      }).join(', '));
    }

    if (appUrl) htmlParts.push('<p><a href="' + esc(appUrl) + '">Mở QLCV CBTD</a></p>');
    return { subject: subject, html: htmlParts.join(''), text: textParts.join('\n') };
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

        var lastLoginByUser = {};
        Q.Repo.loginLogs.all().forEach(function (r) {
          if (r.status === 'success' && r.user_id && r.created_at) {
            lastLoginByUser[r.user_id] = maxIso(lastLoginByUser[r.user_id], r.created_at);
          }
        });
        var lastUnlockByUser = {};
        var warnedKeys = {};
        Q.Repo.audit.all().forEach(function (a) {
          if (a.action === 'user.unlock' && a.entity_id && a.created_at) {
            lastUnlockByUser[a.entity_id] = maxIso(lastUnlockByUser[a.entity_id], a.created_at);
          } else if (a.action === 'user.inactivity_warn' && a.request_or_event_key) {
            warnedKeys[a.request_or_event_key] = true;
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
        var propEmail = String((Q.Env.prop && Q.Env.prop('TRIGGER_OWNER_EMAIL')) || '').trim().toLowerCase();
        var sysUser = (propEmail && Q.Repo.users.byEmail(propEmail)) || activeAdmins[0] || allUsers[0];
        var sysEmail = propEmail || (sysUser && sysUser.email) || 'system@qlcv.example';
        var sysCtx = {
          user: {
            user_id: sysUser ? sysUser.user_id : 'USR-001',
            full_name: sysUser ? sysUser.full_name : 'Hệ thống',
            email: sysEmail
          },
          role: 'Admin'
        };

        function ksvsForUnit(orgUnit) {
          if (!orgUnit) return [];
          return activeKsvsByUnit[String(orgUnit).trim().toLowerCase()] || [];
        }
        /** Chỉ lấy 1 KSV đại diện đơn vị (mã đuôi K1, fallback KSV đầu tiên theo user_id). */
        function leadKsvForUnit(orgUnit) {
          var list = ksvsForUnit(orgUnit);
          if (!list.length) return null;
          for (var i = 0; i < list.length; i++) {
            if (/k1$/i.test(String(list[i].employee_code || '').trim())) return list[i];
          }
          return list[0];
        }
        function isEligiblePrimary(u) {
          if (!u || u.status !== 'active') return false;
          var rc = rolesById[u.role_id] || '';
          return rc === 'CBTD' || rc === 'KSV';
        }

        var openTasks = Q.Repo.tasks.all().filter(function (t) { return t.status !== 'completed' && !t.archived_at; });
        var tasksById = {};
        openTasks.forEach(function (t) { tasksById[t.task_id] = t; });

        var alertsByUser = {};
        function ensureAlert(u) {
          if (!u || !u.user_id) return null;
          if (!alertsByUser[u.user_id]) {
            alertsByUser[u.user_id] = { user: u, personalWarn: null, personalLock: null, unitWarns: [], mgrLocks: [], seenLock: {} };
          }
          return alertsByUser[u.user_id];
        }

        var warned = [], locked = [], skippedAdmins = [];

        activeUsers.forEach(function (u) {
          var roleCode = rolesById[u.role_id] || '';
          var anchorIso = maxIso(maxIso(lastLoginByUser[u.user_id], u.created_at), lastUnlockByUser[u.user_id]);
          var anchorYmd = vnYmdOf(anchorIso);
          var days = diffDaysYmd(today, anchorYmd);
          if (days < WARN_STEP_DAYS) return;

          if (days < LOCK_DAYS) {
            var milestone = Math.floor(days / WARN_STEP_DAYS) * WARN_STEP_DAYS;
            var warnEvtKey = 'evt-inact-warn-' + u.user_id + '-' + anchorYmd + '-' + milestone;
            var isNewWarn = !warnedKeys[warnEvtKey];
            warned.push({ userId: u.user_id, email: u.email, days: days, milestone: milestone, queued: isNewWarn });
            if (!isNewWarn) return;

            warnedKeys[warnEvtKey] = true;
            if (!dryRun) Q.Audit.log(sysCtx, 'user.inactivity_warn', 'User', u.user_id, warnEvtKey);

            // Tôn trọng email_optout cho cảnh báo 7 ngày
            if (!isOptOut(u)) {
              ensureAlert(u).personalWarn = { days: days, milestone: milestone, anchorYmd: anchorYmd };
            }
            var leadKsv = leadKsvForUnit(u.org_unit);
            if (leadKsv && leadKsv.user_id !== u.user_id && !isOptOut(leadKsv)) {
              ensureAlert(leadKsv).unitWarns.push({ user: u, days: days, milestone: milestone });
            }
            return;
          }

          // >= 30 ngày: bảo vệ Admin cuối cùng
          if (roleCode === 'Admin' && activeAdminCount <= 1) {
            skippedAdmins.push({ userId: u.user_id, email: u.email, days: days });
            return;
          }
          if (roleCode === 'Admin') activeAdminCount--;

          var up = dryRun ? u : Q.Repo.users.update(u.user_id, { status: 'inactive', updated_at: nowIso });
          if (!dryRun) {
            Q.UserCache.put(up);
            Q.Audit.log(sysCtx, 'user.auto_deactivate', 'User', u.user_id, 'evt-inact-lock-' + u.user_id + '-' + today);
          }

          var reassignedCount = 0, unassignedCount = 0;
          Q.Repo.assignments.activeForUser(u.user_id).forEach(function (a) {
            var task = tasksById[a.task_id];
            if (!task) return;
            if (a.assignment_role === 'collaborator') {
              if (!dryRun) Q.Assignments.deactivate(a);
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
              if (!dryRun) {
                active.forEach(function (row) {
                  if (row.assignment_role === 'primary' || row.user_id === nextPrimary.user_id) Q.Assignments.deactivate(row);
                });
                Q.Assignments.addAssignment(sysCtx, task, nextPrimary, 'primary');
                Q.Audit.log(sysCtx, 'task.transfer', 'Task', task.task_id, 'evt-inact-transfer-' + task.task_id + '-' + today);
              }
              reassignedCount++;
            } else {
              unassignedCount++;
            }
          });

          // Cảnh báo quản trị (khóa 30 ngày): bỏ qua email_optout cho User bị khóa
          ensureAlert(up).personalLock = { days: days };
          locked.push({ user: up, days: days, reassignedCount: reassignedCount, unassignedCount: unassignedCount });
        });

        // Khóa 30 ngày: thông báo in-app tới KSV cùng đơn vị, Admin, BGD; email quản trị tới KSV K1, Admin, BGD (bỏ qua opt-out)
        if (locked.length) {
          locked.forEach(function (entry) {
            var u = entry.user;
            var notifRecs = {}, notifList = [];
            ksvsForUnit(u.org_unit).concat(activeAdmins, activeBgds).forEach(function (r) {
              if (!r || r.status !== 'active' || r.user_id === u.user_id || notifRecs[r.user_id]) return;
              notifRecs[r.user_id] = true;
              notifList.push(r);
            });
            var msg = 'Đã tự động khóa tài khoản ' + u.full_name + ' (' + u.employee_code + ') do ' + entry.days + ' ngày không đăng nhập; chuyển giao ' + entry.reassignedCount + ' việc mở.';
            if (!dryRun) notifList.forEach(function (r) { Q.Notify.send(r.user_id, 'user_auto_locked', u.user_id, msg); });

            var mailTargets = [];
            var leadKsv = leadKsvForUnit(u.org_unit);
            if (leadKsv) mailTargets.push(leadKsv);
            mailTargets.concat(activeAdmins, activeBgds).forEach(function (r) {
              if (!r || r.status !== 'active' || r.user_id === u.user_id) return;
              var b = ensureAlert(r);
              if (!b.seenLock[u.user_id]) {
                b.seenLock[u.user_id] = true;
                b.mgrLocks.push(entry);
              }
            });
          });
        }

        // Xếp tối đa 1 thư/người nhận/ngày (priority = 3, nhúng vào DIGEST nếu có DIGEST buổi sáng)
        if (!dryRun) {
          Object.keys(alertsByUser).forEach(function (uid) {
            var b = alertsByUser[uid];
            if (!b.personalWarn && !b.personalLock && !b.unitWarns.length && !b.mgrLocks.length) return;
            var em = validEmail(b.user);
            if (!em || !Q.MailService) return;
            var dedupeKey = 'INACT_DAILY|' + uid + '|' + today;
            if (existingOutboxKeys[dedupeKey]) return;
            var hasLock = !!b.personalLock || b.mgrLocks.length > 0;
            var msg = formatConsolidatedEmail(b, appUrl);
            Q.MailService.enqueue([{
              dedupeKey: dedupeKey,
              kind: hasLock ? 'INACT_LOCK' : 'INACT_WARN',
              priority: 3,
              taskId: '',
              to: em,
              subject: msg.subject,
              html: msg.html,
              text: msg.text,
              notBefore: notBefore
            }]);
            existingOutboxKeys[dedupeKey] = true;
          });
        }

        if (dryRun) {
          Q.Repo.rollbackBatch();
          return { dryRun: true, warned: warned, locked: locked.map(function (x) { return { userId: x.user.user_id, days: x.days, reassignedCount: x.reassignedCount }; }), skippedAdmins: skippedAdmins };
        }
        Q.Repo.commitBatch();
        Q.Env.flush();
        Q.Repo.flushPendingCache();
        return { dryRun: false, warned: warned, locked: locked.map(function (x) { return { userId: x.user.user_id, days: x.days, reassignedCount: x.reassignedCount }; }), skippedAdmins: skippedAdmins };
      } catch (e) {
        Q.Repo.rollbackBatch();
        throw e;
      }
    });
  };
})(QLCV);
