const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp,html}=require('./helpers/app-harness.js');
const L=require('../logic.js');

/* Fixes from the 2026-12-09 review. */

/* #1209, #1210, #1262, #1264: "weekdays" repeat */
test('a weekday-repeating entry survives cleaning, shows on every weekday in the calendar maths, and is named in search',()=>{
  const entry={id:'w',title:'운동',date:'2026-11-02',time:'',category:'personal',repeat:'weekdays',until:'',priority:'normal'};
  const clean=L.sanitizeState({plannerEntries:[entry]}).state.plannerEntries;
  assert.equal(clean[0].repeat,'weekdays','reopening the app or restoring a backup keeps the repeat');
  const dates=[];for(let i=0;i<14;i++)dates.push(L.dateOffset('2026-11-02',i));
  const map=L.occurrencesByDate([entry],dates);
  for(const d of dates){
    const weekday=new Date(d+'T12:00:00Z').getUTCDay();
    assert.equal(map.get(d).length,weekday>=1&&weekday<=5?1:0,d);
    assert.equal(map.get(d).length>0,L.occurs(entry,d),'same answer as occurs: '+d);
  }
  const found=L.searchSchedule({plannerEntries:[entry]},'운동','2026-11-02');
  assert.match(found[0].sub,/평일 반복/,'search shows it is a repeating entry');
});

test('the calendar and the next-7-days list show a weekday entry on later weekdays',()=>{
  const a=createApp(JSON.stringify({plannerEntries:[{id:'w',title:'평일운동',date:'2026-11-02',time:'',category:'personal',repeat:'weekdays',until:'',priority:'normal'}]}),{now:Date.parse('2026-11-04T03:00:00Z')});
  a.run("plannerView='month';plannerSelected='2026-11-04';renderCalendar()");
  const grid=a.el('calendarContent').innerHTML;
  assert.match(grid,/11월 4일 수요일, 일정 1개/);
  assert.match(grid,/11월 5일 목요일, 일정 1개/);
  assert.match(grid,/11월 7일 토요일, 일정 없음/);
  assert.match(grid,/11월 9일 월요일, 일정 1개/);
  assert.equal(a.run('state.plannerEntries[0].repeat'),'weekdays');
});

const entry=(extra)=>Object.assign({id:'p1',title:'치과',date:'2026-05-12',time:'',category:'personal',repeat:'none',until:'',priority:'normal',done:false},extra);

/* #1211: an app left open for days selects today, not the day it was opened, when the planner is first opened */
test('the planner first opened on a later day selects that day, not the day the app was started',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-05-10T03:00:00Z')});
  a.clock.now=Date.parse('2026-05-13T03:00:00Z'); // three days later, the planner was never opened
  a.run("go('calendar')");
  assert.equal(a.run('plannerSelected'),'2026-05-13');
  assert.match(a.el('plannerDate').value||a.el('calendarContent').innerHTML,/2026-05-13/);
});

/* #1217 and #1260: the message an open app gets from the worker when a notification is tapped */
test('a tapped notification opens the journal on today (not the older day seen last); unknown screens and odd messages are ignored',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-05-10T03:00:00Z'),serviceWorker:true});
  a.run("journalOpen('2026-05-09')");
  assert.equal(a.run('journalDate'),'2026-05-09');
  a.run("go('home')");
  a.clock.now=Date.parse('2026-05-12T12:00:00Z'); // days later: it is 2026-05-12 now
  a.swMessage({type:'open-screen',screen:'journal'});
  assert.equal(a.run('currentScreen'),'journal');
  assert.equal(a.run('journalDate'),'2026-05-12','today, not the older day');
  a.swMessage({type:'open-screen',screen:'calendar'});
  assert.equal(a.run('currentScreen'),'calendar');
  for(const odd of [{type:'open-screen',screen:'evil'},{type:'open-screen',screen:'my'},{type:'other',screen:'journal'},{screen:'journal'},null,'journal',42]){
    a.swMessage(odd);
    assert.equal(a.run('currentScreen'),'calendar',JSON.stringify(odd));
  }
});

/* #1214: "내일" is tomorrow */
test('the postpone button moves an entry to tomorrow, also an entry from the past; one already ahead moves a day more',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-05-12T03:00:00Z')});
  a.run(`state.plannerEntries=[${JSON.stringify(entry({id:'old',date:'2026-05-02'}))},${JSON.stringify(entry({id:'today',date:'2026-05-12'}))},${JSON.stringify(entry({id:'ahead',date:'2026-05-20'}))}]`);
  for(const id of ['old','today','ahead'])a.run(`plannerPostpone('${id}')`);
  const dates=Object.fromEntries(a.run('state.plannerEntries').map(e=>[e.id,e.date]));
  assert.equal(dates.old,'2026-05-13');
  assert.equal(dates.today,'2026-05-13');
  assert.equal(dates.ahead,'2026-05-21');
});

