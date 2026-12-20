import { h, mount, lbl, L, formDialog, toast } from '../ui.js';
import * as api from '../api.js';

const ROLE_GUIDES = {
  CBTD: {
    title: 'Cán bộ tín dụng (CBTD)',
    summary: 'Nhận việc được giao và hợp công, tự tạo việc do mình phụ trách chính, xem tiến độ chung tại Tổng quan đơn vị và gửi báo cáo tiến độ lũy kế 0–100%.',
    startView: 'Công việc của tôi (#/tasks)',
    steps: [
      ['1. Xem công việc được giao & hợp công', 'Mở mục "Công việc". Bạn chỉ thấy các công việc mình là Phụ trách chính hoặc Cán bộ phối hợp (hợp công) và khách hàng gắn với các công việc đó.'],
      ['2. Theo dõi Tổng quan đơn vị', 'Mở mục "Tổng quan". Tại màn hình này, CBTD xem được đầy đủ KPI, biểu đồ trạng thái, % hoàn thành của các việc đang thực hiện và bảng khối lượng trong đơn vị mình (hiển thị tương đương KSV).'],
      ['3. Bắt đầu thực hiện', 'Mở chi tiết công việc ở trạng thái "Chưa làm" → bấm "Bắt đầu thực hiện" để chuyển sang "Đang thực hiện".'],
      ['4. Tự tạo công việc (kể cả từ Chi tiết khách hàng)', 'Bấm "+ Tạo công việc" ở danh sách Công việc, hoặc vào Chi tiết khách hàng → bấm "+ Tạo việc" để tự động điền sẵn đầy đủ thông tin khách hàng. CBTD bắt buộc là Người phụ trách chính; ô "Cán bộ phối hợp" sẽ được làm mờ (khóa) — việc thêm/đổi người phối hợp do KSV đơn vị thực hiện khi phê duyệt hoặc chỉnh phân công.'],
      ['5. Gửi báo cáo tiến độ lũy kế', 'Trong chi tiết công việc → bấm "Gửi tiến độ" → chọn % lũy kế (0–100%) và nhập diễn giải kết quả. Hệ thống sẽ gửi thông báo tới KSV đơn vị và cả Cán bộ phối hợp (hoặc Người phụ trách chính nếu bạn là người phối hợp).'],
      ['6. Hoàn thành, thông báo & công việc Đã lưu trữ', 'Khi gửi tiến độ 100% và được KSV duyệt, công việc tự động chuyển sang "Đã hoàn thành" (khóa chỉnh sửa). Biểu tượng số đỏ ở mục "Thông báo" báo tin giao việc, kết quả duyệt, tiến độ mới, nhắc việc và Thông báo nhóm từ KSV/BGD. Để xem lại việc cũ đã lưu trữ, chọn Trạng thái → "Đã lưu trữ" (CBTD chỉ có quyền xem, không tự lưu trữ hay khôi phục).'],
      ['7. Khách hàng, Bổ sung nhanh liên hệ & Hỗ trợ (Support)', 'Tại mục "Khách hàng", CBTD xem được khách hàng thuộc phạm vi công việc (kèm Email, Mã số thuế doanh nghiệp). Nếu khách hàng đang dùng SĐT mặc định 0000000000, CBTD phụ trách có thể bấm "Bổ sung liên hệ" ngay trong Chi tiết công việc để cập nhật nhanh SĐT/Email/MST. Khi cần báo lỗi hoặc nhờ Admin hỗ trợ, bấm nút "Support" ở góc trên màn hình Hướng dẫn sử dụng.'],
      ['8. Email Tự động, Cảnh báo không đăng nhập & Lưu ý nhận thư', '• Email Tự động: Hệ thống tự gửi email từ người gửi "QLCV CBTD" (tài khoản thư của hệ thống) khi bạn được giao việc mới / chuyển giao / gắn phối hợp, và gửi "Email tổng hợp hằng ngày (Digest)" lúc 08:05 sáng (Thứ Hai – Thứ Bảy) liệt kê các việc Quá hạn, Đến hạn hôm nay và Sắp đến hạn (trong 2 ngày).\n• Email Chủ động: Khi KSV/BGD bấm "Nhắc việc", email nhắc nhở sẽ xếp hàng gửi theo lô (tối đa 10 phút) tới Phụ trách chính và Người phối hợp.\n• Cảnh báo & Khóa tài khoản không đăng nhập: Nếu không đăng nhập liên tiếp 7 ngày (và các mốc 14, 21, 28 ngày), hệ thống nhắc qua email tổng hợp buổi sáng (tôn trọng nút Email: Bật/Tắt). Đủ 30 ngày không đăng nhập, tài khoản tự động bị khóa (vô hiệu hóa), công việc đang mở được đẩy về Người giao việc / Phối hợp / KSV đơn vị, đồng thời báo tới KSV K1, Admin và BGD. Liên hệ Admin để mở khóa lại.\n• Lưu ý phối hợp: Luôn giữ nút "Email: Bật" ở góc trên bên phải để tránh bỏ lỡ thông tin gấp; kiểm tra mục Thư rác (Spam) nếu lần đầu chưa thấy thư. Vì quy tắc bảo mật (R13), email không chứa tên/SĐT khách hàng — hãy bấm link trong email để mở thẳng chi tiết công việc trên ứng dụng.']
    ]
  },
  KSV: {
    title: 'Kiểm soát viên (KSV)',
    summary: 'Giao việc, điều phối hợp công (gồm cả đơn vị Thẩm Định), theo dõi, nhắc việc và duyệt tiến độ cho toàn bộ KSV khác và CBTD trong cùng đơn vị.',
    startView: 'Duyệt tiến độ (#/reviews)',
    steps: [
      ['1. Phạm vi theo dõi cùng đơn vị', 'KSV chỉ giao việc, theo dõi, kiểm soát, nhắc việc và duyệt báo cáo đối với các công việc thuộc đơn vị (phòng) của mình.'],
      ['2. Duyệt tiến độ & gắn Cán bộ phối hợp', 'Mở "Duyệt tiến độ": bấm "Duyệt" để ghi nhận tiến độ, hoặc "Từ chối" (nhập lý do tối thiểu 3 ký tự). Khi duyệt báo cáo < 100%, KSV có thể thêm hoặc đổi luôn "Cán bộ phối hợp" ngay trong hộp thoại duyệt. KSV không tự duyệt báo cáo do chính mình gửi.'],
      ['3. Giao việc nhanh từ Khách hàng & chọn Người phối hợp', 'Vào "Công việc" → "+ Tạo công việc", hoặc vào "Khách hàng" → Chi tiết khách hàng → bấm "+ Tạo việc" để tự động điền thông tin KH và chọn "Phụ trách chính" trong danh sách CBTD/KSV cùng đơn vị. Danh sách "Cán bộ phối hợp" gồm toàn bộ KSV/CBTD cùng đơn vị cộng thêm toàn bộ cán bộ đơn vị Thẩm Định.'],
      ['4. Chuyển giao người chính & Màn hình Khôi phục dữ liệu (#/restore)', 'Trong chi tiết công việc đang mở, KSV chuyển giao được cho KSV/CBTD cùng đơn vị. KSV chỉ sửa, chuyển giao, đổi người phối hợp, lưu trữ và khôi phục được công việc có người phụ trách chính thuộc đơn vị mình; việc đơn vị chỉ phối hợp thì chỉ được xem. Để khôi phục Khách hàng hoặc Công việc đã lưu trữ thuộc đơn vị mình, KSV mở mục "Khôi phục dữ liệu" (#/restore) trên thanh menu:\n• Tab Khách hàng đã lưu trữ: Khôi phục khách hàng sẽ tự động khôi phục kèm toàn bộ công việc đã lưu trữ của khách hàng đó (giữ nguyên trạng thái hoàn thành của việc cũ); nếu có việc mở gắn với CBTD đã nghỉ/chuyển đơn vị, hệ thống yêu cầu chọn CBTD thay thế cùng đơn vị.\n• Tab Công việc đã lưu trữ: Khôi phục công việc (giữ nguyên trạng thái/tỷ lệ hoàn thành cuối), chọn lại CBTD và tự động khôi phục khách hàng nếu đang lưu trữ.'],
      ['5. Tổng quan đơn vị, cột Lưu trữ & Nhắc việc Email/SMS', 'Vào "Tổng quan" để xem KPI đơn vị, % hoàn thành việc đang thực hiện và bảng "Khối lượng theo cán bộ phụ trách" (gồm Đang mở, Quá hạn, Lưu trữ). Với các việc "Ưu tiên cao" hoặc "Quá hạn", bấm "Nhắc việc" để gửi thông báo app kèm Email và SMS/Zalo tới CBTD phụ trách và người phối hợp.'],
      ['6. Thông báo nhóm & Hỗ trợ (Support)', 'KSV có nút "+ Thông báo nhóm" ở cả góc trái màn hình "Tổng quan" và trong tab "Thông báo" để đẩy thông báo tới toàn bộ cán bộ đang hoạt động trong cùng đơn vị. Khi cần liên hệ Admin, bấm nút "Support" ở góc trên trang Hướng dẫn sử dụng.'],
      ['7. Quản lý Khách hàng (Email, MST, Xử lý nợ)', 'Vào "Khách hàng" → "+ Thêm khách hàng" hoặc Sửa (chỉ xem được khách hàng thuộc đơn vị mình). Hỗ trợ lưu Email, Mã số thuế & Người đại diện (cho Doanh nghiệp) và phân nhóm "Xử lý nợ".'],
      ['8. Email Tự động, Cảnh báo không đăng nhập & Theo dõi trạng thái gửi', '• Email Tự động & Chủ động: Khi KSV tạo giao việc, chuyển giao, gắn phối hợp hoặc bấm "Nhắc việc" (tối đa 3 lần/việc/ngày với việc Ưu tiên cao hoặc Quá hạn), hệ thống xếp hàng gửi email theo lô. KSV cũng nhận "Email tổng hợp (Digest)" lúc 08:05 sáng (Thứ Hai – Thứ Bảy) cho đơn vị mình.\n• Giám sát đăng nhập nhân sự (7 / 30 ngày): Hệ thống gửi tối đa 1 thư/ngày (gộp vào Email tổng hợp buổi sáng nếu có) cho KSV mã K1 của đơn vị khi có cán bộ chạm mốc 7, 14, 21, 28 ngày chưa đăng nhập (tôn trọng Email: Bật/Tắt). Khi cán bộ chạm 30 ngày không đăng nhập, tài khoản tự động bị khóa, công việc đang mở được đẩy về Người giao việc (hoặc Người phối hợp / KSV cùng đơn vị), KSV nhận thông báo trong app và KSV K1 nhận email quản trị (bỏ qua cờ tắt email).\n• Theo dõi & Phối hợp: Ngay tại danh sách và chi tiết công việc sẽ hiện nhãn "Chờ gửi mail" → "Đã gửi hh:mm" (hoặc "Lỗi gửi mail" kèm nút "Gửi lại"). Nhắc CBTD giữ nút "Email: Bật" ở góc trên bên phải.']
    ]
  },
  Admin: {
    title: 'Quản trị viên (Admin)',
    summary: 'Quản lý tài khoản người dùng, theo dõi nhật ký kiểm toán/lịch sử đăng nhập, kiểm tra toàn vẹn dữ liệu, sao lưu và vận hành hàng đợi Email.',
    startView: 'Quản trị (#/admin)',
    steps: [
      ['1. Quản lý người dùng & mở khóa tài khoản', 'Vào mục "Quản trị" → tab "Người dùng" để thêm mới, đổi đơn vị/vai trò hoặc kích hoạt/vô hiệu hóa tài khoản. Với các tài khoản bị tự động khóa sau 30 ngày không đăng nhập, Admin kiểm tra lý do và mở khóa lại sang trạng thái Hoạt động (hệ thống chống tự khóa Admin cuối cùng).'],
      ['2. Nhật ký kiểm toán & Sao lưu CSV trước khi xóa', 'Tại tab "Nhật ký", Admin theo dõi lịch sử thao tác hệ thống. Khi bấm "Xóa nhật ký", máy chủ bắt buộc tự xuất toàn bộ Nhật ký ra file CSV lưu vào thư mục BACKUP_FOLDER_ID trên Google Drive trước khi làm sạch bảng và ghi dòng kiểm soát đầu tiên.'],
      ['3. Khôi phục dữ liệu đa đơn vị (#/restore)', 'Admin có quyền mở mục "Khôi phục dữ liệu" để khôi phục Khách hàng hoặc Công việc đã lưu trữ thuộc mọi đơn vị; khi khôi phục Khách hàng, hệ thống tự động khôi phục các công việc lưu trữ đi kèm.'],
      ['4. Hàng đợi Email & Hệ thống cảnh báo', 'Tại tab "Email & Hệ thống" trong Quản trị, Admin theo dõi số lượng thư theo trạng thái (PENDING/SENT/FAILED/DEFERRED), hạn mức Gmail còn lại, và xử lý thư lỗi hoặc yêu cầu hỗ trợ (Support) do người dùng gửi lên.']
    ]
  },
  BGD: {
    title: 'Ban Giám đốc (BGD / Giám đốc)',
    summary: 'Giám sát KPI toàn chi nhánh hoặc lọc theo từng đơn vị, chỉ đạo – nhắc việc ưu tiên cao/quá hạn và giao việc cho toàn bộ KSV/CBTD.',
    startView: 'Tổng quan (#/dashboard)',
    steps: [
      ['1. Lọc Dashboard Tổng quan theo Đơn vị & cột Lưu trữ', 'Tại "Tổng quan", BGD có thể xem toàn bộ chi nhánh hoặc lọc theo từng đơn vị (BGD, KHDN, KHCN, Thẩm Định, PGD 01/02/03/05). Các việc Đang thực hiện hiển thị kèm % hoàn thành và bảng khối lượng cán bộ có đủ 3 cột: Đang mở, Quá hạn, Lưu trữ.'],
      ['2. Chỉ đạo, Nhắc việc Email/SMS & Thông báo nhóm', 'Tại "Công việc ưu tiên cần chỉ đạo" (hoặc "Sắp đến hạn" / chi tiết công việc), bấm "Nhắc việc" trên các việc Mức ưu tiên Cao hoặc Quá hạn để gửi thông báo app + Email + SMS/Zalo. BGD có nút "+ Thông báo nhóm" ở cả góc trái màn hình "Tổng quan" (mặc định lấy theo đơn vị đang lọc) và trong tab "Thông báo" để chọn đơn vị và đẩy thông báo tới toàn bộ cán bộ trong đơn vị đó.'],
      ['3. Giao việc toàn hệ thống & từ Chi tiết khách hàng', 'Có thể bấm "+ Tạo công việc" (hoặc "+ Tạo việc" ngay tại Chi tiết khách hàng để điền sẵn thông tin KH) để giao việc cho toàn bộ KSV và CBTD ở mọi đơn vị. Danh sách Người phối hợp gồm KSV/CBTD cùng đơn vị với người phụ trách chính + toàn bộ cán bộ Thẩm Định.'],
      ['4. Chuyển giao, Quyền lưu trữ & Hỗ trợ (Support)', 'Giám đốc có quyền "Chuyển giao người chính" cho các công việc đang mở; lưu ý quyền khôi phục dữ liệu đã lưu trữ (#/restore) chỉ cấp riêng cho KSV (trong đơn vị) và Admin. Khi cần báo Admin, bấm nút "Support" trên trang Hướng dẫn sử dụng.'],
      ['5. Email Tự động, Cảnh báo khóa tài khoản 30 ngày & Giám sát gửi thư', '• Email Tự động & Chủ động: Khi BGD giao việc, chuyển giao, gắn phối hợp hoặc bấm "Nhắc việc" (tối đa 3 lần/việc/ngày), hệ thống xếp hàng gửi email từ tài khoản thư "QLCV CBTD" tới Phụ trách chính và Người phối hợp; thư chờ tự động hủy nếu công việc hoàn thành 100% hoặc lưu trữ.\n• Thông báo khóa tài khoản 30 ngày: Khi có tài khoản trên hệ thống bị tự động khóa do 30 ngày không đăng nhập, toàn bộ BGD sẽ nhận thông báo trong app và email tổng hợp (kể cả khi đang bật Email: Tắt) kèm số công việc đã chuyển giao.\n• Theo dõi & Lưu ý: Theo dõi nhãn trạng thái thư ("Chờ gửi mail", "Đã gửi hh:mm", "Lỗi gửi mail" + nút "Gửi lại") ngay trên từng công việc. Có thể tự bật/tắt nhận email nghiệp vụ qua nút "Email: Bật / Tắt" ở góc trên bên phải.']
    ]
  }
};

