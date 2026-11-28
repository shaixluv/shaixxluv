// Plan With Shai: the public side of your invitation links (no passcode; the link itself is the key).
//   GET  /api/invite/:token           the invitation: your page text, activities and open start times only
//   POST /api/invite/:token           a guest sends a request (never confirmed automatically)
//   GET  /api/invite/:token/status?r=<id>&k=<key>   a guest checks their own request
//   POST /api/invite/:token/status    {r, k, accept:true} the guest accepts the time you suggested (it comes back to you to approve)
// A revoked or expired link can't be used to book. Guests never see your calendar, notes or other requests.
import { json } from '../lib/auth.mjs';
import { notifyOwner } from '../lib/pocketsocial.mjs';
import { socialStore, SS, findLink, linkState, dashboardForSlots, editRequests, editLinks, getRequests, newId, newToken, guestView, ipHash, bump } from '../lib/social.mjs';

export const config = { path: ['/api/invite/:token', '/api/invite/:token/:sub'] };

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const cleanMsg = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);
const CLOSED = { revoked: 'This invitation link was turned off.', expired: 'This invitation link has expired.', unknown: 'This invitation link doesn’t exist.' };

export default async (req, context) => {
  const token = (context.params && context.params.token) || '', sub = (context.params && context.params.sub) || '';
  const store = socialStore(), link = await findLink(store, token), why = linkState(link);
  const today = new Date().toISOString().slice(0, 10);

  // A guest checking on (or answering) their own request. Works even if the link was later turned off.
  if (sub === 'status') {
    if (!link) return json(404, { error: CLOSED.unknown });
    let q = Object.fromEntries(new URL(req.url).searchParams);
    if (req.method === 'POST') { try { q = { ...q, ...(await req.json()) }; } catch {} }
    let found = null;
    if (req.method === 'POST' && q.accept === true) {
      await editRequests(store, (list) => list.map((r) => {
        if (r.id !== q.r || r.key !== q.k || r.linkId !== link.id || r.status !== 'suggested' || !r.reply) return r;
        found = { ...r, status: 'pending', activity: r.reply.activity || r.activity, date: r.reply.date || r.date, start: r.reply.start || r.start,
          history: [...(r.history || []), { at: new Date().toISOString(), what: 'Guest accepted your suggestion' }], guestAccepted: true, updatedAt: new Date().toISOString() };
        return found;
      }));
      if (!found) return json(404, { error: 'That request isn’t waiting on you.' });
      await notifyOwner('suggestionOk', found); // texts you only if you turned invitation alerts on
      return json(200, { request: guestView(found) });
    }
    found = (await getRequests(store)).find((r) => r.id === q.r && r.key === q.k && r.linkId === link.id);
    return found ? json(200, { request: guestView(found) }) : json(404, { error: 'We couldn’t find that request.' });
  }
  if (sub) return json(404, { error: 'Not found.' });

  if (why) return json(why === 'unknown' ? 404 : 410, { closed: why, error: CLOSED[why] });
  const { D, social } = await dashboardForSlots();
  const page = SS().page(social, D.settings), acts = SS().activities(social).filter((a) => !a.off).map((a) => a.n);
  const res = SS().slots(D, social.avail, link, new Date());

  if (req.method === 'GET') {
    return json(200, { page, activities: acts, tz: res.tz, closed: res.closed, days: res.closed ? [] : res.days, audience: link.audience, label: link.public ? link.label : '' });
  }

  if (req.method === 'POST') {
    if (res.closed === 'off') return json(409, { error: 'Shai isn’t taking new plans right now. Try again soon.' });
    let b = {}; try { b = await req.json(); } catch { return json(400, { error: 'Something went wrong. Please try again.' }); }
    if (b.website) return json(200, { ok: true }); // a hidden field only bots fill in
    const guestName = clean(b.name, 60), activity = clean(b.activity, 60), message = cleanMsg(b.message, 600), contact = clean(b.contact, 100);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : '', start = /^\d{2}:\d{2}$/.test(b.start || '') ? b.start : '';
    if (!guestName) return json(400, { field: 'name', error: 'Please add your name.' });
    if (!activity) return json(400, { field: 'activity', error: 'Pick an activity, or describe your own.' });
    if ((date || start) && !(date && start)) return json(400, { field: 'time', error: 'Pick a day and a time.' });
    if (date && !SS().offered(res, date, start)) return json(409, { field: 'time', error: 'That time was just taken or isn’t open anymore. Please pick another.' });
    if (!date && !message) return json(400, { field: 'message', error: 'If none of the times work, add a note so Shai knows what you have in mind.' });
    // Spam limits: per visitor and per link, per day.
    const ip = ipHash(context.ip || req.headers.get('x-nf-client-connection-ip') || '');
    if (((await store.get('blocked', { type: 'json' })) || []).some((b) => b.ip && b.ip === ip)) return json(403, { error: 'This invitation isn’t available.' });
    if ((await bump(store, `rl/${today}/ip/${ip}`)) > 6) return json(429, { error: 'That’s a lot of requests for one day. Please try again tomorrow.' });
    if ((await bump(store, `rl/${today}/link/${link.id}`)) > 40) return json(429, { error: 'This invitation is very popular today. Please try again tomorrow.' });
    const r = { id: newId('r'), key: newToken(), linkId: link.id, linkLabel: link.label, audience: link.audience, guestName, contact, activity, date, start,
      message, status: 'pending', createdAt: new Date().toISOString(), ip };
    await editRequests(store, (list) => [r, ...list].slice(0, 400));
    await editLinks(store, (list) => list.map((l) => (l.id === link.id ? { ...l, uses: (l.uses || 0) + 1, lastUsed: r.createdAt } : l)));
    await notifyOwner('invite', r); // texts you only if Pocket Assistant is set up and invitation alerts are on
    return json(200, { ok: true, request: guestView(r), statusKey: r.key });
  }
  return json(405, { error: 'Not supported.' });
};
