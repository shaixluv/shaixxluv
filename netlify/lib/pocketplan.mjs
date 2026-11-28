// Pocket Assistant scheduling rules (no network or storage here, so they can be tested on their own).
// The scheduler runs every 15 minutes. A text is "due" when its chosen time passed less than 45 minutes
// ago (so one late or missed run still catches it), it hasn't been sent today, it isn't quiet hours,
// texts aren't snoozed, and today's limit hasn't been reached.

export const toMin = (t) => { const a = String(t || '').split(':'); return (+a[0] || 0) * 60 + (+a[1] || 0); };
const WINDOW = 45;

// True when `min` (minutes after midnight) falls inside quiet hours. Handles ranges past midnight.
export function inQuiet(min, q) {
  if (!q || !q.from || !q.to) return false;
  const a = toMin(q.from), b = toMin(q.to);
  if (a === b) return false;
  return a < b ? min >= a && min < b : min >= a || min < b;
}

// Water reminder times for a day: every N hours after quiet hours end, until quiet hours start.
export function waterSlots(P) {
  const every = Math.max(1, Math.min(8, +P.water.every || 3)) * 60;
  const start = P.quiet && P.quiet.to ? toMin(P.quiet.to) : 8 * 60;
  const out = [];
  for (let m = start + every; m < 24 * 60; m += every) { if (inQuiet(m, P.quiet)) break; out.push(m); }
  return out;
}

// Which texts should go out right now. P = PocketCompose.prefs(...), L = PocketCompose.localNow(...).
// sentToday: list of keys already claimed today. Returns { send: [{kind, key}], skipped: [{kind, why}] }.
export function dueNow(P, L, sentToday, opts = {}) {
  const send = [], skipped = [];
  const cand = [];
  const at = (kind, time, extra = '') => { const m = toMin(time); if (L.min >= m && L.min < m + WINDOW) cand.push({ kind, key: kind + extra, at: m }); };
  if (P.morning.on) at('morning', P.morning.at);
  if (P.deadlines.on) at('deadlines', P.deadlines.at);
  if (P.evening.on) at('evening', P.evening.at);
  if (P.weekly.on && L.dow === +P.weekly.day) at('weekly', P.weekly.at);
  if (P.water.on) waterSlots(P).forEach((m, i) => { if (L.min >= m && L.min < m + WINDOW) cand.push({ kind: 'water', key: 'water-' + i, at: m }); });
  let count = sentToday.length;
  const max = Math.max(1, +P.maxDay || 6);
  for (const c of cand) {
    if (sentToday.includes(c.key)) continue;
    if (inQuiet(L.min, P.quiet)) { skipped.push({ kind: c.kind, why: 'quiet hours' }); continue; }
    if (opts.snoozedUntil && opts.now && opts.now < opts.snoozedUntil) { skipped.push({ kind: c.kind, why: 'snoozed' }); continue; }
    if (count >= max) { skipped.push({ kind: c.kind, why: 'daily limit' }); continue; }
    send.push(c); count++;
  }
  return { send, skipped };
}

// Scheduled times that fall inside quiet hours (they would never send). Used to warn in Settings.
export function quietClashes(P) {
  const out = [];
  [['morning', 'Morning briefing'], ['deadlines', 'Deadline alerts'], ['evening', 'Evening check-in'], ['weekly', 'Weekly reset']].forEach(([k, l]) => {
    if (P[k] && P[k].on && inQuiet(toMin(P[k].at), P.quiet)) out.push(l);
  });
  return out;
}
