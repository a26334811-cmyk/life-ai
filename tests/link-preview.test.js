const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHandler,parsePage,isPrivateIp,assertPublicUrl,decodeBytes,guardedLookup,createSafeFetch}=require('../netlify/functions/link-preview.js');

const SAME_ORIGIN={'sec-fetch-site':'same-origin'};
const publicLookup=async()=>[{address:'93.184.216.34',family:4}];
const page=(body,{status=200,type='text/html; charset=utf-8',headers={}}={})=>({
  status,ok:status>=200&&status<300,
  headers:{get:k=>({'content-type':type,...headers}[k.toLowerCase()]??null)},
  body:undefined,
  arrayBuffer:async()=>{const b=Buffer.isBuffer(body)?body:Buffer.from(body);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}
});
const call=async(url,fetchImpl,lookupImpl=publicLookup)=>{
  const handler=createHandler({fetchImpl,lookupImpl});
  const res=await handler({queryStringParameters:{url},headers:SAME_ORIGIN});
  return {status:res.statusCode,body:JSON.parse(res.body)};
};

const JSON_LD=`<html><head><title>시설관리 신입 - 사람인</title>
<meta property="og:site_name" content="사람인">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"도시가스 시설관리 &amp; 안전 신입","hiringOrganization":{"@type":"Organization","name":"삼천리"},"validThrough":"2026-12-05T23:59","jobLocation":{"address":{"addressRegion":"경기","addressLocality":"수원시"}},"description":"<p>지원 마감 12월 5일까지</p>"}</script>
</head><body></body></html>`;

test('JobPosting structured data gives title, company, deadline and region',()=>{
  const r=parsePage(JSON_LD,'https://example.com/job/1');
  assert.equal(r.source,'jobposting');
  assert.equal(r.title,'도시가스 시설관리 & 안전 신입');
  assert.equal(r.company,'삼천리');
  assert.equal(r.deadline,'2026-12-05');
  assert.equal(r.region,'경기 수원시');
  assert.equal(r.siteName,'사람인');
  assert.match(r.description,/12월 5일/);
  assert.doesNotMatch(r.description,/<p>/);
});

test('a long JobPosting description keeps a deadline that sits far down the text',()=>{
  const body='업무 내용 설명 '.repeat(400)+'접수 마감 12월 5일';
  const html='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'정비',description:body})+'</script>';
  const r=parsePage(html,'https://e.com');
  assert.ok(r.description.length>3000);assert.match(r.description,/접수 마감 12월 5일$/);
});

test('deadline written in UTC (Z) or with an offset becomes the Korean date; no zone keeps the written date',()=>{
  const dl=v=>parsePage(`<script type="application/ld+json">{"@type":"JobPosting","title":"정비","validThrough":"${v}"}</script>`,'https://e.com').deadline;
  assert.equal(dl('2026-11-22T23:59:59Z'),'2026-11-23','23:59 UTC is already the next morning in Korea');
  assert.equal(dl('2026-11-22T23:59:59+09:00'),'2026-11-22','a Korean-time value keeps its date');
  assert.equal(dl('2026-11-22T10:00:00-05:00'),'2026-11-23');
  assert.equal(dl('2026-11-22T23:59:59'),'2026-11-22','no zone: the first 10 characters are used');
  assert.equal(dl('2026-11-22'),'2026-11-22');
});

test('invisible direction and zero-width characters are removed from title and company',()=>{
  const html='<html><head><title>시설‮관리​ 신⁦입\u0001 ‏&#x202E;&#8203;끝</title><meta property="og:site_name" content="삼‍천리"></head></html>';
  const r=parsePage(html,'https://example.com/job/1');
  assert.equal(r.title,'시설관리 신입 끝');
  assert.equal(r.siteName,'삼천리');
  assert.equal(parsePage('<title>줄\n바꿈\t탭</title>','https://example.com/job/2').title,'줄 바꿈 탭','ordinary line breaks still become spaces');
});

