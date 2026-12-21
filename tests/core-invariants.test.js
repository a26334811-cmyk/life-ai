/* 핵심 계산·데이터 보존 불변식 시험 (2026-12-21).
   예시 몇 개가 아니라 넓은 날짜 범위와 정해진 씨앗의 무작위 입력으로 "항상 지켜져야 하는 성질"을 확인해요.
   - 날짜 계산(dateOffset·weekStart·periodDates·daysInMonth)
   - 일정 반복 계산: occurrencesByDate 가 occurs 와 같은 답을 내는지
   - 습관·하루 기록 연속 일수, 하루 기록 통계, 목표 진행률
   - 사용자 데이터 보존: 백업 → 복원이 아무것도 잃지 않는지, 정리(sanitize)를 두 번 해도 같은지, 목표 바꾸기·지우기에서 목표가 사라지지 않는지
   - 지금까지 시험에서 직접 부르지 않던 함수들 */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const L=require('../logic.js');

// 정해진 씨앗의 난수: 실패하면 언제나 같은 입력으로 다시 재현돼요.
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
const pick=(r,list)=>list[Math.floor(r()*list.length)];
const isoDays=(start,end)=>{const out=[];for(let d=start;d<=end;d=L.dateOffset(d,1))out.push(d);return out;};
const weekdayOf=d=>new Date(d+'T00:00:00Z').getUTCDay();

/* ---------- 날짜 계산 ---------- */

test('daysInMonth knows month lengths and leap years (2000, 2024, 2028 yes; 2100, 2026 no)',()=>{
  assert.deepEqual([1,2,3,4,5,6,7,8,9,10,11,12].map(m=>L.daysInMonth(2026,m)),[31,28,31,30,31,30,31,31,30,31,30,31]);
  assert.equal(L.daysInMonth(2024,2),29);
  assert.equal(L.daysInMonth(2028,2),29);
  assert.equal(L.daysInMonth(2000,2),29);
  assert.equal(L.daysInMonth(2100,2),28);
});

test('dateOffset steps one real day at a time and comes back to the start (2024-2030)',()=>{
  const days=isoDays('2024-01-01','2030-12-31');
  assert.equal(days.length,2557,'7 years, two of them leap years');
  for(let i=1;i<days.length;i++){
    assert.ok(days[i]>days[i-1]);
    assert.ok(L.validDate(days[i]),days[i]);
    assert.equal((weekdayOf(days[i-1])+1)%7,weekdayOf(days[i]),'weekday moves by one');
  }
  const r=rng(7);
  for(let i=0;i<300;i++){
    const d=pick(r,days),n=Math.floor(r()*800)-400;
    assert.equal(L.dateOffset(L.dateOffset(d,n),-n),d);
  }
});

test('weekStart and periodDates: a week is Sunday..Saturday and a month is the 1st..last day, both holding today',()=>{
  for(const today of isoDays('2025-12-01','2027-01-31')){
    const ws=L.weekStart(today);
    assert.equal(weekdayOf(ws),0,'week starts on Sunday');
    const week=L.periodDates(today,'week');
    assert.equal(week.start,ws);
    assert.equal(week.dates.length,7);
    assert.equal(week.end,L.dateOffset(ws,6));
    assert.ok(week.dates.includes(today));
    const month=L.periodDates(today,'month');
    const [y,m]=today.split('-').map(Number);
    assert.equal(month.dates.length,L.daysInMonth(y,m));
    assert.equal(month.start,today.slice(0,7)+'-01');
    assert.ok(month.dates.every(d=>d.slice(0,7)===today.slice(0,7)));
    assert.ok(month.dates.includes(today));
  }
});

test('koreaDate turns over at 15:00 UTC (midnight in Korea) on every day of 2026',()=>{
  for(const d of isoDays('2026-01-01','2026-12-31')){
    const ms=Date.parse(d+'T15:00:00Z');
    assert.equal(L.koreaDate(ms-1),d);
    assert.equal(L.koreaDate(ms),L.dateOffset(d,1));
  }
});

/* ---------- 일정 반복 계산 ---------- */

