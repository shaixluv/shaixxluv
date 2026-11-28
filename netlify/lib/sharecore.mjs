// Shared plan pages (My Social Life, Phase 3): the rules for who may do what, in one place.
// No storage or network here, so it can be tested on its own. Both the public page (guests) and your
// dashboard (owner) change a shared plan only through applyOp(), which checks permissions.
//
// Guests ("participants") may: RSVP, vote, add poll options (if allowed), comment, add/tick checklist items,
// suggest dates/activities/places/changes, and enter their free times. Only you may edit plan details,
// create/close polls, remove people or comments, and finalize. Nothing is ever finalized by a vote.

export const VOTES = ['yes', 'maybe', 'no'];
export const RSVPS = ['yes', 'maybe', 'no'];
export const POLL_KINDS = ['date', 'time', 'place', 'activity', 'budget', 'other'];
export const LIMITS = { participants: 30, polls: 12, options: 20, comments: 300, checklist: 60, suggestions: 100, ranges: 40 };
const PLAN_FIELDS = ['title', 'activity', 'date', 'start', 'end', 'place', 'placeLink', 'budget', 'transport', 'about', 'status'];

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const cleanText = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);
const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isHm = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
const toMin = (t) => { const a = String(t).split(':'); return +a[0] * 60 + +a[1]; };

