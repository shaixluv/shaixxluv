// Plan With Shai: invitation links and the requests guests send through them.
// Kept in their own private store ("life-hq-social"), apart from your dashboard data, so a guest
// can never write into your dashboard. You see requests in My Social Life and decide on each one.
import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import '../../public/pocket-compose.js';
import '../../public/social-slots.js';
import { updateJSON } from './smslog.mjs';
import { readPart, stateStore } from './state.mjs';
import { loadDashboard } from './pocketrun.mjs';

export const socialStore = () => getStore({ name: 'life-hq-social', consistency: 'strong' });
export const SS = () => globalThis.SocialSlots;
export const newToken = () => randomBytes(16).toString('base64url');
export const newId = (p) => p + Date.now().toString(36) + randomBytes(4).toString('hex');
export const siteOrigin = (req) => (process.env.URL || new URL(req.url).origin).replace(/\/$/, '');
export const linkUrl = (req, token) => siteOrigin(req) + '/p/' + token;
export const ipHash = (ip) => createHash('sha256').update('plan:' + String(ip || '')).digest('base64url').slice(0, 16);

export async function getLinks(store) { return (await store.get('links', { type: 'json' })) || []; }
export async function getRequests(store) { return (await store.get('requests', { type: 'json' })) || []; }
export const editLinks = (store, fn) => updateJSON(store, 'links', (l) => fn(l || []), []);
export const editRequests = (store, fn) => updateJSON(store, 'requests', (l) => fn(l || []), []);

// Why a link can't be used to book right now ('' when it can).
export function linkState(link, now = Date.now()) {
  if (!link) return 'unknown';
  if (link.revoked) return 'revoked';
  if (link.expires && now > Date.parse(link.expires + 'T23:59:59Z') + 14 * 36e5) return 'expired'; // end of that day, any US timezone
  return '';
}
export async function findLink(store, token) {
  if (!token || token.length < 16) return null;
  return (await getLinks(store)).find((l) => l.token === token) || null;
}

// Only what's needed to work out open times: your settings, plus your saved records (read server-side, never sent).
export async function dashboardForSlots() {
  const D = await loadDashboard();
  return { D, social: (D.settings && D.settings.social) || {} };
}
export async function settingsOnly() { try { return (await readPart(stateStore(), 'meta')).data || {}; } catch { return {}; } }

// Bounded counters for spam protection: { count } per key, per day.
export async function bump(store, key) { return updateJSON(store, key, (n) => (n || 0) + 1, 0); }

// What the guest sees about their own request (never other requests, never your notes).
export function guestView(r) {
  return { id: r.id, status: r.status, guestName: r.guestName, activity: r.activity, date: r.date || '', start: r.start || '', message: r.message || '',
    reply: r.reply || null, createdAt: r.createdAt, updatedAt: r.updatedAt || r.createdAt };
}
// What you see in the dashboard (no guest secret, no network details).
export function ownerView(r) { const { key, ip, ...rest } = r; return rest; }

/* ---------- Phase 3: shared plan pages ---------- */
// Each shared plan is one record "share/<id>"; "shares" is a small index for finding one by its link code.
export const shareUrl = (req, token, key) => siteOrigin(req) + '/s/' + token + (key ? '?p=' + encodeURIComponent(key) : '');
export async function getShareIndex(store) { return (await store.get('shares', { type: 'json' })) || []; }
export async function getShare(store, id) { return id ? await store.get('share/' + id, { type: 'json' }) : null; }
export async function findShareByToken(store, token) {
  if (!token || token.length < 16) return null;
  const row = (await getShareIndex(store)).find((x) => x.token === token);
  return row ? getShare(store, row.id) : null;
}
// Change a shared plan with a retry-safe conditional write. fn may throw (a refused action); nothing is saved then.
export async function editShare(store, id, fn) {
  let result;
  const next = await updateJSON(store, 'share/' + id, (s) => { if (!s) { const e = new Error('That shared plan was removed.'); e.code = 404; throw e; } const copy = JSON.parse(JSON.stringify(s)); result = fn(copy); return copy; }, null);
  return { share: next, result };
}
export function logActivity(s, by, what, now) { s.log = [...(s.log || []), { at: now, by, what }].slice(-150); }

// Your open start times for this plan (your rules, this plan's length; the plan itself doesn't count as busy).
export function ownerDaysFor(D, social, s) {
  const SSx = SS(), toMin = SSx.toMin, p = s.plan || {};
  const dur = p.start && p.end && toMin(p.end) > toMin(p.start) ? toMin(p.end) - toMin(p.start) : (SSx.prefs(social.avail).duration || 120);
  const D2 = { ...D, c: { ...D.c, social: (D.c.social || []).filter((r) => r.id !== s.planId) } };
  const res = SSx.slots(D2, { ...(social.avail || {}), duration: dur, maxWeek: 0, window: 30 }, { audience: 'private' }, new Date());
  return { days: res.closed ? [] : res.days, tz: res.tz, duration: dur };
}
