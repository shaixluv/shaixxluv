// Pocket Assistant: the parts that read your saved dashboard, send texts and save changes.
// Used by the scheduler (pocket-tick) and by the reply handler (/api/pocket/inbound).
import { randomBytes } from 'node:crypto';
import '../../public/pocket-compose.js';
import { secrets, geminiConfig } from './auth.mjs';
import { stateStore, readAll, readPart, writePart } from './state.mjs';
import { twilioReady, maskPhone, sendSms } from './twilio.mjs';
import { smsStore, logMessage, updateJSON } from './smslog.mjs';
import { dueNow } from './pocketplan.mjs';
import { HELP_TEXT, parseCommand, openItems, matchItem, movableItems, checkMove, describeWhen, askPrompt } from './pocketbrain.mjs';

const PC = () => globalThis.PocketCompose;
const siteUrl = () => (process.env.URL || '').replace(/\/$/, '');
export const statusUrlFor = () => (siteUrl() ? siteUrl() + '/api/pocket/status' : undefined);

export async function pocketSecret() { try { return (await secrets().get('pocket', { type: 'json' })) || {}; } catch { return {}; } }

// Rebuild the dashboard from its saved sections, the same way the page does.
export async function loadDashboard() {
  const { parts } = await readAll(stateStore());
  const D = { c: {} };
  for (const [name, body] of Object.entries(parts)) {
    if (name.startsWith('c_')) D.c[name.slice(2)] = Array.isArray(body && body.items) ? body.items : [];
    else if (body && typeof body === 'object') Object.assign(D, body);
  }
  D.settings = D.settings || {};
  return D;
}

// Change one saved section safely: re-read and retry if the page saved at the same moment.
export async function editPart(name, fn) {
  const store = stateStore();
  for (let i = 0; i < 5; i++) {
    const { data, rev } = await readPart(store, name);
    const next = fn(data ? JSON.parse(JSON.stringify(data)) : null);
    if (next === false) return { ok: false, reason: 'missing' };
    const res = await writePart(store, name, JSON.stringify(next), rev);
    if (res.ok) return { ok: true };
  }
  return { ok: false, reason: 'busy' };
}
const id = () => 'p' + Date.now().toString(36) + randomBytes(3).toString('hex');

// Who may receive texts right now (all must be true).
export function canText(sec, D) {
  const pk = (D.settings && D.settings.pocket) || {};
  if (!twilioReady()) return 'Twilio not connected';
  if (!sec.phone || !sec.verifiedAt) return 'phone not verified';
  if (sec.optedOut) return 'you replied STOP';
  if (!pk.consentAt) return 'consent not given';
  if (!pk.on) return 'texts switched off';
  return '';
}

export const sendText = (store, sec, kind, text) => send(store, sec, kind, text);
async function send(store, sec, kind, text) {
  const sent = await sendSms(sec.phone, text, { statusUrl: statusUrlFor() });
  await logMessage(store, { sid: sent.sid, dir: 'out', kind, text, to: maskPhone(sec.phone), status: sent.ok ? sent.status : 'failed', error: sent.ok ? '' : sent.error });
  if (!sent.ok && sent.code === 21610) await secrets().setJSON('pocket', { ...sec, optedOut: true });
  return sent;
}

