// Shared plan pages, the guests' side (no passcode; the link is the key, plus each person's own key).
//   GET  /api/share/:token?p=<key>     the plan as that person sees it (without a key: just enough to join)
//   POST /api/share/:token/join        {name} join through the group link (if you allowed joining)
//   POST /api/share/:token/act         {p, op, ...} RSVP, vote, add an option, comment, checklist, suggest, share free time
// Guests never see your calendar, your private notes, other people's keys or other people's free times.
import { json } from '../lib/auth.mjs';
import { socialStore, findShareByToken, editShare, logActivity, ownerDaysFor, dashboardForSlots, settingsOnly, SS, newId, newToken, ipHash, bump } from '../lib/social.mjs';
import { applyOp, guestShare, matchTimes, LIMITS } from '../lib/sharecore.mjs';

export const config = { path: ['/api/share/:token', '/api/share/:token/:action'] };
const GUEST_OPS = ['rsvp', 'vote', 'addOption', 'comment', 'check', 'suggest', 'free'];
const ctxNow = () => { const now = new Date().toISOString(); return { now, today: now.slice(0, 10), newId, newKey: newToken }; };

async function view(s, pid) {
  const { D, social } = await dashboardForSlots();
  const own = ownerDaysFor(D, social, s), name = SS().page(social, D.settings).name;
  return guestShare(s, pid, { ownerName: name, today: new Date().toISOString().slice(0, 10), match: matchTimes(own.days, s, own.duration), tz: own.tz, duration: own.duration });
}

export default async (req, context) => {
  const token = (context.params && context.params.token) || '', action = (context.params && context.params.action) || '';
  const store = socialStore(), s = await findShareByToken(store, token);
  if (!s) return json(404, { error: 'This plan link doesn’t exist.' });
  if (s.revoked) return json(410, { error: 'This plan link was turned off by the organizer.' });
  const ip = ipHash(context.ip || req.headers.get('x-nf-client-connection-ip') || ''), day = new Date().toISOString().slice(0, 10);

  if (req.method === 'GET' && !action) {
    const key = new URL(req.url).searchParams.get('p') || '', me = key ? s.participants.find((p) => p.key === key && !p.removed) : null;
    if (!me) {
      const meta = await settingsOnly(), name = SS().page((meta.settings || {}).social, meta.settings).name;
      return json(200, { needJoin: true, allowJoin: s.allowJoin, badKey: !!key, ownerName: name, plan: { title: s.plan.title, date: s.plan.date, start: s.plan.start, status: s.plan.status } });
    }
    return json(200, await view(s, me.id));
  }
  if (req.method !== 'POST') return json(405, { error: 'Not supported.' });
  let b = {}; try { b = await req.json(); } catch { return json(400, { error: 'Something went wrong. Please try again.' }); }

  if (action === 'join') {
    if (!s.allowJoin) return json(403, { error: 'This plan is invite-only. Ask the organizer for your personal link.' });
    if (b.website) return json(200, { ok: true });
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return json(400, { error: 'Please add your name.' });
    if ((await bump(store, `rl/${day}/join/${ip}`)) > 10) return json(429, { error: 'Too many joins today. Try again tomorrow.' });
    let key = '';
    try {
      await editShare(store, s.id, (x) => {
        if (x.participants.filter((p) => !p.removed).length >= LIMITS.participants) { const e = new Error('This plan is full.'); e.code = 409; throw e; }
        key = newToken(); const now = new Date().toISOString();
        x.participants.push({ id: newId('p'), key, name, rsvp: '', invited: false, joinedAt: now, at: now }); logActivity(x, 'guest', name + ' joined', now);
      });
    } catch (e) { return json(e.code || 500, { error: e.code ? e.message : 'Couldn’t join right now.' }); }
    return json(200, { ok: true, key });
  }

  if (action === 'act') {
    const me = s.participants.find((p) => p.key && p.key === b.p && !p.removed);
    if (!me) return json(403, { error: 'This personal link isn’t valid anymore. Ask the organizer for a new one.' });
    if (!GUEST_OPS.includes(b.op)) return json(400, { error: 'Not supported.' });
    if ((await bump(store, `rl/${day}/act/${ip}`)) > 400) return json(429, { error: 'That’s a lot of changes for one day. Try again tomorrow.' });
    let out;
    try { out = await editShare(store, s.id, (x) => { const c = ctxNow(), what = applyOp(x, { pid: me.id }, b.op, b, c); logActivity(x, me.id, what, c.now); return what; }); }
    catch (e) { return json(e.code || 500, { error: e.code ? e.message : 'Couldn’t save that. Try again.' }); }
    return json(200, await view(out.share, me.id));
  }
  return json(404, { error: 'Not found.' });
};