/* #1252: ticking or postponing keeps what is typed in the quick-add box */
test('ticking an entry on the Today tab keeps the title typed in the quick-add box',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-05-12T03:00:00Z')});
  a.run(`state.plannerEntries=[${JSON.stringify(entry({id:'t1',title:'오늘 할 일',date:'2026-05-12'}))}];renderCalendar()`);
  a.el('plannerQuickTitle').value='쓰던 제목';
  a.run("plannerToggle('t1','2026-05-12')");
  assert.equal(a.el('plannerQuickTitle').value,'쓰던 제목');
  a.run("plannerPostpone('t1')");
  assert.equal(a.el('plannerQuickTitle').value,'쓰던 제목');
});

/* #1258: a refused save is not shown as done */
test('when the save fails, delete, tick, habit tick, habit delete and rest day are put back and a warning shows',async()=>{
  const opts={choice:'all'};
  const a=createApp(undefined,opts);
  a.run(`state.plannerEntries=[${JSON.stringify(entry({id:'p1',date:'2026-05-10'}))},${JSON.stringify(entry({id:'p2',title:'반복',date:'2026-05-10',repeat:'daily'}))}];state.habits=[{id:'h1',name:'물 마시기',createdAt:'2026-05-01',checks:[]}];persistState()`);
  const before=a.run('JSON.stringify([state.plannerEntries,state.habits])');
  opts.failSave=true;
  opts.confirm=true;
  await a.run("plannerRemove('p1')");
  a.run("plannerToggle('p1','2026-05-10')");
  a.run("habitToggle('h1','2026-05-10')");
  a.run("habitRestToggle('h1')");
  await a.run("habitRemove('h1')");
  await a.run("plannerRemove('p2','2026-05-10')");
  assert.equal(a.run('JSON.stringify([state.plannerEntries,state.habits])'),before,'nothing changed in memory');
  assert.ok(a.toasts.filter(t=>/저장하지 못했어요/.test(t)).length>=6,a.toasts.join('|'));
});

/* #1212 */
test('a job goal leaves out turned-down, cancelled and expired unapplied postings, so 100% can be reached',()=>{
  const mk=(id,stage,tasks,deadline)=>({id,company:'회사'+id,title:'공고',stage,tasks,deadline:deadline||''});
  const state={goalType:'job',jobPostings:[mk('a','지원 완료',[true,true,true,true]),mk('b','불합격',[false,false,false,false]),mk('c','지원 취소',[true,false,false,false]),mk('d','관심',[false,false,false,false],'2026-04-01')]};
  assert.deepEqual(JSON.parse(JSON.stringify(L.goalProgress(state,'2026-05-12'))),{done:4,total:4,percent:100});
  assert.equal(L.goalProgress(state).total,8,'without a date only the stage counts (a 관심 posting still waits)');
  const open={goalType:'job',jobPostings:[mk('e','준비 중',[true,false,false,false],'2026-06-01')]};
  assert.equal(L.goalProgress(open,'2026-05-12').percent,25);
  assert.equal(L.goalProgress({goalType:'job',jobPostings:[mk('e','합격',[false,false,false,false])]},'2026-05-12').total,4,'a posting that ended well still counts');
});

/* #1213 */
test('the report counts the "yesterday check" of a habit made today, but not older ticks before the habit',()=>{
  const a=createApp(JSON.stringify({habits:[{id:'h',name:'독서',createdAt:'2026-05-12',checks:['2026-05-11','2026-05-12']}]}),{now:Date.parse('2026-05-12T03:00:00Z')});
  a.run("insightsPeriod='week'");
  const h=a.run('progressInsightsHTML()');
  assert.match(h,/습관 달성 2\/2회/,'both ticks are counted');
  assert.match(h,/<strong>2일<\/strong><p class="meta">활동한 날/,'yesterday counts as an active day');
  const old=createApp(JSON.stringify({habits:[{id:'h',name:'독서',createdAt:'2026-05-12',checks:['2026-05-08','2026-05-12']}]}),{now:Date.parse('2026-05-12T03:00:00Z')});
  old.run("insightsPeriod='week'");
  assert.match(old.run('progressInsightsHTML()'),/습관 달성 1\/1회/,'a tick days before the habit existed is still not counted');
});