/* ---------- Step 4: scheduled texts ---------- */
export async function runTick(now = new Date()) {
  const store = smsStore(), sec = await pocketSecret(), D = await loadDashboard();
  const why = canText(sec, D);
  if (why) return { sent: [], skipped: [], idle: why };
  const P = PC().prefs(D.settings.pocket), L = PC().localNow(now, P.tz);
  const { blobs } = await store.list({ prefix: 'sent/' + L.ymd + '/' });
  const sentToday = blobs.map((b) => b.key.split('/').pop());
  const snooze = (await store.get('snooze', { type: 'json' })) || {};
  const plan = dueNow(P, L, sentToday, { now: now.toISOString(), snoozedUntil: snooze.until });
  const done = [];
  for (const c of plan.send) {
    // Claim the slot first, so two overlapping runs can never send the same text twice.
    const claim = await store.set('sent/' + L.ymd + '/' + c.key, now.toISOString(), { onlyIfNew: true });
    if (claim && claim.modified === false) continue;
    const text = c.kind === 'water' ? waterText(D, L.ymd) : PC().build(c.kind, D, P, now).text;
    if (!text) { plan.skipped.push({ kind: c.kind, why: 'nothing to send' }); continue; } // e.g. no deadlines: no text
    const r = await send(store, sec, c.kind, text);
    done.push({ kind: c.kind, ok: r.ok, error: r.ok ? '' : r.error });
  }
  // My Social Life: outing reminders, birthdays, RSVP deadlines, shared-plan digests, "remind me" texts, held-back alerts.
  let social = [];
  try { social = await (await import('./pocketsocial.mjs')).socialTick(store, sec, D, P, now); } catch (e) { plan.skipped.push({ kind: 'social', why: 'error: ' + String(e.message || e).slice(0, 80) }); }
  for (const x of social) if (x.sent !== undefined) done.push({ kind: x.key.split('-')[0], ok: x.sent, error: x.error || '' });
  return { sent: done, skipped: plan.skipped, queued: social.filter((x) => x.queued).length, local: L.ymd + ' ' + String(Math.floor(L.min / 60)).padStart(2, '0') + ':' + String(L.min % 60).padStart(2, '0') };
}
function waterText(D, ymd) {
  const glasses = Number((D.water || {})[ymd]) || 0, goal = Number(D.settings.waterGoal) || 0;
  return 'Water check: ' + (glasses ? glasses + (goal ? ' of ' + goal : '') + ' glasses so far today.' : 'nothing logged yet today.') + ' Reply WATER to log a glass.';
}

/* ---------- Step 5: replies ---------- */
// Returns the text to send back (or '' for none). Never changes a record without a YES.
export async function handleInbound(body) {
  const store = smsStore(), sec = await pocketSecret(), D = await loadDashboard();
  const P = PC().prefs(D.settings.pocket), now = new Date(), base = PC().localNow(now, P.tz).ymd;
  const c = parseCommand(body);
  await logMessage(store, { dir: 'in', kind: c.cmd, text: String(body || '').slice(0, 320), status: 'received' });

  if (c.cmd === 'stop') { await secrets().setJSON('pocket', { ...sec, optedOut: true }); return ''; } // Twilio sends its own STOP confirmation
  if (c.cmd === 'start') { await secrets().setJSON('pocket', { ...sec, optedOut: false }); return 'Texts are back on. Reply HELP for commands.'; }
  if (c.cmd === 'help') return HELP_TEXT;
  if (c.cmd === 'today' || c.cmd === 'tomorrow') return PC().build(c.cmd, D, P, now).text;
  if (c.cmd === 'week') return PC().build('weekly', D, P, now).text;
  if (['requests', 'next', 'accept', 'decline', 'propose', 'remind'].includes(c.cmd)) {
    const out = await (await import('./pocketsocial.mjs')).socialCommand(c, { store, D, P, now, base });
    if (out) return out;
  }

  if (c.cmd === 'snooze') {
    const until = new Date(now.getTime() + c.hours * 36e5).toISOString();
    await store.setJSON('snooze', { until });
    return 'Snoozed. No scheduled texts for ' + c.hours + ' hour' + (c.hours === 1 ? '' : 's') + '. Replies still work.';
  }
  if (c.cmd === 'no') { await store.delete('pending'); return 'Okay, nothing changed.'; }
  if (c.cmd === 'yes') return applyPending(store, base);

  if (c.cmd === 'add') {
    const r = await editPart('c_inbox', (d) => ({ items: [{ id: id(), text: c.arg.slice(0, 500), src: 'Text message', date: base }, ...((d && d.items) || [])] }));
    return r.ok ? 'Saved to your Inbox: "' + c.arg.slice(0, 80) + '"' : 'Couldn\'t save that just now. Try again in a minute.';
  }
  if (c.cmd === 'water') {
    const w = (D.settings && D.settings.water) || {}, unit = w.unit || 'fl oz';
    const amount = unit === 'mL' ? 250 : unit === 'L' ? 0.25 : unit === 'gal' ? 0.0625 : 8;
    const t = PC().localNow(now, P.tz), time = String(Math.floor(t.min / 60)).padStart(2, '0') + ':' + String(t.min % 60).padStart(2, '0');
    const r = await editPart('c_waterLog', (d) => ({ items: [...((d && d.items) || []), { id: id(), date: base, time, amount, unit, note: 'By text' }] }));
    if (!r.ok) return 'Couldn\'t log that just now. Try again in a minute.';
    const cnt = ((D.c.waterLog || []).filter((e) => e.date === base).length) + 1;
    return 'Logged a glass of water. That\'s ' + cnt + ' log' + (cnt === 1 ? '' : 's') + ' today.';
  }
  if (c.cmd === 'done') {
    const m = matchItem(openItems(D, base), c.arg);
    if (m.many) return 'Which one? Reply DONE with a few more words:\n' + m.many.map((x) => '- ' + x.t).join('\n');
    if (!m.item) return c.arg ? 'I couldn\'t find an open task matching "' + c.arg.slice(0, 60) + '". Reply TODAY to see your list.' : 'Reply DONE plus the task, like "DONE lab report".';
    await store.setJSON('pending', { op: 'done', k: m.item.k, id: m.item.id, t: m.item.t, day: base, exp: now.getTime() + 15 * 60e3 });
    return 'Mark "' + m.item.t + '" as done? Reply YES to confirm or NO.';
  }

  // Anything else: ask Gemini, but only to propose a move (confirmed by YES) or answer from your plan list.
  const g = await geminiConfig();
  if (!g.key) return 'I didn\'t understand that. Reply HELP for commands. (Free-form requests need Gemini connected in Settings.)';
  const count = await bumpDaily(store, 'ai-' + base);
  if (count > 30) return 'That\'s the limit for free-form requests today. Commands still work: reply HELP.';
  const list = movableItems(D, base, P), pr = askPrompt(list, base, c.arg);
  let out = null;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${g.model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': g.key }, signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: pr.system }] }, contents: [{ role: 'user', parts: [{ text: pr.user }] }], generationConfig: { temperature: 0, maxOutputTokens: 300, responseMimeType: 'application/json' } }),
    });
    const j = await r.json();
    out = JSON.parse(((j.candidates || [])[0] || {}).content.parts.map((x) => x.text).join(''));
  } catch { return 'I couldn\'t work that out just now. Try again, or reply HELP for commands.'; }
  if (out && out.action === 'reply' && out.text) return String(out.text).replace(/[^\x20-\x7E\n]/g, '').slice(0, 300);
  const mv = checkMove(list, out, base);
  if (!mv) return 'I\'m not sure which plan you mean. Try "move <plan> to <day> at <time>", or reply TODAY.';
  await store.setJSON('pending', { op: 'move', ...mv, exp: now.getTime() + 15 * 60e3 });
  return 'Move "' + mv.t + '" from ' + describeWhen(mv.from.date, mv.from.start, base) + ' to ' + describeWhen(mv.to.date, mv.to.start, base) + '? Reply YES to confirm or NO.';
}

