// Shared helpers for Shai's Life HQ server functions.
// Every request (except viewing an uploaded photo by its secret link, and
// Google's sign-in return trip) must carry your passcode.
// The passcode is created on the site the first time it's opened (stored as a
// salted hash, never as plain text). Setting APP_PASSCODE in Netlify still works
// and takes priority.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

// Private server-side store for the passcode hash, your Gemini key and Google tokens.
export const secrets = () => getStore({ name: 'life-hq-secrets', consistency: 'strong' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => createHash('sha256').update(String(s)).digest();

async function savedPass() {
  try { return await secrets().get('passcode', { type: 'json' }); } catch { return null; }
}

// 'env' (set in Netlify), 'saved' (created on the site) or 'none' (not set up yet).
export async function passcodeState() {
  if ((process.env.APP_PASSCODE || '').length >= 8) return 'env';
  return (await savedPass()) ? 'saved' : 'none';
}

// true / false, or null when no passcode exists yet.
export async function checkPass(given) {
  const env = process.env.APP_PASSCODE || '';
  if (env.length >= 8) return timingSafeEqual(sha(given), sha(env));
  const p = await savedPass();
  if (!p) return null;
  const h = scryptSync(String(given), Buffer.from(p.salt, 'base64'), 32);
  return timingSafeEqual(h, Buffer.from(p.hash, 'base64'));
}

export async function setPass(pass) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(pass), salt, 32);
  await secrets().setJSON('passcode', { salt: salt.toString('base64'), hash: hash.toString('base64'), at: new Date().toISOString() });
}

// Returns null when the request may continue, or a Response to send back.
export async function guard(req) {
  const ok = await checkPass(req.headers.get('x-hq-key') || '');
  if (ok === null) return json(428, { code: 'setup', error: 'Create your passcode to finish setting up.' });
  if (!ok) {
    await sleep(800); // slows down passcode guessing
    return json(401, { code: 'auth', error: 'Wrong passcode.' });
  }
  return null;
}

// ---- Gemini key: from Netlify (GEMINI_API_KEY) or saved from the Connect button ----
export async function geminiConfig() {
  let saved = null;
  try { saved = await secrets().get('gemini', { type: 'json' }); } catch {}
  const key = process.env.GEMINI_API_KEY || (saved && saved.key) || '';
  const model = (process.env.GEMINI_MODEL || (saved && saved.model) || 'gemini-3.5-flash-lite').replace(/[^a-z0-9.\-]/gi, '');
  return { key, model, source: process.env.GEMINI_API_KEY ? 'netlify' : saved ? 'saved' : '' };
}