test('JobPosting inside @graph and with a list type is found',()=>{
  const html='<script type="application/ld+json">{"@graph":[{"@type":"WebSite","name":"x"},{"@type":["Thing","JobPosting"],"title":"정비 신입","hiringOrganization":"한국가스공사","validThrough":"not a date"}]}</script>';
  const r=parsePage(html,'https://e.com');
  assert.equal(r.source,'jobposting');assert.equal(r.title,'정비 신입');assert.equal(r.deadline,'');
  assert.equal(r.company,'한국가스공사','a company the page states itself is used as written');
});

test('without structured data only the page title and description come back (company is never guessed)',()=>{
  const html='<html><head><title>  시설관리 신입 | 원티드 </title><meta property="og:title" content="삼천리 시설관리 신입 채용"><meta name="description" content="설명 &quot;문장&quot;"></head></html>';
  const r=parsePage(html,'https://e.com');
  assert.equal(r.source,'meta');assert.equal(r.title,'삼천리 시설관리 신입 채용');
  assert.equal(r.company,'');assert.equal(r.deadline,'');assert.equal(r.description,'설명 "문장"');
});

test('broken JSON-LD does not crash',()=>{
  const r=parsePage('<title>가나다</title><script type="application/ld+json">{oops</script>','https://e.com');
  assert.equal(r.title,'가나다');
});

test('EUC-KR pages are decoded using the declared charset',()=>{
  const bytes=Buffer.concat([Buffer.from('<title>','latin1'),Buffer.from([0xc3,0xa4,0xbf,0xeb]),Buffer.from('</title>','latin1')]);
  assert.match(decodeBytes(bytes,'text/html; charset=EUC-KR'),/채용/);
  const metaBytes=Buffer.concat([Buffer.from('<meta charset="euc-kr"><title>','latin1'),Buffer.from([0xc3,0xa4,0xbf,0xeb]),Buffer.from('</title>','latin1')]);
  assert.match(decodeBytes(metaBytes,'text/html'),/채용/);
});

test('private, loopback and metadata addresses are recognised',()=>{
  for(const ip of ['127.0.0.1','10.1.2.3','172.16.0.1','172.31.255.1','192.168.0.5','169.254.169.254','0.0.0.0','100.64.0.1','::1','::','fe80::1','fc00::1','fd12::1','::ffff:127.0.0.1','::ffff:7f00:1','224.0.0.1','not-an-ip'])assert.equal(isPrivateIp(ip),true,ip);
  for(const ip of ['93.184.216.34','8.8.8.8','172.32.0.1','2606:2800:220:1:248:1893:25c8:1946'])assert.equal(isPrivateIp(ip),false,ip);
});

test('site-local fec0::/10 and the benchmark range are refused',()=>{
  for(const ip of ['fec0::1','feff::1','198.18.0.1','198.19.255.254'])assert.equal(isPrivateIp(ip),true,ip);
  for(const ip of ['198.17.255.255','198.20.0.1','2001:4860:4860::8888'])assert.equal(isPrivateIp(ip),false,ip);
});

test('IPv6 forms that carry an internal IPv4 address are refused',()=>{
  for(const ip of ['::7f00:1','::127.0.0.1','::a00:1','::808:808','64:ff9b::7f00:1','64:ff9b::127.0.0.1','64:ff9b::a9fe:a9fe','64:ff9b:1::1','2002:7f00:1::','2002:a9fe:a9fe::1','2002:c0a8:1::','0:0:0:0:0:ffff:7f00:1'])assert.equal(isPrivateIp(ip),true,ip);
  for(const ip of ['64:ff9b::808:808','64:ff9b::8.8.8.8','2002:808:808::1','::ffff:8.8.8.8','::ffff:808:808'])assert.equal(isPrivateIp(ip),false,ip);
});

