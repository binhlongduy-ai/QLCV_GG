import { h, mount, lbl, L } from '../ui.js';

const ROLE_GUIDES = {
  CBTD: {
    title: 'Cán bộ tín dụng (CBTD)',
    summary: 'Nhận việc được giao, tự tạo việc do mình phụ trách chính, bắt đầu xử lý và gửi báo cáo tiến độ lũy kế 0–100%.',
    startView: 'Công việc của tôi (#/tasks)',
    steps: [
      ['1. Xem công việc được giao', 'Mở mục "Công việc". Bạn chỉ thấy các công việc mình là Phụ trách chính hoặc Người phối hợp (bảo mật phạm vi dữ liệu). Có thể lọc theo Trạng thái, Mức ưu tiên, Quá hạn hoặc tìm kiếm không dấu theo mã/tên/khách hàng.'],
      ['2. Bắt đầu thực hiện', 'Mở chi tiết công việc ở trạng thái "Chưa làm" → bấm "Bắt đầu thực hiện" để chuyển sang "Đang thực hiện".'],
      ['3. Tự tạo công việc (nếu cần)', 'Bấm "+ Tạo công việc". Với vai trò CBTD, bạn bắt buộc là Người phụ trách chính của công việc do mình tự tạo.'],
      ['4. Gửi báo cáo tiến độ lũy kế', 'Trong chi tiết công việc → bấm "Gửi tiến độ" → kéo thanh phần trăm lũy kế (0–100%) và nhập diễn giải kết quả (tối thiểu 5 ký tự). Lưu ý: báo cáo đã gửi không thể sửa; nếu cần bổ sung hãy gửi báo cáo mới.'],
      ['5. Hoàn thành công việc', 'Bạn không tự đặt trạng thái "Đã hoàn thành". Khi gửi tiến độ 100% và được KSV/Admin duyệt, công việc sẽ tự động chuyển sang "Đã hoàn thành" (trạng thái cuối, khóa chỉnh sửa).'],
      ['6. Theo dõi thông báo', 'Biểu tượng số đỏ ở mục "Thông báo" báo số thông báo chưa đọc (khi được giao việc mới, được duyệt hoặc bị từ chối tiến độ kèm lý do).']
    ]
  },
  KSV: {
    title: 'Kiểm soát viên (KSV)',
    summary: 'Giao việc cho CBTD, theo dõi tiến độ toàn phòng, duyệt hoặc từ chối báo cáo tiến độ, và quản lý danh mục khách hàng.',
    startView: 'Duyệt tiến độ (#/reviews)',
    steps: [
      ['1. Duyệt báo cáo tiến độ', 'Màn hình mặc định là "Duyệt tiến độ", hiển thị các báo cáo đang chờ duyệt (cũ nhất lên trước). Bấm "Duyệt" để ghi nhận tiến độ, hoặc "Từ chối" (bắt buộc nhập lý do tối thiểu 3 ký tự để CBTD sửa và gửi lại).'],
      ['2. Nguyên tắc tách người lập – người duyệt', 'Hệ thống không cho phép tự duyệt báo cáo do chính mình gửi; các báo cáo đó cần KSV khác hoặc Admin duyệt.'],
      ['3. Giao việc & phân công', 'Vào "Công việc" → "+ Tạo công việc" → chọn Khách hàng, Hạn xử lý, Cán bộ phụ trách chính (CBTD) và Cán bộ phối hợp (nếu có). Khi mở chi tiết việc đang mở, KSV có thể Sửa, đổi Người phối hợp, Lưu trữ hoặc "Chuyển giao người chính".'],
      ['4. Quản lý Khách hàng', 'Vào "Khách hàng" → "+ Thêm khách hàng" hoặc mở chi tiết để Sửa. Nếu loại khách hàng là "Doanh nghiệp", có thể nhập thêm trường "Người đại diện công ty".'],
      ['5. Theo dõi Tổng quan', 'Vào "Tổng quan" để xem KPI công việc toàn phạm vi, số lượng chờ duyệt và bảng khối lượng đang mở/quá hạn theo từng cán bộ.']
    ]
  },
  BGD: {
    title: 'Ban Giám đốc (BGD / Giám đốc)',
    summary: 'Giám sát KPI tổng thể, theo dõi khối lượng cán bộ và chỉ đạo các công việc ưu tiên cao hoặc quá hạn.',
    startView: 'Tổng quan (#/dashboard)',
    steps: [
      ['1. Theo dõi Dashboard Tổng quan', 'Xem ngay tỷ lệ hoàn thành, số việc đang thực hiện, quá hạn, số báo cáo chờ duyệt và bảng phân bổ khối lượng đang mở/quá hạn theo từng cán bộ phụ trách.'],
      ['2. Khối "Công việc ưu tiên cần chỉ đạo" (Giám đốc)', 'Nếu tài khoản được cấu hình là Giám đốc, Dashboard hiển thị danh sách riêng các công việc chưa hoàn thành có mức ưu tiên Cao hoặc đang Quá hạn để chỉ đạo kịp thời.'],
      ['3. Giao việc & Chuyển giao', 'Có thể bấm "+ Tạo công việc" để giao việc cho CBTD. Tài khoản Giám đốc có thêm nút "Chuyển giao người chính" trong chi tiết công việc đang mở.'],
      ['4. Tra cứu công việc & khách hàng', 'Xem toàn bộ danh sách Công việc, chi tiết lịch sử tiến độ và thông tin Khách hàng (chỉ đọc đối với danh mục khách hàng).']
    ]
  },
  Admin: {
    title: 'Quản trị viên (Admin)',
    summary: 'Quản trị tài khoản người dùng, phân vai trò, tra cứu nhật ký kiểm toán và kiểm tra toàn vẹn / sao lưu dữ liệu.',
    startView: 'Quản trị (#/admin)',
    steps: [
      ['1. Quản trị Người dùng', 'Vào "Quản trị" → tab "Người dùng" để Thêm người dùng (dùng đúng Gmail đăng nhập của cán bộ), đổi Vai trò (Admin/BGD/KSV/CBTD), hoặc Vô hiệu hóa tài khoản khi cán bộ chuyển công tác (không xóa cứng để giữ lịch sử). Hệ thống chặn tự vô hiệu hóa mình hoặc bỏ Admin cuối cùng.'],
      ['2. Nhật ký kiểm toán (AuditLogs)', 'Vào tab "Nhật ký kiểm toán" để tra cứu theo Hành động hoặc Khoảng ngày. Nhật ký là chỉ-ghi-thêm (không sửa/xóa) và không lưu thông tin nhạy cảm/token.'],
      ['3. Kiểm tra toàn vẹn & Vá dữ liệu', 'Vào tab "Hệ thống" → "Kiểm tra lại" để quét đối soát khóa ngoại, phân công và số liệu dẫn xuất. Nếu có báo cáo 100% bị đứt giữa chừng, dùng "Vá hệ quả duyệt dở" để đồng bộ an toàn.'],
      ['4. Sao lưu dữ liệu', 'Bấm "Sao lưu ngay" để tạo bản sao Google Sheets vào thư mục sao lưu đã cấu hình (ngoài lịch sao lưu tự động hằng ngày).']
    ]
  }
};