function randomPlannerItem(r,i,days){
  const start=pick(r,days);
  const item={id:'p'+i,title:'일정 '+i,date:start,repeat:pick(r,['none','daily','weekdays','weekly','monthly','monthly'])};
  // 29~31일에 시작하는 매월 일정은 짧은 달의 말일에 와야 해요
  if(item.repeat==='monthly'&&r()<0.5){
    const last=L.daysInMonth(Number(start.slice(0,4)),Number(start.slice(5,7)));
    item.date=start.slice(0,8)+String(Math.min(pick(r,[29,30,31]),last));
  }
  if(r()<0.4)item.until=L.dateOffset(item.date,Math.floor(r()*200));
  if(r()<0.4)item.skipDates=[L.dateOffset(item.date,Math.floor(r()*60)),L.dateOffset(item.date,Math.floor(r()*60))];
  return item;
}

test('occurrencesByDate gives exactly the same answer as occurs() for 300 random repeating items over 2 years',()=>{
  const r=rng(20261221);
  const days=isoDays('2026-01-01','2027-12-31');
  const items=Array.from({length:300},(_,i)=>randomPlannerItem(r,i,days));
  const byDate=L.occurrencesByDate(items,days);
  for(const date of days){
    const expected=items.filter(it=>L.occurs(it,date)).map(it=>it.id);
    assert.deepEqual(byDate.get(date).map(it=>it.id),expected,date);
  }
});

test('a one-time item whose own day is in skipDates (older data) is hidden by occurrencesByDate as it is by occurs()',()=>{
  const item={id:'x',title:'한 번',date:'2026-05-05',repeat:'none',skipDates:['2026-05-05']};
  assert.equal(L.occurs(item,'2026-05-05'),false);
  assert.deepEqual(L.occurrencesByDate([item],['2026-05-05']).get('2026-05-05'),[]);
  const shown={id:'y',title:'한 번',date:'2026-05-05',repeat:'none',skipDates:['2026-05-06']};
  assert.deepEqual(L.occurrencesByDate([shown],['2026-05-05']).get('2026-05-05').map(i=>i.id),['y']);
});

test('repeat rules: weekdays never land on a weekend, weekly keeps the weekday, monthly from the 31st lands on each month\'s last day',()=>{
  const weekdays={id:'w',title:'평일',date:'2026-01-01',repeat:'weekdays'};
  const weekly={id:'k',title:'매주',date:'2026-01-07',repeat:'weekly'};
  const monthly={id:'m',title:'매월',date:'2026-01-31',repeat:'monthly'};
  const year=isoDays('2026-01-01','2026-12-31');
  const map=L.occurrencesByDate([weekdays,weekly,monthly],year);
  const on=id=>year.filter(d=>map.get(d).some(it=>it.id===id));
  assert.ok(on('w').every(d=>weekdayOf(d)>=1&&weekdayOf(d)<=5));
  assert.equal(on('w').length,261,'2026 has 261 weekdays');
  assert.ok(on('k').every(d=>weekdayOf(d)===weekdayOf('2026-01-07')));
  assert.equal(on('k').length,52);
  assert.deepEqual(on('m'),[1,2,3,4,5,6,7,8,9,10,11,12].map(m=>'2026-'+String(m).padStart(2,'0')+'-'+String(L.daysInMonth(2026,m)).padStart(2,'0')));
});

test('a repeating item ticked on one day stays unticked on the other days, and toggling twice undoes it',()=>{
  const item={id:'d',title:'매일',date:'2026-03-01',repeat:'daily'};
  assert.equal(L.isRepeating(item),true);
  assert.equal(L.toggleDone(item,'2026-03-05'),true);
  assert.equal(L.isDone(item,'2026-03-05'),true);
  assert.equal(L.isDone(item,'2026-03-06'),false);
  assert.equal(L.toggleDone(item,'2026-03-05'),false);
  assert.deepEqual(item.doneDates,[]);
  const once={id:'o',title:'한 번',date:'2026-03-01',repeat:'none'};
  assert.equal(L.isRepeating(once),false);
  assert.equal(L.isRepeating(null),false);
  assert.equal(L.toggleDone(once,'2026-03-01'),true);
  assert.equal(L.isDone(once,'2026-03-01'),true);
});

