const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp,html}=require('./helpers/app-harness.js');

/* #641: an empty certificate or job box must ask for a name instead of making a made-up goal. */
test('an empty certificate name shows a hint and creates no goal',()=>{
  const a=createApp();
  for(const empty of ['""','"   "','']){
    a.run(`startTypedCertGoal(${empty})`);
  }
  assert.equal(a.toasts.filter(m=>/자격증 이름을 적어주세요/.test(m)).length,3);
  assert.equal(a.run('state.mainGoal'),'');
});

test('a typed certificate name still makes the "<name> 준비" goal',()=>{
  const a=createApp();
  a.run("startTypedCertGoal('  전기기사 ')");
  assert.equal(a.run('state.mainGoal'),'전기기사 준비');
});

test('the certificate screen button and Enter key use the checking function, not a made-up fallback name',()=>{
  const tag=html.match(/<input id="certInput"[^>]*>/)[0];
  assert.ok(tag.includes('startTypedCertGoal(this.value)'));
  assert.ok(html.includes("startTypedCertGoal(document.getElementById('certInput').value)"));
  assert.ok(!html.includes("||'자격증')+' 준비'"));
  assert.ok(!html.includes("|| '관심 직무')"));
});

test('an empty job box shows a hint and does not move on with a fake job name',()=>{
  const a=createApp();
  a.run("pendingGoal.job=''");
  for(const empty of ["''","'  '",'']){a.run(`selectJob(${empty})`);}
  assert.equal(a.toasts.filter(m=>/직무를 적어주세요/.test(m)).length,3);
  assert.equal(a.run('pendingGoal.job'),'');
  a.run("selectJob(' 회계 ')");
  assert.equal(a.run('pendingGoal.job'),'회계');
});
