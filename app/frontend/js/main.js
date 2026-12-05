import { h, mount, clear, spinner, errorState, toast, lbl, L, badge } from './ui.js';
import * as api from './api.js';
import * as auth from './auth.js';
import * as cache from './cache.js';

const CFG = window.QLCV_CONFIG || {};
const $app = document.getElementById('app');
let me = null;
let bellTimer = null;

/* ---------- Định tuyến theo hash (lazy-load view theo K-13) ---------- */
const ROUTES = [
  { re: /^dashboard$/, perm: 'dashboard.view', load: () => import('./views/dashboard.js').then((m) => m.dashboardView), nav: 'dashboard' },
  { re: /^tasks$/, perm: 'task.view', load: () => import('./views/tasks.js').then((m) => m.taskListView), nav: 'tasks' },
  { re: /^tasks\/new$/, perm: 'task.create', load: () => import('./views/tasks.js').then((m) => m.taskNewView), nav: 'tasks' },
  { re: /^tasks\/([\w-]+)$/, perm: 'task.view', load: () => import('./views/tasks.js').then((m) => m.taskDetailView), nav: 'tasks' },
  { re: /^reviews$/, perm: 'progress.review', load: () => import('./views/reviews.js').then((m) => m.reviewsView), nav: 'reviews' },
  { re: /^customers$/, perm: 'customer.view', load: () => import('./views/customers.js').then((m) => m.customerListView), nav: 'customers' },
  { re: /^customers\/([\w-]+)$/, perm: 'customer.view', load: () => import('./views/customers.js').then((m) => m.customerDetailView), nav: 'customers' },
  { re: /^notifications$/, perm: 'notification.view', load: () => import('./views/notifications.js').then((m) => m.notificationsView), nav: 'notifications' },
  { re: /^admin$/, perm: 'user.manage', load: () => import('./views/admin.js').then((m) => m.adminHomeView), nav: 'admin' },
  { re: /^admin\/users$/, perm: 'user.manage', load: () => import('./views/admin.js').then((m) => m.adminUsersView), nav: 'admin' },
  { re: /^admin\/audit$/, perm: 'audit.view', load: () => import('./views/admin.js').then((m) => m.adminAuditView), nav: 'admin' },
  { re: /^admin\/logins$/, perm: 'audit.view', load: () => import('./views/admin.js').then((m) => m.adminLoginsView), nav: 'admin' },
  { re: /^admin\/system$/, perm: 'user.manage', load: () => import('./views/admin.js').then((m) => m.adminSystemView), nav: 'admin' },
  { re: /^help$/, perm: null, load: () => import('./views/help.js').then((m) => m.helpView), nav: 'help' }
];

const NAV = [
  { key: 'dashboard', label: 'Tổng quan', hash: '#/dashboard', perm: 'dashboard.view' },
  { key: 'tasks', label: 'Công việc', hash: '#/tasks', perm: 'task.view' },
  { key: 'reviews', label: 'Duyệt tiến độ', hash: '#/reviews', perm: 'progress.review' },
  { key: 'customers', label: 'Khách hàng', hash: '#/customers', perm: 'customer.view' },
  { key: 'notifications', label: 'Thông báo', hash: '#/notifications', perm: 'notification.view' },
  { key: 'admin', label: 'Quản trị', hash: '#/admin', perm: 'user.manage' },
  { key: 'help', label: 'Hướng dẫn', hash: '#/help', perm: null }
];

const app = {
  get me() { return me; },
  can: (p) => !p || (!!me && me.permissions.includes(p)),
  go: (hash) => { if (location.hash === hash) route(); else location.hash = hash; },
  refreshBell
};

function parseHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const query = {};
  new URLSearchParams(qs || '').forEach((v, k) => { query[k] = v; });
  return { path: path.replace(/\/$/, ''), query };
}

