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

test('if no touch ever happens the sound alarm still falls back to vibration', () => {
  const t = soundApp('sound');
  finishTimer(t.a);
  assert.equal(t.log.started, 0);
  assert.equal(t.vibrations.length, 1);
});
