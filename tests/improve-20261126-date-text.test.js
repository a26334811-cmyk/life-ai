const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #602: 일정 안내의 날짜는 '11월 26일 (목)'처럼 보이고, 오늘·내일은 글자로 적는다. 기본 시계는 2026-05-10(일). */
test('plannerDateText는 월·일·요일로 보여 주고 오늘·내일은 글자로 붙인다',()=>{
  const a=createApp();
  assert.equal(a.run("plannerDateText('2026-05-10')"),'오늘 5월 10일 (일)');
  assert.equal(a.run("plannerDateText('2026-05-11')"),'내일 5월 11일 (월)');
  assert.equal(a.run("plannerDateText('2026-05-16')"),'5월 16일 (토)');
  assert.equal(a.run("plannerDateText('2027-01-03')"),'2027년 1월 3일 (일)');
  assert.equal(a.run("plannerDateText('이상한 값')"),'이상한 값');
  assert.equal(a.run("plannerDateText('')"),'');
});

test('선택한 날짜 일정 제목과 앞으로 7일 브리핑에 2026-05-12 같은 모양이 나오지 않는다',()=>{
  const a=createApp();
  a.run("plannerEntries().push({id:'e1',title:'자기소개서 쓰기',date:'2026-05-12',repeat:'none',priority:'high'});plannerSelected='2026-05-12';renderCalendar()");
  const html=a.el('calendarContent').innerHTML;
  assert.match(html,/📍 5월 12일 \(화\) 일정/);
  assert.match(html,/🔔 5월 12일 \(화\) · 자기소개서 쓰기/);
  assert.match(html,/<p class="meta">5월 12일 \(화\) · 자기소개서 쓰기<\/p>/);
  assert.doesNotMatch(html,/📍 2026-05-12/);
  assert.doesNotMatch(html,/🔔 2026-05-12/);
});

test('최근 집중 기록의 날짜도 읽기 쉬운 모양으로 나온다',()=>{
  const a=createApp();
  a.run("focusHistory().push({date:'2026-05-09',minutes:25,category:'study',completedAt:'2026-05-09T01:00:00.000Z'})");
  const html=a.run('focusHistoryHTML()');
  assert.match(html,/5월 9일 \(토\) · .*· 25분/);
});
