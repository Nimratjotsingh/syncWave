import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { defaultContent } from './defaults.mjs';

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#17181b"/><path d="M16 22v20l15.5-10Z" fill="#fbfaf6" stroke="#fbfaf6" stroke-width="4" stroke-linejoin="round"/><path d="M40 22a10 10 0 0 1 0 20" fill="none" stroke="#fbfaf6" stroke-width="3.6" stroke-linecap="round"/></svg>`;

const PORT = Number(process.env.PORT || 4300);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');
const DATA_DIR = join(ROOT, 'data');
const UPLOAD_DIR = join(PUBLIC_DIR, 'uploads');
// Minimal .env support (no dependency): values already in the environment win.
const ENV_FILE = join(ROOT, '.env');
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !line.trim().startsWith('#') && !(match[1] in process.env)) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'syncwave-admin';
const SESSION_HOURS = 12;
// App backend used by the console for users, rooms, reports and analytics.
const APP_API = (process.env.SYNCWAVE_API_URL || `http://127.0.0.1:${process.env.PORT || 4000}/api`).replace(/\/$/, '');
const APP_ADMIN_EMAIL = process.env.SYNCWAVE_ADMIN_EMAIL || 'demo@syncwave.app';
const APP_ADMIN_PASSWORD = process.env.SYNCWAVE_ADMIN_PASSWORD || 'Demo1234';
let appSession = { token: '', expiresAt: 0 };