let shell = null;
function route() {
  if (!me) return;
  const { path, query } = parseHash();
  if (!path) { location.replace('#/' + me.startView); return; }
  let hit = null, params = [];
  for (const r of ROUTES) { const m = r.re.exec(path); if (m) { hit = r; params = m.slice(1); break; } }
  const main = shell.main;
  if (!hit) {
    mount(main, h('div', { class: 'state empty' }, h('div', { class: 'state-t' }, 'Không tìm thấy trang'),
      h('a', { class: 'btn', href: '#/' + me.startView }, 'Về trang chính')));
    return;
  }
  if (!app.can(hit.perm)) {
    mount(main, h('div', { class: 'state error', role: 'alert' }, h('div', { class: 'state-t' }, 'Bạn không có quyền truy cập màn hình này.'),
      h('div', { class: 'state-h' }, 'Liên hệ quản trị viên nếu bạn cần quyền này.'), h('a', { class: 'btn', href: '#/' + me.startView }, 'Về trang chính')));
    return;
  }
  shell.nav.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.key === hit.nav));
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  hit.load().then((viewFn) => viewFn(app, main, params, query)).catch((e) => {
    if (e.code !== 'UNAUTHENTICATED') mount(main, errorState(e, route));
  });
}

/* ---------- Khung ứng dụng ---------- */
function updateBell(unread) {
  if (!shell || !shell.bell) return;
  const n = Number(unread) || 0;
  shell.bell.textContent = n > 99 ? '99+' : String(n);
  shell.bell.hidden = n === 0;
}

async function refreshBell() {
  if (!shell || !app.can('notification.view')) return;
  try {
    const r = await api.call('notification.count');
    updateBell(r.unread);
  } catch (e) { /* im lặng: chuông không quan trọng bằng thao tác chính */ }
}

let lastSlowToast = 0;
api.onMeta((meta) => {
  if (meta && typeof meta.unread === 'number') updateBell(meta.unread);
});
api.onSlow(() => {
  if (Date.now() - lastSlowToast > 15000) {
    lastSlowToast = Date.now();
    toast('Máy chủ Google đang phản hồi chậm, vui lòng đợi…', 'info');
  }
});
api.onRetry((attempt, max, code) => {
  const msg = code === 'BUSY'
    ? `Hệ thống đang bận, đang thử lại (${attempt}/${max})…`
    : `Kết nối chập chờn, đang thử lại (${attempt}/${max})…`;
  toast(msg, 'info');
});

function renderShell() {
  const bell = h('span', { class: 'bell', hidden: true, 'aria-label': 'thông báo chưa đọc' });
  const nav = h('nav', { class: 'nav', 'aria-label': 'Điều hướng chính' },
    NAV.filter((n) => app.can(n.perm)).map((n) => h('a', { href: n.hash, 'data-key': n.key }, n.label, n.key === 'notifications' && bell)));
  const main = h('main', { id: 'main', tabindex: '-1' });
  const mailBtn = h('button', {
    class: 'btn sm',
    title: 'Bật hoặc tắt nhận email thông báo công việc & tổng hợp hằng ngày',
    onclick: async () => {
      mailBtn.disabled = true;
      try {
        const nextOptOut = !(me.user && me.user.emailOptOut);
        const r = await api.call('user.updateNotify', { emailOptOut: nextOptOut });
        me.user.emailOptOut = !!r.emailOptOut;
        syncMailBtn();
        toast(me.user.emailOptOut ? 'Đã tắt nhận email tự động' : 'Đã bật nhận email tự động', 'ok');
      } catch (e) { toast(e.message || 'Không cập nhật được cài đặt email', 'error'); }
      finally { mailBtn.disabled = false; }
    }
  });
  const syncMailBtn = () => {
    const off = !!(me.user && me.user.emailOptOut);
    mailBtn.textContent = off ? 'Email: Tắt' : 'Email: Bật';
    mailBtn.setAttribute('aria-pressed', String(!off));
  };
  syncMailBtn();
  const userBox = h('div', { class: 'userbox' },
    h('div', { class: 'who' }, h('div', { class: 'who-n' }, me.user.fullName), h('div', { class: 'who-r' }, lbl(L.role, me.role.code) + (me.isDirector ? ' · Giám đốc' : '') + ' · ' + me.user.orgUnit)),
    mailBtn,
    h('button', { class: 'btn sm', onclick: logout }, 'Đăng xuất'));
  const banner = api.isDemoMode() ? h('div', { class: 'demo-banner' }, 'CHẾ ĐỘ DEMO — dữ liệu tổng hợp lưu trên trình duyệt này, không gửi đi đâu. ',
    h('button', { class: 'linkbtn', onclick: async () => { await api.demoReset(); toast('Đã đặt lại dữ liệu demo'); route(); refreshBell(); } }, 'Đặt lại dữ liệu')) : null;
  mount($app, h('a', { class: 'skip', href: '#main' }, 'Bỏ qua điều hướng'), banner,
    h('header', { class: 'top' }, h('div', { class: 'brand' }, h('span', { class: 'logo', 'aria-hidden': 'true' }, 'Q'), h('span', null, CFG.APP_NAME || 'QLCV CBTD')), nav, userBox), main);
  shell = { main, nav, bell };
  updateBell(me.unreadNotifications);
}

