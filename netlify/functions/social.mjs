// Plan With Shai, your side (needs your dashboard passcode).
//   GET    /api/social                     your links (with their real addresses) and the requests guests sent
//   POST   /api/social/links               {label, audience, days?, from?, to?, window?, expires?} make a link
//   POST   /api/social/links/:id           {op:'update'|'revoke'|'restore'|'regenerate', ...} change a link
//   DELETE /api/social/links/:id           delete a link (it stops working)
//   POST   /api/social/requests/:id        {status, reply?, planId?} answer a request (accept/decline/suggest/message/later)
//   DELETE /api/social/requests/:id        remove a request from the list
import { guard, json } from '../lib/auth.mjs';
import { socialStore, SS, getLinks, getRequests, editLinks, editRequests, newToken, newId, linkUrl, linkState, ownerView, shareUrl, getShareIndex, getShare, editShare, logActivity, ownerDaysFor, dashboardForSlots } from '../lib/social.mjs';
import { updateJSON } from '../lib/smslog.mjs';
import { newShare, applyOp, tally, matchTimes } from '../lib/sharecore.mjs';

export const config = { path: ['/api/social', '/api/social/:kind', '/api/social/:kind/:id'] };

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const hmOk = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');
function linkFields(b) {
  const o = {};
  if (b.label != null) o.label = clean(b.label, 60) || 'My invitation';
  if (b.audience != null) o.audience = SS().AUDIENCES[b.audience] ? b.audience : 'friends';
  if (b.days !== undefined) o.days = Array.isArray(b.days) ? b.days.map(Number).filter((d) => d >= 0 && d <= 6) : [];
  if (b.from !== undefined) o.from = hmOk(b.from) ? b.from : '';
  if (b.to !== undefined) o.to = hmOk(b.to) ? b.to : '';
  if (b.window !== undefined) o.window = Math.max(0, Math.min(90, Number(b.window) || 0));
  if (b.expires !== undefined) o.expires = /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : '';
  if (b.public !== undefined) o.public = !!b.public;
  return o;
}
const STATUSES = ['pending', 'accepted', 'declined', 'suggested', 'later'];

