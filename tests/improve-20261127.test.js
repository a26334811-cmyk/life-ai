const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('./helpers/app-harness.js');

/* #607 MY screen tells that search words and pasted links go through the server */
test('MY screen says search words and pasted links go through the server, and that the app does not keep them', () => {
  const a = createApp(JSON.stringify({ mainGoal: '전기기사', goalType: 'cert' }));
  a.run('renderMy()');
  const html = a.el('myContent').innerHTML;
  assert.match(html, /서버를 거쳐 고용24·Q-Net·해당 사이트로 보내져요/);
  assert.match(html, /따로 저장하지 않아요/);
  assert.match(html, /지금 입력한 정보만 추천에 사용하고 있어요/);
});

/* #609 sound alarm: a reopened timer, or a timer switched to sound while running, is prepared by the first touch */
const NOW = Date.parse('2026-05-10T03:00:00Z');
function soundApp(alarm) {
  const log = { created: 0, started: 0, instances: [] };
  class FakeAudioContext {
    constructor() { log.created++; this.state = 'suspended'; this.currentTime = 0; this.destination = {}; log.instances.push(this); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createOscillator() { return { frequency: {}, connect: g => g, start() { log.started++; }, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: d => d }; }
  }
  const saved = JSON.stringify({ focusSettings: { minutes: 25, alarm }, focusRun: { status: 'running', deadline: NOW + 60000, minutes: 25, category: 'study' } });
  const a = createApp(saved, { now: NOW });
  a.context.window = { AudioContext: FakeAudioContext };
  const vibrations = [];
  a.context.navigator.vibrate = p => { vibrations.push(p); return true; };
  return { a, log, vibrations };
}
const finishTimer = a => { a.clock.now += 26 * 60000; a.tick(); };

test('a reopened timer with the sound alarm rings after the first touch on the screen', () => {
  const t = soundApp('sound');
  assert.equal(t.log.created, 0, 'nothing is created before a touch');
  t.a.fire('pointerdown');
  assert.equal(t.log.created, 1);
  t.a.fire('touchend'); t.a.fire('keydown');
  assert.equal(t.log.created, 1, 'prepared only once');
  finishTimer(t.a);
  assert.equal(t.log.started, 1, 'tone is played');
  assert.equal(t.vibrations.length, 0);
});

test('switching the alarm to sound while a timer runs prepares the sound right away', () => {
  const t = soundApp('vibrate');
  t.a.fire('pointerdown');
  assert.equal(t.log.created, 0, 'vibrate mode never touches the sound device');
  t.a.run("focusChangeAlarm('sound')");
  assert.equal(t.log.created, 1);
  finishTimer(t.a);
  assert.equal(t.log.started, 1);
});

/* #621 no look-behind rule "(?<!" / "(?<=": Safari before 16.4 cannot even read a file that has one */
const fs = require('node:fs');
const path = require('node:path');
test('the files the phone loads at start have no look-behind regular expression', () => {
  for (const f of ['logic.js', 'sw.js', 'index.html']) {
    const text = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.doesNotMatch(text, /\(\?<[!=]/, f + ' must not use a look-behind rule');
  }
});
test('deadline reading still works at the edges now that the character before a date is read by hand', () => {
  const L = require('../logic.js');
  const read = t => { const r = L.extractDeadline(t, '2026-11-16'); return r && r.date; };
  assert.equal(read('26.11.30 마감'), '2026-11-30', 'date at the very start of the text');
  assert.equal(read('11.30 마감까지'), '2026-11-30', 'short date at the very start');
  assert.equal(read('마감 11.30까지'), '2026-11-30');
  assert.equal(read('접수 26.11.20-26.11.30 마감'), '2026-11-30', 'a hyphen before is allowed');
  assert.equal(read('\n마감:26.11.30'), '2026-11-30', 'after a newline / colon');
  assert.equal(read('학점 3.5 이상'), null, 'a number like 3.5 with no clue is not a date');
  assert.equal(read('마감 1.26.11.30'), null, 'a dot right before rules it out');
  assert.equal(read('마감 1226.11.30'), null, 'a digit right before rules it out');
  const r = L.extractDeadline('지원 접수 마감 26.11.30(월) 18:00', '2026-11-16');
  assert.equal(r.time, '18:00');
  assert.equal(r.snippet && r.snippet.includes('26.11.30'), true, 'the found position is still the date itself');
});

/* #611 coming back to the exam-schedule screen keeps the chosen certificate and does not ask the server again */
const flush = () => new Promise(r => setImmediate(r));
function certApp(fetchImpl) {
  const urls = [];
  const a = createApp(JSON.stringify({ mainGoal: '전기기사 준비', goalType: 'cert', parsedGoal: { raw: '전기기사 준비', type: 'cert', subject: '전기기사' } }),
    { fetch: async url => { urls.push(url); return fetchImpl(url); } });
  a.el('certYear').options = [];
  return { a, urls };
}
test('coming back to the cert screen after a failed schedule lookup keeps the chosen cert and sends nothing', async () => {
  const t = certApp(() => { throw new TypeError('Failed to fetch'); });
  t.a.run('initCertSearch()');
  t.a.advance(400); await flush();
  const before = t.urls.length;
  t.a.run("chooseCert({dataset:{name:'전기기사',code:'1150'}})");
  await flush();
  assert.equal(t.urls.length, before + 1, 'the schedule lookup asked once');
  assert.match(t.a.el('liveCertStatus').innerHTML, /불러오지 못했어요/);
  t.a.run('initCertSearch()');       // leave and come back
  t.a.advance(400); await flush();
  assert.equal(t.urls.length, before + 1, 'no new request');
  assert.equal(t.a.el('certSearchInput').dataset.code, '1150', 'the chosen cert stays');
  assert.match(t.a.el('liveCertStatus').innerHTML, /불러오지 못했어요/, 'the screen is left as it was');
});
test('typing in the cert search box still clears the chosen cert and searches again', async () => {
  const t = certApp(url => ({ ok: true, json: async () => ({ items: [{ name: '전기기능사', code: '1160' }] }) }));
  t.a.run('initCertSearch()');
  t.a.advance(400); await flush();
  t.a.el('certSearchInput').value = '전기기사'; t.a.el('certSearchInput').dataset.code = '1150';
  const before = t.urls.length;
  t.a.el('certSearchInput').value = '전기기능';   // the user edits the text
  t.a.run('searchCertNames()');
  assert.equal(t.a.el('certSearchInput').dataset.code, '', 'the choice is cleared');
  t.a.advance(400); await flush();
  assert.equal(t.urls.length, before + 1, 'a new search was sent');
});

test('if no touch ever happens the sound alarm still falls back to vibration', () => {
  const t = soundApp('sound');
  finishTimer(t.a);
  assert.equal(t.log.started, 0);
  assert.equal(t.vibrations.length, 1);
});