/* ---------- 연속 일수·통계·진행률 ---------- */

function bruteHabitStreak(checks,today,rest){
  const has=d=>checks.includes(d),isRest=d=>rest.includes(d);
  let d=today;
  if(!has(d)&&!isRest(d))d=L.dateOffset(d,-1);
  let n=0;
  while(has(d)||isRest(d)){if(has(d))n++;d=L.dateOffset(d,-1);}
  return n;
}

test('habitStreak matches a plain day-by-day count; a rest day neither breaks nor adds to the run',()=>{
  const r=rng(42);
  const days=isoDays('2026-10-01','2026-12-31');
  for(let i=0;i<200;i++){
    const checks=days.filter(()=>r()<0.7),rest=days.filter(d=>!checks.includes(d)&&r()<0.15);
    const today=pick(r,days);
    assert.equal(L.habitStreak(checks,today,rest),bruteHabitStreak(checks,today,rest));
  }
  assert.equal(L.habitStreak(['2026-12-19','2026-12-21'],'2026-12-21',['2026-12-20']),2);
  assert.equal(L.habitStreak(['2026-12-19','2026-12-20'],'2026-12-21',[]),2,'today not ticked yet does not break the run');
  const habit={id:'h',name:'운동',checks:[],restDates:['2026-12-20']};
  assert.equal(L.isHabitRestDay(habit,'2026-12-20'),true);
  assert.equal(L.isHabitRestDay(habit,'2026-12-21'),false);
  assert.equal(L.isHabitRestDay(null,'2026-12-20'),false);
  assert.equal(L.isHabitRestDay({id:'h',checks:[]},'2026-12-20'),false);
});

test('journal: one record per day, streak, and stats that add up (average always between 1 and 5)',()=>{
  const r=rng(99);
  const days=isoDays('2026-11-01','2026-12-21');
  const keys=L.JOURNAL_MOODS.map(m=>m.key);
  const raw=days.filter(()=>r()<0.8).map(d=>({date:d,mood:r()<0.85?pick(r,keys):'',text:r()<0.5?'오늘의 기록':'',updatedAt:'2026-12-21T00:00:00Z'}));
  const entries=L.cleanJournalEntries(raw);
  assert.equal(new Set(entries.map(e=>e.date)).size,entries.length,'one record per date');
  assert.ok(entries.every(e=>e.mood||e.text.trim()),'an empty record is not kept');
  const stats=L.journalStats(entries,days);
  const moodTotal=Object.values(stats.moods).reduce((a,b)=>a+b,0);
  assert.equal(moodTotal,entries.filter(e=>e.mood).length);
  assert.equal(stats.days,entries.length);
  if(moodTotal){assert.ok(stats.average>=1&&stats.average<=5);assert.ok(keys.includes(stats.top));}
  // 연속 일수: 하루씩 거꾸로 세기와 같아요
  for(const today of days.slice(-20)){
    const set=new Set(entries.map(e=>e.date));
    let d=set.has(today)?today:L.dateOffset(today,-1),n=0;
    while(set.has(d)){n++;d=L.dateOffset(d,-1);}
    assert.equal(L.journalStreak(entries,today),n);
  }
  assert.equal(L.journalMood('great').score,5);
  assert.equal(L.journalMood('nope'),null);
  assert.equal(L.journalEntryOn(entries,entries[0].date),entries[0]);
  assert.equal(L.journalEntryOn(entries,'2020-01-01'),null);
  assert.equal(L.journalEntryOn(null,'2026-12-21'),null);
});

