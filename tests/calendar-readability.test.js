const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp,html}=require('./helpers/app-harness.js');
const L=require('../logic.js');

/* Calendar readability: other-month days, weekend and holiday colours, today vs chosen day, only the weeks a month needs. */

const cells=a=>a.el('calendarContent').innerHTML.match(/<button type="button" class="planner-day[\s\S]*?<\/button>/g)||[];
const show=(a,date,view='month')=>{a.run(`plannerView='${view}';plannerSelected='${date}';renderCalendar()`);return cells(a);};
const cellOf=(list,day,month)=>list.find(c=>new RegExp(`aria-label="${month}월 ${day}일 `).test(c));

test('holiday names: fixed days, lunar days and substitute days',()=>{
  const n=L.holidayName;
  assert.equal(n('2026-08-15'),'광복절');
  assert.equal(n('2026-08-17'),'대체공휴일','Saturday holiday earns the next Monday');
  assert.equal(n('2026-05-25'),'대체공휴일','Buddha day on a Sunday');
  assert.equal(n('2026-09-25'),'추석');
  assert.equal(n('2026-09-28'),'','a Saturday inside 추석 earns no substitute');
  assert.equal(n('2026-10-05'),'대체공휴일');
  assert.equal(n('2026-07-17'),'제헌절','public holiday from 2026');
  assert.equal(n('2026-05-01'),'노동절');
  assert.equal(n('2025-07-17'),'','not yet a holiday in 2025');
  assert.equal(n('2027-02-09'),'대체공휴일');
  assert.equal(n('2028-01-27'),'설날','Korean lunar calendar: a day later than the Chinese one');
  assert.equal(n('2028-10-03'),'개천절 · 추석');
  assert.equal(n('2028-10-05'),'대체공휴일','two holidays on one day earn one substitute');
  assert.equal(n('2025-05-06'),'대체공휴일');
  assert.equal(n('2026-06-06'),'현충일');
  assert.equal(n('2026-06-08'),'','현충일 on a Saturday earns no substitute');
  assert.equal(n('2026-01-02'),'');
  assert.equal(n('모름'),'');
  assert.equal(n(''),'');
});

test('2027 has the 7 substitute days of the official calendar',()=>{
  let subs=0;
  for(let d='2027-01-01';d.startsWith('2027');d=L.dateOffset(d,1))if(L.holidayName(d)==='대체공휴일')subs++;
  assert.equal(subs,7);
});

test('lunar holiday table is close to the lunar calendar of the browser (typos) and covers the years announced',()=>{
  const f=new Intl.DateTimeFormat('en-u-ca-chinese',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'});
  const lunar=date=>{const p=f.formatToParts(new Date(date+'T03:00:00Z'));return p.find(x=>x.type==='month').value+'/'+p.find(x=>x.type==='day').value;};
  for(let y=L.HOLIDAY_YEARS.from;y<=L.HOLIDAY_YEARS.to;y++){
    const names={};
    for(let d=y+'-01-01';d.startsWith(String(y));d=L.dateOffset(d,1)){const n=L.holidayName(d);for(const key of ['설날','부처님오신날','추석'])if(n.split(' · ').includes(key))names[key]=d;}
    assert.deepEqual(Object.keys(names).sort(),['부처님오신날','설날','추석'],String(y));
    // Chinese and Korean lunar calendars may differ by one day in a few years, so accept a day before
    const near=(date,want)=>[date,L.dateOffset(date,-1)].some(x=>lunar(x)===want);
    assert.ok(near(names['설날'],'1/1'),y+' 설날');
    assert.ok(near(names['부처님오신날'],'4/8'),y+' 부처님오신날');
    assert.ok(near(names['추석'],'8/15'),y+' 추석');
  }
});

test('month view shows only the weeks the month needs',()=>{
  const a=createApp();
  assert.equal(show(a,'2026-02-10').length,28,'Feb 2026 starts on Sunday and has 28 days: 4 weeks');
  assert.equal(show(a,'2026-05-10').length,42,'May 2026 needs 6 weeks');
  assert.equal(show(a,'2026-11-10').length,35,'Nov 2026: 5 weeks');
  assert.equal(show(a,'2026-12-10').length,35);
  // every month: whole weeks, the first of the month is in the first week, the last day in the last week
  for(let m=1;m<=12;m++){
    const date='2027-'+String(m).padStart(2,'0')+'-15',list=show(a,date);
    assert.equal(list.length%7,0);
    assert.ok(list.length>=28&&list.length<=42);
    assert.ok(/class="planner-day[^"]*"[^>]*aria-label="\d+월 1일 /.test(list.slice(0,7).join('')),m+' first day in first row');
    assert.ok(!/ other/.test(list[list.length-1]&&list.slice(-7).filter(c=>!/\bother\b/.test(c)).length?'':' other'),m+' last row has a day of the month');
  }
});

test('days of the neighbouring months are marked, weekdays in the header are coloured',()=>{
  const a=createApp();
  const list=show(a,'2026-05-15');
  assert.equal(list.filter(c=>/\bother\b/.test(c)).length,11);
  const header=a.el('calendarContent').innerHTML.match(/<div class="planner-weekday[^"]*">[^<]+<\/div>/g);
  assert.deepEqual(header.map(x=>x.replace(/<[^>]+>/g,'')),['일','월','화','수','목','금','토']);
  assert.match(header[0],/sun/);assert.match(header[6],/sat/);
  assert.ok(header.slice(1,6).every(x=>!/sun|sat/.test(x)));
});

test('Sundays and holidays are red, Saturdays blue (also in the week view)',()=>{
  const a=createApp();
  const list=show(a,'2026-08-15');
  assert.match(cellOf(list,16,8),/ d-red/,'Sunday');
  assert.match(cellOf(list,15,8),/ d-red/,'Saturday that is a holiday is red');
  assert.match(cellOf(list,15,8),/공휴일 광복절/);
  assert.match(cellOf(list,22,8),/ d-blue/,'ordinary Saturday');
  assert.doesNotMatch(cellOf(list,19,8),/d-red|d-blue/,'weekday');
  assert.match(cellOf(list,17,8),/ d-red/,'substitute holiday');
  const wk=show(a,'2026-08-26','week');
  assert.equal(wk.length,7);
  assert.match(wk[0],/d-red/);assert.match(wk[6],/d-blue/);
  assert.ok(wk.slice(1,6).every(c=>!/d-red|d-blue/.test(c)),'ordinary weekdays keep the normal colour');
  const holidays=show(a,'2026-09-25','week');
  assert.ok(holidays.slice(4,7).every(c=>/d-red/.test(c)),'추석 on Friday and Saturday (both red) and the Sunday');
});

test('a holiday in the shown month is in its cell and in the day list',()=>{
  const a=createApp();
  const list=show(a,'2026-10-03');
  assert.match(cellOf(list,3,10),/class="pd-hol"[^>]*>개천절</);
  assert.match(a.el('calendarContent').innerHTML,/class="holiday-note">🎌 개천절 \(공휴일\)/);
  show(a,'2026-10-06');
  assert.doesNotMatch(a.el('calendarContent').innerHTML,/class="holiday-note"/);
});

test('today and the chosen day look different (filled number vs framed cell)',()=>{
  const a=createApp(undefined,{now:Date.parse('2026-05-12T03:00:00Z')});
  const list=show(a,'2026-05-20');
  const today=cellOf(list,12,5),chosen=cellOf(list,20,5);
  assert.match(today,/ today /);assert.doesNotMatch(today,/ selected /);
  assert.match(chosen,/ selected /);assert.doesNotMatch(chosen,/ today /);
  const css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(css,/\.planner-day\.today strong[^{]*\{background:var\(--primary\);color:#fff\}/,'today: filled circle');
  assert.match(css,/\.planner-day\.selected\{background:#d6e6ff;box-shadow:inset 0 0 0 2px #0b3a8f\}/,'chosen day: frame and tint');
  assert.doesNotMatch(css,/\.planner-day\.today\{[^}]*border/,'today is no longer a second frame');
});

test('the number sits in the same place with or without events',()=>{
  const css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(css,/\.planner-day\{[^}]*display:flex;flex-direction:column;[^}]*justify-content:flex-start\}/,'content starts at the top');
  assert.match(css,/\.planner-day strong\{[^}]*height:26px/,'the number has a fixed box');
  const a=createApp();
  a.run("state.plannerEntries=[{id:'x1',title:'공부하기',date:'2026-05-12',time:'',category:'personal',repeat:'none',until:'',priority:'normal'}];");
  const list=show(a,'2026-05-12');
  for(const day of [11,12]){
    const c=cellOf(list,day,5);
    assert.match(c,new RegExp(`<button[^>]*><strong>${day}</strong>`),'the number is always the first thing in the cell');
  }
});

test('colours are readable and other-month days are lighter',()=>{
  const css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const lum=hex=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
  const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05);};
  const red=css.match(/\.planner-day\.d-red strong\{color:(#[0-9a-f]{6})\}/)[1],blue=css.match(/\.planner-day\.d-blue strong\{color:(#[0-9a-f]{6})\}/)[1];
  for(const bg of ['#ffffff','#d6e6ff']){assert.ok(ratio(red,bg)>=4.5,'red on '+bg);assert.ok(ratio(blue,bg)>=4.5,'blue on '+bg);}
  const other=css.match(/\.planner-day\.other\{background:(#[0-9a-f]{6});[^}]*color:(#[0-9a-f]{6})\}/);
  assert.ok(lum(other[1])<1&&lum(other[1])>0.85,'light grey background');
  const sat=hex=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return Math.max(...c)-Math.min(...c);};
  const weekendOther=css.match(/\.planner-day\.other\.d-red strong[^{]*\{color:(#[0-9a-f]{6})\}/)[1];
  assert.ok(sat(weekendOther)<sat(red),'weekend of another month is less saturated');
  assert.ok(sat(css.match(/\.planner-day\.other\.d-blue strong\{color:(#[0-9a-f]{6})\}/)[1])<sat(blue));
});

test('saving and opening an event still works from the new grid',async()=>{
  const a=createApp();
  a.run("plannerSelected='2026-05-12';renderCalendar()");
  a.run("plannerSelect('2026-05-13',true)");
  assert.equal(a.run('plannerSelected'),'2026-05-13');
  a.run('plannerOpenForm()');
  a.el('plannerTitle').value='치과';a.el('plannerDate').value='2026-05-13';a.el('plannerTime').value='';
  a.el('plannerCategory').value='personal';a.el('plannerRepeat').value='none';a.el('plannerUntil').value='';a.el('plannerPriority').value='normal';
  await a.run('plannerSave()');
  const list=cells(a);
  assert.match(cellOf(list,13,5),/일정 1개/);
  assert.match(cellOf(list,13,5),/>• 치과</);
});
