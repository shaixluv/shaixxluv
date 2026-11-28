/* Shai's Life - Plan With Shai availability.
   One source for "which times can guests pick": the dashboard preview uses it in the browser, and the
   server imports the same file for the real guest page. Guests only ever get open start times, never
   what is on your calendar. Needs pocket-compose.js (for the day-by-day agenda and timezone helpers). */
(function (root) {
  'use strict';
  var MODES = {
    open: 'Open to plans',
    selective: 'Selective plans',
    busy: 'Busy week',
    rest: 'Rest & recharge',
    off: 'Temporarily unavailable'
  };
  var AUDIENCES = { friends: 'Friends', family: 'Family', close: 'Close circle', private: 'Private invitation', group: 'Group event' };
  var DEFAULTS = { mode: 'open', tz: '', days: [0, 1, 2, 3, 4, 5, 6], from: '10:00', to: '21:00', notice: 24, window: 30, duration: 120, buffer: 30, maxWeek: 3, step: 30, blocked: '' };
  function prefs(p) {
    p = p || {}; var o = {};
    for (var k in DEFAULTS) o[k] = p[k] !== undefined && p[k] !== null && p[k] !== '' ? p[k] : DEFAULTS[k];
    if (!Array.isArray(o.days)) o.days = DEFAULTS.days.slice();
    return o;
  }
  var toMin = function (t) { var a = String(t || '').split(':'); return (+a[0] || 0) * 60 + (+a[1] || 0); };
  var hm = function (m) { return (m / 60 < 10 ? '0' : '') + Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60); };
  // "2026-12-24, 2026-12-28 to 2027-01-02" -> set of blocked dates
  function blockedSet(text, addDays) {
    var out = {};
    String(text || '').split(/[\n,;]+/).forEach(function (part) {
      var m = part.match(/(\d{4}-\d{2}-\d{2})(?:\s*(?:to|-|–|—|through)\s*(\d{4}-\d{2}-\d{2}))?/); if (!m) return;
      for (var x = m[1], i = 0; x <= (m[2] || m[1]) && i < 120; x = addDays(x, 1), i++) out[x] = 1;
    });
    return out;
  }
  // Busy time on one day: anything with a start time (classes, shifts, events, plans...). Deadlines don't block time.
  function busy(D, ymd, C) {
    return C.agenda(D, ymd).filter(function (x) { return x.s && !x.due; }).map(function (x) {
      var s = toMin(x.s), e = x.e ? toMin(x.e) : s + 60; if (e <= s) e = s + 60; return [s, e];
    });
  }
  function weekKey(ymd, C) { var d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10))); return C.addDays(ymd, -d.getUTCDay()); }
  function plansInWeek(D, ymd, C) {
    var wk = weekKey(ymd, C), end = C.addDays(wk, 6), n = 0;
    ((D.c && D.c.social) || []).forEach(function (r) { if (r.date && r.date >= wk && r.date <= end && ['Cancelled', 'Draft'].indexOf(r.status) < 0) n++; });
    return n;
  }

  /* Open start times. link: { audience, days?, from?, to?, window? } (a link can narrow your hours, never widen past your rules)
     Returns { tz, mode, closed: '' | 'off' | 'selective', days: [{ date, times: ['10:00', ...] }] } */
  function slots(D, rawAv, link, now) {
    var C = root.PocketCompose, av = prefs(rawAv), L0 = link || {};
    var tz = av.tz || (((D.settings || {}).pocket || {}).tz) || 'America/New_York';
    var res = { tz: tz, mode: av.mode, closed: '', days: [] };
    if (av.mode === 'off') { res.closed = 'off'; return res; }
    if (av.mode === 'selective' && ['close', 'family', 'private'].indexOf(L0.audience) < 0) { res.closed = 'selective'; return res; }
    var L = C.localNow(now || new Date(), tz), blocked = blockedSet(av.blocked, C.addDays);
    var days = Array.isArray(L0.days) && L0.days.length ? L0.days.filter(function (d) { return av.days.indexOf(d) >= 0; }) : av.days;
    var from = Math.max(toMin(av.from), L0.from ? toMin(L0.from) : 0), to = Math.min(toMin(av.to), L0.to ? toMin(L0.to) : 1440);
    var win = Math.max(1, Math.min(+av.window || 30, L0.window ? +L0.window : 999, 90));
    var dur = Math.max(30, +av.duration || 120), buf = Math.max(0, +av.buffer || 0), step = Math.max(15, +av.step || 30);
    var maxWeek = av.mode === 'rest' ? 1 : Math.max(0, +av.maxWeek || 0);
    var earliest = L.min + Math.max(0, +av.notice || 0) * 60; // minutes from the start of today
    for (var i = 0; i <= win; i++) {
      var ymd = C.addDays(L.ymd, i), dow = (L.dow + i) % 7;
      if (days.indexOf(dow) < 0 || blocked[ymd]) continue;
      if (av.mode === 'busy' && i < 7) continue;
      if (maxWeek && plansInWeek(D, ymd, C) >= maxWeek) continue;
      var b = busy(D, ymd, C), times = [];
      for (var m = Math.ceil(from / step) * step; m + dur <= to; m += step) {
        if (i * 1440 + m < earliest) continue;
        var clash = b.some(function (x) { return m < x[1] + buf && m + dur > x[0] - buf; });
        if (!clash) times.push(hm(m));
      }
      if (times.length) res.days.push({ date: ymd, times: times });
    }
    return res;
  }
  // Is this exact date+time currently offered?
  function offered(res, date, start) { return res.days.some(function (d) { return d.date === date && d.times.indexOf(start) >= 0; }); }
  var DEFAULT_ACTS = ['Coffee Date', 'Dinner', 'Brunch', "Girls' Day", 'Shopping', 'Movie Night', 'Study Date', 'Gym Date', 'Family Time', 'Self-Care Day', 'Weekend Adventure', 'Travel Planning', 'Surprise Me', 'Custom Activity'];
  // Activities as [{n, off}] (your order, hidden ones kept but not shown to guests).
  function activities(social) {
    var a = social && Array.isArray(social.activities) && social.activities.length ? social.activities : DEFAULT_ACTS;
    return a.map(function (x) { return typeof x === 'string' ? { n: x, off: false } : { n: String(x.n || ''), off: !!x.off }; }).filter(function (x) { return x.n; });
  }
  var PAGE_DEFAULTS = { title: 'Plan a little something with Shai ♡', message: "Coffee dates, dinner, adventures, quality time, or something spontaneous — let's find a day together.", name: 'Shai', handle: '' };
  function page(social, settings) {
    var p = (social && social.page) || {}, o = {};
    for (var k in PAGE_DEFAULTS) o[k] = p[k] != null && p[k] !== '' ? p[k] : PAGE_DEFAULTS[k];
    if (!(p.name) && settings && settings.name) o.name = settings.name;
    return o;
  }
  root.SocialSlots = { MODES: MODES, AUDIENCES: AUDIENCES, DEFAULTS: DEFAULTS, prefs: prefs, slots: slots, offered: offered, activities: activities, page: page, DEFAULT_ACTS: DEFAULT_ACTS, toMin: toMin };
})(typeof globalThis !== 'undefined' ? globalThis : this);
