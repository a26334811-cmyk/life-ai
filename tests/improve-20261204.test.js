const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('./helpers/app-harness.js');

test('#647 interested company card has a button that fills the company name and focuses the link field', () => {
  const a = createApp(JSON.stringify({ watchCompanies: [{ id: 'c1', name: '삼천리', url: '' }] }));
  a.run('renderJobHub()');
  assert.match(a.el('watchCompanies').innerHTML, /startPostingForCompany\(this\.dataset\.id\)[^>]*>이 회사 공고 저장/);
  a.el('postingCompany').value = '다른 회사';
  a.el('postingTitle').value = '남은 제목';
  let focused = false;
  a.el('postingUrl').focus = () => { focused = true; };
  a.run("startPostingForCompany('c1')");
  assert.equal(a.el('postingEditor').open, true);
  assert.equal(a.el('postingCompany').value, '삼천리');
  assert.equal(a.el('postingTitle').value, '');
  assert.equal(focused, true);
});

test('#653 job goal without saved postings asks to save one instead of showing 0 / 0', () => {
  const a = createApp(JSON.stringify({ mainGoal: '취업', goalType: 'job' }));
  a.run('renderHome()');
  const html = a.el('homeContent').innerHTML;
  assert.match(html, /공고를 저장해 보세요/);
  assert.doesNotMatch(html, /0 \/ 0단계/);
});

test('#666 a refused backup names the broken parts', () => {
  const L = require('../logic.js');
  const state = { nickname: 'a', mainGoal: 'b', activity: [], completedTasks: [false], habits: [{ name: 1 }], plannerEntries: [{ title: 'x', date: 'nope' }] };
  const r = L.readBackup(JSON.stringify({ format: 'life-ai-backup', version: 1, exportedAt: '2026-05-10T00:00:00Z', state }));
  assert.equal(r.ok, false);
  assert.equal(r.message, '백업 데이터의 구조가 올바르지 않아요.');
  assert.deepEqual(r.problems.sort(), ['habits', 'plannerEntries']);
  assert.match(r.detail, /습관, 일정 항목에 문제가 있어요/);
  assert.equal(L.validateBackupState(state), false);
});

test('#666 a refused backup shows the broken part names in the app message', async () => {
  const a = createApp(JSON.stringify({ nickname: 'n' }));
  const state = { nickname: 'a', mainGoal: 'b', activity: [], completedTasks: [false], habits: [{ name: 1 }] };
  const text = JSON.stringify({ format: 'life-ai-backup', version: 1, exportedAt: '2026-05-10T00:00:00Z', state });
  await a.run('importLifeAIBackup')({ files: [{ size: text.length, text: async () => text }], value: 'x' });
  assert.ok(a.toasts.some(m => /구조가 올바르지 않아요/.test(m) && /습관 항목에 문제가 있어요/.test(m)), a.toasts.join('|'));
});

test('#670 "오늘 일정 보기" on the Today tab switches to the calendar tab', () => {
  const a = createApp(JSON.stringify({}));
  a.run('renderCalendar()');
  assert.equal(a.run('plannerActiveTab'), 'today');
  const html = a.el('calendarContent').innerHTML;
  const m = html.match(/onclick="([^"]+)">오늘 일정 보기/);
  assert.ok(m, 'the button exists');
  a.run(m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
  assert.equal(a.run('plannerActiveTab'), 'calendar');
  assert.equal(a.run('plannerSelected'), a.run('koreaToday()'));
});

test('#647 unknown company id does nothing', () => {
  const a = createApp(JSON.stringify({ watchCompanies: [{ id: 'c1', name: '삼천리', url: '' }] }));
  a.run('renderJobHub()');
  a.el('postingCompany').value = '그대로';
  a.run("startPostingForCompany('nope')");
  assert.equal(a.el('postingCompany').value, '그대로');
});
