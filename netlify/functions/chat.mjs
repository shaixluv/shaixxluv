// POST /api/chat  — sends the conversation to Gemini and streams the answer back.
// GET  /api/chat  — tells the page whether the server is set up (no key is revealed).
//
// The page sends: { system: "instructions + dashboard data", messages: [{ role: "user"|"model", text, files:[{ mimeType, data(base64) }] }] }
// The server adds the secret GEMINI_API_KEY and talks to Google. The key is
// never sent to the browser.
import { guard, json, geminiConfig } from '../lib/auth.mjs';

export const config = { path: '/api/chat' };

const MAX_BODY = 5_500_000; // stay under Netlify's 6 MB request limit
const FILE_TYPES = /^(image\/(png|jpeg|webp|heic|heif)|application\/pdf|text\/plain)$/;

export default async (req) => {
  const blocked = await guard(req);
  if (blocked) return blocked;
  const cfg = await geminiConfig();
  const key = cfg.key;
  const model = () => cfg.model;

  if (req.method === 'GET') return json(200, { ok: true, model: model(), keySet: key.length > 10 });
  if (req.method !== 'POST') return json(405, { code: 'bad_request', error: 'Use POST.' });
  if (!key) return json(500, { code: 'config', error: 'Gemini isn’t connected yet. Open Settings › Connections and tap Gemini to connect it.' });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { code: 'too_large', error: 'That was too much to send at once. Try fewer or smaller files.' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { code: 'bad_request', error: 'The request couldn’t be read.' }); }

  // Build Gemini "contents": user/model turns, merging back-to-back turns of the same role.
  const contents = [];
  for (const m of (Array.isArray(body.messages) ? body.messages : []).slice(-30)) {
    const role = m && m.role === 'model' ? 'model' : 'user';
    const parts = [];
    if (m && m.text) parts.push({ text: String(m.text).slice(0, 200_000) });
    for (const f of (m && Array.isArray(m.files) ? m.files : []).slice(0, 8)) {
      if (f && FILE_TYPES.test(f.mimeType) && typeof f.data === 'string') parts.push({ inlineData: { mimeType: f.mimeType, data: f.data } });
    }
    if (!parts.length) continue;
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts); else contents.push({ role, parts });
  }
  while (contents.length && contents[0].role !== 'user') contents.shift();
  if (!contents.length || contents[contents.length - 1].role !== 'user') return json(400, { code: 'bad_request', error: 'There was no message to send.' });

  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: String(body.system || '').slice(0, 300_000) }] },
    contents,
    // json:true asks Gemini for plain JSON (used for syllabus and job-posting import).
    generationConfig: body.json ? { temperature: 0.1, maxOutputTokens: 8192, responseMimeType: 'application/json' } : { temperature: 0.5, maxOutputTokens: 8192 },
  });
  const base = `https://generativelanguage.googleapis.com/v1beta/models/${model()}`;
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': key };
  const sse = { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' };

  let res;
  try {
    // Streamed answer (shows up word by word in the chat).
    res = await fetch(`${base}:streamGenerateContent?alt=sse`, { method: 'POST', headers, body: payload, signal: req.signal });
    if (res.ok && res.body) return new Response(res.body, { headers: sse });
    // If streaming isn't accepted, ask for the whole answer at once and send it as one chunk.
    if (res.status === 400 || res.status === 404 || res.status === 405) {
      const whole = await fetch(`${base}:generateContent`, { method: 'POST', headers, body: payload, signal: req.signal });
      if (whole.ok) return new Response(`data: ${JSON.stringify(await whole.json())}\n\n`, { headers: sse });
      res = whole;
    }
  } catch (e) {
    if (req.signal && req.signal.aborted) return new Response(null, { status: 499 });
    return json(502, { code: 'upstream_error', error: 'Couldn’t reach Gemini. Try again in a moment.' });
  }

  let detail = '';
  try { const j = await res.json(); detail = (j.error && j.error.message) || ''; } catch {}
  if (res.status === 401 || res.status === 403) return json(502, { code: 'key', error: 'Google rejected your Gemini key. Reconnect Gemini in Settings › Connections with a new key.' });
  if (res.status === 404) return json(502, { code: 'config', error: `The model “${model()}” isn’t available to this key. Reconnect Gemini in Settings › Connections and choose a current model.` });
  if (res.status === 429) return json(429, { code: 'rate_limited', error: 'Gemini’s usage limit was reached. Wait a minute and try again.' });
  return json(502, { code: 'upstream_error', error: 'Gemini couldn’t answer' + (detail ? `: ${detail.slice(0, 300)}` : '.') });
};
