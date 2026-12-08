/* Reads the PUBLIC summary of one job-posting page the user pasted (title, company, deadline when the page states it).
   It never returns the raw page. Safety rules, because this is a server fetching a user-supplied address:
   - only http/https on the default ports, never localhost or private/internal addresses (checked again after every redirect)
   - at most 3 redirects, 7 s per request, only the first 1.5 MB of HTML is read (the rest is dropped), HTML content types only
   - one page per call, nothing is stored
   DNS rebinding: the host name is checked first for a friendly error, but the real connection (safeFetch) uses its own
   lookup that rejects private addresses and hands the SAME checked address to the socket, so a DNS server cannot show a
   public address to the check and a private one to the connection. The reply contains only a short summary, never the page. */
const dns = require('node:dns').promises;
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const { Readable } = require('node:stream');

const MAX_BYTES = 1536 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 7000;
const TOTAL_MS = 9000;      // all requests of one read together (redirects included)
const USER_AGENT = 'life-ai-link-preview/1.0 (reads one page for its owner)';

/* ---------- address safety ---------- */
// "::7f00:1" or "64:ff9b::1.2.3.4" -> eight 16-bit numbers, or null when the text is not a valid IPv6 address.
function expandIpv6(text) {
  let s = text;
  const tail = s.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const n = tail.slice(2).map(Number);
    if (n.some(x => x > 255)) return null;
    s = tail[1] + ((n[0] << 8) | n[1]).toString(16) + ':' + ((n[2] << 8) | n[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const toNumbers = part => (part ? part.split(':') : []).map(g => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  const head = toNumbers(halves[0]);
  const rest = halves.length === 2 ? toNumbers(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 2 ? fill < 1 : fill !== 0) return null;
  const all = head.concat(Array(halves.length === 2 ? fill : 0).fill(0), rest);
  return all.length === 8 && all.every(Number.isInteger) ? all : null;
}

function isPrivateIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const groups = expandIpv6(lower);
    if (groups) {
      const v4 = (hi, lo) => isPrivateIp([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
      const firstFiveZero = groups.slice(0, 5).every(g => g === 0);
      if (firstFiveZero && groups[5] === 0xffff) return v4(groups[6], groups[7]); // ::ffff:a.b.c.d (IPv4-mapped)
      if (groups.slice(0, 6).every(g => g === 0)) return true; // ::a.b.c.d (IPv4-compatible, obsolete)
      if (groups[0] === 0x64 && groups[1] === 0xff9b) { // 64:ff9b::/96 NAT64 carries an IPv4; 64:ff9b:1::/48 is local use
        return groups.slice(2, 6).every(g => g === 0) ? v4(groups[6], groups[7]) : true;
      }
      if (groups[0] === 0x2002) return v4(groups[1], groups[2]); // 2002::/16 6to4 carries an IPv4
    }
    return /^(fc|fd|fe[89a-f])/.test(lower) || lower.startsWith('ff');
  }
  return true; // not an IP at all: treat as unsafe
}

/* "2001:db8::1" or "::ffff:1.2.3.4" -> eight numbers (only called for text that net.isIP already accepted). */
function ipv6Groups(ip) {
  let s = ip.toLowerCase().split('%')[0];
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (dotted) {
    const p = dotted.slice(1).map(Number);
    s = s.slice(0, dotted.index) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = s.split('::');
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length > 1 ? new Array(8 - head.length - tail.length).fill('0') : [];
  return [...head, ...fill, ...tail].map(x => parseInt(x, 16));
}

async function assertPublicUrl(raw, lookup) {
  let url;
  try { url = new URL(raw); } catch (e) { throw userError('올바른 링크가 아니에요.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw userError('http 또는 https 링크만 읽을 수 있어요.');
  if (url.username || url.password) throw userError('아이디·비밀번호가 들어간 링크는 읽을 수 없어요.');
  const defaultPort = url.protocol === 'https:' ? '443' : '80';
  if (url.port && url.port !== defaultPort) throw userError('이 링크는 읽을 수 없어요.');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw userError('이 링크는 읽을 수 없어요.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw userError('이 링크는 읽을 수 없어요.');
    return url;
  }
  let addresses;
  try { addresses = await lookup(host, { all: true }); } catch (e) { throw userError('링크 주소를 찾지 못했어요.'); }
  if (!addresses.length || addresses.some(entry => isPrivateIp(entry.address))) throw userError('이 링크는 읽을 수 없어요.');
  return url;
}

/* ---------- connection that only uses checked addresses ---------- */
/* Used by http/https.request as the "lookup" option: resolves the name, refuses private addresses, and returns the
   public addresses that were just checked, so the socket connects to exactly what was verified. */
function guardedLookup(lookup) {
  return (hostname, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    options = options || {};
    Promise.resolve().then(() => lookup(hostname, { all: true })).then(list => {
      if (!list || !list.length || list.some(entry => isPrivateIp(entry.address))) {
        const blocked = new Error('blocked private address');
        blocked.code = 'EBLOCKED';
        return callback(blocked);
      }
      const entries = list.map(entry => ({ address: entry.address, family: entry.family || net.isIP(entry.address) }));
      if (options.all) callback(null, entries);
      else callback(null, entries[0].address, entries[0].family);
    }, error => callback(error));
  };
}

/* fetch-like function (GET only) that connects through guardedLookup. Returns a Response. */
function createSafeFetch(lookup) {
  const guarded = guardedLookup(lookup);
  return function safeFetch(href, options) {
    options = options || {};
    return new Promise((resolve, reject) => {
      const url = new URL(href);
      const client = url.protocol === 'https:' ? https : http;
      const request = client.request({
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: 'GET',
        headers: options.headers,
        lookup: guarded,
        signal: options.signal
      }, res => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          if (name !== 'set-cookie') headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
        }
        const noBody = [204, 205, 304].includes(res.statusCode);
        if (noBody) res.resume();
        resolve(new Response(noBody ? null : Readable.toWeb(res), { status: res.statusCode, headers }));
      });
      request.on('error', reject);
      request.end();
    });
  };
}

function userError(message, status) {
  // every failure tells the user what to do next
  if (!/직접 입력/.test(message)) message += ' 직접 입력해 주세요.';
  const error = new Error(message);
  error.userMessage = message;
  error.status = status || 400;
  return error;
}

/* ---------- reading the page ---------- */
function charsetFrom(contentType, head) {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType || '');
  if (fromHeader) return fromHeader[1].toLowerCase();
  const fromMeta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head);
  return fromMeta ? fromMeta[1].toLowerCase() : 'utf-8';
}

function decodeBytes(bytes, contentType) {
  const head = Buffer.from(bytes.subarray(0, 4096)).toString('latin1');
  let charset = charsetFrom(contentType, head);
  if (['ks_c_5601-1987', 'euckr', 'x-windows-949', 'cp949', 'ms949'].includes(charset)) charset = 'euc-kr';
  try { return new TextDecoder(charset).decode(bytes); } catch (e) { return new TextDecoder('utf-8').decode(bytes); }
}

async function readLimited(response) {
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  if (!reader) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    return buffer.length > MAX_BYTES ? buffer.subarray(0, MAX_BYTES) : buffer;
  }
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    if (total >= MAX_BYTES) { try { await reader.cancel(); } catch (e) { /* ignore */ } break; }
  }
  const all = new Uint8Array(Math.min(total, MAX_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= all.length) break;
    const part = chunk.subarray(0, all.length - offset);
    all.set(part, offset);
    offset += part.length;
  }
  return all;
}

