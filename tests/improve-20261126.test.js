const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #583: 끝 날짜에 월이 없어도(10월 1일 ~ 15일) 끝 날짜가 마감일로 뽑힌다. */
test('"10월 1일 ~ 15일" picks the 15th, not the 1st',()=>{
  const L=require('../logic.js');
  for(const t of ['접수기간: 10월 1일 ~ 15일 마감','접수기간: 10월 1일 ~ 15일','지원기간 10월 1일(수) ~ 15일(수) 18:00까지','접수 10월 1일~15일']){
    assert.equal(L.extractDeadline(t,'2026-09-20')?.date,'2026-10-15',t);
  }
});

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
