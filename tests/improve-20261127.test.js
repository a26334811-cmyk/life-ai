const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('./helpers/app-harness.js');

/* #607 MY screen tells that search words and pasted links go through the server */
test('MY screen says search words and pasted links go through the server, and that the app does not keep them', () => {
  const a = createApp(JSON.stringify({ mainGoal: '전기기사', goalType: 'cert' }));
  a.run('renderMy()');
  const html = a.el('myContent').innerHTML;
  assert.match(html, /서버를 거쳐 고용24·Q-Net·해당 사이트로 보내져요/);
  assert.match(html, /따로 저장하지 않아요/);
  assert.match(html, /지금 입력한 정보만 추천에 사용하고 있어요/);
});
