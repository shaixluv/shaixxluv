/* Shai's Life - Pocket Assistant message writer.
   One source for every text: the Settings preview uses it in the browser, and the server
   (Netlify functions) imports the same file to write the real messages.
   It only reads saved dashboard records. It never invents events, and it hides money amounts
   and health details unless they're switched on. Plain characters only (no emoji or curly
   quotes), so each text costs as little as possible. */
(function (root) {
  'use strict';
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DEFAULTS = {
    on: false, tz: '',
    morning: { on: true, at: '07:30' }, deadlines: { on: true, at: '12:00', ahead: 1 },
    evening: { on: false, at: '20:30' }, weekly: { on: false, day: 0, at: '18:00' },
    water: { on: false, every: 3 },
    cats: { school: 'all', academy: 'all', career: 'all', wellness: 'all', finance: 'all', lifestyle: 'all', mindset: 'off' },
    quiet: { from: '22:00', to: '08:00' }, maxDay: 6, money: false, health: false, maxLen: 459,
    // My Social Life texts. activity: 'off' | '3h' | 'daily'; outing: hours before (0 = off); bdays: 'off' | 'day' | 'week' | 'both'
    social: { invites: true, activity: '3h', outing: 2, rsvp: true, bdays: 'week' }
  };
  function prefs(p) {
    p = p || {}; var o = {};
    for (var k in DEFAULTS) o[k] = (DEFAULTS[k] && typeof DEFAULTS[k] === 'object') ? Object.assign({}, DEFAULTS[k], p[k] || {}) : (p[k] !== undefined ? p[k] : DEFAULTS[k]);
    return o;
  }
  var z = function (n) { return (n < 10 ? '0' : '') + n; };
  var num = function (v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; };
  var toMin = function (t) { var a = String(t || '').split(':'); return (+a[0] || 0) * 60 + (+a[1] || 0); };
  var isYmd = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); };
  function ymdToDate(s) { var a = s.split('-'); return new Date(Date.UTC(+a[0], +a[1] - 1, +a[2])); }
  function dateToYmd(d) { return d.getUTCFullYear() + '-' + z(d.getUTCMonth() + 1) + '-' + z(d.getUTCDate()); }
  function addDays(ymd, n) { var d = ymdToDate(ymd); d.setUTCDate(d.getUTCDate() + n); return dateToYmd(d); }
  function dow(ymd) { return ymdToDate(ymd).getUTCDay(); }
  function daysBetween(a, b) { return Math.round((ymdToDate(b) - ymdToDate(a)) / 864e5); }
  // "Now" in the person's own timezone: date, minutes after midnight, weekday.
  function localNow(now, tz) {
    var f;
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch (e) { f = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    var p = {}; f.formatToParts(now || new Date()).forEach(function (x) { p[x.type] = x.value; });
    var ymd = p.year + '-' + p.month + '-' + p.day;
    return { ymd: ymd, min: (+p.hour % 24) * 60 + (+p.minute), dow: dow(ymd) };
  }
  function t12(t) { if (!t) return ''; var m = toMin(t), h = Math.floor(m / 60), mi = m % 60, ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + (mi ? ':' + z(mi) : '') + ap; }
  function dayName(ymd, base) { var n = daysBetween(base, ymd); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 && n > 0 ? DOW[dow(ymd)] : MON[ymdToDate(ymd).getUTCMonth()] + ' ' + ymdToDate(ymd).getUTCDate(); }
  function plain(s) { return String(s == null ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7E\n]/g, '').replace(/\s+/g, ' ').trim(); }
  function money(n) { return '$' + num(n).toFixed(num(n) % 1 ? 2 : 0); }
  var col = function (D, k) { return (D.c && Array.isArray(D.c[k])) ? D.c[k] : []; };
  var CLOSED = ['Closed', 'Rejected / Closed', 'Offer', 'Applied', 'Assessment', 'Interview'];

  /* Everything on one day, from saved records only. Each item: {t, s, e, cat, kind, k, id, due, money} */
  function agenda(D, ymd) {
    var out = [], d = dow(ymd), school = D.school || {};
    col(D, 'events').forEach(function (e) {
      if (!isYmd(e.date)) return;
      var hit = e.date === ymd;
      if (!hit && e.repeat && e.repeat !== 'Does not repeat' && ymd > e.date && (!e.until || ymd <= e.until))
        hit = e.repeat === 'Weekly' ? dow(e.date) === d : (d >= 1 && d <= 5);
      if (!hit) return;
      var cat = /^study:/i.test(e.title || '') && !e.studyFor ? 'academy' : e.cat === 'school' ? 'school' : e.cat === 'career' ? 'career' : e.cat === 'gym' ? 'wellness' : e.cat === 'work' ? 'work' : 'lifestyle';
      out.push({ t: e.title, s: e.start, e: e.end, cat: cat, kind: 'event', k: 'events', id: e.id, flex: !e.repeat || e.repeat === 'Does not repeat' });
    });
    // classes from the course schedule (same rules as the dashboard)
    var sem = school.semester || 'Spring 2027', breaks = {};
    String(school.breaks || '').split(/[\n,;]+/).forEach(function (part) {
      var m = part.match(/(\d{4}-\d{2}-\d{2})(?:\s*(?:to|-|–|—|through)\s*(\d{4}-\d{2}-\d{2}))?/); if (!m) return;
      for (var x = m[1], i = 0; x <= (m[2] || m[1]) && i < 60; x = addDays(x, 1), i++) breaks[x] = 1;
    });
    if (!breaks[ymd]) col(D, 'courses').forEach(function (c) {
      if ((c.term && c.term !== sem) || ['Dropped', 'Completed', 'Pending enrollment'].indexOf(c.status) >= 0 || c.archived) return;
      var s = c.startDate || school.semStart, en = c.endDate || school.semEnd; if (!s || !en || ymd < s || ymd > en) return;
      if (c.mode === 'Online, no set time' || !c.start) return;
      var days = (String(c.days || '').toLowerCase().match(/\b(sun|mon|tue|wed|thu|fri|sat)/g) || []).map(function (x) { return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(x); });
      if (days.indexOf(d) < 0) return;
      if (out.some(function (x) { return x.k === 'events' && x.s === c.start && [c.name, c.code].filter(Boolean).some(function (n) { return String(x.t || '').toLowerCase().indexOf(n.toLowerCase()) >= 0; }); })) return;
      out.push({ t: c.name, s: c.start, e: c.end, cat: 'school', kind: 'class', k: 'courses', id: c.id });
    });
    col(D, 'shifts').forEach(function (r) { if (r.date === ymd) out.push({ t: 'Shift' + (r.role ? ': ' + r.role : ''), s: r.start, e: r.end, cat: 'work', kind: 'shift', k: 'shifts', id: r.id }); });
    col(D, 'exams').forEach(function (r) { if (r.date === ymd && !r.done) out.push({ t: r.title + ' exam', s: r.start, cat: 'school', kind: 'exam', k: 'exams', id: r.id, due: true }); });
    col(D, 'assignments').forEach(function (r) { if (r.due === ymd && !r.done) out.push({ t: r.title, s: r.dueTime, cat: 'school', kind: 'assignment', k: 'assignments', id: r.id, due: true }); });
    col(D, 'interviews').forEach(function (r) { if (r.date === ymd) out.push({ t: 'Interview: ' + (r.company || ''), s: r.time, cat: 'career', kind: 'interview', k: 'interviews', id: r.id, due: true }); });
    col(D, 'apps').forEach(function (r) { if (r.deadline === ymd && CLOSED.indexOf(r.stage) < 0) out.push({ t: 'Apply: ' + (r.role || '') + (r.company ? ' at ' + r.company : ''), cat: 'career', kind: 'application', k: 'apps', id: r.id, due: true }); });
    col(D, 'contacts').forEach(function (r) { if (r.followUp === ymd) out.push({ t: 'Follow up with ' + r.name, cat: 'career', kind: 'followup', k: 'contacts', id: r.id }); });
    var dim = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7), 0)).getUTCDate(), ym = ymd.slice(0, 7);
    col(D, 'bills').forEach(function (r) {
      if (r.archived || r.dueDay == null || r.dueDay === '') return;
      if (Math.min(num(r.dueDay), dim) !== +ymd.slice(8)) return;
      if (((D.billPaid || {})[ym] || {})[r.id]) return;
      out.push({ t: r.name + ' bill' + (r.autopay ? ' (autopay)' : ''), cat: 'finance', kind: 'bill', k: 'bills', id: r.id, due: true, money: num(r.amount) });
    });
    col(D, 'subs').forEach(function (r) {
      if ((r.status || 'Active') !== 'Active' || r.archived || !isYmd(r.renew)) return;
      var next = r.renew, k = 0;
      while (next < ymd && k < 2000) { k++; next = r.cycle === 'Weekly' ? addDays(r.renew, 7 * k) : r.cycle === 'Custom' ? addDays(r.renew, Math.max(1, num(r.every) || 30) * k) : (function (months) { var a = ymdToDate(r.renew), day = a.getUTCDate(), y = a.getUTCFullYear(), m = a.getUTCMonth() + months, dm = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return dateToYmd(new Date(Date.UTC(y, m, Math.min(day, dm)))); })(r.cycle === 'Yearly' ? 12 * k : k); }
      if (next === ymd) out.push({ t: r.name + ' renews', cat: 'finance', kind: 'subscription', k: 'subs', id: r.id, money: num(r.amount) });
    });
    col(D, 'carMaint').forEach(function (r) { if (r.due === ymd) out.push({ t: 'Car: ' + r.item, cat: 'finance', kind: 'car', k: 'carMaint', id: r.id, due: true }); });
    col(D, 'paperwork').forEach(function (r) { if (r.expires === ymd) out.push({ t: r.title + ' expires', cat: 'lifestyle', kind: 'paperwork', k: 'paperwork', id: r.id, due: true }); });
    col(D, 'beauty').forEach(function (r) { if (r.date === ymd) out.push({ t: r.title, s: r.start, cat: 'lifestyle', kind: 'appointment', k: 'beauty', id: r.id }); });
    col(D, 'social').forEach(function (r) { if (r.date === ymd && r.status !== 'Cancelled') out.push({ t: r.title, s: r.start, e: r.end, cat: 'lifestyle', kind: 'plan', k: 'social', id: r.id }); });
    col(D, 'trips').forEach(function (r) { if (r.leave === ymd) out.push({ t: 'Trip to ' + r.dest + ' starts', cat: 'lifestyle', kind: 'trip', k: 'trips', id: r.id }); });
    col(D, 'birthdays').forEach(function (r) { if (isYmd(r.date) && r.date.slice(5) === ymd.slice(5)) out.push({ t: r.name + "'s birthday", cat: 'lifestyle', kind: 'birthday', k: 'birthdays', id: r.id }); });
    col(D, 'remPersonal').forEach(function (r) { if (r.date === ymd && !r.done) out.push({ t: r.text, cat: 'lifestyle', kind: 'reminder', k: 'remPersonal', id: r.id }); });
    var fp = (D.fitPlan || {})[d]; if (fp && fp.type && fp.type !== 'Rest / recovery') out.push({ t: 'Workout: ' + fp.type, s: fp.time || '', cat: 'wellness', kind: 'workout', k: 'fitPlan', id: String(d) });
    out.forEach(function (x) { x.t = plain(x.t); });
    return out.sort(function (a, b) { return (a.s || '99') < (b.s || '99') ? -1 : 1; });
  }
  // Which categories may appear: 'all' = briefings and alerts, 'brief' = briefings only, 'off'.
  function allowed(P, cat, kind) { var c = cat === 'work' ? 'school' : cat; var v = P.cats[c] || 'all'; return v === 'all' || (v === 'brief' && kind === 'brief'); }
  function line(x, P, base) {
    var when = x.kind === 'assignment' ? (x.s ? 'Due ' + t12(x.s) + ': ' : 'Due: ') : x.s ? t12(x.s) + ' ' : '';
    var amt = x.money && P.money ? ' ' + money(x.money) : '';
    return when + x.t + (x.e && x.kind !== 'assignment' ? ' (to ' + t12(x.e) + ')' : '') + amt + (base && x.ymd && x.ymd !== base ? ' - ' + dayName(x.ymd, base) : '');
  }
  function fit(head, rows, tail, P) {
    var max = P.maxLen || 459, text = head, used = 0;
    for (var i = 0; i < rows.length; i++) {
      var more = rows.length - i - 1, add = '\n- ' + rows[i], cap = more ? '\n+' + more + ' more (reply TODAY)' : '';
      if ((text + add + cap + (tail ? '\n' + tail : '')).length > max) { text += '\n+' + (rows.length - i) + ' more (reply TODAY)'; used = -1; break; }
      text += add; used++;
    }
    return text + (tail ? '\n' + tail : '');
  }
  function segments(text) { var n = text.length; return n <= 160 ? 1 : Math.ceil(n / 153); }

  /* kind: 'morning' | 'deadlines' | 'evening' | 'weekly' | 'today' | 'tomorrow' | 'test' */
  function build(kind, D, rawPrefs, now) {
    var P = prefs(rawPrefs), L = localNow(now, P.tz), base = L.ymd, name = plain((D.settings && D.settings.name) || 'there'), t3 = (D.top3 || {})[base] || { items: [], done: [] };
    var res = { kind: kind, text: '', items: [] };
    if (kind === 'test') { res.text = 'Hi ' + name + '! This is a test from your Pocket Assistant. Texting works. Reply HELP for commands or STOP to turn texts off.'; return done(res); }
    if (kind === 'morning' || kind === 'today' || kind === 'tomorrow') {
      var day = kind === 'tomorrow' ? addDays(base, 1) : base, its = agenda(D, day).filter(function (x) { return allowed(P, x.cat, 'brief'); });
      res.items = its;
      var label = (kind === 'tomorrow' ? 'Tomorrow' : 'Today') + ' (' + DOW[dow(day)] + ' ' + MON[ymdToDate(day).getUTCMonth()] + ' ' + ymdToDate(day).getUTCDate() + ')';
      var head = (kind === 'morning' ? 'Good morning, ' + name + '! ' : '') + label + ':';
      var rows = its.map(function (x) { return line(x, P); });
      if (!rows.length) rows = ['Nothing scheduled. A clear day.'];
      var pri = kind !== 'tomorrow' ? (t3.items || []).filter(function (x, i) { return x && !(t3.done || [])[i]; }) : [];
      var tail = (pri.length ? 'Top 3: ' + pri.map(plain).join('; ') + '\n' : '') + (kind === 'morning' ? 'Reply TODAY anytime, HELP for commands.' : '');
      res.text = fit(head, rows, tail.trim(), P); return done(res);
    }
    if (kind === 'deadlines') {
      var ahead = Math.max(0, Math.min(7, num(P.deadlines.ahead))), list = [];
      for (var i = 0; i <= ahead; i++) { var dd = addDays(base, i); agenda(D, dd).forEach(function (x) { if (x.due && allowed(P, x.cat, 'alert')) { x.ymd = dd; list.push(x); } }); }
      res.items = list;
      if (!list.length) { res.text = ''; return done(res); } // nothing due: no text is sent
      res.text = fit('Coming up, ' + name + ':', list.map(function (x) { return x.t + (x.s ? ' ' + t12(x.s) : '') + (x.money && P.money ? ' ' + money(x.money) : '') + ' - ' + dayName(x.ymd, base); }), 'Reply DONE when finished or SNOOZE.', P);
      return done(res);
    }
    if (kind === 'evening') {
      var open = (t3.items || []).filter(function (x, i) { return x && !(t3.done || [])[i]; }).map(function (x) { return 'Top 3: ' + plain(x); });
      var dueToday = agenda(D, base).filter(function (x) { return x.due && (x.kind === 'assignment' || x.kind === 'application' || x.kind === 'bill') && allowed(P, x.cat, 'alert'); }).map(function (x) { return x.t + ' (due today)'; });
      var tom = agenda(D, addDays(base, 1)).filter(function (x) { return x.due && allowed(P, x.cat, 'alert'); }).map(function (x) { return x.t + ' (due tomorrow)'; });
      var rem = col(D, 'remPersonal').filter(function (r) { return r.date && r.date <= base && !r.done; }).map(function (r) { return plain(r.text); });
      var rows2 = open.concat(dueToday, tom, rem); res.items = rows2;
      var tail2 = (rows2.length ? 'Want to move anything? Reply like "move study session to tomorrow".' : '') + (P.cats.mindset !== 'off' ? (rows2.length ? '\n' : '') + 'Journal prompt: what went well today?' : '');
      res.text = rows2.length ? fit('Evening check-in, ' + name + '. Still open:', rows2, tail2, P) : 'Evening check-in, ' + name + ': nothing left open today. Nice work.' + (tail2 ? '\n' + tail2 : '');
      return done(res);
    }
    if (kind === 'weekly') {
      var rows3 = [], busiest = null, counts = [];
      for (var w = 1; w <= 7; w++) { var dw = addDays(base, w), a = agenda(D, dw).filter(function (x) { return allowed(P, x.cat, 'brief'); }); counts.push([dw, a.length]); a.filter(function (x) { return x.due; }).forEach(function (x) { rows3.push(x.t + ' - ' + dayName(dw, base)); }); }
      counts.forEach(function (c) { if (!busiest || c[1] > busiest[1]) busiest = c; });
      var head3 = 'Weekly reset, ' + name + '. This week: ' + counts.reduce(function (s, c) { return s + c[1]; }, 0) + ' things planned' + (busiest && busiest[1] ? ', busiest on ' + DOW[dow(busiest[0])] : '') + '.' + (rows3.length ? ' Deadlines:' : '');
      res.items = rows3;
      res.text = fit(head3, rows3, 'Open your dashboard to plan the week. Reply TOMORROW to see the next day.', P);
      return done(res);
    }
    return done(res);
    function done(r) { r.text = r.text.split('\n').map(plain).filter(Boolean).join('\n'); r.chars = r.text.length; r.segments = r.text ? segments(r.text) : 0; return r; }
  }
  /* My Social Life texts. Only facts already saved (a guest's request, your plans, your people). x varies by kind.
     invite: {guestName, activity, date, start, message, url} · suggestionOk: same · activity: {plans:[{title, items[], url}]}
     outing: {title, date, start, place} · rsvp: {title, waiting[], url} · birthday: {name, date, days} · later: {text} */
  function social(kind, x, rawPrefs, now) {
    var P = prefs(rawPrefs), base = localNow(now, P.tz).ymd, name = plain((x && x.owner) || 'Shai'), res = { kind: kind, text: '' };
    var when = function (d, s) { return d ? dayName(d, base).replace(/^(today|tomorrow)$/, '$1') + (dayName(d, base).length <= 3 ? ' ' + MON[ymdToDate(d).getUTCMonth()] + ' ' + ymdToDate(d).getUTCDate() : '') + (s ? ' at ' + t12(s) : '') : ''; };
    if (kind === 'invite' || kind === 'suggestionOk') {
      var w = when(x.date, x.start), who = plain(x.guestName), act = plain(x.activity);
      res.text = kind === 'invite'
        ? 'Hey ' + name + '! ' + who + ' wants to make plans: ' + act + (w ? ', ' + w : ' (no time picked yet)') + '.' + (x.message ? ' "' + plain(x.message).slice(0, 90) + (plain(x.message).length > 90 ? '...' : '') + '"' : '') + '\nReview: ' + x.url + '\nReply ACCEPT, DECLINE or PROPOSE Sun at 3.'
        : who + ' said yes to your suggestion: ' + act + (w ? ', ' + w : '') + '. It still needs your OK.\nReview: ' + x.url + '\nReply ACCEPT to confirm.';
    } else if (kind === 'activity') {
      res.text = fit('Plan updates:', (x.plans || []).map(function (p) { return plain(p.title) + ': ' + p.items.map(plain).join('; ') + ' ' + p.url; }), '', P);
    } else if (kind === 'outing') {
      res.text = 'Reminder: ' + plain(x.title) + ' ' + when(x.date, x.start) + (x.place ? ' at ' + plain(x.place) : '') + '. Have fun!';
    } else if (kind === 'rsvp') {
      res.text = 'Replies for ' + plain(x.title) + ' close tomorrow. Still waiting on ' + x.waiting.map(plain).join(', ') + '. ' + x.url;
    } else if (kind === 'birthday') {
      res.text = x.days === 0 ? 'Today is ' + plain(x.name) + "'s birthday! Don't forget to reach out." : plain(x.name) + "'s birthday is in " + x.days + ' days (' + when(x.date) + ').';
    } else if (kind === 'later') {
      res.text = 'Reminder: ' + plain(x.text).slice(0, 300);
    }
    res.text = res.text.split('\n').map(plain).filter(Boolean).join('\n'); res.chars = res.text.length; res.segments = res.text ? segments(res.text) : 0;
    return res;
  }
  var api = { DEFAULTS: DEFAULTS, prefs: prefs, localNow: localNow, agenda: agenda, build: build, social: social, segments: segments, t12: t12, addDays: addDays };
  root.PocketCompose = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
