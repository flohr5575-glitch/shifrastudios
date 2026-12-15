const { json, isOptions, originAllowed, cookie, SESSION_COOKIE } = require('../../server/netlify-common');
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'POST') return json(event, 405, { error: 'Method not allowed.' });
  if (!originAllowed(event)) return json(event, 403, { error: 'Request origin not allowed.' });
  return json(event, 200, { ok: true }, {}, [cookie(SESSION_COOKIE, '', 0)]);
};