/* #1215, #1270 */
test('a deadline or interview whose time has passed today is not shown as an alert; a posting without a stage counts as 관심',()=>{
  const posting=extra=>Object.assign({id:'p',company:'삼천리',title:'정비',stage:'관심',deadline:'2026-05-12',deadlineTime:'18:00',tasks:[false,false,false,false]},extra);
  const at=(p,time)=>L.upcomingAlerts({jobPostings:[p]},'2026-05-12',3,time);
  assert.equal(at(posting(),'11:00').length,1);
  assert.equal(at(posting(),'18:00').length,1,'at the closing minute it is still shown');
  assert.equal(at(posting(),'18:01').length,0,'one minute later it is gone');
  assert.equal(L.upcomingAlerts({jobPostings:[posting()]},'2026-05-12',3).length,1,'without a clock nothing is hidden');
  assert.equal(at(posting({deadline:'2026-05-13'}),'23:00').length,1,'tomorrow is not affected');
  assert.equal(at(posting({deadlineTime:'',deadline:'2026-05-12'}),'23:00').length,1,'no time given: the whole day counts');
  assert.equal(at(posting({stage:'관심',deadline:'',interviewDate:'2026-05-12',interviewTime:'09:00'}),'10:00').length,0,'an interview that is over');
  const noStage=posting();delete noStage.stage;
  assert.equal(at(noStage,'10:00').length,1);
  const a=createApp(JSON.stringify({jobPostings:[noStage]}),{now:Date.parse('2026-05-12T03:00:00Z')});
  assert.equal(a.run('deadlinePostingsForCalendar()').length,1,'the calendar file includes it too');
  assert.equal(L.upcomingAlerts({jobPostings:[noStage]},'2026-05-12',3,'10:00')[0].kind,'job');
});

/* #1216 */
test('a hand-added focus record older than every record is refused when the list is full, not silently cut',()=>{
  const full=Array.from({length:L.FOCUS_HISTORY_LIMIT},(_,i)=>({date:'2026-05-10',minutes:5,category:'study',completedAt:'t'+i}));
  const a=createApp(JSON.stringify({focusHistory:full}),{now:Date.parse('2026-05-12T03:00:00Z')});
  a.el('focusManualDate').value='2026-01-01';a.el('focusManualMinutes').value='30';a.el('focusManualCategory').value='study';
  a.run('focusHistoryAdd()');
  assert.equal(a.run('state.focusHistory.length'),L.FOCUS_HISTORY_LIMIT);
  assert.ok(a.toasts.some(t=>/꽉 차서/.test(t)),a.toasts.join('|'));
  assert.ok(!a.toasts.some(t=>/추가했어요/.test(t)));
});

/* #1218 */
test('looking up next year does not replace a registration period that has begun but not ended',()=>{
  const a=createApp(JSON.stringify({mainGoal:'전기기사',goalType:'cert',parsedGoal:{subject:'전기기사'},certSchedule:{qualification:{name:'전기기사'},rounds:[{round:'1회',events:[{label:'필기원서접수',startDate:'2026-12-01',endDate:'2026-12-24'}]}],items:[{label:'필기원서접수'}]}}),{now:Date.parse('2026-12-10T03:00:00Z')});
  assert.equal(a.run("isGoalCertSchedule({qualification:{name:'전기기사'}},'2027')"),false,'the saved period is still running');
  const b=createApp(JSON.stringify({mainGoal:'전기기사',goalType:'cert',parsedGoal:{subject:'전기기사'},certSchedule:{qualification:{name:'전기기사'},rounds:[{round:'1회',events:[{label:'필기원서접수',startDate:'2026-11-01',endDate:'2026-11-24'}]}],items:[{label:'필기원서접수'}]}}),{now:Date.parse('2026-12-10T03:00:00Z')});
  assert.equal(b.run("isGoalCertSchedule({qualification:{name:'전기기사'}},'2027')"),true,'everything saved is over, so next year replaces it');
});

