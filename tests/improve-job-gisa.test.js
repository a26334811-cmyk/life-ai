const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('./helpers/app-harness.js');

function infer(text) {
  const a = createApp();
  return a.run('inferGoal(' + JSON.stringify(text) + ')');
}

test('"택배기사 취업"·"운전기사 이직" 같은 목표는 자격증이 아니라 취업 목표다', () => {
  for (const text of ['택배기사 취업', '운전기사 이직', '택배기사 취업 준비']) {
    const g = infer(text);
    assert.equal(g.type, 'job', text);
    assert.equal(g.subject, '', text);
  }
});

test('기사 자격증 목표는 그대로 자격증으로 본다', () => {
  assert.equal(infer('전기기사 준비').type, 'cert');
  assert.equal(infer('전기기사 준비').subject, '전기기사');
  assert.equal(infer('전기기사 자격 따고 취업').type, 'cert');
  assert.equal(infer('컴활 자격증 따고 취업').type, 'cert');
});
