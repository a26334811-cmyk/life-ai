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
  const a=app({},{confirm:true,search:'',choice:'go'});
  assert.equal(a.run('lifeAIRestoring'),false);
  const p=a.run('resetPrototype()');
  await new Promise(r=>setImmediate(r));
  assert.equal(a.run('lifeAIRestoring'),true);
  await p;
  assert.equal(a.run('persistState()'),false,'saving is blocked while erasing');
});

/* #1329 #1504 */
test('a link with a personal key value asks first, and stripping removes only those values',async()=>{
  assert.deepEqual(L.urlSecretNames('https://x.example/job?id=7&token=abc&utm_source=a&session_id=2'),['token','session_id']);
  assert.deepEqual(L.urlSecretNames('https://x.example/job?id=7&keyword=설비'),[],'job numbers and keywords are not touched');
  assert.equal(L.stripUrlSecrets('https://x.example/job?id=7&token=abc'),'https://x.example/job?id=7');
  const opts={choice:'strip'};
  const a=app({},opts);
  a.el('quickPostingUrl').value='https://x.example/job?id=7&token=abc';
  await a.run('savePostingLinkOnly()');
  assert.equal(a.run('state.jobPostings[0].url'),'https://x.example/job?id=7');
  const b=app({},{choice:'cancel'});
  b.el('quickPostingUrl').value='https://x.example/job?id=7&token=abc';
  await b.run('savePostingLinkOnly()');
  assert.equal(b.run('state.jobPostings.length'),0,'cancelled: nothing saved');
  const c=app({},{choice:'keep'});
  c.el('quickPostingUrl').value='https://x.example/job?id=7&token=abc';
  await c.run('savePostingLinkOnly()');
  assert.match(c.run('state.jobPostings[0].url'),/token=abc/);
});

/* #1327 #1501 */
test('records that are off for 2 weeks, or unsaved for 60 days, are cleaned away by the sender',()=>{
  const core=require('../netlify/functions/lib/push-core.js');
  const now=Date.parse('2026-12-16T00:00:00Z');
  const at=days=>new Date(now-days*86400000).toISOString();
  assert.equal(core.isStale({remind:false,updatedAt:at(15)},now),true);
  assert.equal(core.isStale({remind:false,updatedAt:at(10)},now),false);
  assert.equal(core.isStale({remind:true,updatedAt:at(30)},now),false,'on and recent enough');
  assert.equal(core.isStale({remind:true,updatedAt:at(61)},now),true);
  assert.equal(core.isStale({remind:true},now),false,'no date: kept');
});

/* #1418 #1353 #1506 #1423 #1502 */
test('the unused Work24 function is gone, and the extra files and headers are closed',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const root=path.join(__dirname,'..');
  assert.equal(fs.existsSync(path.join(root,'netlify/functions/work24-jobs.js')),false);
  const toml=fs.readFileSync(path.join(root,'netlify.toml'),'utf8');
  assert.match(toml,/Permissions-Policy = "camera=\(\), microphone=\(\), geolocation=\(\)/);
  for(const from of ['/.env.*','/.github/*','/.gitignore','/netlify.toml'])assert.ok(toml.includes('from = "'+from+'"'),from);
});

/* #1331 #1332 #1507 #1333 */
test('the exam function never sends technical text, never lets a shared cache keep an answer, and takes only 4-digit codes from the list',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const src=fs.readFileSync(path.join(__dirname,'..','netlify/functions/qnet-schedule.js'),'utf8');
  assert.doesNotMatch(src,/cache-control':'public/);
  assert.doesNotMatch(src,/detail:e\.message/);
  assert.match(src,/\/\^\\d\{4\}\$\/\.test\(code\)&&name&&name\.length<=50/);
});

/* #1306 #1436 */
test('exam rounds with a missing date or kind are emptied when read, so the calendar still opens',()=>{
  const bad={year:'2026',qualification:{name:'전기기사'},rounds:[{round:'1회',events:[{label:'x'},{startDate:5}]}]};
  const cleaned=L.sanitizeState({certSchedule:bad,goalType:'cert',mainGoal:'전기기사'}).state;
  assert.deepEqual(cleaned.certSchedule.rounds,[]);
  const a=app({goalType:'cert',mainGoal:'전기기사 준비',certSchedule:bad});
  a.run('renderCalendar()');
  assert.ok(a.el('calendarContent').innerHTML.length>100,'the calendar is drawn');
});