/* #1237 */
test('a focus record name with quotes or code is taken out when loading, and the delete button reads it from data-id',()=>{
  const evil="x');alert(1);//";
  const kept=L.sanitizeState({focusHistory:[{date:'2026-05-10',minutes:10,category:'study',completedAt:evil},{date:'2026-05-10',minutes:5,category:'study',completedAt:'2026-05-10T01:00:00.000Z'},{date:'2026-05-10',minutes:5,category:'study',completedAt:'manual-1715-abc123'},{date:'2026-05-10',minutes:5,category:'study',completedAt:{a:1}}]}).state.focusHistory;
  assert.equal(kept.length,4,'no record is lost');
  assert.equal('completedAt' in kept[0],false);
  assert.equal(kept[1].completedAt,'2026-05-10T01:00:00.000Z');
  assert.equal(kept[2].completedAt,'manual-1715-abc123');
  assert.equal('completedAt' in kept[3],false);
  const a=createApp(JSON.stringify({focusHistory:[{date:'2026-05-10',minutes:10,category:'study',completedAt:"2026-05-10T01:00:00.000Z"}]}),{now:Date.parse('2026-05-12T03:00:00Z')});
  const card=a.run('focusHistoryHTML()');
  assert.match(card,/data-id="2026-05-10T01:00:00.000Z" onclick="focusHistoryRemove\(this\.dataset\.id\)"/);
  assert.doesNotMatch(card,/focusHistoryRemove\('/);
});

/* ---- backup, restore, erase ---- */
const BEFORE='lifeAIPrototypeV5.beforeRestore',OLDER='lifeAIPrototypeV5.beforeRestore.older';
const restoreWith=async(a,backupState)=>{
  a.run('location.reload=()=>{}');
  a.context.__input={files:[{size:100,text:async()=>JSON.stringify({format:'life-ai-backup',version:1,state:backupState})}]};
  await a.run('importLifeAIBackup(__input)');
};

/* #1219 #1220 */
test('restoring twice keeps both earlier states, and the MY screen can bring one back (and undo that)',async()=>{
  const first=JSON.stringify({mainGoal:'처음 내 기록',goalType:'cert',nickname:'a',journal:[{date:'2026-05-09',mood:'good',text:'일기'}]});
  const a=createApp(first,{search:''});
  await restoreWith(a,{mainGoal:'잘못된 옛 백업',nickname:'b',activity:[],completedTasks:[]});
  assert.equal(a.storage.get(BEFORE),first);
  const afterFirst=a.storage.get('lifeAIPrototypeV5');
  await restoreWith(a,{mainGoal:'맞는 백업',nickname:'c',activity:[],completedTasks:[]});
  assert.equal(a.storage.get(BEFORE),afterFirst,'the state before the second restore');
  assert.equal(a.storage.get(OLDER),first,'the very first records are still there');
  // the MY screen lists them with their contents
  a.run('renderMy()');
  const my=a.el('myContent').innerHTML;
  assert.match(my,/복원 전 기록으로 되돌리기/);
  assert.match(my,/하루 기록 1개/,'the diary of the first state is shown');
  // bring the first state back
  a.run('location.reload=()=>{}');
  const opts={};
  await a.run(`undoRestore('${OLDER}')`);
  assert.equal(JSON.parse(a.storage.get('lifeAIPrototypeV5')).mainGoal,'처음 내 기록');
  assert.equal(JSON.parse(a.storage.get(BEFORE)).mainGoal,'맞는 백업','the state it replaced is kept, so this can be undone too');
});

test('a kept copy can be deleted to free space, with a question first',async()=>{
  const opts={search:'',confirm:true};
  const a=createApp(JSON.stringify({mainGoal:'x',nickname:'a'}),opts);
  await restoreWith(a,{mainGoal:'y',nickname:'b',activity:[],completedTasks:[]});
  opts.confirm=false;
  await a.run(`deleteRestoreKeep('${BEFORE}')`);
  assert.ok(a.storage.has(BEFORE),'cancelled: still there');
  opts.confirm=true;
  await a.run(`deleteRestoreKeep('${BEFORE}')`);
  assert.equal(a.storage.has(BEFORE),false,'confirmed: gone');
  await a.run("deleteRestoreKeep('lifeAIPrototypeV5')");
  assert.ok(a.storage.has('lifeAIPrototypeV5'),'only the kept copies can be deleted this way');
});

/* #1221 #1222 */
test('"모두 지우기" also removes the kept copies and tells the server to stop the reminder',async()=>{
  const calls=[];
  const a=createApp(JSON.stringify({mainGoal:'x',nickname:'a'}),{search:'',confirm:true,choice:'go',fetch:async(url,o)=>{calls.push([url,o&&o.body]);return {ok:true,json:async()=>({})};}});
  a.storage.set(BEFORE,'{"mainGoal":"old"}');a.storage.set(OLDER,'{"mainGoal":"older"}');a.storage.set('lifeAIPrototypeV5.damaged.2026-05-01','{bad');
  a.run('location.reload=()=>{}');
  await a.run('resetPrototype()');
  assert.equal(a.storage.has('lifeAIPrototypeV5'),false);
  assert.equal(a.storage.has(BEFORE),false);
  assert.equal(a.storage.has(OLDER),false);
  assert.equal(a.storage.has('lifeAIPrototypeV5.damaged.2026-05-01'),false);
  assert.match(a.dialogs.find(d=>d.kind==='confirm').message,/복원 전 보관본/);
  assert.match(html,/await journalPushForget\(\);\s*try \{ localStorage\.removeItem\(STORAGE_KEY\)/);
});

/* #1223 */
test('the storage warning counts the kept copies, and a failed save names them',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x',nickname:'a',activity:['a','b','c'],lastBackupAt:'2026-04-01T00:00:00Z'}),{search:''});
  a.storage.set(BEFORE,'가'.repeat(4100000));a.run('forgetKeptStorageChars()');
  assert.match(a.run('backupNudgeHTML()'),/저장 공간이 거의 찼어요/);
  assert.equal(a.run('keptStorageChars()'),4100000);
  const opts={};
  const b=createApp(JSON.stringify({mainGoal:'x'}),opts);
  b.storage.set(BEFORE,'{"a":1}');b.run('forgetKeptStorageChars()');
  opts.failSave=true;
  b.run('persistState()');
  assert.match(b.toasts.at(-1),/복원 전 보관본이 공간을 차지/);
});

/* #1224 #1279 */
test('an unreadable record is announced with a dialog; when the original could not be kept nothing is saved until the user chooses',async()=>{
  const a=createApp('{not json');
  a.advance(800);
  await new Promise(r=>setImmediate(r));
  assert.ok(a.dialogs.some(d=>d.kind==='alert'&&/읽지 못해 새로 시작했어요/.test(d.message)),'a dialog, not only a 6-second toast');
  // original could not be stored: saves are held until the choice, the choice offers a download
  const opts={failSave:k=>/damaged/.test(k),choice:'fresh'};
  const b=createApp('{not json',opts);
  assert.equal(b.run('lifeAIHoldSaves'),true);
  assert.equal(b.run('persistState()'),false,'a save would overwrite the only copy of the original');
  b.advance(800);
  await new Promise(r=>setImmediate(r));
  await new Promise(r=>setImmediate(r));
  assert.equal(b.run('lifeAIHoldSaves'),false,'after choosing, saving works again');
  assert.equal(b.run('persistState()'),true);
  const c=createApp('{not json',{failSave:k=>/damaged/.test(k),choice:'download',downloads:true});
  c.advance(800);
  await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  assert.equal(c.run('lifeAIHoldSaves'),false);
  assert.equal(c.downloads.length,1,'the unreadable original was saved as a file');
  assert.equal(c.downloads[0].text,'{not json');
  assert.match(c.downloads[0].filename,/life-ai-unreadable-/);
});

/* #1225 */
test('the restore question names the daily records and postings, and warns when the diary would shrink',()=>{
  const current={plannerEntries:[],habits:[],focusHistory:[],journal:[1,2,3,4].map(i=>({date:'2026-05-0'+i,mood:'good',text:'x'})),jobPostings:[{id:'p'}]};
  const text=L.backupConfirmText({plannerEntries:[],habits:[],focusHistory:[],journal:[],jobPostings:[]},'2026-05-01T00:00:00Z',current);
  assert.match(text,/하루 기록 0개·공고 0개/);
  assert.match(text,/지금 기록: .*하루 기록 4개·공고 1개/);
  assert.match(text,/하루 기록\(일기\)이 없어요/);
  const fewer=L.backupConfirmText({journal:[{date:'2026-05-01',text:'x'}]},'2026-05-01T00:00:00Z',current);
  assert.match(fewer,/하루 기록\(일기\)이 지금보다 훨씬 적어요/);
  const same=L.backupConfirmText(current,'2026-05-01T00:00:00Z',current);
  assert.doesNotMatch(same,/⚠/);
});

/* #1226 */
test('writing on another day does not erase the unsaved text of the day before',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-05-10T03:00:00Z')});
  a.run("journalOpen('2026-05-09')");
  a.el('journalText').value='어제 쓰던 글';
  a.run('journalAutosave()');
  a.run("journalSetDate('2026-05-10')");
  a.el('journalText').value='오늘 쓰는 글';
  a.run('journalAutosave()');
  assert.equal(a.saved().journalDraft.date,'2026-05-10');
  assert.equal(a.saved().journalDraftsOther['2026-05-09'].text,'어제 쓰던 글');
  a.run("journalSetDate('2026-05-09')");
  assert.equal(a.run('journalFormValues().text'),'어제 쓰던 글','coming back to that day shows its draft again');
  a.el('journalText').value=a.run('journalFormValues().text'); // what the redrawn box shows
  a.run('journalSave()');
  assert.equal(a.saved().journal[0].text,'어제 쓰던 글');
  assert.equal(a.saved().journalDraftsOther,undefined,'a saved day leaves no draft behind');
});

/* #1227 */
test('a finished timer whose record could not be saved says so, instead of "저장했어요"',()=>{
  const opts={};
  const a=createApp(undefined,opts);
  a.run('focusStartPause()');
  const saved=a.saved();
  const failing={failSave:true};
  const b=createApp(JSON.stringify(saved),Object.assign(failing,{now:saved.focusRun.deadline+90*60*1000}));
  b.advance(600);
  assert.equal(b.toasts.length,1);
  assert.match(b.toasts[0],/기록을 저장하지 못했어요/);
  assert.doesNotMatch(b.toasts[0],/기록에 저장했어요/);
});

/* #1238 */
test('company, title and region have length limits that match what the app accepts when it opens',()=>{
  assert.match(html,/id="postingCompany" maxlength="200"/);
  assert.match(html,/id="postingTitle" maxlength="200"/);
  assert.match(html,/id="postingRegion" maxlength="100"/);
  const a=createApp(undefined,{now:Date.parse('2026-05-10T03:00:00Z')});
  a.run('jobCollections()');
  a.el('postingCompany').value='가'.repeat(5000);a.el('postingTitle').value='나'.repeat(5000);a.el('postingUrl').value='https://example.com/a';
  a.el('postingAlways').checked=false;a.el('postingId').value='';
  a.run('savePosting()');
  const p=a.saved().jobPostings[0];
  assert.equal(p.company.length,200);assert.equal(p.title.length,200);
  const reopened=createApp(JSON.stringify(a.saved()));
  assert.equal(reopened.run('state.jobPostings.length'),1,'the posting is still there after reopening');
});

/* #1239 */
test('the backup text says the diary is inside without a password, and sharing asks first when there is a diary',async()=>{
  assert.match(html,/하루 기록\(일기\)<\/strong> 등 현재 브라우저에 저장된 데이터/);
  assert.match(html,/암호 없이 그대로<\/strong> 들어 있으니/);
  const a=createApp(JSON.stringify({journal:[{date:'2026-05-09',mood:'good',text:'일기'}],mainGoal:'x'}),{confirm:false});
  await a.run('shareLifeAIBackup()');
  assert.match(a.dialogs.find(d=>d.kind==='confirm').message,/하루 기록\(일기\)이 암호 없이/);
  assert.equal(a.toasts.filter(t=>/백업 파일/.test(t)).length,0,'cancelled: no file was made or sent');
});

/* #1283 */
test('when the phone drops the reminder subscription, the app says it was switched off',async()=>{
  const a=createApp(JSON.stringify({journalSettings:{remind:true,time:'20:00',days:[1,2,3,4,5],push:true}}),{serviceWorker:true});
  a.context.PushManager=function(){};
  a.run("Object.defineProperty(navigator,'serviceWorker',{value:{ready:Promise.resolve({pushManager:{getSubscription:async()=>null}}),addEventListener(){}},configurable:true})");
  a.run("globalThis.Notification={permission:'granted'}");
  const ok=await a.run('journalPushSync()');
  assert.equal(ok,false);
  assert.ok(a.toasts.some(t=>/꺼진 앱 알림이 해제됐어요/.test(t)),a.toasts.join('|'));
  assert.equal(a.run('journalSettings().push'),false);
});

/* #1286 */
test('a backup made in the last 7 days answers the "storage almost full" notice',()=>{
  const now=Date.parse('2026-05-10T03:00:00Z');
  const state={mainGoal:'x',activity:['a','b','c'],lastBackupAt:'2026-05-08T00:00:00Z'};
  assert.equal(L.backupNudge(state,now,{storageChars:4500000}),null);
  const old=L.backupNudge(Object.assign({},state,{lastBackupAt:'2026-04-20T00:00:00Z'}),now,{storageChars:4500000});
  assert.equal(old.kind,'storage');
  assert.match(old.message,/오래된 집중 기록이나 공고 메모를 정리하면 공간이 생겨요/);
});

/* #1228 #1229 */
test('the bottom nav sits on the screen edge and tall dialogs scroll',()=>{
  assert.match(html,/\.bottomnav\{[^}]*bottom:env\(safe-area-inset-bottom,0px\)/);
  assert.match(html,/\.ui-modal-box\{[^}]*max-height:[^;}]*100dvh[^}]*overflow-y:auto/);
});

