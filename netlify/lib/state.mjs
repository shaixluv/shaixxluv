// Versioned access to the dashboard's saved sections (Netlify Blobs, store "life-hq").
// Every section carries a revision number in its metadata. A write that was based on an
// older revision is refused, so nothing (another device, or a server-side job like the
// Pocket Assistant) can silently overwrite a newer change. The caller re-reads, merges, retries.
import { getStore } from '@netlify/blobs';

export const stateStore = () => getStore({ name: 'life-hq', consistency: 'strong' });
const KEY = (name) => 'part/' + name;
const revOf = (meta) => Number(meta && meta.metadata && meta.metadata.rev) || 0;

// { data, rev } — data is null when the section doesn't exist yet (rev 0).
export async function readPart(store, name) {
  const r = await store.getWithMetadata(KEY(name), { type: 'json' });
  if (!r) return { data: null, rev: 0 };
  return { data: r.data, rev: revOf(r) };
}

// Every saved section with its revision: { parts: {name: data}, revs: {name: rev} }.
export async function readAll(store) {
  const { blobs } = await store.list({ prefix: 'part/' });
  const rows = await Promise.all(blobs.map(async (b) => {
    const name = b.key.slice(5);
    const r = await store.getWithMetadata(b.key, { type: 'json' });
    return r && r.data != null ? [name, r.data, revOf(r)] : null;
  }));
  const parts = {}, revs = {};
  for (const row of rows) if (row) { parts[row[0]] = row[1]; revs[row[0]] = row[2]; }
  return { parts, revs };
}

// Save raw JSON text for a section.
// expectRev: the revision the caller's copy was based on, or null to skip the check (older pages).
// Returns { ok: true, rev } or { ok: false, rev } when the section changed in the meantime.
export async function writePart(store, name, raw, expectRev) {
  const cur = await store.getMetadata(KEY(name));
  const curRev = cur ? revOf(cur) : 0;
  if (expectRev != null && expectRev !== curRev) return { ok: false, rev: curRev };
  const opts = { metadata: { rev: curRev + 1, at: new Date().toISOString() } };
  // Conditional write closes the small gap between the check above and the write
  // (newer @netlify/blobs versions honor these options; older ones ignore them).
  if (cur && cur.etag) opts.onlyIfMatch = cur.etag; else if (!cur) opts.onlyIfNew = true;
  const res = await store.set(KEY(name), raw, opts);
  if (res && res.modified === false) {
    const now = await store.getMetadata(KEY(name));
    return { ok: false, rev: now ? revOf(now) : 0 };
  }
  return { ok: true, rev: curRev + 1 };
}