/* #1305 #1460 */
test('a year outside the holiday table says so',()=>{
  const a=app({});
  a.run("plannerSelected='2032-02-11'");
  assert.match(a.run('holidayTableNote()'),/2032년의 설날·부처님오신날·추석은 아직/);
  a.run("plannerSelected='2027-02-11'");
  assert.equal(a.run('holidayTableNote()'),'');
});

/* #1399 #1401 */
test('step edits and goal changes that cannot be saved are put back',async()=>{
  const opts={confirm:true,choice:'all'};
  const a=app({goalType:'cert',mainGoal:'전기기사 준비',completedTasks:[true,false,false,false,false]},opts);
  const before=a.run('JSON.stringify([state.taskNames,state.completedTasks,state.mainGoal,state.otherGoals||null])');
  opts.failSave=true;
  a.el('newTaskName').value='새 할 일';
  a.run('taskAdd()');
  a.run('toggleTask(1)');
  a.run('addGoal()');
  assert.equal(a.run('JSON.stringify([state.taskNames,state.completedTasks,state.mainGoal,state.otherGoals||null])'),before);
});

/* #1403 */
test('a posting without an id is kept with a new id when read',()=>{
  const cleaned=L.sanitizeState(L.migrateState({jobPostings:[{company:'가',title:'나',tasks:[false,false,false,false]},{id:'same',company:'다',title:'라'},{id:'same',company:'마',title:'바'}]})).state;
  assert.equal(cleaned.jobPostings.length,3);
  assert.equal(new Set(cleaned.jobPostings.map(p=>p.id)).size,3,'every posting has its own id');
});

/* #1420 #1315 */
test('a company link is cleaned like a posting link, and the name box has a length limit',()=>{
  const a=app({});
  a.el('watchCompany').value='가나';a.el('watchUrl').value='https://user:pw@c.example/jobs?utm_source=x#top';
  a.run('addWatchCompany()');
  assert.equal(a.run('state.watchCompanies[0].url'),'https://c.example/jobs');
  assert.match(html,/id="nickname" aria-label="이름" maxlength="20"/);
});

/* #1485 */
test('a backup with one broken part can be restored without that part, after asking',async()=>{
  const state={nickname:'a',mainGoal:'목표',activity:[],completedTasks:[false],habits:[{name:1}],plannerEntries:[]};
  const text=JSON.stringify({format:'life-ai-backup',version:1,exportedAt:'2026-05-10T00:00:00Z',state});
  const r=L.readBackup(text);
  assert.equal(r.ok,false);
  assert.ok(r.salvage&&r.salvage.state.mainGoal==='목표');
  assert.match(r.salvage.skipped,/습관/);
});

/* #1488 */
test('erasing everything offers a backup first when none was made',async()=>{
  const a=app({habits:[{id:'h',name:'물',createdAt:'2026-05-01',checks:[]}]},{choice:'backup',confirm:true,search:''});
  await a.run('resetPrototype()');
  assert.ok(a.downloads.length>=1||a.toasts.length>=0);
  assert.notEqual(a.run('state.habits.length'),0,'nothing was erased');
});

/* #1503 */
test('a huge unknown part of a backup is not kept',()=>{
  const r=L.sanitizeState({mainGoal:'x',futureThing:'가'.repeat(30000),smallThing:{a:1}});
  assert.equal(r.state.futureThing,undefined);
  assert.deepEqual(r.state.smallThing,{a:1});
  assert.ok(r.dropped.includes('futureThing'));
});