export function newShare(id, token, plan, now) {
  const s = { id, token, planId: plan.id, createdAt: now, updatedAt: now, allowJoin: true, allowOptions: true, rsvpBy: '', revoked: false,
    participants: [], polls: [], checklist: [], comments: [], suggestions: [], free: {}, plan: {} };
  for (const k of PLAN_FIELDS) s.plan[k] = k === 'placeLink' ? (/^https:\/\/[^\s"<>]{3,480}$/.test(plan[k] || '') ? plan[k] : '') : clean(plan[k], k === 'about' ? 600 : 120);
  return s;
}
export const deadlinePassed = (s, today) => !!(s.rsvpBy && today > s.rsvpBy);
const err = (msg, code = 400) => { const e = new Error(msg); e.code = code; throw e; };

/* actor: { owner:true } or { pid } (a participant). ids: a function that makes new ids.
   Changes `s` in place and returns a short description of what happened (for the activity log). */
export function applyOp(s, actor, op, a, ctx) {
  a = a || {};
  const { now, today, newId, newKey } = ctx;
  const me = actor.owner ? null : s.participants.find((p) => p.id === actor.pid && !p.removed);
  if (!actor.owner && !me) err('You’re not part of this plan anymore.', 403);
  const who = actor.owner ? 'owner' : me.id;
  const ownerOnly = () => { if (!actor.owner) err('Only the organizer can do that.', 403); };
  const open = () => { if (!actor.owner && deadlinePassed(s, today)) err('The RSVP deadline has passed. Ask the organizer if something changed.', 409); };
  const poll = () => { const p = s.polls.find((x) => x.id === a.poll); if (!p) err('That poll was removed.', 404); return p; };
  s.updatedAt = now;

  switch (op) {
    /* ---- owner only ---- */
    case 'update': {
      ownerOnly();
      for (const k of PLAN_FIELDS) if (a[k] !== undefined) s.plan[k] = k === 'date' ? (isYmd(a[k]) ? a[k] : '') : (k === 'start' || k === 'end') ? (isHm(a[k]) ? a[k] : '') : k === 'placeLink' ? (/^https:\/\/[^\s"<>]{3,480}$/.test(a[k] || '') ? a[k] : '') : clean(a[k], k === 'about' ? 600 : 120);
      if (a.allowJoin !== undefined) s.allowJoin = !!a.allowJoin;
      if (a.allowOptions !== undefined) s.allowOptions = !!a.allowOptions;
      if (a.rsvpBy !== undefined) s.rsvpBy = isYmd(a.rsvpBy) ? a.rsvpBy : '';
      return 'Plan details updated';
    }
    case 'invite': { // a personal link for one named person
      ownerOnly();
      const name = clean(a.name, 40); if (!name) err('Add their name.');
      if (s.participants.filter((p) => !p.removed).length >= LIMITS.participants) err('This plan has 30 people already.');
      const p = { id: newId('p'), key: newKey(), name, rsvp: '', invited: true, joinedAt: '' , at: now };
      s.participants.push(p); return 'Invited ' + name;
    }
    case 'remove': { ownerOnly(); const p = s.participants.find((x) => x.id === a.pid); if (p) { p.removed = true; p.key = ''; } return 'Removed ' + (p ? p.name : 'someone'); }
    case 'poll': {
      ownerOnly();
      if (s.polls.length >= LIMITS.polls) err('That’s a lot of polls. Remove one first.');
      const kind = POLL_KINDS.includes(a.kind) ? a.kind : 'other', q = clean(a.q, 120) || { date: 'Which day works?', time: 'What time?', place: 'Where should we go?', activity: 'What should we do?', budget: 'What budget feels right?', other: 'Quick question' }[kind];
      const p = { id: newId('q'), kind, q, options: [], votes: {}, closed: false, at: now };
      (a.options || []).slice(0, LIMITS.options).forEach((o) => addOption(p, o, 'owner', newId));
      s.polls.push(p); return 'Started a poll: ' + q;
    }
    case 'closePoll': { ownerOnly(); const p = poll(); p.closed = a.closed !== false; return (p.closed ? 'Closed' : 'Reopened') + ' the poll'; }
    case 'deletePoll': { ownerOnly(); s.polls = s.polls.filter((x) => x.id !== a.poll); return 'Removed a poll'; }
    case 'deleteComment': { ownerOnly(); s.comments = s.comments.filter((c) => c.id !== a.id); return 'Removed a comment'; }
    case 'suggestion': { ownerOnly(); const x = s.suggestions.find((y) => y.id === a.id); if (!x) err('That suggestion is gone.', 404); x.status = a.status === 'added' ? 'added' : 'dismissed'; return 'Handled a suggestion'; }
    case 'deleteCheck': { ownerOnly(); s.checklist = s.checklist.filter((c) => c.id !== a.id); return 'Removed a checklist item'; }
    case 'memory': { // only when you choose to share a memory; null takes it back down
      ownerOnly();
      const m = a.memory;
      s.plan.memory = m ? { moment: cleanText(m.moment, 600), photos: (Array.isArray(m.photos) ? m.photos : []).filter((u) => typeof u === 'string' && u.length < 700000 && (/^\/(api|img|f)\//.test(u) || /^https:\/\//.test(u) || /^data:image\/(jpeg|png|webp);base64,/.test(u))).slice(0, 3) } : null;
      return m ? 'Shared a memory' : 'Took the memory down';
    }

    /* ---- anyone in the plan ---- */
    case 'rsvp': { if (actor.owner) err('That’s for guests.'); open(); if (!RSVPS.includes(a.rsvp)) err('Pick Going, Maybe or Can’t make it.'); me.rsvp = a.rsvp; me.rsvpAt = now; return me.name + ' replied: ' + { yes: 'going', maybe: 'maybe', no: 'can’t make it' }[a.rsvp]; }
    case 'vote': {
      if (actor.owner) err('Votes are for guests. You decide by finalizing.'); open();
      const p = poll(); if (p.closed) err('This poll is closed.', 409);
      const o = p.options.find((x) => x.id === a.option); if (!o) err('That option was removed.', 404);
      p.votes[who] = p.votes[who] || {};
      if (a.vote === '' || a.vote == null) delete p.votes[who][o.id]; else if (VOTES.includes(a.vote)) p.votes[who][o.id] = a.vote; else err('Pick Available, Maybe or Unavailable.');
      return me.name + ' voted';
    }
    case 'addOption': {
      const p = poll(); if (p.closed) err('This poll is closed.', 409);
      if (!actor.owner) { open(); if (!s.allowOptions) err('The organizer turned off new options.', 403); }
      if (p.options.length >= LIMITS.options) err('This poll is full.');
      addOption(p, a, who, newId); return 'Added an option';
    }
    case 'comment': {
      const text = cleanText(a.text, 800); if (!text) err('Write something first.');
      if (s.comments.length >= LIMITS.comments) s.comments.shift();
      s.comments.push({ id: newId('c'), by: who, text, at: now }); return 'Commented';
    }
    case 'check': {
      if (a.id) { const c = s.checklist.find((x) => x.id === a.id); if (!c) err('That item is gone.', 404); c.done = !!a.done; c.doneBy = c.done ? who : ''; return (c.done ? 'Checked off ' : 'Unchecked ') + c.text; }
      const text = clean(a.text, 120); if (!text) err('Write the item first.');
      if (s.checklist.length >= LIMITS.checklist) err('The checklist is full.');
      s.checklist.push({ id: newId('k'), text, done: false, by: who, assignee: clean(a.assignee, 40), at: now }); return 'Added to the checklist: ' + text;
    }
    case 'suggest': {
      if (actor.owner) err('Make the change directly.'); open();
      const kind = ['date', 'activity', 'place', 'change'].includes(a.kind) ? a.kind : 'change';
      const text = cleanText(a.text, 400), date = isYmd(a.date) ? a.date : '', start = isHm(a.start) ? a.start : '';
      if (!text && !date) err('Add your suggestion.');
      if (s.suggestions.length >= LIMITS.suggestions) s.suggestions.shift();
      s.suggestions.push({ id: newId('g'), by: who, kind, text, date, start, status: 'open', at: now }); return me.name + ' suggested a ' + kind;
    }
    case 'free': { // replace my free-time ranges: [{date, from, to}]
      if (actor.owner) err('Your availability comes from your settings.'); open();
      const list = (Array.isArray(a.ranges) ? a.ranges : []).slice(0, LIMITS.ranges).filter((r) => isYmd(r.date) && isHm(r.from) && isHm(r.to) && toMin(r.to) > toMin(r.from) && r.date >= today)
        .map((r) => ({ date: r.date, from: r.from, to: r.to }));
      s.free[who] = { ranges: list, at: now }; return me.name + ' shared their free time';
    }
    default: err('Not supported.');
  }
}
function addOption(p, o, by, newId) {
  o = o || {};
  const date = isYmd(o.date) ? o.date : '', start = isHm(o.start) ? o.start : '', label = clean(o.label, 80);
  if (p.kind === 'date' && !date) err('Pick a date for this option.');
  if (p.kind === 'time' && !start) err('Pick a time for this option.');
  if (p.kind !== 'date' && p.kind !== 'time' && !label) err('Write the option first.');
  const dupe = p.options.some((x) => x.date === date && x.start === start && x.label.toLowerCase() === label.toLowerCase());
  if (dupe) err('That option is already there.');
  p.options.push({ id: newId('o'), label, date, start, by });
}

// Poll results: per option, who said what (names only).
export function tally(s, p) {
  const names = Object.fromEntries(s.participants.map((x) => [x.id, x.name]));
  return p.options.map((o) => {
    const r = { yes: [], maybe: [], no: [] };
    for (const [pid, v] of Object.entries(p.votes || {})) if (v[o.id] && names[pid] && !(s.participants.find((x) => x.id === pid) || {}).removed) r[v[o.id]].push(names[pid]);
    return { ...o, yes: r.yes, maybe: r.maybe, no: r.no, score: r.yes.length * 2 + r.maybe.length };
  });
}

/* Find our free time: your open start times (already computed from your rules, never your calendar)
   against everyone's entered ranges. Returns the best options, or an honest reason there are none. */
export function matchTimes(ownerDays, s, duration) {
  const people = s.participants.filter((p) => !p.removed && s.free[p.id] && s.free[p.id].ranges.length);
  if (!people.length) return { options: [], reason: 'nobody' };
  if (!ownerDays.length) return { options: [], reason: 'owner' };
  const out = [];
  for (const d of ownerDays) for (const t of d.times) {
    const a = toMin(t), b = a + duration;
    const ok = people.filter((p) => s.free[p.id].ranges.some((r) => r.date === d.date && toMin(r.from) <= a && toMin(r.to) >= b));
    if (ok.length) out.push({ date: d.date, start: t, n: ok.length, names: ok.map((p) => p.name) });
  }
  if (!out.length) return { options: [], reason: 'none', people: people.length };
  const best = Math.max(...out.map((o) => o.n));
  // Keep the best-covered times; skip times within 90 minutes of an earlier kept time on the same day, so the list is varied.
  const kept = [];
  out.filter((o) => o.n === best).concat(out.filter((o) => o.n < best).sort((x, y) => y.n - x.n)).forEach((o) => {
    if (kept.length >= 8) return;
    if (kept.some((k) => k.date === o.date && Math.abs(toMin(k.start) - toMin(o.start)) < 90)) return;
    kept.push(o);
  });
  kept.sort((x, y) => y.n - x.n || (x.date + x.start < y.date + y.start ? -1 : 1));
  return { options: kept, reason: '', people: people.length, everyone: best === people.length };
}

// What a guest sees: names and RSVPs (no keys), polls with names, the thread, checklist, suggestions, free-time results.
export function guestShare(s, pid, extra) {
  const live = s.participants.filter((p) => !p.removed), names = Object.fromEntries(s.participants.map((p) => [p.id, p.name]));
  const nm = (id) => (id === 'owner' ? extra.ownerName : names[id] || 'Someone');
  return {
    plan: s.plan, ownerName: extra.ownerName, rsvpBy: s.rsvpBy, closedForGuests: deadlinePassed(s, extra.today), allowOptions: s.allowOptions,
    me: pid ? (() => { const p = live.find((x) => x.id === pid); return p ? { id: p.id, name: p.name, rsvp: p.rsvp, free: (s.free[p.id] || {}).ranges || [] } : null; })() : null,
    people: live.map((p) => ({ id: p.id, name: p.name, rsvp: p.rsvp, sharedFree: !!(s.free[p.id] && s.free[p.id].ranges.length) })),
    polls: s.polls.map((p) => ({ id: p.id, kind: p.kind, q: p.q, closed: p.closed, mine: (p.votes || {})[pid] || {}, options: tally(s, p).map((o) => ({ ...o, by: undefined })) })),
    checklist: s.checklist.map((c) => ({ id: c.id, text: c.text, done: c.done, assignee: c.assignee, by: nm(c.by) })),
    comments: s.comments.map((c) => ({ id: c.id, by: nm(c.by), mine: c.by === pid, owner: c.by === 'owner', text: c.text, at: c.at })),
    suggestions: s.suggestions.filter((g) => g.status === 'open').map((g) => ({ id: g.id, by: nm(g.by), kind: g.kind, text: g.text, date: g.date, start: g.start, at: g.at })),
    match: extra.match, tz: extra.tz, duration: extra.duration,
  };
}