async function fetchPage(rawUrl, { fetchImpl, lookupImpl, now = Date.now }) {
  let current = rawUrl;
  const endAt = now() + TOTAL_MS;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const left = endAt - now();
    if (left < 500) throw userError('페이지가 응답하지 않아요. 잠시 뒤 다시 시도하거나 직접 입력해 주세요.', 504);
    const url = await assertPublicUrl(current, lookupImpl);
    let response;
    try {
      response = await fetchImpl(url.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.min(TIMEOUT_MS, Math.max(500, endAt - now()))),
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml', 'accept-language': 'ko,en;q=0.8' }
      });
    } catch (e) {
      throw userError('페이지가 응답하지 않아요. 잠시 뒤 다시 시도하거나 직접 입력해 주세요.', 504);
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw userError('링크를 따라가지 못했어요.', 502);
      current = new URL(location, url).href;
      continue;
    }
    if (response.status === 401 || response.status === 403 || response.status === 429) {
      throw userError('이 사이트는 자동으로 읽을 수 없게 막혀 있어요. 직접 입력해 주세요.', 502);
    }
    if (response.status === 404 || response.status === 410) throw userError('공고 페이지가 없어요. 공고가 내려갔거나 주소가 바뀌었을 수 있어요.', 502);
    if (!response.ok) throw userError('페이지를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.', 502);
    const type = response.headers.get('content-type') || '';
    if (!/text\/html|application\/xhtml/i.test(type)) throw userError('웹 페이지가 아니라서 읽을 수 없어요.', 415);
    const bytes = await readLimited(response);
    return { html: decodeBytes(bytes, type), finalUrl: url.href };
  }
  throw userError('링크가 너무 여러 번 다른 곳으로 이동해요.', 502);
}

