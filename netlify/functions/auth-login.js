const crypto = require('node:crypto');
const { json, isOptions, cookie, STATE_COOKIE } = require('../../server/netlify-common');
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'GET') return json(event, 405, { error: 'Method not allowed.' });
  if (!process.env.GITHUB_OAUTH_CLIENT_ID || !process.env.GITHUB_OAUTH_CLIENT_SECRET || !process.env.SESSION_SECRET) return json(event, 503, { error: 'The admin sign-in service has not been configured yet.' });
  const state = crypto.randomBytes(32).toString('hex');
  const callback = process.env.GITHUB_OAUTH_CALLBACK || 'https://api.shifrastudios.com/api/auth/callback';
  const params = new URLSearchParams({ client_id: process.env.GITHUB_OAUTH_CLIENT_ID, redirect_uri: callback, scope: 'read:user user:email', state });
  return json(event, 302, '', { Location: `https://github.com/login/oauth/authorize?${params.toString()}` }, [cookie(STATE_COOKIE, state, 600, '/api/auth')]);
};
