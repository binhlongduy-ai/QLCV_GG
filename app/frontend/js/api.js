// Lớp gọi API. Giao thức: POST text/plain (không cần preflight CORS) -> Apps Script Web App.
// Mỗi lời gọi dùng một requestId, giữ nguyên khi tự thử lại (httpCall). Biểu mẫu truyền requestId riêng
// (opts.requestId) để người dùng gửi lại sau lỗi mạng/BUSY không tạo bản ghi trùng.
import * as auth from './auth.js';
import * as cache from './cache.js';
import { newRequestId } from './ids.js';

const CFG = () => window.QLCV_CONFIG || {};
export const isDemoMode = () => !!CFG().DEMO_MODE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WRITE_RE = /\.(create|update|quickUpdateContact|start|transfer|setCollaborator|archive|remind|record|clear|submit|review|markRead|markAllRead|reconcile|backup|restore|retry|updateNotify|mailClear|broadcastUnit|support)$/;
const BUSY_WAITS = [800, 1600, 2500];

let metaListener = null;
let writeListener = null;
let resetListener = null;
let slowListener = null;
let retryListener = null;
let savingListener = null;
let lastApiTime = 0;
let inflight = 0;
let pendingWrites = 0;
let savingTimer = null;
const SAVING_DELAY_MS = 2000;

export function onMeta(fn) { metaListener = fn; }
export function onWrite(fn) { writeListener = fn; }
export function onReset(fn) { resetListener = fn; }
export function onSlow(fn) { slowListener = fn; }
export function onRetry(fn) { retryListener = fn; }
/** fn(true) khi có thao tác ghi chờ quá 2 giây; fn(false) khi mọi thao tác ghi đã xong. */
export function onSaving(fn) { savingListener = fn; }
export function lastCallAt() { return lastApiTime; }
/** Số request đang chờ máy chủ (dùng để hoãn việc tải trước tới khi rảnh). */
export function inflightCount() { return inflight; }

function writeStarted() {
  pendingWrites++;
  if (pendingWrites === 1 && !savingTimer) {
    savingTimer = setTimeout(() => {
      savingTimer = null;
      if (pendingWrites > 0 && savingListener) savingListener(true);
    }, SAVING_DELAY_MS);
  }
}
function writeFinished() {
  pendingWrites = Math.max(0, pendingWrites - 1);
  if (pendingWrites === 0) {
    if (savingTimer) { clearTimeout(savingTimer); savingTimer = null; }
    if (savingListener) savingListener(false);
  }
}

export class ApiError extends Error {
  constructor(e) { super(e.message || 'Lỗi không xác định'); this.code = e.code || 'INTERNAL'; this.details = e.details || null; }
}

/* ---------- Chế độ demo: chạy lõi backend trong trình duyệt ---------- */
const DEMO_KEY = 'qlcv_demo_db_v2';
let demoReady = null;

export function loadDemo() {
  if (!demoReady) {
    demoReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'demo/backend.bundle.js?v=' + Date.now();
      s.onload = () => {
        const Q = window.QLCV;
        const directors = Q.SeedData.demo.Users
          .filter((u) => u.role_id === 'ROL-BGD' && u.status === 'active')
          .map((u) => u.email).join(',');
        Q.Dev.seedProps({ DIRECTOR_EMAILS: directors || 'bgd@example.com' });
        const sig = [Q.Config.BUILD_ID, Q.SeedData.demo.Users.length, Q.SeedData.demo.Customers.length, Q.SeedData.demo.Tasks.length].join(':');
        try {
          const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
          if (saved && saved.sig === sig && saved.snap) Q.Dev.load(saved.snap);
        } catch (e) { /* dùng dữ liệu mới trong bundle */ }
        Q.Dev.onFlush(() => {
          try { localStorage.setItem(DEMO_KEY, JSON.stringify({ sig, snap: Q.Dev.dump() })); } catch (e) { /* đầy bộ nhớ */ }
        });
        resolve(Q);
      };
      s.onerror = () => reject(new ApiError({ code: 'NETWORK', message: 'Không tải được backend demo. Hãy chạy "node tools/build.js demo".' }));
      document.head.appendChild(s);
    });
  }
  return demoReady;
}