test('goalProgress never goes past 100% and leaves out postings with nothing left to prepare',()=>{
  const r=rng(5);
  for(let i=0;i<300;i++){
    const flags=Array.from({length:Math.floor(r()*8)},()=>r()<0.5);
    const p=L.goalProgress({goalType:'cert',completedTasks:flags},'2026-12-21');
    assert.ok(p.done<=p.total&&p.percent>=0&&p.percent<=100);
    assert.equal(p.total,flags.length);
  }
  const job={goalType:'job',jobPostings:[
    {company:'가',title:'정비',stage:'준비 중',deadline:'2026-12-31',tasks:[true,true,false,false]},
    {company:'나',title:'생산',stage:'불합격',tasks:[false,false,false,false]},
    {company:'다',title:'설비',stage:'관심',deadline:'2026-12-01',tasks:[false,false,false,false]},
    {company:'라',title:'보전',stage:'지원 완료',deadline:'2026-12-01',tasks:[true,true,true,true]}
  ]};
  assert.deepEqual(L.goalProgress(job,'2026-12-21'),{done:6,total:8,percent:75});
  assert.deepEqual(L.goalProgress({},'2026-12-21'),{done:0,total:0,percent:0});
});

test('focus: total minutes add up, and a resumed timer never shows more time than its length',()=>{
  const r=rng(11);
  const history=Array.from({length:50},()=>({date:'2026-12-21',minutes:Math.floor(r()*60)+1,category:pick(r,['study','job','personal'])}));
  const total=L.focusMinutes(history);
  assert.equal(total,history.reduce((a,x)=>a+x.minutes,0));
  assert.equal(L.focusMinutes(history,x=>x.category==='study')+L.focusMinutes(history,x=>x.category!=='study'),total);
  const now=Date.parse('2026-12-21T03:00:00Z');
  for(let i=0;i<200;i++){
    const minutes=Math.floor(r()*180)+1;
    const deadline=now+Math.floor((r()*2-0.5)*minutes*60000*2);
    const res=L.resumeFocus({status:'running',minutes,deadline,category:'job'},now);
    if(res.status==='running')assert.ok(res.remaining>=1&&res.remaining<=minutes*60);
    else assert.equal(res.status,'finished');
  }
});

/* ---------- 사용자 데이터 보존 ---------- */

function fullState(){
  return {
    schemaVersion:L.STATE_SCHEMA_VERSION,
    nickname:'지훈',mainGoal:'설비보전기사 따기',goalType:'cert',goalId:'g-main',
    completedTasks:[true,false,true,false,false],taskNames:[],
    activity:['습관 체크'],
    habits:[{id:'h1',name:'운동',checks:['2026-12-19','2026-12-20'],restDates:['2026-12-18']}],
    plannerEntries:[
      {id:'p1',title:'면접',date:'2026-12-24',time:'10:00',repeat:'none',done:false},
      {id:'p2',title:'필기 공부',date:'2026-12-01',time:'',repeat:'daily',until:'2027-02-01',doneDates:['2026-12-20'],skipDates:['2026-12-25']}
    ],
    focusHistory:[{date:'2026-12-20',minutes:25,category:'study',completedAt:'2026-12-20T01:00:00.000Z'}],
    jobPostings:[{id:'j1',company:'예시 회사',title:'설비정비',url:'https://example.com/job',stage:'준비 중',deadline:'2026-12-31',tasks:[true,false,false,false],notes:'메모',events:[{id:'e1',label:'1차 면접',date:'2027-01-05',time:'14:00'}]}],
    watchCompanies:[{id:'w1',name:'관심 회사',url:''}],
    favoriteCerts:[{name:'설비보전기사',code:'1234'}],
    otherGoals:[{id:'g-2',mainGoal:'생산직 취업',goalType:'job',parsedGoal:{},completedTasks:[false,false,false,false,false],policyIncome:'',policyIncomeAdded:false,certSchedule:null,selectedCompany:'',selectedJob:'',employmentStatus:'',career:'',education:'',ownedCert:'',favorite:false,taskNames:[]}],
    journal:[{date:'2026-12-20',mood:'good',text:'오늘은 괜찮았어요',createdAt:'2026-12-20T12:00:00Z',updatedAt:'2026-12-20T12:00:00Z'}],
    journalSettings:{remind:true,time:'21:00',days:[0,1,2,3,4,5,6],lastNotified:'',message:'',push:false},
    focusSettings:{minutes:25},
    lastBackupAt:'2026-12-01T00:00:00.000Z',
    someFutureField:{kept:true} // 새 버전에서 생긴 칸도 지워지면 안 돼요
  };
}

