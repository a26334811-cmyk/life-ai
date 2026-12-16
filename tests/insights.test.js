/* Real numbers for the stats screen: progressInsightsHTML() (report) and focusHistoryHTML() (focus record).
   The clock is fixed, so every expected value below was worked out by hand from the dates. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

// "12:00 in Korea" = 03:00 UTC on the same date
const kst=date=>Date.parse(date+'T03:00:00Z');
function setup(date,{habits=[],history=[],period='week',nowMs}={}){
  const a=createApp(null,{now:nowMs||kst(date)});
  a.run('state.habits='+JSON.stringify(habits)+';state.focusHistory='+JSON.stringify(history)+";insightsPeriod='"+period+"';insightsSelectedDate=''");
  return a;
}
const report=a=>{
  const html=a.run('progressInsightsHTML()');
  const pick=(re,name)=>{const m=html.match(re);assert.ok(m,'missing '+name);return m[1];};
  return {
    html,
    period:pick(/class="meta insights-period">([^<]+)</,'period'),
    focus:Number(pick(/<strong>(\d+)분<\/strong><p class="meta">집중 시간/,'focus minutes')),
    active:Number(pick(/<strong>(\d+)일<\/strong><p class="meta">활동한 날/,'active days')),
    rate:pick(/<strong>([^<]+)<\/strong><p class="meta">습관 달성률/,'rate'),
    basis:pick(/습관 달성 (\d+\/\d+)회/,'basis'),
    habitsCount:Number(pick(/등록된 습관 (\d+)개/,'habit count')),
    dayButtons:(html.match(/class="insights-day /g)||[]).length,
    bars:[...html.matchAll(/<small>(.)<\/small><div class="meta">(\d+)분/g)].map(m=>m[1]+m[2])
  };
};
const record=a=>{
  const html=a.run('focusHistoryHTML()');
  const m=re=>html.match(re)[1];
  return {today:Number(m(/<strong>(\d+)분<\/strong><p class="meta">오늘/)),week:Number(m(/<strong>(\d+)분<\/strong><p class="meta">이번 주/)),all:m(/<strong>([^<]+)<\/strong><p class="meta">전체/)};
};

const history=[
  {date:'2026-11-29',minutes:30,category:'study'},
  {date:'2026-11-30',minutes:25,category:'study'},
  {date:'2026-11-30',minutes:10,category:'job'},
  {date:'2026-11-28',minutes:60,category:'study'},   // the Saturday before the week
  {date:'2026-12-01',minutes:45,category:'study'}    // in the future relative to Nov 30
];
const habits=[
  {id:'h1',name:'독서',createdAt:'2026-11-01',checks:['2026-11-28','2026-11-29','2026-11-30','2026-12-01']},
  {id:'h2',name:'운동',createdAt:'2026-11-30',checks:['2026-11-30']},   // made today
  {id:'h3',name:'물 마시기',checks:['2026-11-29']},                    // no creation date
  {id:'h4',name:'내일 시작',createdAt:'2026-12-01',checks:[]}          // not started yet
];

test('weekly report for a week that crosses the end of November (Mon 2026-11-30)',()=>{
  const r=report(setup('2026-11-30',{habits,history}));
  assert.equal(r.period,'11월 29일 ~ 12월 5일');
  // focus: 11-29 30 + 11-30 35 = 65 (11-28 is before the week, 12-01 is after today)
  assert.equal(r.focus,65);
  assert.equal(r.active,2);
  // 11-29: possible h1,h3 = 2, done h1,h3 = 2. 11-30: possible h1,h2,h3 = 3, done h1,h2 = 2. => 4/5
  assert.equal(r.basis,'4/5');assert.equal(r.rate,'80%');
  assert.equal(r.habitsCount,4);
  assert.deepEqual(r.bars,['일30','월35','화0','수0','목0','금0','토0']);
});

test('focus record: today, this week and total use the same fixed dates',()=>{
  const x=record(setup('2026-11-30',{habits,history}));
  assert.equal(x.today,35);
  assert.equal(x.week,65);          // 11-29 + 11-30 only
  assert.equal(x.all,'2시간 50분');  // 30+25+10+60+45 = 170 minutes
});

test('monthly report for November 2026',()=>{
  const r=report(setup('2026-11-30',{habits,history,period:'month'}));
  assert.equal(r.period,'11월 1일 ~ 11월 30일');
  assert.equal(r.dayButtons,30);
  assert.equal(r.focus,125);        // 60 + 30 + 35
  assert.equal(r.active,3);         // 11-28, 11-29, 11-30
  // possible: h1 30 days + h2 1 + h3 30 = 61; done: h1 3 (11-28,29,30) + h2 1 + h3 1 = 5
  assert.equal(r.basis,'5/61');assert.equal(r.rate,'8%');
});

test('week starts on Sunday: today being Sunday, Saturday and the first of a month',()=>{
  assert.equal(report(setup('2026-11-29')).period,'11월 29일 ~ 12월 5일');   // Sunday
  assert.equal(report(setup('2026-12-05')).period,'11월 29일 ~ 12월 5일');   // Saturday
  assert.equal(report(setup('2026-12-06')).period,'12월 6일 ~ 12월 12일');   // next Sunday
  assert.equal(report(setup('2026-12-01')).period,'11월 29일 ~ 12월 5일');   // Tuesday the 1st
});

test('leap year: February 2028 has 29 days, February 2026 has 28',()=>{
  const leap=report(setup('2028-02-29',{period:'month',history:[{date:'2028-02-29',minutes:20,category:'study'},{date:'2028-03-01',minutes:99,category:'study'}]}));
  assert.equal(leap.period,'2월 1일 ~ 2월 29일');assert.equal(leap.dayButtons,29);
  assert.equal(leap.focus,20,'March 1 is outside February');
  const plain=report(setup('2026-02-10',{period:'month'}));
  assert.equal(plain.period,'2월 1일 ~ 2월 28일');assert.equal(plain.dayButtons,28);
  const week=report(setup('2028-02-29',{history:[{date:'2028-02-29',minutes:20,category:'study'}]}));
  assert.equal(week.period,'2월 27일 ~ 3월 4일','the week runs through the leap day into March');
  assert.equal(week.focus,20);
});

test('a habit made today only counts from today, and no habits shows a dash instead of 0%',()=>{
  const r=report(setup('2026-11-30',{habits:[{id:'n',name:'새 습관',createdAt:'2026-11-30',checks:[]}]}));
  assert.equal(r.basis,'0/1');assert.equal(r.rate,'0%','one possible day (today), nothing done');
  const done=report(setup('2026-11-30',{habits:[{id:'n',name:'새 습관',createdAt:'2026-11-30',checks:['2026-11-30']}]}));
  assert.equal(done.rate,'100%');assert.equal(done.active,1);
  const none=report(setup('2026-11-30'));
  assert.equal(none.rate,'—');assert.equal(none.basis,'0/0');assert.equal(none.focus,0);assert.equal(none.active,0);
});

test('records without a date or without checks do not break the numbers',()=>{
  const a=setup('2026-11-30',{habits:[{id:'x',name:'검사 없음'},{id:'y',name:'날짜 없음',checks:['2026-11-30']}],
    history:[{minutes:99,category:'study'},{date:'2026-11-30',minutes:25,category:'study'}]});
  const r=report(a);
  assert.equal(r.focus,25,'an entry without a date is not counted in any day');
  assert.equal(r.basis,'1/4');  // 2 habits x 2 days (11-29, 11-30) possible, 1 done
  const x=record(a);
  assert.equal(x.today,25);assert.equal(x.week,25);
});

/* #618: the end-of-year month, the colour of each calendar cell, dates after today and before a habit was made */
const levels=html=>Object.fromEntries([...html.matchAll(/class="insights-day (\w+)[^"]*" aria-label="(\d{4}-\d{2}-\d{2}) 집중/g)].map(m=>[m[2],m[1]]));

