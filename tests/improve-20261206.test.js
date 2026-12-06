const {test}=require('node:test');
const assert=require('node:assert/strict');
const harness=require('./helpers/app-harness.js');
const {createApp,html}=harness;

const section=id=>html.match(new RegExp('<section id="'+id+'"[\\s\\S]*?</section>'))[0];

/* #697: a timer that ended while the phone was on another app is recorded when the app comes back to the screen. */
test('returning to the screen records a timer that ended in the background exactly once',()=>{
  const a=createApp(undefined,{hidden:true});
  a.run('focusStartPause()');
  assert.equal(a.run('focusRunning'),true);
  a.clock.now+=25*60*1000+500; // time passes while hidden; no timer callback runs
  a.fire('visibilitychange');
  assert.equal(a.run('focusHistory().length'),0,'still hidden: nothing is recorded yet');
  a.context.document.hidden=false;
  a.fire('visibilitychange');
  assert.equal(a.run('focusHistory().length'),1,'visible again: the finished timer is recorded');
  assert.equal(a.run('focusRunning'),false);
  a.fire('visibilitychange');
  assert.equal(a.run('focusHistory().length'),1,'a second visibilitychange does not record it again');
});

/* #725: the home "오늘 할 일" card also shows today's focus minutes (schedule and habit counts were already there). */
test('home shows how many minutes were focused today, with and without schedule items', () => {
  const a = createApp(JSON.stringify({ mainGoal: 'x', goalType: 'cert', focusHistory: [
    { date: '2026-05-10', minutes: 25, category: 'study', completedAt: '2026-05-10T01:00:00.000Z' },
    { date: '2026-05-10', minutes: 30, category: 'study', completedAt: '2026-05-10T02:00:00.000Z' },
    { date: '2026-05-09', minutes: 50, category: 'study', completedAt: '2026-05-09T02:00:00.000Z' }] }));
  a.run("go('home')");
  assert.match(a.el('homeContent').innerHTML, /오늘 집중 55분/, 'empty day: only today counts');
  a.run("state.habits=[{id:'h1',name:'운동',createdAt:'2026-05-01',checks:[]}];renderHome()");
  const html = a.el('homeContent').innerHTML;
  assert.match(html, /오늘 할 일 <span class="meta">0\/1</);
  assert.match(html, /오늘 집중 55분/);
});

/* #712 / #714: user-facing wording on the opportunities and certificate screens. */
test('the opportunities screen has no developer wording and the certificate screen says what it does',()=>{
  const opp=section('opportunities');
  assert.doesNotMatch(opp,/프로토타입|예시 데이터|테스트/);
  assert.match(opp,/내 목표와 저장한 공고를 바탕으로 기회를 모아 보여 드려요/);
  const cert=section('cert');
  assert.match(cert,/자격증 이름을 검색해 시험일정을 확인하는 화면이에요/);
  assert.doesNotMatch(cert,/내 목표와 연결된 자격정보를 확인하는 화면이에요/);
});