/* #1230 #1231 #1235 */
test('small buttons and summaries are at least 44px tall, and home buttons have different names',()=>{
  assert.match(html,/\.habit-row \.habit-yesterday\{[^}]*min-height:44px/);
  assert.match(html,/\.soft-overview-action\{[^}]*min-height:44px[^}]*min-width:56px/);
  for(const label of ['시험 보기','목표 보기','공고 관리'])assert.ok(html.includes('>'+label+'</button>'),label);
  assert.match(html,/\.focus-history-more summary\{[^}]*min-height:44px/);
  assert.match(html,/\.insights-details summary\{[^}]*min-height:44px/);
  assert.match(html,/#focusPanel \.focus-more summary\{[^}]*min-height:44px/);
});

/* #1232 #1233 */
test('other-month days stay readable and the quick-add box looks like the other inputs',()=>{
  assert.match(html,/\.planner-day\.other\{[^}]*color:#7a8694/);
  assert.match(html,/#plannerQuickTitle\{[^}]*padding:14px[^}]*border-radius:14px/);
});

/* #1234 */
test('overdue buttons say which item they belong to',async()=>{
  const a=createApp(JSON.stringify({mainGoal:'x',plannerEntries:[{id:'p1',title:'자소서 쓰기',date:'2026-05-08',repeat:'none',done:false}]}),{now:Date.parse('2026-05-10T03:00:00Z')});
  const h=a.run('plannerOverdueHTML()');
  assert.match(h,/aria-label="자소서 쓰기 완료로 표시"/);
  assert.match(h,/aria-label="자소서 쓰기 2026-05-08로 이동"/);
});

/* #1236 */
test('pressing Enter while typing Korean does not submit the quick-add or certificate search box',()=>{
  const n=(html.match(/event\.key==='Enter'&&!event\.isComposing/g)||[]).length;
  assert.ok(n>=2);
});

/* #1251 */
test('the once-a-minute reminder check runs only when the app itself has to show the reminder',()=>{
  const off=createApp(JSON.stringify({mainGoal:'x'}));
  assert.equal(off.run('journalReminderTimer'),null,'reminder off: no timer');
  const own=createApp(JSON.stringify({mainGoal:'x',journalSettings:{remind:true,time:'20:00',days:[0,1,2,3,4,5,6],push:false}}));
  assert.notEqual(own.run('journalReminderTimer'),null,'reminder on, server not sending: timer runs');
  const server=createApp(JSON.stringify({mainGoal:'x',journalSettings:{remind:true,time:'20:00',days:[0,1,2,3,4,5,6],push:true}}));
  assert.equal(server.run('journalReminderTimer'),null,'the server sends it: no timer');
  own.run("journalSetSettings({remind:false})");
  assert.equal(own.run('journalReminderTimer'),null,'switching it off stops the timer');
});

/* #1250 */
test('the 5-minute break counts down with one-shot timeouts, not an interval',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}));
  a.run('focusBreakStart()');
  assert.equal(a.run('typeof focusBreakInterval'),'number');
  const left0=a.run('focusBreakRemaining');
  assert.equal(left0,300);
  a.clock.now+=1100;
  a.tick();
  assert.equal(a.run('focusBreakRemaining'),299);
  assert.ok(a.run('focusBreakActive()'),'it keeps counting');
});

