const { json, isOptions, parseCookies, cookie, safeEqual, makeSession, STATE_COOKIE, SESSION_COOKIE } = require('../../server/netlify-common');
const SITE = process.env.SITE_ORIGIN || 'https://shifrastudios.com';
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'GET') return json(event, 405, { error: 'Method not allowed.' });
  const params = event.queryStringParameters || {};
  const clearState = cookie(STATE_COOKIE, '', 0, '/api/auth');
  if (params.error) return json(event, 302, '', { Location: `${SITE}/admin/?auth=denied` }, [clearState]);
  const state = params.state || '';
  const savedState = parseCookies(event)[STATE_COOKIE] || '';
  if (!state || !savedState || !safeEqual(state, savedState)) return json(event, 302, '', { Location: `${SITE}/admin/?auth=state-error` }, [clearState]);
  if (!params.code || !process.env.GITHUB_OAUTH_CLIENT_ID || !process.env.GITHUB_OAUTH_CLIENT_SECRET || !process.env.SESSION_SECRET) return json(event, 302, '', { Location: `${SITE}/admin/?auth=config-error` }, [clearState]);
  try {
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: process.env.GITHUB_OAUTH_CLIENT_ID, client_secret: process.env.GITHUB_OAUTH_CLIENT_SECRET, code: params.code, redirect_uri: process.env.GITHUB_OAUTH_CALLBACK || 'https://api.shifrastudios.com/api/auth/callback', state })
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) throw new Error('GitHub OAuth exchange failed.');
    const userResponse = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Shifra-Studios-Admin' } });
    const user = await userResponse.json();
    const allowed = String(process.env.ADMIN_GITHUB_LOGIN || '').toLowerCase();
    if (!userResponse.ok || !allowed || String(user.login || '').toLowerCase() !== allowed) return json(event, 302, '', { Location: `${SITE}/admin/?auth=not-authorized` }, [clearState, cookie(SESSION_COOKIE, '', 0)]);
    return json(event, 302, '', { Location: `${SITE}/admin/` }, [clearState, cookie(SESSION_COOKIE, makeSession(user.login), 8 * 60 * 60)]);
  } catch {
    return json(event, 302, '', { Location: `${SITE}/admin/?auth=failed` }, [clearState]);
  }
};
