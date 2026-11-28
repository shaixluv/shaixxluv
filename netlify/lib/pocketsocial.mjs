// Pocket Assistant × My Social Life (Phase 5). One assistant, one number, one message history.
//  • notifyOwner(): instant alerts when a guest sends an invitation request (or accepts your suggestion)
//  • socialTick(): reminders before outings, RSVP deadlines, birthdays, shared-plan activity digests,
//    "remind me later" texts, and anything held back by quiet hours or the daily limit
//  • socialCommand() / applySocial(): REQUESTS, ACCEPT, DECLINE, PROPOSE Sun at 3, NEXT OUTING, REMIND ME TONIGHT
// Changes always wait for your YES, and a reply only says "done" after the save actually worked.
// Guests are never texted: they haven't given consent. They see updates on their invitation/plan page.
import { randomBytes } from 'node:crypto';
import '../../public/pocket-compose.js';
import '../../public/social-slots.js';
import { stateStore, readPart } from './state.mjs';
import { smsStore, updateJSON } from './smslog.mjs';
import { socialStore, getRequests, editRequests, getShareIndex, getShare, editShare } from './social.mjs';
import { loadDashboard, pocketSecret, canText, editPart, sendText } from './pocketrun.mjs';
import { inQuiet, toMin } from './pocketplan.mjs';

const PC = () => globalThis.PocketCompose, SS = () => globalThis.SocialSlots;
const site = () => (process.env.URL || '').replace(/\/$/, '');
export const reqLink = (rid) => site() + '/#social/req/' + rid;
export const planLink = (pid) => site() + '/#social/plan/' + pid;
const id = () => 'p' + Date.now().toString(36) + randomBytes(3).toString('hex');
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const ownerName = (D) => SS().page((D.settings || {}).social, D.settings).name;
async function meta() { try { return (await readPart(stateStore(), 'meta')).data || {}; } catch { return {}; } }

/* ---------- sending with the same rules as every other text ---------- */
// Sends now if allowed; otherwise keeps it in a small queue the scheduler sends after quiet hours / tomorrow.
const PERMANENT = new Set([21610, 21211, 21614, 21408, 20003, 'config']); // retrying these can't help
async function deliver(store, sec, P, key, kind, text, now, tries = 0) {
  const L = PC().localNow(now, P.tz);
  const { blobs } = await store.list({ prefix: 'sent/' + L.ymd + '/' });
  if (blobs.some((b) => b.key.endsWith('/' + key))) return { skipped: 'already sent' };
  const hold = async (why) => { await updateJSON(store, 'queue', (q) => (q || []).some((x) => x.key === key) ? q : [...(q || []), { key, kind, text, tries, at: now.toISOString() }].slice(-30), []); return { queued: true, why }; };
  if (inQuiet(L.min, P.quiet) || blobs.length >= Math.max(1, +P.maxDay || 6)) return hold('quiet hours or daily limit');
  const claim = await store.set('sent/' + L.ymd + '/' + key, now.toISOString(), { onlyIfNew: true });
  if (claim && claim.modified === false) return { skipped: 'already sent' };
  const r = await sendText(store, sec, kind, text);
  if (!r.ok && !PERMANENT.has(r.code) && tries < 2) { // a hiccup (network, Twilio busy): try again on the next run, up to 3 times in all
    await store.delete('sent/' + L.ymd + '/' + key); tries++; await hold('send failed, will retry');
    return { sent: false, error: r.error, retry: true };
  }
  return { sent: r.ok, error: r.ok ? '' : r.error };
}

