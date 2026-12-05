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
  if (!hit) return null;
  if (Date.now() - hit.ts > ttlMs) {
    store.delete(k);
    return null;
  }
  return hit.data;
}

export function set(action, params, data) {
  store.set(keyOf(action, params), { ts: Date.now(), data });
}

export function invalidatePrefix(prefix) {
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
}

export function invalidateFor(writeAction) {
  if (writeAction.startsWith('task.') || writeAction.startsWith('progress.')) {
    invalidatePrefix('task.');
    invalidatePrefix('progress.');
    invalidatePrefix('dashboard.');
    invalidatePrefix('customer.get');
    invalidatePrefix('notification.');
    invalidatePrefix('mail.');
  } else if (writeAction.startsWith('mail.')) {
    invalidatePrefix('mail.');
  } else if (writeAction.startsWith('customer.')) {
    invalidatePrefix('customer.');
    invalidatePrefix('dashboard.');
    invalidatePrefix('task.');
  } else if (writeAction.startsWith('user.')) {
    invalidatePrefix('user.');
    invalidatePrefix('dashboard.');
    invalidatePrefix('task.');
  } else if (writeAction.startsWith('notification.')) {
    invalidatePrefix('notification.');
  } else if (writeAction.startsWith('admin.')) {
    store.clear();
  }
}

export function clear() {
  store.clear();
}
