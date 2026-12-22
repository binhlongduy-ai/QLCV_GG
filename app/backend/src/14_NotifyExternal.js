/**
 * Hạ tầng mẫu thư điện tử an toàn (không chứa thông tin khách hàng/tín dụng) & gửi SMS/Zalo ZNS.
 * - Mọi Email được xếp hàng qua MailService (50_Svc_Mail.js) vào EmailOutbox để gửi ngoài khóa ghi.
 * - SMS / Zalo ZNS gửi qua Webhook / eSMS / Zalo OA API (cấu hình qua Script Properties).
 */
(function (Q) {
  'use strict';

  var Ext = Q.NotifyExternal = {};

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function cleanOneLine(s, maxLen) {
    var out = String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    return maxLen && out.length > maxLen ? out.slice(0, maxLen - 1) + '…' : out;
  }

  function fmtDateVi(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(ymd || '—');
  }

  function daysText(dueYmd, todayYmd) {
    if (!dueYmd || !todayYmd) return '';
    var d1 = new Date(dueYmd + 'T00:00:00Z').getTime();
    var d0 = new Date(todayYmd + 'T00:00:00Z').getTime();
    var diff = Math.round((d1 - d0) / 86400000);
    if (diff < 0) return 'đã quá hạn ' + Math.abs(diff) + ' ngày';
    if (diff === 0) return 'hạn hôm nay';
    return 'còn ' + diff + ' ngày';
  }

  function priorityLabel(p) { return p === 'high' ? 'Cao' : p === 'low' ? 'Thấp' : 'Bình thường'; }
  function statusLabel(s) { return s === 'completed' ? 'Đã hoàn thành' : s === 'in_progress' ? 'Đang thực hiện' : 'Chưa làm'; }

  function wrapHtml(headerText, fullName, bodyBlocksHtml, ctaUrl, ctaLabel, footerText) {
    var cta = ctaUrl
      ? '<p style="margin-top:16px;"><a href="' + escHtml(ctaUrl) + '" style="display:inline-block;background:#1f4e79;color:#ffffff;padding:10px 18px;text-decoration:none;border-radius:4px;">' + escHtml(ctaLabel || 'Mở công việc') + '</a></p>'
      : '';
    var footer = footerText || 'Thư tự động từ hệ thống QLCV. Vui lòng không trả lời thư này; mọi trao đổi thực hiện trong ứng dụng.';
    return '<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#1f2933;">' +
      '<div style="background:#1f4e79;color:#ffffff;padding:12px 16px;font-size:16px;font-weight:bold;">QLCV – ' + escHtml(headerText) + '</div>' +
      '<div style="padding:16px;font-size:14px;line-height:1.5;">' +
      '<p>Kính gửi Anh/Chị ' + escHtml(fullName || '') + ',</p>' +
      bodyBlocksHtml + cta +
      '</div>' +
      '<div style="padding:12px 16px;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">' + escHtml(footer) + '</div>' +
      '</div>';
  }

  function infoTableHtml(rows) {
    return '<table style="border-collapse:collapse;width:100%;max-width:600px;margin:10px 0;">' +
      rows.map(function (r) {
        return '<tr><td style="padding:6px 10px;border:1px solid #e5e7eb;background:#f8fafc;font-weight:bold;width:155px;">' +
          escHtml(r[0]) + '</td><td style="padding:6px 10px;border:1px solid #e5e7eb;">' + escHtml(r[1]) + '</td></tr>';
      }).join('') + '</table>';
  }

  /** Mẫu 1 – Giao việc mới (ASSIGN): chỉ chứa mã việc, tiêu đề, hạn, mức ưu tiên, phối hợp, link. */
  Ext.formatAssignEmail = function (d) {
    var t = d.task, title = cleanOneLine(t.title, 120);
    var dueVi = fmtDateVi(t.due_at), dTxt = daysText(t.due_at, d.today);
    var subject = cleanOneLine('[QLCV] Giao việc mới: ' + title + ' (hạn ' + dueVi + ')', 150);
    var taskUrl = d.appUrl ? (d.appUrl + '/#/tasks/' + t.task_id) : '';
    var coords = d.collaborator ? d.collaborator.full_name : 'Không có';
    var creator = d.actor ? d.actor.full_name : '—';

    var text = [
      'Kính gửi Anh/Chị ' + (d.recipientName || '') + ',',
      '',
      creator + ' vừa giao cho Anh/Chị một công việc trên hệ thống QLCV.',
      'Mã việc:          ' + t.task_code,
      'Nội dung:         ' + cleanOneLine(t.title, 200),
      'Hạn hoàn thành:   ' + dueVi + (dTxt ? ' (' + dTxt + ')' : ''),
      'Mức ưu tiên:      ' + priorityLabel(t.priority),
      'Người phối hợp:   ' + coords
    ];
    if (taskUrl) text.push('Mở công việc:     ' + taskUrl);
    text.push('', 'Thư tự động từ hệ thống QLCV. Vui lòng không trả lời thư này.');

    var block = '<p>' + escHtml(creator) + ' vừa giao cho Anh/Chị một công việc trên hệ thống QLCV.</p>' +
      infoTableHtml([
        ['Mã việc', t.task_code],
        ['Nội dung', cleanOneLine(t.title, 200)],
        ['Hạn hoàn thành', dueVi + (dTxt ? ' (' + dTxt + ')' : '')],
        ['Mức ưu tiên', priorityLabel(t.priority)],
        ['Người phối hợp', coords]
      ]);

    return { subject: subject, text: text.join('\n'), html: wrapHtml('Giao việc mới', d.recipientName, block, taskUrl, 'Mở công việc') };
  };

  /** Mẫu 2 – Nhắc việc (REMIND): không chứa thông tin khách hàng/tín dụng. */
  Ext.formatRemindEmail = function (d) {
    var t = d.task, title = cleanOneLine(t.title, 120);
    var dueVi = fmtDateVi(t.due_at), dTxt = daysText(t.due_at, d.today);
    var subject = cleanOneLine('[QLCV] Nhắc việc: ' + title + (dTxt ? ' – ' + dTxt : ''), 150);
    var taskUrl = d.appUrl ? (d.appUrl + '/#/tasks/' + t.task_id) : '';
    var sender = d.actor ? d.actor.full_name : '—';
    var note = cleanOneLine(d.note, 300);

    var text = [
      'Kính gửi Anh/Chị ' + (d.recipientName || '') + ',',
      '',
      sender + ' nhắc Anh/Chị về công việc dưới đây (lần nhắc thứ ' + (d.remindN || 1) + ' trong ngày).',
      'Mã việc:          ' + t.task_code,
      'Nội dung:         ' + cleanOneLine(t.title, 200),
      'Hạn hoàn thành:   ' + dueVi + (dTxt ? ' (' + dTxt + ')' : ''),
      'Mức ưu tiên:      ' + priorityLabel(t.priority),
      'Trạng thái:       ' + statusLabel(t.status) + ' (' + (t.approved_progress || 0) + '%)'
    ];
    if (note) text.push('Lời nhắn:         ' + note);
    if (taskUrl) text.push('Mở công việc:     ' + taskUrl);
    text.push('', 'Nếu đã hoàn thành, Anh/Chị vui lòng cập nhật trạng thái trong ứng dụng để không nhận thêm nhắc nhở.');

    var rows = [
      ['Mã việc', t.task_code],
      ['Nội dung', cleanOneLine(t.title, 200)],
      ['Hạn hoàn thành', dueVi + (dTxt ? ' (' + dTxt + ')' : '')],
      ['Mức ưu tiên', priorityLabel(t.priority)],
      ['Trạng thái', statusLabel(t.status) + ' (' + (t.approved_progress || 0) + '%)']
    ];
    if (note) rows.push(['Lời nhắn', note]);
    var block = '<p>' + escHtml(sender) + ' nhắc Anh/Chị về công việc dưới đây (lần nhắc thứ ' + (d.remindN || 1) + ' trong ngày).</p>' + infoTableHtml(rows);

    return { subject: subject, text: text.join('\n'), html: wrapHtml('Nhắc việc', d.recipientName, block, taskUrl, 'Mở công việc') };
  };

  /** Mẫu 3 – Digest quá hạn / đến hạn hôm nay / sắp đến hạn (tối đa 15 việc/nhóm). */
  Ext.formatDigestEmail = function (d) {
    var parts = [];
    if (d.overdue.length) parts.push(d.overdue.length + ' việc quá hạn');
    if (d.dueToday.length) parts.push(d.dueToday.length + ' đến hạn hôm nay');
    if (d.dueSoon.length) parts.push(d.dueSoon.length + ' sắp đến hạn');
    if (d.broadcasts && d.broadcasts.length) parts.push(d.broadcasts.length + ' thông báo nhóm');
    if (d.warnings && d.warnings.length) parts.push(d.warnings.length + ' cảnh báo');
    var dateVi = fmtDateVi(d.today);
    var subject = cleanOneLine('[QLCV] ' + dateVi + ': ' + parts.join(', '), 150);
    var listUrl = d.appUrl ? (d.appUrl + '/#/tasks') : '';

    var text = ['Kính gửi Anh/Chị ' + (d.recipientName || '') + ',', '', 'Tổng hợp thông tin cần lưu ý ngày ' + dateVi + ':'];
    var blocks = '<p>Tổng hợp thông tin cần lưu ý ngày <strong>' + escHtml(dateVi) + '</strong>:</p>';

    function addSection(title, items, diffLabelFn) {
      if (!items.length) return;
      var shown = items.slice(0, 15), extra = items.length - shown.length;
      text.push('', title + ' (' + items.length + ')');
      shown.forEach(function (it) {
        text.push('  ' + it.taskCode + ' | ' + cleanOneLine(it.title, 80) + ' | hạn ' + fmtDateVi(it.dueAt) + ' | ' + diffLabelFn(it) + ' | ' + it.roleText);
      });
      if (extra > 0) text.push('  ... và ' + extra + ' việc khác, xem trong ứng dụng.');

      blocks += '<h4 style="margin:14px 0 6px;color:#1f4e79;">' + escHtml(title + ' (' + items.length + ')') + '</h4>' +
        '<table style="border-collapse:collapse;width:100%;font-size:13px;">' +
        '<tr style="background:#f1f5f9;"><th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Mã</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Công việc</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Hạn</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Chênh lệch</th>' +
        '<th style="padding:6px;border:1px solid #e5e7eb;text-align:left;">Vai trò</th></tr>' +
        shown.map(function (it) {
          return '<tr><td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(it.taskCode) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(cleanOneLine(it.title, 80)) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(fmtDateVi(it.dueAt)) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(diffLabelFn(it)) + '</td>' +
            '<td style="padding:6px;border:1px solid #e5e7eb;">' + escHtml(it.roleText) + '</td></tr>';
        }).join('') + '</table>';
      if (extra > 0) blocks += '<p style="font-size:12px;color:#6b7280;">… và ' + extra + ' việc khác, xem trong ứng dụng.</p>';
    }

    addSection('I. QUÁ HẠN', d.overdue, function (it) { return 'quá ' + Math.abs(it.diffDays) + ' ngày'; });
    addSection('II. ĐẾN HẠN HÔM NAY', d.dueToday, function () { return 'hôm nay'; });
    addSection('III. SẮP ĐẾN HẠN TRONG ' + (d.dueSoonDays || 2) + ' NGÀY', d.dueSoon, function (it) { return 'còn ' + it.diffDays + ' ngày'; });
    if (d.broadcasts && d.broadcasts.length) {
      text.push('', 'IV. THÔNG BÁO NHÓM MỚI (' + d.broadcasts.length + ')');
      blocks += '<h4 style="margin:14px 0 6px;color:#1f4e79;">' + escHtml('IV. THÔNG BÁO NHÓM MỚI (' + d.broadcasts.length + ')') + '</h4><ul style="margin:4px 0 10px;padding-left:18px;font-size:13px;">';
      d.broadcasts.slice(0, 15).forEach(function (b) {
        text.push('  - ' + b.message);
        blocks += '<li style="margin:3px 0;">' + escHtml(b.message) + '</li>';
      });
      blocks += '</ul>';
    }
    if (d.warnings && d.warnings.length) {
      text.push('', 'V. CẢNH BÁO ĐĂNG NHẬP & NHÂN SỰ');
      blocks += '<h4 style="margin:14px 0 6px;color:#9a3412;">V. CẢNH BÁO ĐĂNG NHẬP & NHÂN SỰ</h4><ul style="margin:4px 0 10px;padding-left:18px;font-size:13px;">';
      d.warnings.forEach(function (w) {
        text.push('  - ' + w);
        blocks += '<li style="margin:3px 0;">' + escHtml(w) + '</li>';
      });
      blocks += '</ul>';
    }
    if (listUrl) text.push('', 'Mở danh sách công việc: ' + listUrl);

    return { subject: subject, text: text.join('\n'), html: wrapHtml('Tổng hợp công việc hằng ngày', d.recipientName, blocks, listUrl, 'Mở danh sách công việc') };
  };

  /** Mẫu 4 – Cảnh báo quản trị viên khi quota gửi mail xuống thấp. */
  Ext.formatAdminAlertEmail = function (d) {
    var subject = cleanOneLine('[QLCV] Cảnh báo: hạn mức gửi mail còn ' + d.quotaLeft + ' lượt', 150);
    var lines = [
      'Hạn mức gửi mail hôm nay còn ' + d.quotaLeft + ' lượt (ngưỡng cảnh báo ' + d.alertAt + ').',
      'Thư đang chờ: ' + d.pending + '. Thư hoãn do hết hạn mức: ' + d.deferred + '. Thư lỗi: ' + d.failed + '.',
      'Giờ chạy gần nhất: ' + d.lastRun + '.'
    ];
    if (d.appUrl) lines.push('Xem chi tiết trong màn hình Quản trị: ' + d.appUrl + '/#/admin');
    return { subject: subject, text: lines.join('\n'), html: '' };
  };

  /** Mẫu 5 – Thông báo nhóm tới đơn vị (BROADCAST): đầy đủ nội dung, Reply-To về người tạo, link mở mục Thông báo. */
  Ext.formatBroadcastEmail = function (d) {
    var senderName = (d.actor && d.actor.full_name) || '—';
    var senderEmail = (d.actor && d.actor.email) || '';
    var unit = d.unit || '';
    var bodyMsg = String(d.message || '').trim();
    var subject = cleanOneLine('[QLCV] Thông báo nhóm (' + unit + ') – ' + senderName, 150);
    var notifyUrl = d.appUrl ? (d.appUrl + '/#/notifications') : '';
    var noteLine = 'Mail được gửi từ Hệ thống QLCV CBTD bởi ' + senderName +
      (senderEmail ? ' (' + senderEmail + '). Anh/Chị có thể bấm Trả lời (Reply) để phản hồi trực tiếp tới ' + senderEmail + '.' : '.');

    var text = [
      'Kính gửi Anh/Chị ' + (d.recipientName || '') + ',',
      '',
      senderName + ' vừa gửi thông báo nhóm tới đơn vị ' + unit + ':',
      '',
      bodyMsg,
      ''
    ];
    if (notifyUrl) text.push('Mở mục Thông báo trong QLCV CBTD: ' + notifyUrl);
    text.push('', noteLine);

    var safeMsgHtml = escHtml(bodyMsg).replace(/\r?\n/g, '<br>');
    var block = '<p><strong>' + escHtml(senderName) + '</strong> vừa gửi thông báo nhóm tới đơn vị <strong>' + escHtml(unit) + '</strong>:</p>' +
      '<div style="background:#f8fafc;border-left:4px solid #1f4e79;padding:12px 14px;margin:10px 0;color:#1f2933;">' + safeMsgHtml + '</div>' +
      infoTableHtml([
        ['Đơn vị nhận', unit],
        ['Người tạo thông báo', senderName],
        ['Email trả lời', senderEmail || '—']
      ]);

    return {
      subject: subject,
      text: text.join('\n'),
      html: wrapHtml('Thông báo nhóm · ' + unit, d.recipientName, block, notifyUrl, 'Mở mục Thông báo', noteLine)
    };
  };

  /** Mẫu 6 – Thông báo cấp tài khoản mới (WELCOME). */
  Ext.formatWelcomeEmail = function (d) {
    var u = d.user;
    var roleName = (d.role && d.role.name) ? d.role.name : ((d.role && d.role.code) || '—');
    var creator = d.actor ? d.actor.full_name : 'Quản trị viên';
    var loginUrl = d.appUrl ? String(d.appUrl).replace(/\/+$/, '') + '/' : '';
    var subject = cleanOneLine('[QLCV] Thông báo cấp tài khoản sử dụng hệ thống QLCV_CBTD', 150);

    var text = [
      'Kính gửi Anh/Chị ' + (u.full_name || '') + ',',
      '',
      creator + ' vừa tạo tài khoản sử dụng hệ thống Quản lý công việc (QLCV_CBTD) cho Anh/Chị.',
      'Email đăng nhập:  ' + u.email,
      'Mã cán bộ:        ' + u.employee_code,
      'Đơn vị:           ' + u.org_unit,
      'Vai trò:          ' + roleName
    ];
    if (loginUrl) text.push('Link đăng nhập:   ' + loginUrl);
    text.push('', 'Anh/Chị vui lòng mở link trên và bấm "Đăng nhập với Google" bằng đúng email ' + u.email + '.');

    var block = '<p>' + escHtml(creator) + ' vừa tạo tài khoản sử dụng hệ thống <strong>QLCV_CBTD</strong> cho Anh/Chị.</p>' +
      infoTableHtml([
        ['Email đăng nhập', u.email],
        ['Mã cán bộ', u.employee_code],
        ['Đơn vị', u.org_unit],
        ['Vai trò', roleName]
      ]) +
      '<p>Anh/Chị vui lòng truy cập hệ thống và bấm <strong>Đăng nhập với Google</strong> bằng đúng địa chỉ email trên.</p>';

    return {
      subject: subject,
      text: text.join('\n'),
      html: wrapHtml('Thông báo cấp tài khoản', u.full_name, block, loginUrl, 'Đăng nhập QLCV')
    };
  };

  function normPhone(tel) {
    var s = String(tel || '').replace(/[^\d+]/g, '');
    if (!s) return '';
    if (s.indexOf('0') === 0) s = '84' + s.slice(1);
    else if (s.indexOf('+') === 0) s = s.slice(1);
    return s;
  }

  function sendSmsOne(phone, smsText, payload) {
    var Env = Q.Env;
    var provider = String(Env.prop('SMS_PROVIDER') || '').trim().toLowerCase();
    if (!provider || provider === 'none') return { sent: false, status: 'not_configured' };
    var p = normPhone(phone);
    if (!p) return { sent: false, status: 'missing_phone' };

    if (provider === 'webhook') {
      var url = Env.prop('SMS_WEBHOOK_URL');
      if (!url || !Env.postJson) return { sent: false, status: 'missing_webhook_url' };
      var token = Env.prop('SMS_WEBHOOK_TOKEN');
      var r = Env.postJson(url, { phone: p, message: smsText, meta: payload }, token ? { Authorization: 'Bearer ' + token } : {});
      return { sent: r && r.status >= 200 && r.status < 300, status: r && r.status >= 200 && r.status < 300 ? 'sent' : 'error_' + (r && r.status) };
    }
    if (provider === 'esms') {
      var apiKey = Env.prop('ESMS_API_KEY'), secret = Env.prop('ESMS_SECRET_KEY'), brand = Env.prop('ESMS_BRANDNAME') || 'QLCV_CBTD';
      if (!apiKey || !secret || !Env.postJson) return { sent: false, status: 'missing_esms_keys' };
      var er = Env.postJson('https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/', {
        ApiKey: apiKey, SecretKey: secret, Phone: p, Content: smsText, Brandname: brand, SmsType: '2'
      });
      var ok = er && er.json && String(er.json.CodeResult) === '100';
      return { sent: !!ok, status: ok ? 'sent' : 'esms_error' };
    }
    if (provider === 'zalo_zns') {
      var oaToken = Env.prop('ZALO_OA_TOKEN'), tplId = Env.prop('ZALO_ZNS_TEMPLATE_ID');
      if (!oaToken || !tplId || !Env.postJson) return { sent: false, status: 'missing_zalo_keys' };
      var zr = Env.postJson('https://business.openapi.zalo.me/message/template', {
        phone: p, template_id: tplId, template_data: payload
      }, { access_token: oaToken });
      var zok = zr && zr.json && zr.json.error === 0;
      return { sent: !!zok, status: zok ? 'sent' : 'zalo_error' };
    }
    return { sent: false, status: 'unsupported_provider' };
  }

  /** Gửi SMS / Zalo ZNS cho CBTD chính và Người phối hợp (giai đoạn 1 giữ gửi trực tiếp). */
  Ext.sendSmsReminders = function (d) {
    var smsSent = 0, smsStatus = 'not_configured', seenPhone = {};
    var smsText = '[QLCV CBTD] Nhac viec ' + (d.late ? 'QUA HAN' : 'UU TIEN CAO') + ': ' + d.task.task_code + ' - ' + d.task.title + ' (han ' + d.task.due_at + ')';
    var smsPayload = { taskCode: d.task.task_code, title: d.task.title, dueAt: d.task.due_at, priority: d.task.priority };
    (d.smsRecipients || []).forEach(function (u) {
      if (!u || !u.phone) { if (smsStatus === 'not_configured') smsStatus = 'missing_phone'; return; }
      var p = normPhone(u.phone);
      if (!p || seenPhone[p]) return;
      seenPhone[p] = true;
      try {
        var sr = sendSmsOne(p, smsText, smsPayload);
        if (sr.sent) { smsSent++; smsStatus = 'sent'; }
        else if (smsStatus !== 'sent') smsStatus = sr.status;
      } catch (e) {
        if (smsStatus !== 'sent') smsStatus = 'error';
      }
    });
    if (!d.smsRecipients || !d.smsRecipients.length) smsStatus = 'no_recipients';
    return { smsSent: smsSent, smsStatus: smsStatus };
  };
})(QLCV);
