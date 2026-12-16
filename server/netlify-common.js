const crypto = require('node:crypto');

const SITE_ORIGINS = new Set(['https://shifrastudios.com', 'https://www.shifrastudios.com']);
const SESSION_COOKIE = 'shifra_admin_session';
const STATE_COOKIE = 'shifra_oauth_state';

function json(event, statusCode, data, extraHeaders = {}, cookies = []) {
  const origin = event.headers?.origin || event.headers?.Origin;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...extraHeaders
  };
  if (SITE_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers.Vary = 'Origin';
  }
  const result = { statusCode, headers, body: typeof data === 'string' ? data : JSON.stringify(data) };
  if (cookies.length) result.multiValueHeaders = { 'Set-Cookie': cookies };
  return result;
}
function isOptions(event) { return event.httpMethod === 'OPTIONS'; }
function originAllowed(event) {
  const origin = event.headers?.origin || event.headers?.Origin;
  return SITE_ORIGINS.has(origin);
}
function parseCookies(event) {
  const source = event.headers?.cookie || event.headers?.Cookie || '';
  const result = {};
  for (const part of source.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    try { result[key] = decodeURIComponent(part.slice(index + 1).trim()); } catch { result[key] = ''; }
  }
  return result;
}
function cookie(name, value, maxAge, path = '/api') {
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function sign(value) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(value).digest('base64url');
}
function makeSession(login) {
  const payload = Buffer.from(JSON.stringify({ login, exp: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
function readSession(event) {
  if (!process.env.SESSION_SECRET || !process.env.ADMIN_GITHUB_LOGIN) return null;
  const token = parseCookies(event)[SESSION_COOKIE];
  if (!token) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra || !safeEqual(sign(payload), signature)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (String(session.login).toLowerCase() !== String(process.env.ADMIN_GITHUB_LOGIN).toLowerCase() || session.exp < Date.now()) return null;
    return session;
  } catch { return null; }
}
function bodyOf(event) {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  return JSON.parse(raw);
}
function requireAdmin(event) { return Boolean(readSession(event)); }
function githubHeaders() {
  return { Authorization: `Bearer ${process.env.GITHUB_WRITE_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Shifra-Studios-Admin' };
}
async function readRepoFile(path) {
  const owner = process.env.GITHUB_OWNER || 'flohr5575-glitch';
  const repo = process.env.GITHUB_REPO || 'shifrastudios';
  const branch = process.env.GITHUB_BRANCH || 'main';
  const api = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(api, { headers: githubHeaders() });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub lookup failed (${response.status}).`);
  const item = await response.json();
  if (item.encoding !== 'base64' || typeof item.content !== 'string') throw new Error('GitHub returned an unreadable file.');
  return Buffer.from(item.content, 'base64').toString('utf8');
}
async function deleteRepoFile(path, message) {
  const owner = process.env.GITHUB_OWNER || 'flohr5575-glitch';
  const repo = process.env.GITHUB_REPO || 'shifrastudios';
  const branch = process.env.GITHUB_BRANCH || 'main';
  const api = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const current = await fetch(`${api}?ref=${encodeURIComponent(branch)}`, { headers: githubHeaders() });
  if (current.status === 404) return false;
  if (!current.ok) throw new Error(`GitHub lookup failed (${current.status}).`);
  const { sha } = await current.json();
  const response = await fetch(api, { method: 'DELETE', headers: { ...githubHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ message, sha, branch }) });
  if (!response.ok) { const info = await response.json().catch(() => ({})); throw new Error(info.message || `GitHub could not delete the file (${response.status}).`); }
  return true;
}
async function writeRepoFile(path, contentBase64, message) {
  const owner = process.env.GITHUB_OWNER || 'flohr5575-glitch';
  const repo = process.env.GITHUB_REPO || 'shifrastudios';
  const branch = process.env.GITHUB_BRANCH || 'main';
  const api = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`;
  const current = await fetch(api, { headers: githubHeaders() });
  let sha;
  if (current.ok) sha = (await current.json()).sha;
  else if (current.status !== 404) throw new Error(`GitHub lookup failed (${current.status}). Check repository token permissions.`);
  const result = await fetch(api.replace(`?ref=${encodeURIComponent(branch)}`, ''), {
    method: 'PUT', headers: { ...githubHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: contentBase64, branch, ...(sha ? { sha } : {}) })
  });
  if (!result.ok) {
    const info = await result.json().catch(() => ({}));
    throw new Error(info.message || `GitHub could not save the file (${result.status}).`);
  }
  return result.json();
}
module.exports = { json, isOptions, originAllowed, parseCookies, cookie, safeEqual, makeSession, readSession, bodyOf, requireAdmin, readRepoFile, deleteRepoFile, writeRepoFile, SESSION_COOKIE, STATE_COOKIE };