async function bumpDaily(store, key) { const n = await updateJSON(store, 'count/' + key, (v) => (v || 0) + 1, 0); return n; }

async function applyPending(store, base) {
  const p = await store.get('pending', { type: 'json' });
  if (!p || !p.op || Date.now() > p.exp) { await store.delete('pending'); return 'There\'s nothing waiting for a yes. Reply HELP for commands.'; }
  await store.delete('pending');
  if (['accept', 'decline', 'propose'].includes(p.op)) return (await import('./pocketsocial.mjs')).applySocial(p);
  let r;
  if (p.op === 'done' && p.k === 'top3') {
    r = await editPart('daily', (d) => { if (!d || !d.top3 || !d.top3[p.day]) return false; const t = d.top3[p.day]; t.done = t.done || []; t.done[+p.id] = true; return d; });
  } else if (p.op === 'done') {
    r = await editPart('c_' + p.k, (d) => { const it = d && (d.items || []).find((x) => x.id === p.id); if (!it) return false; it.done = true; it.doneAt = new Date().toISOString(); return d; });
  } else if (p.op === 'move') {
    const f = p.k === 'remPersonal' ? { date: 'date' } : { date: 'date', start: 'start', end: 'end' };
    r = await editPart('c_' + p.k, (d) => {
      const it = d && (d.items || []).find((x) => x.id === p.id); if (!it) return false;
      if (it.date !== p.from.date || (f.start && (it.start || '') !== (p.from.start || ''))) return false; // it changed since: don't overwrite
      it.date = p.to.date; if (f.start) { it.start = p.to.start || ''; if (it.end || p.to.end) it.end = p.to.end || ''; }
      return d;
    });
  }
  if (!r || !r.ok) return r && r.reason === 'missing' ? 'That changed on your dashboard since I asked, so I left it alone.' : 'Couldn\'t save that just now. Nothing changed. Try again in a minute.';
  return p.op === 'move' ? 'Done. "' + p.t + '" is now ' + describeWhen(p.to.date, p.to.start, base) + '.' : 'Done. Marked "' + p.t + '" complete.';
}
