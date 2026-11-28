// POST /api/page  { url }  → { text, title }
// Reads a public job-posting page so your assistant can pull out the details.
// Passcode required. Only public web addresses, size- and time-limited, and
// scripts/styles are thrown away: only the readable text comes back.
// Some sites (LinkedIn, Indeed…) block automated reading; the page then asks
// you for a screenshot or the pasted text instead.
import { guard, json } from '../lib/auth.mjs';

export const config = { path: '/api/page' };

const MAX = 3_000_000;
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|\[?f[cd][0-9a-f:]*\]?)$/i;

function cleanUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (PRIVATE_HOST.test(u.hostname) || u.username || u.password) return null;
  return u;
}
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

export default async (req) => {
  const blocked = await guard(req);
  if (blocked) return blocked;
  if (req.method !== 'POST') return json(405, { code: 'bad_request', error: 'Use POST.' });
  let body = {};
  try { body = await req.json(); } catch {}
  let url = cleanUrl(body.url);
  if (!url) return json(400, { code: 'bad_url', error: 'That doesn’t look like a web link. It should start with https://' });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12_000);
  try {
    let res;
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(url, { redirect: 'manual', signal: ctl.signal, headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'Mozilla/5.0 (compatible; LifeHQ-Reader/1.0)' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = cleanUrl(new URL(res.headers.get('location'), url).toString());
        if (!next) return json(400, { code: 'bad_url', error: 'That link redirects somewhere it can’t be read from.' });
        url = next; continue;
      }
      break;
    }
    if (!res.ok) return json(400, { code: 'blocked', error: `That site wouldn’t let the page be read (${res.status}). Take a screenshot of the posting or paste its text instead.` });
    const html = (await res.text()).slice(0, MAX);
    const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim().slice(0, 200);
    // Job sites often include structured JobPosting data; keep it, it's the most reliable part.
    const ld = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).filter((s) => /JobPosting/i.test(s)).join('\n').slice(0, 20_000);
    const text = decode(html.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' '))
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 40_000);
    if (text.length < 200 && !ld) return json(400, { code: 'empty', error: 'That page didn’t have readable text (it may need you to sign in). Take a screenshot or paste the text instead.' });
    return json(200, { title, text: (ld ? 'STRUCTURED JOB DATA:\n' + ld + '\n\nPAGE TEXT:\n' : '') + text });
  } catch (e) {
    return json(502, { code: 'page_error', error: ctl.signal.aborted ? 'That page took too long to load. Try a screenshot instead.' : 'Couldn’t reach that page. Check the link, or use a screenshot.' });
  } finally {
    clearTimeout(timer);
  }
};