const ROLE_ORDER = ['CBTD', 'KSV', 'BGD', 'Admin'];

function renderRoleSection(roleKey, currentRole, isDirector) {
  const g = ROLE_GUIDES[roleKey] || ROLE_GUIDES.BGD;
  const isMine = roleKey === currentRole;
  return h('div', { class: 'card' },
    h('div', { class: 'page-h' },
      h('h3', null, g.title + (isMine ? (roleKey === 'BGD' && isDirector ? ' (Vai trò của bạn · Giám đốc)' : ' (Vai trò của bạn)') : '')),
      h('span', { class: 'chip' }, 'Màn hình đầu: ' + g.startView)),
    h('p', { class: 'muted' }, g.summary),
    h('ol', { class: 'timeline' }, g.steps.map(([title, desc]) =>
      h('li', { class: 'tl-item' },
        h('div', { class: 'tl-h' }, h('strong', null, title)),
        h('p', { class: 'tl-n' }, desc)))));
}

function renderMobileInstallSection() {
  return h('div', { class: 'grid2' },
    h('div', { class: 'card' },
      h('h3', null, 'Cài đặt trên Android'),
      h('ol', { class: 'timeline' },
        h('li', { class: 'tl-item' }, h('div', { class: 'tl-h' }, h('strong', null, 'Bước 1: Mở bằng Google Chrome')),
          h('p', { class: 'tl-n' }, 'Mở Chrome trên điện thoại Android và truy cập địa chỉ ứng dụng của đơn vị.')),
        h('li', { class: 'tl-item' }, h('div', { class: 'tl-h' }, h('strong', null, 'Bước 2: Thêm vào màn hình chính')),
          h('p', { class: 'tl-n' }, 'Bấm biểu tượng ⋮ (góc trên bên phải) → chọn "Thêm vào màn hình chính" (hoặc "Cài đặt ứng dụng") → bấm "Cài đặt".')),
        h('li', { class: 'tl-item' }, h('div', { class: 'tl-h' }, h('strong', null, 'Bước 3: Mở từ icon như App riêng')),
          h('p', { class: 'tl-n' }, 'Mở QLCV CBTD từ màn hình chính và đăng nhập bằng tài khoản Google đã được cấp quyền.')))),
    h('div', { class: 'card' },
      h('h3', null, 'Cài đặt trên iPhone / iPad (iOS)'),
      h('ol', { class: 'timeline' },
        h('li', { class: 'tl-item' }, h('div', { class: 'tl-h' }, h('strong', null, 'Bước 1: Bắt buộc mở bằng Safari')),
          h('p', { class: 'tl-n' }, 'Sao chép link và mở trực tiếp bằng trình duyệt Safari (không mở từ trình duyệt trong Zalo/Facebook).')),
        h('li', { class: 'tl-item' }, h('div', { class: 'tl-h' }, h('strong', null, 'Bước 2: Chia sẻ → Thêm vào MH chính')),
          h('p', { class: 'tl-n' }, 'Bấm nút Chia sẻ (ô vuông có mũi tên hướng lên ở thanh dưới) → cuộn xuống chọn "Thêm vào MH chính" (Add to Home Screen).')),
        h('li', { class: 'tl-item' }, h('div', { class: 'tl-h' }, h('strong', null, 'Bước 3: Bấm "Thêm" và đăng nhập')),
          h('p', { class: 'tl-n' }, 'Icon QLCV CBTD xuất hiện trên iPhone/iPad. Mở lên sẽ chạy toàn màn hình không thanh địa chỉ.')))));
}

