/* Runs by itself every 10 minutes (Netlify schedule, production site only) and sends the daily-record reminder to
   every phone whose time has come. A phone that is gone (the push service answers 404 or 410) is forgotten, and a
   phone that failed 5 runs in a row for other reasons is forgotten too, so a dead address cannot slow every run.
   The "sent today" date is written only AFTER the push service accepted the message, so a failed or cut-off run
   simply tries again on the next one. Phones are handled in small groups at the same time, and the run stops
   starting new groups after about 20 seconds (a scheduled function is cut off at 30). */
import core from './lib/push-core.js';
import { openStore, nowMs, sendPush, json } from './lib/push-runtime.mjs';

export const config = { schedule: '*/10 * * * *' };

const BATCH = 10;
const BUDGET_MS = 20000;
const MAX_FAILS = 5;

export default async () => {
  const store = await openStore();
  const started = Date.now();
  const now = nowMs();
  const today = core.koreaNow(now).date;
  const result = { checked: 0, sent: 0, removed: 0, failed: 0 };
  const listing = await store.list();
  const keys = (listing.blobs || []).map(item => item.key);

  async function handleOne(key) {
    result.checked += 1;
    let record;
    try { record = await store.get(key, { type: 'json' }); } catch (e) { return; }
    if (!record || !core.cleanSubscription({ endpoint: record.endpoint, keys: record.keys })) {
      await store.delete(key); result.removed += 1; return;
    }
    if (!core.isDue(record, now)) return;
    try {
      await sendPush({ endpoint: record.endpoint, keys: record.keys }, core.buildPayload(record));
      result.sent += 1;
      await store.setJSON(key, { ...record, lastSent: today, failCount: 0 });
    } catch (e) {
      const status = Number(e && e.statusCode);
      console.error('[push-send] push failed', e && e.name, status || '');
      const fails = (Number(record.failCount) || 0) + 1;
      if (status === 404 || status === 410 || fails >= MAX_FAILS) { await store.delete(key); result.removed += 1; }
      else { await store.setJSON(key, { ...record, failCount: fails }); result.failed += 1; }
    }
  }

  for (let i = 0; i < keys.length; i += BATCH) {
    if (Date.now() - started > BUDGET_MS) { result.skipped = keys.length - i; break; }
    await Promise.all(keys.slice(i, i + BATCH).map(key => handleOne(key).catch(e => { console.error('[push-send] run error', e && e.name); result.failed += 1; })));
  }
  return json(200, result);
};