// Instant alert to you. kind: 'invite' | 'suggestionOk'. Never throws (a guest's request must still save).
export async function notifyOwner(kind, request) {
  try {
    const store = smsStore(), sec = await pocketSecret(), m = await meta(), D = { settings: m.settings || {} };
    if (canText(sec, D)) return { skipped: canText(sec, D) };
    const P = PC().prefs(D.settings.pocket);
    if (!P.social.invites) return { skipped: 'invitation alerts off' };
    const now = new Date(), text = PC().social(kind, { ...request, url: reqLink(request.id), owner: ownerName(D) }, P, now).text;
    const out = await deliver(store, sec, P, kind + '-' + request.id + (kind === 'suggestionOk' ? '-' + (request.date || '') + (request.start || '') : ''), 'social', text, now);
    await store.setJSON('lastAlert', { kind, rid: request.id, text, at: now.toISOString() });
    return out;
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ---------- the 15-minute scheduler's social part ---------- */
export async function socialTick(store, sec, D, P, now) {
  const L = PC().localNow(now, P.tz), S5 = P.social, done = [];
  const go = async (key, text, tries = 0) => { const r = await deliver(store, sec, P, key, 'social', text, now, tries); done.push({ key, ...r }); };
  const quiet = inQuiet(L.min, P.quiet);

  // 1) anything held back earlier (quiet hours or the daily limit)
  if (!quiet) {
    const q = (await store.get('queue', { type: 'json' })) || [];
    if (q.length) {
      await store.setJSON('queue', []);
      for (const x of q) await go(x.key, x.text, x.tries || 0);
    }
  }
  // 2) "remind me later" texts you asked for
  const later = (await store.get('later', { type: 'json' })) || [], due = later.filter((x) => x.at <= now.toISOString());
  if (due.length) {
    await updateJSON(store, 'later', (l) => (l || []).filter((x) => x.at > now.toISOString()), []);
    for (const x of due) await go('later-' + x.id, PC().social('later', { text: x.text }, P, now).text);
  }
  // 3) reminders before confirmed outings
  if (+S5.outing > 0) for (const r of (D.c.social || [])) {
    if (r.status && r.status !== 'Confirmed') continue;
    if (!r.date || !r.start) continue;
    const mins = (Date.UTC(+r.date.slice(0, 4), +r.date.slice(5, 7) - 1, +r.date.slice(8, 10)) - Date.UTC(+L.ymd.slice(0, 4), +L.ymd.slice(5, 7) - 1, +L.ymd.slice(8, 10))) / 6e4 + toMin(r.start) - L.min;
    const lead = +S5.outing * 60;
    if (mins <= lead && mins > lead - 45) await go('outing-' + r.id + '-' + r.date + r.start, PC().social('outing', r, P, now).text);
  }
  // 4) birthdays, at your morning time
  const mt = toMin(P.morning.at || '08:00');
  if (S5.bdays !== 'off' && L.min >= mt && L.min < mt + 45) for (const b of (D.c.birthdays || [])) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) continue;
    for (const days of S5.bdays === 'both' ? [0, 7] : S5.bdays === 'day' ? [0] : [7]) {
      const target = PC().addDays(L.ymd, days);
      if (target.slice(5) === b.date.slice(5)) await go('bday-' + b.id + '-' + target, PC().social('birthday', { name: b.name, date: target, days }, P, now).text);
    }
  }
  // 5) shared plans: RSVP deadlines and activity digests
  const sstore = socialStore(), idx = await getShareIndex(sstore);
  if (idx.length) {
    const lastDigest = (await store.get('digestAt', { type: 'json' })) || '', every = S5.activity === 'daily' ? 24 : S5.activity === '3h' ? 3 : 0;
    const digestDue = every && (!lastDigest || now - new Date(lastDigest) >= every * 36e5) && !quiet;
    const plans = [];
    for (const row of idx) {
      const s = await getShare(sstore, row.id); if (!s || s.revoked) continue;
      const live = s.participants.filter((p) => !p.removed);
      if (S5.rsvp && s.rsvpBy && s.rsvpBy === PC().addDays(L.ymd, 1) && L.min >= mt && L.min < mt + 45) {
        const waiting = live.filter((p) => !p.rsvp).map((p) => p.name);
        if (waiting.length) await go('rsvp-' + s.id + '-' + s.rsvpBy, PC().social('rsvp', { title: s.plan.title, waiting, url: planLink(s.planId) }, P, now).text);
      }
      if (digestDue) {
        const news = (s.log || []).filter((l) => l.by !== 'owner' && (!s.smsSeen || l.at > s.smsSeen));
        if (news.length) plans.push({ s, items: summarize(news) });
      }
    }
    if (digestDue && plans.length) {
      await go('digest-' + now.toISOString().slice(0, 13), PC().social('activity', { plans: plans.map((x) => ({ title: x.s.plan.title, items: x.items, url: planLink(x.s.planId) })) }, P, now).text);
      await store.setJSON('digestAt', now.toISOString());
      for (const x of plans) await editShare(sstore, x.s.id, (s) => { s.smsSeen = now.toISOString(); }).catch(() => {});
    }
  }
  return done;
}
// "Maya replied: going; Leah voted; 2 new messages"
function summarize(news) {
  const out = [], msgs = news.filter((l) => /^Commented$/.test(l.what)).length, votes = news.filter((l) => / voted$/.test(l.what)).length;
  news.filter((l) => / replied: | joined$| suggested a | shared their free time$/.test(l.what)).slice(-4).forEach((l) => out.push(l.what));
  if (votes) out.push(votes + ' new vote' + (votes === 1 ? '' : 's'));
  if (msgs) out.push(msgs + ' new message' + (msgs === 1 ? '' : 's'));
  return out.length ? out : [news.length + ' update' + (news.length === 1 ? '' : 's')];
}

