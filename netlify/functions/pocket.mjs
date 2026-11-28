// Pocket Assistant: Twilio connection, phone verification, test text, message history, and replies by text.
//   GET    /api/pocket            status + recent message history (number shown masked only)
//   POST   /api/pocket/verify     {step:'start', phone, consent:true} sends a 6-digit code · {step:'check', code}
//   POST   /api/pocket/test       sends one real test text to your verified number
//   DELETE /api/pocket/phone      forgets your number (no more texts)
//   POST   /api/pocket/snooze     {hours} pauses scheduled texts (0 resumes)
//   POST   /api/pocket/status     Twilio delivery reports (signed by Twilio; no passcode)
//   POST   /api/pocket/inbound    texts you send to your Twilio number (signed by Twilio; only your verified number is answered)
// Everything except /status and /inbound needs your dashboard passcode. Scheduled texts: functions/pocket-tick.mjs.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import '../../public/pocket-compose.js';
import { guard, json, secrets } from '../lib/auth.mjs';
import { stateStore, readPart } from '../lib/state.mjs';
import { twilioReady, normalizePhone, maskPhone, sendSms, validTwilioRequest } from '../lib/twilio.mjs';
import { smsStore, logMessage, setStatus, readLog } from '../lib/smslog.mjs';
import { handleInbound } from '../lib/pocketrun.mjs';
import { quietClashes } from '../lib/pocketplan.mjs';

export const config = { path: ['/api/pocket', '/api/pocket/:action'] };

const CONSENT_TEXT = 'I agree to receive automated texts from my own Shai’s Life at the number I verify. Message and data rates may apply. Reply STOP to unsubscribe and HELP for help.';
const hashCode = (salt, code) => createHash('sha256').update(salt + ':' + code).digest();
const statusUrl = (req) => (process.env.URL || new URL(req.url).origin).replace(/\/$/, '') + '/api/pocket/status';
async function pocketSecret() { try { return (await secrets().get('pocket', { type: 'json' })) || {}; } catch { return {}; } }
async function dashboardMeta() { try { return (await readPart(stateStore(), 'meta')).data || {}; } catch { return {}; } }

