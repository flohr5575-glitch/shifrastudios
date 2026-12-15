const { json, isOptions, originAllowed, requireAdmin, bodyOf, writeRepoFile } = require('../../server/netlify-common');
const LIMITS = {
  'global.email':160,'global.phone':40,'global.address':240,'global.copyright':220,
  'home.heroTitle':160,'home.heroSubtitle':180,'home.aboutTitle':100,'home.aboutText':1200,'home.aboutImage':400,
  'home.servicesHeading':100,'home.onLocationTitle':100,'home.onLocationText':500,'home.onLocationImage':400,
  'home.studioTitle':100,'home.studioText':500,'home.studioImage':400,'home.newbornTitle':100,'home.newbornText':500,'home.newbornImage':400,
  'home.milestoneTitle':100,'home.milestoneText':500,'home.milestoneImage':400,
  'about.studioTitle':100,'about.studioText':1500,'about.missionTitle':100,'about.missionText':1000,
  'contact.title':100,'contact.intro':700,'contact.bestWay':200
};
function getPath(object, path) { return path.split('.').reduce((value, part) => value?.[part], object); }
function validImage(value) {
  return value === '' || /^\/images\/[\w\s.()/%-]+\.(?:jpe?g|png|webp|gif)$/i.test(value) || /^https:\/\/[\w.-]+(?:\/[\w\s./%()-]*)?\.(?:jpe?g|png|webp|gif)(?:\?.*)?$/i.test(value);
}
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'PUT') return json(event, 405, { error: 'Method not allowed.' });
  if (!originAllowed(event)) return json(event, 403, { error: 'Request origin not allowed.' });
  if (!requireAdmin(event)) return json(event, 401, { error: 'Please sign in again.' });
  if (!process.env.GITHUB_WRITE_TOKEN) return json(event, 503, { error: 'The repository write service is not configured yet.' });
  try {
    const data = bodyOf(event);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json(event, 400, { error: 'Invalid content payload.' });
    const normalized = {};
    for (const [path, max] of Object.entries(LIMITS)) {
      const value = getPath(data, path);
      if (typeof value !== 'string' || value.length > max) return json(event, 400, { error: `Please check the ${path.split('.').pop()} field.` });
      if (path.endsWith('Image') && !validImage(value)) return json(event, 400, { error: 'Use an image path in /images or a secure image URL.' });
      const [section, field] = path.split('.'); normalized[section] ||= {}; normalized[section][field] = value.trim();
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.global.email)) return json(event, 400, { error: 'Please enter a valid email address.' });
    const base64 = Buffer.from(`${JSON.stringify(normalized, null, 2)}\n`, 'utf8').toString('base64');
    await writeRepoFile('content/site.json', base64, 'Update website content from admin');
    return json(event, 200, { ok: true });
  } catch (error) { return json(event, 502, { error: error.message || 'Could not save changes to GitHub.' }); }
};
