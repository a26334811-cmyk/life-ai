/* Runs by itself every 10 minutes (Netlify schedule, production site only) and sends the daily-record reminder to
   every phone whose time has come. A phone that is gone (the push service answers 404 or 410) is forgotten, and a
   phone whose own address is refused (a 4xx answer) 5 runs in a row is forgotten too. A missing key, a push service
   that is down or a timeout says nothing about the phone and never counts. An unreadable record is cleaned away.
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

  /* Only a problem that belongs to the phone's own address counts toward forgetting it (a 4xx answer other than
     "try later"). Missing keys, a push service that is down, a timeout or a network error say nothing about the
     phone, so they are logged and tried again on the next run without counting. */
  const countsAgainstPhone = (status) => status >= 400 && status < 500 && status !== 408 && status !== 429;

  /* Writes only the fields this run changed onto the NEWEST record. The phone may have switched the reminder off, changed
     the time or been erased while the message was going out; the old copy read at the start must not bring that back. */
  async function updateMark(key, patch) {
    const latest = await store.get(key, { type: 'json' });
    if (!latest) return;
    await store.setJSON(key, { ...latest, ...patch });
  }

  async function handleOne(key) {
    result.checked += 1;
    let record;
    try { record = await store.get(key, { type: 'json' }); }
    catch (e) { await store.delete(key).catch(() => {}); result.removed += 1; return; } // unreadable: it can never work
    if (!record || !core.cleanSubscription({ endpoint: record.endpoint, keys: record.keys })) {
      await store.delete(key); result.removed += 1; return;
    }
    if (core.isStale(record, now)) { await store.delete(key); result.removed += 1; return; }
    const due = core.dueDate(record, now);
    if (!due) return;
    try {
      await sendPush({ endpoint: record.endpoint, keys: record.keys }, core.buildPayload(record));
    } catch (e) {
      const status = Number(e && e.statusCode);
      console.error('[push-send] push failed', e && e.name, status || '');
      if (status === 404 || status === 410) { await store.delete(key); result.removed += 1; return; }
      if (!countsAgainstPhone(status)) { result.failed += 1; return; }
      const fails = (Number(record.failCount) || 0) + 1;
      if (fails >= MAX_FAILS) { await store.delete(key); result.removed += 1; }
      else { await updateMark(key, { failCount: fails }); result.failed += 1; }
      return;
    }
    result.sent += 1;
    // The message is gone. If only the "sent" mark cannot be saved, say so but do not treat it as a failed send.
    try { await updateMark(key, { lastSent: due, failCount: 0 }); }
    catch (e) { console.error('[push-send] could not save the sent mark', e && e.name); result.markFailed = (result.markFailed || 0) + 1; }
  }

  for (let i = 0; i < keys.length; i += BATCH) {
    if (Date.now() - started > BUDGET_MS) { result.skipped = keys.length - i; break; }
    await Promise.all(keys.slice(i, i + BATCH).map(key => handleOne(key).catch(e => { console.error('[push-send] run error', e && e.name); result.failed += 1; })));
  }
  return json(200, result);
};
