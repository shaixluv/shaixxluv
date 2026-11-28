// Pocket Assistant: understanding your text replies (no network or storage here, so it can be tested alone).
// Nothing is changed straight from a text: anything that edits a record is turned into a proposal
// that you confirm with YES. Adding a water glass or an Inbox note are new entries, not edits.
const PC = () => globalThis.PocketCompose;

export const HELP_TEXT = 'Commands:\nTODAY / TOMORROW / WEEK - your plans\nDONE <task> - mark done\nADD <note> - save to Inbox\nWATER - log a glass\nSNOOZE - pause texts 3h\nREQUESTS - invites waiting\nACCEPT / DECLINE / PROPOSE Sun at 3\nNEXT OUTING\nREMIND ME TONIGHT\nSTOP - texts off';

export function parseCommand(raw) {
  const text = String(raw || '').trim().replace(/\s+/g, ' ');
  const m = text.match(/^([A-Za-z]+)\b[\s:,-]*(.*)$/s);
  const w = m ? m[1].toUpperCase() : '', arg = m ? m[2].trim() : '';
  // My Social Life replies (natural phrasing welcome)
  let s;
  if (/^(who\b.*\b(request|invit|want)|(any\s+)?(new\s+)?(requests?|invites?|invitations?)\??$|pending\??$)/i.test(text)) return { cmd: 'requests' };
  if (/\bnext\s+(outing|plan|hangout)\b|^(my\s+)?(outings|upcoming plans)\??$/i.test(text)) return { cmd: 'next' };
  if ((s = text.match(/^(accept|approve)\b[\s:,-]*(.*)$/i))) return { cmd: 'accept', arg: s[2].trim() };
  if ((s = text.match(/^(decline|reject|deny)\b[\s:,-]*(.*)$/i))) return { cmd: 'decline', arg: s[2].trim() };
  if ((s = text.match(/^(propose|counter|suggest|reschedule)\b[\s:,-]*(.*)$/i))) return { cmd: 'propose', arg: s[2].trim() };
  if ((s = text.match(/^remind\s+me\b[\s:,-]*(.*)$/i))) return { cmd: 'remind', arg: s[1].trim() };
  if (['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'OPTOUT', 'REVOKE'].includes(w) && !arg) return { cmd: 'stop' };
  if (['START', 'UNSTOP'].includes(w) && !arg) return { cmd: 'start' };
  if (['HELP', 'INFO', 'COMMANDS', '?'].includes(w) || text === '?') return { cmd: 'help' };
  if (['YES', 'Y', 'YEP', 'YEAH', 'CONFIRM', 'OK', 'OKAY', 'SURE'].includes(w) && !arg) return { cmd: 'yes' };
  if (['NO', 'N', 'NOPE', 'NEVERMIND'].includes(w) && !arg) return { cmd: 'no' };
  if (w === 'TODAY' && !arg) return { cmd: 'today' };
  if (w === 'TOMORROW' && !arg) return { cmd: 'tomorrow' };
  if (w === 'WEEK' && !arg) return { cmd: 'week' };
  if (w === 'DONE' || w === 'FINISHED') return { cmd: 'done', arg };
  if (w === 'ADD' || w === 'NOTE' || w === 'REMEMBER') return arg ? { cmd: 'add', arg } : { cmd: 'help' };
  if (w === 'WATER') return { cmd: 'water' };
  if (w === 'SNOOZE') { const h = parseFloat(arg); return { cmd: 'snooze', hours: h > 0 && h <= 24 ? h : 3 }; }
  return { cmd: 'ask', arg: text };
}

const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((x) => x.length > 1 && !['the', 'my', 'a', 'an', 'to', 'for', 'and', 'of', 'on', 'is', 'it', 'i'].includes(x));
const plain = (s) => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E]/g, '').trim();
const col = (D, k) => (D.c && Array.isArray(D.c[k]) ? D.c[k] : []);

// Things that can be marked done: open assignments (due within 2 weeks or overdue), open reminders, today's Top 3.
export function openItems(D, base) {
  const add = PC().addDays, soon = add(base, 14), out = [];
  col(D, 'assignments').forEach((a) => { if (!a.done && (!a.due || a.due <= soon)) out.push({ k: 'assignments', id: a.id, t: a.title, when: a.due }); });
  col(D, 'remPersonal').forEach((r) => { if (!r.done && (!r.date || r.date <= soon)) out.push({ k: 'remPersonal', id: r.id, t: r.text, when: r.date }); });
  const t3 = (D.top3 || {})[base];
  if (t3) (t3.items || []).forEach((x, i) => { if (x && !(t3.done || [])[i]) out.push({ k: 'top3', id: String(i), t: x, when: base }); });
  return out;
}

