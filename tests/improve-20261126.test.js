const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #580 */
test('opening the calendar after midnight moves the selected day to the new today',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}));
  a.run('renderCalendar()');
  const before=a.run('plannerSelected');
  a.clock.now+=24*3600*1000;
  a.run('renderCalendar()'); // visibilitychange 없이 일정 탭만 다시 열었을 때
  assert.notEqual(a.run('plannerSelected'),before);
  assert.equal(a.run('plannerSelected'),a.run('koreaToday()'));
});

test('a day the user picked by hand is kept after midnight',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}));
  a.run('renderCalendar()');
  a.run("plannerSelect('2026-05-20')");
  a.clock.now+=24*3600*1000;
  a.run('renderCalendar()');
  assert.equal(a.run('plannerSelected'),'2026-05-20');
});
