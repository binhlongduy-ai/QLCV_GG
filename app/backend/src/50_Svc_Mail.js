/**
 * Use case: hàng đợi EmailOutbox, Digest hằng ngày và điều phối gửi thư ngoài khóa ghi.
 * - Không chạm Q.Store trực tiếp (chỉ qua Q.Repo để giữ ranh giới kiến trúc).
 * - Ghi hàng đợi chạy cùng giao dịch trong Env.lock; gửi MailApp chạy ngoài khóa theo lô.
 */
(function (Q) {
  'use strict';
  var U = Q.Util, P = Q.Policy, D = Q.Domain, Ext = Q.NotifyExternal;

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var Mail = Q.MailService = {};

  function cfgInt(propKey, defVal) {
    var raw = Q.Env && Q.Env.prop ? Q.Env.prop(propKey) : null;
    var n = parseInt(raw, 10);
    return isFinite(n) && n > 0 ? n : defVal;
  }

  function cfgStr(propKey, defVal) {
    var raw = Q.Env && Q.Env.prop ? Q.Env.prop(propKey) : null;
    return raw !== null && raw !== undefined && String(raw).trim() !== '' ? String(raw).trim() : defVal;
  }

  function isOptOut(u) { return !u || String(u.email_optout || '').toUpperCase() === 'Y'; }
  function compactYmd(ymd) { return String(ymd || U.today()).replace(/-/g, ''); }
  function vnYmdOf(isoOrDate) {
    var ms = isoOrDate ? new Date(isoOrDate).getTime() : Q.Env.now().getTime();
    var off = ((Q.Config && Q.Config.TZ_OFFSET_MIN) || 420) * 60000;
    return new Date(ms + off).toISOString().slice(0, 10);
  }
  function vnDayOfWeek() {
    var off = ((Q.Config && Q.Config.TZ_OFFSET_MIN) || 420) * 60000;
    return new Date(Q.Env.now().getTime() + off).getUTCDay();   // 0 = Chủ nhật
  }

  function isQuotaErr(msg) { return /too many times|quota|limit|exceeded/i.test(String(msg || '')); }

  /** Xếp hàng các thư vào EmailOutbox (chống trùng theo dedupe_key). */
  Mail.enqueue = function (items) {
    if (!items || !items.length) return 0;
    var now = U.isoNow(), added = 0;
    items.forEach(function (it) {
      if (!it || !it.dedupeKey || !it.to) return;
      if (Q.Repo.outbox.byKey(it.dedupeKey)) return;
      Q.Repo.outbox.insert({
        msg_id: Q.Repo.outbox.nextId(),
        dedupe_key: it.dedupeKey,
        kind: it.kind,
        task_id: it.taskId || '',
        recipient_email: String(it.to).trim().toLowerCase(),
        subject: String(it.subject || '').slice(0, 150),
        html_body: it.html || '',
        text_body: it.text || '',
        priority: Number(it.priority) || 2,
        not_before: it.notBefore || '',
        status: 'PENDING',
        attempts: 0,
        lease_until: '',
        sent_at: '',
        last_error: '',
        cancel_requested: '',
        retry_requested: '',
        created_at: now,
        sender_name: it.senderName || '',
        reply_to: it.replyTo || ''
      });
      added++;
    });
    return added;
  };

  /** Đặt cờ hủy các thư còn chờ (chưa SENT/CANCELLED) của một công việc khi hoàn thành hoặc lưu trữ. */
  Mail.cancelForTask = function (taskId) {
    if (!taskId) return 0;
    var count = 0;
    Q.Repo.outbox.forTask(taskId).forEach(function (r) {
      if (r.status !== 'SENT' && r.status !== 'CANCELLED' && r.cancel_requested !== 'Y') {
        Q.Repo.outbox.update(r.msg_id, { cancel_requested: 'Y' });
        count++;
      }
    });
    return count;
  };

  /** Xếp thư ASSIGN cho người phụ trách chính khi giao việc / chuyển giao / cập nhật phối hợp. */
  Mail.enqueueAssign = function (ctx, task, primaryUser, collabUser, opts) {
    if (!primaryUser || !primaryUser.email || isOptOut(primaryUser)) return 0;
    var email = String(primaryUser.email).trim().toLowerCase();
    var today = U.today();
    var verTag = (opts && opts.versionTag) || task.updated_at || U.isoNow();
    var dedupeKey = 'ASSIGN|' + task.task_id + '|' + email + '|' + verTag;
    var msg = Ext.formatAssignEmail({
      task: task,
      recipientName: primaryUser.full_name,
      actor: ctx.user,
      collaborator: collabUser || null,
      today: today,
      appUrl: cfgStr('APP_URL', '')
    });
    return Mail.enqueue([{
      dedupeKey: dedupeKey, kind: 'ASSIGN', priority: 2, taskId: task.task_id,
      to: email, subject: msg.subject, html: msg.html, text: msg.text
    }]);
  };

  /** Xếp thư WELCOME kèm link đăng nhập cho tài khoản mới được tạo. */
  Mail.enqueueWelcome = function (ctx, user, role) {
    if (!user || !user.email) return 0;
    var email = String(user.email).trim().toLowerCase();
    var msg = Ext.formatWelcomeEmail({
      user: user,
      role: role || null,
      actor: ctx && ctx.user ? ctx.user : null,
      appUrl: cfgStr('APP_URL', '')
    });
    return Mail.enqueue([{
      dedupeKey: 'WELCOME|' + user.user_id,
      kind: 'WELCOME',
      priority: 2,
      taskId: '',
      to: email,
      subject: msg.subject,
      html: msg.html,
      text: msg.text
    }]);
  };

  /** Xếp thư REMIND cho Phụ trách chính & Phối hợp; tối đa MAIL_REMIND_MAX_PER_DAY lần/việc/ngày. */
  Mail.enqueueRemind = function (ctx, task, recipients, note) {
    var today = U.today(), dayCompact = compactYmd(today);
    var maxPerDay = cfgInt('REMIND_MAX_PER_DAY', (Q.Config && Q.Config.MAIL_REMIND_MAX_PER_DAY) || 3);
    var prefix = 'REMIND|' + task.task_id + '|';
    var dayMarker = '|' + dayCompact + '|';
    var maxSeq = 0;
    Q.Repo.outbox.forTask(task.task_id).forEach(function (r) {
      if (r.kind !== 'REMIND') return;
      var dk = String(r.dedupe_key || '');
      if (dk.indexOf(prefix) === 0 && dk.indexOf(dayMarker) > 0) {
        var seq = parseInt(dk.split('|').pop(), 10) || 0;
        if (seq > maxSeq) maxSeq = seq;
      }
    });
    var nextN = maxSeq + 1;
    if (nextN > maxPerDay) {
      U.fail('CONFLICT', 'Công việc này đã được nhắc đủ ' + maxPerDay + ' lần trong ngày.');
    }

    var items = [], seen = {};
    (recipients || []).forEach(function (u) {
      if (!u || !u.email || isOptOut(u)) return;
      var email = String(u.email).trim().toLowerCase();
      if (!email || seen[email]) return;
      seen[email] = true;
      var msg = Ext.formatRemindEmail({
        task: task,
        recipientName: u.full_name,
        actor: ctx.user,
        note: note || '',
        remindN: nextN,
        today: today,
        appUrl: cfgStr('APP_URL', '')
      });
      items.push({
        dedupeKey: 'REMIND|' + task.task_id + '|' + email + '|' + dayCompact + '|' + nextN,
        kind: 'REMIND', priority: 2, taskId: task.task_id,
        to: email, subject: msg.subject, html: msg.html, text: msg.text
      });
    });
    return { queued: Mail.enqueue(items), remindCount: nextN };
  };

  /** Thông báo nhóm chỉ hiển thị trong ứng dụng và gộp vào DIGEST sáng hôm sau, không gửi thư riêng. */
  Mail.enqueueBroadcast = function () { return 0; };

  /** Dựng digest hằng ngày (Thứ Hai – Thứ Bảy, not_before = 08:05 giờ VN). */
  Mail.buildDigest = function (opts) {
    opts = opts || {};
    if (!opts.force && vnDayOfWeek() === 0) return { skipped: 'sunday', queued: 0 };

    return Q.Env.lock(function () {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      try {
        var today = U.today(), dayCompact = compactYmd(today);
        var soonDays = cfgInt('DUE_SOON_DAYS', (Q.Config && Q.Config.MAIL_DUE_SOON_DAYS) || 2);
        var todayMs = new Date(today + 'T00:00:00Z').getTime();
        var soonLimit = new Date(todayMs + soonDays * 86400000).toISOString().slice(0, 10);
        // 08:05 giờ VN (UTC+7) = 01:05:00Z cùng ngày.
        var notBefore = today + 'T01:05:00Z';
        var appUrl = cfgStr('APP_URL', '');

        var dueTasks = Q.Repo.tasks.all().filter(function (t) {
          return D.Task.isOpen(t) && t.due_at && t.due_at <= soonLimit;
        });

        var cutoff24h = new Date(Q.Env.now().getTime() - 86400000).toISOString();
        var recentBroadcasts = Q.Repo.notifications.all().filter(function (n) {
          return n.event_type === 'unit_broadcast' && n.created_at && n.created_at >= cutoff24h;
        });

        var pendingWarnByEmail = {};
        Q.Repo.outbox.all().forEach(function (r) {
          if ((r.kind === 'INACT_WARN' || r.kind === 'INACT_LOCK') &&
              (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') &&
              r.cancel_requested !== 'Y' && vnYmdOf(Date.parse(r.created_at) || 0) === today) {
            var em = String(r.recipient_email || '').trim().toLowerCase();
            if (em) (pendingWarnByEmail[em] = pendingWarnByEmail[em] || []).push(r);
          }
        });

        if (!dueTasks.length && !recentBroadcasts.length) { Q.Repo.commitBatch(); return { queued: 0, recipients: 0 }; }

        var byUser = {};
        function ensureUserBucket(u) {
          if (!u || !u.email || u.status !== 'active' || isOptOut(u)) return null;
          if (!byUser[u.user_id]) byUser[u.user_id] = { user: u, overdue: [], dueToday: [], dueSoon: [], broadcasts: [], warnings: [], seenTask: {} };
          return byUser[u.user_id];
        }
        function pushToBucket(bucket, t, roleText) {
          if (!bucket || bucket.seenTask[t.task_id]) return;
          bucket.seenTask[t.task_id] = true;
          var diff = Math.round((new Date(t.due_at + 'T00:00:00Z').getTime() - todayMs) / 86400000);
          var item = { taskId: t.task_id, taskCode: t.task_code, title: t.title, dueAt: t.due_at, diffDays: diff, roleText: roleText };
          if (diff < 0) bucket.overdue.push(item);
          else if (diff === 0) bucket.dueToday.push(item);
          else bucket.dueSoon.push(item);
        }

        // 1) Gắn việc cho Phụ trách chính & Phối hợp; đồng thời gom việc theo đơn vị cho KSV.
        var ksvRoleId = Q.Repo.roles.idByCode('KSV');
        var ksvsByUnit = {};
        Q.Repo.users.byRole(ksvRoleId).forEach(function (u) {
          if (u.status === 'active' && u.org_unit) {
            var k = String(u.org_unit).trim().toLowerCase();
            (ksvsByUnit[k] = ksvsByUnit[k] || []).push(u);
          }
        });

        dueTasks.forEach(function (t) {
          var active = Q.Assignments.activeOf(t.task_id);
          var primaryUser = null;
          active.forEach(function (a) {
            var u = Q.Repo.users.find(a.user_id);
            if (a.assignment_role === 'primary') primaryUser = u;
            pushToBucket(ensureUserBucket(u), t, a.assignment_role === 'primary' ? 'Phụ trách' : 'Phối hợp');
          });
          if (primaryUser && primaryUser.org_unit) {
            var ksvs = ksvsByUnit[String(primaryUser.org_unit).trim().toLowerCase()] || [];
            ksvs.forEach(function (ksv) {
              pushToBucket(ensureUserBucket(ksv), t, 'KSV đơn vị');
            });
          }
        });

        recentBroadcasts.forEach(function (n) {
          var u = Q.Repo.users.find(n.recipient_user_id);
          var b = ensureUserBucket(u);
          if (b) b.broadcasts.push({ message: n.message, createdAt: n.created_at });
        });

        var items = [];
        Object.keys(byUser).forEach(function (uid) {
          var b = byUser[uid];
          if (!b.overdue.length && !b.dueToday.length && !b.dueSoon.length && !b.broadcasts.length) return;
          var email = String(b.user.email).trim().toLowerCase();
          var warnRows = pendingWarnByEmail[email] || [];
          warnRows.forEach(function (wr) {
            var lines = String(wr.text_body || wr.subject || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
            if (lines.length) b.warnings.push(lines.join(' — '));
            Q.Repo.outbox.update(wr.msg_id, { status: 'CANCELLED', last_error: 'MERGED_INTO_DIGEST' });
          });

          b.overdue.sort(function (x, y) { return x.diffDays - y.diffDays; });
          b.dueToday.sort(function (x, y) { return x.taskCode < y.taskCode ? -1 : 1; });
          b.dueSoon.sort(function (x, y) { return x.diffDays - y.diffDays; });
          var msg = Ext.formatDigestEmail({
            recipientName: b.user.full_name,
            overdue: b.overdue,
            dueToday: b.dueToday,
            dueSoon: b.dueSoon,
            broadcasts: b.broadcasts,
            warnings: b.warnings,
            dueSoonDays: soonDays,
            today: today,
            appUrl: appUrl
          });
          items.push({
            dedupeKey: 'DIGEST|' + email + '|' + dayCompact,
            kind: 'DIGEST', priority: 1, taskId: '',
            to: email, subject: msg.subject, html: msg.html, text: msg.text,
            notBefore: notBefore
          });
        });

        var queued = Mail.enqueue(items);
        Q.Repo.commitBatch();
        Q.Env.flush();
        return { queued: queued, recipients: items.length };
      } catch (err) {
        Q.Repo.rollbackBatch();
        throw err;
      }
    });
  };

  /** Thuật toán chọn lô gửi trong giới hạn quota, luôn ưu tiên dự trữ cho DIGEST. */
  Mail.pickBatch = function (rows, quota, cfg, nowIso) {
    var due = rows.filter(function (r) {
      return (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') &&
        (!r.not_before || r.not_before <= nowIso) &&
        (Number(r.attempts) || 0) < cfg.maxAttempts &&
        r.cancel_requested !== 'Y';
    });
    due.sort(function (a, b) {
      var pa = Number(a.priority) || 2, pb = Number(b.priority) || 2;
      if (pa !== pb) return pa - pb;
      return String(a.created_at || '') < String(b.created_at || '') ? -1 : 1;
    });
    var todayVn = vnYmdOf(Date.parse(nowIso) || Q.Env.now().getTime());
    var lowCap = (cfg && cfg.lowCap !== undefined) ? cfg.lowCap : cfgInt('LOW_PRIORITY_DAILY_CAP', (Q.Config && Q.Config.MAIL_LOW_PRIORITY_DAILY_CAP) || 20);
    var lowSentToday = rows.filter(function (r) {
      return (Number(r.priority) || 2) >= 3 && r.status === 'SENT' && vnYmdOf(Date.parse(r.sent_at) || 0) === todayVn;
    }).length;
    var lowLeft = Math.max(0, lowCap - lowSentToday);

    var reserve = due.filter(function (r) { return r.kind === 'DIGEST'; }).length;
    var left = Math.max(0, Number(quota) || 0), proactiveLeft = Math.max(0, left - reserve);
    var picked = [], deferred = [];
    due.forEach(function (r) {
      var isDigest = r.kind === 'DIGEST';
      var isLow = (Number(r.priority) || 2) >= 3;
      var pool = isDigest ? left : Math.min(left, proactiveLeft);
      if (pool < 1 || (isLow && lowLeft < 1)) { deferred.push(r); return; }
      if (picked.length >= cfg.batchSize) return;
      picked.push(r);
      left--;
      if (!isDigest) proactiveLeft--;
      if (isLow) lowLeft--;
    });
    return { picked: picked, deferred: deferred };
  };

  /** Kiểm tra nhanh hàng đợi trước khi lấy LockService: tách việc bảo trì trạng thái và thư đến hạn gửi. */
  function analyzeDispatchWork(rows, nowIso, todayVn, maxAttempts) {
    var hasMaint = false, hasDue = false;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if ((r.status === 'PROCESSING' && r.lease_until && r.lease_until < nowIso) ||
          (r.cancel_requested === 'Y' && r.status !== 'SENT') ||
          (r.retry_requested === 'Y' && r.status === 'FAILED') ||
          (r.kind === 'REMIND' && (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') && vnYmdOf(r.created_at) < todayVn)) {
        hasMaint = true;
      }
      if ((r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') &&
          r.cancel_requested !== 'Y' && (Number(r.attempts) || 0) < maxAttempts &&
          (!r.not_before || r.not_before <= nowIso)) {
        hasDue = true;
      }
      if (hasMaint && hasDue) break;
    }
    return { hasMaint: hasMaint, hasDue: hasDue };
  }

  /** Xử lý hàng đợi ngoài khóa ghi: thoát sớm nếu rỗng/chưa đến hạn/hết quota -> giữ chỗ -> gửi -> ghi 1 lần cuối lô. */
  Mail.dispatch = function (opts) {
    opts = opts || {};
    if (String(cfgStr('MAIL_ENABLED', 'Y')).toUpperCase() === 'N') return { skipped: 'disabled', sent: 0 };
    var mode = String(cfgStr('MAIL_MODE', 'LIVE')).toUpperCase();
    var cfg = {
      batchSize: cfgInt('BATCH_SIZE', (Q.Config && Q.Config.MAIL_BATCH_SIZE) || 20),
      maxAttempts: cfgInt('MAX_ATTEMPTS', (Q.Config && Q.Config.MAIL_MAX_ATTEMPTS) || 3),
      leaseMin: cfgInt('LEASE_MIN', (Q.Config && Q.Config.MAIL_LEASE_MIN) || 10),
      alertAt: cfgInt('QUOTA_ALERT_AT', (Q.Config && Q.Config.MAIL_QUOTA_ALERT_AT) || 15)
    };
    var tPre = Q.Env.now().getTime(), preIso = U.isoNow(), preDayVn = vnYmdOf(tPre);
    Q.Repo.resetCache();
    var preRows = Q.Repo.outbox.all();
    if (!preRows.length) return { skipped: 'empty', sent: 0 };
    var work = analyzeDispatchWork(preRows, preIso, preDayVn, cfg.maxAttempts);
    if (!work.hasMaint && !work.hasDue) return { skipped: 'not_due', sent: 0 };
    var preQuota = Q.Env.quotaLeft ? Q.Env.quotaLeft() : 100;
    if (!work.hasMaint && work.hasDue && mode !== 'DRYRUN' && preQuota !== null && preQuota <= 0) {
      return { skipped: 'no_quota', sent: 0 };
    }

    var lock = null;
    if (typeof LockService !== 'undefined') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(5000)) return { skipped: 'busy', sent: 0 };
    }

    var allowList = {};
    String(cfgStr('MAIL_TEST_ALLOWLIST', '')).split(',').forEach(function (s) {
      var em = s.trim().toLowerCase();
      if (em) allowList[em] = true;
    });
    var senderName = cfgStr('SENDER_NAME', 'QLCV CBTD');
    var replyTo = cfgStr('REPLY_TO', '');

    var t0 = Q.Env.now().getTime();
    var nowIso = U.isoNow();
    var todayVn = vnYmdOf(t0);
    var leaseUntil = new Date(t0 + cfg.leaseMin * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    var picked = [], quota = 100;

    try {
      Q.Repo.resetCache();
      Q.Repo.beginBatch();
      quota = Q.Env.quotaLeft ? Q.Env.quotaLeft() : 100;
      var all = Q.Repo.outbox.all().map(function (r) { return Object.assign({}, r); });

      // 1) Thu hồi lease hết hạn, áp cờ hủy/gửi lại, hủy REMIND quá hạn từ ngày trước.
      all.forEach(function (r) {
        var patch = null;
        if (r.status === 'PROCESSING' && r.lease_until && r.lease_until < nowIso) {
          patch = { status: (Number(r.attempts) || 0) >= cfg.maxAttempts ? 'FAILED' : 'PENDING', lease_until: '', last_error: 'RECOVERED' };
        }
        if (r.cancel_requested === 'Y' && r.status !== 'SENT') {
          patch = Object.assign(patch || {}, { status: 'CANCELLED', cancel_requested: '' });
        } else if (r.retry_requested === 'Y' && r.status === 'FAILED') {
          patch = Object.assign(patch || {}, { status: 'PENDING', attempts: 0, retry_requested: '', last_error: '' });
        } else if (r.kind === 'REMIND' && (r.status === '' || r.status === 'PENDING' || r.status === 'DEFERRED') && vnYmdOf(r.created_at) < todayVn) {
          patch = Object.assign(patch || {}, { status: 'CANCELLED', last_error: 'EXPIRED_DAY' });
        }
        if (patch) {
          Q.Repo.outbox.update(r.msg_id, patch);
          Object.assign(r, patch);
        }
      });

      var sel = Mail.pickBatch(all, quota, cfg, nowIso);
      sel.deferred.forEach(function (r) {
        if (r.status !== 'DEFERRED') Q.Repo.outbox.update(r.msg_id, { status: 'DEFERRED' });
      });
      sel.picked.forEach(function (r) {
        var nextAtt = (Number(r.attempts) || 0) + 1;
        Q.Repo.outbox.update(r.msg_id, { status: 'PROCESSING', attempts: nextAtt, lease_until: leaseUntil });
        r.attempts = nextAtt;
        picked.push(r);
      });
      Q.Repo.commitBatch();
      Q.Env.flush();
    } catch (err) {
      Q.Repo.rollbackBatch();
      throw err;
    } finally {
      if (lock) { try { lock.releaseLock(); } catch (e) { /* bỏ qua */ } lock = null; }
    }

    // 2) Gửi thư ngoài khóa, ghi kết quả theo từng nhóm 5 thư.
    var sentCount = 0, failedCount = 0, deferredCount = 0, quotaStopped = false;
    var results = [];

    function flushResults() {
      if (!results.length) return;
      var wr = results.splice(0, results.length);
      Q.Env.lock(function () {
        Q.Repo.resetTables(['EmailOutbox']);
        Q.Repo.beginBatch();
        try {
          wr.forEach(function (x) { Q.Repo.outbox.update(x.msgId, x.patch); });
          Q.Repo.commitBatch();
          Q.Env.flush();
        } catch (e) { Q.Repo.rollbackBatch(); throw e; }
      });
    }

    for (var i = 0; i < picked.length; i++) {
      var r = picked[i];
      var elapsed = Q.Env.now().getTime() - t0;
      if (quotaStopped || (!opts.ignoreTimeLimit && elapsed > 270000)) {
        results.push({ msgId: r.msg_id, patch: { status: quotaStopped ? 'DEFERRED' : 'PENDING', lease_until: '' } });
        if (quotaStopped) deferredCount++;
        continue;
      }
      var to = String(r.recipient_email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(to)) {
        results.push({ msgId: r.msg_id, patch: { status: 'FAILED', lease_until: '', last_error: 'INVALID_EMAIL' } });
        failedCount++;
      } else if (mode === 'DRYRUN') {
        results.push({ msgId: r.msg_id, patch: { status: 'SENT', sent_at: U.isoNow(), lease_until: '', last_error: 'DRYRUN', html_body: '', text_body: '' } });
        sentCount++;
      } else if (mode === 'TEST' && !allowList[to]) {
        results.push({ msgId: r.msg_id, patch: { status: 'CANCELLED', lease_until: '', last_error: 'TEST_FILTERED' } });
      } else {
        try {
          Q.Env.sendEmail(to, r.subject, r.text_body, r.html_body, {
            name: r.sender_name || senderName,
            replyTo: (r.reply_to || replyTo) || undefined
          });
          results.push({ msgId: r.msg_id, patch: { status: 'SENT', sent_at: U.isoNow(), lease_until: '', last_error: '', html_body: '', text_body: '' } });
          sentCount++;
        } catch (err) {
          var msgErr = String((err && err.message) || err);
          if (isQuotaErr(msgErr)) {
            quotaStopped = true;
            results.push({ msgId: r.msg_id, patch: { status: 'DEFERRED', lease_until: '', last_error: msgErr.slice(0, 200) } });
            deferredCount++;
          } else if ((Number(r.attempts) || 0) >= cfg.maxAttempts) {
            results.push({ msgId: r.msg_id, patch: { status: 'FAILED', lease_until: '', last_error: msgErr.slice(0, 200) } });
            failedCount++;
          } else {
            var backoffMs = 5 * Math.pow(2, Number(r.attempts) || 1) * 60000;
            var nb = new Date(Q.Env.now().getTime() + backoffMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
            results.push({ msgId: r.msg_id, patch: { status: 'PENDING', not_before: nb, lease_until: '', last_error: msgErr.slice(0, 200) } });
          }
        }
      }
      if (results.length >= 5) flushResults();
    }
    flushResults();

    // 3) Cảnh báo quản trị viên khi quota còn thấp (tối đa 1 lần/ngày; gửi MailApp ngoài khóa ghi).
    var quotaAfter = Q.Env.quotaLeft ? Q.Env.quotaLeft() : quota;
    if (quotaAfter !== null && quotaAfter !== undefined && Q.Env.cachePut) {
      try { Q.Env.cachePut('mail:quota_last', JSON.stringify({ quotaLeft: quotaAfter, at: U.isoNow() }), 86400); } catch (e) { /* bỏ qua */ }
    }
    if (mode !== 'DRYRUN' && quotaAfter !== null && quotaAfter < cfg.alertAt) {
      var adminEmail = cfgStr('ADMIN_EMAIL', '');
      var alertKey = 'ADMIN_ALERT|' + compactYmd(todayVn);
      if (adminEmail && EMAIL_RE.test(adminEmail)) {
        var pendingAlert = null;
        Q.Env.lock(function () {
          Q.Repo.resetTables(['EmailOutbox']);
          if (!Q.Repo.outbox.byKey(alertKey)) {
            var rowsNow = Q.Repo.outbox.all();
            var alertMsg = Ext.formatAdminAlertEmail({
              quotaLeft: quotaAfter, alertAt: cfg.alertAt,
              pending: rowsNow.filter(function (x) { return x.status === 'PENDING'; }).length,
              deferred: rowsNow.filter(function (x) { return x.status === 'DEFERRED'; }).length,
              failed: rowsNow.filter(function (x) { return x.status === 'FAILED'; }).length,
              lastRun: U.isoNow(), appUrl: cfgStr('APP_URL', '')
            });
            Q.Repo.beginBatch();
            Mail.enqueue([{ dedupeKey: alertKey, kind: 'ADMIN_ALERT', priority: 1, to: adminEmail, subject: alertMsg.subject, text: alertMsg.text }]);
            var rec = Q.Repo.outbox.byKey(alertKey);
            if (rec) {
              // Đánh dấu SENT ngay trong Lock 1 để đảm bảo không bao giờ gửi trùng cảnh báo nếu Lock 2 gặp BUSY.
              Q.Repo.outbox.update(rec.msg_id, { status: 'SENT', sent_at: U.isoNow(), attempts: 1 });
              pendingAlert = { msgId: rec.msg_id, subject: alertMsg.subject, text: alertMsg.text };
            }
            Q.Repo.commitBatch();
            Q.Env.flush();
          }
        });
        if (pendingAlert) {
          try {
            Q.Env.sendEmail(adminEmail, pendingAlert.subject, pendingAlert.text, '', { name: senderName });
            Q.Env.lock(function () {
              Q.Repo.resetTables(['EmailOutbox']);
              Q.Repo.beginBatch();
              Q.Repo.outbox.update(pendingAlert.msgId, { text_body: '' });
              Q.Repo.commitBatch();
              Q.Env.flush();
            });
          } catch (e) { /* bỏ qua nếu hết hẳn quota */ }
        }
      }
    }

    return { sent: sentCount, failed: failedCount, deferred: deferredCount, quotaLeft: quotaAfter };
  };

  /** Trả về map trạng thái thư mới nhất theo danh sách taskIds (dùng chung cho task.list, task.get, mail.status). */
  Mail.statusMap = function (taskIds) {
    var ids = Array.isArray(taskIds) ? taskIds.slice(0, 100) : [];
    var out = {};
    ids.forEach(function (tid) {
      var rows = Q.Repo.outbox.forTask(tid);
      if (!rows.length) return;
      var latest = rows[rows.length - 1];
      out[tid] = { msgId: latest.msg_id, kind: latest.kind, status: latest.status || 'PENDING', sentAt: latest.sent_at || null, lastError: latest.last_error || '' };
    });
    return out;
  };

  /** Trả về trạng thái thư mới nhất cho danh sách taskIds trong phạm vi người gọi được xem (F09). */
  Mail.status = function (ctx, p) {
    P.require(ctx, 'task.view');
    var ids = Array.isArray(p && p.taskIds) ? p.taskIds : [];
    var vis = {};
    P.visibleTasks(ctx).forEach(function (t) { vis[t.task_id] = true; });
    var allowed = ids.filter(function (id) { return !!vis[id]; });
    return { items: Mail.statusMap(allowed) };
  };

  /** Đặt cờ gửi lại một thư FAILED (Admin hoặc người có quyền cập nhật công việc gắn với thư đó). */
  Mail.retry = function (ctx, p, meta) {
    if (ctx.role !== 'Admin' && !P.has(ctx, 'task.update')) U.fail('FORBIDDEN', 'Bạn không có quyền gửi lại thư.');
    var rec = Q.Repo.outbox.find(p && p.msgId);
    if (!rec) U.fail('NOT_FOUND', 'Không tìm thấy thư.');
    if (ctx.role !== 'Admin') {
      if (!rec.task_id) U.fail('FORBIDDEN', 'Bạn không có quyền gửi lại thư hệ thống.');
      P.taskOrFail(ctx, rec.task_id);
      P.assertCanWriteTask(ctx, rec.task_id);
    }
    if (rec.status !== 'FAILED') U.fail('CONFLICT', 'Chỉ có thể gửi lại thư đang ở trạng thái Lỗi.');
    Q.Repo.outbox.update(rec.msg_id, { retry_requested: 'Y' });
    return { ok: true, msgId: rec.msg_id };
  };

  /** Thống kê hàng đợi & quota cho Admin. */
  Mail.adminStats = function (ctx) {
    P.require(ctx, 'user.manage');
    var counts = { pending: 0, processing: 0, sent: 0, failed: 0, deferred: 0, cancelled: 0 };
    var failedList = [];
    var warning = '';
    try {
      var rows = Q.Repo.outbox.all();
      rows.forEach(function (r) {
        var k = String(r.status || 'PENDING').toLowerCase();
        if (counts[k] !== undefined) counts[k]++;
        if (r.status === 'FAILED') {
          failedList.push({ msgId: r.msg_id, kind: r.kind, taskId: r.task_id, to: r.recipient_email, lastError: r.last_error, createdAt: r.created_at });
        }
      });
    } catch (e) {
      warning = 'Chưa đọc được tab EmailOutbox (hãy chạy bootstrapDatabase() và Deploy bản mới): ' + String((e && e.message) || e);
    }
    var quota = null;
    try {
      quota = Q.Env.quotaLeft ? Q.Env.quotaLeft() : null;
    } catch (e) {
      quota = null;
    }
    if (quota !== null && quota !== undefined && Q.Env.cachePut) {
      try { Q.Env.cachePut('mail:quota_last', JSON.stringify({ quotaLeft: quota, at: U.isoNow() }), 86400); } catch (e) { /* bỏ qua */ }
    } else if (quota === null && Q.Env.cacheGet) {
      try {
        var cachedQuota = Q.Env.cacheGet('mail:quota_last');
        if (cachedQuota) {
          var parsedQ = JSON.parse(cachedQuota);
          if (parsedQ && typeof parsedQ.quotaLeft === 'number') quota = parsedQ.quotaLeft;
        }
      } catch (e) { /* bỏ qua */ }
    }
    return {
      quotaLeft: quota,
      counts: counts,
      failed: failedList.slice(-30).reverse(),
      warning: warning || undefined
    };
  };

  /** Xuất toàn bộ danh sách EmailOutbox để Admin lưu trữ trước khi xóa (chỉ Admin). */
  Mail.adminExport = function (ctx) {
    P.require(ctx, 'user.manage');
    var rows = Q.Repo.outbox.all();
    return {
      items: rows.map(function (r) {
        return {
          msgId: r.msg_id,
          kind: r.kind,
          taskId: r.task_id || '',
          to: r.recipient_email,
          subject: r.subject || '',
          status: r.status || 'PENDING',
          attempts: Number(r.attempts) || 0,
          sentAt: r.sent_at || '',
          lastError: r.last_error || '',
          senderName: r.sender_name || '',
          replyTo: r.reply_to || '',
          createdAt: r.created_at || ''
        };
      })
    };
  };

  /** Lưu trữ & xóa các thư đã kết thúc (SENT, CANCELLED) trong EmailOutbox; giữ lại thư chờ/lỗi (Lựa chọn A). */
  Mail.adminClear = function (ctx, p, meta) {
    P.require(ctx, 'user.manage');
    var key = 'evt-mail.clearOutbox-' + meta.requestId;
    var dup = Q.Audit.find(key);
    if (dup) {
      return { cleared: 0, kept: Q.Repo.outbox.count(), replayed: true };
    }
    var fileName = U.str(p && p.fileName, { field: 'fileName', label: 'Tên file đã xuất', required: true, max: 200 });
    var filePath = U.str(p && p.filePath, { field: 'filePath', label: 'Đường dẫn / nơi lưu', max: 300 }) || 'Thư mục Tải xuống (Downloads)';
    var savedAt = U.str(p && p.savedAt, { field: 'savedAt', label: 'Ngày giờ lưu file', required: true, max: 60 });
    var exportedCount = Math.max(0, parseInt(p && p.exportedCount, 10) || 0);

    var all = Q.Repo.outbox.all().map(function (r) { return Object.assign({}, r); });
    var kept = all.filter(function (r) { return r.status !== 'SENT' && r.status !== 'CANCELLED'; });
    var cleared = all.length - kept.length;
    if (cleared > 0) {
      Q.Repo.outbox.replaceAll(kept);
    }
    var info = fileName + ' | ' + filePath + ' | ' + savedAt + ' (xuất ' + exportedCount + ', xóa ' + cleared + ', giữ ' + kept.length + ')';
    Q.Audit.log(ctx, 'mail.clearOutbox', 'EmailOutboxExport', info, key);
    return { cleared: cleared, kept: kept.length, replayed: false };
  };

  /** Chính người dùng bật/tắt nhận thư (email_optout). */
  Mail.updateNotify = function (ctx, p, meta) {
    var optOut = U.bool(p && p.emailOptOut) ? 'Y' : '';
    Q.Repo.users.update(ctx.user.user_id, { email_optout: optOut, updated_at: U.isoNow() });
    Q.UserCache.clear(ctx.user.email);
    return { emailOptOut: optOut === 'Y' };
  };

  /** Dọn thư [QLCV] đã gửi trên Gmail cũ hơn MAIL_TRASH_OLDER_DAYS (mặc định 7 ngày) theo lô 100 threads. */
  Mail.cleanupSentGmail = function (opts) {
    opts = opts || {};
    var gmail = opts.gmailApp || (typeof GmailApp !== 'undefined' ? GmailApp : null);
    if (!gmail) return { skipped: 'no_gmail_app', trashed: 0, batches: 0 };
    var days = cfgInt('MAIL_TRASH_OLDER_DAYS', (Q.Config && Q.Config.MAIL_TRASH_OLDER_DAYS) || 7);
    var query = cfgStr('MAIL_TRASH_QUERY', 'in:sent subject:"[QLCV]" older_than:' + days + 'd');
    var batchSize = Math.min(100, Math.max(1, Number(opts.batchSize) || 100));
    var maxBatches = Math.max(1, Number(opts.maxBatches) || 5);
    var t0 = Q.Env.now().getTime(), trashed = 0, batches = 0;

    for (var b = 0; b < maxBatches; b++) {
      if (!opts.ignoreTimeLimit && Q.Env.now().getTime() - t0 > 240000) break;
      var threads = gmail.search(query, 0, batchSize);
      if (!threads || !threads.length) break;
      gmail.moveThreadsToTrash(threads);
      trashed += threads.length;
      batches++;
      if (threads.length < batchSize) break;
    }
    return { trashed: trashed, batches: batches, query: query };
  };
})(QLCV);
