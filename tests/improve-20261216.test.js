const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp,html}=require('./helpers/app-harness.js');
const L=require('../logic.js');

/* Fixes from the 2026-12-16 review (candidates #1299 and later). */
const NOW=Date.parse('2026-05-10T03:00:00Z'); // 2026-05-10 12:00 Korea time
const app=(state,opts={})=>{opts.now=opts.now||NOW;return createApp(JSON.stringify(Object.assign({mainGoal:'x'},state||{})),opts);}; // opts is passed as it is, so a test can switch failSave on later
const fillForm=(a,v)=>{
  a.el('plannerTitle').value=v.title;a.el('plannerDate').value=v.date;a.el('plannerTime').value=v.time||'';
  a.el('plannerCategory').value=v.category||'personal';a.el('plannerRepeat').value=v.repeat||'none';
  a.el('plannerUntil').value=v.until||'';a.el('plannerPriority').value=v.priority||'normal';
};

/* #1300 #1301 */
test('"this one only" can move past the series end date without a warning, and "all" keeps the start date that was typed',async()=>{
  const a=app({plannerEntries:[{id:'s',title:'스터디',date:'2026-05-04',time:'',category:'personal',repeat:'weekly',until:'2026-05-31',priority:'normal'}]},{choice:'one'});
  await a.run("plannerEdit('s','2026-05-11')");
  fillForm(a,{title:'스터디',date:'2026-06-08',repeat:'weekly',until:'2026-05-31'}); // moved after the series end; repeat and end date untouched
  await a.run('plannerSave()');
  const moved=JSON.parse(a.run("JSON.stringify(state.plannerEntries.find(e=>e.date==='2026-06-08'))"));
  assert.ok(moved,'the one-time copy was made in June');
  assert.doesNotMatch(a.toasts.at(-1),/반복은 적용되지 않아요/,'no warning when the repeat was not touched');
  // all repeats: a start date typed to the tapped day is the start date
  const b=app({plannerEntries:[{id:'s',title:'스터디',date:'2026-05-04',time:'',category:'personal',repeat:'weekly',until:'',priority:'normal',doneDates:['2026-05-04']}]},{choice:'all'});
  await b.run("plannerEdit('s','2026-05-11')");
  fillForm(b,{title:'스터디',date:'2026-05-11',repeat:'weekly'});
  await b.run('plannerSave()');
  assert.equal(b.run('state.plannerEntries[0].date'),'2026-05-11');
});

/* #1309 #1487 #1400 */
test('deleting or changing a posting, company or saved certificate that cannot be saved is put back',async()=>{
  const opts={confirm:true};
  const a=app({jobPostings:[{id:'j1',company:'가',title:'나',stage:'관심',tasks:[false,false,false,false],events:[{id:'e1',label:'면접',date:'2026-05-20',time:''}]}],watchCompanies:[{id:'w1',name:'다라',url:''}],favoriteCerts:[{code:'1',name:'전기기사'}]},opts);
  const before=a.run('JSON.stringify([state.jobPostings,state.watchCompanies,state.favoriteCerts])');
  opts.failSave=true;
  await a.run("deletePosting('j1')");
  await a.run("removeWatchCompany('w1')");
  await a.run("removeFavoriteCert('1','전기기사')");
  a.run("removePostingEvent('j1','e1')");
  a.run("setPostingTask('j1',0,true)");
  a.run("setPostingStage('j1','지원 완료')");
  a.run("setInterviewDate('j1','2026-06-01')");
  assert.equal(a.run('JSON.stringify([state.jobPostings,state.watchCompanies,state.favoriteCerts])'),before,'memory equals what is saved');
  assert.ok(a.toasts.some(t=>/저장하지 못했어요/.test(t)));
});

/* #1312 */
test('adding or deleting a focus record that cannot be saved is put back and never says "added"',async()=>{
  const opts={confirm:true};
  const a=app({focusHistory:[{date:'2026-05-09',minutes:25,category:'study',completedAt:'t1'}]},opts);
  a.run('renderCalendar()');
  a.el('focusManualDate').value='2026-05-10';a.el('focusManualMinutes').value='30';a.el('focusManualCategory').value='study';
  opts.failSave=true;
  a.run('focusHistoryAdd()');
  assert.equal(a.run('state.focusHistory.length'),1);
  assert.ok(!a.toasts.some(t=>/집중 기록을 추가했어요/.test(t)),'no false "added"');
  await a.run("focusHistoryRemove('t1')");
  assert.equal(a.run('state.focusHistory.length'),1,'delete undone');
  opts.failSave=false;
  a.run('focusHistoryAdd()');
  assert.equal(a.run('state.focusHistory.length'),2);
  assert.ok(a.toasts.some(t=>/집중 기록을 추가했어요/.test(t)));
});

