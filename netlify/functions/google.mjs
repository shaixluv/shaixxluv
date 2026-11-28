// Google Calendar — a real "Sign in with Google" connection.
//
// POST /api/google/start        → gives the page Google's sign-in address
// GET  /api/google/callback     → Google sends you back here after you sign in
// GET  /api/google/calendars    → your calendars, and which ones show on the dashboard
// PUT  /api/google/select       → choose which calendars show
// GET  /api/google/events?from=YYYY-MM-DD&to=YYYY-MM-DD → events to show
// POST /api/google/events       → add a dashboard event to your Google Calendar
// POST /api/google/disconnect   → sign out of Google and forget the tokens
//
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Netlify (a one-time setup,
// see README). Tokens are kept in your site's private server storage only.
import { randomBytes } from 'node:crypto';
import { guard, json, secrets } from '../lib/auth.mjs';

export const config = { path: '/api/google/:action' };

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.readonly', 'https://www.googleapis.com/auth/calendar.events'];
const client = () => ({ id: process.env.GOOGLE_CLIENT_ID || '', secret: process.env.GOOGLE_CLIENT_SECRET || '' });
const origin = (req) => (process.env.URL && !/localhost/.test(new URL(req.url).host) ? process.env.URL : new URL(req.url).origin);
const redirectUri = (req) => origin(req) + '/api/google/callback';
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isTime = (s) => /^\d{2}:\d{2}$/.test(String(s || ''));

async function loadGoogle() { try { return await secrets().get('google', { type: 'json' }); } catch { return null; } }

// A fresh access token, refreshing it with the saved refresh token when needed.
async function accessToken() {
  const g = await loadGoogle();
  if (!g || !g.refresh_token) throw { status: 409, code: 'google_off', error: 'Google Calendar isn’t connected.' };
  if (g.access_token && g.expires > Date.now() + 30_000) return g.access_token;
  const { id, secret } = client();
  const r = await fetch(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: g.refresh_token, grant_type: 'refresh_token' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === 'invalid_grant') { await secrets().delete('google'); throw { status: 409, code: 'google_off', error: 'Google signed you out. Tap Google Calendar to connect again.' }; }
    throw { status: 502, code: 'google_error', error: 'Google didn’t answer. Try again in a moment.' };
  }
  await secrets().setJSON('google', { ...g, access_token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 });
  return j.access_token;
}
async function gapi(path, opts = {}) {
  const tok = await accessToken();
  const r = await fetch(API + path, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + tok, 'content-type': 'application/json' } });
  if (r.status === 401 || r.status === 403) throw { status: 409, code: 'google_off', error: 'Google Calendar access was removed. Tap Google Calendar to connect again.' };
  if (!r.ok) throw { status: 502, code: 'google_error', error: 'Google Calendar couldn’t do that. Try again.' };
  return r.status === 204 ? {} : r.json();
}
const toLocal = (s) => {
  if (!s) return { date: '', time: '' };
  if (s.date) return { date: s.date, time: '' };
  // Google returns the event's local wall time with its offset (e.g. 2027-01-11T16:30:00-05:00).
  const m = String(s.dateTime || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return m ? { date: m[1], time: m[2] } : { date: '', time: '' };
};

export default async (req, context) => {
  const action = context.params && context.params.action;
  const { id, secret } = client();

  // Google's return trip after you sign in (no passcode: it's checked with the one-time "state").
  if (action === 'callback' && req.method === 'GET') {
    const u = new URL(req.url);
    const back = (result) => Response.redirect(origin(req) + '/?google=' + result + '#hq-settings', 302);
    if (u.searchParams.get('error')) return back('cancelled');
    const state = u.searchParams.get('state') || '', code = u.searchParams.get('code') || '';
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(state) || !code) return back('failed');
    const saved = await secrets().get('oauth-' + state, { type: 'json' }).catch(() => null);
    await secrets().delete('oauth-' + state).catch(() => {});
    if (!saved || Date.now() - saved.at > 15 * 60_000) return back('expired');
    const r = await fetch(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirectUri(req), grant_type: 'authorization_code' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.refresh_token) return back('failed');
    let email = '';
    try { email = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString()).email || ''; } catch {}
    const old = await loadGoogle();
    await secrets().setJSON('google', { refresh_token: j.refresh_token, access_token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000, email, calendars: (old && old.calendars) || ['primary'], at: new Date().toISOString() });
    return back('connected');
  }

  const blocked = await guard(req);
  if (blocked) return blocked;
  if (!id || !secret) return json(412, { code: 'google_setup', error: 'Google sign-in needs a one-time setup first.', redirectUri: redirectUri(req) });

  try {
    if (action === 'start' && req.method === 'POST') {
      const state = randomBytes(24).toString('base64url');
      await secrets().setJSON('oauth-' + state, { at: Date.now() });
      const url = AUTH + '?' + new URLSearchParams({ client_id: id, redirect_uri: redirectUri(req), response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state });
      return json(200, { url });
    }

    if (action === 'calendars' && req.method === 'GET') {
      const g = await loadGoogle();
      const list = await gapi('/users/me/calendarList?minAccessRole=reader&maxResults=100');
      const selected = (g && g.calendars) || ['primary'];
      return json(200, { calendars: (list.items || []).map((c) => ({ id: c.primary ? 'primary' : c.id, name: c.summaryOverride || c.summary || c.id, color: c.backgroundColor || '', primary: !!c.primary, selected: selected.includes(c.primary ? 'primary' : c.id) })) });
    }

    if (action === 'select' && req.method === 'PUT') {
      const body = await req.json().catch(() => ({}));
      const ids = (Array.isArray(body.calendars) ? body.calendars : []).map(String).filter((s) => s.length < 300).slice(0, 20);
      const g = await loadGoogle();
      if (!g) return json(409, { code: 'google_off', error: 'Google Calendar isn’t connected.' });
      await secrets().setJSON('google', { ...g, calendars: ids.length ? ids : ['primary'] });
      return json(200, { ok: true });
    }

    if (action === 'events' && req.method === 'GET') {
      const u = new URL(req.url), from = u.searchParams.get('from'), to = u.searchParams.get('to');
      if (!isDate(from) || !isDate(to)) return json(400, { code: 'bad_request', error: 'Dates must look like 2027-01-31.' });
      const g = await loadGoogle();
      const cals = (g && g.calendars) || ['primary'];
      const out = [];
      for (const cal of cals) {
        const q = new URLSearchParams({ timeMin: from + 'T00:00:00Z', timeMax: to + 'T23:59:59Z', singleEvents: 'true', orderBy: 'startTime', maxResults: '500' });
        const r = await gapi(`/calendars/${encodeURIComponent(cal)}/events?` + q);
        for (const e of r.items || []) {
          if (e.status === 'cancelled') continue;
          const s = toLocal(e.start), en = toLocal(e.end);
          out.push({ id: e.id, cal: r.summary || cal, title: e.summary || '(no title)', date: s.date, start: s.time, end: en.date === s.date ? en.time : '', location: e.location || '', link: e.htmlLink || '' });
        }
      }
      return json(200, { events: out });
    }

    if (action === 'events' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      if (!b.title || !isDate(b.date)) return json(400, { code: 'bad_request', error: 'An event needs a title and a date.' });
      const tz = /^[A-Za-z_]+\/[A-Za-z_\/-]+$/.test(String(b.tz || '')) ? b.tz : 'America/New_York';
      const ev = { summary: String(b.title).slice(0, 300), location: String(b.location || '').slice(0, 300), description: (String(b.notes || '') + '\n\nAdded from Shai’s Life').trim().slice(0, 4000) };
      if (isTime(b.start)) {
        const end = isTime(b.end) && b.end > b.start ? b.end : String(Math.min(23, +b.start.slice(0, 2) + 1)).padStart(2, '0') + b.start.slice(2);
        ev.start = { dateTime: `${b.date}T${b.start}:00`, timeZone: tz };
        ev.end = { dateTime: `${b.date}T${end}:00`, timeZone: tz };
      } else {
        const next = new Date(b.date + 'T12:00:00Z'); next.setUTCDate(next.getUTCDate() + 1);
        ev.start = { date: b.date }; ev.end = { date: next.toISOString().slice(0, 10) };
      }
      const until = isDate(b.until) ? ';UNTIL=' + b.until.replace(/-/g, '') + 'T235959Z' : '';
      if (b.repeat === 'Weekly') ev.recurrence = ['RRULE:FREQ=WEEKLY' + until];
      if (b.repeat === 'Every weekday') ev.recurrence = ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' + until];
      if (b.repeat === 'Yearly') ev.recurrence = ['RRULE:FREQ=YEARLY'];
      const r = await gapi('/calendars/primary/events', { method: 'POST', body: JSON.stringify(ev) });
      return json(200, { id: r.id, link: r.htmlLink || '' });
    }

    if (action === 'disconnect' && req.method === 'POST') {
      const g = await loadGoogle();
      if (g && g.refresh_token) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: g.refresh_token }) }).catch(() => {});
      await secrets().delete('google');
      return json(200, { ok: true });
    }
  } catch (e) {
    if (e && e.status) return json(e.status, { code: e.code, error: e.error });
    return json(502, { code: 'google_error', error: 'Something went wrong talking to Google. Try again.' });
  }

  return json(405, { code: 'bad_request', error: 'Not supported.' });
};