function logout() {
  clearInterval(bellTimer);
  cache.clear();
  try { sessionStorage.removeItem('qlcv_login_recorded'); } catch (e) { /* bỏ qua */ }
  auth.signOut(); me = null; shell = null;
  showLogin();
}

function detectSource() {
  if (api.isDemoMode()) return 'demo';
  try {
    if (document.referrer && document.referrer.startsWith('android-app://')) return 'android-app';
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return 'pwa';
  } catch (e) { /* bỏ qua */ }
  return 'web';
}

/* ---------- Đăng nhập ---------- */
async function showLogin(message) {
  clearInterval(bellTimer);
  const box = h('div', { class: 'login-body' });
  mount($app, h('div', { class: 'login' },
    h('div', { class: 'login-card' },
      h('div', { class: 'brand big' }, h('span', { class: 'logo', 'aria-hidden': 'true' }, 'Q'), h('span', null, CFG.APP_NAME || 'QLCV CBTD')),
      h('p', { class: 'muted' }, 'Quản lý công việc cán bộ tín dụng'),
      message && h('div', { class: 'form-err', role: 'alert' }, message), box)));
  if (api.isDemoMode()) {
    mount(box, spinner('Đang nạp dữ liệu mẫu…'));
    try {
      const users = await api.demoUsers();
      mount(box, h('p', { class: 'muted' }, 'Chọn một tài khoản mẫu để xem giao diện theo từng vai trò:'),
        h('div', { class: 'demo-users' }, users.map((u) => h('button', { class: 'demo-user', onclick: () => { auth.signInDemo(u.email); start(); } },
          h('span', { class: 'du-n' }, u.name), h('span', { class: 'du-r' }, lbl(L.role, u.role) + (u.orgUnit ? ' · ' + u.orgUnit : '') + (u.isDirector ? ' · Giám đốc' : ''))))));
    } catch (e) { mount(box, errorState(e, () => showLogin())); }
    return;
  }
  try {
    await auth.initGoogle(() => start());
    mount(box, h('p', { class: 'muted' }, 'Đăng nhập bằng tài khoản Google đã được cấp quyền.'), h('div', { id: 'gbtn' }));
    auth.renderGoogleButton(box.querySelector('#gbtn'));
  } catch (e) { mount(box, errorState(e, () => showLogin())); }
}

function showDenied(message) {
  mount($app, h('div', { class: 'login' }, h('div', { class: 'login-card' },
    h('div', { class: 'state error', role: 'alert' }, h('div', { class: 'state-t' }, message || 'Tài khoản chưa được cấp quyền.'),
      h('div', { class: 'state-h' }, 'Hãy đăng nhập bằng tài khoản khác hoặc liên hệ quản trị viên để được cấp quyền.'),
      h('button', { class: 'btn primary', onclick: logout }, 'Đăng nhập lại')))));
}

