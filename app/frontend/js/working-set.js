// Working Set phía trình duyệt (Mô hình Hybrid):
// Lưu tập dữ liệu Active gọn nhẹ trong RAM + sessionStorage, lọc/tìm kiếm/tính KPI tức thì (< 50 ms).
// Tự động làm mới ngầm theo SWR + meta.dataVer; fallback về máy chủ nếu dữ liệu vượt ngưỡng hoặc lọc Lưu trữ.
import * as api from './api.js';

const STORAGE_PREFIX = 'qlcv_ws_v1:';
const DEFAULT_TTL = 45000;

let state = {
  email: '',
  ts: 0,
  stale: false,
  data: null,
  inflight: null,
  emailGetter: null
};

export function setEmailGetter(fn) { state.emailGetter = fn; }

function currentEmail() {
  try {
    const e = state.emailGetter ? state.emailGetter() : '';
    return String(e || '').toLowerCase().trim();
  } catch (err) { return ''; }
}

function storageKey(email) { return STORAGE_PREFIX + String(email || '').toLowerCase().trim(); }

function readStorage(email) {
  if (!email) return null;
  try {
    const raw = sessionStorage.getItem(storageKey(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || parsed.data.truncated) return null;
    return parsed;
  } catch (err) { return null; }
}

function writeStorage(email, snap) {
  if (!email || !snap || snap.truncated) return;
  try {
    sessionStorage.setItem(storageKey(email), JSON.stringify({ ts: Date.now(), data: snap }));
  } catch (err) { /* bỏ qua QuotaExceededError, giữ trong RAM */ }
}

export function clear() {
  state.email = '';
  state.ts = 0;
  state.stale = false;
  state.data = null;
  state.inflight = null;
  try {
    const del = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) del.push(k);
    }
    del.forEach((k) => sessionStorage.removeItem(k));
  } catch (err) { /* bỏ qua */ }
}

export function markStale() {
  state.stale = true;
}

export function onServerVersion(ver) {
  if (!ver || !state.data || state.data.truncated) return;
  if (state.data.dataVer && state.data.dataVer !== ver) state.stale = true;
}

export async function ensureReady(force = false) {
  const email = currentEmail();
  if (email && state.email && email !== state.email) {
    state.data = null; state.ts = 0; state.stale = false; state.inflight = null;
  }
  if (!force && state.data && !state.stale && !state.data.truncated) return state.data;
  if (state.inflight) return state.inflight;

  state.inflight = api.call('workspace.snapshot', {}).then((snap) => {
    state.email = email || currentEmail();
    state.ts = Date.now();
    state.stale = false;
    state.data = snap;
    if (state.email && snap && !snap.truncated) writeStorage(state.email, snap);
    return snap;
  }).finally(() => { state.inflight = null; });

  return state.inflight;
}

export function prefetch() {
  const email = currentEmail();
  if (!email) return Promise.resolve(null);
  if (!state.data) {
    const disk = readStorage(email);
    if (disk) { state.email = email; state.ts = disk.ts; state.data = disk.data; }
  }
  if (state.data && !state.stale && Date.now() - state.ts < DEFAULT_TTL) return Promise.resolve(state.data);
  return ensureReady(false).catch(() => null);
}

/**
 * Tải Working Set theo mô hình SWR tương thích với `swrLoader`:
 * Trả về dữ liệu RAM/sessionStorage ngay nếu có, sau đó kiểm tra cập nhật ngầm nếu stale/hết TTL.
 */
export async function load(onData, opts = {}) {
  const ttl = opts.ttl ?? DEFAULT_TTL;
  const email = currentEmail();
  if (email && state.email && email !== state.email) {
    state.data = null; state.ts = 0; state.stale = false; state.inflight = null;
  }
  if (!state.data && email) {
    const disk = readStorage(email);
    if (disk) { state.email = email; state.ts = disk.ts; state.data = disk.data; }
  }

  const hit = !opts.force ? state.data : null;
  if (hit && !hit.truncated) {
    const prevVer = hit.dataVer;
    const isStale = !!(state.stale || (Date.now() - state.ts > ttl));
    onData(hit, { stale: isStale });
    if (!isStale) return hit;
    const fresh = await ensureReady(true);
    if (fresh && (fresh.truncated || fresh.dataVer !== prevVer)) {
      onData(fresh, { stale: false });
    }
    return fresh;
  }

  const fresh = await ensureReady(!!opts.force);
  onData(fresh, { stale: false });
  return fresh;
}

