const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #738: every save that shows a "saved" message must show the failure notice instead when storage refuses. */
const saved=t=>/바꿨어요|추가했어요|미뤘어요|저장했어요|만들었어요/.test(t);

test('a failed save does not say "done" for quick add, postpone, habit rename, favorite cert or cert goal',async()=>{
  const opts={};
  const a=createApp(undefined,opts);
  // set up working data first (saves still work)
  a.run("plannerEntries().push({id:'p1',title:'치과',date:'2026-05-10',time:'',category:'personal',repeat:'none',until:'',priority:'normal',done:false})");
  a.run("habitEntries().push({id:'h1',name:'물 마시기',createdAt:'2026-05-01',checks:[]})");
  a.run('persistState()');
  const before=a.run('JSON.stringify([state.plannerEntries,state.habits,state.favoriteCerts||[]])');

  opts.failSave=true;
  a.el('plannerQuickTitle').value='새 일정';
  a.run('plannerQuickAdd()');
  a.run("plannerPostpone('p1')");
  opts.answer='새 이름';
  await a.run("habitRename('h1')");
  a.el('certSearchInput').value='정보처리기사';a.el('certSearchInput').dataset.code='1320';
  a.run('saveFavoriteCert()');
  a.el('certSearchInput').value='전기기사';
  a.run('startCertGoal()');

  assert.equal(a.toasts.filter(saved).length,0,a.toasts.join('|'));
  assert.ok(a.toasts.filter(t=>/저장하지 못했어요/.test(t)).length>=5,a.toasts.join('|'));
  // the form-style saves roll the in-memory change back so a retry does not duplicate it
  const after=a.run('JSON.stringify([state.plannerEntries,state.habits,state.favoriteCerts||[]])');
  assert.equal(after,before);
});

test('when storage works, those five saves still show their confirmation',async()=>{
  const a=createApp();
  a.run("plannerEntries().push({id:'p1',title:'치과',date:'2026-05-10',time:'',category:'personal',repeat:'none',until:'',priority:'normal',done:false})");
  a.run("habitEntries().push({id:'h1',name:'물 마시기',createdAt:'2026-05-01',checks:[]})");
  a.el('plannerQuickTitle').value='새 일정';
  a.run('plannerQuickAdd()');
  a.run("plannerPostpone('p1')");
  assert.ok(a.toasts.some(t=>/오늘 일정에 추가했어요/.test(t)),a.toasts.join('|'));
  assert.ok(a.toasts.some(t=>/미뤘어요/.test(t)),a.toasts.join('|'));
  a.el('certSearchInput').value='정보처리기사';a.el('certSearchInput').dataset.code='1320';
  a.run('saveFavoriteCert()');
  assert.ok(a.toasts.some(t=>/관심 자격증 목록에 저장했어요/.test(t)),a.toasts.join('|'));
});

/* #741: the restore question names the backup (day, record counts) beside the current records. */
test('restore question shows the backup day and counts next to the current ones',()=>{
  const L=require('../logic.js');
  const mk=(p,h,f)=>({plannerEntries:Array(p).fill({}),habits:Array(h).fill({}),focusHistory:Array(f).fill({})});
  const text=L.backupConfirmText(mk(12,3,40),'2026-11-20T03:00:00.000Z',mk(14,4,50));
  assert.match(text,/백업 만든 날: 2026-11-20 · 일정 12개·습관 3개·집중 기록 40개/);
  assert.match(text,/지금 기록: 일정 14개·습관 4개·집중 기록 50개/);
  assert.doesNotMatch(text,/⚠/);
  assert.match(L.backupConfirmText(mk(1,0,0),'2026-11-20T03:00:00.000Z',mk(14,4,50)),/⚠.*훨씬 적어요/);
  assert.match(L.backupConfirmText(mk(1,0,0),'',mk(1,0,0)),/백업 만든 날: 알 수 없음/);
});

test('readBackup passes along the day the backup was made, and the restore dialog uses it',async()=>{
  const L=require('../logic.js');
  // a real backup file made by the app, then restored in another app that holds one habit
  const maker=createApp(undefined,{downloads:true,search:'',now:Date.parse('2026-11-20T03:00:00Z')});
  maker.run("habitEntries().push({id:'h9',name:'걷기',createdAt:'2026-11-01',checks:[]})");
  maker.run('exportLifeAIBackup()');
  const raw=maker.downloads[0].text;
  const r=L.readBackup(raw);
  assert.equal(r.ok,true);
  assert.equal(r.exportedAt,'2026-11-20T03:00:00.000Z');
  const asked=[];
  const a=createApp(undefined,{search:'',confirm:m=>{asked.push(m);return false;}});
  a.run("habitEntries().push({id:'h1',name:'물',createdAt:'2026-11-01',checks:[]},{id:'h2',name:'책',createdAt:'2026-11-01',checks:[]})");
  a.context.__input={files:[{size:raw.length,text:async()=>raw}]};
  await a.run('importLifeAIBackup(__input)');
  assert.equal(asked.length,1);
  assert.match(asked[0],/백업 만든 날: 2026-11-20 · 일정 0개·습관 1개/);
  assert.match(asked[0],/지금 기록: 일정 0개·습관 2개/);
});
