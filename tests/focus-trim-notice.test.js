const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #637: the "old records were dropped" notice must not be painted over by the "focus finished" one. */
const FILL="for(let i=0;i<LifeLogic.FOCUS_HISTORY_LIMIT;i++)focusHistory().push({date:'2026-05-01',minutes:25,category:'study',completedAt:'2026-05-01T00:00:'+String(i).padStart(2,'0')+'.000Z'})";

test('when a finished session pushes old records out, the finished message itself says so',()=>{
  const a=createApp();
  a.run(FILL);
  a.run('focusStartPause()');
  a.clock.now+=25*60*1000+500;
  a.tick();
  const last=a.toasts[a.toasts.length-1];
  assert.match(last,/집중 시간이 끝났어요/);
  assert.match(last,/오래된 기록 일부를 정리했어요\. 백업을 권해요/);
  assert.ok(a.toastMinMs[a.toasts.length-1]>=6000,'long enough to read');
  assert.equal(a.toasts.filter(m=>/정리했어요/.test(m)).length,1,'said once, not in a toast that is covered at once');
});

test('a normal finished session does not mention trimming',()=>{
  const a=createApp();
  a.run('focusStartPause()');
  a.clock.now+=25*60*1000+500;
  a.tick();
  const last=a.toasts[a.toasts.length-1];
  assert.match(last,/집중 시간이 끝났어요/);
  assert.doesNotMatch(last,/정리했어요/);
});

test('a timer that ended while the app was closed also says old records were trimmed',()=>{
  const a=createApp();
  a.run('focusStartPause()');
  const deadline=a.saved().focusRun.deadline;
  const saved=a.saved();
  saved.focusHistory=Array.from({length:a.run('LifeLogic.FOCUS_HISTORY_LIMIT')},(_,i)=>({date:'2026-05-01',minutes:25,category:'study',completedAt:'2026-05-01T00:00:'+String(i%60).padStart(2,'0')+'.'+String(i).padStart(3,'0')+'Z'}));
  const b=createApp(JSON.stringify(saved),{now:deadline+60*1000});
  assert.match(b.run('startupNotice'),/25분 집중이 끝났어요/);
  assert.match(b.run('startupNotice'),/오래된 기록 일부를 정리했어요\. 백업을 권해요/);
});