test('unsafe links are refused before any request is made',async()=>{
  let fetched=0;
  const fetchImpl=async()=>{fetched++;return page('x');};
  for(const url of ['http://localhost/a','http://127.0.0.1/','http://[::1]/','http://[::7f00:1]/','http://[64:ff9b::7f00:1]/','http://[2002:7f00:1::]/','http://169.254.169.254/latest/meta-data/','http://10.0.0.1/','https://user:pw@example.com/','ftp://example.com/','javascript:alert(1)','http://example.com:8080/','https://printer.local/','https://db.internal/','not a url']){
    const r=await call(url,fetchImpl);
    assert.equal(r.body.ok,false,url);assert.ok(r.status>=400,url);
  }
  assert.equal(fetched,0);
});

test('a public-looking name that resolves to a private address is refused',async()=>{
  let fetched=0;
  const r=await call('https://evil.example.com/',async()=>{fetched++;return page('x');},async()=>[{address:'93.184.216.34'},{address:'10.0.0.8'}]);
  assert.equal(r.body.ok,false);assert.equal(fetched,0);
  const nxdomain=await call('https://nope.example.com/',async()=>page('x'),async()=>{throw new Error('ENOTFOUND');});
  assert.match(nxdomain.body.message,/주소를 찾지 못했어요/);
});

test('a redirect to an internal address is refused and redirects are limited',async()=>{
  const toInternal=async url=>url.startsWith('https://a.example.com')?{status:302,ok:false,headers:{get:()=>'http://169.254.169.254/'}}:page('secret');
  const r=await call('https://a.example.com/x',toInternal);
  assert.equal(r.body.ok,false);
  const loop=async()=>({status:302,ok:false,headers:{get:()=>'https://a.example.com/again'}});
  const l=await call('https://a.example.com/x',loop);
  assert.match(l.body.message,/여러 번/);
});

test('a normal page is read through one safe redirect',async()=>{
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,options});
    if(url==='https://short.example.com/x')return {status:301,ok:false,headers:{get:k=>k==='location'?'/job/1':null}};
    return page(JSON_LD);
  };
  const r=await call('https://short.example.com/x',fetchImpl);
  assert.equal(r.status,200);assert.equal(r.body.ok,true);
  assert.equal(r.body.company,'삼천리');assert.equal(r.body.url,'https://short.example.com/job/1');
  assert.equal(calls[0].options.redirect,'manual');
  assert.match(calls[0].options.headers['user-agent'],/life-ai-link-preview/);
});

test('blocked, missing, non-HTML and failing pages give friendly messages',async()=>{
  assert.match((await call('https://e.com/a',async()=>page('',{status:403}))).body.message,/막혀 있어요/);
  const gone=(await call('https://e.com/a',async()=>page('',{status:404}))).body.message;
  assert.match(gone,/공고 페이지가 없어요/);assert.doesNotMatch(gone,/\(404\)/,'no bare status number');
  assert.match((await call('https://e.com/a',async()=>page('',{status:500}))).body.message,/불러오지 못했어요/);
  assert.match((await call('https://e.com/a',async()=>page('%PDF',{type:'application/pdf'}))).body.message,/웹 페이지가 아니라서/);
  const down=await call('https://e.com/a',async()=>{throw new Error('timeout');});
  assert.equal(down.status,504);
});

test('a page with nothing useful reports ok:false so the app can ask for manual entry',async()=>{
  const r=await call('https://e.com/a',async()=>page('<html><body>hello</body></html>'));
  assert.equal(r.body.ok,false);assert.match(r.body.message,/찾지 못했어요/);
});

test('missing or overlong url is rejected',async()=>{
  const handler=createHandler({fetchImpl:async()=>page('x'),lookupImpl:publicLookup});
  assert.equal((await handler({queryStringParameters:{},headers:SAME_ORIGIN})).statusCode,400);
  assert.equal((await handler({headers:SAME_ORIGIN})).statusCode,400);
  assert.equal((await handler({queryStringParameters:{url:'https://e.com/'+'a'.repeat(2100)},headers:SAME_ORIGIN})).statusCode,400);
});

