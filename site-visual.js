/* Published visual adjustments for the Shifra Studios visual editor. */
(async function () {
  const selectors = 'main h1,main h2,main h3,main h4,main p,main a,main button,main img,footer h1,footer h2,footer h3,footer p,footer a,footer button,footer img';
  const nodes = Array.from(document.querySelectorAll(selectors));
  nodes.forEach((node, index) => { node.dataset.visualId = `visual-${index}`; });
  function apply(layout) {
    if (!layout || typeof layout !== 'object') return;
    const page = location.pathname.replace(/index\.html$/, '').replace(/\/{2,}/g, '/');
    const edits = layout[page] || layout[page.endsWith('/') ? page : `${page}/`] || {};
    for (const [id, edit] of Object.entries(edits)) {
      const node = nodes.find((item) => item.dataset.visualId === id);
      if (!node || !edit || typeof edit !== 'object') continue;
      if (typeof edit.text === 'string' && node.children.length === 0) node.textContent = edit.text;
      if (node.tagName === 'IMG' && typeof edit.src === 'string' && edit.src) {
        node.src = edit.src;
        const link = node.closest('a.lightbox');
        if (link && edit.fullSrc) link.href = edit.fullSrc;
        else if (link && edit.src) link.href = edit.src.replace(/-small(?=\.[^.]+$)/i, '');
        if (typeof edit.alt === 'string') node.alt = edit.alt;
      }
      const s = edit.style || {};
      const dx = Number.isFinite(s.dx) ? Math.max(-2000, Math.min(2000, s.dx)) : 0;
      const dy = Number.isFinite(s.dy) ? Math.max(-3000, Math.min(3000, s.dy)) : 0;
      node.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
      if (Number.isFinite(s.width)) node.style.width = `${Math.max(20, Math.min(1800, s.width))}px`;
      if (Number.isFinite(s.height)) node.style.height = `${Math.max(16, Math.min(1800, s.height))}px`;
      if (Number.isFinite(s.fontSize)) node.style.fontSize = `${Math.max(8, Math.min(120, s.fontSize))}px`;
      if (typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color)) node.style.color = s.color;
      if (typeof s.backgroundColor === 'string' && /^#[0-9a-f]{6}$/i.test(s.backgroundColor)) node.style.backgroundColor = s.backgroundColor;
      if (['left', 'center', 'right', 'justify'].includes(s.textAlign)) node.style.textAlign = s.textAlign;
    }
  }
  window.ShifraVisual = { apply, nodes };
  if (!window.shifraContentReady) await Promise.race([
    new Promise((resolve) => document.addEventListener('shifra:content-ready', resolve, { once: true })),
    new Promise((resolve) => setTimeout(resolve, 1400))
  ]);
  try {
    const response = await fetch(`/content/visual-layout.json?v=${Date.now()}`, { cache: 'no-store' });
    if (response.ok) apply(await response.json());
  } catch (_) { /* Default hand-authored page presentation stays in place. */ }
})();