function renderFaqSection() {
  const faqs = [
    ['1. Phân quyền xem dữ liệu giữa "Tổng quan", "Công việc" và "Khách hàng" khác nhau thế nào?',
      '• Ban Giám đốc (BGD): xem toàn chi nhánh và lọc được theo từng đơn vị ở màn hình Tổng quan; xem toàn bộ Công việc & Khách hàng.\n• Kiểm soát viên (KSV): chỉ giao việc, theo dõi, kiểm soát, nhắc việc và duyệt báo cáo của các KSV/CBTD cùng đơn vị; xem được toàn bộ Khách hàng thuộc đơn vị mình.\n• CBTD: ở màn hình "Tổng quan" được xem số liệu chung của đơn vị mình (tương đương KSV) để nắm tiến độ phòng; ở màn hình "Công việc" và "Khách hàng" chỉ xem các công việc mình là Phụ trách chính hoặc Cán bộ phối hợp (hợp công) và các Khách hàng gắn với các công việc đó.'],
    ['2. Ai có thể được giao việc và chuyển giao công việc?',
      '• Ban Giám đốc (BGD) có quyền giao việc cho toàn bộ KSV và CBTD trên toàn hệ thống.\n• KSV chỉ được giao việc cho KSV khác hoặc CBTD thuộc cùng đơn vị mình.\n• CBTD khi tự tạo việc chỉ được tạo cho chính mình làm Phụ trách chính.\n• Chuyển giao người phụ trách chính: chỉ được chuyển giao cho KSV hoặc CBTD trong cùng đơn vị với người phụ trách hiện tại.'],
    ['3. Vì sao ô "Cán bộ phối hợp" bị mờ khi CBTD tự tạo công việc?',
      'Theo quy trình kiểm soát, CBTD không tự chọn người phối hợp khi tạo việc. KSV của đơn vị sẽ quyết định có bổ sung hoặc thay đổi "Cán bộ phối hợp" hay không ngay trong lúc phê duyệt báo cáo tiến độ (< 100%) hoặc qua nút "Người phối hợp" ở chi tiết công việc.'],
    ['4. Danh sách "Cán bộ phối hợp" gồm những ai?',
      'Ngoài KSV và CBTD trong cùng đơn vị, người phụ trách có thể phối hợp với cán bộ đơn vị "Thẩm Định". Do đó danh sách Người phối hợp luôn gồm: toàn bộ KSV/CBTD cùng đơn vị + toàn bộ cán bộ thuộc đơn vị Thẩm Định.'],
    ['5. Khi gửi tiến độ thì những ai nhận được thông báo?',
      'Hệ thống tự động gửi thông báo tới KSV cùng đơn vị (để duyệt), và đồng thời gửi tới cả Cán bộ phối hợp / Người phụ trách chính còn lại của công việc (trừ chính người gửi).'],
    ['6. Chức năng "Nhắc việc" hoạt động như thế nào?',
      'BGD và KSV có nút "Nhắc việc" tại Dashboard Tổng quan và Chi tiết công việc đối với các việc đang mở có Mức ưu tiên Cao hoặc đang Quá hạn (tối đa 3 lần/việc/ngày). Khi bấm gửi nhắc việc, hệ thống đẩy thông báo trong app tới CBTD phụ trách chính, Cán bộ phối hợp và toàn bộ KSV cùng đơn vị; đồng thời xếp hàng gửi Email (có link mở thẳng công việc) và SMS/Zalo (nếu cấu hình) tới CBTD chính và Người phối hợp.'],
    ['7. Vì sao không thấy nút tự chuyển công việc sang "Đã hoàn thành"?',
      'Để đảm bảo kiểm soát chất lượng, trạng thái "Đã hoàn thành" không đặt thủ công: CBTD phải gửi báo cáo tiến độ 100% và được KSV bấm Duyệt thì hệ thống mới tự động chuyển sang "Đã hoàn thành" (trạng thái cuối, khóa chỉnh sửa).'],
    ['8. Nguyên tắc tách người lập – người duyệt (ai được tự duyệt)?',
      'KSV không thể tự duyệt báo cáo tiến độ do chính mình gửi; các báo cáo đó cần KSV khác hoặc cấp có thẩm quyền duyệt.'],
    ['9. Có được nhập dư nợ, nhóm nợ hay số tài khoản khách hàng vào mô tả không?',
      'Không. Hệ thống chỉ dùng để theo dõi tiến độ công việc; tuyệt đối không nhập thông tin tín dụng nhạy cảm (dư nợ, nhóm nợ, CCCD, số tài khoản).'],
    ['10. Lần đầu mở app trên điện thoại hơi chậm (10–25 giây) hoặc cần đăng nhập lại?',
      'Nếu máy chủ tĩnh Render vừa ở trạng thái nghỉ, lần mở đầu tiên mất vài giây khởi động lại; các thao tác tiếp theo dùng bộ nhớ đệm sẽ nhanh hơn rõ rệt.'],
    ['11. Dữ liệu "Đã lưu trữ" xem và khôi phục ở đâu? Ai có quyền khôi phục?',
      'Chỉ KSV (trong đơn vị mình) và Admin (đa đơn vị) có quyền truy cập màn hình "Khôi phục dữ liệu" (#/restore); BGD và CBTD không có quyền khôi phục.\n• Tab Khách hàng đã lưu trữ: Khôi phục khách hàng sẽ tự động khôi phục toàn bộ công việc lưu trữ đi kèm (giữ nguyên trạng thái đã hoàn thành với việc cũ); nếu việc mở có CBTD cũ đã nghỉ/chuyển đơn vị, hệ thống yêu cầu chọn CBTD thay thế cùng đơn vị.\n• Tab Công việc đã lưu trữ: Khôi phục công việc (giữ nguyên trạng thái/tỷ lệ hoàn thành cuối), chọn lại CBTD và tự động phục hồi khách hàng nếu đang lưu trữ.'],
    ['12. Khi nào dùng "Thông báo nhóm" và nút "Support"?',
      'KSV/BGD dùng "+ Thông báo nhóm" ở góc trái màn hình "Tổng quan" hoặc trong tab "Thông báo" để gửi tin nhanh cho toàn bộ cán bộ cùng đơn vị (BGD có thể chọn đơn vị nhận). Mọi người dùng có thể bấm "Support" ở đầu trang "Hướng dẫn sử dụng" để gửi thông báo trực tiếp tới Admin khi cần hỗ trợ.'],
    ['13. Email Tự động và Email Chủ động hoạt động thế nào, cần lưu ý gì để không bỏ lỡ thông tin?',
      '• Email Tự động: Hệ thống tự xếp hàng gửi khi giao việc / chuyển giao / gắn phối hợp (gửi theo lô mỗi 10 phút) và gửi Email tổng hợp hằng ngày (Digest) lúc 08:05 sáng (Thứ Hai – Thứ Bảy).\n• Email Chủ động: Khi KSV/BGD bấm "Nhắc việc", email gửi tới Phụ trách chính và Người phối hợp (tối đa 3 lần/việc/ngày). Khi việc hoàn thành 100% hoặc lưu trữ, thư chờ tự động hủy.\n• Lưu ý: Email gửi từ tài khoản thư "QLCV CBTD" của hệ thống và KHÔNG chứa thông tin nhạy cảm của khách hàng (R13) — hãy bấm link trong email để xem chi tiết trên app. Giữ nút "Email: Bật" ở góc trên bên phải, kiểm tra hộp thư Spam/Quảng cáo lần đầu và theo dõi nhãn "Chờ gửi mail" / "Đã gửi" / nút "Gửi lại" ngay trên công việc.'],
    ['14. Chính sách cảnh báo 7 ngày và tự động khóa 30 ngày không đăng nhập hoạt động thế nào?',
      '• Kiểm tra hằng ngày lúc 07:30 dựa trên lịch sử đăng nhập gần nhất (hoặc ngày tạo / ngày mở khóa gần nhất).\n• Mốc 7, 14, 21, 28 ngày: Gửi tối đa 1 thư/người/ngày (nhúng vào Email tổng hợp buổi sáng 08:05 nếu có) tới người dùng và KSV mã K1 cùng đơn vị; tôn trọng cài đặt Email: Bật/Tắt.\n• Mốc 30 ngày (Cảnh báo quản trị): Tự động khóa tài khoản (chuyển sang Vô hiệu hóa, bảo vệ không khóa Admin cuối cùng), tự động đẩy công việc đang mở về Người giao việc (hoặc Người phối hợp / KSV cùng đơn vị), đồng thời gửi thông báo trong app và email (kể cả khi tắt email nghiệp vụ) tới người bị khóa, KSV K1 cùng đơn vị, Admin và BGD. Chỉ Admin mới có quyền mở khóa lại tài khoản.']
  ];
  return h('div', { class: 'card' },
    h('h3', null, 'Quy tắc nghiệp vụ & Câu hỏi thường gặp'),
    h('ol', { class: 'timeline' }, faqs.map(([q, a]) =>
      h('li', { class: 'tl-item' },
        h('div', { class: 'tl-h' }, h('strong', null, q)),
        h('p', { class: 'tl-n' }, a)))));
}

