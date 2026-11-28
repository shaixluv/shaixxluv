// Pocket Assistant records, kept apart from your dashboard data (so they never end up in
// dashboard exports): the message log, the pending phone verification and send markers.
// Your verified number lives in the private secrets store under "pocket".
import { getStore } from '@netlify/blobs';

export const smsStore = () => getStore({ name: 'life-hq-sms', consistency: 'strong' });
const MAX_LOG = 200;

// Read-modify-write with a conditional save, retried if something else wrote at the same moment
// (for example two delivery reports arriving together).
async function update(store, key, fn, empty) {
  for (let i = 0; i < 5; i++) {
    const cur = await store.getWithMetadata(key, { type: 'json' });
    const next = fn(cur ? cur.data : empty);
    const opts = cur && cur.etag ? { onlyIfMatch: cur.etag } : { onlyIfNew: true };
    const res = await store.setJSON(key, next, opts);
    if (!res || res.modified !== false) return next;
  }
  throw new Error('busy');
}

export async function logMessage(store, entry) {
  const row = { id: entry.sid || 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), ...entry };
  await update(store, 'log', (log) => [row, ...(log || [])].slice(0, MAX_LOG), []);
  return row;
}
export async function setStatus(store, sid, status, errorCode) {
  await update(store, 'log', (log) => (log || []).map((m) => (m.sid === sid ? { ...m, status, error: errorCode || m.error || '', updated: new Date().toISOString() } : m)), []);
}
export async function readLog(store, n = 30) {
  return ((await store.get('log', { type: 'json' })) || []).slice(0, n);
}
export { update as updateJSON };