test('requests that do not come from this app are refused before any page is read',async()=>{
  let fetched=0;
  const handler=createHandler({fetchImpl:async()=>{fetched++;return page('<html><head><title>t</title></head></html>');},lookupImpl:publicLookup});
  const q={url:'https://e.com/a'};
  const refused=[
    {queryStringParameters:q},
    {queryStringParameters:q,headers:{}},
    {queryStringParameters:q,headers:{'sec-fetch-site':'cross-site'}},
    {queryStringParameters:q,headers:{'sec-fetch-site':'same-site'}},
    {queryStringParameters:q,headers:{'Sec-Fetch-Site':'none'}},
    {queryStringParameters:q,headers:{host:'app.example',origin:'https://evil.example'}},
    {queryStringParameters:q,headers:{host:'app.example',referer:'https://evil.example/page'}},
    {queryStringParameters:q,headers:{host:'app.example'}}
  ];
  for(const event of refused) assert.equal((await handler(event)).statusCode,403,JSON.stringify(event.headers));
  assert.equal(fetched,0);
  const ok=[
    {queryStringParameters:q,headers:{'Sec-Fetch-Site':'same-origin'}},
    {queryStringParameters:q,headers:{host:'app.example',referer:'https://app.example/index.html'}},
    {queryStringParameters:q,headers:{'x-forwarded-host':'app.example',host:'internal',origin:'https://app.example'}}
  ];
  for(const event of ok) assert.equal((await handler(event)).statusCode,200,JSON.stringify(event.headers));
});

test('assertPublicUrl allows normal public links',async()=>{
  assert.equal((await assertPublicUrl('https://www.saramin.co.kr/zf_user/jobs/1',publicLookup)).hostname,'www.saramin.co.kr');
  assert.equal((await assertPublicUrl('http://example.com',publicLookup)).protocol,'http:');
});

test('a huge page is cut at 1.5 MB and the information at the top is still used',async()=>{
  const head=Buffer.from('<html><head><title>큰 페이지 공고</title></head><body>');
  const body=Buffer.concat([head,Buffer.alloc(3*1024*1024,97)]);
  const r=await call('https://e.com/big',async()=>page(body));
  assert.equal(r.body.ok,true);assert.equal(r.body.title,'큰 페이지 공고');
});

test('a streamed huge page stops reading after the limit',async()=>{
  let pulled=0;
  const chunk=new Uint8Array(256*1024).fill(97);
  const stream={getReader:()=>({read:async()=>{pulled++;return pulled>100?{done:true}:{done:false,value:pulled===1?Buffer.concat([Buffer.from('<title>스트림 공고</title>'),Buffer.from(chunk)]):chunk};},cancel:async()=>{}})};
  const response={status:200,ok:true,headers:{get:k=>k.toLowerCase()==='content-type'?'text/html; charset=utf-8':null},body:stream};
  const r=await call('https://e.com/stream',async()=>response);
  assert.equal(r.body.title,'스트림 공고');
  assert.ok(pulled<=8,'stopped early, read '+pulled+' chunks');
});

/* ---------- company career sites (real page shape: hyundai-steel.recruiter.co.kr) ---------- */
const CAREER_SITE=`<!DOCTYPE html><html lang="ko"><head><meta charSet="utf-8"/>
<meta name="description" content="현대제철에서 현대제철 포항공장 기술직(계약) 채용 지원자를 모집하고 있어요."/>
<meta name="author" content="현대제철"/>
<meta property="og:title" content="26.11 현대제철 포항공장 기술직(계약) 채용"/>
<meta property="og:description" content="Start your MOVE with Hyundai Steel"/>
<meta property="og:site_name" content="현대제철 채용"/>
<title>현대제철 채용 | 현대제철 포항공장 기술직(계약) 채용</title></head>
<body><script id="structuredData-script" type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"현대제철 채용","publisher":{"@type":"Organization","name":"현대제철"}}]}</script></body></html>`;

