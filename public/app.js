(() => {
  'use strict';

  // -------------------------
  // State
  // -------------------------
  const state = {
    user: null,
    token: localStorage.getItem('daust_token') || localStorage.getItem('dm_token') || '',
    route: null,
    params: {},
    query: {},
  };

  const CATEGORIES = {
    sale: ['Electronics', 'Books & Notes', 'Clothing', 'Furniture', 'Services', 'Other'],
    lostfound: ['Phone', 'Wallet / Bag', 'Keys', 'ID / Student card', 'Electronics', 'Clothing', 'Other'],
  };
  const CONDITIONS = [
    { value: 'new', label: 'New' },
    { value: 'like_new', label: 'Like new' },
    { value: 'good', label: 'Good' },
    { value: 'fair', label: 'Fair' },
  ];

  // -------------------------
  // Utilities
  // -------------------------
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
  }
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return escapeHtml(String(iso));
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return escapeHtml(String(iso));
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function fmtPrice(price) {
    if (price === null || price === undefined || price === '') return 'Negotiable';
    const n = Number(price);
    if (!Number.isFinite(n)) return 'Negotiable';
    return n.toLocaleString('en-US').replace(/,/g, ' ') + ' FCFA';
  }
  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    const first = parts[0][0] || '';
    const last = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0][1] || '');
    return (first + last).toUpperCase();
  }
  function capitalize(s) { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function typeLabel(type) {
    if (type === 'sale') return 'For sale';
    if (type === 'lost') return 'Lost';
    if (type === 'found') return 'Found';
    return type || '';
  }
  function badgeClassForType(type) {
    if (type === 'sale') return 'badge-sale';
    if (type === 'lost') return 'badge-lost';
    if (type === 'found') return 'badge-found';
    return '';
  }
  function conditionLabel(v) {
    const found = CONDITIONS.find(c => c.value === v);
    return found ? found.label : (v || '');
  }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  function setPageTitle(title, subtitle) {
    const t = qs('#page-title');
    const s = qs('#page-subtitle');
    if (t) t.textContent = title || '';
    if (s) s.textContent = subtitle || '';
    document.title = title ? (title + ' - DAUST Market') : 'DAUST Market';
  }

  function showToast(message, type) {
    const container = qs('#toast-container');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 200ms ease';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  function openModal(opts) {
    const title = opts.title || 'Confirm';
    const body = opts.body || '';
    const confirmText = opts.confirmText || 'Confirm';
    const cancelText = opts.cancelText || 'Cancel';
    const danger = !!opts.danger;
    return new Promise((resolve) => {
      const overlay = qs('#modal-overlay');
      const titleEl = qs('#modal-title');
      const bodyEl = qs('#modal-body');
      const footerEl = qs('#modal-footer');
      titleEl.textContent = title;
      bodyEl.textContent = body;
      footerEl.innerHTML = '';
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'btn btn-outline';
      cancelBtn.type = 'button';
      cancelBtn.textContent = cancelText;
      const okBtn = document.createElement('button');
      okBtn.className = 'btn ' + (danger ? 'btn-danger-solid' : 'btn-primary');
      okBtn.type = 'button';
      okBtn.textContent = confirmText;
      footerEl.appendChild(cancelBtn);
      footerEl.appendChild(okBtn);

      function close(result) {
        overlay.classList.remove('show');
        overlay.style.display = 'none';
        overlay.removeEventListener('click', onOverlay);
        document.removeEventListener('keydown', onKey);
        resolve(result);
      }
      function onOverlay(e) { if (e.target === overlay) close(false); }
      function onKey(e) { if (e.key === 'Escape') close(false); }
      cancelBtn.addEventListener('click', () => close(false));
      okBtn.addEventListener('click', () => close(true));
      overlay.addEventListener('click', onOverlay);
      document.addEventListener('keydown', onKey);
      overlay.style.display = 'flex';
      overlay.classList.add('show');
      okBtn.focus();
    });
  }
  // -------------------------
  // API
  // -------------------------
  async function apiFetch(path, options) {
    options = options || {};
    const opts = Object.assign({}, options);
    opts.headers = new Headers(options.headers || {});
    const hasBody = opts.body !== undefined && opts.body !== null;
    const isForm = (typeof FormData !== 'undefined') && (opts.body instanceof FormData);
    if (hasBody && !isForm && !opts.headers.has('Content-Type')) {
      opts.headers.set('Content-Type', 'application/json');
    }
    if (state.token) {
      opts.headers.set('Authorization', 'Bearer ' + state.token);
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch (err) {
      const e = new Error('Cannot reach the server. Please check your connection and try again.');
      e.isNetwork = true;
      throw e;
    }
    let data = null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try { data = await res.json(); } catch (e) { data = null; }
    } else {
      const text = await res.text().catch(() => '');
      data = text ? { message: text } : null;
    }
    if (!res.ok) {
      const message = (data && (data.error || data.message)) || 'Something went wrong. Please try again.';
      const err = new Error(message);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }
  function apiGet(path) { return apiFetch(path, { method: 'GET' }); }
  function apiPost(path, body) { return apiFetch(path, { method: 'POST', body: JSON.stringify(body) }); }
  function apiPatch(path, body) { return apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) }); }
  function apiDelete(path) { return apiFetch(path, { method: 'DELETE' }); }
  function apiPostForm(path, formData) { return apiFetch(path, { method: 'POST', body: formData }); }
  function apiPatchForm(path, formData) { return apiFetch(path, { method: 'PATCH', body: formData }); }

  // -------------------------
  // Auth helpers
  // -------------------------
  function setSession(token, user) {
    state.token = token || '';
    state.user = user || null;
    if (state.token) localStorage.setItem('daust_token', state.token);
    else localStorage.removeItem('daust_token');
    renderAuthState();
  }
  function clearSession() {
    state.token = '';
    state.user = null;
    localStorage.removeItem('daust_token');
    localStorage.removeItem('dm_token');
    renderAuthState();
  }
  function isLoggedIn() { return Boolean(state.token); }

  async function loadCurrentUser() {
    if (!state.token) { state.user = null; return null; }
    try {
      const data = await apiGet('/api/auth/me');
      state.user = data.user;
      return state.user;
    } catch (err) {
      // Only clear the session when the token is actually invalid/expired.
      // Keep the token on temporary failures (network/5xx) to avoid logging users out.
      if (err && err.status === 401) {
        clearSession();
      } else {
        state.user = state.user || null;
        console.warn('Could not refresh session:', err && err.message ? err.message : err);
      }
      return state.user;
    }
  }

  function renderAuthState() {
    const name = state.user ? state.user.full_name : 'User';
    const role = state.user ? state.user.role : 'Member';
    const ini = initials(name);
    const avatar = qs('#sidebar-avatar');
    const topAvatar = qs('#topbar-avatar');
    const nameEl = qs('#sidebar-user-name');
    const roleEl = qs('#sidebar-user-role');
    if (avatar) avatar.textContent = ini;
    if (topAvatar) topAvatar.textContent = ini;
    if (nameEl) nameEl.textContent = name;
    if (roleEl) roleEl.textContent = capitalize(role);
    const adminSection = qs('#admin-nav-section');
    if (adminSection) adminSection.style.display = (state.user && state.user.role === 'admin') ? '' : 'none';
  }

  function logout() {
    clearSession();
    showToast('You have been logged out.', 'info');
    navigate('#/login');
  }
  // -------------------------
  // Routing
  // -------------------------
  function parseHash() {
    const raw = window.location.hash || '';
    const clean = raw.startsWith('#') ? raw.slice(1) : raw;
    const parts = clean.split('?');
    const pathPart = parts[0] || '';
    const queryPart = parts.slice(1).join('?');
    let path = pathPart.trim();
    if (!path.startsWith('/')) path = '/' + path;
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    if (path === '') path = '/';
    const query = {};
    if (queryPart) {
      const sp = new URLSearchParams(queryPart);
      sp.forEach((v, k) => { query[k] = v; });
    }
    return { path: path, query: query };
  }

  function navigate(hash) {
    if (!hash.startsWith('#')) hash = '#' + hash;
    if (window.location.hash === hash) {
      handleRoute();
    } else {
      window.location.hash = hash;
    }
  }

  function routeToRegex(route) {
    const names = [];
    const pattern = route.split('/').map(seg => {
      if (seg.startsWith(':')) {
        names.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('/');
    return { regex: new RegExp('^' + pattern + '$'), names: names };
  }

  function matchRoute(path) {
    for (let i = 0; i < ROUTES.length; i++) {
      const r = ROUTES[i];
      const m = path.match(r._regex);
      if (m) {
        const params = {};
        (r._paramNames || []).forEach((name, idx) => { params[name] = decodeURIComponent(m[idx + 1] || ''); });
        return { def: r, params: params };
      }
    }
    return null;
  }

  async function handleRoute() {
    closeSidebar();
    const parsed = parseHash();
    const path = parsed.path;
    const query = parsed.query;

    const publicPaths = ['/login', '/register', '/verify'];
    const isPublicPath = publicPaths.indexOf(path) !== -1;

    if (!isLoggedIn() && !isPublicPath) {
      navigate('#/login');
      return;
    }
    if (isLoggedIn() && (path === '/' || path === '/login' || path === '/register')) {
      navigate('#/market');
      return;
    }
    if (path === '/') {
      navigate(isLoggedIn() ? '#/market' : '#/login');
      return;
    }

    const match = matchRoute(path);
    if (!match) {
      navigate(isLoggedIn() ? '#/market' : '#/login');
      return;
    }

    if (match.def.admin && (!state.user || state.user.role !== 'admin')) {
      if (!state.user && state.token) {
        await loadCurrentUser();
      }
      if (!state.user || state.user.role !== 'admin') {
        showToast('You do not have access to that page.', 'error');
        navigate('#/market');
        return;
      }
    }

    state.route = match.def;
    state.params = match.params;
    state.query = query;

    renderShell();
    try {
      await match.def.render(match.params, query);
    } catch (err) {
      console.error(err);
      const target = (state.route && state.route.public) ? qs('#auth-view') : qs('#app-view');
      if (target) {
        target.innerHTML = '<div class="panel"><div class="panel-body"><div class="inline-alert error">' + escapeHtml(err.message || 'Something went wrong.') + '</div></div></div>';
      }
    }
  }

  function renderShell() {
    const authLayout = qs('#auth-layout');
    const appLayout = qs('#app-layout');
    const isPublic = state.route && state.route.public;
    if (isPublic) {
      authLayout.style.display = '';
      appLayout.style.display = 'none';
    } else {
      authLayout.style.display = 'none';
      appLayout.style.display = '';
      updateActiveNav();
      renderAuthState();
    }
  }

  function updateActiveNav() {
    const key = (state.route && state.route.navKey) || '';
    qsa('.nav-link[data-route]').forEach(link => {
      const k = link.getAttribute('data-route');
      link.classList.toggle('active', k === key);
    });
  }

  function closeSidebar() {
    qs('#sidebar').classList.remove('open');
    qs('#sidebar-overlay').classList.remove('show');
  }
  function openSidebar() {
    qs('#sidebar').classList.add('open');
    qs('#sidebar-overlay').classList.add('show');
  }

  // -------------------------
  // View helpers
  // -------------------------
  function authWrap(innerHtml) {
    return innerHtml;
  }

  function setAuthView(html) {
    const el = qs('#auth-view');
    if (el) el.innerHTML = html;
  }
  function setAppView(html) {
    const el = qs('#app-view');
    if (el) el.innerHTML = html;
  }

  function loadingHtml(message) {
    return '<div class="loading-state"><div class="spinner"></div><p>' + escapeHtml(message || 'Loading...') + '</p></div>';
  }

  function emptyStateHtml(iconSvg, title, text, actionHtml) {
    return '<div class="empty-state">' +
      '<div class="empty-icon">' + iconSvg + '</div>' +
      '<h3 class="empty-title">' + escapeHtml(title) + '</h3>' +
      '<p class="empty-text">' + escapeHtml(text) + '</p>' +
      (actionHtml || '') +
    '</div>';
  }

  const ICONS = {
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    lock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    location: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
  };

  function phoneWhatsAppLink(phone, title) {
    // Normalize for wa.me: digits only, prefix 221 if missing
    let digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (!digits.startsWith('221')) {
      if (digits.length === 9) digits = '221' + digits;
      else if (digits.startsWith('0') && digits.length === 10) digits = '221' + digits.slice(1);
      else if (digits.length < 11) digits = '221' + digits;
    }
    const text = encodeURIComponent("Hi, I'm contacting you about your listing on DAUST Marketplace: " + (title || 'your listing'));
    return 'https://wa.me/' + digits + '?text=' + text;
  }

  function phoneTelLink(phone) {
    const cleaned = String(phone || '').trim().replace(/[^\d+]/g, '');
    return cleaned ? ('tel:' + cleaned) : '';
  }

  // -------------------------
  // Views: Auth
  // -------------------------
  async function renderLogin() {
    setPageTitle('Log in', '');
    setAuthView(
      '<div class="auth-card">' +
        '<div class="auth-card-header">' +
          '<h1 class="auth-title">Welcome back</h1>' +
          '<p class="auth-subtitle">Log in to access the DAUST campus marketplace and lost-and-found.</p>' +
        '</div>' +
        '<div id="login-banner" class="form-error-banner"></div>' +
        '<form id="login-form" novalidate>' +
          '<div class="form-group">' +
            '<label class="form-label" for="login-email">Email address</label>' +
            '<input class="form-control" type="email" id="login-email" name="email" autocomplete="email" placeholder="name@daust.org" required>' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="login-password">Password</label>' +
            '<div class="input-wrap">' +
              '<input class="form-control" type="password" id="login-password" name="password" autocomplete="current-password" placeholder="Enter your password" required>' +
              '<button type="button" class="input-toggle" id="login-toggle-pw" aria-label="Show password">Show</button>' +
            '</div>' +
            '<div class="auth-links"><a href="#/register" id="link-resend-inline" class="muted" style="display:none"></a></div>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary btn-block" id="login-submit">Log in</button>' +
        '</form>' +
        '<div id="login-resend-wrap" style="display:none; margin-top:14px;">' +
          '<button type="button" class="btn btn-outline btn-block btn-sm" id="login-resend-btn">Resend verification email</button>' +
        '</div>' +
        '<p class="auth-alt" style="margin-top:22px;">New to DAUST Market? <a href="#/register">Create an account</a></p>' +
        '<p class="auth-alt" style="margin-top:10px;"><button type="button" class="link-btn" id="login-show-resend">Resend verification email</button></p>' +
      '</div>'
    );

    const form = qs('#login-form');
    const banner = qs('#login-banner');
    const submit = qs('#login-submit');
    const toggle = qs('#login-toggle-pw');
    const pw = qs('#login-password');
    const resendWrap = qs('#login-resend-wrap');
    const resendBtn = qs('#login-resend-btn');
    const showResend = qs('#login-show-resend');

    toggle.addEventListener('click', () => {
      const isPw = pw.type === 'password';
      pw.type = isPw ? 'text' : 'password';
      toggle.textContent = isPw ? 'Hide' : 'Show';
    });
    showResend.addEventListener('click', () => {
      resendWrap.style.display = resendWrap.style.display === 'none' ? '' : 'none';
    });

    resendBtn.addEventListener('click', async () => {
      const email = String(qs('#login-email').value || '').trim().toLowerCase();
      if (!email) {
        banner.textContent = 'Enter your email address first, then click resend.';
        banner.classList.add('show');
        return;
      }
      resendBtn.disabled = true;
      resendBtn.textContent = 'Sending...';
      try {
        const data = await apiPost('/api/auth/resend-verification', { email });
        banner.className = 'form-success-banner show';
        banner.textContent = data.message || 'If an unverified account exists for this email, a new verification link has been sent.';
      } catch (err) {
        banner.className = 'form-error-banner show';
        banner.textContent = err.message;
      } finally {
        resendBtn.disabled = false;
        resendBtn.textContent = 'Resend verification email';
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      banner.className = 'form-error-banner';
      banner.textContent = '';
      const email = String(qs('#login-email').value || '').trim().toLowerCase();
      const password = String(qs('#login-password').value || '');
      if (!email || !password) {
        banner.textContent = 'Please enter your email and password.';
        banner.classList.add('show');
        return;
      }
      submit.disabled = true;
      submit.textContent = 'Logging in...';
      try {
        const data = await apiPost('/api/auth/login', { email, password });
        setSession(data.token, data.user);
        showToast('Welcome back, ' + (data.user.full_name || 'member') + '.', 'success');
        navigate('#/market');
      } catch (err) {
        banner.className = 'form-error-banner show';
        banner.textContent = err.message;
        if (err.data && err.data.code === 'EMAIL_NOT_VERIFIED') {
          resendWrap.style.display = '';
        }
      } finally {
        submit.disabled = false;
        submit.textContent = 'Log in';
      }
    });
  }

  async function renderRegister() {
    setPageTitle('Create account', '');
    setAuthView(
      '<div class="auth-card">' +
        '<div class="auth-card-header">' +
          '<h1 class="auth-title">Create your account</h1>' +
          '<p class="auth-subtitle">Join the DAUST community marketplace. A DAUST email address is required.</p>' +
        '</div>' +
        '<div id="reg-banner" class="form-error-banner"></div>' +
        '<div id="reg-success" class="form-success-banner"></div>' +
        '<form id="reg-form" novalidate>' +
          '<div class="form-group">' +
            '<label class="form-label" for="reg-name">Full name</label>' +
            '<input class="form-control" type="text" id="reg-name" name="full_name" autocomplete="name" placeholder="Your full name" required maxlength="100">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="reg-email">DAUST email address</label>' +
            '<input class="form-control" type="email" id="reg-email" name="email" autocomplete="email" placeholder="name@daust.org" required maxlength="120">' +
            '<span class="form-hint">You must use your DAUST email address (e.g. name@daust.org).</span>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="form-group">' +
              '<label class="form-label" for="reg-phone">Phone number</label>' +
              '<input class="form-control" type="tel" id="reg-phone" name="phone" autocomplete="tel" placeholder="+221 77 000 00 00" required>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="reg-role">Role</label>' +
              '<select class="form-control" id="reg-role" name="role" required>' +
                '<option value="student">Student</option>' +
                '<option value="staff">Staff</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="reg-password">Password</label>' +
            '<div class="input-wrap">' +
              '<input class="form-control" type="password" id="reg-password" name="password" autocomplete="new-password" placeholder="At least 8 characters" required>' +
              '<button type="button" class="input-toggle" id="reg-toggle-pw" aria-label="Show password">Show</button>' +
            '</div>' +
            '<span class="form-hint">Minimum 8 characters.</span>' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="reg-confirm">Confirm password</label>' +
            '<input class="form-control" type="password" id="reg-confirm" name="confirm_password" autocomplete="new-password" placeholder="Re-enter your password" required>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary btn-block" id="reg-submit">Create account</button>' +
        '</form>' +
        '<p class="auth-alt">Already have an account? <a href="#/login">Log in</a></p>' +
      '</div>'
    );

    const form = qs('#reg-form');
    const banner = qs('#reg-banner');
    const success = qs('#reg-success');
    const submit = qs('#reg-submit');
    const toggle = qs('#reg-toggle-pw');
    const pw = qs('#reg-password');

    toggle.addEventListener('click', () => {
      const isPw = pw.type === 'password';
      pw.type = isPw ? 'text' : 'password';
      toggle.textContent = isPw ? 'Hide' : 'Show';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      banner.className = 'form-error-banner'; banner.textContent = '';
      success.className = 'form-success-banner'; success.textContent = '';

      try {
        const full_name = String(qs('#reg-name').value || '').trim();
        const email = String(qs('#reg-email').value || '').trim().toLowerCase();
        const phone = String(qs('#reg-phone').value || '').trim();
        const role = String(qs('#reg-role').value || '').trim().toLowerCase();
        const password = String(qs('#reg-password').value || '');
        const confirm = String(qs('#reg-confirm').value || '');

        const errors = [];
        if (full_name.length < 2) errors.push('Please enter your full name.');
        if (!email) errors.push('Email is required.');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Please enter a valid email address.');
        else if (!email.endsWith('@daust.org')) errors.push('Registration is restricted to DAUST email addresses (@daust.org).');
        if (!phone) errors.push('Phone number is required.');
        if (!['student','staff'].includes(role)) errors.push('Please select a role.');
        if (password.length < 8) errors.push('Password must be at least 8 characters.');
        if (password !== confirm) errors.push('Passwords do not match.');
        if (errors.length) {
          banner.textContent = errors[0];
          banner.classList.add('show');
          return;
        }

        submit.disabled = true;
        submit.textContent = 'Creating account...';
        try {
          const data = await apiPost('/api/auth/register', { full_name, email, password, phone, role });
          form.reset();
          success.textContent = data.message || 'Check your email to verify your account.';
          success.classList.add('show');
          form.style.display = 'none';
          const wrap = qs('#reg-success');
          const loginLink = document.createElement('p');
          loginLink.className = 'auth-alt';
          loginLink.style.marginTop = '18px';
          loginLink.innerHTML = '<a href="#/login">Go to login</a>';
          wrap.insertAdjacentElement('afterend', loginLink);
        } catch (err) {
          banner.textContent = err.message || 'Registration failed. Please try again.';
          banner.classList.add('show');
        } finally {
          submit.disabled = false;
          submit.textContent = 'Create account';
        }
      } catch (err) {
        banner.textContent = err.message || 'An unexpected error occurred. Please try again.';
        banner.classList.add('show');
        submit.disabled = false;
        submit.textContent = 'Create account';
      }
    });
  }

  async function renderVerify(params, query) {
    setPageTitle('Verify email', '');
    const token = String((query && query.token) || '').trim();
    setAuthView(
      '<div class="auth-card">' +
        '<div class="verify-state" id="verify-state">' +
          '<div class="verify-icon loading"><div class="spinner"></div></div>' +
          '<h2>Verifying your email</h2>' +
          '<p>Please wait a moment...</p>' +
        '</div>' +
      '</div>'
    );
    const box = qs('#verify-state');
    if (!token) {
      box.innerHTML =
        '<div class="verify-icon error"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg></div>' +
        '<h2>Invalid link</h2>' +
        '<p>This verification link is missing or invalid.</p>' +
        '<a class="btn btn-primary" href="#/login">Go to login</a>';
      return;
    }
    try {
      const data = await apiGet('/api/auth/verify?token=' + encodeURIComponent(token));
      box.innerHTML =
        '<div class="verify-icon success"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div>' +
        '<h2>Email verified</h2>' +
        '<p>' + escapeHtml(data.message || 'Your email has been verified. You can now log in.') + '</p>' +
        '<a class="btn btn-primary" href="#/login">Go to login</a>';
    } catch (err) {
      box.innerHTML =
        '<div class="verify-icon error"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></div>' +
        '<h2>Verification failed</h2>' +
        '<p>' + escapeHtml(err.message || 'This verification link is invalid or has expired.') + '</p>' +
        '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">' +
          '<a class="btn btn-primary" href="#/login">Go to login</a>' +
        '</div>' +
        '<p style="margin-top:16px;font-size:13px;color:#6B7A8C;">You can request a new link from the login page.</p>';
    }
  }

  // -------------------------
  // Views: Listings browse
  // -------------------------
  function getListConfig(type) {
    if (type === 'sale') {
      return {
        title: 'Marketplace',
        subtitle: 'Buy and sell within the DAUST community',
        route: '#/market',
        typeParam: 'sale',
        categories: CATEGORIES.sale,
        emptyTitle: 'No items for sale yet',
        emptyText: 'Be the first to post something for sale to the DAUST community.',
      };
    }
    if (type === 'lost') {
      return {
        title: 'Lost items',
        subtitle: 'Items reported lost on campus',
        route: '#/lost',
        typeParam: 'lost',
        categories: CATEGORIES.lostfound,
        emptyTitle: 'No lost items reported',
        emptyText: 'Lost something on campus? Post a report so others can help.',
      };
    }
    return {
      title: 'Found items',
      subtitle: 'Items found on campus and waiting for their owner',
      route: '#/found',
      typeParam: 'found',
      categories: CATEGORIES.lostfound,
      emptyTitle: 'No found items reported',
      emptyText: 'Found something on campus? Post it here to help it get back to its owner.',
    };
  }

  async function renderListingsPage(type, params, query) {
    const cfg = getListConfig(type);
    setPageTitle(cfg.title, cfg.subtitle);
    const q = String((query && query.q) || '').trim();
    const category = String((query && query.category) || '').trim();
    const page = Math.max(1, parseInt((query && query.page) || '1', 10) || 1);

    const catOptions = '<option value="">All categories</option>' + cfg.categories.map(c =>
      '<option value="' + escapeAttr(c) + '"' + (c === category ? ' selected' : '') + '>' + escapeHtml(c) + '</option>'
    ).join('');

    setAppView(
      '<div class="page-header">' +
        '<div class="page-header-left">' +
          '<p class="page-subheading" style="margin-top:0">' + escapeHtml(cfg.subtitle) + '</p>' +
        '</div>' +
        '<div><a class="btn btn-accent" href="#/post?type=' + encodeURIComponent(cfg.typeParam) + '">Post an item</a></div>' +
      '</div>' +
      '<div class="filters-bar">' +
        '<form id="filters-form" class="filters-row">' +
          '<div class="filter-group filter-group-search">' +
            '<label class="form-label" for="filter-q">Search</label>' +
            '<input class="form-control" type="text" id="filter-q" placeholder="Search by title, description, or location" value="' + escapeAttr(q) + '" maxlength="100">' +
          '</div>' +
          '<div class="filter-group">' +
            '<label class="form-label" for="filter-category">Category</label>' +
            '<select class="form-control" id="filter-category">' + catOptions + '</select>' +
          '</div>' +
          '<div class="filter-actions">' +
            '<button type="submit" class="btn btn-primary">Search</button>' +
            '<button type="button" class="btn btn-outline" id="filter-reset">Reset</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
      '<div id="listings-area">' + loadingHtml('Loading listings...') + '</div>'
    );

    const form = qs('#filters-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nq = String(qs('#filter-q').value || '').trim();
      const nc = String(qs('#filter-category').value || '').trim();
      const hashQ = new URLSearchParams();
      if (nq) hashQ.set('q', nq);
      if (nc) hashQ.set('category', nc);
      navigate(cfg.route + (hashQ.toString() ? ('?' + hashQ.toString()) : ''));
    });
    qs('#filter-reset').addEventListener('click', () => navigate(cfg.route));

    const area = qs('#listings-area');
    try {
      const paramsObj = new URLSearchParams();
      paramsObj.set('type', cfg.typeParam);
      if (q) paramsObj.set('q', q);
      if (category) paramsObj.set('category', category);
      paramsObj.set('page', String(page));
      const data = await apiGet('/api/listings?' + paramsObj.toString());
      const items = data.listings || [];
      if (!items.length) {
        area.innerHTML = emptyStateHtml(ICONS.box, cfg.emptyTitle, cfg.emptyText,
          '<a class="btn btn-primary" href="#/post?type=' + encodeURIComponent(cfg.typeParam) + '">Post an item</a>');
        return;
      }
      area.innerHTML =
        '<div class="listings-grid">' + items.map(cardHtml).join('') + '</div>' +
        paginationHtml(page, data.totalPages || 1, (p) => {
          const hashQ = new URLSearchParams();
          if (q) hashQ.set('q', q);
          if (category) hashQ.set('category', category);
          if (p > 1) hashQ.set('page', String(p));
          return cfg.route + (hashQ.toString() ? ('?' + hashQ.toString()) : '');
        });

      // card click handlers
      qsa('.listing-card[data-id]', area).forEach(card => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('a,button')) return;
          const id = card.getAttribute('data-id');
          navigate('#/listing/' + id);
        });
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate('#/listing/' + card.getAttribute('data-id'));
          }
        });
      });
    } catch (err) {
      area.innerHTML = '<div class="inline-alert error">' + escapeHtml(err.message) + '</div>';
    }
  }

  function cardHtml(item) {
    const photo = item.photo_url
      ? '<img src="' + escapeAttr(item.photo_url) + '" alt="' + escapeAttr(item.title) + '" loading="lazy">'
      : '<div class="listing-card-placeholder">' + ICONS.photo + '</div>';
    const badge = '<span class="card-badge ' + badgeClassForType(item.type) + '">' + escapeHtml(typeLabel(item.type)) + '</span>';
    const loc = item.location ? '<div class="meta-row">' + ICONS.location + '<span>' + escapeHtml(item.location) + '</span></div>' : '';
    const date = '<div class="meta-row">' + ICONS.clock + '<span>' + escapeHtml(fmtDate(item.created_at)) + '</span></div>';
    let priceHtml = '';
    if (item.type === 'sale') {
      const isNeg = item.price === null || item.price === undefined;
      priceHtml = '<div class="listing-card-price' + (isNeg ? ' negotiable' : '') + '">' + escapeHtml(fmtPrice(item.price)) + '</div>';
    } else if (item.event_date) {
      priceHtml = '<div class="meta-row" style="margin-top:4px;color:#4A5E70;"><span><strong style="color:#6B7A8C;font-weight:600;">Date:</strong> ' + escapeHtml(fmtDate(item.event_date)) + '</span></div>';
    }

    return '<article class="listing-card" data-id="' + escapeAttr(String(item.id)) + '" tabindex="0" role="link" aria-label="View listing ' + escapeAttr(item.title) + '">' +
      '<div class="listing-card-media">' + photo + badge + '</div>' +
      '<div class="listing-card-body">' +
        '<div class="listing-card-category">' + escapeHtml(item.category || '') + '</div>' +
        '<h3 class="listing-card-title">' + escapeHtml(item.title) + '</h3>' +
        priceHtml +
        '<div class="listing-card-meta">' + loc + date + '</div>' +
      '</div>' +
    '</article>';
  }

  function paginationHtml(page, totalPages, hrefForPage) {
    if (totalPages <= 1) return '';
    const prevDisabled = page <= 1;
    const nextDisabled = page >= totalPages;
    const prev = prevDisabled
      ? '<span class="btn btn-outline btn-sm" style="opacity:.5;pointer-events:none;">Previous</span>'
      : '<a class="btn btn-outline btn-sm" href="' + escapeAttr(hrefForPage(page - 1)) + '">Previous</a>';
    const next = nextDisabled
      ? '<span class="btn btn-outline btn-sm" style="opacity:.5;pointer-events:none;">Next</span>'
      : '<a class="btn btn-outline btn-sm" href="' + escapeAttr(hrefForPage(page + 1)) + '">Next</a>';
    return '<div class="pagination">' + prev + '<span class="pagination-info">Page ' + page + ' of ' + totalPages + '</span>' + next + '</div>';
  }

  // -------------------------
  // View: Listing detail
  // -------------------------
  async function renderListingDetail(params) {
    const id = params.id;
    setPageTitle('Listing details', 'View listing information');
    setAppView(loadingHtml('Loading listing...'));
    try {
      const data = await apiGet('/api/listings/' + encodeURIComponent(id));
      const item = data.listing;
      if (!item) throw new Error('Listing not found.');

      setPageTitle(item.title, typeLabel(item.type) + ' ? ' + (item.category || 'Listing'));

      const photo = item.photo_url
        ? '<img class="detail-photo" src="' + escapeAttr(item.photo_url) + '" alt="' + escapeAttr(item.title) + '">'
        : '<div class="detail-photo-placeholder">' + ICONS.photo + '</div>';

      const badges = '<div class="detail-badges">' +
        '<span class="badge-pill ' + badgeClassForType(item.type) + '">' + escapeHtml(typeLabel(item.type)) + '</span>' +
        '<span class="badge-pill ' + (item.status === 'open' ? 'status-open' : 'status-closed') + '">' + escapeHtml(item.status === 'open' ? 'Open' : 'Closed') + '</span>' +
      '</div>';

      let priceBlock = '';
      if (item.type === 'sale') {
        const isNeg = item.price === null || item.price === undefined;
        priceBlock = '<div class="detail-price' + (isNeg ? ' negotiable' : '') + '">' + escapeHtml(fmtPrice(item.price)) + '</div>';
      } else {
        priceBlock = '<div class="detail-price negotiable" style="color:#5A6E80;">' + (item.type === 'lost' ? 'Lost item report' : 'Found item report') + '</div>';
      }

      const metaItems = [];
      metaItems.push({ label: 'Category', value: item.category || '-' });
      if (item.type === 'sale') {
        metaItems.push({ label: 'Condition', value: item.item_condition ? conditionLabel(item.item_condition) : 'Not specified' });
      } else {
        metaItems.push({ label: (item.type === 'lost' ? 'Date lost' : 'Date found'), value: item.event_date ? fmtDate(item.event_date) : 'Not specified' });
      }
      metaItems.push({ label: 'Location', value: item.location || 'Not specified' });
      metaItems.push({ label: 'Posted on', value: fmtDateTime(item.created_at) });
      metaItems.push({ label: 'Posted by', value: (item.owner_name || 'DAUST member') + (item.owner_role ? ' (' + capitalize(item.owner_role) + ')' : '') });

      const metaHtml = '<div class="detail-meta">' + metaItems.map(m =>
        '<div class="detail-meta-item"><span class="detail-meta-label">' + escapeHtml(m.label) + '</span><div class="detail-meta-value">' + escapeHtml(m.value) + '</div></div>'
      ).join('') + '</div>';

      const desc = item.description
        ? '<p class="detail-description">' + escapeHtml(item.description) + '</p>'
        : '<p class="detail-description empty">No description provided.</p>';

      // Contact section (visible to logged-in verified users only per API; but the page itself is members-only anyway)
      let contactHtml = '';
      if (item.contact_phone) {
        const tel = phoneTelLink(item.contact_phone);
        const wa = phoneWhatsAppLink(item.contact_phone, item.title);
        contactHtml = '<div class="contact-card">' +
          '<div class="contact-card-title">Contact the owner</div>' +
          '<p class="contact-card-note">Reach out directly by phone or WhatsApp. Be respectful and mention the listing.</p>' +
          '<div class="contact-phone-display">' + escapeHtml(item.contact_phone) + '</div>' +
          '<div class="contact-actions">' +
            (tel ? '<a class="btn btn-primary" href="' + escapeAttr(tel) + '">Call</a>' : '') +
            (wa ? '<a class="btn btn-accent" href="' + escapeAttr(wa) + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>' : '') +
          '</div>' +
        '</div>';
      } else {
        contactHtml = '<div class="contact-card">' +
          '<div class="contact-card-title">Contact the owner</div>' +
          '<div class="contact-locked">' + ICONS.lock + '<div>Log in to see the contact number. <a href="#/login">Log in</a></div></div>' +
        '</div>';
      }

      // Owner/admin actions
      let ownerActions = '';
      const canManage = !!item.can_manage;
      if (canManage) {
        ownerActions = '<div class="detail-owner-actions">' +
          '<div class="detail-owner-actions-title">Manage this listing</div>' +
          '<div class="detail-owner-actions-row">' +
            '<a class="btn btn-outline btn-sm" href="#/listing/' + encodeURIComponent(String(item.id)) + '/edit">Edit</a>' +
            '<button type="button" class="btn btn-outline btn-sm" id="btn-toggle-status">' + (item.status === 'open' ? 'Close listing' : 'Reopen listing') + '</button>' +
            '<button type="button" class="btn btn-danger btn-sm" id="btn-delete-listing">Delete</button>' +
          '</div>' +
        '</div>';
      }

      const backHref = item.type === 'sale' ? '#/market' : (item.type === 'lost' ? '#/lost' : '#/found');

      setAppView(
        '<a class="back-link" href="' + backHref + '">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>' +
          '<span>Back to listings</span>' +
        '</a>' +
        '<div class="detail-layout">' +
          '<div class="detail-media">' + photo + '</div>' +
          '<div class="detail-body">' +
            '<div class="detail-top">' + badges + '</div>' +
            '<h2 class="detail-title">' + escapeHtml(item.title) + '</h2>' +
            priceBlock +
            metaHtml +
            '<div class="detail-section">' +
              '<div class="detail-section-title">Description</div>' +
              desc +
            '</div>' +
            contactHtml +
            ownerActions +
          '</div>' +
        '</div>'
      );

      const toggleBtn = qs('#btn-toggle-status');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', async () => {
          const nextStatus = item.status === 'open' ? 'closed' : 'open';
          const ok = await openModal({
            title: nextStatus === 'closed' ? 'Close listing?' : 'Reopen listing?',
            body: nextStatus === 'closed'
              ? 'This listing will be hidden from public browse pages. You can reopen it later.'
              : 'This listing will become visible on the browse pages again.',
            confirmText: nextStatus === 'closed' ? 'Close listing' : 'Reopen listing',
            cancelText: 'Cancel',
            danger: nextStatus === 'closed'
          });
          if (!ok) return;
          toggleBtn.disabled = true;
          try {
            await apiPatch('/api/listings/' + encodeURIComponent(String(item.id)) + '/status', { status: nextStatus });
            showToast(nextStatus === 'closed' ? 'Listing closed.' : 'Listing reopened.', 'success');
            await renderListingDetail(params);
          } catch (err) {
            showToast(err.message, 'error');
            toggleBtn.disabled = false;
          }
        });
      }

      const deleteBtn = qs('#btn-delete-listing');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', async () => {
          const ok = await openModal({
            title: 'Delete listing?',
            body: 'This will permanently delete the listing. This action cannot be undone.',
            confirmText: 'Delete',
            cancelText: 'Cancel',
            danger: true
          });
          if (!ok) return;
          deleteBtn.disabled = true;
          try {
            await apiDelete('/api/listings/' + encodeURIComponent(String(item.id)));
            showToast('Listing deleted.', 'success');
            navigate('#/my-listings');
          } catch (err) {
            showToast(err.message, 'error');
            deleteBtn.disabled = false;
          }
        });
      }
    } catch (err) {
      setAppView('<div class="panel"><div class="panel-body"><div class="inline-alert error">' + escapeHtml(err.message) + '</div><p style="margin-top:14px;"><a class="btn btn-outline" href="#/market">Back to Marketplace</a></p></div></div>');
    }
  }

  // -------------------------
  // View: Post / Edit listing
  // -------------------------
  function listingFormHtml(mode, data) {
    const isEdit = mode === 'edit';
    const item = data || {};
    const type = item.type || 'sale';
    const title = item.title || '';
    const category = item.category || '';
    const condition = item.item_condition || '';
    const price = (item.price === null || item.price === undefined) ? '' : String(item.price);
    const location = item.location || '';
    const eventDate = item.event_date ? String(item.event_date).slice(0,10) : '';
    const description = item.description || '';
    const contactPhone = item.contact_phone || (state.user && state.user.phone ? state.user.phone : '');
    const photoUrl = item.photo_url || '';

    const typeOptions = [
      { value: 'sale', label: 'For sale' },
      { value: 'lost', label: 'Lost item' },
      { value: 'found', label: 'Found item' },
    ].map(o => '<option value="' + o.value + '"' + (o.value === type ? ' selected' : '') + '>' + o.label + '</option>').join('');

    return '<div class="page-header">' +
        '<div class="page-header-left">' +
          '<p class="page-subheading" style="margin-top:0">' + (isEdit ? 'Update the details of your listing.' : 'Share an item for sale, or report a lost or found item on campus.') + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="form-card">' +
        '<div id="post-banner" class="form-error-banner"></div>' +
        '<form id="post-form" novalidate>' +
          '<div class="form-section-title">Item details</div>' +
          '<div class="form-row">' +
            '<div class="form-group">' +
              '<label class="form-label" for="post-type">Listing type</label>' +
              '<select class="form-control" id="post-type" name="type">' + typeOptions + '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="post-category">Category</label>' +
              '<select class="form-control" id="post-category" name="category"></select>' +
            '</div>' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="post-title">Title</label>' +
            '<input class="form-control" type="text" id="post-title" name="title" maxlength="120" placeholder="e.g. Calculus textbook, Black wallet, Student ID card" value="' + escapeAttr(title) + '" required>' +
          '</div>' +
          '<div class="form-row" id="sale-fields">' +
            '<div class="form-group">' +
              '<label class="form-label" for="post-price">Price (FCFA) <span class="optional">(optional)</span></label>' +
              '<input class="form-control" type="number" id="post-price" name="price" min="0" step="1" placeholder="Leave empty for negotiable" value="' + escapeAttr(price) + '">' +
              '<span class="form-hint">Whole number only. Leave empty if the price is negotiable.</span>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="post-condition">Condition <span class="optional">(optional)</span></label>' +
              '<select class="form-control" id="post-condition" name="item_condition">' +
                '<option value="">Select condition</option>' +
                CONDITIONS.map(c => '<option value="' + c.value + '"' + (c.value === condition ? ' selected' : '') + '>' + c.label + '</option>').join('') +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="form-row" id="lostfound-fields">' +
            '<div class="form-group">' +
              '<label class="form-label" for="post-event-date" id="post-event-date-label">Date lost/found <span class="optional">(optional)</span></label>' +
              '<input class="form-control" type="date" id="post-event-date" name="event_date" lang="en" value="' + escapeAttr(eventDate) + '">' +
              '<span class="form-hint">Cannot be in the future.</span>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="post-location">Location on campus <span class="optional">(recommended)</span></label>' +
              '<input class="form-control" type="text" id="post-location" name="location" maxlength="120" placeholder="e.g. Library, 2nd floor" value="' + escapeAttr(location) + '">' +
            '</div>' +
          '</div>' +
          '<div class="form-group" id="sale-location-group">' +
            '<label class="form-label" for="post-location-sale">Location on campus <span class="optional">(recommended)</span></label>' +
            '<input class="form-control" type="text" id="post-location-sale" maxlength="120" placeholder="e.g. Block NB, room 12" value="' + escapeAttr(location) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="post-description">Description <span class="optional">(optional)</span></label>' +
            '<textarea class="form-control" id="post-description" name="description" maxlength="1000" placeholder="Add helpful details (color, brand, identifying marks, where/when, etc.)">' + escapeHtml(description) + '</textarea>' +
            '<span class="form-hint">Up to 1000 characters.</span>' +
          '</div>' +

          '<div class="form-section-title">Photo</div>' +
          '<div class="form-group">' +
            '<div class="photo-upload">' +
              '<div class="photo-preview" id="photo-preview">' +
                (photoUrl ? '<img src="' + escapeAttr(photoUrl) + '" alt="Listing photo preview">' : '<div class="photo-preview-placeholder">' + ICONS.photo + '<div>No photo</div></div>') +
              '</div>' +
              '<div class="photo-upload-controls">' +
                '<p class="form-hint">Optional. JPG, PNG, or WEBP. Max 5 MB.</p>' +
                '<input class="photo-input" type="file" id="post-photo" name="photo" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp">' +
                '<div class="photo-remove-row">' +
                  '<button type="button" class="btn btn-ghost btn-sm" id="photo-clear-btn">Remove selected photo</button>' +
                  (isEdit && photoUrl ? '<label style="display:inline-flex;align-items:center;gap:8px;font-size:13px;color:#6B7A8C;margin-left:10px;"><input type="checkbox" id="photo-remove-existing"> Remove existing photo</label>' : '') +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="form-section-title">Contact</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="post-contact">Contact phone number</label>' +
            '<input class="form-control" type="tel" id="post-contact" name="contact_phone" placeholder="+221 77 000 00 00" value="' + escapeAttr(contactPhone) + '" required>' +
            '<span class="form-hint">This number will be shown to logged-in DAUST members on your listing (Call / WhatsApp).</span>' +
          '</div>' +

          '<div class="form-actions">' +
            '<button type="submit" class="btn btn-primary" id="post-submit">' + (isEdit ? 'Save changes' : 'Post listing') + '</button>' +
            '<a class="btn btn-outline" href="' + (isEdit ? '#/listing/' + encodeURIComponent(String(item.id)) : '#/market') + '">Cancel</a>' +
          '</div>' +
        '</form>' +
      '</div>';
  }

  function wireListingForm(mode, existingItem) {
    const form = qs('#post-form');
    const typeEl = qs('#post-type');
    const categoryEl = qs('#post-category');
    const saleFields = qs('#sale-fields');
    const lostFoundFields = qs('#lostfound-fields');
    const saleLocationGroup = qs('#sale-location-group');
    const locationSale = qs('#post-location-sale');
    const locationLF = qs('#post-location');
    const eventDateLabel = qs('#post-event-date-label');
    const eventDateEl = qs('#post-event-date');
    const photoInput = qs('#post-photo');
    const photoPreview = qs('#photo-preview');
    const photoClearBtn = qs('#photo-clear-btn');
    const banner = qs('#post-banner');
    const submit = qs('#post-submit');

    // set max date for event date (today)
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    eventDateEl.max = yyyy + '-' + mm + '-' + dd;

    function populateCategories(selectedType, selectedCategory) {
      const list = selectedType === 'sale' ? CATEGORIES.sale : CATEGORIES.lostfound;
      categoryEl.innerHTML = '<option value="">Select a category</option>' + list.map(c =>
        '<option value="' + escapeAttr(c) + '"' + (c === selectedCategory ? ' selected' : '') + '>' + escapeHtml(c) + '</option>'
      ).join('');
    }

    function syncFields() {
      const t = typeEl.value;
      const isSale = t === 'sale';
      saleFields.style.display = isSale ? '' : 'none';
      lostFoundFields.style.display = isSale ? 'none' : '';
      saleLocationGroup.style.display = isSale ? '' : 'none';
      // keep location value in sync across the two location inputs
      if (isSale) {
        locationSale.value = locationLF.value || locationSale.value;
      } else {
        locationLF.value = locationSale.value || locationLF.value;
        eventDateLabel.innerHTML = (t === 'lost' ? 'Date lost' : 'Date found') + ' <span class="optional">(optional)</span>';
      }
      // repopulate categories but keep selection if still valid
      const currentCat = categoryEl.value;
      populateCategories(t, currentCat);
      // if current category not in new list, reset
      const list = t === 'sale' ? CATEGORIES.sale : CATEGORIES.lostfound;
      if (currentCat && list.indexOf(currentCat) === -1) categoryEl.value = '';
    }

    // initial
    populateCategories(typeEl.value, (existingItem && existingItem.category) || '');
    syncFields();
    // If editing, ensure category set
    if (existingItem && existingItem.category) categoryEl.value = existingItem.category;

    typeEl.addEventListener('change', () => {
      // clear type-specific fields when switching
      syncFields();
    });

    // photo preview
    photoInput.addEventListener('change', () => {
      const file = photoInput.files && photoInput.files[0];
      if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        showToast('Please select a JPG, PNG, or WEBP image.', 'error');
        photoInput.value = '';
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast('Photo must be 5 MB or smaller.', 'error');
        photoInput.value = '';
        return;
      }
      const url = URL.createObjectURL(file);
      photoPreview.innerHTML = '<img src="' + escapeAttr(url) + '" alt="Selected photo preview">';
    });

    photoClearBtn.addEventListener('click', () => {
      photoInput.value = '';
      const existingUrl = (existingItem && existingItem.photo_url) ? existingItem.photo_url : '';
      const removeExisting = qs('#photo-remove-existing');
      if (removeExisting && removeExisting.checked) {
        photoPreview.innerHTML = '<div class="photo-preview-placeholder">' + ICONS.photo + '<div>No photo</div></div>';
      } else if (existingUrl && mode === 'edit') {
        photoPreview.innerHTML = '<img src="' + escapeAttr(existingUrl) + '" alt="Listing photo preview">';
      } else {
        photoPreview.innerHTML = '<div class="photo-preview-placeholder">' + ICONS.photo + '<div>No photo</div></div>';
      }
    });

    const removeExisting = qs('#photo-remove-existing');
    if (removeExisting) {
      removeExisting.addEventListener('change', () => {
        if (removeExisting.checked && !photoInput.files.length) {
          photoPreview.innerHTML = '<div class="photo-preview-placeholder">' + ICONS.photo + '<div>No photo</div></div>';
        } else if (!removeExisting.checked && !photoInput.files.length && existingItem && existingItem.photo_url) {
          photoPreview.innerHTML = '<img src="' + escapeAttr(existingItem.photo_url) + '" alt="Listing photo preview">';
        }
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      banner.className = 'form-error-banner';
      banner.textContent = '';

      const t = typeEl.value;
      const title = String(qs('#post-title').value || '').trim();
      const category = String(categoryEl.value || '').trim();
      const description = String(qs('#post-description').value || '').trim();
      const contactPhone = String(qs('#post-contact').value || '').trim();
      const location = String((t === 'sale' ? locationSale.value : locationLF.value) || '').trim();
      const itemCondition = String(qs('#post-condition').value || '').trim();
      const priceRaw = String(qs('#post-price').value || '').trim();
      const eventDate = String(eventDateEl.value || '').trim();

      const errors = [];
      if (!['sale','lost','found'].includes(t)) errors.push('Please select a listing type.');
      if (!title || title.length < 3) errors.push('Title must be at least 3 characters.');
      const allowedCats = t === 'sale' ? CATEGORIES.sale : CATEGORIES.lostfound;
      if (!category || allowedCats.indexOf(category) === -1) errors.push('Please select a valid category.');
      if (!contactPhone) errors.push('Contact phone number is required.');
      if (description.length > 1000) errors.push('Description must be 1000 characters or less.');
      if (t === 'sale') {
        if (priceRaw !== '') {
          const n = Number(priceRaw);
          if (!Number.isInteger(n) || n < 0) errors.push('Price must be a whole number (FCFA).');
        }
      } else {
        if (eventDate) {
          const d = new Date(eventDate + 'T00:00:00');
          const now = new Date();
          const todayOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          if (Number.isNaN(d.getTime())) errors.push('Event date is invalid.');
          else if (d > todayOnly) errors.push('Event date cannot be in the future.');
        }
      }
      if (errors.length) {
        banner.textContent = errors[0];
        banner.classList.add('show');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const fd = new FormData();
      fd.append('type', t);
      fd.append('title', title);
      fd.append('category', category);
      fd.append('description', description);
      fd.append('contact_phone', contactPhone);
      fd.append('location', location);
      if (t === 'sale') {
        fd.append('price', priceRaw);
        fd.append('item_condition', itemCondition);
        // event_date not applicable for sale
      } else {
        if (eventDate) fd.append('event_date', eventDate);
        else fd.append('event_date', '');
        fd.append('price', '');
        fd.append('item_condition', '');
      }

      const file = photoInput.files && photoInput.files[0];
      if (file) fd.append('photo', file);
      if (mode === 'edit' && removeExisting && removeExisting.checked && !file) {
        fd.append('remove_photo', '1');
      }

      submit.disabled = true;
      submit.textContent = mode === 'edit' ? 'Saving...' : 'Posting...';
      try {
        if (mode === 'edit') {
          await apiPatchForm('/api/listings/' + encodeURIComponent(String(existingItem.id)), fd);
          showToast('Listing updated.', 'success');
          navigate('#/listing/' + encodeURIComponent(String(existingItem.id)));
        } else {
          const data = await apiPostForm('/api/listings', fd);
          showToast('Listing posted successfully.', 'success');
          navigate('#/listing/' + encodeURIComponent(String(data.id)));
        }
      } catch (err) {
        if (err && err.status === 401) {
          clearSession();
          banner.innerHTML = 'Your session has expired. Please <a href="#/login">log in</a> again, then retry posting your item.';
        } else {
          banner.textContent = err.message;
        }
        banner.classList.add('show');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } finally {
        submit.disabled = false;
        submit.textContent = mode === 'edit' ? 'Save changes' : 'Post listing';
      }
    });
  }

  async function renderPostPage(params, query) {
    setPageTitle('Post an item', 'Create a new marketplace or lost-and-found listing');
    if (!state.token) {
      setAppView(
        '<div class="panel"><div class="panel-body">' +
          '<div class="inline-alert error">Your session has expired. Please log in to post an item.</div>' +
          '<p style="margin-top:14px;"><a class="btn btn-primary" href="#/login">Go to login</a></p>' +
        '</div></div>'
      );
      return;
    }
    const presetType = (query && query.type) || 'sale';
    const initial = { type: ['sale','lost','found'].includes(presetType) ? presetType : 'sale' };
    setAppView(listingFormHtml('create', initial));
    wireListingForm('create', initial);
  }

  async function renderEditListing(params) {
    const id = params.id;
    setPageTitle('Edit listing', 'Update your listing details');
    setAppView(loadingHtml('Loading listing...'));
    try {
      const data = await apiGet('/api/listings/' + encodeURIComponent(id));
      const item = data.listing;
      if (!item) throw new Error('Listing not found.');
      if (!item.can_manage) {
        setAppView('<div class="panel"><div class="panel-body"><div class="inline-alert error">You do not have permission to edit this listing.</div></div></div>');
        return;
      }
      // For edit we need the contact phone; detail endpoint returns it for logged-in users (and owner).
      // If missing for some reason, keep empty.
      setPageTitle('Edit listing', item.title);
      setAppView(listingFormHtml('edit', item));
      wireListingForm('edit', item);
    } catch (err) {
      setAppView('<div class="panel"><div class="panel-body"><div class="inline-alert error">' + escapeHtml(err.message) + '</div><p style="margin-top:14px;"><a class="btn btn-outline" href="#/my-listings">Back to My listings</a></p></div></div>');
    }
  }

  // -------------------------
  // View: My listings
  // -------------------------
  async function renderMyListings() {
    setPageTitle('My listings', 'Manage the items you have posted');
    setAppView(loadingHtml('Loading your listings...'));
    try {
      const data = await apiGet('/api/listings/mine');
      const items = data.listings || [];
      if (!items.length) {
        setAppView(
          '<div class="page-header"><div class="page-header-left"><p class="page-subheading" style="margin-top:0">You have not posted any listings yet.</p></div><div><a class="btn btn-accent" href="#/post">Post an item</a></div></div>' +
          emptyStateHtml(ICONS.box, 'No listings yet', 'When you post an item for sale or report a lost/found item, it will appear here.', '<a class="btn btn-primary" href="#/post">Post an item</a>')
        );
        return;
      }

      const rows = items.map(item => {
        const thumb = item.photo_url
          ? '<img class="table-thumb" src="' + escapeAttr(item.photo_url) + '" alt="">'
          : '<div class="table-thumb-placeholder">' + ICONS.photo + '</div>';
        const statusClass = item.status === 'open' ? 'status-open' : 'status-closed';
        const price = item.type === 'sale' ? escapeHtml(fmtPrice(item.price)) : '<span class="muted">-</span>';
        return '<tr>' +
          '<td>' + thumb + '</td>' +
          '<td>' +
            '<div class="table-title">' + escapeHtml(item.title) + '</div>' +
            '<div class="table-sub">' + escapeHtml(typeLabel(item.type)) + ' ? ' + escapeHtml(item.category || '') + '</div>' +
          '</td>' +
          '<td>' + price + '</td>' +
          '<td><span class="status-pill ' + statusClass + '">' + escapeHtml(item.status) + '</span></td>' +
          '<td>' + escapeHtml(fmtDate(item.created_at)) + '</td>' +
          '<td>' +
            '<div class="table-actions">' +
              '<a class="btn btn-outline btn-sm" href="#/listing/' + encodeURIComponent(String(item.id)) + '">View</a>' +
              '<a class="btn btn-outline btn-sm" href="#/listing/' + encodeURIComponent(String(item.id)) + '/edit">Edit</a>' +
              '<button class="btn btn-outline btn-sm" data-action="toggle" data-id="' + escapeAttr(String(item.id)) + '" data-status="' + escapeAttr(item.status) + '">' + (item.status === 'open' ? 'Close' : 'Reopen') + '</button>' +
              '<button class="btn btn-danger btn-sm" data-action="delete" data-id="' + escapeAttr(String(item.id)) + '">Delete</button>' +
            '</div>' +
          '</td>' +
        '</tr>';
      }).join('');

      setAppView(
        '<div class="page-header">' +
          '<div class="page-header-left"><p class="page-subheading" style="margin-top:0">View and manage all your posted listings.</p></div>' +
          '<div><a class="btn btn-accent" href="#/post">Post an item</a></div>' +
        '</div>' +
        '<div class="panel">' +
          '<div class="table-wrap">' +
            '<table class="data-table">' +
              '<thead><tr>' +
                '<th>Photo</th><th>Listing</th><th>Price</th><th>Status</th><th>Posted</th><th>Actions</th>' +
              '</tr></thead>' +
              '<tbody>' + rows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>'
      );

      qsa('[data-action="toggle"]', qs('#app-view')).forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const status = btn.getAttribute('data-status');
          const next = status === 'open' ? 'closed' : 'open';
          const ok = await openModal({
            title: next === 'closed' ? 'Close listing?' : 'Reopen listing?',
            body: next === 'closed' ? 'This listing will be hidden from browse pages. You can reopen it later.' : 'This listing will be visible on browse pages again.',
            confirmText: next === 'closed' ? 'Close listing' : 'Reopen listing',
            cancelText: 'Cancel',
            danger: next === 'closed'
          });
          if (!ok) return;
          btn.disabled = true;
          try {
            await apiPatch('/api/listings/' + encodeURIComponent(id) + '/status', { status: next });
            showToast(next === 'closed' ? 'Listing closed.' : 'Listing reopened.', 'success');
            renderMyListings();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });

      qsa('[data-action="delete"]', qs('#app-view')).forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const ok = await openModal({
            title: 'Delete listing?',
            body: 'This will permanently delete the listing. This action cannot be undone.',
            confirmText: 'Delete',
            cancelText: 'Cancel',
            danger: true
          });
          if (!ok) return;
          btn.disabled = true;
          try {
            await apiDelete('/api/listings/' + encodeURIComponent(id));
            showToast('Listing deleted.', 'success');
            renderMyListings();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });
    } catch (err) {
      setAppView('<div class="inline-alert error">' + escapeHtml(err.message) + '</div>');
    }
  }

  // -------------------------
  // View: Profile
  // -------------------------
  async function renderProfile() {
    setPageTitle('My profile', 'Your account information');
    const u = state.user;
    if (!u) { navigate('#/login'); return; }
    setAppView(
      '<div class="profile-card">' +
        '<div class="profile-header">' +
          '<div class="profile-avatar">' + escapeHtml(initials(u.full_name)) + '</div>' +
          '<div>' +
            '<div class="profile-name">' + escapeHtml(u.full_name) + '</div>' +
            '<div class="profile-email">' + escapeHtml(u.email) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="profile-body">' +
          profileRow('Role', capitalize(u.role)) +
          profileRow('Phone', u.phone || '-') +
          profileRow('Email verified', u.email_verified ? 'Yes' : 'No') +
          profileRow('Member since', fmtDateTime(u.created_at)) +
        '</div>' +
      '</div>' +
      '<div style="margin-top:20px; max-width:720px;">' +
        '<div class="notice-bar"><strong>Note:</strong> Your contact phone number is shown on listings you post, so other DAUST members can reach you.</div>' +
      '</div>'
    );
  }

  function profileRow(label, value) {
    return '<div class="profile-row"><span class="profile-label">' + escapeHtml(label) + '</span><span class="profile-value">' + escapeHtml(value) + '</span></div>';
  }

  // -------------------------
  // View: Admin listings
  // -------------------------
  async function renderAdminListings() {
    setPageTitle('Manage listings', 'Review and moderate all listings');
    setAppView(loadingHtml('Loading all listings...'));
    try {
      const data = await apiGet('/api/admin/listings');
      const items = data.listings || [];
      if (!items.length) {
        setAppView(
          '<div class="page-header"><div class="page-header-left"><p class="page-subheading" style="margin-top:0">No listings have been posted yet.</p></div></div>' +
          emptyStateHtml(ICONS.box, 'No listings', 'Listings posted by members will appear here.')
        );
        return;
      }

      const rows = items.map(item => {
        const statusClass = item.status === 'open' ? 'status-open' : 'status-closed';
        const owner = escapeHtml(item.owner_name || '') + '<div class="table-sub">' + escapeHtml(item.owner_email || '') + '</div>';
        return '<tr>' +
          '<td>' +
            '<div class="table-title">' + escapeHtml(item.title) + '</div>' +
            '<div class="table-sub">' + escapeHtml(typeLabel(item.type)) + ' ? ' + escapeHtml(item.category || '') + '</div>' +
          '</td>' +
          '<td>' + owner + '</td>' +
          '<td><span class="status-pill ' + statusClass + '">' + escapeHtml(item.status) + '</span></td>' +
          '<td>' + escapeHtml(fmtDate(item.created_at)) + '</td>' +
          '<td>' +
            '<div class="table-actions">' +
              '<a class="btn btn-outline btn-sm" href="#/listing/' + encodeURIComponent(String(item.id)) + '">View</a>' +
              '<button class="btn btn-outline btn-sm" data-action="toggle" data-id="' + escapeAttr(String(item.id)) + '" data-status="' + escapeAttr(item.status) + '">' + (item.status === 'open' ? 'Close' : 'Reopen') + '</button>' +
              '<button class="btn btn-danger btn-sm" data-action="delete" data-id="' + escapeAttr(String(item.id)) + '">Delete</button>' +
            '</div>' +
          '</td>' +
        '</tr>';
      }).join('');

      setAppView(
        '<div class="page-header"><div class="page-header-left"><p class="page-subheading" style="margin-top:0">All listings posted by DAUST members.</p></div></div>' +
        '<div class="panel"><div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Listing</th><th>Owner</th><th>Status</th><th>Posted</th><th>Actions</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div></div>'
      );

      qsa('[data-action="toggle"]', qs('#app-view')).forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const status = btn.getAttribute('data-status');
          const next = status === 'open' ? 'closed' : 'open';
          const ok = await openModal({
            title: next === 'closed' ? 'Close listing?' : 'Reopen listing?',
            body: next === 'closed' ? 'This listing will be hidden from browse pages.' : 'This listing will be visible on browse pages again.',
            confirmText: next === 'closed' ? 'Close listing' : 'Reopen listing',
            cancelText: 'Cancel',
            danger: next === 'closed'
          });
          if (!ok) return;
          btn.disabled = true;
          try {
            await apiPatch('/api/admin/listings/' + encodeURIComponent(id), { status: next });
            showToast('Listing updated.', 'success');
            renderAdminListings();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });

      qsa('[data-action="delete"]', qs('#app-view')).forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const ok = await openModal({
            title: 'Delete listing?',
            body: 'This will permanently delete the listing. This action cannot be undone.',
            confirmText: 'Delete',
            cancelText: 'Cancel',
            danger: true
          });
          if (!ok) return;
          btn.disabled = true;
          try {
            await apiDelete('/api/admin/listings/' + encodeURIComponent(id));
            showToast('Listing deleted.', 'success');
            renderAdminListings();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });
    } catch (err) {
      setAppView('<div class="inline-alert error">' + escapeHtml(err.message) + '</div>');
    }
  }

  // -------------------------
  // View: Admin users
  // -------------------------
  async function renderAdminUsers() {
    setPageTitle('Manage users', 'View members and manage roles');
    setAppView(loadingHtml('Loading users...'));
    try {
      const data = await apiGet('/api/admin/users');
      const users = data.users || [];
      if (!users.length) {
        setAppView(emptyStateHtml(ICONS.user, 'No users', 'Registered users will appear here.'));
        return;
      }

      const rows = users.map(u => {
        const roleSelect = '<select class="form-control role-select" data-role-select data-id="' + escapeAttr(String(u.id)) + '">' +
          ['student','staff','admin'].map(r =>
            '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + capitalize(r) + '</option>'
          ).join('') +
        '</select>';
        const verified = u.email_verified
          ? '<span class="status-pill status-open">Verified</span>'
          : '<span class="status-pill status-closed">Pending</span>';
        const isSelf = state.user && Number(state.user.id) === Number(u.id);
        return '<tr>' +
          '<td>' +
            '<div class="table-title">' + escapeHtml(u.full_name) + (isSelf ? ' <span class="muted" style="font-weight:500;">(You)</span>' : '') + '</div>' +
            '<div class="table-sub">' + escapeHtml(u.email) + '</div>' +
          '</td>' +
          '<td>' + escapeHtml(u.phone || '-') + '</td>' +
          '<td>' + verified + '</td>' +
          '<td>' + roleSelect + '</td>' +
          '<td>' + escapeHtml(fmtDate(u.created_at)) + '</td>' +
        '</tr>';
      }).join('');

      setAppView(
        '<div class="page-header"><div class="page-header-left"><p class="page-subheading" style="margin-top:0">Manage DAUST member accounts and roles.</p></div></div>' +
        '<div class="panel"><div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>User</th><th>Phone</th><th>Email status</th><th>Role</th><th>Joined</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div></div>'
      );

      qsa('[data-role-select]', qs('#app-view')).forEach(sel => {
        sel.addEventListener('change', async () => {
          const id = sel.getAttribute('data-id');
          const newRole = sel.value;
          sel.disabled = true;
          try {
            await apiPatch('/api/admin/users/' + encodeURIComponent(id) + '/role', { role: newRole });
            showToast('User role updated.', 'success');
            // If admin changed their own role (should be blocked server-side), refresh
            if (state.user && String(state.user.id) === String(id)) {
              state.user.role = newRole;
              renderAuthState();
            }
          } catch (err) {
            showToast(err.message, 'error');
            renderAdminUsers();
          } finally {
            sel.disabled = false;
          }
        });
      });
    } catch (err) {
      setAppView('<div class="inline-alert error">' + escapeHtml(err.message) + '</div>');
    }
  }

  // -------------------------
  // Route table
  // -------------------------
  const ROUTES = [
    { path: '/login', render: renderLogin, public: true },
    { path: '/register', render: renderRegister, public: true },
    { path: '/verify', render: renderVerify, public: true },

    { path: '/market', render: (p, q) => renderListingsPage('sale', p, q), navKey: 'market' },
    { path: '/lost', render: (p, q) => renderListingsPage('lost', p, q), navKey: 'lost' },
    { path: '/found', render: (p, q) => renderListingsPage('found', p, q), navKey: 'found' },
    { path: '/post', render: renderPostPage, navKey: 'post' },
    { path: '/listing/:id/edit', render: renderEditListing, navKey: 'my-listings' },
    { path: '/listing/:id', render: renderListingDetail, navKey: null },
    { path: '/my-listings', render: renderMyListings, navKey: 'my-listings' },
    { path: '/profile', render: renderProfile, navKey: 'profile' },
    { path: '/admin/listings', render: renderAdminListings, navKey: 'admin/listings', admin: true },
    { path: '/admin/users', render: renderAdminUsers, navKey: 'admin/users', admin: true },
  ];

  // Compile route regexes
  ROUTES.forEach(r => {
    const compiled = routeToRegex(r.path);
    r._regex = compiled.regex;
    r._paramNames = compiled.names;
  });

  // -------------------------
  // App init
  // -------------------------
  function bindGlobalEvents() {
    const logoutBtn = qs('#logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    const mobileBtn = qs('#mobile-menu-btn');
    if (mobileBtn) mobileBtn.addEventListener('click', openSidebar);
    const closeBtn = qs('#sidebar-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
    const overlay = qs('#sidebar-overlay');
    if (overlay) overlay.addEventListener('click', closeSidebar);

    // close sidebar on nav click (mobile)
    qsa('.nav-link').forEach(link => {
      link.addEventListener('click', () => { closeSidebar(); });
    });

    window.addEventListener('hashchange', () => { handleRoute(); });
  }

  async function init() {
    bindGlobalEvents();
    await loadCurrentUser();
    renderAuthState();
    await handleRoute();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
