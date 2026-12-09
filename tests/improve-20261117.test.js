const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #62 */
test('home first-card reason is a sentence for every goal type (never an object)',()=>{
  const a=createApp();
  for(const g of ['job','cert','policy','other']){
    a.run(`state.goalType='${g}'`);
    assert.equal(a.run('typeof priorityReason()'),'string',g);
  }
  a.run("quickGoal('취업 기회 탐색')");
  assert.equal(a.run('state.goalType'),'job');
  a.run('renderHome()');
  assert.doesNotMatch(a.el('homeContent').innerHTML,/\[object Object\]/);
  assert.match(a.run('priorityReason()'),/관심 회사와 공고/);
});

/* #75 */
test('restoring a file that is not a backup shows Korean messages, never the raw JSON error',async()=>{
  const a=createApp();
  const pick=text=>({files:[{size:10,text:typeof text==='function'?text:async()=>text}]});
  await a.run('importLifeAIBackup')(pick('이건 메모장 글이에요'));
  assert.match(a.toasts.at(-1),/백업 파일을 읽지 못했어요\. 앱에서 만든 life-ai-backup-날짜\.json/);
  await a.run('importLifeAIBackup')(pick('{"hello":1}'));
  assert.equal(a.toasts.at(-1),'올바른 life-ai 백업 파일이 아니에요.');
  await a.run('importLifeAIBackup')(pick(()=>{throw new TypeError('Unexpected token x');}));
  assert.equal(a.toasts.at(-1),'백업 파일을 읽지 못했어요. 다시 시도해 주세요.');
  for(const t of a.toasts)assert.doesNotMatch(t,/Unexpected|JSON|token/);
});

/* #74 */
/* #78 */
test('job goal home card describes what the button really opens',()=>{
  const a=createApp();
  a.run("quickGoal('취업 기회 탐색')");
  const action=JSON.parse(a.run('JSON.stringify(currentAction())'));
  assert.equal(action.cta,'공고 관리 열기');
  assert.doesNotMatch(action.desc,/예시/);
  assert.match(action.desc,/마감일과 준비 목록/);
  a.run('renderHome()');
  assert.match(a.el('homeContent').innerHTML,/공고 관리 열기/);
  assert.doesNotMatch(a.el('homeContent').innerHTML,/추천 기회 보기|예시 기회/);
});

/* #72 */
const feedWithCards=a=>{
  const feed=a.el('opportunityFeed');
  let cards=[];
  feed.querySelectorAll=()=>{
    cards=[...feed.innerHTML.matchAll(/<div class="card opportunity"(?: data-kind="(\w+)")?>(.*?)<\/div>/g)].map(m=>({
      dataset:{kind:m[1]},style:{},querySelector:()=>({textContent:(m[2].match(/<span class="tag">([^<]*)<\/span>/)||[])[1]||''})}));
    return cards;
  };
  return feed;
};
test('job goal: the opportunity screen shows the job card under All and Job, and explains an empty kind precisely',()=>{
  const a=createApp();
  a.run("quickGoal('취업 기회 탐색')");
  const feed=feedWithCards(a);
  a.run("filterOpportunities('all')");
  assert.match(feed.innerHTML,/취업 관리 열기/);
  assert.doesNotMatch(feed.innerHTML,/기회가 없어요|기회는 아직 없어요/);
  a.run("filterOpportunities('job')");
  assert.match(feed.innerHTML,/취업 관리 열기/);
  assert.doesNotMatch(feed.innerHTML,/고용24/,'the Work24 lookup is no longer offered (no key available)');
  a.run("filterOpportunities('cert')");
  assert.match(feed.innerHTML,/이 종류의 기회는 아직 없어요/);
  assert.doesNotMatch(feed.innerHTML,/취업 관리 열기/);
});

/* #71 */
test('the certificate screen back button returns to the screen the user came from',()=>{
  const a=createApp();
  a.el('certYear').options=[{}];a.el('certSearchInput').value='x';a.run('searchCertNames=function(){}');
  a.run("go('my');go('cert');go('cert');historyBack()");
  assert.equal(a.run('currentScreen'),'my');
  a.run("go('calendar');go('cert');historyBack()");
  assert.equal(a.run('currentScreen'),'calendar');
  a.run("go('home');go('cert');historyBack()");
  assert.equal(a.run('currentScreen'),'home');
  const b=createApp();
  b.run("historyBack()");
  assert.equal(b.run('currentScreen'),'home','falls back to home when nothing came before');
});

/* #60 */
const status=a=>a.el('postingFetchStatus').textContent;
test('pasting text with a deadline when the deadline box is already filled says what the text says',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-11-16T03:00:00Z')});
  a.el('postingDeadline').value='2026-12-25';
  a.el('postingPaste').value='접수기간 2026.11.10(월) ~ 2026.11.30(일) 18:00';
  a.run('fillPostingFromPaste()');
  assert.equal(a.el('postingDeadline').value,'2026-12-25','typed value is kept');
  assert.doesNotMatch(status(a),/찾지 못했어요/);
  assert.match(status(a),/글에는 마감일이 2026-11-30로 적혀 있어요. 지금 입력한 값과 달라요/);
  const b=createApp(undefined,{now:Date.parse('2026-11-16T03:00:00Z')});
  b.el('postingDeadline').value='2026-11-30';
  b.el('postingPaste').value='접수기간 2026.11.10(월) ~ 2026.11.30(일) 18:00';
  b.run('fillPostingFromPaste()');
  assert.doesNotMatch(status(b),/찾지 못했어요/);
  assert.match(status(b),/입력한 값과 같아요/);
});

/* 2026-12-09: the Work24 job lookup was taken out (no key can be had, so it never worked). Saved postings and link reading stay. */
test('the Work24 lookup is gone from every screen, while saving postings and reading links stay',()=>{
  const {html}=require('./helpers/app-harness.js');
  assert.doesNotMatch(html,/liveJobs|loadLiveJobs|고용24 공고 조회|고용24 실제 공고|liveJobStatus/);
  assert.doesNotMatch(html,/work24-jobs/,'the page never calls the Work24 server function');
  assert.match(html,/onclick="go\('jobHub'\)">관심 회사·지원 현황/,'job management is still on the home screen');
  assert.match(html,/fillPostingFromUrl/,'reading a posting link still works');
});