test('a company career site names the employer through its author tag, marked as inferred',()=>{
  const r=parsePage(CAREER_SITE,'https://hyundai-steel.recruiter.co.kr/career/jobs/133809');
  assert.equal(r.title,'26.11 현대제철 포항공장 기술직(계약) 채용');
  assert.equal(r.company,'현대제철');
  assert.equal(r.companyInferred,true);
  assert.equal(r.deadline,'','a deadline drawn by JavaScript is not in the HTML and is never invented');
});

test('a job board name is never taken as the employer',()=>{
  const board='<meta name="author" content="사람인"><meta property="og:site_name" content="사람인"><title>시설관리 신입 - 사람인</title>';
  const r=parsePage(board,'https://www.saramin.co.kr/x');
  assert.equal(r.company,'');assert.equal(r.companyInferred,false);
  const other='<meta name="author" content="어떤회사"><meta property="og:site_name" content="어떤 채용"><title>시설관리 신입 | 어떤 채용</title>';
  assert.equal(parsePage(other,'https://e.com').company,'','author that is not in the posting title is ignored');
});

test('a company stated by JobPosting data is used as written and not marked inferred',()=>{
  const r=parsePage(JSON_LD,'https://example.com/job/1');
  assert.equal(r.company,'삼천리');assert.equal(r.companyInferred,false);
});

test('DNS rebinding: the real connection re-checks the address and refuses a private answer',async()=>{
  // first answer (for the pre-check) is public, the second (for the connection) is 127.0.0.1
  let calls=0;
  const rebinding=async()=>{calls++;return [{address:calls===1?'93.184.216.34':'127.0.0.1',family:4}];};
  const handler=createHandler({lookupImpl:rebinding}); // no fetchImpl: uses the guarded real connection
  const res=await handler({queryStringParameters:{url:'https://rebind.example.com/job'},headers:SAME_ORIGIN});
  const body=JSON.parse(res.body);
  assert.equal(body.ok,false);
  assert.ok(res.statusCode>=400);
  assert.equal(calls,2,'connection must do its own lookup');
});

test('guardedLookup only returns checked public addresses (both callback styles)',async()=>{
  const ask=(lookup,options)=>new Promise(resolve=>guardedLookup(lookup)('h.example.com',options,(err,a,f)=>resolve({err,a,f})));
  const pub=async()=>[{address:'93.184.216.34',family:4}];
  const priv=async()=>[{address:'93.184.216.34',family:4},{address:'10.0.0.8',family:4}];
  const single=await ask(pub,{});
  assert.equal(single.err,null);assert.equal(single.a,'93.184.216.34');assert.equal(single.f,4);
  const all=await ask(pub,{all:true});
  assert.deepEqual(all.a,[{address:'93.184.216.34',family:4}]);
  assert.equal((await ask(priv,{})).err.code,'EBLOCKED');
  assert.equal((await ask(async()=>[{address:'::1',family:6}],{all:true})).err.code,'EBLOCKED');
  assert.ok((await ask(async()=>{throw new Error('ENOTFOUND');},{})).err);
});

test('the safe fetch never reaches a local server even when the name points at it',async()=>{
  const http=require('node:http');
  let hits=0;
  const server=http.createServer((req,res)=>{hits++;res.end('secret');});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{
    const safeFetch=createSafeFetch(async()=>[{address:'127.0.0.1',family:4}]);
    await assert.rejects(()=>safeFetch('http://rebind.example.com:'+server.address().port+'/'));
    assert.equal(hits,0);
  }finally{server.close();}
});