/* ---------- Khởi động ---------- */
function seedInitialCache(initial) {
  if (!initial) return;
  if (initial.tasks) cache.set('task.list', { page: 1, pageSize: 20, overdue: false, mine: false }, initial.tasks);
  if (initial.reviews) cache.set('progress.pending', { page: 1, pageSize: 20 }, initial.reviews);
  if (initial.overview) cache.set('dashboard.overview', {}, initial.overview);
  if (initial.adminUsers) cache.set('user.list', { pageSize: 1 }, initial.adminUsers);
}

let autoDemoTried = false;
async function start() {
  if (api.isDemoMode()) {
    try {
      const users = await api.demoUsers();
      const cur = auth.getSession();
      const valid = cur && users.some((u) => u.email.toLowerCase() === String(cur.email || '').toLowerCase());
      if (!valid && !autoDemoTried) {
        autoDemoTried = true;
        const adm = users.find((u) => u.email.toLowerCase() === 'binhlongduy@gmail.com') || users.find((u) => u.role === 'Admin') || users[0];
        if (adm) auth.signInDemo(adm.email);
      } else if (cur && !valid) {
        auth.signOut();
      }
    } catch (e) { /* bỏ qua, để showLogin xử lý */ }
  }
  if (!auth.getSession()) return showLogin();
  mount($app, spinner('Đang khởi tạo phiên làm việc…'));
  // Tải trước module view song song với app.bootstrap để render tức thì sau khi có dữ liệu.
  const { path } = parseHash();
  const preloadHit = path ? ROUTES.find((r) => r.re.test(path)) : null;
  if (preloadHit) preloadHit.load().catch(() => {});
  else {
    import('./views/tasks.js').catch(() => {});
    import('./views/dashboard.js').catch(() => {});
    import('./views/reviews.js').catch(() => {});
  }
  try {
    // Một request duy nhất trả cả hồ sơ phiên và dữ liệu màn hình đầu (QLCV-05).
    const boot = await api.call('app.bootstrap');
    me = boot.me;
    seedInitialCache(boot.initial);
    // Ghi log đăng nhập độc lập chạy ngầm 1 lần mỗi phiên (không chặn hiển thị giao diện).
    const sess = auth.getSession();
    const sessKey = sess ? (sess.email + ':' + sess.exp) : '';
    try {
      if (sessKey && sessionStorage.getItem('qlcv_login_recorded') !== sessKey) {
        sessionStorage.setItem('qlcv_login_recorded', sessKey);
        api.call('login.record', { source: detectSource() }).catch(() => {
          try { sessionStorage.removeItem('qlcv_login_recorded'); } catch (e) { /* bỏ qua */ }
        });
      }
    } catch (e) { /* bỏ qua */ }
  } catch (e) {
    if (e.code === 'UNAUTHENTICATED') return showLogin('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
    if (e.code === 'FORBIDDEN') return showDenied(e.message);
    return mount($app, h('div', { class: 'login' }, h('div', { class: 'login-card' }, errorState(e, start))));
  }
  renderShell();
  clearInterval(bellTimer);
  // Mỗi lần đếm thông báo là một request riêng: thăm dò 5 phút/lần và bỏ qua nếu vừa có API đồng bộ meta.unread.
  bellTimer = setInterval(() => { if (!document.hidden && Date.now() - api.lastCallAt() > 240000) refreshBell(); }, 300000);
  route();
}

// PWA: đăng ký service worker (chỉ trên HTTPS hoặc localhost). Lỗi đăng ký không ảnh hưởng ứng dụng.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

auth.onSessionExpired(() => { cache.clear(); me = null; shell = null; showLogin('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.'); });
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (!document.hidden && me && Date.now() - api.lastCallAt() > 60000) refreshBell(); });

if (!api.isDemoMode() && (!CFG.API_URL || !CFG.GOOGLE_CLIENT_ID)) {
  mount($app, h('div', { class: 'login' }, h('div', { class: 'login-card' }, h('div', { class: 'state error', role: 'alert' },
    h('div', { class: 'state-t' }, 'Ứng dụng chưa được cấu hình.'),
    h('div', { class: 'state-h' }, 'Thiếu API_URL hoặc GOOGLE_CLIENT_ID trong frontend/config.js. Xem docs/DEPLOYMENT.md.')))));
} else {
  start();
}
