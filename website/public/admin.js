/* SyncWave admin: auth, generic content editor, inbox and activity. */
(() => {
  const state = {
    content: null,
    section: 'dashboard',
    dirty: false,
    usersQuery: { page: 1, q: '' },
    roomsQuery: { page: 1, status: 'live', q: '' },
    reportsStatus: 'open',
  };
  const $ = (selector) => document.querySelector(selector);

  const SECTIONS = [
    { id: 'dashboard', label: 'Dashboard', group: 'Overview' },
    { id: 'users', label: 'Users', group: 'App' },
    { id: 'rooms', label: 'Rooms', group: 'App' },
    { id: 'reports', label: 'Reports', group: 'App' },
    { id: 'hero', label: 'Hero', group: 'Content' },
    { id: 'brand', label: 'Brand', group: 'Content' },
    { id: 'nav', label: 'Navigation', group: 'Content' },
    { id: 'stats', label: 'Stats strip', group: 'Content' },
    { id: 'features', label: 'Features', group: 'Content' },
    { id: 'glimpses', label: 'Glimpses', group: 'Content' },
    { id: 'steps', label: 'How it works', group: 'Content' },
    { id: 'specs', label: 'Specs', group: 'Content' },
    { id: 'faq', label: 'FAQ', group: 'Content' },
    { id: 'download', label: 'Closing CTA', group: 'Content' },
    { id: 'footer', label: 'Footer & credit', group: 'Content' },
    { id: 'settings', label: 'Site settings', group: 'Manage' },
    { id: 'messages', label: 'Inbox', group: 'Manage' },
    { id: 'activity', label: 'Audit log', group: 'Manage' },
  ];
  const SUBTITLES = {
    dashboard: 'App analytics, users, rooms, content and the site inbox in one place.',
    users: 'Search accounts, promote admins and suspend abuse. Suspension revokes every session.',
    rooms: 'Every watch room, live or ended. Ending a room disconnects its playback for everyone.',
    reports: 'User reports from rooms, with resolution workflow.',
    hero: 'The first screen: headline, copy, calls to action and the visual.',
    brand: 'Name, mark and tagline used across the site.',
    nav: 'Top navigation links and the header button.',
    stats: 'The four headline numbers under the hero.',
    features: 'The feature grid. Add, remove or reorder cards.',
    glimpses: 'App screenshots and captions in the 3D phone frames.',
    steps: 'The "how it works" steps.',
    specs: 'Technical specifications shown in the table.',
    faq: 'Questions and answers.',
    download: 'The closing call to action and build note.',
    footer: 'Footer copy and the credit line (default: Built by Nimratjot Singh).',
    settings: 'SEO, theme colours, contact email and maintenance mode.',
    messages: 'Messages sent through the site contact form.',
    activity: 'Every recorded admin action, newest first.',
  };

  /* ---------------------------------------------------------------- helpers */

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else node.setAttribute(key, value);
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  async function api(url, options = {}) {
    const headers = { 'x-sw-admin': '1', ...(options.headers || {}) };
    if (options.body && !(options.body instanceof FormData)) headers['content-type'] = 'application/json';
    const response = await fetch(url, { ...options, headers });
    if (response.status === 401) {
      showLogin();
      throw new Error('Sign in to continue.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }

  const labelFor = (key) =>
    key
      .replace(/([A-Z])/g, ' $1')
      .replace(/[_-]/g, ' ')
      .replace(/^\w/, (c) => c.toUpperCase());

  function getAt(path) {
    return path.split('.').reduce((node, key) => (node == null ? node : node[key]), state.content);
  }
  function setAt(path, value) {
    const keys = path.split('.');
    let node = state.content;
    for (let index = 0; index < keys.length - 1; index += 1) node = node[keys[index]];
    node[keys[keys.length - 1]] = value;
  }

  function markDirty() {
    state.dirty = true;
    $('#dirty').hidden = false;
  }
  function clearDirty() {
    state.dirty = false;
    $('#dirty').hidden = true;
  }

  let toastTimer = 0;
  function toast(message, isError = false) {
    const node = $('#toast');
    node.textContent = message;
    node.className = `toast show${isError ? ' error' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      node.className = 'toast';
    }, 2600);
  }

  /* ------------------------------------------------------------------ login */

  function showLogin() {
    $('#login').hidden = false;
    $('#panel').hidden = true;
  }
  function showPanel() {
    $('#login').hidden = true;
    $('#panel').hidden = false;
  }

  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = new FormData(event.target).get('password');
    $('#login-error').textContent = '';
    try {
      await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
      await boot();
    } catch (error) {
      $('#login-error').textContent = error.message;
    }
  });

  $('#logout').addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    state.content = null;
    showLogin();
  });

  $('#save').addEventListener('click', async () => {
    try {
      const result = await api('/api/admin/content', {
        method: 'PUT',
        body: JSON.stringify(state.content),
      });
      state.content = result.content;
      clearDirty();
      toast('Saved. The public site is updated.');
    } catch (error) {
      toast(error.message, true);
    }
  });

  $('#export').addEventListener('click', () => {
    window.location.href = '/api/admin/export';
  });

  window.addEventListener('beforeunload', (event) => {
    if (!state.dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });

  /* -------------------------------------------------------------- navigation */

  function buildNav() {
    const nav = $('#admin-nav');
    nav.replaceChildren();
    let group = '';
    for (const section of SECTIONS) {
      if (section.group !== group) {
        group = section.group;
        nav.append(el('span', { class: 'group', text: group }));
      }
      nav.append(
        el('button', {
          type: 'button',
          text: section.label,
          class: state.section === section.id ? 'active' : '',
          onclick: () => {
            state.section = section.id;
            render();
          },
        }),
      );
    }
  }

  function setHeader(title, subtitle) {
    $('#page-title').textContent = title;
    $('#page-sub').textContent = subtitle;
  }

  /* ------------------------------------------------------------------ editor */

  function textControl(key, value, path) {
    const long =
      value.length > 70 ||
      /(text|subtitle|caption|body|detail|note|message|description|blurb|answer|^a$|^q$)/i.test(key);
    const input = long
      ? el('textarea', { rows: '3' })
      : el('input', { type: 'text' });
    input.value = value;
    input.addEventListener('input', () => {
      setAt(path, input.value);
      markDirty();
    });
    return input;
  }

  function imageControl(value, path) {
    const input = el('input', { type: 'text', placeholder: '/images/… or https://…' });
    input.value = value;
    const preview = el('img', { class: 'preview', alt: '', src: value });
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
    const upload = el('button', {
      type: 'button',
      class: 'btn ghost small',
      text: 'Upload',
      onclick: () => file.click(),
    });
    input.addEventListener('input', () => {
      setAt(path, input.value);
      preview.src = input.value;
      markDirty();
    });
    file.addEventListener('change', async () => {
      const chosen = file.files && file.files[0];
      if (!chosen) return;
      const body = new FormData();
      body.append('file', chosen);
      try {
        upload.disabled = true;
        const result = await api('/api/admin/upload', { method: 'POST', body });
        input.value = result.url;
        setAt(path, result.url);
        preview.src = result.url;
        markDirty();
        toast('Image uploaded.');
      } catch (error) {
        toast(error.message, true);
      } finally {
        upload.disabled = false;
        file.value = '';
      }
    });
    return el('div', { class: 'row' }, preview, input, upload, file);
  }

  function fieldControl(key, value, path) {
    if (typeof value === 'boolean') {
      const input = el('input', { type: 'checkbox' });
      input.checked = value;
      input.addEventListener('change', () => {
        setAt(path, input.checked);
        markDirty();
      });
      return el('label', { class: 'check' }, input, labelFor(key));
    }
    if (typeof value === 'number') {
      const input = el('input', { type: 'number', step: 'any' });
      input.value = String(value);
      input.addEventListener('input', () => {
        setAt(path, Number(input.value));
        markDirty();
      });
      return el('div', { class: 'field' }, el('label', { text: labelFor(key) }), input);
    }
    if (/_?(image|thumbnail)$/i.test(key)) {
      return el('div', { class: 'field wide' }, el('label', { text: labelFor(key) }), imageControl(value, path));
    }
    if (/^accent2?$/i.test(key) && /^#[0-9a-f]{6}$/i.test(value)) {
      const input = el('input', { type: 'color' });
      input.value = value;
      const text = el('input', { type: 'text' });
      text.value = value;
      input.addEventListener('input', () => {
        text.value = input.value;
        setAt(path, input.value);
        markDirty();
      });
      text.addEventListener('input', () => {
        input.value = text.value;
        setAt(path, text.value);
        markDirty();
      });
      return el('div', { class: 'field' }, el('label', { text: labelFor(key) }), el('div', { class: 'row' }, input, text));
    }
    return el('div', { class: 'field' }, el('label', { text: labelFor(key) }), textControl(key, String(value), path));
  }

  function objectEditor(object, path) {
    const grid = el('div', { class: 'field-grid' });
    for (const [key, value] of Object.entries(object)) {
      if (value && typeof value === 'object') {
        grid.append(el('div', { class: 'field wide' }, nestedEditor(key, value, `${path}.${key}`)));
      } else {
        grid.append(fieldControl(key, value, `${path}.${key}`));
      }
    }
    return grid;
  }

  function nestedEditor(key, value, path) {
    return el(
      'div',
      { class: 'field wide' },
      el('label', { text: labelFor(key) }),
      Array.isArray(value) ? arrayEditor(value, path, key) : objectEditor(value, path),
    );
  }

  function blankFrom(prototype) {
    if (Array.isArray(prototype)) return [];
    if (prototype && typeof prototype === 'object') {
      const out = {};
      for (const [key, value] of Object.entries(prototype)) {
        if (typeof value === 'string') out[key] = '';
        else if (typeof value === 'number') out[key] = 0;
        else if (typeof value === 'boolean') out[key] = false;
        else out[key] = blankFrom(value);
      }
      return out;
    }
    return '';
  }

  function arrayEditor(array, path, key) {
    const wrap = el('div', { class: 'array' });
    array.forEach((item, index) => {
      const itemPath = `${path}.${index}`;
      const isObject = item && typeof item === 'object';
      const card = el('div', { class: 'array-item' });
      card.append(
        el(
          'div',
          { class: 'array-head' },
          el('strong', { text: `${labelFor(key)} ${index + 1}` }),
          el(
            'div',
            { class: 'array-actions' },
            el('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Move up',
              text: '↑',
              onclick: () => {
                if (index === 0) return;
                const [moved] = array.splice(index, 1);
                array.splice(index - 1, 0, moved);
                markDirty();
                render();
              },
            }),
            el('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Move down',
              text: '↓',
              onclick: () => {
                if (index === array.length - 1) return;
                const [moved] = array.splice(index, 1);
                array.splice(index + 1, 0, moved);
                markDirty();
                render();
              },
            }),
            el('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Remove',
              text: '✕',
              onclick: () => {
                array.splice(index, 1);
                markDirty();
                render();
              },
            }),
          ),
        ),
      );
      if (isObject) card.append(objectEditor(item, itemPath));
      else {
        const input = el('input', { type: 'text' });
        input.value = String(item);
        input.addEventListener('input', () => {
          setAt(itemPath, input.value);
          markDirty();
        });
        card.append(input);
      }
      wrap.append(card);
    });

    wrap.append(
      el('button', {
        type: 'button',
        class: 'btn ghost small add-btn',
        text: `+ Add ${labelFor(key)}`,
        onclick: () => {
          array.push(blankFrom(array[0]));
          markDirty();
          render();
        },
      }),
    );
    return wrap;
  }

  function renderContentSection(id) {
    const value = state.content[id];
    const view = el('section', { class: 'editor-section' });
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      view.append(objectEditor(value, id));
    } else if (Array.isArray(value)) {
      view.append(arrayEditor(value, id, id));
    }
    $('#view').replaceChildren(view);
  }

  /* --------------------------------------------------------------- dashboard */

  function table(headers, rows) {
    return el(
      'table',
      { class: 'data-table' },
      el('thead', {}, el('tr', {}, ...headers.map((header) => el('th', { text: header })))),
      el(
        'tbody',
        {},
        ...rows.map((row) => el('tr', {}, ...row.map((cell) => el('td', {}, cell)))),
      ),
    );
  }

  function badge(text, tone = '') {
    return el('span', { class: `badge ${tone}`.trim(), text });
  }

  function pager(data, go) {
    const previous = el('button', {
      type: 'button',
      class: 'btn ghost small',
      text: '← Previous',
      onclick: () => go(data.page - 1),
    });
    const next = el('button', {
      type: 'button',
      class: 'btn ghost small',
      text: 'Next →',
      onclick: () => go(data.page + 1),
    });
    previous.disabled = data.page <= 1;
    next.disabled = data.page >= data.pages;
    return el('div', { class: 'pager' }, previous, el('span', { class: 'hint', text: `Page ${data.page} / ${data.pages}` }), next);
  }

  const AUDIT_LABELS = {
    'user.role': 'Role change',
    'user.suspend': 'User suspended',
    'user.restore': 'User restored',
    'room.end': 'Room ended',
    'report.update': 'Report updated',
  };
  const auditLabel = (action) => AUDIT_LABELS[action] || String(action).replaceAll('.', ' ');

  /** Site activity plus backend admin actions, merged newest-first. */
  async function loadAudit() {
    const [site, appAudit] = await Promise.all([
      api('/api/admin/activity'),
      api('/api/console/audit').catch(() => ({ data: { items: [] } })),
    ]);
    return [
      ...appAudit.data.items.map((entry) => ({
        action: entry.action,
        detail: entry.detail,
        actor: entry.actor,
        at: entry.at,
      })),
      ...site.map((entry) => ({ action: entry.action, detail: entry.detail, at: entry.at })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at));
  }

  function chart(series) {
    const max = Math.max(1, ...series.rooms, ...series.users);
    const columns = series.days.map((day, index) =>
      el(
        'div',
        { class: 'chart-col', title: `${day}: ${series.rooms[index]} rooms · ${series.users[index]} users` },
        el(
          'div',
          { class: 'chart-bars' },
          el('span', { class: 'bar rooms', style: `height:${Math.max(2, (series.rooms[index] / max) * 100)}%` }),
          el('span', { class: 'bar users', style: `height:${Math.max(2, (series.users[index] / max) * 100)}%` }),
        ),
        el('small', { text: index % 3 === 0 ? day.slice(5) : '' }),
      ),
    );
    return el(
      'div',
      { class: 'chart-wrap' },
      el(
        'div',
        { class: 'chart-legend' },
        el('span', { class: 'dot rooms' }),
        'Rooms',
        el('span', { class: 'dot users' }),
        'Users',
      ),
      el('div', { class: 'chart' }, ...columns),
    );
  }

  function breakdown(rows, total) {
    if (!rows || !rows.length) return el('p', { class: 'empty', text: 'Nothing live right now.' });
    const sum = Math.max(1, total || rows.reduce((count, row) => count + row.count, 0));
    return el(
      'div',
      { class: 'breakdown' },
      ...rows.map((row) =>
        el(
          'div',
          { class: 'breakdown-row' },
          el('span', { text: row.name }),
          el('div', { class: 'track' }, el('span', { style: `width:${Math.max(3, (row.count / sum) * 100)}%` })),
          el('strong', { text: String(row.count) }),
        ),
      ),
    );
  }

  async function renderDashboard() {
    setHeader('Dashboard', SUBTITLES.dashboard);
    const [stats, messages, activity, overview] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/messages'),
      loadAudit(),
      api('/api/console/overview').catch((error) => ({ error: error.message })),
    ]);
    const view = el('div');

    if (overview.error) {
      view.append(
        el(
          'div',
          { class: 'panel notice' },
          el('h2', { text: 'App analytics unavailable' }),
          el('p', { class: 'hint', text: overview.error }),
          el('p', { class: 'hint', text: 'Start the backend on port 4000 and reload this page. Site content management still works.' }),
        ),
      );
    } else {
      const data = overview.data;
      view.append(
        el(
          'div',
          { class: 'kpis' },
          kpi('Users', data.users.total, `${data.users.online} online · ${data.users.activeWeek} active this week`),
          kpi('Rooms created', data.rooms.total, `${data.rooms.live} live · ${data.rooms.createdToday} today`),
          kpi('Messages today', data.messages.today, 'room + direct chat'),
          kpi('Open reports', data.reports.open, 'need review'),
        ),
      );
      view.append(
        el(
          'div',
          { class: 'dash-grid' },
          el('div', { class: 'panel wide-panel' }, el('h2', { text: 'Last 14 days' }), chart(data.series)),
          el('div', { class: 'panel' }, el('h2', { text: 'Live rooms by category' }), breakdown(data.categories, data.rooms.live)),
        ),
      );
      view.append(
        el(
          'div',
          { class: 'dash-grid' },
          el(
            'div',
            { class: 'panel' },
            el('h2', { text: 'Newest users' }),
            data.recentUsers.length
              ? table(
                  ['User', 'Role', 'Joined'],
                  data.recentUsers.map((user) => [
                    el('span', { class: 'cell-main' }, el('strong', { text: user.displayName || user.username }), el('small', { text: `@${user.username}` })),
                    badge(user.role === 'admin' ? 'Admin' : 'User', user.role === 'admin' ? 'accent' : ''),
                    new Date(user.createdAt).toLocaleDateString(),
                  ]),
                )
              : el('p', { class: 'empty', text: 'No users yet.' }),
          ),
          el(
            'div',
            { class: 'panel' },
            el('h2', { text: 'Newest live rooms' }),
            data.recentRooms.length
              ? table(
                  ['Room', 'Owner', 'Members', 'Created'],
                  data.recentRooms.map((room) => [
                    el('span', { class: 'cell-main' }, el('strong', { text: room.name }), el('small', { text: `#${room.roomCode}` })),
                    room.owner?.displayName || room.owner?.username || '—',
                    String(room.members),
                    new Date(room.createdAt).toLocaleDateString(),
                  ]),
                )
              : el('p', { class: 'empty', text: 'No live rooms. Create one in the app.' }),
          ),
        ),
      );
      view.append(
        el(
          'div',
          { class: 'dash-grid' },
          el('div', { class: 'panel' }, el('h2', { text: 'Playback sources' }), breakdown(data.providers, data.rooms.live)),
          el('div', { class: 'panel' }, el('h2', { text: 'Room privacy' }), breakdown(data.privacy, data.rooms.live)),
        ),
      );
    }

    const recent = messages.slice(0, 4);
    view.append(
      el('h2', { class: 'view-heading', text: 'Website' }),
      el(
        'div',
        { class: 'kpis' },
        kpi('Page views', stats.totalVisits, `${stats.today} today`),
        kpi('Inbox', stats.messages, `${stats.unread} unread`),
        kpi('Features', state.content.features.items.length, 'feature cards'),
        kpi('Glimpses', state.content.glimpses.items.length, 'app screens'),
      ),
      el(
        'div',
        { class: 'dash-grid' },
        el(
          'div',
          { class: 'panel' },
          el('h2', { text: 'Latest messages' }),
          recent.length
            ? el(
                'div',
                { class: 'list' },
                ...recent.map((message) =>
                  el(
                    'div',
                    { class: 'list-row' },
                    el('span', { text: `${message.name} · ${message.body.slice(0, 54)}${message.body.length > 54 ? '…' : ''}` }),
                    el('span', { text: message.is_read ? 'read' : 'new' }),
                  ),
                ),
              )
            : el('p', { class: 'empty', text: 'No messages yet. The contact form on the site feeds this inbox.' }),
          el('button', {
            type: 'button',
            class: 'btn ghost small',
            text: 'Open inbox',
            onclick: () => {
              state.section = 'messages';
              render();
            },
          }),
        ),
        el(
          'div',
          { class: 'panel' },
          el('h2', { text: 'Recent activity' }),
          activity.length
            ? el(
                'div',
                { class: 'list' },
                ...activity.slice(0, 8).map((entry) =>
                  el(
                    'div',
                    { class: 'list-row' },
                    el('span', { text: `${auditLabel(entry.action)} — ${entry.detail}${entry.actor ? ` · ${entry.actor}` : ''}` }),
                    el('span', { text: new Date(entry.at).toLocaleString() }),
                  ),
                ),
              )
            : el('p', { class: 'empty', text: 'No activity yet.' }),
        ),
      ),
      el('p', {
        class: 'hint',
        text: `Site content updated: ${stats.updated ? new Date(stats.updated).toLocaleString() : 'never'}. Public pages read directly from this database.`,
      }),
    );
    $('#view').replaceChildren(view);
  }

  /* ---------------------------------------------------------- app management */

  async function toggleSuspend(user) {
    const suspended = !user.suspended;
    if (!confirm(`${suspended ? 'Suspend' : 'Restore'} @${user.username}?${suspended ? ' All their sessions will be revoked.' : ''}`)) return;
    try {
      await api(`/api/console/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ suspended }),
      });
      toast(suspended ? 'User suspended.' : 'User restored.');
      render();
    } catch (error) {
      toast(error.message, true);
    }
  }

  function roleSelect(user) {
    const select = el('select', { class: 'inline-select' }, el('option', { value: 'user', text: 'User' }), el('option', { value: 'admin', text: 'Admin' }));
    select.value = user.role;
    select.disabled = Boolean(user.isSelf);
    if (user.isSelf) return select;
    select.addEventListener('change', async () => {
      try {
        await api(`/api/console/users/${user.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ role: select.value }),
        });
        toast('Role updated.');
        render();
      } catch (error) {
        select.value = user.role;
        toast(error.message, true);
      }
    });
    return select;
  }

  async function renderUsers() {
    setHeader('Users', SUBTITLES.users);
    const query = state.usersQuery;
    const data = (await api(`/api/console/users?page=${query.page}&q=${encodeURIComponent(query.q)}`)).data;
    const search = el('input', { type: 'search', placeholder: 'Search username, name or email' });
    search.value = query.q;
    const form = el('form', { class: 'filter-bar' }, search, el('button', { type: 'submit', class: 'btn ghost small', text: 'Search' }));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.usersQuery = { page: 1, q: search.value.trim() };
      render();
    });
    const view = el('div', { class: 'editor-section' }, form, el('p', { class: 'hint', text: `${data.total} accounts · page ${data.page} of ${data.pages}` }));
    if (!data.items.length) {
      view.append(el('p', { class: 'empty', text: 'No accounts match.' }));
    } else {
      view.append(
        table(
          ['User', 'Email', 'Role', 'Owned / joined', 'Status', 'Joined', 'Actions'],
          data.items.map((user) => [
            el(
              'span',
              { class: 'cell-main' },
              el('strong', { text: user.displayName || user.username }),
              el('small', { text: `@${user.username}${user.online ? ' · online' : ''}` }),
            ),
            user.email,
            roleSelect(user),
            `${user.roomsOwned} / ${user.roomsJoined}`,
            el(
              'span',
              { class: 'badges' },
              user.suspended ? badge('Suspended', 'danger') : badge('Active', 'ok'),
              user.role === 'admin' ? badge('Admin', 'accent') : null,
              user.emailVerified ? badge('Verified', '') : badge('Unverified', 'dim'),
              user.isSelf ? badge('You', 'accent') : null,
            ),
            new Date(user.createdAt).toLocaleDateString(),
            user.isSelf
              ? el('span', { class: 'hint', text: '—' })
              : el('button', {
                  type: 'button',
                  class: `btn small ${user.suspended ? 'ghost' : 'danger'}`,
                  text: user.suspended ? 'Restore' : 'Suspend',
                  onclick: () => toggleSuspend(user),
                }),
          ]),
        ),
      );
      view.append(
        pager(data, (page) => {
          state.usersQuery = { ...state.usersQuery, page };
          render();
        }),
      );
    }
    $('#view').replaceChildren(view);
  }

  async function endRoom(room) {
    if (!confirm(`End “${room.name}”? Playback stops for everyone in the room.`)) return;
    try {
      await api(`/api/console/rooms/${room.id}/end`, { method: 'POST', body: '{}' });
      toast('Room ended.');
      render();
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function renderRooms() {
    setHeader('Rooms', SUBTITLES.rooms);
    const query = state.roomsQuery;
    const data = (await api(`/api/console/rooms?page=${query.page}&status=${query.status}&q=${encodeURIComponent(query.q)}`)).data;
    const search = el('input', { type: 'search', placeholder: 'Search room name or code' });
    search.value = query.q;
    const filter = el('select', { class: 'inline-select' }, el('option', { value: 'live', text: 'Live rooms' }), el('option', { value: 'ended', text: 'Ended rooms' }), el('option', { value: 'all', text: 'All rooms' }));
    filter.value = query.status;
    filter.addEventListener('change', () => {
      state.roomsQuery = { ...state.roomsQuery, page: 1, status: filter.value };
      render();
    });
    const form = el('form', { class: 'filter-bar' }, search, filter, el('button', { type: 'submit', class: 'btn ghost small', text: 'Search' }));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.roomsQuery = { ...state.roomsQuery, page: 1, q: search.value.trim() };
      render();
    });
    const view = el('div', { class: 'editor-section' }, form, el('p', { class: 'hint', text: `${data.total} rooms · page ${data.page} of ${data.pages}` }));
    if (!data.items.length) {
      view.append(el('p', { class: 'empty', text: 'No rooms match this filter.' }));
    } else {
      view.append(
        table(
          ['Room', 'Owner', 'Members', 'Visibility', 'Playing', 'Created', 'Actions'],
          data.items.map((room) => [
            el(
              'span',
              { class: 'cell-main' },
              el('strong', { text: room.name }),
              el('small', { text: `#${room.roomCode} · ${room.category}` }),
            ),
            room.owner?.displayName || room.owner?.username || '—',
            String(room.members),
            badge(room.privacy, room.privacy === 'public' ? 'ok' : 'dim'),
            room.endedAt
              ? badge('Ended', 'dim')
              : el(
                  'span',
                  { class: 'badges' },
                  badge(room.playbackState, room.playbackState === 'playing' ? 'ok' : 'dim'),
                  room.provider ? badge(room.provider, 'accent') : null,
                ),
            new Date(room.createdAt).toLocaleDateString(),
            room.endedAt
              ? '—'
              : el('button', { type: 'button', class: 'btn danger small', text: 'End room', onclick: () => endRoom(room) }),
          ]),
        ),
      );
      view.append(
        pager(data, (page) => {
          state.roomsQuery = { ...state.roomsQuery, page };
          render();
        }),
      );
    }
    $('#view').replaceChildren(view);
  }

  async function setReportStatus(report, status) {
    try {
      await api(`/api/console/reports/${report.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast(`Report ${status}.`);
      render();
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function renderReports() {
    setHeader('Reports', SUBTITLES.reports);
    const filter = el('select', { class: 'inline-select' }, ...['open', 'reviewing', 'resolved', 'dismissed', 'all'].map((status) => el('option', { value: status, text: status[0].toUpperCase() + status.slice(1) })));
    filter.value = state.reportsStatus;
    filter.addEventListener('change', () => {
      state.reportsStatus = filter.value;
      render();
    });
    const reports = (await api(`/api/console/reports?status=${state.reportsStatus}`)).data;
    const view = el('div', { class: 'editor-section' }, el('div', { class: 'filter-bar' }, filter));
    if (!reports.length) {
      view.append(el('p', { class: 'empty', text: 'No reports in this state.' }));
    } else {
      view.append(
        table(
          ['Reason', 'Room', 'Reporter', 'Details', 'Reported', 'Actions'],
          reports.map((report) => [
            badge(report.reason.replaceAll('_', ' '), report.status === 'open' ? 'danger' : 'dim'),
            report.room?.name || '—',
            report.reporter?.displayName || report.reporter?.username || '—',
            report.description || '—',
            new Date(report.createdAt).toLocaleString(),
            el(
              'span',
              { class: 'row-actions' },
              report.status === 'resolved' || report.status === 'dismissed'
                ? badge(report.status, 'dim')
                : el('button', { type: 'button', class: 'btn ghost small', text: 'Resolve', onclick: () => setReportStatus(report, 'resolved') }),
              report.status === 'open' ? el('button', { type: 'button', class: 'btn danger small', text: 'Dismiss', onclick: () => setReportStatus(report, 'dismissed') }) : null,
            ),
          ]),
        ),
      );
    }
    $('#view').replaceChildren(view);
  }

  function kpi(label, value, note) {
    return el('div', { class: 'kpi' }, el('span', { text: label }), el('strong', { text: String(value) }), el('small', { text: note }));
  }

  /* ---------------------------------------------------------------- messages */

  async function renderMessages() {
    setHeader('Inbox', SUBTITLES.messages);
    const messages = await api('/api/admin/messages');
    const view = el('div', { class: 'editor-section' });
    if (!messages.length) {
      view.append(el('p', { class: 'empty', text: 'No messages yet.' }));
    } else {
      const table = el('div', { class: 'msg-table' });
      for (const message of messages) {
        table.append(
          el(
            'article',
            { class: `msg${message.is_read ? '' : ' unread'}` },
            el(
              'div',
              { class: 'msg-head' },
              el('strong', { text: message.name }),
              el('span', { text: `${message.email} · ${new Date(message.created_at).toLocaleString()}` }),
            ),
            el('p', { class: 'msg-body', text: message.body }),
            el(
              'div',
              { class: 'msg-actions' },
              el('a', { class: 'btn ghost small', href: `mailto:${message.email}`, text: 'Reply by email' }),
              message.is_read
                ? null
                : el('button', {
                    type: 'button',
                    class: 'btn ghost small',
                    text: 'Mark read',
                    onclick: async () => {
                      await api(`/api/admin/messages/${message.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ is_read: 1 }),
                      });
                      render();
                    },
                  }),
              el('button', {
                type: 'button',
                class: 'btn danger small',
                text: 'Delete',
                onclick: async () => {
                  if (!confirm('Delete this message?')) return;
                  await api(`/api/admin/messages/${message.id}`, { method: 'DELETE' });
                  render();
                },
              }),
            ),
          ),
        );
      }
      view.append(table);
    }
    $('#view').replaceChildren(view);
  }

  async function renderActivity() {
    setHeader('Audit log', SUBTITLES.activity);
    const activity = await loadAudit();
    const view = el('div', { class: 'editor-section' });
    view.append(
      activity.length
        ? el(
            'div',
            { class: 'list' },
            ...activity.map((entry) =>
              el(
                'div',
                { class: 'list-row' },
                el(
                  'span',
                  {},
                  el('strong', { text: auditLabel(entry.action) }),
                  ` — ${entry.detail}${entry.actor ? ` · ${entry.actor}` : ''}`,
                ),
                el('span', { text: new Date(entry.at).toLocaleString() }),
              ),
            ),
          )
        : el('p', { class: 'empty', text: 'No admin actions recorded yet.' }),
    );
    $('#view').replaceChildren(view);
  }

  /* -------------------------------------------------------------------- boot */

  const CONTENT_SECTIONS = new Set(['hero', 'brand', 'nav', 'stats', 'features', 'glimpses', 'steps', 'specs', 'faq', 'download', 'footer', 'settings']);

  async function render() {
    buildNav();
    const meta = SECTIONS.find((section) => section.id === state.section);
    setHeader(meta?.label || 'Dashboard', SUBTITLES[state.section] || '');
    const contentMode = CONTENT_SECTIONS.has(state.section);
    $('#save').hidden = !contentMode;
    $('#export').hidden = !contentMode;
    $('#dirty').hidden = !contentMode || !state.dirty;
    try {
      if (state.section === 'dashboard') await renderDashboard();
      else if (state.section === 'users') await renderUsers();
      else if (state.section === 'rooms') await renderRooms();
      else if (state.section === 'reports') await renderReports();
      else if (state.section === 'messages') await renderMessages();
      else if (state.section === 'activity') await renderActivity();
      else renderContentSection(state.section);
    } catch (error) {
      if (error.message !== 'Sign in to continue.') toast(error.message, true);
    }
  }

  async function boot() {
    const session = await api('/api/admin/session');
    if (!session.authenticated) {
      showLogin();
      return;
    }
    state.content = await api('/api/admin/content');
    showPanel();
    await render();
  }

  boot().catch((error) => {
    showLogin();
    const note = $('#login-error');
    if (note) note.textContent = '';
    console.error(error);
  });
})();