/* ---------- parsing ---------- */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => safeChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (m, dec) => safeChar(Number(dec)))
    .replace(/&([a-z]+);/gi, (m, name) => (ENTITIES[name.toLowerCase()] !== undefined ? ENTITIES[name.toLowerCase()] : m));
}
function safeChar(code) {
  try { return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''; } catch (e) { return ''; }
}
function plain(text, max) {
  /* Invisible direction/zero-width characters could make a title look different from what it is, so drop them (after entity decoding). */
  return decodeEntities(String(text || '').replace(/<[^<>]*>/g, ' '))
    .replace(/[​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim().slice(0, max || 200);
}

// The app looks for the deadline in this text and reads at most 30000 characters of it (extractDeadline in logic.js),
// so send that much: a deadline in a late "접수 안내" section must not be cut off.
const DESCRIPTION_MAX = 30000;
function metaContent(html, key, max) {
  // [^<>] stops at the next '<', so a page full of unclosed "<meta " cannot make the search quadratic.
  const tags = html.match(/<meta\b[^<>]{0,100000}>/gi) || [];
  for (const tag of tags) {
    const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!name || name[1].toLowerCase() !== key) continue;
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag);
    if (content) return plain(content[1] !== undefined ? content[1] : content[2], max || 600);
  }
  return '';
}

