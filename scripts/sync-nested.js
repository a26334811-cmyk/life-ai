/* The repository root is the single source of truth for the app.
   The nested folder "LIFE_AI_v6_2_QNET_LIVE_FIXED (3)/life_ai_v6_2" is only a generated copy, kept because the
   Netlify site may still publish from it. Never edit the copy by hand.

   node scripts/sync-nested.js          copy everything from the root into the nested folder
   node scripts/sync-nested.js --check  exit 1 (and list the files) if the copy is out of date */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const nested = path.join(root, 'LIFE_AI_v6_2_QNET_LIVE_FIXED (3)', 'life_ai_v6_2');

// package.json and package-lock.json go along: Netlify installs the server functions' parts (web-push, @netlify/blobs) from the folder it deploys.
const FILES = ['index.html', '404.html', 'logic.js', 'sw.js', 'manifest.json', 'netlify.toml', 'README.txt', 'package.json', 'package-lock.json'];
const DIRS = ['icons', 'netlify/functions'];

function sharedFiles() {
  const list = FILES.filter(f => fs.existsSync(path.join(root, f)));
  for (const dir of DIRS) {
    // Includes files in sub-folders (for example netlify/functions/lib/xml.js).
    const walk = rel => {
      const full = path.join(root, rel);
      if (!fs.existsSync(full)) return;
      for (const name of fs.readdirSync(full)) {
        const child = rel + '/' + name;
        const stat = fs.statSync(path.join(root, child));
        if (stat.isDirectory()) walk(child);
        else if (stat.isFile()) list.push(child);
      }
    };
    walk(dir);
  }
  return list;
}

const sameBytes = (a, b) => fs.existsSync(b) && Buffer.compare(fs.readFileSync(a), fs.readFileSync(b)) === 0;

// Files in the copy that no longer exist in the root (for example a deleted function).
function staleFiles() {
  const keep = new Set(sharedFiles());
  const stale = [];
  const scan = rel => {
    const full = path.join(nested, rel);
    if (!fs.existsSync(full)) return;
    for (const name of fs.readdirSync(full)) {
      const child = rel ? rel + '/' + name : name;
      if (fs.statSync(path.join(nested, child)).isDirectory()) { scan(child); continue; }
      if ([...DIRS, ...FILES].some(entry => child === entry || child.startsWith(entry + '/')) && !keep.has(child)) stale.push(child);
    }
  };
  scan('');
  return stale;
}

function check() {
  const problems = [];
  for (const rel of sharedFiles()) {
    if (!sameBytes(path.join(root, rel), path.join(nested, rel))) problems.push(rel);
  }
  for (const rel of staleFiles()) problems.push(rel + ' (removed from root)');
  return problems;
}

/* A short fingerprint of the app files. It is written into sw.js, so every change to the page or its logic changes sw.js too,
   and a phone that keeps the app open learns about the new version (it checks sw.js, not index.html). */
function buildStamp() {
  const crypto = require('node:crypto');
  const hash = crypto.createHash('sha256');
  for (const f of ['index.html', 'logic.js', '404.html', 'manifest.json']) if (fs.existsSync(path.join(root, f))) hash.update(fs.readFileSync(path.join(root, f)));
  return hash.digest('hex').slice(0, 12);
}
/* logic.js gets a fingerprint of itself (computed with the stamp blanked), and index.html's guard expects exactly that value. */
function logicStamp() {
  const text = fs.readFileSync(path.join(root, 'logic.js'), 'utf8').replace(/const LOGIC_VERSION = '[0-9a-f]*';/, "const LOGIC_VERSION = '000000000000';");
  return require('node:crypto').createHash('sha256').update(text).digest('hex').slice(0, 12);
}
function stampLogic() {
  const stamp = logicStamp();
  const logicFile = path.join(root, 'logic.js');
  const logic = fs.readFileSync(logicFile, 'utf8');
  const nextLogic = logic.replace(/const LOGIC_VERSION = '[0-9a-f]*';/, "const LOGIC_VERSION = '" + stamp + "';");
  if (nextLogic !== logic) fs.writeFileSync(logicFile, nextLogic);
  const pageFile = path.join(root, 'index.html');
  const page = fs.readFileSync(pageFile, 'utf8');
  const nextPage = page.replace(/var wantVersion='[0-9a-f]*';/, "var wantVersion='" + stamp + "';");
  if (nextPage !== page) fs.writeFileSync(pageFile, nextPage);
}
function stampServiceWorker() {
  const file = path.join(root, 'sw.js');
  const text = fs.readFileSync(file, 'utf8');
  const next = text.replace(/const BUILD = '[0-9a-f]*';/, "const BUILD = '" + buildStamp() + "';");
  if (next !== text) fs.writeFileSync(file, next);
}

function sync() {
  stampLogic();
  stampServiceWorker();
  for (const rel of sharedFiles()) {
    const target = path.join(nested, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, rel), target);
  }
  for (const rel of staleFiles()) fs.rmSync(path.join(nested, rel));
}

module.exports = { check, sync, sharedFiles, nested, buildStamp, logicStamp };

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const problems = check();
    if (problems.length) {
      console.error('Nested copy is out of date. Run: node scripts/sync-nested.js\n - ' + problems.join('\n - '));
      process.exit(1);
    }
    console.log('Nested copy is in sync (' + sharedFiles().length + ' files).');
  } else {
    sync();
    console.log('Synced ' + sharedFiles().length + ' files into the nested folder.');
  }
}
