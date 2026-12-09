/* One rule for "only this app's own pages may call": the browser's sec-fetch-site header wins when it is there,
   otherwise Origin or Referer must have the same host as the request. Command-line tools can fake these headers,
   so this limits casual misuse; it is not a login. `headers` is a plain object or a web Headers object. */
function lowerHeaders(headers) {
  const h = {};
  if (headers && typeof headers.forEach === 'function') headers.forEach((v, k) => { h[String(k).toLowerCase()] = String(v); });
  else for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = String(v);
  return h;
}
function isOwnSite(headers, fallbackHost) {
  const h = lowerHeaders(headers);
  if (h['sec-fetch-site'] !== undefined) return h['sec-fetch-site'] === 'same-origin';
  const host = (h['x-forwarded-host'] || h.host || fallbackHost || '').toLowerCase();
  const from = h.origin || h.referer;
  if (!host || !from) return false;
  try { return new URL(from).host.toLowerCase() === host; } catch (e) { return false; }
}
module.exports = { isOwnSite };