/* ---------- understanding your replies ---------- */
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "sunday at 3", "sat 11am", "tomorrow 7:30pm", "dec 5 at 2", "12/5 6pm" -> {date, start} (in your timezone), or null.
export function parseWhen(text, base, baseDow) {
  const t = ' ' + String(text || '').toLowerCase().replace(/[,.]/g, ' ') + ' ';
  let date = '';
  if (/\btoday\b|\btonight\b/.test(t)) date = base;
  else if (/\btomorrow\b|\btmrw\b/.test(t)) date = PC().addDays(base, 1);
  else {
    const d = DAYS.findIndex((x) => new RegExp('\\b' + x.slice(0, 3) + '(' + x.slice(3) + ')?\\b').test(t));
    if (d >= 0) { let n = (d - baseDow + 7) % 7; if (n === 0) n = 7; date = PC().addDays(base, n); }
    const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/) || null, s = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
    if (m || s) {
      const mon = m ? MONTHS.indexOf(m[1]) + 1 : +s[1], day = m ? +m[2] : +s[2];
      if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) { let y = +base.slice(0, 4); let cand = y + '-' + String(mon).padStart(2, '0') + '-' + String(day).padStart(2, '0'); if (cand < base) cand = (y + 1) + cand.slice(4); date = cand; }
    }
  }
  if (!date) return null;
  const rest = t.replace(/\b\d{1,2}\/\d{1,2}\b/, ' ').replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/, ' ');
  const tm = rest.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\b(?!\s*(?:hours?|mins?|minutes?|people))/);
  let start = '';
  if (tm) {
    let h = +tm[1], mi = +(tm[2] || 0); const ap = tm[3] ? tm[3][0] : '';
    if (h > 23 || mi > 59) return null;
    if (ap === 'p' && h < 12) h += 12; else if (ap === 'a' && h === 12) h = 0; else if (!ap && h >= 1 && h <= 7) h += 12; // "at 3" = 3pm
    start = hm(h * 60 + mi);
  } else if (/\btonight\b/.test(t)) start = '19:00';
  return { date, start };
}