/* #1247 */
test('without AbortSignal.timeout/any the network timeout is built by hand',async()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}));
  a.run('AbortSignal.timeout=undefined;AbortSignal.any=undefined;');
  const signal=a.run('withTimeout()');
  assert.equal(signal.aborted,false);
  const user=new AbortController();
  const joined=a.run('withTimeout')(user.signal);
  user.abort();
  assert.equal(joined.aborted,true,'a manual cancel still works');
});

/* #1287 */
test('a 404 from a server function says so and offers no useless retry button',async()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}),{fetch:async()=>({ok:false,status:404,json:async()=>{throw new SyntaxError('html');}})});
  a.el('certSearchInput').value='전기기사';
  await a.run('loadLiveCertSchedule()');
  const h=a.el('liveCertStatus').innerHTML;
  assert.match(h,/서버에서 이 기능을 찾지 못했어요/);
  assert.doesNotMatch(h,/다시 시도<\/button>/);
});

/* #1254 */
test('the draft waits a little longer, but leaving the page saves it at once',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}),{now:Date.parse('2026-05-10T03:00:00Z')});
  a.run('journalOpen()');
  a.el('journalText').value='막 쓰던 글';
  a.run('journalOnInput()');
  assert.equal(a.saved().journalDraft,undefined,'not saved yet');
  a.run('journalSaveBeforeLeave()');
  assert.equal(a.saved().journalDraft.text,'막 쓰던 글');
  assert.match(html,/setTimeout\(journalAutosave,2500\)/);
});

