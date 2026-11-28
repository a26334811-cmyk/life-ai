const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp,html}=require('./helpers/app-harness.js');

/* #642: the app must not talk like a half-built prototype to a real user. */
test('the first home card of a free-form goal speaks in user words',()=>{
  const a=createApp();
  a.run("state.goalType='';state.mainGoal='매일 산책하기'");
  const action=a.run('currentAction()');
  assert.match(action.desc,/5단계/);
  assert.equal(action.cta,'단계 보기');
  assert.doesNotMatch(JSON.stringify(action),/프로토타입|구조 보기/);
});

test('the opportunities screen does not say it is a prototype',()=>{
  assert.ok(!html.includes('프로토타입'));
  assert.ok(!html.includes('구조 보기'));
});
