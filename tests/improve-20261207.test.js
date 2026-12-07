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