function jsonLdBlocks(html) {
  const out = [];
  // Find each opening tag, then look for its closing tag with indexOf. A lazy [\s\S]*? regex retried from every
  // unclosed "<script" would be quadratic on a hostile page.
  const open = /<script\b([^>]{0,2000})>/gi;
  const close = /<\/script\s*>/gi;
  let m;
  while ((m = open.exec(html))) {
    if (!/type\s*=\s*["']application\/ld\+json["']/i.test(m[1])) continue;
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    if (!end) break;
    try { out.push(JSON.parse(html.slice(open.lastIndex, end.index).trim())); } catch (e) { /* ignore broken block */ }
    open.lastIndex = close.lastIndex;
  }
  return out;
}
function titleText(html) {
  const open = /<title\b[^>]{0,500}>/i.exec(html);
  if (!open) return '';
  const close = /<\/title\s*>/gi;
  close.lastIndex = open.index + open[0].length;
  const end = close.exec(html);
  return end ? html.slice(open.index + open[0].length, end.index) : '';
}
function flattenLd(node, list) {
  if (Array.isArray(node)) node.forEach(n => flattenLd(n, list));
  else if (node && typeof node === 'object') {
    list.push(node);
    if (node['@graph']) flattenLd(node['@graph'], list);
  }
  return list;
}
function isJobPosting(node) {
  const type = node['@type'];
  return type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'));
}
function text(value) {
  if (typeof value === 'string') return plain(value, 200);
  if (value && typeof value === 'object' && typeof value.name === 'string') return plain(value.name, 200);
  return '';
}
function isoDate(value) {
  const str = String(value || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (!m) return '';
  const date = new Date(m[0] + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== m[0]) return '';
  /* A time with a zone mark (Z or +hh:mm) is an exact moment, so convert it to the Korean date (UTC+9).
     A value without a zone keeps its written date. */
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}(:?\d{2})?)$/i.test(str)) {
    const moment = new Date(str.replace(' ', 'T').replace(/\s+/g, '').replace(/([+-]\d{2})$/, '$1:00').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    if (Number.isFinite(moment.getTime())) return new Date(moment.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  return m[0];
}
function regionFrom(location) {
  const first = Array.isArray(location) ? location[0] : location;
  const address = first && first.address;
  if (!address) return '';
  if (typeof address === 'string') return plain(address, 100);
  return [address.addressRegion, address.addressLocality].map(x => plain(x, 40)).filter(Boolean).join(' ');
}

/* Company career sites (not job boards) usually name the employer in <meta name="author"> or the site publisher.
   That is a guess about the page owner, so it is used only when the same name also appears inside the posting title
   (after removing a trailing site name). A board such as "시설관리 - 사람인" therefore never yields "사람인". */
function inferCompany(html, nodes, title, siteName) {
  const candidates = [metaContent(html, 'author')];
  for (const node of nodes) {
    if (node && node.publisher) candidates.push(text(node.publisher));
    if (node && node['@type'] === 'Organization') candidates.push(text(node));
  }
  let bare = String(title || '');
  for (const sep of [' - ', ' | ', ' : ', ' · ', ' – ', ' — ']) {
    if (siteName && bare.endsWith(sep + siteName)) { bare = bare.slice(0, -(sep + siteName).length); break; }
  }
  for (const name of candidates) {
    if (name && name.length >= 2 && name !== siteName && bare.includes(name)) return name;
  }
  return '';
}

const MAX_PARSE_CHARS = 300 * 1024;
function parsePage(rawHtml, finalUrl) {
  // Only the head of a page holds the data we need; a hostile 1.5 MB page must not keep the function busy.
  const html = String(rawHtml || '').slice(0, MAX_PARSE_CHARS);
  const nodes = jsonLdBlocks(html).reduce((all, block) => flattenLd(block, all), []);
  const job = nodes.find(isJobPosting);
  const siteName = metaContent(html, 'og:site_name');
  const metaTitle = metaContent(html, 'og:title') || metaContent(html, 'twitter:title') || plain(titleText(html), 200);
  const metaDescription = metaContent(html, 'og:description', DESCRIPTION_MAX) || metaContent(html, 'description', DESCRIPTION_MAX);
  if (job) {
    const title = text(job.title) || metaTitle;
    const stated = text(job.hiringOrganization);
    const inferred = stated ? '' : inferCompany(html, nodes, title, siteName);
    return {
      ok: true, source: 'jobposting', url: finalUrl, siteName,
      title,
      company: stated || inferred, companyInferred: Boolean(inferred),
      deadline: isoDate(job.validThrough),
      region: regionFrom(job.jobLocation),
      description: plain(job.description, DESCRIPTION_MAX) || metaDescription
    };
  }
  const inferred = inferCompany(html, nodes, metaTitle, siteName);
  return {
    ok: true, source: 'meta', url: finalUrl, siteName,
    title: metaTitle, company: inferred, companyInferred: Boolean(inferred), deadline: '', region: '', description: metaDescription
  };
}

/* ---------- handler ---------- */
function json(status, body) {
  return { statusCode: status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify(body) };
}

/* Only this app's own pages may call the function. Browsers add sec-fetch-site (and origin/referer) themselves,
   so a page on another site, or a plain address typed in the browser, is refused. Command-line tools can fake
   these headers, so this limits casual misuse; it is not a login. */
function isSameOriginRequest(event) {
  const h = {};
  for (const [k, v] of Object.entries((event && event.headers) || {})) h[k.toLowerCase()] = String(v);
  if (h['sec-fetch-site'] !== undefined) return h['sec-fetch-site'] === 'same-origin';
  const host = (h['x-forwarded-host'] || h.host || '').toLowerCase();
  const from = h.origin || h.referer;
  if (!host || !from) return false;
  try { return new URL(from).host.toLowerCase() === host; } catch (e) { return false; }
}

function createHandler(deps) {
  const lookupImpl = (deps && deps.lookupImpl) || dns.lookup;
  const fetchImpl = (deps && deps.fetchImpl) || createSafeFetch(lookupImpl);
  return async function handler(event) {
    if (!isSameOriginRequest(event)) return json(403, { ok: false, message: '이 앱 안에서만 쓸 수 있는 기능이에요.' });
    const raw = String((event.queryStringParameters && event.queryStringParameters.url) || '').trim();
    if (!raw || raw.length > 2000) return json(400, { ok: false, message: '공고 링크를 입력해 주세요.' });
    try {
      const { html, finalUrl } = await fetchPage(raw, { fetchImpl, lookupImpl, now: deps && deps.now });
      const result = parsePage(html, finalUrl);
      if (!result.title && !result.company && !result.deadline) {
        return json(200, { ...result, ok: false, message: '이 페이지에서는 공고 정보를 찾지 못했어요. 직접 입력해 주세요.' });
      }
      return json(200, result);
    } catch (e) {
      if (e.userMessage) return json(e.status || 400, { ok: false, message: e.userMessage });
      return json(502, { ok: false, message: '링크를 읽지 못했어요. 직접 입력해 주세요.' });
    }
  };
}

exports.handler = createHandler();
exports.createHandler = createHandler;
exports.parsePage = parsePage;
exports.isSameOriginRequest = isSameOriginRequest;
exports.isPrivateIp = isPrivateIp;
exports.assertPublicUrl = assertPublicUrl;
exports.guardedLookup = guardedLookup;
exports.createSafeFetch = createSafeFetch;
exports.decodeBytes = decodeBytes;
