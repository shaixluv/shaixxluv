// POST   /api/setup                  — first visit only: create your passcode.
// GET    /api/connections            — what's connected (Gemini, Google Calendar).
// POST   /api/connections/gemini     — save a Gemini key after checking it with Google.
// DELETE /api/connections/gemini     — remove the saved Gemini key.
import { guard, json, secrets, passcodeState, setPass, geminiConfig } from '../lib/auth.mjs';

export const config = { path: ['/api/setup', '/api/connections', '/api/connections/:name'] };

const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export default async (req, context) => {
  const path = new URL(req.url).pathname;
  const name = context.params && context.params.name;

  // First-run passcode setup: only allowed while no passcode exists.
  if (path === '/api/setup') {
    if (req.method !== 'POST') return json(405, { code: 'bad_request', error: 'Use POST.' });
    if ((await passcodeState()) !== 'none') return json(409, { code: 'exists', error: 'A passcode is already set.' });
    let body = {};
    try { body = await req.json(); } catch {}
    const pass = String(body.passcode || '');
    if (pass.length < 8) return json(400, { code: 'short', error: 'Use at least 8 characters.' });
    await setPass(pass);
    return json(200, { ok: true });
  }

  const blocked = await guard(req);
  if (blocked) return blocked;

  if (req.method === 'GET' && !name) {
    const g = await geminiConfig();
    let google = null;
    try { google = await secrets().get('google', { type: 'json' }); } catch {}
    return json(200, {
      gemini: { connected: !!g.key, model: g.model, source: g.source },
      google: { configured: googleReady(), connected: !!(google && google.refresh_token), email: (google && google.email) || '', calendars: (google && google.calendars) || ['primary'] },
    });
  }

  if (name === 'gemini' && req.method === 'POST') {
    let body = {};
    try { body = await req.json(); } catch {}
    const key = String(body.key || '').trim();
    const model = String(body.model || '').replace(/[^a-z0-9.\-]/gi, '');
    if (key.length < 20) return json(400, { code: 'bad_key', error: 'That doesn’t look like a Gemini key. Copy the whole key from Google AI Studio.' });
    // Check the key with Google before saving it.
    let r;
    try { r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=50', { headers: { 'x-goog-api-key': key } }); }
    catch { return json(502, { code: 'network', error: 'Couldn’t reach Google to check the key. Try again.' }); }
    if (!r.ok) return json(400, { code: 'bad_key', error: 'Google didn’t accept that key. Copy it again from Google AI Studio.' });
    let models = [];
    try { models = ((await r.json()).models || []).map((m) => String(m.name || '').replace(/^models\//, '')); } catch {}
    if (model && models.length && !models.includes(model)) return json(400, { code: 'bad_model', error: `Your key can’t use “${model}”. Leave the model on the default or pick another.` });
    await secrets().setJSON('gemini', { key, model, at: new Date().toISOString() });
    return json(200, { ok: true, model: (await geminiConfig()).model });
  }

  if (name === 'gemini' && req.method === 'DELETE') {
    if (process.env.GEMINI_API_KEY) return json(409, { code: 'netlify', error: 'This key is set in Netlify’s environment variables. Remove GEMINI_API_KEY there to disconnect.' });
    await secrets().delete('gemini');
    return json(200, { ok: true });
  }

  return json(405, { code: 'bad_request', error: 'Not supported.' });
};