/* #1336 #1473 #1459 #1421 */
test('a saved exam schedule shows its rounds after reopening, with the Korean look-up date, and the year list follows Korean time',()=>{
  const schedule={year:'2026',qualification:{name:'전기기사',code:'1150'},rounds:[{round:'정기 1회',events:[{type:'필기시험',label:'필기시험',startDate:'2026-05-20',endDate:'2026-05-20'}]}],fetchedAt:'2026-05-09T16:30:00Z'};
  const a=app({goalType:'cert',mainGoal:'전기기사 준비',parsedGoal:{subject:'전기기사'},certSchedule:schedule});
  a.el('certYear').options=[];
  a.run('initCertSearch()');
  assert.match(a.el('liveCertResults').innerHTML,/정기 1회/);
  assert.match(a.el('liveCertStatus').innerHTML,/조회일 2026-05-10/,'16:30 UTC is already the 10th in Korea');
  // late Dec 31 UTC is already Jan 1 in Korea: the year list follows Korea, like the server
  const b=createApp(JSON.stringify({mainGoal:'x'}),{now:Date.parse('2026-12-31T16:00:00Z')});
  b.el('certYear').options=[];
  b.run('initCertSearch()');
  assert.deepEqual([...b.el('certYear').innerHTML.matchAll(/value="(\d{4})"/g)].map(m=>m[1]),['2026','2027','2028']);
});

/* #1337 #1474 #1386 */
test('ticking a habit also redraws the Today tab card, resting habits are not counted, and the buttons read the date when tapped',()=>{
  const a=app({habits:[{id:'h1',name:'운동',createdAt:'2026-05-01',checks:[]},{id:'h2',name:'독서',createdAt:'2026-05-01',checks:[],restDates:['2026-05-10']}]});
  a.run('renderCalendar()');
  assert.match(a.run('todayHabitsHTML()'),/남은 습관 1개/,'the resting habit is not left to do');
  assert.match(a.run('habitPanelHTML()'),/오늘 0\/1개 실천/);
  assert.doesNotMatch(a.run('homeTodayHTML()'),/독서/,'the home card leaves out a habit resting today');
  assert.match(a.run('homeTodayHTML()'),/0\/1/);
  assert.match(a.run('todayTasksHTML()')+'x',/x/);
  assert.match(a.run('habitPanelHTML()'),/habitToggleYesterday\(this\.dataset\.id\)/);
  assert.match(a.run('todayHabitsHTML()'),/habitToggle\(this\.dataset\.id,koreaToday\(\)\)/);
  a.run("habitToggle('h1')");
  assert.match(a.el('calendarContent').innerHTML,/오늘 습관을 모두 해냈어요/,'the Today tab card follows the tick');
});

/* #1388 #1390 #1481 #1472 */
test('exam first day is "in progress", same-day deadlines go by time, stage-less postings sort as 관심, steps never say 마감',()=>{
  const today='2026-05-10';
  const state={goalType:'cert',certSchedule:{qualification:{name:'전기기사'},rounds:[{round:'1회',events:[{type:'필기원서접수',label:'필기원서접수',startDate:'2026-05-10',endDate:'2026-05-14'}]}]}};
  assert.equal(L.nextExam(state,today).started,true);
  const a=app({jobPostings:[{id:'a',company:'늦게',title:'x',deadline:'2026-05-12',deadlineTime:'18:00',stage:'관심'},{id:'b',company:'일찍',title:'x',deadline:'2026-05-12',deadlineTime:'09:00'},{id:'c',company:'끝남',title:'x',stage:'불합격',deadline:'2026-05-11'}]});
  assert.deepEqual(JSON.parse(a.run('JSON.stringify(postingsForDisplay().map(p=>p.id))')),['b','a','c']);
  assert.equal(a.run("eventDaysText('2026-05-10')"),'오늘');
  assert.equal(a.run("eventDaysText('2026-05-09')"),'지남');
  assert.equal(a.run("eventDaysText('2026-05-13')"),'D-3');
  assert.match(a.run("postingEventsHTML({id:'a',events:[{id:'e',label:'면접',date:'2026-05-10',time:''}]})"),/오늘<\/span>/);
});