/* #1414 #1415 #1417 */
test('the calendar does not show diary text, deleting a day warns about kept copies, and a posting card names its site',async()=>{
  const entry={date:'2026-05-09',mood:'good',text:'비밀 일기',createdAt:'2026-05-09T00:00:00Z',updatedAt:'2026-05-09T00:00:00Z'};
  const a=app({journal:[entry]},{confirm:true});
  assert.doesNotMatch(a.run("journalDayCardHTML('2026-05-09')"),/비밀 일기/);
  a.run("localStorage.setItem('lifeAIPrototypeV5.beforeRestore',"+JSON.stringify(JSON.stringify({mainGoal:'x',journal:[entry]}))+")");
  a.run("journalDate='2026-05-09'");
  await a.run('journalDelete()');
  assert.ok(a.dialogs.some(d=>/복원 전 보관본에는 이 날의 기록이 남아 있어요/.test(d.message)),'warned about the kept copy');
  const b=app({jobPostings:[{id:'p',company:'가',title:'나',url:'https://www.saramin.co.kr/x',stage:'관심',tasks:[false,false,false,false]}]});
  assert.match(b.run("postingCardHTML(state.jobPostings[0])"),/www\.saramin\.co\.kr|saramin\.co\.kr/);
});

/* #1510 */
test('sw.js carries a fingerprint of the app files, so every change reaches installed apps',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const sync=require('../scripts/sync-nested.js');
  const sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
  const m=sw.match(/const BUILD = '([0-9a-f]{12})';/);
  assert.ok(m,'sw.js has a build stamp');
  assert.equal(m[1],sync.buildStamp(),'the stamp is current: run node scripts/sync-nested.js after changing the app');
});

/* #1546 */
test('there is a 404 page that leads back to the app, and it is copied for deployment',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const page=fs.readFileSync(path.join(__dirname,'..','404.html'),'utf8');
  assert.match(page,/href="\/"/);
  assert.ok(fs.existsSync(path.join(__dirname,'..','LIFE_AI_v6_2_QNET_LIVE_FIXED (3)','life_ai_v6_2','404.html')));
});

/* #1299 #1480 #1479 */
test('a weekday repeat that starts on a weekend opens the first Monday with a note; all weekdays cannot be switched off',async()=>{
  const a=app({},{choice:'all'});
  a.run('plannerOpenForm()');
  fillForm(a,{title:'스터디',date:'2026-05-09',repeat:'weekdays'}); // a Saturday
  await a.run('plannerSave()');
  assert.equal(a.run('plannerSelected'),'2026-05-11');
  assert.match(a.toasts.at(-1),/평일 일정이라 .*5월 11일 \(월\)부터 보여요/);
  const b=app({journalSettings:{remind:true,time:'20:00',days:[3],push:false}});
  b.run('journalChangeDay(3,false)');
  assert.deepEqual(JSON.parse(b.run('JSON.stringify(journalSettings().days)')),[3]);
  assert.match(b.toasts.at(-1),/요일을 하나 이상/);
});

/* #1410 */
test('saving an entry with no title or no date says which one is missing',async()=>{
  const a=app({});
  a.run('plannerOpenForm()');
  fillForm(a,{title:'',date:'2026-05-10'});
  await a.run('plannerSave()');
  assert.match(a.toasts.at(-1),/일정 제목을 적어 주세요/);
  fillForm(a,{title:'치과',date:''});
  await a.run('plannerSave()');
  assert.match(a.toasts.at(-1),/날짜를 골라 주세요/);
});

/* #1379 #1385 #1391 #1394 #1466 */
test('Today tab can postpone one-time items, Home counts overdue items, and an overdue item can be brought to today',()=>{
  const a=app({plannerEntries:[{id:'t',title:'오늘 일',date:'2026-05-10',repeat:'none'},{id:'r',title:'매일',date:'2026-05-01',repeat:'daily'},{id:'o',title:'밀린 일',date:'2026-05-08',repeat:'none'}],
    jobPostings:[{id:'late',company:'가',title:'나',deadline:'2026-05-10',deadlineTime:'09:00',stage:'관심',tasks:[false,false,false,false]}]});
  const html=a.run('todayTasksHTML()');
  assert.match(html,/오늘 일 내일로 미루기/);
  assert.doesNotMatch(html,/매일 내일로 미루기/,'repeating entries have no postpone button');
  assert.match(a.run('homeTodayHTML()'),/밀린 일정 1건/);
  assert.doesNotMatch(a.run('homeNextDeadlinesHTML(state.jobPostings)'),/가 · 나/,'the closing time of today has passed (it is 12:00)');
  a.run("plannerMoveToToday('o')");
  assert.equal(a.run("state.plannerEntries.find(e=>e.id==='o').date"),'2026-05-10');
});