test('a full backup made by the app restores every record unchanged (nothing is lost on a round trip)',()=>{
  const state=fullState();
  const text=JSON.stringify({format:L.BACKUP_FORMAT,version:L.BACKUP_VERSION,exportedAt:'2026-12-21T00:00:00.000Z',state});
  const res=L.readBackup(text);
  assert.equal(res.ok,true,JSON.stringify(res.problems));
  assert.deepEqual(res.state,state);
  assert.equal(L.recordCount(res.state),L.recordCount(state));
  assert.equal(L.describeRecords(res.state),'일정 2개·습관 1개·집중 기록 1개·하루 기록 1개·공고 1개');
  assert.equal(L.describeRecords(null),'일정 0개·습관 0개·집중 기록 0개·하루 기록 0개·공고 0개');
});

test('sanitizeState keeps good data as it is, and cleaning twice gives the same result as cleaning once',()=>{
  const good=fullState();
  const once=L.sanitizeState(good);
  assert.deepEqual(once.dropped,[]);
  assert.deepEqual(once.state,good);
  const messy=Object.assign(fullState(),{
    habits:[{id:'h1',name:'운동',checks:['2026-12-19','bad-date']},{id:'<x>',name:'나쁜 id',checks:[]}],
    plannerEntries:[{id:'p1',title:'면접',date:'2026-12-24',time:'25:99',repeat:'yearly',until:'nope'}],
    journal:[{date:'2026-12-20',mood:'good',text:'a',updatedAt:'1'},{date:'2026-12-20',mood:'sad',text:'b',updatedAt:'2'}],
    nickname:42
  });
  const first=L.sanitizeState(messy).state;
  const second=L.sanitizeState(first);
  assert.deepEqual(second.state,first,'already-clean data is not changed again');
  assert.deepEqual(second.dropped,[]);
  // 나쁜 칸만 고치고 기록 자체는 남겨요
  assert.equal(first.habits.length,1);
  assert.deepEqual(first.habits[0].checks,['2026-12-19']);
  assert.deepEqual(first.plannerEntries[0],{id:'p1',title:'면접',date:'2026-12-24',time:'',repeat:'none',until:''});
  assert.equal(first.journal.length,1);
  assert.equal(first.journal[0].text,'b','the most recently changed record of a day wins');
});

test('migrateState never lowers the version, gives missing ids new ones and keeps every record',()=>{
  const old={schemaVersion:1,plannerEntries:[{id:'a',title:'매일',date:'2026-01-01',repeat:'daily',done:true},{title:'id 없음',date:'2026-01-02'}],habits:[{id:'x',name:'a',checks:[]},{id:'x',name:'b',checks:[]}]};
  const m=L.migrateState(old);
  assert.equal(m.schemaVersion,L.STATE_SCHEMA_VERSION);
  assert.equal(m.plannerEntries.length,2);
  assert.deepEqual(m.plannerEntries[0].doneDates,[]);
  assert.ok(m.plannerEntries[1].id,'a record without an id gets one');
  assert.equal(m.habits.length,2);
  assert.notEqual(m.habits[0].id,m.habits[1].id,'a duplicate id is replaced, the record is kept');
  assert.equal(L.migrateState({schemaVersion:9}).schemaVersion,9,'a newer version is not lowered');
  assert.equal(old.plannerEntries[0].done,true,'the input object is not changed');
});

