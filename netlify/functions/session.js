const { json, isOptions, readSession } = require('../../server/netlify-common');
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'GET') return json(event, 405, { error: 'Method not allowed.' });
  const session = readSession(event);
  return json(event, 200, session ? { authenticated: true, login: session.login } : { authenticated: false });
};
