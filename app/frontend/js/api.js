// Lớp gọi API. Giao thức: POST text/plain (không cần preflight CORS) -> Apps Script Web App.
// Mỗi lời gọi dùng một requestId, giữ nguyên khi tự thử lại (httpCall). Biểu mẫu truyền requestId riêng
// (opts.requestId) để người dùng gửi lại sau lỗi mạng/BUSY không tạo bản ghi trùng.
import * as auth from './auth.js';
import * as cache from './cache.js';
import { newRequestId } from './ids.js';

const CFG = () => window.QLCV_CONFIG || {};
const isLocalHost = () => typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1');
export const isDemoMode = () => !!(CFG().DEMO_MODE || (isLocalHost() && new URLSearchParams(location.search).get('demo') === '1'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WRITE_RE = /\.(create|update|start|transfer|setCollaborator|archive|submit|review|markRead|markAllRead|reconcile|backup|restore)$/;
const BUSY_WAITS = [1000, 2000, 4000];

let metaListener = null;
let slowListener = null;
let lastApiTime = 0;

export function onMeta(fn) { metaListener = fn; }
export function onSlow(fn) { slowListener = fn; }
export function lastCallAt() { return lastApiTime; }

export class ApiError extends Error {
  constructor(e) { super(e.message || 'Lỗi không xác định'); this.code = e.code || 'INTERNAL'; this.details = e.details || null; }
}

/* ---------- Chế độ demo: chạy lõi backend trong trình duyệt ---------- */
const DEMO_KEY = 'qlcv_demo_db_v1';
let demoReady = null;

export function loadDemo() {
  if (!demoReady) {
    demoReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'demo/backend.bundle.js';
      s.onload = () => {
        const Q = window.QLCV;
        Q.Dev.seedProps({ DIRECTOR_EMAILS: 'bgd@example.com' });
        try { const snap = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); if (snap) Q.Dev.load(snap); } catch (e) { /* dùng dữ liệu mẫu */ }
        Q.Dev.onFlush(() => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(Q.Dev.dump())); } catch (e) { /* đầy bộ nhớ */ } });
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
    email: u.email, name: u.full_name, role: roles[u.role_id],
    isDirector: roles[u.role_id] === 'BGD' && directors.indexOf(u.email) >= 0
  }));
}

export async function demoReset() {
  const Q = await loadDemo();
  localStorage.removeItem(DEMO_KEY);
  cache.clear();
  Q.Dev.reset();
}

async function demoCall(body) {
  const Q = await loadDemo();
  await sleep(40);
  return JSON.parse(JSON.stringify(Q.handle(body)));
}

/* ---------- Chế độ thật ---------- */
async function httpCall(body, isWrite) {
  const timeoutMs = isWrite ? 25000 : 15000;
  const maxAttempts = isWrite ? 4 : 2;
  let slowFired = false;
  const slowTimer = setTimeout(() => {
    slowFired = true;
    if (slowListener) slowListener();
  }, 4500);

  try {
    for (let i = 0; i < maxAttempts; i++) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const r = await fetch(CFG().API_URL, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow', credentials: 'omit'
        });
        clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const json = await r.json();
        // Nếu server bận khóa (BUSY) ở thao tác ghi, thử lại giữ nguyên requestId (QLCV-12).
        if (json && !json.ok && json.error && json.error.code === 'BUSY' && isWrite && i < BUSY_WAITS.length) {
          await sleep(BUSY_WAITS[i] + Math.random() * 400);
          continue;
        }
        return json;
      } catch (e) {
        clearTimeout(timer);
        if (i < maxAttempts - 1) await sleep(500 * (i + 1));
      }
    }
    throw new ApiError({ code: 'NETWORK', message: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' });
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
  const res = isDemoMode() ? await demoCall(body) : await httpCall(body, isWrite);
  lastApiTime = Date.now();
  if (res && res.meta && metaListener) metaListener(res.meta);
  if (!res || !res.ok) {
    const err = new ApiError((res && res.error) || {});
    if (err.code === 'UNAUTHENTICATED') auth.expire();
    throw err;
  }
  if (isWrite) cache.invalidateFor(action);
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