/* ---------- Hàm chuẩn hóa & truy vấn thuần tại trình duyệt ---------- */

export function norm(s) {
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd').toLowerCase().trim();
}

function paginate(items, page = 1, pageSize = 20) {
  const ps = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / ps));
  const p = Math.min(totalPages, Math.max(1, Number(page) || 1));
  return { items: items.slice((p - 1) * ps, p * ps), total, page: p, pageSize: ps, totalPages };
}

export function queryTasks(snap, f = {}, myUserId = '') {
  let tasks = (snap && snap.tasks) ? snap.tasks.slice() : [];
  if (f.status) tasks = tasks.filter((t) => t.status === f.status);
  if (f.priority) tasks = tasks.filter((t) => t.priority === f.priority);
  if (f.customerId) tasks = tasks.filter((t) => t.customer && t.customer.customerId === f.customerId);
  if (f.orgUnit) tasks = tasks.filter((t) => Array.isArray(t.orgUnits) && t.orgUnits.includes(f.orgUnit));
  if (f.overdue) tasks = tasks.filter((t) => !!t.overdue);
  if (f.mine && myUserId) {
    tasks = tasks.filter((t) => (t.primary && t.primary.userId === myUserId) || (t.collaborator && t.collaborator.userId === myUserId));
  }
  if (f.assigneeUserId) {
    tasks = tasks.filter((t) => (t.primary && t.primary.userId === f.assigneeUserId) || (t.collaborator && t.collaborator.userId === f.assigneeUserId));
  }
  if (f.q) {
    const q = norm(String(f.q).slice(0, 100));
    tasks = tasks.filter((t) => norm(t.title + ' ' + t.taskCode + ' ' + (t.customer ? t.customer.name : '')).includes(q));
  }

  const rank = { high: 0, normal: 1, low: 2 };
  const by = ['dueAt', 'createdAt', 'updatedAt', 'priority'].includes(f.sortBy) ? f.sortBy : 'dueAt';
  const dir = f.sortBy ? (f.dir === 'desc' ? 'desc' : 'asc') : 'asc';
  const m = dir === 'desc' ? -1 : 1;
  const keyFn = {
    dueAt: (t) => t.dueAt + t.taskCode,
    createdAt: (t) => t.createdAt + t.taskCode,
    updatedAt: (t) => t.updatedAt + t.taskCode,
    priority: (t) => String(rank[t.priority] ?? 9) + t.dueAt
  }[by];

  const keyed = tasks.map((t) => {
    const prefix = (!f.status && (!f.sortBy || (f.sortBy === 'dueAt' && dir !== 'desc')))
      ? (t.status === 'completed' ? '1|' : '0|')
      : '';
    return { t, k: prefix + keyFn(t) };
  });
  keyed.sort((x, y) => (x.k < y.k ? -m : x.k > y.k ? m : 0));
  const paged = paginate(keyed.map((e) => e.t), f.page, f.pageSize || 20);
  paged.mailStatuses = {};
  return paged;
}

export function queryCustomers(snap, f = {}) {
  let list = (snap && snap.customers) ? snap.customers.slice() : [];
  if (f.type) list = list.filter((c) => c.type === f.type);
  if (f.status) list = list.filter((c) => c.status === f.status);
  if (f.orgUnit) list = list.filter((c) => c.orgUnit === f.orgUnit);
  if (f.assigneeUserId) {
    const custIds = new Set();
    ((snap && snap.tasks) || []).forEach((t) => {
      if ((t.primary && t.primary.userId === f.assigneeUserId) || (t.collaborator && t.collaborator.userId === f.assigneeUserId)) {
        if (t.customer && t.customer.customerId) custIds.add(t.customer.customerId);
      }
    });
    list = list.filter((c) => custIds.has(c.customerId));
  }
  if (f.q) {
    const q = norm(String(f.q).slice(0, 100));
    list = list.filter((c) => norm(c.name + ' ' + c.customerCode + ' ' + c.phone + ' ' + (c.email || '') + ' ' + (c.taxCode || '')).includes(q));
  }
  list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return paginate(list, f.page, f.pageSize || 20);
}