test('switching, parking and removing goals never loses a goal (random sequence of 500 steps)',()=>{
  const r=rng(3);
  let n=0;const makeId=()=>'g'+(++n);
  const state={mainGoal:'첫 목표',goalType:'cert',completedTasks:[false,false,false,false,false]};
  let titles=new Set(['첫 목표']);
  for(let step=0;step<500;step++){
    const before=L.goalList(state,makeId).map(g=>g.title).sort();
    const action=pick(r,['add','switch','remove']);
    if(action==='add'&&L.canAddGoal(state)){
      assert.equal(L.parkActiveGoal(state,makeId),true);
      const title='목표 '+step;state.mainGoal=title;titles.add(title);
      const after=L.goalList(state,makeId).map(g=>g.title).sort();
      assert.deepEqual(after,[...before,title].sort());
    }else if(action==='switch'&&state.otherGoals&&state.otherGoals.length){
      const target=pick(r,state.otherGoals);
      assert.equal(L.switchGoal(state,makeId,target.id),true);
      assert.equal(state.mainGoal,target.mainGoal);
      assert.deepEqual(L.goalList(state,makeId).map(g=>g.title).sort(),before);
    }else if(action==='remove'){
      const list=L.goalList(state,makeId);
      const victim=pick(r,list);
      const res=L.removeGoal(state,makeId,victim.id);
      if(list.length<=1){assert.deepEqual(res,{ok:false,reason:'last'});assert.deepEqual(L.goalList(state,makeId).map(g=>g.title).sort(),before);}
      else{assert.equal(res.ok,true);const after=L.goalList(state,makeId).map(g=>g.title);assert.equal(after.length,before.length-1);assert.ok(!after.includes(victim.title)||before.filter(t=>t===victim.title).length>1);}
    }
    assert.ok(L.goalCount(state)>=1&&L.goalCount(state)<=L.MAX_GOALS);
    assert.ok(state.mainGoal,'there is always an active goal');
  }
});

test('snapshotGoal and applyGoal: a parked copy brings back the same goal, and changing the copy does not change the original',()=>{
  const state={mainGoal:'자격증',goalType:'cert',completedTasks:[true,false,false,false,false],parsedGoal:{cert:'설비보전기사'},taskNames:[]};
  const snap=L.snapshotGoal(state,()=>'g-1');
  assert.equal(snap.id,'g-1');
  assert.equal(state.goalId,'g-1');
  snap.parsedGoal.cert='바뀜';
  assert.equal(state.parsedGoal.cert,'설비보전기사','deep copy');
  const other={};
  L.applyGoal(other,L.snapshotGoal(state,()=>'unused'));
  assert.equal(other.mainGoal,'자격증');
  assert.deepEqual(other.completedTasks,[true,false,false,false,false]);
  assert.equal(other.goalId,'g-1');
  const empty={goalId:'old'};
  L.applyGoal(empty,null);
  assert.equal(empty.mainGoal,'');
  assert.equal('goalId' in empty,false);
});

test('restore warning: a much smaller backup, or one with fewer diary days, is called out before it replaces anything',()=>{
  const now=fullState();
  now.journal=Array.from({length:6},(_,i)=>({date:L.dateOffset('2026-12-01',i),mood:'good',text:'',createdAt:'',updatedAt:''}));
  now.focusHistory=Array.from({length:10},()=>({date:'2026-12-20',minutes:25}));
  const small={plannerEntries:[],habits:[],journal:[]};
  const text=L.backupConfirmText(small,'2026-11-01T00:00:00Z',now);
  assert.match(text,/훨씬 적어요/);
  assert.match(text,/하루 기록\(일기\)이 없어요/);
  assert.doesNotMatch(L.backupConfirmText(now,'2026-12-21T00:00:00Z',now),/⚠/);
});

test('posting steps and backup problem names',()=>{
  const p={stage:'면접',events:[{id:'e1',label:' 1차 면접 ',date:'2027-01-05',time:'14:00'},{id:'e2',label:'',date:'2027-01-06'},{id:'e3',label:'최종',date:'bad'}]};
  assert.deepEqual(L.postingEventsOf(p),[{id:'e1',label:'1차 면접',date:'2027-01-05',time:'14:00'}]);
  assert.deepEqual(L.postingEventsOf({...p,stage:'불합격'}),[]);
  assert.deepEqual(L.postingEventsOf({...p,stage:'지원 취소'}),[]);
  assert.deepEqual(L.postingEventsOf(null),[]);
  assert.equal(L.backupProblemNames(['habits','journal','habits']),'습관, 하루 기록');
  assert.equal(L.backupProblemNames(['what']),'기타 항목');
  assert.equal(L.backupProblemNames(['nickname','mainGoal','activity','habits','plannerEntries','journal']),'이름, 목표, 활동 기록, 습관, 일정 외');
});
