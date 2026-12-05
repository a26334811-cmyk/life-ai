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

/* #695 – a new monthly item starting on the 31st, made through the form, shows on Feb 28
   (the other new-item cases are already covered in behavior.test.js) */
test('a new monthly item starting on the 31st is saved by plannerSave and shows on the last day of February',async()=>{
  const a=createApp(undefined,{now:Date.parse('2026-01-20T03:00:00Z')});
  const form={plannerTitle:'월말 정산',plannerDate:'2026-01-31',plannerTime:'',plannerCategory:'personal',plannerRepeat:'monthly',plannerUntil:'',plannerPriority:'normal'};
  for(const [id,value] of Object.entries(form))a.el(id).value=value;
  await a.run('plannerSave()');
  assert.equal(a.saved().plannerEntries.length,1);
  assert.equal(a.saved().plannerEntries[0].repeat,'monthly');
  const titles=date=>JSON.parse(a.run(`JSON.stringify(plannerForDate('${date}').map(e=>e.title))`));
  assert.deepEqual(titles('2026-02-28'),['월말 정산']);
  assert.deepEqual(titles('2026-02-27'),[]);
  assert.deepEqual(titles('2026-04-30'),['월말 정산']);
});