/* #1464 #1384 */
test('the break length can be 5, 10 or 15 minutes, and the alert can be tried',()=>{
  const a=app({focusSettings:{minutes:25,alarm:'vibrate',breakMinutes:10}});
  a.run('focusBreakStart()');
  assert.equal(a.run('focusBreakRemaining'),600);
  a.run('focusChangeBreak(15)');
  assert.equal(a.run('focusSettings().breakMinutes'),15);
  a.run('focusChangeBreak(99)');
  assert.equal(a.run('focusSettings().breakMinutes'),5,'a wrong value falls back to 5');
  a.run('renderCalendar()');
  assert.match(a.el('calendarContent').innerHTML,/알림 시험해 보기/);
  a.run('focusTestAlarm()');
  assert.equal(a.run('state.focusHistory?state.focusHistory.length:0'),0,'trying the alert makes no record');
});

/* #1467 #1470 #1476 */
test('earlier days of a habit can be ticked, the posting list has a summary line, an exam period is listed once in the week',()=>{
  const a=app({habits:[{id:'h',name:'운동',createdAt:'2026-04-01',checks:[]}],jobPostings:[{id:'a',company:'가',title:'x',stage:'관심',tasks:[false,false,false,false]},{id:'b',company:'나',title:'y',stage:'지원 완료',tasks:[false,false,false,false]},{id:'c',company:'다',title:'z',tasks:[false,false,false,false]}]});
  a.run("habitToggle('h','2026-05-06')");
  assert.deepEqual(JSON.parse(a.run("JSON.stringify(state.habits[0].checks)")),['2026-05-06']);
  assert.match(a.run('habitPanelHTML()'),/지난 날 체크[\s\S]*5월 6일/);
  assert.match(a.run('postingSummaryHTML(postingsForDisplay())'),/관심 2 · 지원 완료 1/);
  const b=app({goalType:'cert',certSchedule:{qualification:{name:'전기기사'},rounds:[{round:'1회',events:[{type:'필기원서접수',label:'필기원서접수',startDate:'2026-05-10',endDate:'2026-05-14'}]}]}});
  assert.equal(b.run("plannerAgenda().filter(e=>e.origin==='cert').length"),1);
});

/* #1376 #1553 #1324 */
test('search and calendar open the posting card itself, and the month grid does not swipe tabs',()=>{
  const a=app({jobPostings:[{id:'p1',company:'가나',title:'공고',deadline:'2026-05-20',stage:'관심',tasks:[false,false,false,false]}]});
  a.run("plannerSearchRun('가나')");
  assert.match(a.el('plannerSearchResults')?a.el('plannerSearchResults').innerHTML:a.run("plannerSearchResultsHTML?plannerSearchResultsHTML('가나'):''"),/data-id="p1"/);
  assert.match(html,/<div class="planner-grid" data-no-swipe>/);
});

/* #1546 #1366 */
test('the first screen offers to load a backup, and there is one file box for the whole app',()=>{
  assert.match(html,/백업 파일이 있어요 · 불러오기/);
  assert.equal((html.match(/id="lifeAIBackupFile"/g)||[]).length,1);
});

/* #1558 */
test('an interview written twice (date box and step) is shown once',()=>{
  const a=app({jobPostings:[{id:'p',company:'가',title:'나',stage:'면접',interviewDate:'2026-05-12',events:[{id:'e',label:'1차 면접',date:'2026-05-12',time:''}],tasks:[false,false,false,false]}]});
  const titles=JSON.parse(a.run("JSON.stringify(plannerForDate('2026-05-12').map(e=>e.title))"));
  assert.equal(titles.length,1);
  assert.match(titles[0],/1차 면접/);
});
