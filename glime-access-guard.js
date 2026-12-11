/* =========================================================
   GLIME ACCESS GUARD
   ---------------------------------------------------------
   Keeps clients whose free trial or plan has ended out of every
   private page. They are sent to dashboard.html, which shows the
   "Choose a GLIME plan to continue" screen.

   This file only improves what the client SEES. The real lock is in
   the database: the function public.glime_user_access_ok() and the
   restrictive policy "glime_active_access_required" on every client
   table (and the client-assets storage bucket). Even if this file is
   removed or bypassed, an expired client gets no data.

   Pages that stay open for everyone who is logged in (so an expired
   client can still renew, get support or download their data):
   dashboard, billing, pay, packages, feedback, data-download,
   data-deletion, login.

   Safe by design:
   - No session, no answer, a network error or a timeout: the page is
     shown as normal (the database still protects the data).
   - Only a clear "false" from the server sends the client away.
   - A "true" answer is remembered for 60 seconds in this tab.
========================================================= */
(function () {
  'use strict';
  if (window.__glimeAccessGuard) return;
  window.__glimeAccessGuard = true;

  var SUPABASE_URL = 'https://ufoulgbiqgjriwapuopc.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
  var RPC = '/rest/v1/rpc/glime_user_access_ok';
  var CACHE_KEY = 'glime_access_ok';
  var CACHE_MS = 60000;
  var WAIT_MS = 4000;

  var OPEN_PAGES = [
    'dashboard', 'billing', 'pay', 'packages', 'feedback',
    'data-download', 'data-deletion', 'login', 'signup',
    'consent', 'oauth-consent', 'offline', '404'
  ];

  function pageName() {
    var seg = (location.pathname.split('/').pop() || '').toLowerCase();
    if (!seg) return 'index';
    return seg.replace(/\.html$/, '');
  }

  if (OPEN_PAGES.indexOf(pageName()) !== -1) return;

  /* A "true" answer from the last minute: do not even hide the page. */
  try {
    var cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cached && cached.ok === true && Date.now() - cached.t < CACHE_MS) return;
  } catch (e) { /* ignore */ }

  var root = document.documentElement;
  var finished = false;

  function reveal() { root.style.visibility = ''; }

  function finish(allowed) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    if (allowed === false) {
      try { sessionStorage.removeItem(CACHE_KEY); } catch (e) { /* ignore */ }
      location.replace('dashboard.html');
      return;
    }
    if (allowed === true) {
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ok: true, t: Date.now() })); } catch (e) { /* ignore */ }
    }
    reveal();
  }

  /* Hide the page while we ask, but never for longer than WAIT_MS. */
  root.style.visibility = 'hidden';
  var timer = setTimeout(function () { finish(null); }, WAIT_MS);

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

  function tokenFromPageClient() {
    var c = window.supabaseClient;
    if (!c || !c.auth || typeof c.auth.getSession !== 'function') return Promise.resolve('');
    return c.auth.getSession().then(function (r) {
      return (r && r.data && r.data.session && r.data.session.access_token) || '';
    }, function () { return ''; });
  }

  tokenFromPageClient().then(function (pageToken) {
    var token = pageToken || storedToken();
    if (!token) { finish(null); return; }

    return fetch(SUPABASE_URL + RPC, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/json'
      },
      body: '{}',
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) { finish(null); return; }
      return res.json().then(function (v) {
        if (v === false) finish(false);
        else if (v === true) finish(true);
        else finish(null);
      });
    });
  }).catch(function () { finish(null); });
})();
