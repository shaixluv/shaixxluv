// POST /api/feed  { url }  → { ics }
// Fetches a calendar link you've added (Google "secret address in iCal format",
// Apple iCloud public calendar, Outlook published calendar, iCollege, etc.)
// and hands the calendar file back to the page. Passcode required.
// Only public web addresses are allowed, the download is size- and time-limited,
// and the link is sent in the request body so it doesn't land in server logs.
import { guard, json } from '../lib/auth.mjs';

export const config = { path: '/api/feed' };

const MAX = 6_000_000;
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|\[?f[cd][0-9a-f:]*\]?)$/i;

function cleanUrl(raw) {
  let s = String(raw || '').trim();
  if (/^webcals?:\/\//i.test(s)) s = s.replace(/^webcals?:\/\//i, 'https://');
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (PRIVATE_HOST.test(u.hostname) || u.username || u.password) return null;
  return u;
}

export default async (req) => {
  const blocked = await guard(req);
  if (blocked) return blocked;
  if (req.method !== 'POST') return json(405, { code: 'bad_request', error: 'Use POST.' });
  let body = {};
  try { body = await req.json(); } catch {}
  let url = cleanUrl(body.url);
  if (!url) return json(400, { code: 'bad_url', error: 'That doesn’t look like a calendar link. It should start with https:// or webcal://' });

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12_000);
  try {
    let res;
    // Follow up to 4 redirects ourselves, re-checking each address.
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(url, { redirect: 'manual', signal: ctl.signal, headers: { accept: 'text/calendar, text/plain, */*', 'user-agent': 'LifeHQ-Calendar/1.0' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = cleanUrl(new URL(res.headers.get('location'), url).toString());
        if (!next) return json(400, { code: 'bad_url', error: 'That calendar link redirects somewhere it can’t be read from.' });
        url = next; continue;
      }
      break;
    }
    if (res.status === 401 || res.status === 403) return json(400, { code: 'private', error: 'That calendar is private. Use its secret or public iCal link instead (see “Where do I find my link?”).' });
    if (res.status === 404) return json(400, { code: 'not_found', error: 'Nothing was found at that link. Copy it again from your calendar app.' });
    if (!res.ok) return json(502, { code: 'feed_error', error: `The calendar site answered with an error (${res.status}). Try again later.` });
    const len = +(res.headers.get('content-length') || 0);
    if (len > MAX) return json(413, { code: 'too_large', error: 'That calendar is too large to load.' });
    const text = await res.text();
    if (text.length > MAX) return json(413, { code: 'too_large', error: 'That calendar is too large to load.' });
    if (!/BEGIN:VCALENDAR/i.test(text)) return json(400, { code: 'not_calendar', error: 'That link opens a web page, not a calendar file. Look for the “iCal” or “.ics” link instead.' });
    return json(200, { ics: text });
  } catch (e) {
    return json(502, { code: 'feed_error', error: ctl.signal.aborted ? 'That calendar took too long to answer. Try again.' : 'Couldn’t reach that calendar. Check the link and try again.' });
  } finally {
    clearTimeout(timer);
  }
};
