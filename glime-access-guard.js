/* =========================================================
   GLIME ACCESS GUARD
   ---------------------------------------------------------
   Protects client pages in three steps:
   1. Not signed in                      -> login.html
   2. Signed in, but no client account   -> signup.html?complete=1
   3. Client whose trial or plan ended   -> dashboard.html, which shows
      the "Choose a GLIME plan to continue" screen.

   This file only controls what the visitor SEES. The real lock is in
   the database: row level security, the function
   public.glime_user_access_ok() and the restrictive policy
   "glime_active_access_required". Even if this file is removed or
   bypassed, the database still has to protect the data.

   dashboard.html gets steps 1 and 2 only, so an expired client can
   still open it and renew. Billing, support and data pages stay open.

   Safe by design:
   - A network error, server error or timeout: the page is shown as
     normal (the database still protects the data).
   - Only a clear answer from the server sends a signed-in person away.
   - A "true" answer is remembered for 60 seconds in this tab, per user.
========================================================= */
(function () {
  'use strict';
  if (window.__glimeAccessGuard) return;
  window.__glimeAccessGuard = true;

  var SUPABASE_URL = 'https://ufoulgbiqgjriwapuopc.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
  var ADMIN_ID = 'c21669ee-04e2-4d8a-9ad2-98b969db57a3';
  var ADMIN_EMAIL = 'admin@glime.online';
  var CACHE_KEY = 'glime_access_ok';
  var CACHE_MS = 60000;
  var WAIT_MS = 4000;

  var OPEN_PAGES = [
    'billing', 'pay', 'packages', 'feedback',
    'data-download', 'data-deletion', 'login', 'signup',
    'consent', 'oauth-consent', 'offline', '404'
  ];

  function pageName() {
    var seg = (location.pathname.split('/').pop() || '').toLowerCase();
    if (!seg) return 'index';
    return seg.replace(/\.html$/, '');
  }

  var page = pageName();
  if (OPEN_PAGES.indexOf(page) !== -1) return;
  var checkPlan = page !== 'dashboard';

  /* The signed-in token saved by the Supabase library in this browser. */
  function storedToken() {
    try {
      var keys = Object.keys(localStorage);
      for (var i = 0; i < keys.length; i++) {
        if (!/^sb-.*-auth-token$/.test(keys[i])) continue;
        var raw = JSON.parse(localStorage.getItem(keys[i]) || 'null');
        var s = Array.isArray(raw) ? { access_token: raw[0] } : raw;
        if (s && s.currentSession) s = s.currentSession;
        if (s && typeof s.access_token === 'string' && s.access_token) return s.access_token;
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  /* User id and email inside the token (only used to ask the right question). */
  function claims(token) {
    try {
      var part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (part.length % 4) part += '=';
      return JSON.parse(atob(part)) || {};
    } catch (e) { return {}; }
  }

  /* A "true" answer from the last minute for this same user: do not even hide the page. */
  try {
    var cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    var now = storedToken();
    if (cached && cached.ok === true && now && cached.u === claims(now).sub &&
        cached.p === checkPlan && Date.now() - cached.t < CACHE_MS) return;
  } catch (e) { /* ignore */ }

  var root = document.documentElement;
  var finished = false;

  function reveal() { root.style.visibility = ''; }

  function leave(url) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    try { sessionStorage.removeItem(CACHE_KEY); } catch (e) { /* ignore */ }
    location.replace(url);
  }

  function show(uid) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (uid) {
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ok: true, u: uid, p: checkPlan, t: Date.now() })); } catch (e) { /* ignore */ }
    }
    reveal();
  }

  /* Hide the page while we ask, but never for longer than WAIT_MS. */
  root.style.visibility = 'hidden';
  var timer = setTimeout(function () { show(''); }, WAIT_MS);

  function tokenFromPageClient() {
    var c = window.supabaseClient;
    if (!c || !c.auth || typeof c.auth.getSession !== 'function') return Promise.resolve('');
    return c.auth.getSession().then(function (r) {
      return (r && r.data && r.data.session && r.data.session.access_token) || '';
    }, function () { return ''; });
  }

  function ask(path, token, body) {
    var opts = {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/json'
      },
      cache: 'no-store'
    };
    if (body) opts.body = body;
    return fetch(SUPABASE_URL + '/rest/v1/' + path, opts).then(function (res) {
      return res.ok ? res.json() : null;
    });
  }

  tokenFromPageClient().then(function (pageToken) {
    var token = pageToken || storedToken();

    /* 1. Not signed in. A sign-in link that is still being read is left alone. */
    if (!token) {
      if (/access_token=/.test(location.hash || '')) show('');
      else leave('login.html');
      return;
    }

    var me = claims(token);
    var uid = me.sub || '';
    if (!uid) { show(''); return; }
    if (uid === ADMIN_ID || String(me.email || '').toLowerCase() === ADMIN_EMAIL) { show(uid); return; }

    /* 2. Signed in: is there a client account? */
    return ask('client_data?select=client_id&limit=1&auth_user_id=eq.' + encodeURIComponent(uid), token)
      .then(function (rows) {
        if (!Array.isArray(rows)) { show(''); return; }
        if (rows.length === 0) { leave('signup.html?complete=1'); return; }
        if (!checkPlan) { show(uid); return; }

        /* 3. Trial or plan still running? */
        return ask('rpc/glime_user_access_ok', token, '{}').then(function (v) {
          if (v === false) leave('dashboard.html');
          else show(v === true ? uid : '');
        });
      });
  }).catch(function () { show(''); });
})();
