#!/usr/bin/env node
/* Claude Code "Stop" hook: before Claude says a job is finished, run the whole test suite.
   - All tests pass  -> exit 0 (Claude may stop).
   - A test fails    -> exit 2 and the failing tests go to stderr, so Claude reads them, fixes the cause and tries again.
   - Nothing changed since the last passing run (same commit, same uncommitted changes) -> skipped, so plain
     questions do not wait for the tests.
   - After 3 blocks in a row in one session Claude is let go with a warning instead of looping for ever.
   Uses only Node's own modules, so it works on Windows, macOS and Linux without installing anything.

   Environment (for the hook's own tests):
     CLAUDE_PROJECT_DIR      project folder (Claude Code sets it; falls back to two folders above this file)
     LIFE_AI_HOOK_STATE_DIR  where the small state files live (default: the system temp folder) */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const MAX_BLOCKS = 3;
const OUTPUT_LIMIT = 6000;

function readInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { return {}; }
}

function git(projectDir, args) {
  const r = spawnSync('git', args, { cwd: projectDir, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
}

/* A fingerprint of "what the code looks like now": the commit, every change to tracked files and every new file (content included). */
function fingerprint(projectDir) {
  const head = git(projectDir, ['rev-parse', 'HEAD']);
  const diff = git(projectDir, ['-c', 'core.quotePath=false', 'diff', 'HEAD', '--binary']);
  const untracked = git(projectDir, ['-c', 'core.quotePath=false', 'ls-files', '--others', '--exclude-standard', '-z']);
  if (head === null || diff === null || untracked === null) return null; // not a git folder: always run the tests
  const hash = crypto.createHash('sha256').update(head).update(diff);
  for (const file of untracked.split('\0').filter(Boolean).sort()) {
    try { hash.update(file).update(fs.readFileSync(path.join(projectDir, file))); } catch (e) { hash.update(file + ':unreadable'); }
  }
  return hash.digest('hex');
}

function stateFile(stateDir, projectDir, name) {
  const key = crypto.createHash('sha256').update(path.resolve(projectDir)).digest('hex').slice(0, 16);
  return path.join(stateDir, 'life-ai-stop-hook-' + key + '-' + name);
}
const readText = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { return ''; } };
const writeText = (file, text) => { try { fs.writeFileSync(file, text); } catch (e) { /* a missing state file only means the tests run again */ } };

function runChecks(projectDir) {
  const testsDir = path.join(projectDir, 'tests');
  const files = fs.existsSync(testsDir) ? fs.readdirSync(testsDir).filter(f => f.endsWith('.test.js')).sort().map(f => path.join('tests', f)) : [];
  const problems = [];
  if (files.length) {
    // NODE_TEST_CONTEXT is set when this hook itself runs inside a test; a child test run would then report to nobody.
    const env = Object.assign({}, process.env);
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--test', ...files], { cwd: projectDir, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const out = (r.stdout || '') + (r.stderr || '');
    const pass = (out.match(/^# pass (\d+)/m) || [])[1];
    const fail = (out.match(/^# fail (\d+)/m) || [])[1];
    if (r.status !== 0) problems.push({ title: '테스트 실패 (통과 ' + (pass || '?') + '개, 실패 ' + (fail || '?') + '개)', detail: failureDetail(out) });
  }
  const sync = path.join(projectDir, 'scripts', 'sync-nested.js');
  if (fs.existsSync(sync)) {
    const r = spawnSync(process.execPath, [sync, '--check'], { cwd: projectDir, encoding: 'utf8' });
    if (r.status !== 0) problems.push({ title: '중첩 배포 폴더가 루트와 다릅니다. `npm run sync`를 실행하세요.', detail: ((r.stdout || '') + (r.stderr || '')).trim() });
  }
  return problems;
}

/* Only the failing tests and their error lines, so Claude sees the cause without the 800 passing lines. */
function failureDetail(out) {
  const lines = out.split('\n');
  const keep = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*not ok \d+/.test(lines[i])) {
      keep.push(lines[i]);
      for (let j = i + 1; j < lines.length && j < i + 30 && !/^\s*(not )?ok \d+/.test(lines[j]); j++) keep.push(lines[j]);
    }
  }
  const text = (keep.length ? keep.join('\n') : out).trim();
  return text.length > OUTPUT_LIMIT ? text.slice(0, OUTPUT_LIMIT) + '\n… (잘림. 전체는 `npm test`로 확인)' : text;
}

function main() {
  const input = readInput();
  const projectDir = process.env.CLAUDE_PROJECT_DIR || path.join(__dirname, '..', '..');
  const stateDir = process.env.LIFE_AI_HOOK_STATE_DIR || os.tmpdir();
  const passFile = stateFile(stateDir, projectDir, 'passed');
  const blockFile = stateFile(stateDir, projectDir, 'blocks-' + String(input.session_id || 'none').replace(/[^\w-]/g, '').slice(0, 60));

  const print = fingerprint(projectDir);
  if (print && readText(passFile) === print) return 0; // nothing changed since the tests last passed

  const problems = runChecks(projectDir);
  if (!problems.length) {
    if (print) writeText(passFile, print);
    writeText(blockFile, '0');
    return 0;
  }

  const blocks = (Number(readText(blockFile)) || 0) + 1;
  if (input.stop_hook_active && blocks > MAX_BLOCKS) {
    writeText(blockFile, '0');
    process.stdout.write(JSON.stringify({ systemMessage: '⚠ 자동 테스트가 ' + MAX_BLOCKS + '번 연속 실패한 채로 작업을 멈췄어요. 완료로 보고하지 말고 실패 원인을 사용자에게 알려 주세요: ' + problems.map(p => p.title).join(' / ') }));
    return 0;
  }
  writeText(blockFile, String(blocks));
  process.stderr.write('작업을 끝내기 전에 자동 검사를 통과해야 합니다 (' + blocks + '/' + MAX_BLOCKS + '번째).\n' +
    '원인을 분석해 코드를 고친 뒤 다시 검증하세요. 테스트를 지우거나 건너뛰게 만들어 통과시키지 마세요.\n\n' +
    problems.map(p => '■ ' + p.title + (p.detail ? '\n' + p.detail : '')).join('\n\n') + '\n');
  return 2;
}

process.exitCode = main();
