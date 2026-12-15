const crypto = require('node:crypto');

const SITE_ORIGINS = new Set(['https://shifrastudios.com', 'https://www.shifrastudios.com']);
const SESSION_COOKIE = 'shifra_admin_session';
const STATE_COOKIE = 'shifra_oauth_state';
const SITE_ORIGIN = process.env.SITE_ORIGIN || 'https://shifrastudios.com';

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
function makeCookie(name, value, maxAge, path = '/api') {
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function signature(value) { return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(value).digest('base64url'); }
function sessionToken(login) {
  const payload = Buffer.from(JSON.stringify({ login, exp: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url');
  return `${payload}.${signature(payload)}`;
}
function readSession(event) {
  if (!process.env.SESSION_SECRET || !process.env.ADMIN_GITHUB_LOGIN) return null;
  const token = parseCookies(event)[SESSION_COOKIE];
  if (!token) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra || !safeEqual(signature(payload), sig)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (String(session.login).toLowerCase() !== String(process.env.ADMIN_GITHUB_LOGIN).toLowerCase() || session.exp < Date.now()) return null;
    return session;
  } catch { return null; }
}
function corsHeaders(event) {
  const origin = event.headers?.origin || event.headers?.Origin;
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8'
  };
  if (SITE_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers.Vary = 'Origin';
  }
  return headers;
}
function reply(event, statusCode, data, extraHeaders = {}, cookies = []) {
  const result = {
    statusCode,
    headers: { ...corsHeaders(event), ...extraHeaders },
    body: typeof data === 'string' ? data : JSON.stringify(data)
  };
  if (cookies.length) result.multiValueHeaders = { 'Set-Cookie': cookies };
  return result;
}
function bodyOf(event) {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  return JSON.parse(raw);
}
function originAllowed(event) {
  const origin = event.headers?.origin || event.headers?.Origin;
  return SITE_ORIGINS.has(origin);
}
function githubHeaders() {
  return { Authorization: `Bearer ${process.env.GITHUB_WRITE_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Shifra-Studios-Admin' };
}
async function writeRepoFile(path, base64, message) {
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
    body: JSON.stringify({ message, content: base64, branch, ...(sha ? { sha } : {}) })
  });
  if (!result.ok) {
    const info = await result.json().catch(() => ({}));
    throw new Error(info.message || `GitHub could not save the file (${result.status}).`);
  }
  return result.json();
}
function requireAdmin(event) { return Boolean(readSession(event)); }

async function handle(event) {
  const route = event.queryStringParameters?.route || '';
  const method = event.httpMethod || 'GET';
  if (method === 'OPTIONS') return reply(event, 204, '');

  if (route === 'login' && method === 'GET') {
    if (!process.env.GITHUB_OAUTH_CLIENT_ID || !process.env.GITHUB_OAUTH_CLIENT_SECRET || !process.env.SESSION_SECRET) {
      return reply(event, 503, { error: 'The admin sign-in service has not been configured yet.' });
    }
    const state = crypto.randomBytes(32).toString('hex');
    const callback = process.env.GITHUB_OAUTH_CALLBACK || 'https://api.shifrastudios.com/api/auth/callback';
    const params = new URLSearchParams({ client_id: process.env.GITHUB_OAUTH_CLIENT_ID, redirect_uri: callback, scope: 'read:user user:email', state });
    return reply(event, 302, '', { Location: `https://github.com/login/oauth/authorize?${params.toString()}` }, [makeCookie(STATE_COOKIE, state, 600, '/api/auth')]);
  }

  if (route === 'callback' && method === 'GET') {
    const params = new URLSearchParams(event.rawQuery || '');
    if (!params.has('state')) {
      for (const [key, value] of Object.entries(event.queryStringParameters || {})) {
        if (key !== 'route' && value != null) params.set(key, value);
      }
    }
    if (params.get('error')) return reply(event, 302, '', { Location: `${SITE_ORIGIN}/admin/?auth=denied` }, [makeCookie(STATE_COOKIE, '', 0, '/api/auth')]);
    const state = params.get('state') || '';
    const savedState = parseCookies(event)[STATE_COOKIE] || '';
    if (!state || !savedState || !safeEqual(state, savedState)) return reply(event, 302, '', { Location: `${SITE_ORIGIN}/admin/?auth=state-error` }, [makeCookie(STATE_COOKIE, '', 0, '/api/auth')]);
    const code = params.get('code');
    if (!code || !process.env.GITHUB_OAUTH_CLIENT_ID || !process.env.GITHUB_OAUTH_CLIENT_SECRET || !process.env.SESSION_SECRET) return reply(event, 302, '', { Location: `${SITE_ORIGIN}/admin/?auth=config-error` });
    try {
      const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: process.env.GITHUB_OAUTH_CLIENT_ID, client_secret: process.env.GITHUB_OAUTH_CLIENT_SECRET, code, redirect_uri: process.env.GITHUB_OAUTH_CALLBACK || 'https://api.shifrastudios.com/api/auth/callback', state })
      });
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.access_token) throw new Error('OAuth exchange failed.');
      const userResponse = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Shifra-Studios-Admin' } });
      const user = await userResponse.json();
      const allowed = String(process.env.ADMIN_GITHUB_LOGIN || '').toLowerCase();
      if (!userResponse.ok || !allowed || String(user.login || '').toLowerCase() !== allowed) {
        return reply(event, 302, '', { Location: `${SITE_ORIGIN}/admin/?auth=not-authorized` }, [makeCookie(STATE_COOKIE, '', 0, '/api/auth'), makeCookie(SESSION_COOKIE, '', 0)]);
      }
      return reply(event, 302, '', { Location: `${SITE_ORIGIN}/admin/` }, [makeCookie(STATE_COOKIE, '', 0, '/api/auth'), makeCookie(SESSION_COOKIE, sessionToken(user.login), 8 * 60 * 60)]);
    } catch {
      return reply(event, 302, '', { Location: `${SITE_ORIGIN}/admin/?auth=failed` }, [makeCookie(STATE_COOKIE, '', 0, '/api/auth')]);
    }
  }

  if (route === 'session' && method === 'GET') {
    const session = readSession(event);
    return reply(event, 200, session ? { authenticated: true, login: session.login } : { authenticated: false });
  }

  if (route === 'logout' && method === 'POST') {
    if (!originAllowed(event)) return reply(event, 403, { error: 'Request origin not allowed.' });
    return reply(event, 200, { ok: true }, {}, [makeCookie(SESSION_COOKIE, '', 0)]);
  }

  if (route === 'content' && method === 'PUT') {
    if (!originAllowed(event)) return reply(event, 403, { error: 'Request origin not allowed.' });
    if (!requireAdmin(event)) return reply(event, 401, { error: 'Please sign in again.' });
    if (!process.env.GITHUB_WRITE_TOKEN) return reply(event, 503, { error: 'The repository write service is not configured yet.' });
    try {
      const data = bodyOf(event);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(event, 400, { error: 'Invalid content payload.' });
      const limits = {
        'global.email':160,'global.phone':40,'global.address':240,'global.copyright':220,
        'home.heroTitle':160,'home.heroSubtitle':180,'home.aboutTitle':100,'home.aboutText':1200,'home.aboutImage':400,
        'home.servicesHeading':100,'home.onLocationTitle':100,'home.onLocationText':500,'home.onLocationImage':400,
        'home.studioTitle':100,'home.studioText':500,'home.studioImage':400,'home.newbornTitle':100,'home.newbornText':500,'home.newbornImage':400,
        'home.milestoneTitle':100,'home.milestoneText':500,'home.milestoneImage':400,
        'about.studioTitle':100,'about.studioText':1500,'about.missionTitle':100,'about.missionText':1000,
        'contact.title':100,'contact.intro':700,'contact.bestWay':200
      };
      const get = (path) => path.split('.').reduce((value, key) => value?.[key], data);
      const normalized = {};
      for (const [path, max] of Object.entries(limits)) {
        const value = get(path);
        if (typeof value !== 'string' || value.length > max) return reply(event, 400, { error: `Please check the ${path.split('.').pop()} field.` });
        if (path.endsWith('Image') && value !== '' && !/^\/images\/[\w\s.()/%-]+\.(?:jpe?g|png|webp|gif)$/i.test(value) && !/^https:\/\/[\w.-]+(?:\/[\w\s./%()-]*)?\.(?:jpe?g|png|webp|gif)(?:\?.*)?$/i.test(value)) return reply(event, 400, { error: 'Use an image path in /images or a secure image URL.' });
        const [section, field] = path.split('.'); normalized[section] ||= {}; normalized[section][field] = value.trim();
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.global.email)) return reply(event, 400, { error: 'Please enter a valid email address.' });
      await writeRepoFile('content/site.json', Buffer.from(`${JSON.stringify(normalized, null, 2)}\n`).toString('base64'), 'Update website content from admin');
      return reply(event, 200, { ok: true });
    } catch (error) { return reply(event, 502, { error: error.message || 'Could not save changes to GitHub.' }); }
  }

  if (route === 'upload' && method === 'POST') {
    if (!originAllowed(event)) return reply(event, 403, { error: 'Request origin not allowed.' });
    if (!requireAdmin(event)) return reply(event, 401, { error: 'Please sign in again.' });
    if (!process.env.GITHUB_WRITE_TOKEN) return reply(event, 503, { error: 'The repository write service is not configured yet.' });
    try {
      const { name = '', mime = '', data = '' } = bodyOf(event);
      const types = {
        'image/jpeg': { ext: '.jpg', check: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
        'image/png': { ext: '.png', check: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) },
        'image/webp': { ext: '.webp', check: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' }
      };
      const type = types[mime];
      if (!type || typeof data !== 'string' || data.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return reply(event, 400, { error: 'Choose a JPG, PNG, or WebP image no larger than 3 MB.' });
      const bytes = Buffer.from(data, 'base64');
      if (!bytes.length || bytes.length > 3 * 1024 * 1024 || !type.check(bytes)) return reply(event, 400, { error: 'That image could not be verified or is larger than 3 MB.' });
      const base = String(name).replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'photo';
      const filename = `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${type.ext}`;
      await writeRepoFile(`images/admin/${filename}`, bytes.toString('base64'), `Upload image ${filename} from admin`);
      return reply(event, 201, { ok: true, path: `/images/admin/${filename}` });
    } catch (error) { return reply(event, 502, { error: error.message || 'The image could not be uploaded to GitHub.' }); }
  }

  return reply(event, 404, { error: 'Endpoint not found.' });
}

exports.handler = async (event) => {
  try { return await handle(event); }
  catch { return reply(event, 500, { error: 'Unexpected admin API error.' }); }
};
