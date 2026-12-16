const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createApp,html}=require('./helpers/app-harness.js');
const L=require('../logic.js');

/* Tests added on 2026-12-16 for gaps found in the review (#1346 #1349 #1351 #1352 #1354 #1437 #1438 #1440 #1523 #1524). */
const NOW=Date.parse('2026-05-10T03:00:00Z');

/* ---- Q-Net: several pages, and one page failing ---- */
const qnetPath=require.resolve('../netlify/functions/qnet-schedule');
function qnetSetup(responder){
  delete require.cache[qnetPath];
  process.env.DATA_GO_KR_SERVICE_KEY='test';
  global.fetch=async(url)=>{
    const out=responder(new URL(url));
    if(out&&typeof out==='object')return {ok:out.status>=200&&out.status<300,status:out.status,text:async()=>out.body};
    return {ok:true,status:200,text:async()=>out};
  };
  const raw=require(qnetPath).handler;
  return event=>raw({headers:{host:'app.example',referer:'https://app.example/index.html'},...event});
}
const year=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date());
const scheduleItem=n=>`<item><implYy>${year}</implYy><implSeq>${n}</implSeq><description>정기 ${n}회</description><docRegStartDt>${year}0${1+n%8}01</docRegStartDt><docRegEndDt>${year}0${1+n%8}05</docRegEndDt><docExamStartDt>${year}0${1+n%8}20</docExamStartDt></item>`;

test('an exam schedule that comes in several pages is read page by page and every page is used',async()=>{
  const asked=[];
  const handler=qnetSetup(url=>{
    if(url.hostname==='openapi.q-net.or.kr')return '<response><totalCount>1</totalCount><item><jmcd>1150</jmcd><jmfldnm>전기기사</jmfldnm><qualgbcd>T</qualgbcd></item></response>';
    const page=Number(url.searchParams.get('pageNo'));asked.push(page);
    const first=(page-1)*50;
    const count=Math.min(50,120-first);
    return `<response><header><resultCode>00</resultCode></header><body><totalCount>120</totalCount>${Array.from({length:count},(_,i)=>scheduleItem(first+i+1)).join('')}</body></response>`;
  });
  const r=await handler({queryStringParameters:{name:'전기기사',code:'1150',year}});
  assert.equal(r.statusCode,200);
  assert.deepEqual(asked,[1,2,3],'three pages of 50, 50 and 20');
  assert.equal(JSON.parse(r.body).rounds.length,120,'every item of every page is in the answer');
});

test('an answer that keeps giving the same full page stops with a clear error instead of looping for ever',async()=>{
  let calls=0;
  const handler=qnetSetup(url=>{
    if(url.hostname==='openapi.q-net.or.kr')return '<response><totalCount>1</totalCount><item><jmcd>1150</jmcd><jmfldnm>전기기사</jmfldnm><qualgbcd>T</qualgbcd></item></response>';
    calls++;
    return `<response><header><resultCode>00</resultCode></header><body><totalCount>999999</totalCount>${Array.from({length:50},(_,i)=>scheduleItem(i+1)).join('')}</body></response>`;
  });
  const r=await handler({queryStringParameters:{name:'전기기사',code:'1150',year}});
  assert.equal(r.statusCode,502);
  assert.ok(calls<=20,'at most 20 pages are asked for: '+calls);
  const empty=qnetSetup(url=>url.hostname==='openapi.q-net.or.kr'
    ?'<response><totalCount>1</totalCount><item><jmcd>1150</jmcd><jmfldnm>전기기사</jmfldnm><qualgbcd>T</qualgbcd></item></response>'
    :'<response><header><resultCode>00</resultCode></header><body><totalCount>5</totalCount></body></response>');
  assert.equal((await empty({queryStringParameters:{name:'전기기사',code:'1150',year}})).statusCode,502,'a count with no items is an error');
});

test('when one page of the qualification list fails, the answer is an error and the next search starts again from the beginning',async()=>{
  let fail=true,pageCalls=0;
  const item=(code,name)=>`<item><jmcd>${code}</jmcd><jmfldnm>${name}</jmfldnm><qualgbcd>T</qualgbcd></item>`;
  const handler=qnetSetup(url=>{
    pageCalls++;
    const page=url.searchParams.get('pageNo');
    if(page==='2'&&fail)return {status:500,body:'boom'};
    return `<response><totalCount>2</totalCount>${page==='1'?item('1150','전기기사'):item('2035','설비보전산업기사')}</response>`;
  });
  const bad=await handler({queryStringParameters:{mode:'search',q:'기사'}});
  assert.equal(bad.statusCode,502);
  assert.match(JSON.parse(bad.body).message,/자격증 목록을 가져오지 못했어요/);
  fail=false;
  const good=await handler({queryStringParameters:{mode:'search',q:'기사'}});
  assert.equal(good.statusCode,200);
  assert.equal(JSON.parse(good.body).items.length,2,'a whole list, not half of one');
});

