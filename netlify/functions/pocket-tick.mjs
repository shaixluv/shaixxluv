// Pocket Assistant (step 4): scheduled texts. Netlify runs this every 15 minutes.
// It sends a text only when everything is set up (Twilio, verified phone, your consent, texts switched on),
// the time you chose has just passed, it isn't quiet hours, and that text hasn't gone out today.
// The result of each run is saved so Settings can show when it last ran and what it did.
import { runTick } from '../lib/pocketrun.mjs';
import { smsStore } from '../lib/smslog.mjs';

export const config = { schedule: '*/15 * * * *' };

export default async () => {
  const at = new Date().toISOString();
  let result;
  try { result = await runTick(new Date()); } catch (e) { result = { error: String((e && e.message) || e).slice(0, 200) }; }
  try { await smsStore().setJSON('tick', { at, ...result }); } catch {}
  return new Response('ok');
};