export async function helpView(app, root) {
  const myRole = app.me.role.code;
  let activeTab = ROLE_ORDER.includes(myRole) ? myRole : 'BGD';

  function openSupport() {
    formDialog({
      title: 'Gửi hỗ trợ tới Admin',
      submitLabel: 'Gửi thông báo tới Admin',
      intro: 'Thông báo sẽ được gửi trực tiếp tới quản trị viên hệ thống kèm thông tin tài khoản và đơn vị của bạn.',
      fields: [{ name: 'message', label: 'Nội dung cần hỗ trợ / báo lỗi', type: 'textarea', required: true, maxlength: 250 }],
      onSubmit: async (v, { requestId }) => {
        const res = await api.call('notification.support', { message: v.message }, { requestId });
        toast(res.replayed ? 'Thông báo hỗ trợ đã được gửi' : `Đã gửi thông báo hỗ trợ tới ${res.sent} quản trị viên`, 'ok');
      }
    });
  }

  function draw() {
    const tabList = [
      ...ROLE_ORDER.map((r) => [r, lbl(L.role, r) + (r === myRole ? ' ★' : '')]),
      ['MOBILE', 'Cài Android & iOS'],
      ['FAQ', 'Quy tắc & FAQ']
    ];
    mount(root, h('div', null,
      h('div', { class: 'page-h' },
        h('div', null,
          h('h1', null, 'Hướng dẫn sử dụng'),
          h('span', { class: 'muted sm' }, `Phiên bản ${app.me.version} · Vai trò hiện tại: ${lbl(L.role, myRole)}`)),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn primary', onclick: openSupport }, 'Support'))),
      h('div', { class: 'tabs' }, tabList.map(([key, label]) =>
        h('button', {
          type: 'button',
          class: 'btn sm' + (activeTab === key ? ' primary' : ''),
          onclick: () => { activeTab = key; draw(); }
        }, label))),
      activeTab === 'MOBILE'
        ? renderMobileInstallSection()
        : activeTab === 'FAQ'
          ? renderFaqSection()
          : renderRoleSection(activeTab, myRole, app.me.isDirector)));
  }

  draw();
}
