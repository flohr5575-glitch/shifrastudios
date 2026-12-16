const { json, isOptions, originAllowed, requireAdmin, bodyOf, readRepoFile, deleteRepoFile, writeRepoFile } = require('../../server/netlify-common');
const BUILTIN = new Set(['/', '/about/', '/services/', '/contact/', '/thanks/', '/services/on-location/', '/services/studio/', '/services/newborn/', '/services/milestone/']);
const IMAGE = /^(?:\/images\/[\w\s.()/%-]+\.(?:jpe?g|png|webp|gif)|https:\/\/[\w.-]+(?:\/[\w\s./%()-]*)?\.(?:jpe?g|png|webp|gif)(?:\?.*)?)$/i;
const COLOR = /^#[0-9a-f]{6}$/i;
const SAFE_FONTS = new Set(['Georgia','Arial','Verdana','Tahoma','Trebuchet MS','Times New Roman','Courier New','system-ui','sans-serif','serif']);
function validLink(v) { return typeof v === 'string' && /^(?:https?:\/\/|mailto:|tel:|\/|#)[^\s<>"']{0,500}$/i.test(v); }
function validStyle(s, block) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const out = {};
  const ranges = block ? { x:[0,100], y:[0,50000], widthPct:[5,100], height:[16,3000], fontSize:[8,120], radius:[0,80], opacity:[.15,1], zIndex:[0,1000] } : { dx:[-2000,2000], dy:[-3000,3000], width:[16,1800], height:[16,1800], fontSize:[8,120], radius:[0,80], opacity:[.15,1], zIndex:[0,1000] };
  for (const [key,[min,max]] of Object.entries(ranges)) if (key in s) { if (!Number.isFinite(s[key]) || s[key] < min || s[key] > max) return null; out[key] = s[key]; }
  for (const key of ['color','backgroundColor']) if (key in s) { if (typeof s[key] !== 'string' || !COLOR.test(s[key])) return null; out[key] = s[key]; }
  if ('textAlign' in s) { if (!['left','center','right','justify'].includes(s.textAlign)) return null; out.textAlign = s.textAlign; }
  if ('fontFamily' in s) { if (!SAFE_FONTS.has(s.fontFamily)) return null; out.fontFamily = s.fontFamily; }
  return out;
}
function validateItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  if ('name' in raw) { if (typeof raw.name !== 'string' || raw.name.length > 80) return null; out.name = raw.name; }
  if ('deleted' in raw) { if (typeof raw.deleted !== 'boolean') return null; out.deleted = raw.deleted; }
  if ('text' in raw) { if (typeof raw.text !== 'string' || raw.text.length > 5000) return null; out.text = raw.text; }
  for (const key of ['src','fullSrc']) if (key in raw) { if (typeof raw[key] !== 'string' || raw[key].length > 500 || (raw[key] && !IMAGE.test(raw[key]))) return null; out[key] = raw[key]; }
  if ('alt' in raw) { if (typeof raw.alt !== 'string' || raw.alt.length > 300) return null; out.alt = raw.alt; }
  if ('href' in raw) { if (!validLink(raw.href)) return null; out.href = raw.href; }
  if ('style' in raw) { out.style = validStyle(raw.style, false); if (!out.style) return null; }
  return out;
}
function validateBlock(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !/^block-[a-z0-9-]{4,48}$/.test(raw.id) || !['text','image','button','section','gallery'].includes(raw.type)) return null;
  const out = { id:raw.id, type:raw.type };
  if ('name' in raw) { if (typeof raw.name !== 'string' || raw.name.length > 80) return null; out.name = raw.name; }
  if ('text' in raw) { if (typeof raw.text !== 'string' || raw.text.length > 5000) return null; out.text = raw.text; }
  if ('src' in raw) { if (typeof raw.src !== 'string' || raw.src.length > 500 || (raw.src && !IMAGE.test(raw.src))) return null; out.src = raw.src; }
  if ('href' in raw) { if (!validLink(raw.href)) return null; out.href = raw.href; }
  if ('alt' in raw) { if (typeof raw.alt !== 'string' || raw.alt.length > 300) return null; out.alt = raw.alt; }
  if ('deleted' in raw) { if (typeof raw.deleted !== 'boolean') return null; out.deleted = raw.deleted; }
  if ('columns' in raw) { if (!Number.isInteger(raw.columns) || raw.columns < 1 || raw.columns > 5) return null; out.columns = raw.columns; }
  if ('gap' in raw) { if (!Number.isFinite(raw.gap) || raw.gap < 0 || raw.gap > 32) return null; out.gap = raw.gap; }
  if ('images' in raw) { if (!Array.isArray(raw.images) || raw.images.length > 120) return null; out.images=[]; for (const im of raw.images) { if (!im || typeof im !== 'object' || typeof im.src !== 'string' || im.src.length > 500 || (im.src && !IMAGE.test(im.src)) || typeof (im.alt||'') !== 'string' || (im.alt||'').length > 300) return null; out.images.push({src:im.src,alt:im.alt||''}); } }
  out.style = validStyle(raw.style || {}, true); if (!out.style) return null;
  return out;
}
function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 5) return null;
  if (input.version !== 2 || !input.pages || typeof input.pages !== 'object' || Array.isArray(input.pages) || Object.keys(input.pages).length > 50) return null;
  const out = { version:2, theme:{}, pages:{} };
  const theme = input.theme || {};
  for (const key of ['backgroundColor','textColor']) if (key in theme) { if (typeof theme[key] !== 'string' || !COLOR.test(theme[key])) return null; out.theme[key] = theme[key]; }
  if ('fontFamily' in theme) { if (!SAFE_FONTS.has(theme.fontFamily)) return null; out.theme.fontFamily = theme.fontFamily; }
  let totalBlocks = 0;
  for (const [path,page] of Object.entries(input.pages)) {
    const custom = /^\/pages\/([a-z0-9]+(?:-[a-z0-9]+)*)\/$/.exec(path);
    if (!BUILTIN.has(path) && !custom) return null;
    if (custom && custom[1].length > 40) return null;
    if (!page || typeof page !== 'object' || Array.isArray(page) || !page.items || typeof page.items !== 'object' || Array.isArray(page.items) || !Array.isArray(page.blocks) || page.blocks.length > 150) return null;
    const clean = { items:{}, blocks:[] };
    if (custom) { if (typeof page.title !== 'string' || !page.title.trim() || page.title.length > 100) return null; clean.title = page.title.trim(); }
    for (const [id,raw] of Object.entries(page.items)) { if (!/^(?:visual-\d+|visual-page-[a-z0-9-]{1,48})$/.test(id)) return null; const item=validateItem(raw); if (!item) return null; clean.items[id]=item; }
    const seen = new Set(); for (const raw of page.blocks) { const block=validateBlock(raw); if (!block || seen.has(block.id)) return null; seen.add(block.id); clean.blocks.push(block); totalBlocks++; }
    out.pages[path] = clean;
  }
  if (totalBlocks > 750) return null;
  return out;
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function newPageHtml(title) {
  const safeTitle = escapeHtml(title);
  return `<!-- shifra-visual-generated-page -->\n<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="index,follow"><title>${safeTitle} · Shifra Studios</title><style>*{box-sizing:border-box}body{margin:0;color:#352a24;background:#fff;font:16px/1.6 Arial,sans-serif}header{height:82px;padding:14px clamp(18px,6vw,80px);display:flex;align-items:center;justify-content:space-between;background:#fffdfa;border-bottom:1px solid #eee5df}header a{color:#563f31;text-decoration:none}header .logo{font:italic 25px Georgia}nav{display:flex;gap:22px;font:15px Georgia}main{min-height:80vh;position:relative;overflow:hidden}footer{padding:25px;text-align:center;background:#f7f0ec;color:#6b5d53;font-size:13px}@media(max-width:600px){header{height:auto;min-height:65px}nav{gap:10px;font-size:12px}}</style></head><body><header><a class="logo" href="/">Shifra Studios</a><nav><a href="/">Home</a><a href="/about/">About</a><a href="/services/">Services</a><a href="/contact/">Contact</a></nav></header><main></main><footer>Shifra Studios · <a href="/contact/">Contact</a></footer><script src="/site-visual.js" defer></script></body></html>\n`;
}
exports.handler = async (event) => {
  if (isOptions(event)) return json(event, 204, '');
  if (event.httpMethod !== 'PUT') return json(event, 405, { error: 'Method not allowed.' });
  if (!originAllowed(event)) return json(event, 403, { error: 'Request origin not allowed.' });
  if (!requireAdmin(event)) return json(event, 401, { error: 'Please sign in again.' });
  if (!process.env.GITHUB_WRITE_TOKEN) return json(event, 503, { error: 'The repository write service is not configured yet.' });
  try {
    const layout = validate(bodyOf(event));
    if (!layout) return json(event, 400, { error: 'Please check the page, block, image, or style values in your draft.' });
    let previous = {};
    try { previous = JSON.parse(await readRepoFile('content/visual-layout.json') || '{}'); } catch (_) {}
    for (const [path,page] of Object.entries(layout.pages)) if (path.startsWith('/pages/')) {
      const slug = path.split('/')[2];
      await writeRepoFile(`pages/${slug}/index.html`, Buffer.from(newPageHtml(page.title)).toString('base64'), `Create website page ${page.title}`);
    }
    const encoded = Buffer.from(`${JSON.stringify(layout, null, 2)}\n`, 'utf8').toString('base64');
    await writeRepoFile('content/visual-layout.json', encoded, 'Publish visual website layout from admin');
    let removed = 0;
    for (const path of Object.keys(previous.pages || {})) {
      if (!path.startsWith('/pages/') || layout.pages[path]) continue;
      const slug = path.split('/')[2]; const file = `pages/${slug}/index.html`;
      try { const contents = await readRepoFile(file); if (contents && contents.includes('shifra-visual-generated-page')) { await deleteRepoFile(file, `Remove website page ${slug}`); removed++; } } catch (error) { console.error('[Shifra visual editor] Page cleanup failed', { slug, message:error?.message||'unknown' }); }
    }
    return json(event, 200, { ok:true, customPages:Object.keys(layout.pages).filter(p=>p.startsWith('/pages/')).length, removedPages:removed });
  } catch (error) { return json(event, 502, { error: error.message || 'Could not publish visual layout.' }); }
};
