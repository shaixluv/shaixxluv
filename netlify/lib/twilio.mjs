// Twilio helpers for the Pocket Assistant. Credentials come only from Netlify environment
// variables (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM).
// They are never stored in the dashboard data and never sent to the browser.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const twilioEnv = () => ({
  sid: process.env.TWILIO_ACCOUNT_SID || '',
  token: process.env.TWILIO_AUTH_TOKEN || '',
  service: process.env.TWILIO_MESSAGING_SERVICE_SID || '',
  from: process.env.TWILIO_FROM || '',
});
export const twilioReady = () => { const e = twilioEnv(); return !!(e.sid && e.token && (e.service || e.from)); };

// US-friendly normalizing to E.164 (+15551234567). Returns null if it can't be a real number.
export function normalizePhone(raw) {
  const s = String(raw || '').trim(), d = s.replace(/\D/g, '');
  if (s.startsWith('+')) return d.length >= 8 && d.length <= 15 ? '+' + d : null;
  if (d.length === 10) return '+1' + d;
  if (d.length === 11 && d[0] === '1') return '+' + d;
  return null;
}
export const maskPhone = (p) => (p ? '•••• ' + String(p).slice(-4) : '');

// Plain-language versions of the Twilio errors you're most likely to see.
const ERRORS = {
  20003: 'Twilio rejected the account details. Check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in Netlify.',
  21211: 'That phone number isn’t valid.',
  21408: 'Your Twilio account isn’t allowed to text that country yet.',
  21606: 'The Twilio number in TWILIO_FROM can’t send texts. Use an SMS-capable number or a Messaging Service.',
  21608: 'Twilio trial accounts can only text numbers verified in the Twilio console. Verify your number there or upgrade the account.',
  21610: 'This number replied STOP, so Twilio blocks texts to it. Text START to your Twilio number to allow texts again.',
  21614: 'That number can’t receive texts.',
  30034: 'US carriers blocked the text because the number’s A2P 10DLC registration isn’t approved yet.',
  30007: 'The carrier filtered the message.',
  30003: 'The phone is off or unreachable.',
  30005: 'That number doesn’t exist on the carrier.',
};
export const twilioError = (code, fallback) => ERRORS[code] || (fallback ? 'Twilio: ' + String(fallback).slice(0, 200) : 'Twilio couldn’t send the text.');

// Send one SMS. Returns { ok, sid, status } or { ok:false, code, error }.
export async function sendSms(to, body, { statusUrl } = {}) {
  const e = twilioEnv();
  if (!twilioReady()) return { ok: false, code: 'config', error: 'Twilio isn’t connected yet.' };
  const form = new URLSearchParams({ To: to, Body: body });
  if (e.service) form.set('MessagingServiceSid', e.service); else form.set('From', e.from);
  if (statusUrl) form.set('StatusCallback', statusUrl);
  let r;
  try {
    r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(e.sid)}/Messages.json`, {
      method: 'POST',
      headers: { authorization: 'Basic ' + Buffer.from(e.sid + ':' + e.token).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
    });
  } catch { return { ok: false, code: 'network', error: 'Couldn’t reach Twilio. Try again in a moment.' }; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, code: j.code || r.status, error: twilioError(j.code, j.message) };
  return { ok: true, sid: j.sid, status: j.status || 'queued' };
}

// Twilio signs every webhook: base64(HMAC-SHA1(auth token, full URL + each POST param name+value, sorted by name)).
export function twilioSignature(token, url, params) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha1', token).update(Buffer.from(data, 'utf-8')).digest('base64');
}
// True only if the request really came from Twilio. Checks the URL as received and the site's public URL.
export function validTwilioRequest(req, params) {
  const sig = req.headers.get('x-twilio-signature') || '', token = twilioEnv().token;
  if (!sig || !token) return false;
  const u = new URL(req.url), urls = [req.url];
  if (process.env.URL) urls.push(process.env.URL.replace(/\/$/, '') + u.pathname + u.search);
  const got = Buffer.from(sig);
  return urls.some((x) => { const exp = Buffer.from(twilioSignature(token, x, params)); return exp.length === got.length && timingSafeEqual(exp, got); });
}