/* ---- holidays: fixed official dates ---- */
test('the lunar holidays are exactly on the official days (not a day earlier or later)',()=>{
  // [year, first day of Seollal, first day of Chuseok, Buddha day] as announced in the yearly official calendars
  const official={
    2025:{seol:['2025-01-28','2025-01-29','2025-01-30'],buddha:'2025-05-05',chuseok:['2025-10-05','2025-10-06','2025-10-07']},
    2026:{seol:['2026-02-16','2026-02-17','2026-02-18'],buddha:'2026-05-24',chuseok:['2026-09-24','2026-09-25','2026-09-26']},
    2027:{seol:['2027-02-06','2027-02-07','2027-02-08'],buddha:'2027-05-13',chuseok:['2027-09-14','2027-09-15','2027-09-16']},
    2028:{seol:['2028-01-26','2028-01-27','2028-01-28'],buddha:'2028-05-02',chuseok:['2028-10-02','2028-10-03','2028-10-04']},
    2029:{seol:['2029-02-12','2029-02-13','2029-02-14'],buddha:'2029-05-20',chuseok:['2029-09-21','2029-09-22','2029-09-23']},
    2030:{seol:['2030-02-02','2030-02-03','2030-02-04'],buddha:'2030-05-09',chuseok:['2030-09-11','2030-09-12','2030-09-13']}
  };
  for(const [y,o] of Object.entries(official)){
    for(const d of o.seol)assert.match(L.holidayName(d)||'',/설날/,d);
    for(const d of o.chuseok)assert.match(L.holidayName(d)||'',/추석/,d);
    assert.match(L.holidayName(o.buddha)||'',/부처님오신날/,o.buddha);
    const before=L.dateOffset(o.seol[0],-1),after=L.dateOffset(o.seol[2],1);
    assert.doesNotMatch(L.holidayName(before)||'',/설날/,y+' day before Seollal');
    assert.doesNotMatch(L.holidayName(after)||'',/^설날/,y+' day after Seollal is at most a substitute day');
    assert.doesNotMatch(L.holidayName(L.dateOffset(o.buddha,-1))||'',/부처님오신날/,y);
    assert.doesNotMatch(L.holidayName(L.dateOffset(o.buddha,1))||'',/부처님오신날/,y);
  }
});

/* ---- the calendar works the posting steps and exam dates out only a few times ---- */
test('drawing the calendar works out the posting steps and exam dates only a few times, not once per day cell',()=>{
  const a=createApp(JSON.stringify({mainGoal:'x',jobPostings:[{id:'p',company:'가',title:'나',stage:'관심',deadline:'2026-05-12',tasks:[false,false,false,false]}]}),{now:NOW});
  a.run('globalThis.__ext=0;const __orig=plannerExternalContext;plannerExternalContext=function(){globalThis.__ext++;return __orig.apply(this,arguments);}');
  a.run('renderCalendar()');
  const n=a.run('globalThis.__ext');
  assert.ok(n>=1&&n<=4,'plannerExternalContext ran '+n+' times for one calendar draw (42 cells)');
});