export async function socialCommand(c, ctx) {
  const { store, D, P, now, base } = ctx, L = PC().localNow(now, P.tz);
  const sstore = socialStore();
  const pending = async () => (await getRequests(sstore)).filter((r) => r.status === 'pending' || r.status === 'later').sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const label = (r) => r.guestName + ' - ' + r.activity + (r.date ? ', ' + PC().social('outing', { title: '', date: r.date, start: r.start }, P, now).text.replace(/^Reminder:\s*/, '').replace(/\. Have fun!$/, '').trim() : ', no time yet');
  const pick = async (arg) => {
    const list = await pending(); if (!list.length) return { none: true };
    const saved = ((await store.get('reqList', { type: 'json' })) || []).filter((rid) => list.some((r) => r.id === rid));
    const a = String(arg || '').trim(), num = a.match(/^#?(\d{1,2})\b/);
    if (num && saved[+num[1] - 1]) return { r: list.find((r) => r.id === saved[+num[1] - 1]), rest: a.slice(num[0].length) };
    const byName = list.filter((r) => a && a.toLowerCase().split(/\s+/)[0] && r.guestName.toLowerCase().split(/\s+/)[0] === a.toLowerCase().split(/\s+/)[0]);
    if (byName.length === 1) return { r: byName[0], rest: a.split(/\s+/).slice(1).join(' ') };
    const last = await store.get('lastAlert', { type: 'json' });
    if (!a || !num) { if (list.length === 1) return { r: list[0], rest: a }; if (last && list.some((r) => r.id === last.rid) && (!a || parseWhen(a, base, L.dow))) return { r: list.find((r) => r.id === last.rid), rest: a }; }
    await store.setJSON('reqList', list.slice(0, 6).map((r) => r.id));
    return { many: list.slice(0, 6) };
  };
  const which = (verb, many) => 'Which one? Reply ' + verb + ' and the number:\n' + many.map((r, i) => (i + 1) + ') ' + label(r)).join('\n');

  if (c.cmd === 'requests') {
    const list = await pending(); if (!list.length) return 'No invitation requests waiting.';
    await store.setJSON('reqList', list.slice(0, 6).map((r) => r.id));
    return list.length + ' waiting:\n' + list.slice(0, 6).map((r, i) => (i + 1) + ') ' + label(r)).join('\n') + '\nReply ACCEPT 1, DECLINE 1 or PROPOSE 1 Sun at 3.';
  }
  if (c.cmd === 'next') {
    const t = base, next = (D.c.social || []).filter((r) => (r.status || 'Confirmed') === 'Confirmed' && r.date && r.date >= t).sort((a, b) => (a.date + (a.start || '')) < (b.date + (b.start || '')) ? -1 : 1);
    if (!next.length) return 'No confirmed outings coming up yet.';
    const r = next[0];
    return 'Next outing: ' + PC().social('outing', r, P, now).text.replace(/^Reminder:\s*/, '').replace(/ Have fun!$/, '') + (next[1] ? ' Then: ' + next[1].title + '.' : '');
  }
  if (c.cmd === 'accept' || c.cmd === 'decline' || c.cmd === 'propose') {
    const p = await pick(c.arg);
    if (p.none) return 'No invitation requests are waiting.';
    if (p.many) return which(c.cmd.toUpperCase(), p.many);
    const r = p.r;
    if (c.cmd === 'propose') {
      const w = parseWhen(p.rest || c.arg, base, L.dow);
      if (!w || !w.start) return 'I couldn\'t tell the day and time. Try "PROPOSE ' + r.guestName.split(' ')[0] + ' Sunday at 3pm".';
      if (w.date < base) return 'That date has passed. Try another day.';
      await store.setJSON('pending', { op: 'propose', rid: r.id, name: r.guestName, date: w.date, start: w.start, exp: now.getTime() + 15 * 60e3 });
      return 'Suggest ' + PC().social('outing', { title: '', date: w.date, start: w.start }, P, now).text.replace(/^Reminder:\s*/, '').replace(/\. Have fun!$/, '').trim() + ' to ' + r.guestName + ' instead? They\'ll see it on their invitation page (they don\'t get a text). Reply YES or NO.';
    }
    await store.setJSON('pending', { op: c.cmd, rid: r.id, name: r.guestName, exp: now.getTime() + 15 * 60e3 });
    return (c.cmd === 'accept' ? 'Accept ' : 'Decline ') + label(r) + '? ' + (c.cmd === 'accept' ? (r.date ? 'It goes on your calendar as Confirmed. ' : 'It becomes a plan with no time yet. ') : '') + 'Reply YES or NO.';
  }
  if (c.cmd === 'remind') {
    const a = String(c.arg || '').trim(), low = a.toLowerCase();
    let at;
    const inM = low.match(/\bin\s+(\d{1,3})\s*(h|hr|hrs|hours?|m|mins?|minutes?)\b/);
    if (inM) at = new Date(now.getTime() + (+inM[1]) * (inM[2][0] === 'h' ? 36e5 : 6e4));
    else if (/\btomorrow\b/.test(low)) at = localToDate(PC().addDays(base, 1), P.morning.at || '08:00', P.tz);
    else if (/\btonight\b|\blater\b|^$/.test(low)) { const ev = P.evening.at || '20:00'; at = localToDate(base, ev, P.tz); if (at <= now) at = new Date(now.getTime() + 36e5); }
    else return 'When? Try "REMIND ME TONIGHT", "REMIND ME TOMORROW" or "REMIND ME IN 2 HOURS", plus what about.';
    const about = a.replace(/\b(tonight|tomorrow|later|in\s+\d{1,3}\s*\w+)\b/gi, '').replace(/^\s*(to|about)\s+/i, '').trim();
    const last = await store.get('lastAlert', { type: 'json' }), text = about || (last && last.text) || 'You asked me to remind you.';
    await updateJSON(store, 'later', (l) => [...(l || []), { id: id(), at: at.toISOString(), text }].slice(-20), []);
    const lt = PC().localNow(at, P.tz);
    return 'Okay. I\'ll text you ' + (lt.ymd === base ? 'today' : 'tomorrow') + ' at ' + PC().t12(hm(lt.min)) + (about ? ' about: ' + about.slice(0, 60) : ' with that last alert') + '.';
  }
  return null;
}
// A wall-clock time in your timezone -> the real moment.
function localToDate(ymd, time, tz) {
  const a = ymd.split('-').map(Number), b = String(time).split(':').map(Number), guess = Date.UTC(a[0], a[1] - 1, a[2], b[0], b[1] || 0);
  const L = PC().localNow(new Date(guess), tz), seen = Date.UTC(+L.ymd.slice(0, 4), +L.ymd.slice(5, 7) - 1, +L.ymd.slice(8, 10)) + L.min * 6e4;
  return new Date(guess - (seen - guess));
}

// Runs after your YES. Returns the reply text (success only if the save really happened).
export async function applySocial(p) {
  const sstore = socialStore(), now = new Date().toISOString();
  const r = (await getRequests(sstore)).find((x) => x.id === p.rid);
  if (!r || !['pending', 'later'].includes(r.status)) return 'That request was already handled on the dashboard, so I left it alone.';
  if (p.op === 'decline' || p.op === 'propose') {
    await editRequests(sstore, (list) => list.map((x) => x.id !== p.rid ? x : { ...x, status: p.op === 'decline' ? 'declined' : 'suggested', updatedAt: now,
      reply: p.op === 'propose' ? { message: '', date: p.date, start: p.start, activity: '', at: now } : x.reply, history: [...(x.history || []), { at: now, what: p.op === 'decline' ? 'Declined by text' : 'Suggested another time by text' }] }));
    return p.op === 'decline' ? 'Done. Declined ' + p.name + '\'s request.' : 'Done. ' + p.name + ' will see your suggestion on their invitation page.';
  }
  // accept: make the plan first, then mark the request (the same as tapping Accept on the dashboard)
  const D = await loadDashboard(), av = SS().prefs(((D.settings || {}).social || {}).avail), planId = Math.random().toString(36).slice(2, 10);
  const end = r.start ? hm(Math.min(toMin(r.start) + (av.duration || 120), 1439)) : '';
  const plan = { id: planId, title: r.activity + ' with ' + r.guestName, kind: r.audience === 'family' ? 'Family' : 'Friends', activity: r.activity, status: r.date ? 'Confirmed' : 'Planning', date: r.date || '', start: r.start || '', end, who: r.guestName,
    notes: [r.message && '"' + r.message + '"', r.contact && 'Contact: ' + r.contact, 'Accepted by text from your invitation link'].filter(Boolean).join('\n') };
  const w = await editPart('c_social', (d) => ({ items: [...((d && d.items) || []), plan] }));
  if (!w.ok) return 'Couldn\'t save the plan just now. Nothing changed. Try again in a minute.';
  await editRequests(sstore, (list) => list.map((x) => x.id !== p.rid ? x : { ...x, status: 'accepted', planId, updatedAt: now, history: [...(x.history || []), { at: now, what: 'Accepted by text' }] }));
  return 'Done. ' + plan.title + (r.date ? ' is on your calendar as Confirmed.' : ' is saved. Add a time when you agree on one.');
}