/* #1478 #1389 */
test('a time range ends at its end time, and a time written after the other copy of the deadline day is found',()=>{
  assert.equal(L.extractDeadline('마감 2026.11.30 09:00~18:00','2026-11-20').time,'18:00');
  assert.equal(L.extractDeadline('마감 2026.11.30 오전 9시 ~ 오후 6시','2026-11-20').time,'18:00');
  const both=L.extractDeadline('접수기간 2026.12.01 ~ 2026.12.31 / 마감일시 2026.12.31 18:00','2026-11-20');
  assert.equal(both.date,'2026-12-31');assert.equal(both.time,'18:00');
  assert.equal(L.extractDeadline('마감 2026.11.30 18:00','2026-11-20').time,'18:00','plain case unchanged');
  assert.equal(L.extractDeadline('마감 2026.11.30','2026-11-20').time,'');
});

/* #1489 */
test('a watched company without a name is dropped when read, so adding a new company still works',()=>{
  const clean=L.sanitizeState({watchCompanies:[{id:'x',url:'https://a.example'},{id:'y',name:'정상 회사',url:''}]}).state;
  assert.deepEqual(clean.watchCompanies.map(c=>c.name),['정상 회사']);
  const a=app({});
  a.run("state.watchCompanies=[{id:'x'}]");
  a.el('watchCompany').value='새 회사';a.el('watchUrl').value='';
  a.run('addWatchCompany()');
  assert.ok(a.run("state.watchCompanies.some(c=>c.name==='새 회사')"));
});

/* #1434 #1454 #1483 #1484 */
test('undoing a restore stops when the current records cannot be kept, and a restore onto an empty phone does not talk about storage',async()=>{
  const old={mainGoal:'옛 목표',plannerEntries:[]};
  const opts={confirm:true};
  opts.now=NOW;
  const a=createApp(JSON.stringify({mainGoal:'지금 목표'}),opts);
  a.run("localStorage.setItem('lifeAIPrototypeV5.beforeRestore',"+JSON.stringify(JSON.stringify(old))+")");
  opts.failSave=k=>/beforeRestore/.test(k);
  await a.run("undoRestore('lifeAIPrototypeV5.beforeRestore')");
  assert.match(a.toasts.at(-1),/되돌리지 못했어요/);
  assert.equal(JSON.parse(a.run("localStorage.getItem('lifeAIPrototypeV5')")).mainGoal,'지금 목표','the current records were not overwritten');
  assert.match(html,/snapshot===null\?'':'복원 전 기록은 저장 공간이 부족해/);
});

/* #1405 #1441 */
test('the task edit row buttons are not full width, and the ask-dialog ignores Enter while Korean is being composed',()=>{
  assert.match(html,/\.task-edit-row \.btn\{[^}]*width:auto/);
  assert.match(html,/event\.key==='Enter'&&!event\.isComposing&&input&&document\.activeElement===input/);
});

/* #1387 */
test('the journal screen follows a new day only when it is still empty',()=>{
  const a=app({});
  a.run('journalOpen()');
  assert.equal(a.run('journalDate'),'2026-05-10');
  a.context.document.querySelector=()=>({id:'journal'});
  a.clock.now=Date.parse('2026-05-10T16:00:00Z'); // 01:00 on the 11th in Korea
  a.fire('visibilitychange');
  assert.notEqual(a.run('journalDate'),'2026-05-10','an empty page moved to the new day');
});

/* #1427 */
test('a quick answer in slow mode does not renew the slow mode',()=>{
  const sw=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','sw.js'),'utf8');
  assert.match(sw,/result\.slow && !result\.quick/);
});

/* #1490 */
test('"erase everything" stops other saves while it waits, so a draft cannot bring the records back',async()=>{
  const a=app({},{confirm:true,search:''});
  assert.equal(a.run('lifeAIRestoring'),false);
  const p=a.run('resetPrototype()');
  await new Promise(r=>setImmediate(r));
  assert.equal(a.run('lifeAIRestoring'),true);
  await p;
  assert.equal(a.run('persistState()'),false,'saving is blocked while erasing');
});