async function appToken(force = false) {
  if (!force && appSession.token && appSession.expiresAt > Date.now()) return appSession.token;
  const response = await fetch(`${APP_API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: APP_ADMIN_EMAIL, password: APP_ADMIN_PASSWORD }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error?.message || `App login failed (${response.status})`);
  appSession = {
    token: body.data.accessToken,
    expiresAt: Date.now() + Math.max(60, (body.data.expiresIn ?? 900) - 60) * 1000,
  };
  return appSession.token;
}

async function appRequest(path, { method = 'GET', body } = {}) {
  const send = async (token) =>
    fetch(`${APP_API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  let response = await send(await appToken());
  if (response.status === 401) response = await send(await appToken(true));
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
}

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(join(DATA_DIR, 'site.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS content (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL);
`);

function loadContent() {
  const row = db.prepare('SELECT json FROM content WHERE id = 1').get();
  if (!row) {
    db.prepare('INSERT INTO content (id, json, updated_at) VALUES (1, ?, ?)').run(
      JSON.stringify(defaultContent),
      new Date().toISOString(),
    );
    return structuredClone(defaultContent);
  }
  try {
    return { ...structuredClone(defaultContent), ...JSON.parse(row.json) };
  } catch {
    return structuredClone(defaultContent);
  }
}

function saveContent(next) {
  db.prepare('UPDATE content SET json = ?, updated_at = ? WHERE id = 1').run(
    JSON.stringify(next),
    new Date().toISOString(),
  );
}

function logActivity(action, detail) {
  db.prepare('INSERT INTO activity (action, detail, at) VALUES (?, ?, ?)').run(
    action,
    detail,
    new Date().toISOString(),
  );
}

const loginAttempts = new Map();

if (ADMIN_PASSWORD === 'syncwave-admin') {
  console.warn('[syncwave-site] ADMIN_PASSWORD is not set; using the development password "syncwave-admin".');
}

/* ------------------------------------------------------------------ helpers */

const esc = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const hash = (value) => createHash('sha256').update(value).digest();
const passwordMatches = (candidate) => timingSafeEqual(hash(String(candidate)), hash(ADMIN_PASSWORD));

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index > -1) out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

function session(req) {
  const token = parseCookies(req).sw_admin;
  if (!token) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!row || row.expires_at < Date.now()) {
    if (row) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return row;
}

function requireAdmin(req, res) {
  if (session(req)) return true;
  sendJson(res, 401, { error: 'Sign in to continue.' });
  return false;
}

/** Cookie auth plus a custom header, which cross-site form posts cannot set. */
function requireMutation(req, res) {
  if (!session(req)) {
    sendJson(res, 401, { error: 'Sign in to continue.' });
    return false;
  }
  if (req.headers['x-sw-admin'] !== '1') {
    sendJson(res, 403, { error: 'Missing request header.' });
    return false;
  }
  return true;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readBody(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function serveFile(res, path) {
  const file = safeFile(path);
  if (!file) return false;
  res.writeHead(200, {
    'content-type': file.type,
    'cache-control': path.includes('/uploads/')
      ? 'public, max-age=3600'
      : path === '/admin.js' || path === '/admin.css'
        ? 'no-store'
        : 'public, max-age=300',
  });
  res.end(file.body);
  return true;
}

function safeFile(path) {
  const rel = normalize(path).replace(/^([/\\])+/, '');
  const full = join(PUBLIC_DIR, rel);
  if (!full.startsWith(PUBLIC_DIR) || !existsSync(full)) return null;
  const types = {
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
  };
  return { body: readFileSync(full), type: types[extname(full).toLowerCase()] || 'application/octet-stream' };
}

/* ------------------------------------------------------------------ landing */

function renderLanding(content) {
  const s = content.settings;
  const nav = content.nav.links
    .map((link) => `<a href="${esc(link.href)}">${esc(link.label)}</a>`)
    .join('');
  const chips = content.hero.chips.map((chip) => `<span class="chip">${esc(chip)}</span>`).join('');
  const floatCards = content.hero.floatingCards
    .map(
      (card, index) => `
      <div class="float-card float-${index + 1}">
        <span>${esc(card.title)}</span>
        <strong>${esc(card.value)}</strong>
        <small>${esc(card.note)}</small>
      </div>`,
    )
    .join('');
  const stats = content.stats
    .map(
      (stat) => `
      <div class="stat">
        <strong>${esc(stat.value)}</strong>
        <span>${esc(stat.label)}</span>
        <small>${esc(stat.note)}</small>
      </div>`,
    )
    .join('');
  const features = content.features.items
    .map(
      (item, index) => `
      <article class="feature card tilt reveal" style="--i:${index}">
        <span class="feature-icon">${esc(item.icon)}</span>
        <h3>${esc(item.title)}</h3>
        <p>${esc(item.text)}</p>
      </article>`,
    )
    .join('');
  const glimpses = content.glimpses.items
    .map(
      (item, index) => `
      <figure class="glimpse reveal" style="--i:${index}">
        <div class="phone tilt">
          <div class="phone-notch"></div>
          <img src="${esc(item.image)}" alt="${esc(item.title)}" loading="lazy" />
        </div>
        <figcaption>
          <span class="tag">${esc(item.tag)}</span>
          <h3>${esc(item.title)}</h3>
          <p>${esc(item.caption)}</p>
        </figcaption>
      </figure>`,
    )
    .join('');
  const steps = content.steps.items
    .map(
      (item) => `
      <li class="step reveal">
        <span class="step-number">${esc(item.step)}</span>
        <h3>${esc(item.title)}</h3>
        <p>${esc(item.text)}</p>
      </li>`,
    )
    .join('');
  const specs = content.specs.items
    .map(
      (item) => `
      <div class="spec-row reveal">
        <span class="spec-label">${esc(item.label)}</span>
        <span class="spec-value">${esc(item.value)}</span>
        <span class="spec-detail">${esc(item.detail)}</span>
      </div>`,
    )
    .join('');
  const faq = content.faq.items
    .map(
      (item) => `
      <details class="faq-item">
        <summary>${esc(item.q)}</summary>
        <p>${esc(item.a)}</p>
      </details>`,
    )
    .join('');
  const footerLinks = content.footer.links
    .map((link) => `<a href="${esc(link.href)}">${esc(link.label)}</a>`)
    .join('');
  const credit = content.footer.creditHref
    ? `<a class="credit" href="${esc(content.footer.creditHref)}">${esc(content.footer.credit)}</a>`
    : `<span class="credit">${esc(content.footer.credit)}</span>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(s.siteTitle)}</title>
<meta name="description" content="${esc(s.metaDescription)}" />
<meta name="theme-color" content="#fbfaf6" />
<meta property="og:title" content="${esc(s.siteTitle)}" />
<meta property="og:description" content="${esc(s.metaDescription)}" />
<meta property="og:image" content="${esc(content.hero.image)}" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/styles.css?v=4" />
</head>
<body style="--accent:${esc(s.accent)};--accent-2:${esc(s.accent2)}">
<header class="nav" id="nav">
  <a class="brand" href="/">
    <img class="brand-mark" src="/logo.svg" alt="" width="32" height="32" />
    <span>${esc(content.brand.name)}</span>
  </a>
  <nav class="nav-links" aria-label="Main">${nav}</nav>
  <a class="btn btn-ghost nav-cta" href="${esc(content.nav.cta.href)}">${esc(content.nav.cta.label)}</a>
</header>

<main>
  <section class="hero">
    <div class="hero-copy">
      <span class="eyebrow reveal">${esc(content.hero.eyebrow)}</span>
      <h1 class="reveal">
        ${esc(content.hero.title)}<br />
        <span class="gradient-text">${esc(content.hero.highlight)}</span>
      </h1>
      <p class="hero-sub reveal">${esc(content.hero.subtitle)}</p>
      <div class="hero-actions reveal">
        <a class="btn btn-primary" href="${esc(content.hero.primaryCta.href)}">${esc(content.hero.primaryCta.label)}<span>→</span></a>
        <a class="btn btn-ghost" href="${esc(content.hero.secondaryCta.href)}">${esc(content.hero.secondaryCta.label)}</a>
      </div>
      <div class="chips reveal">${chips}</div>
    </div>
    <div class="hero-visual reveal">
      <div class="hero-glow" aria-hidden="true"></div>
      <div class="hero-frame tilt">
        <img src="${esc(content.hero.image)}" alt="${esc(content.brand.name)} app preview" />
        <div class="hero-shine" aria-hidden="true"></div>
      </div>
      ${floatCards}
    </div>
  </section>

  <section class="stats-strip">
    <div class="stats">${stats}</div>
  </section>

  <section class="section" id="features">
    <div class="section-head reveal">
      <span class="eyebrow">The product</span>
      <h2>${esc(content.features.title)}</h2>
      <p>${esc(content.features.subtitle)}</p>
    </div>
    <div class="feature-grid">${features}</div>
  </section>

  <section class="section" id="glimpses">
    <div class="section-head reveal">
      <span class="eyebrow">Glimpses</span>
      <h2>${esc(content.glimpses.title)}</h2>
      <p>${esc(content.glimpses.subtitle)}</p>
    </div>
    <div class="glimpses">${glimpses}</div>
  </section>

  <section class="section section-tight" id="how">
    <div class="section-head reveal">
      <span class="eyebrow">How it works</span>
      <h2>${esc(content.steps.title)}</h2>
      <p>${esc(content.steps.subtitle)}</p>
    </div>
    <ol class="steps">${steps}</ol>
  </section>

  <section class="section" id="specs">
    <div class="section-head reveal">
      <span class="eyebrow">Specifications</span>
      <h2>${esc(content.specs.title)}</h2>
      <p>${esc(content.specs.subtitle)}</p>
    </div>
    <div class="spec-table">${specs}</div>
  </section>

  <section class="section section-tight" id="faq">
    <div class="section-head reveal">
      <span class="eyebrow">FAQ</span>
      <h2>${esc(content.faq.title)}</h2>
    </div>
    <div class="faq">${faq}</div>
    <div class="contact-card reveal" id="contact">
      <div>
        <h3>Talk to the maker</h3>
        <p>Feature ideas, bugs or just want to say the sync held up? Send a note.</p>
      </div>
      <form class="contact-form" id="contact-form">
        <input name="name" placeholder="Your name" required maxlength="80" />
        <input name="email" type="email" placeholder="Email" required maxlength="160" />
        <textarea name="message" placeholder="Message" rows="3" required maxlength="2000"></textarea>
        <button class="btn btn-primary" type="submit">Send</button>
        <p class="form-note" id="contact-note" role="status"></p>
      </form>
    </div>
  </section>

  <section class="download reveal" id="download">
    <div class="download-inner">
      <span class="eyebrow">Ready when you are</span>
      <h2>${esc(content.download.title)}</h2>
      <p>${esc(content.download.subtitle)}</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="${esc(content.download.primaryCta.href)}">${esc(content.download.primaryCta.label)}<span>→</span></a>
        <a class="btn btn-ghost" href="${esc(content.download.secondaryCta.href)}">${esc(content.download.secondaryCta.label)}</a>
      </div>
      <small>${esc(content.download.note)}</small>
    </div>
  </section>
</main>

<footer class="footer">
  <div class="footer-main">
    <div>
      <a class="brand" href="/">
        <img class="brand-mark" src="/logo.svg" alt="" width="32" height="32" />
        <span>${esc(content.brand.name)}</span>
      </a>
      <p>${esc(content.footer.blurb)}</p>
    </div>
    <nav class="footer-links" aria-label="Footer">${footerLinks}</nav>
  </div>
  <div class="footer-bottom">
    <span>© <span id="year"></span> ${esc(content.brand.name)}</span>
    ${credit}
  </div>
</footer>

<script src="/app.js" defer></script>
</body>
</html>`;
}

function renderMaintenance(content) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(content.brand.name)}</title><link rel="stylesheet" href="/styles.css?v=4" /></head>
<body style="--accent:${esc(content.settings.accent)};--accent-2:${esc(content.settings.accent2)}">
<div class="maintenance"><img class="brand-mark big" src="/logo.svg" alt="" width="60" height="60" />
<h1>${esc(content.brand.name)}</h1><p>${esc(content.settings.maintenanceMessage)}</p></div>
</body></html>`;
}

/* ------------------------------------------------------------ email links */

/** Shared shell for /verify-email, /reset-password and /forgot-password. */
function renderAuthPage(content, page) {
  const s = content.settings;
  const forms = {
    verify: `
      <div class="auth-status" id="auth-status" data-tone="wait" role="status" hidden></div>
      <form class="auth-form" id="auth-form">
        <label>Email<input type="email" name="email" required autocomplete="email" placeholder="you@example.com" /></label>
        <label>6-digit code<input inputmode="numeric" name="code" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" placeholder="123456" /></label>
        <button class="btn btn-primary" type="submit">Verify email</button>
      </form>
      <p class="auth-note" id="auth-note" role="status"></p>
      <div class="auth-actions" id="auth-actions" hidden>
        <a class="btn btn-primary" href="/">Back to ${esc(content.brand.name)}<span>→</span></a>
      </div>`,
    reset: `
      <div class="auth-status" id="auth-status" data-tone="wait" hidden></div>
      <form class="auth-form" id="auth-form" hidden>
        <label>New password<input type="password" name="password" minlength="8" required autocomplete="new-password" /></label>
        <label>Confirm new password<input type="password" name="confirm" minlength="8" required autocomplete="new-password" /></label>
        <button class="btn btn-primary" type="submit">Save new password</button>
      </form>
      <p class="auth-note" id="auth-note" role="status"></p>`,
    forgot: `
      <div class="auth-status" id="auth-status" data-tone="wait" hidden></div>
      <form class="auth-form" id="auth-form">
        <label>Email<input type="email" name="email" required autocomplete="email" placeholder="you@example.com" /></label>
        <button class="btn btn-primary" type="submit">Send reset link</button>
      </form>
      <p class="auth-note" id="auth-note" role="status"></p>`,
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(page.title)} · ${esc(s.siteTitle)}</title>
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#fbfaf6" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/styles.css?v=4" />
</head>
<body style="--accent:${esc(s.accent)};--accent-2:${esc(s.accent2)}" class="auth-body">
<header class="nav auth-nav">
  <a class="brand" href="/">
    <img class="brand-mark" src="/logo.svg" alt="" width="32" height="32" />
    <span>${esc(content.brand.name)}</span>
  </a>
</header>

<main class="auth-page">
  <section class="auth-card" data-auth-mode="${esc(page.mode)}">
    <span class="eyebrow">${esc(page.eyebrow)}</span>
    <h1>${esc(page.title)}</h1>
    <p class="auth-sub">${esc(page.subtitle)}</p>
    ${forms[page.mode]}
    <p class="auth-foot">Need help? Write to <a href="mailto:${esc(content.settings.contactEmail)}">${esc(content.settings.contactEmail)}</a></p>
  </section>
</main>

<script src="/auth.js" defer></script>
</body>
</html>`;
}

const AUTH_PAGES = {
  '/verify-email': {
    mode: 'verify',
    eyebrow: 'Email check',
    title: 'Verify your email',
    subtitle: 'Enter the 6-digit code we mailed you to unlock rooms, friends and chat in the app.',
  },
  '/reset-password': {
    mode: 'reset',
    eyebrow: 'Account recovery',
    title: 'Choose a new password',
    subtitle: 'Use at least 8 characters. This link works once and expires after one hour.',
  },
  '/forgot-password': {
    mode: 'forgot',
    eyebrow: 'Account recovery',
    title: 'Forgot your password?',
    subtitle: 'Enter the email you use for SyncWave. We will send you a reset link.',
  },
};

/* -------------------------------------------------------------------- admin */

function renderAdminShell(content) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Admin · ${esc(content.brand.name)}</title>
<meta name="robots" content="noindex" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/admin.css?v=5" />
</head>
<body>
<div id="login" class="login" hidden>
  <form class="login-card" id="login-form">
    <img class="login-mark" src="/logo.svg" alt="" width="52" height="52" />
    <h1>${esc(content.brand.name)} admin</h1>
    <p>Sign in to manage the site.</p>
    <label>Password<input type="password" name="password" autocomplete="current-password" required /></label>
    <button class="btn" type="submit">Sign in</button>
    <p class="login-error" id="login-error" role="alert"></p>
  </form>
</div>

<div id="panel" class="shell" hidden>
  <aside class="sidebar">
    <a class="brand" href="/" target="_blank" rel="noopener">
      <img class="brand-mark" src="/logo.svg" alt="" width="32" height="32" />
      <span>${esc(content.brand.name)}</span>
    </a>
    <nav id="admin-nav"></nav>
    <div class="sidebar-foot">
      <a href="/" target="_blank" rel="noopener">View site ↗</a>
      <button id="logout" type="button">Sign out</button>
    </div>
  </aside>
  <main class="workspace">
    <header class="workspace-head">
      <div>
        <h1 id="page-title">Dashboard</h1>
        <p id="page-sub">Everything on the public site, editable.</p>
      </div>
      <div class="workspace-actions">
        <span class="dirty" id="dirty" hidden>Unsaved changes</span>
        <button class="btn ghost" id="export" type="button">Export JSON</button>
        <button class="btn" id="save" type="button">Save changes</button>
      </div>
    </header>
    <div id="view" class="view"></div>
  </main>
</div>

<div id="toast" class="toast" role="status"></div>
<script src="/admin.js?v=4" defer></script>
</body>
</html>`;
}

/* ------------------------------------------------------------------- server */

/** Raw HTTP handler. Exported so the API server can mount the website. */
async function handleSiteRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const path = decodeURIComponent(url.pathname);

  try {
    if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
      const content = loadContent();
      if (content.settings.maintenance && !session(req)) {
        res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(renderMaintenance(content));
      }
      db.prepare('INSERT INTO visits (path, at) VALUES (?, ?)').run('/', new Date().toISOString());
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(renderLanding(content));
    }

    if (req.method === 'GET' && AUTH_PAGES[path]) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(renderAuthPage(loadContent(), AUTH_PAGES[path]));
    }

    if (req.method === 'GET' && path === '/admin') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(renderAdminShell(loadContent()));
    }

    if (req.method === 'GET' && path === '/favicon.svg') {
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' });
      return res.end(LOGO_SVG);
    }

    if (req.method === 'GET' && path === '/api/content') {
      return sendJson(res, 200, loadContent());
    }

    /* App console: authenticated proxy to the SyncWave backend. */
    const consoleMatch = path.match(/^\/api\/console\/(.+)$/);
    if (consoleMatch) {
      if (!session(req)) return sendJson(res, 401, { error: 'Sign in to continue.' });
      if (req.method !== 'GET' && req.headers['x-sw-admin'] !== '1') {
        return sendJson(res, 403, { error: 'Missing request header.' });
      }
      const target = consoleMatch[1];
      const allowed = /^(overview|users|users\/[a-f0-9]{24}|rooms|rooms\/[a-f0-9]{24}\/end|reports|reports\/[a-f0-9]{24}|audit)$/;
      if (!allowed.test(target)) return sendJson(res, 404, { error: 'Unknown console endpoint.' });
      const method = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? req.method : 'GET';
      let body;
      if (method !== 'GET') {
        body = JSON.parse((await readBody(req, 20_000)).toString() || '{}');
      }
      try {
        const result = await appRequest(`/admin/${target}${url.search}`, { method, body });
        res.writeHead(result.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify(result.json));
      } catch (error) {
        sendJson(res, 502, {
          error: 'The SyncWave app API is unreachable. Start the backend and try again.',
          detail: error.message,
        });
      }
      return;
    }

    if (req.method === 'POST' && path === '/api/contact') {
      const body = JSON.parse((await readBody(req, 32_000)).toString() || '{}');
      const name = String(body.name || '').trim().slice(0, 80);
      const email = String(body.email || '').trim().slice(0, 160);
      const message = String(body.message || '').trim().slice(0, 2000);
      if (!name || !message || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Please add your name, a valid email and a message.' });
      }
      const recent = db
        .prepare("SELECT COUNT(*) AS n FROM messages WHERE email = ? AND created_at > datetime('now', '-1 minute')")
        .get(email);
      if (recent.n > 0) return sendJson(res, 429, { error: 'Please wait a minute before sending again.' });
      db.prepare('INSERT INTO messages (name, email, body, created_at) VALUES (?, ?, ?, ?)').run(
        name,
        email,
        message,
        new Date().toISOString(),
      );
      logActivity('contact', `Message from ${email}`);
      return sendJson(res, 201, { ok: true });
    }

    if (req.method === 'POST' && path === '/api/admin/login') {
      const ip = req.socket.remoteAddress || 'unknown';
      const attempt = loginAttempts.get(ip);
      if (attempt && attempt.blockedUntil > Date.now()) {
        return sendJson(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      }
      const body = JSON.parse((await readBody(req, 4_000)).toString() || '{}');
      if (!passwordMatches(body.password || '')) {
        const count = (attempt?.count || 0) + 1;
        loginAttempts.set(ip, {
          count,
          blockedUntil: count >= 5 ? Date.now() + 60_000 : 0,
        });
        logActivity('login-failed', ip);
        return sendJson(res, 401, { error: 'That password is not correct.' });
      }
      loginAttempts.delete(ip);
      const token = randomBytes(32).toString('hex');
      const now = Date.now();
      db.prepare('INSERT INTO sessions (token, created_at, expires_at) VALUES (?, ?, ?)').run(
        token,
        now,
        now + SESSION_HOURS * 3600_000,
      );
      res.setHeader(
        'set-cookie',
        `sw_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}`,
      );
      logActivity('login', 'Admin signed in');
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && path === '/api/admin/logout') {
      const token = parseCookies(req).sw_admin;
      if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      res.setHeader('set-cookie', 'sw_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && path === '/api/admin/session') {
      return sendJson(res, 200, { authenticated: Boolean(session(req)) });
    }

    if (req.method === 'GET' && path === '/api/admin/content') {
      if (!requireAdmin(req, res)) return;
      return sendJson(res, 200, loadContent());
    }

    if (req.method === 'PUT' && path === '/api/admin/content') {
      if (!requireMutation(req, res)) return;
      const body = JSON.parse((await readBody(req, 500_000)).toString() || '{}');
      const current = loadContent();
      const next = {};
      for (const key of Object.keys(defaultContent)) {
        next[key] = body[key] === undefined ? current[key] : body[key];
      }
      if (!next.settings || !next.brand || !next.hero) {
        return sendJson(res, 400, { error: 'Required sections are missing.' });
      }
      saveContent(next);
      logActivity('save', 'Site content updated');
      return sendJson(res, 200, { ok: true, content: next });
    }

    if (req.method === 'GET' && path === '/api/admin/stats') {
      if (!requireAdmin(req, res)) return;
      const totalVisits = db.prepare('SELECT COUNT(*) AS n FROM visits').get().n;
      const today = db
        .prepare("SELECT COUNT(*) AS n FROM visits WHERE at > datetime('now', 'start of day')")
        .get().n;
      const unread = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0').get().n;
      const messages = db.prepare('SELECT COUNT(*) AS n FROM messages').get().n;
      const updated = db.prepare('SELECT updated_at FROM content WHERE id = 1').get()?.updated_at;
      return sendJson(res, 200, { totalVisits, today, unread, messages, updated });
    }

    if (req.method === 'GET' && path === '/api/admin/activity') {
      if (!requireAdmin(req, res)) return;
      return sendJson(
        res,
        200,
        db.prepare('SELECT * FROM activity ORDER BY id DESC LIMIT 25').all(),
      );
    }

    if (req.method === 'GET' && path === '/api/admin/messages') {
      if (!requireAdmin(req, res)) return;
      return sendJson(
        res,
        200,
        db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 200').all(),
      );
    }

    const messageMatch = path.match(/^\/api\/admin\/messages\/(\d+)$/);
    if (messageMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!requireMutation(req, res)) return;
      const id = Number(messageMatch[1]);
      if (req.method === 'DELETE') {
        db.prepare('DELETE FROM messages WHERE id = ?').run(id);
        logActivity('message-delete', `Message #${id}`);
        return sendJson(res, 200, { ok: true });
      }
      db.prepare('UPDATE messages SET is_read = 1 WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && path === '/api/admin/export') {
      if (!requireAdmin(req, res)) return;
      const body = JSON.stringify(loadContent(), null, 2);
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-disposition': 'attachment; filename="syncwave-content.json"',
        'cache-control': 'no-store',
      });
      return res.end(body);
    }

    if (req.method === 'POST' && path === '/api/admin/upload') {
      if (!requireMutation(req, res)) return;
      const raw = await readBody(req, 6_000_000);
      const type = req.headers['content-type'] || '';
      const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(type);
      if (!boundary) return sendJson(res, 400, { error: 'Expected a file upload.' });
      const marker = Buffer.from(`--${boundary[1] || boundary[2]}`);
      const parts = [];
      let start = raw.indexOf(marker);
      while (start > -1) {
        const next = raw.indexOf(marker, start + marker.length);
        if (next === -1) break;
        parts.push(raw.subarray(start + marker.length + 2, next - 2));
        start = next;
      }
      const part = parts.find((chunk) => chunk.includes(Buffer.from('name="file"')));
      if (!part) return sendJson(res, 400, { error: 'No file in the upload.' });
      const headerEnd = part.indexOf('\r\n\r\n');
      const header = part.subarray(0, headerEnd).toString();
      const mime = /content-type:\s*([^\r\n]+)/i.exec(header)?.[1]?.trim() || '';
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[mime];
      if (!ext) return sendJson(res, 400, { error: 'Only JPEG, PNG, WebP or GIF images are allowed.' });
      const filename = `upload-${Date.now()}-${randomBytes(4).toString('hex')}${ext}`;
      writeFileSync(join(UPLOAD_DIR, filename), part.subarray(headerEnd + 4));
      logActivity('upload', filename);
      return sendJson(res, 201, { url: `/uploads/${filename}` });
    }

    if (req.method === 'GET' && (path.startsWith('/images/') || path.startsWith('/uploads/'))) {
      if (serveFile(res, path)) return;
    }

    if (
      req.method === 'GET' &&
      ['/styles.css', '/app.js', '/auth.js', '/admin.css', '/admin.js', '/logo.svg', '/mark.svg'].includes(path)
    ) {
      if (serveFile(res, path)) return;
    }

    if (req.method === 'GET') {
      const content = loadContent();
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        renderMaintenance({
          ...content,
          settings: { ...content.settings, maintenanceMessage: 'That page does not exist. Head back to the home page.' },
        }),
      );
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (error) {
    console.error('[syncwave-site]', error);
    if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
    else res.end();
  }
}

export { handleSiteRequest };

// Standalone mode: `node server.mjs` still serves the site by itself.
const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const server = http.createServer(handleSiteRequest);
  server.listen(PORT, HOST, () => {
    console.log(`[syncwave-site] http://${HOST}:${PORT}`);
    console.log(`[syncwave-site] admin at http://${HOST}:${PORT}/admin`);
  });
}