test('monthly report for December 2026: 31 cells, cell colours, nothing after today or outside the month',()=>{
  const dec=[
    {date:'2026-12-01',minutes:20,category:'study'},   // 20/80 = .25 -> medium
    {date:'2026-12-05',minutes:10,category:'study'},   // 10/80 = .125 -> low
    {date:'2026-12-10',minutes:40,category:'study'},   // 40/80 = .5 -> high
    {date:'2026-12-15',minutes:80,category:'study'},   // the biggest day -> max
    {date:'2026-12-16',minutes:100,category:'study'},  // after today: not counted, not the biggest
    {date:'2027-01-01',minutes:50,category:'study'},   // next month
    {date:'2026-11-30',minutes:70,category:'study'}    // last month
  ];
  const a=setup('2026-12-15',{period:'month',history:dec,habits:[
    {id:'h',name:'독서',createdAt:'2026-12-10',checks:['2026-12-05','2026-12-10','2026-12-12','2026-12-16']}
  ]});
  const r=report(a);
  assert.equal(r.period,'12월 1일 ~ 12월 31일');
  assert.equal(r.dayButtons,31);
  assert.equal(r.focus,150);                                  // 20 + 10 + 40 + 80
  assert.equal(r.active,5);                                   // 12-01, 12-05, 12-10, 12-12 (habit only), 12-15
  assert.equal(r.basis,'2/6');assert.equal(r.rate,'33%');     // possible 12-10..12-15 = 6; done 12-10 and 12-12 (12-05 is before the habit, 12-16 is after today)
  const l=levels(r.html);
  assert.equal(Object.keys(l).length,31);
  assert.equal(l['2026-12-01'],'medium');assert.equal(l['2026-12-05'],'low');assert.equal(l['2026-12-10'],'high');assert.equal(l['2026-12-15'],'max');
  assert.equal(l['2026-12-02'],'none');
  assert.equal(l['2026-12-16'],'future');assert.equal(l['2026-12-31'],'future');
  assert.equal((r.html.match(/aria-hidden="true"/g)||[]).length,2,'Dec 1 2026 is a Tuesday: two blanks before it');
});

