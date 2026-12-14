/* The API base is a separate Vercel deployment on api.shifrastudios.com. */
const API_BASE = 'https://api.shifrastudios.com';
const schema = [
  { title: 'Homepage', fields: [
    { key: 'home.heroTitle', label: 'Main headline' },
    { key: 'home.heroSubtitle', label: 'Headline subtitle' },
    { key: 'home.aboutTitle', label: 'Studio intro heading' },
    { key: 'home.aboutText', label: 'Studio intro text', long: true },
    { key: 'home.aboutImage', label: 'Studio intro image', image: true },
    { key: 'home.onLocationImage', label: 'On-location featured photo', image: true },
    { key: 'home.studioImage', label: 'Studio featured photo', image: true },
    { key: 'home.newbornImage', label: 'Newborn featured photo', image: true },
    { key: 'home.milestoneImage', label: 'Milestone featured photo', image: true },
    { key: 'home.servicesHeading', label: 'Services section heading' },
    { key: 'home.onLocationTitle', label: 'On-location service title' },
    { key: 'home.onLocationText', label: 'On-location service description', long: true },
    { key: 'home.studioTitle', label: 'Studio service title' },
    { key: 'home.studioText', label: 'Studio service description', long: true },
    { key: 'home.newbornTitle', label: 'Newborn service title' },
    { key: 'home.newbornText', label: 'Newborn service description', long: true },
    { key: 'home.milestoneTitle', label: 'Milestone service title' },
    { key: 'home.milestoneText', label: 'Milestone service description', long: true }
  ]},
  { title: 'About page', fields: [
    { key: 'about.studioTitle', label: 'Studio section heading' },
    { key: 'about.studioText', label: 'Studio description', long: true },
    { key: 'about.missionTitle', label: 'Mission heading' },
    { key: 'about.missionText', label: 'Mission statement', long: true }
  ]},
  { title: 'Contact and footer', fields: [
    { key: 'contact.title', label: 'Contact page heading' },
    { key: 'contact.intro', label: 'Contact page introduction', long: true },
    { key: 'contact.bestWay', label: 'Contact prompt' },
    { key: 'global.email', label: 'Email address' },
    { key: 'global.phone', label: 'Phone number' },
    { key: 'global.address', label: 'Business address' },
    { key: 'global.copyright', label: 'Footer copyright line' }
  ]}
];
const $ = (selector) => document.querySelector(selector);
const fieldsHost = $('#fields');
const notice = $('#notice');
let content = null;

function getPath(object, path) { return path.split('.').reduce((value, part) => value?.[part], object); }
function setPath(object, path, value) {
  const parts = path.split('.');
  const last = parts.pop();
  const parent = parts.reduce((value, part) => value[part], object);
  parent[last] = value;
}
function showNotice(message, type = 'success') {
  notice.textContent = message;
  notice.className = `notice ${type}`;
  notice.hidden = false;
}
function hideNotice() { notice.hidden = true; }
function makeField(field) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const label = document.createElement('label');
  label.htmlFor = `field-${field.key.replaceAll('.', '-')}`;
  label.textContent = field.label;
  if (field.image) {
    const note = document.createElement('span'); note.textContent = 'Image path'; label.append(note);
  }
  wrap.append(label);
  const input = document.createElement(field.long ? 'textarea' : 'input');
  input.id = label.htmlFor;
  input.name = field.key;
  input.value = getPath(content, field.key) || '';
  input.autocomplete = 'off';
  if (field.image) {
    input.type = 'text';
    input.placeholder = '/images/example.jpg';
    input.setAttribute('aria-label', `${field.label} path`);
    input.addEventListener('input', () => setPath(content, field.key, input.value.trim()));
    const line = document.createElement('div'); line.className = 'image-row'; line.append(input);
    const uploadLabel = document.createElement('label'); uploadLabel.className = 'upload-label';
    uploadLabel.append(document.createTextNode('Upload photo'));
    const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/jpeg,image/png,image/webp';
    file.addEventListener('change', async () => {
      if (!file.files?.[0]) return;
      try {
        uploadLabel.childNodes[0].textContent = 'Uploading…';
        const uploaded = await uploadImage(file.files[0]);
        input.value = uploaded.path;
        setPath(content, field.key, uploaded.path);
        uploadLabel.childNodes[0].textContent = 'Uploaded';
        showNotice('Photo uploaded. Save changes to publish it on the site.');
      } catch (error) {
        showNotice(error.message || 'Photo upload failed.', 'error');
        uploadLabel.childNodes[0].textContent = 'Upload photo';
      } finally { file.value = ''; }
    });
    uploadLabel.append(file); line.append(uploadLabel); wrap.append(line);
    const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = 'Use an image already in /images, or upload a JPG, PNG, or WebP (up to 3 MB).'; wrap.append(hint);
    return wrap;
  }
  if (field.long) input.maxLength = 1500; else input.maxLength = 200;
  input.addEventListener('input', () => setPath(content, field.key, input.value));
  wrap.append(input);
  return wrap;
}
function renderForm() {
  fieldsHost.replaceChildren();
  for (const group of schema) {
    const section = document.createElement('section'); section.className = 'group';
    const heading = document.createElement('h2'); heading.textContent = group.title; section.append(heading);
    const body = document.createElement('div'); body.className = 'group-body';
    group.fields.forEach((field) => body.append(makeField(field)));
    section.append(body); fieldsHost.append(section);
  }
}
async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include', ...options });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}
async function uploadImage(file) {
  if (file.size > 3 * 1024 * 1024) throw new Error('That image is over 3 MB. Please resize it and try again.');
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) throw new Error('Please choose a JPG, PNG, or WebP image.');
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Could not read that image.')); reader.readAsDataURL(file);
  });
  return api('/api/upload', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name: file.name, mime: file.type, data }) });
}
async function start() {
  const authMessages = { 'not-authorized': 'This GitHub account is not on the site owner’s admin allowlist.', 'state-error': 'Sign-in expired or did not match. Please try again.', 'config-error': 'The GitHub sign-in settings need to be completed by the site owner.', 'denied': 'GitHub sign-in was cancelled.', 'failed': 'GitHub sign-in could not be completed. Please try again.' };
  const authCode = new URLSearchParams(window.location.search).get('auth');
  try {
    const session = await api('/api/session');
    if (!session.authenticated) {
      $('#signed-out').hidden = false;
      if (authMessages[authCode]) showNotice(authMessages[authCode], 'error');
      if (authCode) history.replaceState({}, '', '/admin/');
      return;
    }
    $('#editor').hidden = false;
    const response = await fetch(`/content/site.json?v=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the editable content file.');
    content = await response.json();
    renderForm();
  } catch (error) {
    $('#signed-out').hidden = false;
    showNotice(error.message || 'Could not connect to the secure editor service.', 'error');
  }
}
$('#login').addEventListener('click', () => { window.location.href = `${API_BASE}/api/auth/login`; });
$('#logout').addEventListener('click', async () => {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (_) {}
  window.location.reload();
});
$('#content-form').addEventListener('submit', async (event) => {
  event.preventDefault(); hideNotice();
  const button = $('#save'); button.disabled = true; button.textContent = 'Saving…';
  try {
    await api('/api/content', { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(content) });
    showNotice('Saved. Your GitHub Pages site will update shortly.');
  } catch (error) { showNotice(error.message || 'Could not save changes.', 'error'); }
  finally { button.disabled = false; button.textContent = 'Save changes'; }
});
start();
