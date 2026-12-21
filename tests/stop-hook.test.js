/* Claude Code Stop 훅(.claude/hooks/stop-run-tests.js)과 설정(.claude/settings.json) 시험.
   훅을 이 저장소가 아닌 임시 폴더의 작은 가짜 프로젝트에서 돌려서, 통과·실패·건너뛰기·무한 반복 방지를 확인해요. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

const root=path.join(__dirname,'..');
const hook=path.join(root,'.claude','hooks','stop-run-tests.js');

function fakeProject(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'life-ai-hook-project-'));
  fs.mkdirSync(path.join(dir,'tests'));
  fs.writeFileSync(path.join(dir,'tests','a.test.js'),"require('node:test').test('one',()=>{});\n");
  const g=args=>spawnSync('git',args,{cwd:dir,encoding:'utf8'});
  g(['init','-q']);g(['add','.']);g(['-c','user.name=t','-c','user.email=t@t','commit','-qm','start']);
  return {dir,stateDir:fs.mkdtempSync(path.join(os.tmpdir(),'life-ai-hook-state-'))};
}
function runHook(p,input,extraEnv){
  return spawnSync(process.execPath,[hook],{input:JSON.stringify(input||{session_id:'s1'}),encoding:'utf8',
    env:{...process.env,...extraEnv,CLAUDE_PROJECT_DIR:p.dir,LIFE_AI_HOOK_STATE_DIR:p.stateDir}});
}

test('.claude/settings.json is valid JSON and runs the hook when Claude stops',()=>{
  const settings=JSON.parse(fs.readFileSync(path.join(root,'.claude','settings.json'),'utf8'));
  const stop=settings.hooks.Stop;
  assert.ok(Array.isArray(stop)&&stop.length);
  const cmd=stop.flatMap(s=>s.hooks).find(h=>h.type==='command'&&h.command.includes('.claude/hooks/stop-run-tests.js'));
  assert.ok(cmd,'Stop hook command is set');
  assert.ok(cmd.timeout>=60,'the whole suite has time to run');
});

test('the hook lets Claude stop when every test passes, and skips the run when nothing changed since',()=>{
  const p=fakeProject();
  const marker=path.join(p.stateDir,'ran.txt'); // outside the project, so writing it does not count as a change
  fs.writeFileSync(path.join(p.dir,'tests','b.test.js'),"require('node:test').test('two',()=>{require('node:fs').appendFileSync(process.env.HOOK_MARKER,'x');});\n");
  const env={HOOK_MARKER:marker};
  assert.equal(runHook(p,undefined,env).status,0);
  assert.equal(fs.readFileSync(marker,'utf8'),'x','the tests ran');
  assert.equal(runHook(p,undefined,env).status,0);
  assert.equal(fs.readFileSync(marker,'utf8'),'x','nothing changed: the tests were not run again');
  fs.writeFileSync(path.join(p.dir,'tests','a.test.js'),"require('node:test').test('one changed',()=>{});\n");
  assert.equal(runHook(p,undefined,env).status,0);
  assert.equal(fs.readFileSync(marker,'utf8'),'xx','a changed file runs the tests again');
});

test('the hook blocks the stop with the failing test, and lets go after 3 blocks in a row',()=>{
  const p=fakeProject();
  fs.writeFileSync(path.join(p.dir,'tests','bad.test.js'),"require('node:test').test('계산이 틀림',()=>{require('node:assert').equal(1+1,3);});\n");
  const r1=runHook(p,{session_id:'s2',stop_hook_active:false});
  assert.equal(r1.status,2,'exit 2 blocks the stop');
  assert.match(r1.stderr,/테스트 실패/);
  assert.match(r1.stderr,/계산이 틀림/,'the failing test is named so Claude can fix it');
  assert.match(r1.stderr,/1\/3/);
  assert.equal(runHook(p,{session_id:'s2',stop_hook_active:true}).status,2);
  assert.equal(runHook(p,{session_id:'s2',stop_hook_active:true}).status,2);
  const r4=runHook(p,{session_id:'s2',stop_hook_active:true});
  assert.equal(r4.status,0,'no endless loop');
  assert.match(JSON.parse(r4.stdout).systemMessage,/연속 실패/);
  // once fixed, it passes again
  fs.writeFileSync(path.join(p.dir,'tests','bad.test.js'),"require('node:test').test('계산이 맞음',()=>{require('node:assert').equal(1+1,2);});\n");
  assert.equal(runHook(p,{session_id:'s2',stop_hook_active:true}).status,0);
});

test('the hook also blocks when the nested deploy copy is out of date',()=>{
  const p=fakeProject();
  fs.mkdirSync(path.join(p.dir,'scripts'));
  fs.writeFileSync(path.join(p.dir,'scripts','sync-nested.js'),"if(process.argv.includes('--check')){console.log('index.html');process.exit(1);}\n");
  const r=runHook(p);
  assert.equal(r.status,2);
  assert.match(r.stderr,/npm run sync/);
});
