const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('./helpers/app-harness.js');

/* #583: 끝 날짜에 월이 없어도(10월 1일 ~ 15일) 끝 날짜가 마감일로 뽑힌다. */
test('"10월 1일 ~ 15일" picks the 15th, not the 1st',()=>{
  const L=require('../logic.js');
  for(const t of ['접수기간: 10월 1일 ~ 15일 마감','접수기간: 10월 1일 ~ 15일','지원기간 10월 1일(수) ~ 15일(수) 18:00까지','접수 10월 1일~15일']){
    assert.equal(L.extractDeadline(t,'2026-09-20')?.date,'2026-10-15',t);
  }
});

/* #580 */
test('opening the calendar after midnight moves the selected day to the new today',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}));
  a.run('renderCalendar()');
  const before=a.run('plannerSelected');
  a.clock.now+=24*3600*1000;
  a.run('renderCalendar()'); // visibilitychange 없이 일정 탭만 다시 열었을 때
  assert.notEqual(a.run('plannerSelected'),before);
  assert.equal(a.run('plannerSelected'),a.run('koreaToday()'));
});

test('a day the user picked by hand is kept after midnight',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x'}));
  a.run('renderCalendar()');
  a.run("plannerSelect('2026-05-20')");
  a.clock.now+=24*3600*1000;
  a.run('renderCalendar()');
  assert.equal(a.run('plannerSelected'),'2026-05-20');
});

const L=require('../logic.js');

test('records that share an id get new ids, the first one keeps its id (#592)',()=>{
  const raw={schemaVersion:2,
    habits:[{id:'h1',name:'운동',checks:[]},{id:'h1',name:'독서',checks:[]},{name:'물 마시기',checks:[]}],
    plannerEntries:[{id:'p1',title:'가',date:'2026-05-10'},{id:'p1',title:'나',date:'2026-05-11'}]};
  const out=L.sanitizeState(L.migrateState(raw)).state;
  assert.equal(out.habits.length,3,'nothing is dropped');
  assert.equal(out.habits[0].id,'h1');
  const habitIds=out.habits.map(h=>h.id);
  assert.equal(new Set(habitIds).size,3,'every habit has its own id');
  const plannerIds=out.plannerEntries.map(e=>e.id);
  assert.equal(plannerIds[0],'p1');
  assert.equal(new Set(plannerIds).size,2);
  assert.ok(out.habits.every(h=>L.sanitizeState({habits:[h]}).state.habits.length===1),'the new ids pass the saved-data check');
  // data that is already fine is not changed
  const fine={schemaVersion:2,habits:[{id:'a',name:'x',checks:[]},{id:'b',name:'y',checks:[]}]};
  assert.deepEqual(L.migrateState(fine).habits.map(h=>h.id),['a','b']);
});

test('after a check box is ticked and the list is redrawn, the keyboard focus goes to the new copy of the same box (#596)',async()=>{
  const a=createApp(JSON.stringify({schemaVersion:2,mainGoal:'x',goalType:'custom',completedTasks:[false,false,false,false,false]}));
  const box=(onchange)=>({onchange,focused:null,getAttribute(k){return k==='onchange'?this.onchange:null;},focus(o){this.focused=o||true;}});
  let list=[box('toggleTask(1)'),box('toggleTask(2)'),box('toggleTask(3)')];
  const old=list[1];
  const doc=a.context.document;
  doc.activeElement=old;
  doc.querySelector=sel=>sel==='.screen.active'?{querySelectorAll:()=>list}:null;
  // the redraw makes brand-new boxes, like innerHTML does
  a.context.__redraw=()=>{list=[box('toggleTask(1)'),box('toggleTask(2)'),box('toggleTask(3)')];};
  a.run('renderTasks=()=>__redraw()');
  await a.run('toggleTask(2)');
  assert.equal(a.saved().completedTasks[2],true,'the tick is saved');
  assert.ok(!old.focused,'the removed box is not the one focused');
  assert.ok(list[1].focused,'the new copy of the same box has the focus');
  assert.equal(list[0].focused,null);
  assert.equal(list[2].focused,null);
});

test('redrawing with nothing focused (a mouse tap) does not move the focus and still redraws (#596)',()=>{
  const a=createApp(JSON.stringify({schemaVersion:2}));
  a.context.document.activeElement=null;
  let drawn=0;
  a.context.__draw=()=>{drawn++;};
  a.run('redrawKeepingFocus(()=>__draw())');
  assert.equal(drawn,1);
});
