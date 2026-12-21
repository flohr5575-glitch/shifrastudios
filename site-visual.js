/* Public renderer for the Shifra Studios visual editor. Values are rendered as text/attributes, never HTML. */
(async function () {
  const selector = 'header h1,header h2,header h3,header p,header a,header button,header img,main h1,main h2,main h3,main h4,main p,main a,main button,main img,main section,main article,main .hero,main .sl-gallery,footer h1,footer h2,footer h3,footer p,footer a,footer button,footer img';
  const nodes = Array.from(document.querySelectorAll(selector));
  nodes.forEach((node, index) => { node.dataset.visualId = `visual-${index}`; });
  document.querySelectorAll('main .line, main .divider, main .st-line').forEach((node, i) => { node.dataset.visualId = `visual-${1000 + i}`; node.dataset.visualLine = '1'; node.setAttribute('aria-label', `Divider line ${i + 1}`); nodes.push(node); });
  const allNodes = [...nodes];
  const safePath = (value) => typeof value === 'string' && (/^\/images\/[\w\s.()/%-]+\.(?:jpe?g|png|webp|gif)$/i.test(value) || /^https:\/\/[\w.-]+(?:\/[\w\s./%()-]*)?\.(?:jpe?g|png|webp|gif)(?:\?.*)?$/i.test(value));
  const root = document.documentElement;
  let overlay;
  function applyItem(node, edit) {
    if (!node || !edit || typeof edit !== 'object') return;
    if (node.dataset.visualLine) node.style.visibility = edit.deleted ? 'hidden' : ''; else node.hidden = Boolean(edit.deleted);
    if (typeof edit.text === 'string' && node.children.length === 0) node.textContent = edit.text;
    if (node.tagName === 'IMG') {
      if (safePath(edit.src)) { node.src = edit.src; const link = node.closest('a.lightbox'); if (link) link.href = safePath(edit.fullSrc) ? edit.fullSrc : edit.src.replace(/-small(?=\.[^.]+$)/i, ''); }
      if (typeof edit.alt === 'string') node.alt = edit.alt;
    }
    if (node.tagName === 'A' && typeof edit.href === 'string' && safeLink(edit.href)) node.href = edit.href;
    applyStyles(node, edit.style || {}, false);
  }
  function safeLink(value) { return /^(?:https?:\/\/|mailto:|tel:|\/|#)[^\s<>"']{0,500}$/i.test(value); }
  function applyStyles(node, s, isBlock) {
    const dx = Number.isFinite(s.dx) ? Math.max(-2000, Math.min(2000, s.dx)) : 0;
    const dy = Number.isFinite(s.dy) ? Math.max(-3000, Math.min(3000, s.dy)) : 0;
    node.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
    for (const key of ['width', 'height', 'fontSize']) if (Number.isFinite(s[key])) node.style[key] = `${Math.max(key === 'fontSize' ? 8 : 16, Math.min(key === 'fontSize' ? 120 : 1800, s[key]))}px`;
    if (isBlock) { if (Number.isFinite(s.x)) node.style.left = `${Math.max(0, Math.min(100, s.x))}%`; if (Number.isFinite(s.y)) node.style.top = `${Math.max(0, Math.min(50000, s.y))}px`; if (Number.isFinite(s.widthPct)) node.style.width = `${Math.max(5, Math.min(100, s.widthPct))}%`; }
    if (typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color)) node.style.color = s.color;
    if (typeof s.backgroundColor === 'string' && /^#[0-9a-f]{6}$/i.test(s.backgroundColor)) node.style.backgroundColor = s.backgroundColor;
    if (['left','center','right','justify'].includes(s.textAlign)) node.style.textAlign = s.textAlign;
    if (typeof s.fontFamily === 'string' && /^[\w ,'-]{1,80}$/.test(s.fontFamily)) node.style.fontFamily = s.fontFamily;
    if (Number.isFinite(s.radius)) node.style.borderRadius = `${Math.max(0,Math.min(80,s.radius))}px`;
    if (Number.isFinite(s.opacity)) node.style.opacity = String(Math.max(.15,Math.min(1,s.opacity)));
    if (Number.isFinite(s.zIndex)) { node.style.position ||= 'relative'; node.style.zIndex = String(Math.max(0,Math.min(1000,s.zIndex))); }
  }
  function makeBlock(block) {
    const tag = block.type === 'button' ? 'a' : 'div';
    const el = document.createElement(tag); el.dataset.visualId = block.id; el.dataset.visualBlock = '1'; el.dataset.blockType = block.type;
    el.style.cssText = 'position:absolute;box-sizing:border-box;min-height:28px;max-width:100%;padding:12px;pointer-events:auto;overflow-wrap:anywhere;white-space:pre-wrap;';
    if (block.type === 'image') {
      const img = document.createElement('img'); if (safePath(block.src)) img.src = block.src; img.alt = block.alt || ''; img.style.cssText = 'display:block;width:100%;height:100%;object-fit:cover;border-radius:inherit'; el.append(img); el.style.padding = '0'; el.style.overflow = 'hidden';
    } else if (block.type === 'gallery') {
      el.style.display = 'grid'; el.style.gridTemplateColumns = `repeat(${Math.max(1,Math.min(5,Number(block.columns)||3))},minmax(0,1fr))`; el.style.gap = `${Math.max(0,Math.min(32,Number(block.gap)||8))}px`; el.style.padding = '0';
      (Array.isArray(block.images) ? block.images : []).forEach((item) => { if (!item || !safePath(item.src)) return; const image = document.createElement('img'); image.src = item.src; image.alt = item.alt || ''; image.style.cssText = 'display:block;width:100%;height:100%;min-height:70px;object-fit:cover;border-radius:inherit'; el.append(image); });
    } else {
      el.textContent = block.text || (block.type === 'section' ? 'Section text' : 'Your text here');
      if (block.type === 'button') { el.href = safeLink(block.href || '') ? block.href : '#'; el.style.textDecoration = 'none'; el.style.display = 'inline-block'; }
      if (block.type === 'section') el.style.minHeight = '120px';
    }
    applyStyles(el, block.style || {}, true);
    const line = /^block-(v?)line-/.exec(block.id);
    if (line) { el.textContent = ''; el.style.padding = '0'; el.style.minHeight = '0'; if (line[1]) el.style.width = '2px'; else el.style.height = '2px'; }
    el.style.zIndex = String(Number(block.style?.zIndex) || 2); return el;
  }
  function addCustomPageLinks(layout) {
    const pages = layout?.pages || {};
    const custom = Object.entries(pages).filter(([path]) => /^\/pages\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(path)).sort(([a],[b]) => a.localeCompare(b));
    const active = new Set(custom.map(([path]) => path));
    document.querySelectorAll('a[data-visual-custom-nav]').forEach(a => { if (!active.has(a.getAttribute('href'))) { const i=allNodes.indexOf(a); if(i>=0)allNodes.splice(i,1); a.remove(); } });
    for (const [path, page] of custom) {
      document.querySelectorAll('header nav').forEach(nav => {
        if (Array.from(nav.querySelectorAll('a')).some(a => a.getAttribute('href') === path)) return;
        const a=document.createElement('a'); a.href=path; a.textContent=page.title||path.split('/').filter(Boolean).at(-1); a.dataset.visualId=`visual-page-${path.split('/')[2]}`; a.dataset.visualCustomNav='1'; nav.append(a); allNodes.push(a);
      });
    }
  }
  function currentPage() {
    const requested = new URLSearchParams(location.search).get('visualPage');
    if (requested) { const normalized = requested.endsWith('/') ? requested : `${requested}/`; if (['/','/about/','/services/','/contact/','/thanks/','/services/on-location/','/services/studio/','/services/newborn/','/services/milestone/'].includes(normalized) || /^\/pages\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(normalized)) return normalized; }
    return location.pathname.replace(/index\.html$/, '').replace(/\/{2,}/g, '/') || '/';
  }
  function apply(layout) {
    if (!layout || typeof layout !== 'object') return;
    const page = currentPage();
    addCustomPageLinks(layout);
    const config = layout.pages ? (layout.pages[page] || {}) : (layout[page] || layout[page.endsWith('/') ? page : `${page}/`] || {});
    const theme = layout.theme || {};
    if (/^#[0-9a-f]{6}$/i.test(theme.backgroundColor || '')) document.body.style.backgroundColor = theme.backgroundColor;
    if (/^#[0-9a-f]{6}$/i.test(theme.textColor || '')) document.body.style.color = theme.textColor;
    if (typeof theme.fontFamily === 'string' && /^[\w ,'-]{1,80}$/.test(theme.fontFamily)) document.body.style.fontFamily = theme.fontFamily;
    if (theme.textColor || theme.fontFamily) document.body.querySelectorAll('*').forEach(node => { if (/^#[0-9a-f]{6}$/i.test(theme.textColor || '')) node.style.color = theme.textColor; if (typeof theme.fontFamily === 'string' && /^[\w ,'-]{1,80}$/.test(theme.fontFamily)) node.style.fontFamily = theme.fontFamily; });
    for (const [id, edit] of Object.entries(config.items || config)) {
      if (id === 'blocks' || id === 'title' || id === 'items') continue;
      applyItem(allNodes.find((item) => item.dataset.visualId === id), edit);
    }
    const main = document.querySelector('main');
    if (!main) return;
    if (!overlay) { main.dataset.visualBaseHeight = String(Math.max(main.scrollHeight, main.getBoundingClientRect().height)); main.style.position ||= 'relative'; overlay = document.createElement('div'); overlay.id = 'shifra-visual-blocks'; overlay.style.cssText = 'position:absolute;inset:0 0 auto;width:100%;min-height:100%;pointer-events:none;z-index:4;'; main.append(overlay); }
    overlay.replaceChildren();
    const blocks = Array.isArray(config.blocks) ? config.blocks.filter(block => block && !block.deleted && /^block-[a-z0-9-]{4,48}$/.test(block.id)) : [];
    blocks.forEach((block) => overlay.append(makeBlock(block)));
    const baseHeight = Number(main.dataset.visualBaseHeight) || main.scrollHeight;
    const contentHeight = blocks.reduce((max, block) => Math.max(max, (Number(block.style?.y)||0)+(Number(block.style?.height)||80)+24), baseHeight);
    overlay.style.height = `${contentHeight}px`; main.style.minHeight = `${contentHeight}px`;
  }
  window.ShifraVisual = { apply, nodes, currentPage };
  let embeddedEditor = false;
  try { embeddedEditor = window.parent !== window && window.parent.__SHIFRA_VISUAL_EDITOR__ === true; } catch (_) {}
  if (embeddedEditor) return;
  if (document.querySelector('script[src*="site-content.js"]') && !window.shifraContentReady) await Promise.race([new Promise((resolve) => document.addEventListener('shifra:content-ready', resolve, { once: true })), new Promise((resolve) => setTimeout(resolve, 1400))]);
  try { const response = await fetch(`/content/visual-layout.json?v=${Date.now()}`, { cache: 'no-store' }); if (response.ok) apply(await response.json()); } catch (_) { /* Hand-authored site stays visible if layout loading fails. */ }
})();
