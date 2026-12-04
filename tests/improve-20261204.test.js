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

test('#647 unknown company id does nothing', () => {
  const a = createApp(JSON.stringify({ watchCompanies: [{ id: 'c1', name: '삼천리', url: '' }] }));
  a.run('renderJobHub()');
  a.el('postingCompany').value = '그대로';
  a.run("startPostingForCompany('nope')");
  assert.equal(a.el('postingCompany').value, '그대로');
});