// Best match for a short description. Returns { item } or { many: [...] } or {}.
export function matchItem(list, arg) {
  const q = words(arg);
  if (!q.length) return list.length === 1 ? { item: list[0] } : list.length ? { many: list.slice(0, 4) } : {};
  const scored = list.map((x) => { const w = words(x.t); const hit = q.filter((t) => w.some((y) => y === t || (t.length > 3 && y.startsWith(t)))).length; return { x, s: hit / q.length }; }).filter((r) => r.s >= 0.5).sort((a, b) => b.s - a.s);
  if (!scored.length) return {};
  if (scored.length > 1 && scored[0].s === scored[1].s) return { many: scored.filter((r) => r.s === scored[0].s).slice(0, 4).map((r) => r.x) };
  return { item: scored[0].x };
}

// Plans that may be moved by text: your own time blocks, reminders and social plans in the next 7 days.
// Repeating events, classes and deadlines are never moved by text.
export function movableItems(D, base, P) {
  const C = PC(), out = [], last = C.addDays(base, 7);
  const okCat = (cat) => { const v = (P.cats || {})[cat === 'work' ? 'school' : cat] || 'all'; return v !== 'off'; };
  col(D, 'events').forEach((e) => {
    if (!e.date || e.date < base || e.date > last || (e.repeat && e.repeat !== 'Does not repeat')) return;
    const cat = e.cat === 'school' ? 'school' : e.cat === 'career' ? 'career' : e.cat === 'gym' ? 'wellness' : 'lifestyle';
    if (!okCat(cat) || (cat === 'wellness' && !P.health)) return;
    out.push({ k: 'events', id: e.id, t: plain(e.title), date: e.date, start: e.start || '', end: e.end || '' });
  });
  col(D, 'remPersonal').forEach((r) => { if (!r.done && r.date && r.date >= base && r.date <= last) out.push({ k: 'remPersonal', id: r.id, t: plain(r.text), date: r.date, start: '' }); });
  col(D, 'social').forEach((r) => { if (r.date && r.date >= base && r.date <= last && !['Cancelled', 'Completed'].includes(r.status) && okCat('lifestyle')) out.push({ k: 'social', id: r.id, t: plain(r.title), date: r.date, start: r.start || '', end: r.end || '' }); });
  return out;
}

const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isHm = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));

// Check a "move" proposal from Gemini against the real list. Returns a safe proposal or null.
export function checkMove(list, p, base) {
  if (!p || p.action !== 'move') return null;
  const it = list.find((x) => x.id === p.id);
  if (!it || !isYmd(p.date) || p.date < base) return null;
  const start = p.start == null || p.start === '' ? it.start : p.start;
  if (start && !isHm(start)) return null;
  if (p.date === it.date && start === it.start) return null;
  let end = it.end || '';
  if (end && it.start && start) { const len = toM(end) - toM(it.start); end = len > 0 ? fromM(toM(start) + len) : ''; }
  return { k: it.k, id: it.id, t: it.t, from: { date: it.date, start: it.start }, to: { date: p.date, start, end } };
}
const toM = (t) => { const a = t.split(':'); return +a[0] * 60 + +a[1]; };
const fromM = (m) => { m = Math.min(m, 23 * 60 + 59); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

export function describeWhen(ymd, start, base) {
  const C = PC(), DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)));
  const n = Math.round((d - new Date(Date.UTC(+base.slice(0, 4), +base.slice(5, 7) - 1, +base.slice(8, 10)))) / 864e5);
  const day = n === 0 ? 'today' : n === 1 ? 'tomorrow' : DOW[d.getUTCDay()] + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate();
  return day + (start ? ' at ' + C.t12(start) : '');
}

// The instructions and data Gemini gets for a free-form text. Only titles, dates and times of plans
// you could move, never notes, money, health or contact details.
export function askPrompt(list, base, msg) {
  return {
    system: 'You help Shai reschedule plans by text. Today is ' + base + '. You may ONLY use the plans listed below. ' +
      'If the message asks to move one of them, answer {"action":"move","id":"<id from the list>","date":"YYYY-MM-DD","start":"HH:MM or empty to keep the time"}. ' +
      'If it asks a question the list can answer, answer {"action":"reply","text":"<under 240 characters, plain text>"}. ' +
      'If you are not sure which plan is meant, or it is anything else, answer {"action":"unknown"}. Never invent plans, times or facts. Reply with JSON only.\n' +
      'Plans (id | title | date | start):\n' + list.map((x) => [x.id, x.t, x.date, x.start || '-'].join(' | ')).join('\n'),
    user: plain(msg).slice(0, 300),
  };
}