export function computeDashboard(snap, { orgUnit = '', assigneeUserId = '', role = '', userOrgUnit = '', canReview = false, canViewDirector = false } = {}) {
  const today = (snap && snap.today) || new Date().toISOString().slice(0, 10);
  const unit = (role === 'KSV' || role === 'CBTD') ? (userOrgUnit || '') : (orgUnit || '');
  const usersById = {};
  ((snap && snap.users) || []).forEach((u) => { usersById[u.userId] = u; });

  let tasks = ((role === 'KSV' || role === 'CBTD') && !unit) ? [] : ((snap && snap.tasks) || []).slice();
  if (unit) tasks = tasks.filter((t) => Array.isArray(t.orgUnits) && t.orgUnits.includes(unit));

  let selectedAssignee = '';
  if (assigneeUserId) {
    const target = usersById[assigneeUserId];
    if (!target || (unit && norm(target.orgUnit) !== norm(unit))) {
      tasks = [];
    } else {
      tasks = tasks.filter((t) => (t.primary && t.primary.userId === assigneeUserId) || (t.collaborator && t.collaborator.userId === assigneeUserId));
      selectedAssignee = assigneeUserId;
    }
  }

  const open = tasks.filter((t) => t.status !== 'completed');
  const countStatus = (st) => tasks.filter((t) => t.status === st).length;
  const overdue = open.filter((t) => t.dueAt < today);
  const custIds = new Set(tasks.map((t) => t.customer && t.customer.customerId).filter(Boolean));
  const allCusts = (snap && snap.customers) || [];
  const customerCount = (unit || assigneeUserId)
    ? allCusts.filter((c) => custIds.has(c.customerId)).length
    : allCusts.length;

  const inProgress = countStatus('in_progress');
  const notStarted = countStatus('not_started');
  const completed = countStatus('completed');
  const kpis = {
    inProgress, notStarted, completed,
    overdue: overdue.length,
    total: tasks.length,
    dueToday: open.filter((t) => t.dueAt === today).length,
    completionRate: tasks.length ? Math.round(completed * 100 / tasks.length) : 0,
    customers: customerCount
  };
  if (canReview) {
    kpis.pendingReviews = tasks.reduce((s, t) => s + (t.pendingUpdates || 0), 0);
  }

  const rows = {};
  const ensureRow = (uid) => {
    if (!rows[uid]) {
      const u = usersById[uid];
      rows[uid] = { userId: uid, name: u ? u.fullName : uid, open: 0, overdue: 0, archived: 0 };
    }
    return rows[uid];
  };
  open.forEach((t) => {
    if (!t.primary || !t.primary.userId) return;
    if (assigneeUserId && t.primary.userId !== assigneeUserId) return;
    const r = ensureRow(t.primary.userId);
    r.open++;
    if (t.dueAt < today) r.overdue++;
  });

  const archMap = (snap && snap.archivedByAssignee) || {};
  const mergeArchUnit = (unitMap) => {
    if (!unitMap) return;
    Object.keys(unitMap).forEach((uid) => {
      if (assigneeUserId && uid !== assigneeUserId) return;
      ensureRow(uid).archived += unitMap[uid] || 0;
    });
  };
  if (unit) {
    Object.keys(archMap).forEach((ou) => {
      if (norm(ou) === norm(unit)) mergeArchUnit(archMap[ou]);
    });
  } else if (role !== 'KSV' && role !== 'CBTD') {
    Object.keys(archMap).forEach((ou) => mergeArchUnit(archMap[ou]));
  }

  const byAssignee = Object.values(rows).sort((a, b) => (b.open - a.open) || (b.archived - a.archived));
  const upcoming = open.slice().sort((a, b) => ((a.dueAt + a.taskCode) < (b.dueAt + b.taskCode) ? -1 : 1)).slice(0, 5);

  const dashboard = {
    kpis,
    today,
    orgUnits: (snap && snap.orgUnits) || [],
    selectedOrgUnit: unit,
    byStatus: [
      { status: 'not_started', count: notStarted },
      { status: 'in_progress', count: inProgress },
      { status: 'completed', count: completed }
    ],
    byAssignee,
    upcoming
  };

  let director = null;
  if (canViewDirector) {
    const dirRows = open
      .filter((t) => t.priority === 'high' || t.dueAt < today)
      .slice()
      .sort((a, b) => {
        const ka = (a.dueAt < today ? '0' : '1') + a.dueAt + a.taskCode;
        const kb = (b.dueAt < today ? '0' : '1') + b.dueAt + b.taskCode;
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
    director = {
      today,
      total: dirRows.length,
      highOpen: dirRows.filter((d) => d.priority === 'high').length,
      overdue: dirRows.filter((d) => d.overdue).length,
      items: dirRows
    };
  }
  return { d: dashboard, dir: director };
}