test('a week that crosses New Year runs 12-27 ~ 01-02 and ignores days after today',()=>{
  const r=report(setup('2026-12-31',{
    history:[{date:'2026-12-26',minutes:60,category:'study'},{date:'2026-12-27',minutes:30,category:'study'},{date:'2026-12-31',minutes:25,category:'study'},{date:'2027-01-01',minutes:99,category:'study'}],
    habits:[{id:'h',name:'독서',createdAt:'2026-12-30',checks:['2026-12-30','2026-12-31','2027-01-01']}]
  }));
  assert.equal(r.period,'12월 27일 ~ 1월 2일');
  assert.equal(r.focus,55);assert.equal(r.active,3);          // 12-27, 12-30 (habit), 12-31
  assert.deepEqual(r.bars,['일30','월0','화0','수0','목25','금0','토0']);
  assert.equal(r.basis,'2/2');assert.equal(r.rate,'100%');
});

test('January 1: the monthly report starts a new year and does not count December',()=>{
  const r=report(setup('2027-01-01',{period:'month',history:[{date:'2026-12-31',minutes:50,category:'study'},{date:'2027-01-01',minutes:15,category:'study'}]}));
  assert.equal(r.period,'1월 1일 ~ 1월 31일');assert.equal(r.dayButtons,31);
  assert.equal(r.focus,15);assert.equal(r.active,1);
  const l=levels(r.html);
  assert.equal(l['2027-01-01'],'max');assert.equal(l['2027-01-02'],'future');
});

test('the Korean date decides the day: 01:00 on Dec 1 in Korea is still Nov 30 in UTC',()=>{
  const a=setup('2026-12-01',{history,nowMs:Date.parse('2026-11-30T16:00:00Z')});
  assert.equal(a.run('koreaToday()'),'2026-12-01');
  const x=record(a);
  assert.equal(x.today,45,'only the Dec 1 session counts as today');
  assert.equal(x.week,110);   // 11-29 30 + 11-30 35 + 12-01 45
  assert.equal(report(a).focus,110);
});