/* #1255 */
test('another tab changed the records while a text box is in use: wait, do not reload',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}),{search:''});
  a.flushTimeouts();
  a.context.document.activeElement={tagName:'TEXTAREA',value:'쓰는 중',type:''};
  a.run("onStateStorageEvent({key:'lifeAIPrototypeV5',newValue:'{\"habits\":[1]}',oldValue:'{}'})");
  a.flushTimeouts();
  assert.equal(a.reloads,0,'typing: no reload');
  assert.ok(a.toasts.some(t=>/입력 중이라 잠시 기다려요/.test(t)));
  a.context.document.activeElement={tagName:'BODY',value:''};
  a.flushTimeouts();a.flushTimeouts();
  assert.equal(a.reloads,1,'once the typing stops it reloads');
});

/* #1259 */
test('every function named in an onclick/onchange/oninput/onkeydown attribute exists in the page',()=>{
  const defined=new Set();
  for(const m of html.matchAll(/(?:function\*?\s+|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)/g))defined.add(m[1]);
  const skip=new Set(['if','for','while','switch','return','function','event','alert','confirm','prompt','setTimeout','history','location','stopPropagation','preventDefault','focus','blur','click','select','reload','remove','add','toggle','querySelector','getElementById','scrollIntoView','showPicker','back','test','String','Number','Boolean','parseInt','Math','JSON','Date','Array','Object','encodeURIComponent','decodeURIComponent','esc','plannerEscapeAttr']);
  const missing=new Set();
  for(const m of html.matchAll(/\son(?:click|change|input|keydown|keyup|toggle|submit|focus|blur)="([^"]*)"/g)){
    const code=m[1].replace(/\$\{[^}]*\}/g,'');
    for(const c of code.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)){
      if(!skip.has(c[2])&&!defined.has(c[2]))missing.add(c[2]);
    }
  }
  assert.deepEqual([...missing],[],'handlers that are not defined anywhere');
});

