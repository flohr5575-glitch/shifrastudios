/* Loads public, editable copy from content/site.json. All text is inserted as text, never HTML. */
(async function loadSiteContent() {
  const safeImagePath = (value) => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (/^\/images\/[\w\s.()/-]+\.(?:jpe?g|png|webp|gif)$/i.test(trimmed)) return trimmed;
    if (/^https:\/\/[\w.-]+(?:\/[\w\s./%()-]*)?\.(?:jpe?g|png|webp|gif)(?:\?.*)?$/i.test(trimmed)) return trimmed;
    return null;
  };
  const get = (object, key) => key.split('.').reduce((value, part) => value && value[part], object);
  try {
    const response = await fetch(`/content/site.json?v=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return;
    const content = await response.json();
    document.querySelectorAll('[data-content]').forEach((element) => {
      const value = get(content, element.dataset.content);
      if (typeof value === 'string') element.textContent = value;
    });
    document.querySelectorAll('[data-content-image]').forEach((element) => {
      const value = safeImagePath(get(content, element.dataset.contentImage));
      if (value) element.setAttribute('src', value);
    });
    document.querySelectorAll('[data-content-email]').forEach((element) => {
      const value = get(content, 'global.email');
      if (typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        element.textContent = value;
        element.setAttribute('href', `mailto:${value}`);
      }
    });
    window.shifraContentReady = true;
    document.dispatchEvent(new Event('shifra:content-ready'));
  } catch (error) {
    // Keep the original HTML visible if the content file cannot be loaded.
    console.warn('Editable site content could not be loaded; using page defaults.', error);
    window.shifraContentReady = true;
    document.dispatchEvent(new Event('shifra:content-ready'));
  }
})();