const ROLE_ORDER = ['CBTD', 'KSV', 'BGD', 'Admin'];

function renderRoleSection(roleKey, currentRole, isDirector) {
  const g = ROLE_GUIDES[roleKey];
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
          h('p', { class: 'tl-n' }, 'Mở QLCV CBTD từ màn hình chính và đăng nhập bằng Gmail đã được Admin cấp quyền.')))),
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
    ['Vì sao không thấy nút tự chuyển công việc sang "Đã hoàn thành"?', 'Theo quy trình kiểm soát, CBTD phải gửi báo cáo tiến độ 100% và được KSV/Admin duyệt thì công việc mới tự động chuyển sang "Đã hoàn thành".'],
    ['Vì sao CBTD không thấy toàn bộ danh sách công việc/khách hàng?', 'Để bảo mật thông tin, CBTD chỉ thấy các công việc mình được phân công (phụ trách chính hoặc phối hợp) và các khách hàng gắn với các công việc đó.'],
    ['Có được nhập dư nợ, nhóm nợ hay số tài khoản khách hàng vào mô tả không?', 'Không. Hệ thống chỉ dùng để theo dõi tiến độ công việc; tuyệt đối không nhập thông tin tín dụng nhạy cảm (dư nợ, nhóm nợ, CCCD, số tài khoản).'],
    ['Lần đầu mở app trên điện thoại hơi chậm (10–25 giây)?', 'Nếu máy chủ tĩnh Render vừa ở trạng thái nghỉ, lần gọi đầu tiên sẽ mất vài giây khởi động lại; các thao tác tiếp theo dùng bộ nhớ đệm sẽ nhanh hơn rõ rệt.']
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
  let activeTab = ROLE_ORDER.includes(myRole) ? myRole : 'CBTD';

  function draw() {
    const tabList = [
      ...ROLE_ORDER.map((r) => [r, lbl(L.role, r) + (r === myRole ? ' ★' : '')]),
      ['MOBILE', 'Cài Android & iOS'],
      ['FAQ', 'Quy tắc & FAQ']
    ];
    mount(root, h('div', null,
      h('div', { class: 'page-h' },
        h('h1', null, 'Hướng dẫn sử dụng'),
        h('span', { class: 'muted sm' }, `Phiên bản ${app.me.version} · Vai trò hiện tại: ${lbl(L.role, myRole)}`)),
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
