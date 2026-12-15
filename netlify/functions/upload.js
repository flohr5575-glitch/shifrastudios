const crypto = require('node:crypto');
const { json, isOptions, originAllowed, requireAdmin, bodyOf, writeRepoFile } = require('../../server/netlify-common');
const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = {
  'image/jpeg': { ext: '.jpg', check: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: '.png', check: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) },
  'image/webp': { ext: '.webp', check: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' }
};
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'POST') return json(event, 405, { error: 'Method not allowed.' });
  if (!originAllowed(event)) return json(event, 403, { error: 'Request origin not allowed.' });
  if (!requireAdmin(event)) return json(event, 401, { error: 'Please sign in again.' });
  if (!process.env.GITHUB_WRITE_TOKEN) return json(event, 503, { error: 'The repository write service is not configured yet.' });
  try {
    const { name = '', mime = '', data = '' } = bodyOf(event);
    const type = TYPES[mime];
    if (!type || typeof data !== 'string' || data.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return json(event, 400, { error: 'Choose a JPG, PNG, or WebP image no larger than 3 MB.' });
    const bytes = Buffer.from(data, 'base64');
    if (!bytes.length || bytes.length > MAX_BYTES || !type.check(bytes)) return json(event, 400, { error: 'That image could not be verified or is larger than 3 MB.' });
    const base = String(name).replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'photo';
    const filename = `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${type.ext}`;
    await writeRepoFile(`images/admin/${filename}`, bytes.toString('base64'), `Upload image ${filename} from admin`);
    return json(event, 201, { ok: true, path: `/images/admin/${filename}` });
  } catch (error) { return json(event, 502, { error: error.message || 'The image could not be uploaded to GitHub.' }); }
};