test('pages stuffed with unclosed tags are parsed in time that grows with the page, not with its square',()=>{
  // not a clock limit (a slow or busy computer would fail it): twice the input must not cost much more than about twice the time
  const timeOf=(unit,size)=>{
    const html=unit.repeat(Math.floor(size/unit.length));
    let best=Infinity;
    for(let i=0;i<3;i++){const start=process.hrtime.bigint();parsePage(html,'https://example.com');best=Math.min(best,Number(process.hrtime.bigint()-start)/1e6);}
    return best;
  };
  for(const unit of ['<meta ','<script type="application/ld+json">','<title ','<a ']){
    const small=Math.max(timeOf(unit,256*1024),1),big=timeOf(unit,512*1024);
    assert.ok(big<small*6+50,unit+': 256 KB took '+small.toFixed(1)+' ms but 512 KB took '+big.toFixed(1)+' ms (not growing in a straight line)');
  }
});

test('a real posting is still read after a long run of unclosed tags',()=>{
  const r=parsePage('<meta '.repeat(100)+JSON_LD,'https://example.com/job/1');
  assert.equal(r.company,'삼천리');
});

test('a long description keeps a deadline that sits far down the text (JSON-LD and meta)',()=>{
  const L=require('../logic.js');
  const filler='담당 업무와 자격 요건을 안내합니다. '.repeat(250); // ~5000 chars, past the old 1500/600 limits
  const tail='접수 안내: 지원 마감 2026년 12월 5일까지';
  const ld='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'시설관리',hiringOrganization:'삼천리',description:'<p>'+filler+tail+'</p>'})+'</script>';
  const a=parsePage(ld,'https://e.com');
  assert.ok(a.description.length>4000,'JSON-LD description is not cut at 1500');
  assert.equal(L.extractDeadline(a.description,'2026-11-16').date,'2026-12-05');
  const meta='<html><head><meta property="og:title" content="시설관리"><meta name="description" content="'+filler+tail+'"></head></html>';
  const b=parsePage(meta,'https://e.com');
  assert.ok(b.description.length>4000,'meta description is not cut at 600');
  assert.equal(L.extractDeadline(b.description,'2026-11-16').date,'2026-12-05');
  const huge=parsePage('<meta name="description" content="'+'가'.repeat(50000)+'">','https://e.com');
  assert.equal(huge.description.length,30000,'still capped');
});


test('every failure message ends with what to do next (#793)',async()=>{
  for(const [url,impl] of [['https://e.com/a',async()=>page('',{status:404})],['https://e.com/a',async()=>page('',{status:500})],
    ['https://e.com/a',async()=>page('%PDF',{type:'application/pdf'})],['https://e.com/a',async()=>{throw new Error('down');}],
    ['ftp://e.com/a',async()=>page('x')],['https://user:pw@e.com/a',async()=>page('x')]]){
    const message=(await call(url,impl)).body.message;
    assert.match(message,/직접 입력해 주세요/,message);
  }
});

test('one read has a single time limit for all its redirects together (#827)',async()=>{
  let clock=0,requests=0;
  const handler=createHandler({lookupImpl:publicLookup,now:()=>clock,
    fetchImpl:async()=>{requests++;clock+=4000;return page('',{status:302,headers:{location:'https://e.com/next'+requests}});}});
  const r=await handler({queryStringParameters:{url:'https://e.com/a'},headers:SAME_ORIGIN});
  const body=JSON.parse(r.body);
  assert.equal(r.statusCode,504);
  assert.match(body.message,/응답하지 않아요/);
  assert.ok(requests<=3,'stops when the total time is used up, not after 4 slow hops ('+requests+')');
});

/* #1245 */
test('a link that is too long gets its own message, not "enter a link"',async()=>{
  const r=await call('https://example.com/'+'a'.repeat(2100),async()=>{throw new Error('no fetch');});
  assert.equal(r.status,400);
  assert.match(r.body.message,/너무 길어요/);
  const empty=await call('',async()=>{throw new Error('no fetch');});
  assert.match(empty.body.message,/입력해 주세요/);
});