export default async (req, context) => {
  const action = (context.params && context.params.action) || '';

  // Delivery reports from Twilio: accept only correctly signed requests.
  if (action === 'status') {
    if (req.method !== 'POST') return new Response('', { status: 405 });
    const params = Object.fromEntries(new URLSearchParams(await req.text()));
    if (!validTwilioRequest(req, params)) return new Response('Forbidden', { status: 403 });
    if (params.MessageSid && params.MessageStatus) {
      await setStatus(smsStore(), params.MessageSid, params.MessageStatus, params.ErrorCode || '');
      if (params.ErrorCode === '21610') { const p = await pocketSecret(); if (p.phone) await secrets().setJSON('pocket', { ...p, optedOut: true }); }
    }
    return new Response('', { status: 204 });
  }

  // Texts you send to the Twilio number: accept only signed requests from your own verified phone.
  if (action === 'inbound') {
    const twiml = (msg) => new Response('<?xml version="1.0" encoding="UTF-8"?><Response>' + (msg ? '<Message>' + msg.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</Message>' : '') + '</Response>', { headers: { 'content-type': 'text/xml' } });
    if (req.method !== 'POST') return new Response('', { status: 405 });
    const params = Object.fromEntries(new URLSearchParams(await req.text()));
    if (!validTwilioRequest(req, params)) return new Response('Forbidden', { status: 403 });
    const p = await pocketSecret();
    if (!p.phone || !p.verifiedAt || normalizePhone(params.From) !== p.phone) return twiml(''); // not your number: no reply
    const body = String(params.Body || '');
    if (p.optedOut && !/^\s*(start|unstop)\s*$/i.test(body)) return twiml('');
    let reply = '';
    try { reply = await handleInbound(body); } catch { reply = 'Something went wrong on my side. Nothing was changed. Try again in a minute.'; }
    if (reply) await logMessage(smsStore(), { dir: 'out', kind: 'reply', text: reply, to: maskPhone(p.phone), status: 'replied' });
    return twiml(reply);
  }

  const blocked = await guard(req);
  if (blocked) return blocked;
  const store = smsStore();

  if (req.method === 'GET' && !action) {
    const p = await pocketSecret(), ready = twilioReady();
    return json(200, {
      twilio: { configured: ready },
      phone: p.phone && p.verifiedAt ? { masked: maskPhone(p.phone), verifiedAt: p.verifiedAt } : null,
      optedOut: !!p.optedOut,
      canTest: ready && !!(p.phone && p.verifiedAt) && !p.optedOut,
      scheduler: true,
      sending: ready && !!(p.phone && p.verifiedAt) && !p.optedOut,
      lastRun: (await store.get('tick', { type: 'json' })) || null,
      snoozedUntil: ((await store.get('snooze', { type: 'json' })) || {}).until || '',
      quietClash: quietClashes(globalThis.PocketCompose.prefs(((await dashboardMeta()).settings || {}).pocket)),
      inboundUrl: (process.env.URL || new URL(req.url).origin).replace(/\/$/, '') + '/api/pocket/inbound',
      history: (await readLog(store, 30)).map((m) => ({ dir: m.dir, kind: m.kind, text: m.text, status: m.status, error: m.error || '', at: m.at })),
    });
  }

  if (action === 'verify' && req.method === 'POST') {
    if (!twilioReady()) return json(409, { code: 'config', error: 'Connect Twilio in Netlify first (see the setup guide).' });
    let body = {}; try { body = await req.json(); } catch {}
    const now = Date.now(), pending = (await store.get('verify', { type: 'json' })) || {};

    if (body.step === 'start') {
      if (body.consent !== true) return json(400, { code: 'consent', error: 'Tick the consent box first.' });
      const phone = normalizePhone(body.phone);
      if (!phone) return json(400, { code: 'phone', error: 'Enter a full mobile number, like (555) 123-4567 or +1 555 123 4567.' });
      const sends = (pending.sends || []).filter((t) => now - t < 864e5);
      if (sends.filter((t) => now - t < 36e5).length >= 3 || sends.length >= 6) return json(429, { code: 'rate', error: 'Too many codes requested. Try again later.' });
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0'), salt = randomBytes(12).toString('base64');
      const sent = await sendSms(phone, `Your Shai's Life code is ${code}. It expires in 10 minutes. If you didn't ask for this, ignore it.`, { statusUrl: statusUrl(req) });
      await logMessage(store, { sid: sent.sid, dir: 'out', kind: 'verify', text: 'Verification code (hidden)', to: maskPhone(phone), status: sent.ok ? sent.status : 'failed', error: sent.ok ? '' : sent.error });
      if (!sent.ok) return json(502, { code: 'send', error: sent.error });
      await store.setJSON('verify', { phone, salt, hash: hashCode(salt, code).toString('base64'), exp: now + 10 * 60e3, tries: 0, sends: [...sends, now] });
      return json(200, { ok: true, masked: maskPhone(phone) });
    }

    if (body.step === 'check') {
      if (!pending.hash || now > pending.exp) return json(400, { code: 'expired', error: 'That code expired. Send a new one.' });
      if (pending.tries >= 5) return json(429, { code: 'tries', error: 'Too many wrong tries. Send a new code.' });
      const code = String(body.code || '').replace(/\D/g, '');
      const ok = code.length === 6 && timingSafeEqual(hashCode(pending.salt, code), Buffer.from(pending.hash, 'base64'));
      if (!ok) { await store.setJSON('verify', { ...pending, tries: (pending.tries || 0) + 1 }); return json(400, { code: 'wrong', error: 'That code didn’t match. Check the text and try again.' }); }
      const at = new Date().toISOString();
      await secrets().setJSON('pocket', { phone: pending.phone, verifiedAt: at, consentAt: at, consentText: CONSENT_TEXT, optedOut: false });
      await store.setJSON('verify', { sends: pending.sends || [] });
      return json(200, { ok: true, phone: { masked: maskPhone(pending.phone), verifiedAt: at } });
    }
    return json(400, { code: 'bad_request', error: 'Unknown step.' });
  }

  if (action === 'test' && req.method === 'POST') {
    const p = await pocketSecret();
    if (!twilioReady()) return json(409, { code: 'config', error: 'Twilio isn’t connected yet.' });
    if (!p.phone || !p.verifiedAt) return json(409, { code: 'phone', error: 'Verify your phone first.' });
    if (p.optedOut) return json(409, { code: 'stop', error: 'You replied STOP. Text START to your Twilio number to allow texts again.' });
    const meta = await dashboardMeta();
    const msg = globalThis.PocketCompose.build('test', { settings: meta.settings || {} }, (meta.settings || {}).pocket, new Date());
    const sent = await sendSms(p.phone, msg.text, { statusUrl: statusUrl(req) });
    await logMessage(store, { sid: sent.sid, dir: 'out', kind: 'test', text: msg.text, to: maskPhone(p.phone), status: sent.ok ? sent.status : 'failed', error: sent.ok ? '' : sent.error });
    if (!sent.ok) {
      if (sent.code === 21610) await secrets().setJSON('pocket', { ...p, optedOut: true });
      return json(502, { code: 'send', error: sent.error });
    }
    return json(200, { ok: true, status: sent.status });
  }

  // Pause or resume scheduled texts from Settings (same as texting SNOOZE).
  if (action === 'snooze' && req.method === 'POST') {
    let body = {}; try { body = await req.json(); } catch {}
    const h = Number(body.hours) || 0;
    if (h <= 0) { await store.delete('snooze'); return json(200, { ok: true, snoozedUntil: '' }); }
    const until = new Date(Date.now() + Math.min(h, 72) * 36e5).toISOString();
    await store.setJSON('snooze', { until });
    return json(200, { ok: true, snoozedUntil: until });
  }

  if (action === 'phone' && req.method === 'DELETE') {
    await secrets().delete('pocket');
    await store.setJSON('verify', {});
    return json(200, { ok: true });
  }

  return json(405, { code: 'bad_request', error: 'Not supported.' });
};