/* ---- sending in groups, with a clock that runs out only after the first group ---- */
test('a slow sending run sends the first group of 10, then stops and says how many it left',async()=>{
  const dir=path.join(__dirname,'..','netlify','functions');
  const load=name=>import(pathToFileURL(path.join(dir,name)).href);
  const runtime=await load('lib/push-runtime.mjs');
  const core=require('../netlify/functions/lib/push-core.js');
  const NOWMS=Date.parse('2026-11-25T12:30:00Z');
  const map=new Map();
  runtime.hooks.store={map,async get(k){return map.has(k)?JSON.parse(map.get(k)):null;},async setJSON(k,v){map.set(k,JSON.stringify(v));},async delete(k){map.delete(k);},async list(){return {blobs:[...map.keys()].map(key=>({key}))};}};
  runtime.hooks.now=()=>NOWMS;
  const sent=[];
  const realNow=Date.now;let extra=0;
  runtime.hooks.send=async(sub)=>{sent.push(sub.endpoint);if(sent.length===10)extra=60000;}; // the 10th message takes the run past its 20 seconds
  Date.now=()=>realNow()+extra;
  try{
    for(let i=0;i<25;i++){
      const sub={endpoint:'https://fcm.googleapis.com/fcm/send/p'+i+'-token',keys:{p256dh:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',auth:'tBHItJI5svbpez7KI4CCXg'}};
      map.set(core.recordId(sub.endpoint),JSON.stringify(core.buildRecord(sub,{remind:true,time:'21:00',days:[0,1,2,3,4,5,6]},'',null,NOWMS)));
    }
    const send=(await load('push-send.mjs')).default;
    const r=await (await send()).json();
    assert.equal(r.sent,10,'the first group is sent');
    assert.equal(r.skipped,15,'the other 15 wait for the next run');
    assert.equal(r.checked,10);
  }finally{Date.now=realNow;}
});

/* ---- every button function exists at the top of the page script ---- */
test('every function named by a button is defined at the top level of the page script (an inner function would not work)',()=>{
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  const main=scripts[scripts.length-1];
  const top=new Set();
  for(const m of main.matchAll(/^(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)/gm))top.add(m[1]);
  for(const m of main.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm))top.add(m[1]);
  const browser=new Set(['alert','confirm','prompt','setTimeout','if','for','while','switch','return','function','event','history','location','Math','JSON','String','Number','Boolean','Date','Array','Object','parseInt','encodeURIComponent','decodeURIComponent']);
  const missing=new Set();
  for(const m of html.matchAll(/\son(?:click|change|input|keydown|keyup|toggle|submit|focus|blur)=(?:"([^"]*)"|'([^']*)')/g)){
    const code=(m[1]||m[2]).replace(/\$\{[^}]*\}/g,'');
    for(const c of code.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)){
      if(!browser.has(c[2])&&!top.has(c[2]))missing.add(c[2]);
    }
  }
  assert.deepEqual([...missing],[],'button functions that are not defined at the top level');
});

/* ---- the last rule wins: touch sizes are checked on the final value ---- */
function lastDeclaration(css,selector,prop){
  let value=null;
  const rule=/([^{}]+)\{([^{}]*)\}/g;
  let m;
  while((m=rule.exec(css))){
    const selectors=m[1].split(',').map(x=>x.trim().replace(/\s+/g,' '));
    if(!selectors.includes(selector))continue;
    const d=m[2].match(new RegExp('(?:^|;)\\s*'+prop+'\\s*:\\s*([^;]+)','i'));
    if(d)value=d[1].trim();
  }
  return value;
}
test('the finger-size rules are not undone by a later rule',()=>{
  const css=html.slice(html.indexOf('<style>'),html.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g,'');
  const px=v=>v&&Number(String(v).replace('px','').replace('!important',''));
  const mustBe44=[['.planner-toolbar button.btn','min-height'],['.insights-switch button.btn','min-height'],['.recovery-choices button.btn','min-height'],['.pill','min-height'],['.habit-row .habit-yesterday','min-height'],['.soft-overview-action','min-height'],['.focus-history-more summary','min-height'],['.insights-details summary','min-height'],['#jobHub summary','min-height']];
  for(const [selector,prop] of mustBe44)assert.ok(px(lastDeclaration(css,selector,prop))>=44,selector+' ends with '+lastDeclaration(css,selector,prop));
  assert.ok(px(lastDeclaration(css,'#focusPanel .focus-options select','font-size'))>=16,'select text is at least 16px (no zoom on iPhone)');
});

/* ---- an old logic.js with the right names but old behaviour is caught by the version ---- */
test('the page and logic.js carry the same version stamp, so a mixed-up pair repairs itself',()=>{
  assert.match(L.LOGIC_VERSION||'',/^[0-9a-f]{12}$/);
  const guard=html.match(/<script id="logic-guard">([\s\S]*?)<\/script>/)[1];
  assert.ok(guard.includes("'"+L.LOGIC_VERSION+"'"),'the guard in index.html expects the same version');
  const sync=require('../scripts/sync-nested.js');
  assert.equal(L.LOGIC_VERSION,sync.logicStamp(),'the stamp is current: run node scripts/sync-nested.js after changing logic.js');
});
