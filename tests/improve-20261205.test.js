/* Improvements approved on 2026-12-05. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #676 – a device without vibration (iPhone) must not default to the vibration alert */
test('no vibration support: the default focus alert is the sound and the vibrate note warns the user',()=>{
  const a=createApp();
  a.run('delete state.focusSettings');
  assert.equal(a.run('typeof navigator.vibrate'),'undefined','the fake browser has no vibration, like an iPhone');
  assert.equal(a.run('focusSettings().alarm'),'sound');
  // a broken saved value is repaired the same way
  a.run("state.focusSettings.alarm='bogus'");
  assert.equal(a.run('focusSettings().alarm'),'sound');
  // someone who already has "vibrate" saved is told right next to the selector
  a.run("state.focusSettings.alarm='vibrate'");
  assert.match(a.run('focusAlarmDescription()'),/이 기기는 진동이 안 돼요/);
  assert.match(a.run('focusPanelHTML()'),/id="focusAlarmNote">⚠️ 이 기기는 진동이 안 돼요/);
  // choosing another mode updates the note
  a.el('focusAlarmNote');
  a.run("focusChangeAlarm('sound')");
  assert.doesNotMatch(a.el('focusAlarmNote').textContent,/진동이 안 돼요/);
});

test('with vibration support: the default stays vibration and no warning shows',()=>{
  const a=createApp();
  a.context.navigator.vibrate=()=>true;
  a.run('delete state.focusSettings');
  assert.equal(a.run('focusSettings().alarm'),'vibrate');
  assert.doesNotMatch(a.run('focusAlarmDescription()'),/진동이 안 돼요/);
});

test('the finished note stays on the timer card after the end (not only the short toast)',()=>{
  const a=createApp(JSON.stringify({focusSettings:{minutes:25,alarm:'sound'},focusRun:{status:'running',deadline:Date.parse('2026-05-10T03:00:00Z')+60000,minutes:25,category:'study'}}));
  a.clock.now+=26*60000;a.tick();
  assert.match(a.run('focusPanelHTML()'),/집중을 마쳤어요/);
});