export default async (req, context) => {
  const blocked = await guard(req);
  if (blocked) return blocked;
  const kind = (context.params && context.params.kind) || '', id = (context.params && context.params.id) || '';
  const store = socialStore();
  const view = (l) => ({ ...l, url: linkUrl(req, l.token), state: linkState(l) });

  if (req.method === 'GET' && !kind) {
    const shares = (await Promise.all((await getShareIndex(store)).map((r) => getShare(store, r.id)))).filter(Boolean).map((s) => {
      const live = s.participants.filter((p) => !p.removed), cnt = (v) => live.filter((p) => p.rsvp === v).length;
      return { id: s.id, planId: s.planId, url: shareUrl(req, s.token), revoked: !!s.revoked, people: live.length, yes: cnt('yes'), maybe: cnt('maybe'), no: cnt('no'),
        openPolls: s.polls.filter((p) => !p.closed).length, openSuggestions: s.suggestions.filter((g) => g.status === 'open').length,
        news: (s.log || []).filter((l) => l.by !== 'owner' && (!s.ownerSeen || l.at > s.ownerSeen)).length, updatedAt: s.updatedAt };
    });
    const blocked = ((await store.get('blocked', { type: 'json' })) || []).map((b) => ({ id: b.id, name: b.name, at: b.at }));
    return json(200, { links: (await getLinks(store)).map(view), requests: (await getRequests(store)).map(ownerView), shares, blocked, now: new Date().toISOString() });
  }
  let b = {}; if (req.method === 'POST') { try { b = await req.json(); } catch {} }

  if (kind === 'links') {
    if (req.method === 'POST' && !id) {
      const l = { id: newId('l'), token: newToken(), label: 'My invitation', audience: 'friends', createdAt: new Date().toISOString(), uses: 0, ...linkFields(b) };
      const all = await editLinks(store, (list) => (list.length >= 30 ? list : [...list, l]));
      if (!all.some((x) => x.id === l.id)) return json(409, { error: 'You have 30 links already. Delete one first.' });
      return json(200, { link: view(l) });
    }
    if (req.method === 'POST' && id) {
      let out = null;
      await editLinks(store, (list) => list.map((l) => {
        if (l.id !== id) return l;
        if (b.op === 'revoke') out = { ...l, revoked: true, revokedAt: new Date().toISOString() };
        else if (b.op === 'restore') out = { ...l, revoked: false };
        else if (b.op === 'regenerate') out = { ...l, token: newToken(), revoked: false, regeneratedAt: new Date().toISOString() }; // the old address stops working
        else out = { ...l, ...linkFields(b) };
        return out;
      }));
      return out ? json(200, { link: view(out) }) : json(404, { error: 'That link doesn’t exist anymore.' });
    }
    if (req.method === 'DELETE' && id) {
      await editLinks(store, (list) => list.filter((l) => l.id !== id));
      return json(200, { ok: true });
    }
  }

  // Blocking: stops new requests from the device/network a request came from (by a one-way fingerprint, never shown).
  if (kind === 'block' && id && req.method === 'POST') {
    const r = (await getRequests(store)).find((x) => x.id === id);
    if (!r) return json(404, { error: 'That request doesn’t exist anymore.' });
    const at = new Date().toISOString();
    await updateJSON(store, 'blocked', (l) => [...(l || []).filter((b) => b.ip !== r.ip), { id: newId('b'), ip: r.ip || '', name: r.guestName, at }].slice(-200), []);
    const out = await editRequests(store, (list) => list.map((x) => (x.ip && x.ip === r.ip && ['pending', 'later', 'suggested'].includes(x.status)) || x.id === id ? { ...x, status: 'declined', blocked: true, updatedAt: at, history: [...(x.history || []), { at, what: 'Blocked' }] } : x));
    return json(200, { ok: true, requests: out.map(ownerView) });
  }
  if (kind === 'unblock' && id && req.method === 'POST') {
    await updateJSON(store, 'blocked', (l) => (l || []).filter((b) => b.id !== id), []);
    return json(200, { ok: true });
  }
  if (kind === 'requests' && id) {
    if (req.method === 'DELETE') { await editRequests(store, (list) => list.filter((r) => r.id !== id)); return json(200, { ok: true }); }
    if (req.method === 'POST') {
      const status = STATUSES.includes(b.status) ? b.status : null;
      const msg = String(b.reply && b.reply.message || '').trim().slice(0, 600);
      const rd = b.reply && /^\d{4}-\d{2}-\d{2}$/.test(b.reply.date || '') ? b.reply.date : '', rs = b.reply && hmOk(b.reply.start) ? b.reply.start : '';
      if (status === 'suggested' && !rd && !(b.reply && b.reply.activity)) return json(400, { error: 'Suggest a different day or activity.' });
      let out = null;
      await editRequests(store, (list) => list.map((r) => {
        if (r.id !== id) return r;
        const at = new Date().toISOString(), what = { accepted: 'Accepted', declined: 'Declined', suggested: 'Suggested another option', later: 'Saved for later', pending: 'Moved back to pending' }[status] || 'Sent a message';
        out = { ...r, status: status || r.status, updatedAt: at, guestAccepted: status ? false : r.guestAccepted,
          reply: status === 'later' ? r.reply : { message: msg || (r.reply && !status ? r.reply.message : ''), date: rd, start: rs, activity: clean(b.reply && b.reply.activity, 60), at },
          planId: b.planId || r.planId || '', history: [...(r.history || []), { at, what }] };
        return out;
      }));
      return out ? json(200, { request: ownerView(out) }) : json(404, { error: 'That request doesn’t exist anymore.' });
    }
  }
  // ---- Phase 3: shared plan pages (your side) ----
  if (kind === 'shares') {
    const ctx = () => { const now = new Date().toISOString(); return { now, today: now.slice(0, 10), newId, newKey: newToken }; };
    const full = async (s) => {
      const { D, social } = await dashboardForSlots(), own = ownerDaysFor(D, social, s);
      return { ...s, url: shareUrl(req, s.token), people: s.participants.filter((p) => !p.removed).map((p) => ({ ...p, url: p.key ? shareUrl(req, s.token, p.key) : '' })),
        participants: undefined, polls: s.polls.map((p) => ({ ...p, options: tally(s, p) })), match: matchTimes(own.days, s, own.duration), tz: own.tz, duration: own.duration };
    };
    if (req.method === 'POST' && !id) {
      const plan = b.plan || {}; if (!plan.id) return json(400, { error: 'Missing plan.' });
      const idx = await getShareIndex(store), have = idx.find((x) => x.planId === plan.id);
      if (have) return json(200, { share: await full(await getShare(store, have.id)) });
      const c = ctx(), s = newShare(newId('s'), newToken(), plan, c.now);
      logActivity(s, 'owner', 'Shared plan page made', c.now);
      await store.setJSON('share/' + s.id, s);
      await updateJSON(store, 'shares', (l) => [...(l || []), { id: s.id, token: s.token, planId: s.planId }], []);
      return json(200, { share: await full(s) });
    }
    if (req.method === 'GET' && id) {
      const s = await getShare(store, id); if (!s) return json(404, { error: 'That shared plan was removed.' });
      const out = await full(s);
      await editShare(store, id, (x) => { x.ownerSeen = new Date().toISOString(); }).catch(() => {});
      return json(200, { share: out });
    }
    if (req.method === 'POST' && id) {
      try {
        let out;
        if (b.op === 'revoke' || b.op === 'restore' || b.op === 'regenerate') {
          let tok = null;
          out = await editShare(store, id, (x) => { if (b.op === 'regenerate') { x.token = tok = newToken(); x.revoked = false; } else x.revoked = b.op === 'revoke'; logActivity(x, 'owner', { revoke: 'Turned the link off', restore: 'Turned the link back on', regenerate: 'Made a new link' }[b.op], new Date().toISOString()); });
          if (tok) await updateJSON(store, 'shares', (l) => (l || []).map((r) => (r.id === id ? { ...r, token: tok } : r)), []);
        } else if (b.op === 'newKey') { // a fresh personal link for one person (the old one stops working)
          out = await editShare(store, id, (x) => { const p = x.participants.find((y) => y.id === b.pid && !y.removed); if (p) p.key = newToken(); });
        } else {
          out = await editShare(store, id, (x) => { const c = ctx(), what = applyOp(x, { owner: true }, b.op, b, c); logActivity(x, 'owner', what, c.now); return what; });
        }
        return json(200, { share: await full(out.share) });
      } catch (e) { return json(e.code || 500, { error: e.code ? e.message : 'Couldn’t save that.' }); }
    }
    if (req.method === 'DELETE' && id) {
      await store.delete('share/' + id);
      await updateJSON(store, 'shares', (l) => (l || []).filter((r) => r.id !== id), []);
      return json(200, { ok: true });
    }
  }

  return json(405, { error: 'Not supported.' });
};
