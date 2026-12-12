/** Chạy 1 lần trên GAS Editor: bổ sung Mô tả cho 237 công việc QLKH V1 (PGD 02). */
(function (Q) {
  'use strict';
  if (typeof SpreadsheetApp === 'undefined') { return; }

  var NEW_DESC = [
    '1. Rà soát CIC, kiểm tra thông tin trên IPCAS cả dư nợ và TSBD (nếu có).',
    '2. Thực hiện Kiểm tra sau cho vay bao gồm cả TSBĐ',
    '3. Rà soát Update Lãi suất, định kỳ lưu ý TDH kỳ tháng 02/2027',
    '4. Liên hệ xem nhu cầu/yêu cầu KH Bán chéo/bán thêm dựa vào thông tin CIC'
  ].join('\n');

  Q.UpdateDescPGD02 = function () {
    return Q.Env.lock(function () {
      var sh = Q.SheetDriver.book().getSheetByName('Tasks');
      if (!sh || sh.getLastRow() < 2) return { updated: 0 };
      var cols = Q.Schema.cols('Tasks'), n = cols.length;
      var titleI = cols.indexOf('title'), descI = cols.indexOf('description'),
        arcI = cols.indexOf('archived_at'), updI = cols.indexOf('updated_at');
      var last = sh.getLastRow();
      var vals = sh.getRange(2, 1, last - 1, n).getValues();
      var now = Q.Util.isoNow(), updated = 0;

      for (var i = 0; i < vals.length; i++) {
        var r = vals[i];
        if (!r[arcI] && String(r[titleI] || '').indexOf('QLKH V1 - ') === 0 &&
            String(r[descI] || '').indexOf('Quản lý khách hàng PGD 02 (Mã KH:') === 0) {
          r[descI] = NEW_DESC;
          r[updI] = now;
          updated++;
        }
      }
      if (updated > 0) {
        sh.getRange(2, 1, vals.length, n).setValues(vals);
        if (Q.SheetDriver.invalidate) Q.SheetDriver.invalidate('Tasks');
        Q.Env.flush();
      }
      var out = { updated: updated };
      console.log(JSON.stringify(out));
      return out;
    });
  };
})(QLCV);

function updatePgd02TaskDescriptions() { return QLCV.UpdateDescPGD02(); }