export async function demoUsers() {
  const Q = await loadDemo();
  const roles = Object.fromEntries(Q.SeedData.reference.Roles.map((r) => [r.role_id, r.code]));
  // Giám đốc xác định bằng DIRECTOR_EMAILS (cùng quy tắc với máy chủ), không ghi cứng email trong giao diện.
  const directors = String(Q.Env.prop('DIRECTOR_EMAILS') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Q.SeedData.demo.Users.filter((u) => u.status === 'active').map((u) => ({
    email: u.email, name: u.full_name, role: roles[u.role_id], orgUnit: u.org_unit,
    isDirector: roles[u.role_id] === 'BGD' && directors.indexOf(u.email) >= 0
  }));
}

export async function demoReset() {
  const Q = await loadDemo();
  localStorage.removeItem(DEMO_KEY);
  cache.clear();
  if (resetListener) resetListener();
  Q.Dev.reset();
}

async function demoCall(body) {
  const Q = await loadDemo();
  await sleep(40);
  return JSON.parse(JSON.stringify(Q.handle(body)));
}

/* ---------- Chế độ thật (tổng thời gian chờ tối đa ~30s theo K-14) ---------- */
async function httpCall(body, isWrite) {
  const deadline = Date.now() + 30000;
  const maxAttempts = isWrite ? 4 : 2;
  let slowFired = false;
  const slowTimer = setTimeout(() => {
    slowFired = true;
    if (slowListener) slowListener(isWrite);
  }, 4500);

  try {
    for (let i = 0; i < maxAttempts; i++) {
      const rem = deadline - Date.now();
      if (rem <= 500) break;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), Math.min(isWrite ? 12000 : 15000, rem));
      try {
        const r = await fetch(CFG().API_URL, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow', credentials: 'omit'
        });
        clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const json = await r.json();
        // Nếu server bận khóa (BUSY) ở thao tác ghi, thử lại giữ nguyên requestId trong hạn 30s (K-04, K-14).
        if (json && !json.ok && json.error && json.error.code === 'BUSY' && isWrite && i < BUSY_WAITS.length) {
          const wait = BUSY_WAITS[i] + Math.random() * 300;
          if (deadline - Date.now() > wait + 1000) {
            if (retryListener) retryListener(i + 1, BUSY_WAITS.length, 'BUSY');
            await sleep(wait);
            continue;
          }
        }
        return json;
      } catch (e) {
        clearTimeout(timer);
        const wait = 500 * (i + 1);
        if (i < maxAttempts - 1 && deadline - Date.now() > wait + 1000) {
          if (retryListener) retryListener(i + 1, maxAttempts - 1, 'NETWORK');
          await sleep(wait);
        } else {
          break;
        }
      }
    }
    throw new ApiError({ code: 'NETWORK', message: 'Không kết nối được máy chủ (hết thời gian chờ 30 giây). Kiểm tra mạng rồi thử lại.' });
  } finally {
    clearTimeout(slowTimer);
    if (slowFired) { /* đã thông báo chậm */ }
  }
}

/**
 * Gọi một action. Ném ApiError khi thất bại.
 * opts.requestId: truyền khi gửi lại CÙNG một biểu mẫu (xem ids.js); bỏ trống thì sinh mới.
 */
export async function call(action, params = {}, opts = {}) {
  const idToken = await auth.token();
  if (!idToken) { auth.expire(); throw new ApiError({ code: 'UNAUTHENTICATED', message: 'Phiên đăng nhập đã hết hạn.' }); }
  const isWrite = WRITE_RE.test(action);
  const body = { action, params, requestId: opts.requestId || newRequestId(), idToken };
  inflight++;
  if (isWrite) writeStarted();
  let res;
  try {
    res = isDemoMode() ? await demoCall(body) : await httpCall(body, isWrite);
  } finally {
    inflight--;
    if (isWrite) writeFinished();
  }
  lastApiTime = Date.now();
  if (res && res.meta && metaListener) metaListener(res.meta);
  if (!res || !res.ok) {
    const err = new ApiError((res && res.error) || {});
    if (err.code === 'UNAUTHENTICATED') auth.expire();
    throw err;
  }
  if (isWrite) {
    cache.invalidateFor(action);
    if (writeListener) writeListener(action);
  }
  return res.data;
}

/** Gọi kèm cache TTL phía trình duyệt (cho danh mục tra cứu hoặc danh sách ít đổi). */
export async function callCached(action, params = {}, opts = {}) {
  const ttl = opts.ttl ?? 45000;
  if (!opts.force) {
    const hit = cache.get(action, params, ttl);
    if (hit !== null) return hit;
  }
  const data = await call(action, params, opts);
  cache.set(action, params, data);
  return data;
}

/**
 * Stale-While-Revalidate: nếu có bản lưu trong RAM (kể cả đã cũ/stale), trả về ngay qua onData
 * để giao diện hiển thị tức thì, đồng thời gọi API ngầm cập nhật lại khi cần.
 */
export async function callSWR(action, params = {}, onData, opts = {}) {
  const ttl = opts.ttl ?? 45000;
  const hit = !opts.force ? cache.peek(action, params) : null;
  if (hit) {
    const isStale = !!(hit.stale || (Date.now() - hit.ts > ttl));
    onData(hit.data, { stale: isStale });
    if (!isStale) return hit.data;
    const fresh = await call(action, params, opts);
    cache.set(action, params, fresh);
    onData(fresh, { stale: false });
    return fresh;
  }
  const data = await call(action, params, opts);
  cache.set(action, params, data);
  onData(data, { stale: false });
  return data;
}
