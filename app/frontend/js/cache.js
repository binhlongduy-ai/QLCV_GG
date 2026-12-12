// Bộ nhớ đệm phía trình duyệt (chỉ giữ trong RAM của phiên hiện tại, tự xóa khi đăng xuất hoặc có thao tác ghi).
// Giúp chuyển màn hình và mở biểu mẫu tra cứu gần như tức thì, đồng thời vẫn đồng bộ dữ liệu mới sau thao tác ghi.

const store = new Map();

function keyOf(action, params) {
  const p = params || {};
  const keys = Object.keys(p).sort();
  const norm = {};
  for (const k of keys) {
    if (p[k] !== undefined && p[k] !== '') norm[k] = p[k];
  }
  return action + ':' + JSON.stringify(norm);
}

export function get(action, params, ttlMs) {
  const k = keyOf(action, params);
  const hit = store.get(k);
  if (!hit || hit.stale) return null;
  if (Date.now() - hit.ts > ttlMs) {
    return null;
  }
  return hit.data;
}

/** Đọc bản lưu trong RAM kể cả khi đã đánh dấu stale/hết TTL để hiển thị tức thì theo mô hình SWR. */
export function peek(action, params) {
  return store.get(keyOf(action, params)) || null;
}

export function set(action, params, data) {
  store.set(keyOf(action, params), { ts: Date.now(), data, stale: false });
}

/** Đánh dấu cũ đúng một mục: lần mở sau vẫn hiện ngay nhưng sẽ tải lại ngầm. */
export function markStale(action, params) {
  const hit = store.get(keyOf(action, params));
  if (hit) hit.stale = true;
}

export function invalidatePrefix(prefix) {
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
}

export function markStalePrefix(prefix) {
  for (const [k, v] of store.entries()) {
    if (k.startsWith(prefix) && v) v.stale = true;
  }
}

export function invalidateFor(writeAction) {
  if (writeAction.startsWith('task.') || writeAction.startsWith('progress.')) {
    markStalePrefix('task.');
    markStalePrefix('progress.');
    markStalePrefix('dashboard.');
    markStalePrefix('customer.get');
    markStalePrefix('notification.');
    markStalePrefix('mail.');
  } else if (writeAction.startsWith('mail.')) {
    markStalePrefix('mail.');
  } else if (writeAction.startsWith('customer.')) {
    markStalePrefix('customer.');
    markStalePrefix('dashboard.');
    markStalePrefix('task.');
  } else if (writeAction.startsWith('user.')) {
    markStalePrefix('user.');
    markStalePrefix('dashboard.');
    markStalePrefix('task.');
  } else if (writeAction.startsWith('notification.')) {
    markStalePrefix('notification.');
  } else if (writeAction.startsWith('admin.')) {
    store.clear();
  }
}

export function clear() {
  store.clear();
}
