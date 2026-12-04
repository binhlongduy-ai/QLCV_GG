/**
 * Hạ tầng gửi cảnh báo nhắc việc ra ngoài hệ thống:
 *  - Email qua Google Apps Script MailApp (hoạt động ngay, không cần dịch vụ ngoài).
 *  - SMS / Zalo ZNS qua Webhook / eSMS / Zalo OA API (cấu hình qua Script Properties).
 * Mọi lỗi mạng/hạn mức ngoài không làm hỏng giao dịch nhắc việc chính trong hệ thống.
 */
(function (Q) {
  'use strict';

  var Ext = Q.NotifyExternal = {};

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function priorityLabel(p) { return p === 'high' ? 'Cao' : p === 'low' ? 'Thấp' : 'Bình thường'; }
  function statusLabel(s) { return s === 'completed' ? 'Đã hoàn thành' : s === 'in_progress' ? 'Đang thực hiện' : 'Chưa làm'; }

  function normPhone(tel) {
    var s = String(tel || '').replace(/[^\d+]/g, '');
    if (!s) return '';
    if (s.indexOf('0') === 0) s = '84' + s.slice(1);
    else if (s.indexOf('+') === 0) s = s.slice(1);
    return s;
  }

  /** Tạo nội dung Email (text + HTML) đầy đủ toàn bộ thông tin công việc bị nhắc. */
  Ext.formatTaskEmail = function (d) {
    var t = d.task, c = d.customer;
    var tag = d.late ? 'QUÁ HẠN' : 'ƯU TIÊN CAO';
    var subject = '[QLCV CBTD - Nhắc việc ' + tag + '] ' + t.task_code + ' · ' + t.title;
    var custText = c ? (c.name + ' (' + c.customer_code + (c.phone ? ' · ĐT: ' + c.phone : '') + (c.email ? ' · Email: ' + c.email : '') + ')') : '—';
    var lines = [
      'Kính gửi Anh/Chị,',
      '',
      'Hệ thống Quản lý Công việc CBTD gửi thông báo NHẮC VIỆC [' + tag + ']:',
      '- Mã công việc: ' + t.task_code,
      '- Tiêu đề: ' + t.title,
      '- Mô tả: ' + (t.description || '(Không có)'),
      '- Khách hàng: ' + custText,
      '- Đơn vị: ' + (d.unit || '—'),
      '- Mức ưu tiên: ' + priorityLabel(t.priority),
      '- Trạng thái: ' + statusLabel(t.status) + ' (Tiến độ đã duyệt: ' + (t.approved_progress || 0) + '%)',
      '- Hạn xử lý: ' + t.due_at + (d.late ? ' (ĐÃ QUÁ HẠN)' : ''),
      '- Phụ trách chính: ' + (d.primary ? d.primary.full_name + ' (' + d.primary.email + ')' : '—'),
      '- Cán bộ phối hợp: ' + (d.collaborator ? d.collaborator.full_name + ' (' + d.collaborator.email + ')' : 'Không có'),
      '- Người nhắc việc: ' + (d.actor ? d.actor.full_name + ' (' + d.actor.email + ')' : '—'),
      '- Ghi chú nhắc nhở: ' + (d.note || '(Không có)')
    ];
    if (d.appUrl) lines.push('- Xem chi tiết: ' + d.appUrl + '/#/tasks/' + t.task_id);
    lines.push('', 'Trân trọng,', 'Hệ thống QLCV CBTD');

    var rowsHtml = [
      ['Mã công việc', t.task_code],
      ['Tiêu đề', t.title],
      ['Mô tả', t.description || '(Không có)'],
      ['Khách hàng', custText],
      ['Đơn vị', d.unit || '—'],
      ['Mức ưu tiên', priorityLabel(t.priority)],
      ['Trạng thái', statusLabel(t.status) + ' (' + (t.approved_progress || 0) + '%)'],
      ['Hạn xử lý', t.due_at + (d.late ? ' — ĐÃ QUÁ HẠN' : '')],
      ['Phụ trách chính', d.primary ? (d.primary.full_name + ' (' + d.primary.email + ')') : '—'],
      ['Cán bộ phối hợp', d.collaborator ? (d.collaborator.full_name + ' (' + d.collaborator.email + ')') : 'Không có'],
      ['Người nhắc việc', d.actor ? (d.actor.full_name + ' (' + d.actor.email + ')') : '—'],
      ['Ghi chú nhắc nhở', d.note || '(Không có)']
    ].map(function (r) {
      return '<tr><td style="padding:6px 10px;border:1px solid #d1d5db;background:#f4f8f6;font-weight:bold;width:160px;">' +
        escHtml(r[0]) + '</td><td style="padding:6px 10px;border:1px solid #d1d5db;">' + escHtml(r[1]) + '</td></tr>';
    }).join('');

    var linkHtml = d.appUrl
      ? '<p style="margin-top:14px;"><a href="' + escHtml(d.appUrl + '/#/tasks/' + t.task_id) +
        '" style="display:inline-block;padding:8px 14px;background:#0e5a3e;color:#ffffff;text-decoration:none;border-radius:4px;">Mở công việc trên QLCV CBTD</a></p>'
      : '';

    var htmlBody = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;">' +
      '<p>Kính gửi Anh/Chị,</p>' +
      '<p>Hệ thống <strong>QLCV CBTD</strong> gửi cảnh báo <strong style="color:#b91c1c;">NHẮC VIỆC [' + escHtml(tag) + ']</strong>:</p>' +
      '<table style="border-collapse:collapse;width:100%;max-width:680px;">' + rowsHtml + '</table>' +
      linkHtml +
      '<p style="color:#6b7280;font-size:12px;margin-top:16px;">Email tự động từ Hệ thống QLCV CBTD.</p></div>';

    return { subject: subject, body: lines.join('\n'), htmlBody: htmlBody };
  };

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
      var apiKey = Env.prop('SMS_API_KEY'), secret = Env.prop('SMS_SECRET_KEY'), brand = Env.prop('SMS_BRANDNAME') || '';
      if (!apiKey || !secret || !Env.postJson) return { sent: false, status: 'missing_esms_keys' };
      var res = Env.postJson('https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/', {
        ApiKey: apiKey, SecretKey: secret, Phone: p, Content: smsText, Brandname: brand, SmsType: brand ? '2' : '8'
      });
      var ok = res && res.json && String(res.json.CodeResult) === '100';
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

  /** Gửi Email (CBTD + Phối hợp + KSV cùng đơn vị) và SMS/Zalo (SĐT CBTD + Phối hợp). */
  Ext.sendTaskReminders = function (d) {
    var Env = Q.Env;
    var emailsSent = 0, emailErrors = 0;
    if (Env && typeof Env.sendEmail === 'function' && d.emailRecipients && d.emailRecipients.length) {
      var msg = Ext.formatTaskEmail(d);
      var seenEmail = {};
      d.emailRecipients.forEach(function (email) {
        var em = String(email || '').trim().toLowerCase();
        if (!em || seenEmail[em]) return;
        seenEmail[em] = true;
        try {
          if (Env.sendEmail(em, msg.subject, msg.body, msg.htmlBody)) emailsSent++;
        } catch (e) {
          emailErrors++;
          if (Env.logError) Env.logError({ type: 'REMIND_EMAIL_ERR', to: em, message: String(e && e.message) });
        }
      });
    }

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

    return { emailsSent: emailsSent, emailErrors: emailErrors, smsSent: smsSent, smsStatus: smsStatus };
  };
})(QLCV);