/* #1253 */
test('the calendar works out posting steps and exam dates once per screen, with the same result per day',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x',jobPostings:[{id:'j1',company:'가나',title:'정비',deadline:'2026-05-12',stage:'관심'},{id:'j2',company:'다라',title:'설비',interviewDate:'2026-05-14',stage:'준비 중'}]}),{now:Date.parse('2026-05-10T03:00:00Z')});
  const same=JSON.parse(a.run(`JSON.stringify(['2026-05-12','2026-05-14','2026-05-15'].map(d=>[plannerForDate(d),plannerForDate(d,undefined,plannerExternalContext())]).map(([x,y])=>JSON.stringify(x)===JSON.stringify(y)))`));
  assert.deepEqual(same,[true,true,true]);
  assert.equal(a.run("plannerForDate('2026-05-12').length"),1);
  assert.equal(a.run("plannerForDate('2026-05-14').length"),1);
  assert.match(html,/const ext=plannerExternalContext\(\);\s+const dayList=/);
});

/* #1261 */
test('past midnight: home and calendar redraw, the journal screen keeps what is being typed and still saves on its own day',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}),{now:Date.parse('2026-05-10T14:00:00Z')}); // 23:00 KST on 05-10
  a.run('journalOpen()');
  a.el('journalText').value='자정 전에 쓰던 글';
  const day=a.run('journalDate');
  assert.equal(day,'2026-05-10');
  a.run("renderHome=()=>{globalThis.homeDrawn=(globalThis.homeDrawn||0)+1;}");
  a.context.document.querySelector=()=>({id:'journal'});
  a.clock.now=Date.parse('2026-05-10T15:30:00Z'); // 00:30 KST on 05-11
  a.fire('visibilitychange');
  assert.equal(a.run('globalThis.homeDrawn||0'),0,'the journal screen is not redrawn over the typed text');
  assert.equal(a.el('journalText').value,'자정 전에 쓰던 글');
  a.run('journalSave()');
  assert.equal(a.saved().journal[0].date,'2026-05-10','the text is saved on the day it was written for');
  a.context.document.querySelector=()=>({id:'home'});
  a.clock.now=Date.parse('2026-05-11T16:00:00Z');
  a.fire('visibilitychange');
  assert.equal(a.run('globalThis.homeDrawn'),1,'the home screen is redrawn once the day changes');
});
