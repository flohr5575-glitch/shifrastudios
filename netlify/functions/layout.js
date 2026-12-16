const { json, isOptions, originAllowed, requireAdmin, bodyOf, writeRepoFile } = require('../../server/netlify-common');
const PAGES = new Set(['/', '/about/', '/services/', '/contact/', '/services/on-location/', '/services/studio/', '/services/newborn/', '/services/milestone/', '/thanks/']);
const IMAGE = /^(?:\/images\/[\w\s.()/%-]+\.(?:jpe?g|png|webp|gif)|https:\/\/[\w.-]+(?:\/[\w\s./%()-]*)?\.(?:jpe?g|png|webp|gif)(?:\?.*)?)$/i;
const COLORS = /^#[0-9a-f]{6}$/i;
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const out = {};
  for (const [page, items] of Object.entries(input)) {
    if (!PAGES.has(page) || !items || typeof items !== 'object' || Array.isArray(items) || Object.keys(items).length > 250) return false;
    out[page] = {};
    for (const [id, raw] of Object.entries(items)) {
      if (!/^visual-\d+$/.test(id) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
      const item = {};
      if ('text' in raw) { if (typeof raw.text !== 'string' || raw.text.length > 3000) return false; item.text = raw.text; }
      if ('src' in raw) { if (typeof raw.src !== 'string' || raw.src.length > 500 || (raw.src && !IMAGE.test(raw.src))) return false; item.src = raw.src; }
      if ('fullSrc' in raw) { if (typeof raw.fullSrc !== 'string' || raw.fullSrc.length > 500 || (raw.fullSrc && !IMAGE.test(raw.fullSrc))) return false; item.fullSrc = raw.fullSrc; }
      if ('alt' in raw) { if (typeof raw.alt !== 'string' || raw.alt.length > 300) return false; item.alt = raw.alt; }
      if ('style' in raw) {
        const s = raw.style;
        if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
        const clean = {};
        for (const k of ['dx', 'dy', 'width', 'height', 'fontSize']) if (k in s) {
          if (!Number.isFinite(s[k])) return false;
          const [min, max] = k === 'dx' ? [-2000, 2000] : k === 'dy' ? [-3000, 3000] : k === 'fontSize' ? [8, 120] : [16, 1800];
          if (s[k] < min || s[k] > max) return false;
          clean[k] = s[k];
        }
        for (const k of ['color', 'backgroundColor']) if (k in s) { if (!COLORS.test(s[k])) return false; clean[k] = s[k]; }
        if ('textAlign' in s) { if (!['left', 'center', 'right', 'justify'].includes(s.textAlign)) return false; clean.textAlign = s.textAlign; }
        item.style = clean;
      }
      out[page][id] = item;
    }
  }
  return out;
}
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'PUT') return json(event, 405, { error: 'Method not allowed.' });
  if (!originAllowed(event)) return json(event, 403, { error: 'Request origin not allowed.' });
  if (!requireAdmin(event)) return json(event, 401, { error: 'Please sign in again.' });
  if (!process.env.GITHUB_WRITE_TOKEN) return json(event, 503, { error: 'The repository write service is not configured yet.' });
  try {
    const layout = validate(bodyOf(event));
    if (!layout) return json(event, 400, { error: 'The visual draft contains an unsupported page or value.' });
    const encoded = Buffer.from(`${JSON.stringify(layout, null, 2)}\n`, 'utf8').toString('base64');
    await writeRepoFile('content/visual-layout.json', encoded, 'Publish visual website layout from admin');
    return json(event, 200, { ok: true });
  } catch (error) { return json(event, 502, { error: error.message || 'Could not publish visual layout.' }); }
};
