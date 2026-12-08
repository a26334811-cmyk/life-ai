const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp,html}=require('./helpers/app-harness.js');

/* Fixes from the 2026-12-08 review of candidates that were still open. */

test('a goal chosen on the support screen is a support goal (#1007)',()=>{
  for(const title of ['취업·구직 지원 찾기','청년 생활지원 찾기','창업 지원 찾기','나에게 맞는 지원 찾기']){
    const a=createApp();
    a.el('policyStart').classList={contains:c=>c==='active',add(){},remove(){},toggle(){}};
    a.run(`quickGoal('${title}')`);
    assert.equal(a.run('state.goalType'),'policy',title);
  }
  const typed=createApp();
  typed.run("quickGoal('매일 운동하기')");
  assert.notEqual(typed.run('state.goalType'),'policy','other screens keep guessing from the words');
});

test('Work24 dates written as yy-mm-dd show the date and the D-day (#1016)',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-12-08T03:00:00Z')});
  assert.equal(a.run("fmtDate('26-12-31')"),'2026.12.31');
  assert.equal(a.run("daysUntil('26-12-31')"),'D-23');
  assert.equal(a.run("daysUntil('20261210')"),'D-2');
  assert.equal(a.run("daysUntil('채용시까지')"),'');
  assert.equal(a.run("fmtDate('채용시까지')"),'채용시까지');
});

const fill=(a,v)=>{for(const [id,val] of Object.entries(v))a.el(id).value=val;};

test('turning a ticked one-time entry into a repeating one keeps that day ticked, and back (#1085)',async()=>{
  const a=createApp(JSON.stringify({plannerEntries:[{id:'e1',title:'운동',date:'2026-05-10',repeat:'none',done:true}]}),{choice:'all'});
  await a.run("plannerEdit('e1','2026-05-10')");
  fill(a,{plannerTitle:'운동',plannerDate:'2026-05-10',plannerRepeat:'daily',plannerUntil:''});
  await a.run('plannerSave()');
  const rep=a.run("state.plannerEntries.find(e=>e.id==='e1')");
  assert.equal(rep.repeat,'daily');
  assert.ok(rep.doneDates.includes('2026-05-10'),'the finished day stays finished');
  await a.run("plannerEdit('e1','2026-05-10')");
  fill(a,{plannerTitle:'운동',plannerDate:'2026-05-10',plannerRepeat:'none',plannerUntil:''});
  await a.run('plannerSave()');
  const single=a.run("state.plannerEntries.find(e=>e.id==='e1')");
  assert.equal(single.repeat,'none');
  assert.equal(single.done,true,'the day it sits on was ticked, so it stays done');
});

test('reading another link takes out what the previous link filled in, but keeps what the user typed (#646)',async()=>{
  const replies=[{ok:true,title:'첫 공고',company:'첫 회사',region:'서울',deadline:'2026-12-20',description:''},
                 {ok:true,title:'둘째 공고',company:'',region:'',deadline:'',description:''}];
  const a=createApp(undefined,{now:Date.parse('2026-12-08T03:00:00Z'),fetch:async()=>{const d=replies.shift();return {ok:true,status:200,json:async()=>d};}});
  a.el('postingUrl').value='https://e.com/1';
  await a.run('fillPostingFromUrl()');
  assert.equal(a.el('postingCompany').value,'첫 회사');
  a.el('postingRegion').value='부산'; // the user changed this one
  a.el('postingUrl').value='https://e.com/2';
  await a.run('fillPostingFromUrl()');
  assert.equal(a.el('postingTitle').value,'둘째 공고');
  assert.equal(a.el('postingCompany').value,'','the old company from the first link is gone');
  assert.equal(a.el('postingDeadline').value,'','the old deadline from the first link is gone');
  assert.equal(a.el('postingRegion').value,'부산','what the user typed stays');
});

test('the reset button asks first when something is typed (#952)',async()=>{
  assert.match(html,/onclick="confirmClearPostingForm\(\)">입력 초기화/);
  const keep=createApp(undefined,{confirm:false});
  keep.el('postingCompany').value='삼천리';
  assert.equal(await keep.run('confirmClearPostingForm()'),false);
  assert.equal(keep.el('postingCompany').value,'삼천리');
  const wipe=createApp(undefined,{confirm:true});
  wipe.el('postingCompany').value='삼천리';
  assert.equal(await wipe.run('confirmClearPostingForm()'),true);
  assert.equal(wipe.el('postingCompany').value,'');
  let asked=0;
  const empty=createApp(undefined,{confirm:()=>{asked++;return true;}});
  await empty.run('confirmClearPostingForm()');
  assert.equal(asked,0,'an empty form is cleared without a question');
});

test('the paste result is shown right under the paste box (#1028, #1161)',()=>{
  assert.match(html,/fillPostingFromPaste\(\)">마감일 찾기<\/button><p id="postingPasteStatus"/);
  const a=createApp(undefined,{now:Date.parse('2026-11-16T03:00:00Z')});
  a.el('postingPaste').value='접수 마감 2026.11.30 18:00';
  a.run('fillPostingFromPaste()');
  assert.match(a.el('postingPasteStatus').textContent,/마감일/);
  a.run("postingSetStatus('링크 결과')");
  assert.equal(a.el('postingPasteStatus').textContent,'','a later link result does not leave an old paste note');
});

test('one letter in the certificate search says to type two (#721) and the screen says which certificates it finds (#921)',()=>{
  const a=createApp();
  a.el('certSearchInput').value='전';
  a.run('searchCertNames()');
  assert.match(a.el('certSearchMatches').innerHTML,/두 글자 이상/);
  a.el('certSearchInput').value='';
  a.run('searchCertNames()');
  assert.equal(a.el('certSearchMatches').innerHTML,'');
  assert.match(html,/Q-Net\(한국산업인력공단\)에서 시험을 보는 국가자격만 찾을 수 있어요/);
});

test('the darker report cell keeps readable white text (#1164)',()=>{
  const css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const lum=hex=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
  for(const level of ['high','max']){
    const bg=css.match(new RegExp('\\.insights-day\\.'+level+'\\{background:(#[0-9a-f]{6});color:white'))[1];
    const ratio=1.05/(lum(bg)+0.05);
    assert.ok(ratio>=4.5,level+' contrast '+ratio.toFixed(2));
  }
});
