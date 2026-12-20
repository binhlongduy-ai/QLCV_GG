import { h, mount, lbl, L, formDialog, toast } from '../ui.js';
import * as api from '../api.js';

const ROLE_GUIDES = {
  CBTD: {
    title: 'Cán bộ tín dụng (CBTD)',
    summary: 'Theo dõi việc được giao/hợp công, tự tạo việc của mình, xem Tổng quan đơn vị và báo cáo tiến độ 0–100%.',
    startView: 'Công việc của tôi (#/tasks)',
    steps: [
      ['1. Công việc & Tổng quan đơn vị', '• Mục "Công việc": Chỉ xem các việc mình là Phụ trách chính hoặc Người phối hợp.\n• Mục "Tổng quan": Xem KPI, biểu đồ trạng thái và khối lượng chung của đơn vị mình.'],
      ['2. Tạo việc & Thực hiện', '• Bấm "+ Tạo công việc" (hoặc "+ Tạo việc" từ Chi tiết khách hàng) để tạo việc do mình phụ trách chính; việc gắn người phối hợp do KSV thực hiện.\n• Với việc "Chưa làm", bấm "Bắt đầu thực hiện" để chuyển sang "Đang thực hiện".'],
      ['3. Gửi tiến độ & Hoàn thành', '• Bấm "Gửi tiến độ", chọn % lũy kế (0–100%) và nhập kết quả. Khi gửi 100% và được KSV duyệt, việc tự động chuyển "Đã hoàn thành" (khóa chỉnh sửa).\n• Có thể xem lại việc cũ ở bộ lọc Trạng thái → "Đã lưu trữ" (không có quyền khôi phục).'],
      ['4. Khách hàng & Hỗ trợ', '• Chỉ xem khách hàng gắn với việc của mình. Nếu SĐT đang mặc định 0000000000, có thể bấm "Bổ sung liên hệ" ngay trong chi tiết công việc.\n• Khi cần báo lỗi hoặc nhờ Admin, bấm nút "Support" ở đầu trang Hướng dẫn.'],
      ['5. Email & Cảnh báo đăng nhập', '• Hệ thống gửi email khi có việc mới/chuyển giao/nhắc việc và Email tổng hợp lúc 08:05 sáng (T2–T7). Bấm link trong email để mở chi tiết việc.\n• Không đăng nhập 7, 14, 21, 28 ngày sẽ nhận nhắc nhở; đủ 30 ngày tài khoản tự khóa và việc mở được chuyển về Người giao/Phối hợp/KSV. Giữ nút "Email: Bật" ở góc trên bên phải để nhận đủ thông báo.']
    ]
  },
  KSV: {
    title: 'Kiểm soát viên (KSV)',
    summary: 'Giao việc, điều phối hợp công (gồm Thẩm Định), nhắc việc, duyệt tiến độ và khôi phục dữ liệu trong đơn vị mình.',
    startView: 'Duyệt tiến độ (#/reviews)',
    steps: [
      ['1. Duyệt tiến độ & Hợp công', '• Mở "Duyệt tiến độ" để "Duyệt" hoặc "Từ chối" (nhập lý do tối thiểu 3 ký tự). Không tự duyệt báo cáo của chính mình.\n• Khi duyệt < 100%, có thể thêm hoặc đổi ngay "Cán bộ phối hợp".'],
      ['2. Giao việc & Chuyển giao', '• Tạo việc (hoặc "+ Tạo việc" từ Khách hàng) cho KSV/CBTD cùng đơn vị; danh sách phối hợp gồm cán bộ cùng đơn vị + khối Thẩm Định.\n• Có quyền "Chuyển giao người chính" trong cùng đơn vị với các việc do đơn vị mình phụ trách chính.'],
      ['3. Khôi phục dữ liệu (#/restore)', '• KSV mở mục "Khôi phục dữ liệu" để khôi phục Khách hàng hoặc Công việc đã lưu trữ thuộc đơn vị mình.\n• Khôi phục Khách hàng sẽ khôi phục kèm các việc lưu trữ của khách hàng đó; nếu CBTD cũ đã nghỉ, chọn CBTD thay thế cùng đơn vị.'],
      ['4. Tổng quan, Nhắc việc & Thông báo nhóm', '• Xem KPI đơn vị tại "Tổng quan". Với việc Ưu tiên cao hoặc Quá hạn, bấm "Nhắc việc" (tối đa 3 lần/việc/ngày) để gửi thông báo app + Email + SMS/Zalo.\n• Dùng "+ Thông báo nhóm" (ở Tổng quan hoặc Thông báo) để nhắn nhanh cả đơn vị; cần hỗ trợ bấm "Support".'],
      ['5. Khách hàng & Giám sát email/nhân sự', '• Quản lý Khách hàng thuộc đơn vị mình (gồm Email, MST, Người đại diện, Xử lý nợ).\n• Theo dõi nhãn gửi thư ("Chờ gửi mail", "Đã gửi hh:mm", "Lỗi gửi mail" + "Gửi lại") trên từng việc.\n• KSV mã K1 nhận tổng hợp cảnh báo nhân sự không đăng nhập mốc 7/14/21/28 ngày và thông báo khóa tài khoản 30 ngày.']
    ]
  },
  BGD: {
    title: 'Ban Giám đốc (BGD / Giám đốc)',
    summary: 'Giám sát KPI toàn chi nhánh hoặc theo từng đơn vị, chỉ đạo – nhắc việc ưu tiên cao/quá hạn và giao việc toàn hệ thống.',
    startView: 'Tổng quan (#/dashboard)',
    steps: [
      ['1. Tổng quan toàn chi nhánh', '• Tại "Tổng quan", xem toàn chi nhánh hoặc lọc theo từng đơn vị; theo dõi % hoàn thành việc đang làm và bảng Đang mở / Quá hạn / Lưu trữ theo cán bộ.'],
      ['2. Nhắc việc & Thông báo nhóm', '• Bấm "Nhắc việc" tại danh sách ưu tiên/quá hạn hoặc chi tiết việc để gửi thông báo app + Email + SMS/Zalo (tối đa 3 lần/việc/ngày).\n• Dùng "+ Thông báo nhóm" để chọn đơn vị và gửi thông báo tới toàn bộ cán bộ trong đơn vị đó.'],
      ['3. Giao việc & Chuyển giao', '• Tạo việc (hoặc "+ Tạo việc" từ Khách hàng) cho KSV/CBTD ở mọi đơn vị; chọn phối hợp cùng đơn vị người chính + khối Thẩm Định.\n• Giám đốc có quyền "Chuyển giao người chính" cho các việc đang mở. Quyền khôi phục (#/restore) chỉ cấp cho KSV và Admin.'],
      ['4. Giám sát email & Cảnh báo khóa 30 ngày', '• Theo dõi trạng thái gửi thư ngay trên từng công việc; thư chờ tự hủy khi việc hoàn thành 100% hoặc lưu trữ.\n• Khi có tài khoản trên hệ thống bị khóa do 30 ngày không đăng nhập, BGD nhận thông báo app và email kèm số việc đã chuyển giao. Có thể bật/tắt email nghiệp vụ bằng nút "Email: Bật / Tắt" ở góc trên bên phải.']
    ]
  }
};

const ROLE_ORDER = ['CBTD', 'KSV', 'BGD'];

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
