/* =========================================================
   GLIME — WhatsApp connect hardening (Coexistence is KEPT)
   ---------------------------------------------------------
   Problem seen in production: after Meta shows "Your account is
   connected to GLIME" the page never called the backend
   (whatsapp-connection / action "complete"), so nothing was saved.

   What this file changes (same Meta config as before:
   featureType = whatsapp_business_app_onboarding, sessionInfoVersion = 3):
   1. The Meta SDK and the one-time signup state are prepared BEFORE the
      tap on "Continue with Meta", so FB.login() runs directly inside
      the tap. Browsers block or detach a popup that is opened after
      a network wait, and then the result never comes back.
   2. Every step shows its real result in the connect dialog (Meta
      cancel / error events, "no code returned", server error text)
      instead of failing silently.
   3. Meta messages from m.facebook.com / business.facebook.com are
      accepted too (the old check only allowed www / web).
   4. If Meta returns to this page with ?code=..., the pending signup
      is completed from that code.
   5. The connect dialog explains Coexistence and has an optional form
      that pre-fills Meta's business screen (extras.setup.business).
   6. Warnings (payment, verification, display name, billing currency)
      are shown on the page, read from the database function
      get_my_whatsapp_health (saved at connect and by the daily check).
   ========================================================= */
(function () {
  'use strict';
  if (window.__glimeWaConnectFix) return;
  window.__glimeWaConnectFix = true;

  var FB_APP_ID = '1682940610216509';   /* same value as whatsapp-sales-specialist.js */
  var FB_VERSION = 'v26.0';             /* same value as whatsapp-sales-specialist.js */
  var LS_KEY = 'glime_wa_connect_attempt';
  var LOG_KEY = 'glime_wa_connect_log';
  var MAX_AGE = 9 * 60 * 1000;          /* the server state lives 10 minutes */

  var prep = null;
  var prepping = null;
  var sdkPromise = null;
  var fbInited = false;
  var callbackFired = false;
  var completing = false;
  var finishWatch = null;
  var info = { coexistence: false, waba_id: null, phone_number_id: null, finished: false };

  function $(id) { return document.getElementById(id); }
  function noop() {}
  function errText(e) {
    return String((e && e.message) || e || 'Something went wrong').replace(/^[A-Z][A-Z_]{3,}:\s*/, '');
  }
  function log(t) {
    try {
      var a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      a.push(new Date().toISOString().slice(11, 19) + ' ' + t);
      localStorage.setItem(LOG_KEY, JSON.stringify(a.slice(-30)));
    } catch (e) {}
    try { console.info('[GLIME WA connect]', t); } catch (e) {}
  }
  function say(t, bad) {
    var el = $('connectStatus');
    if (el) { el.textContent = t; el.style.color = bad ? '#ff6472' : ''; }
    log(t);
  }
  function resetBtn(label) {
    var b = $('startConnect');
    if (!b) return;
    b.disabled = false;
    if (label) b.textContent = label;
  }
  function fresh(p) { return !!p && Date.now() - p.at < MAX_AGE; }
  function saveAttempt(state) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ state: state, at: Date.now(), info: info }));
    } catch (e) {}
  }
  function backend(body) {
    var G = window.GWA;
    if (!G || typeof G.fn !== 'function') {
      return Promise.reject(new Error('GLIME is still loading. Please try again in a moment.'));
    }
    return G.fn('whatsapp-connection', body);
  }

  /* ---- Coexistence note + optional business details in the dialog ---- */
  function addStyles() {
    var s = document.createElement('style');
    s.textContent =
      '#connectModal .modal-card{max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow-y:auto}' +
      '.wa-coex{margin:12px 0;padding:10px 12px;border-left:3px solid #25d366;text-align:left;font-size:13px;line-height:1.5}' +
      '.wa-pre{margin:12px 0;text-align:left;font-size:13px}' +
      '.wa-pre label{display:block;margin-top:8px}' +
      '.wa-pre input{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border-radius:8px;' +
        'border:1px solid rgba(128,128,128,.45);background:transparent;color:inherit;font:inherit;font-size:16px}' +
      '#waHealth{margin:8px 12px;padding:10px 14px;border:1px solid #e0a100;border-radius:10px;font-size:13px;' +
        'line-height:1.5;max-height:28vh;overflow-y:auto;flex:none}' +
      '#waHealth summary{cursor:pointer;font-weight:700}' +
      '#waHealth ul{margin:6px 0;padding-left:18px}' +
      '#waHealth a{color:inherit;text-decoration:underline}';
    document.head.appendChild(s);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  function field(parent, id, label, type, placeholder) {
    var l = el('label', '', label);
    var i = el('input');
    i.id = id; i.type = type; i.placeholder = placeholder; i.autocomplete = 'off';
    l.appendChild(i);
    parent.appendChild(l);
  }
  function buildDialog() {
    var btn = $('startConnect');
    if (!btn || $('waPre')) return;

    var note = el('div', 'wa-coex');
    note.appendChild(el('b', '', 'Use WhatsApp in both places. '));
    note.appendChild(document.createTextNode(
      'With Coexistence, keep using your existing WhatsApp Business app number on your phone while GLIME helps you reply to customers from the same number.'));

    var box = el('div', 'wa-pre');
    box.id = 'waPre';
    box.appendChild(el('div', '', 'Optional: fill all three and Meta’s business screen is filled in for you (India).'));
    field(box, 'waBizName', 'Business name', 'text', 'As on your business documents');
    field(box, 'waBizEmail', 'Business email', 'email', 'name@example.com');
    field(box, 'waBizWeb', 'Website or business page link', 'url', 'https://');

    btn.parentNode.insertBefore(note, btn);
    btn.parentNode.insertBefore(box, btn);
  }
  function fillFromAccount() {
    var G = window.GWA;
    if (!G || !G.sb || !G.st || !G.st.clientId) return;
    G.sb.from('client_data').select('business_name,email')
      .eq('client_id', G.st.clientId).maybeSingle()
      .then(function (r) {
        var d = r && r.data;
        if (!d) return;
        if ($('waBizName') && !$('waBizName').value) $('waBizName').value = d.business_name || '';
        if ($('waBizEmail') && !$('waBizEmail').value) $('waBizEmail').value = d.email || '';
      }, noop);
  }
  /* Read synchronously so FB.login() still runs inside the tap.
     Incomplete details never block connecting: Meta just shows an empty screen. */
  function setupData() {
    var val = function (id) { var i = $(id); return i ? i.value.trim() : ''; };
    var name = val('waBizName').slice(0, 100);
    var email = val('waBizEmail');
    var web = val('waBizWeb');
    if (web && !/^https?:\/\//i.test(web)) web = 'https://' + web;
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^https?:\/\/[^\s\/]+\.[^\s]+$/i.test(web)) return {};
    return { business: { name: name, email: email, website: web, address: { country: 'IN' } } };
  }

  /* ---- account warnings ---- */
  var ISSUE_TEXT = {
    141006: 'Payment method problem: add or replace it in WhatsApp Manager.',
    141010: 'Business verification is not complete: finish it in Meta business settings.'
  };
  function link(text, href) {
    var a = el('a', '', text);
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  function showHealth(d) {
    var old = $('waHealth');
    if (old) old.remove();
    if (!d || !d.connected) return;

    var lines = [];
    (d.issues || []).forEach(function (i) {
      var t = ISSUE_TEXT[i.code] || i.text;
      if (t && lines.indexOf(t) < 0) lines.push(t);
    });
    if (d.can_send_message === 'BLOCKED' && !lines.length) lines.push('Meta is blocking messages from this number.');
    if (Date.now() < Date.parse('2027-01-01T00:00:00+05:30')) {
      lines.push('If your business is billed in India, check that your WhatsApp billing currency is INR before 31 December 2026, or messages may stop.');
    }
    if (!lines.length) return;

    var blocked = d.can_send_message === 'BLOCKED';
    var box = el('details');
    box.id = 'waHealth';
    box.open = blocked; /* full list only when sending is blocked; otherwise one line */
    box.setAttribute('role', 'alert');
    box.appendChild(el('summary', '', blocked ? 'Sending is blocked. Tap to hide or show' : 'Account needs attention. Tap for details'));
    var ul = el('ul');
    lines.forEach(function (t) { ul.appendChild(el('li', '', t)); });
    box.appendChild(ul);
    box.appendChild(link('Open WhatsApp Manager', 'https://business.facebook.com/latest/whatsapp_manager/'));
    box.appendChild(document.createTextNode('  |  '));
    box.appendChild(link('Business settings', 'https://business.facebook.com/settings'));

    var ws = $('workspace');
    if (ws && ws.parentNode) ws.parentNode.insertBefore(box, ws);
  }
  var healthAsked = false;
  function checkHealth() {
    if (healthAsked) return;
    healthAsked = true;
    var G = window.GWA;
    if (!G || !G.sb) return;
    G.sb.rpc('get_my_whatsapp_health').then(function (r) {
      if (r.error) { log('health check failed: ' + errText(r.error)); return; }
      showHealth(r.data);
    }, function (e) { log('health check failed: ' + errText(e)); });
  }

  /* ---- Meta SDK (loaded early, initialised once) ---- */
  function initFb() {
    if (fbInited || !window.FB) return;
    try {
      window.FB.init({ appId: FB_APP_ID, cookie: true, xfbml: false, version: FB_VERSION });
      fbInited = true;
    } catch (e) { log('FB.init failed: ' + errText(e)); }
  }
  function loadSdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      if (window.FB && window.FB.login) { initFb(); resolve(); return; }
      var previous = window.fbAsyncInit;
      window.fbAsyncInit = function () {
        try { if (typeof previous === 'function') previous(); } catch (e) {}
        initFb();
        resolve();
      };
      var s = document.createElement('script');
      s.src = 'https://connect.facebook.net/en_US/sdk.js';
      s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
      s.onerror = function () {
        sdkPromise = null;
        reject(new Error('Could not load the Meta SDK. Check your connection and try again.'));
      };
      document.head.appendChild(s);
    });
    return sdkPromise;
  }

  /* ---- one-time signup state from the backend ---- */
  function prepare(force) {
    if (!force && fresh(prep)) return Promise.resolve(prep);
    if (!force && prepping) return prepping;
    prepping = backend({ action: 'start' }).then(function (d) {
      prepping = null;
      if (!d || !d.state || !d.config_id) throw new Error('Meta configuration is missing on the server.');
      prep = { state: d.state, config_id: d.config_id, at: Date.now() };
      return prep;
    }, function (e) {
      prepping = null;
      throw e;
    });
    return prepping;
  }
  function ready() {
    return !!(window.FB && window.FB.login && fbInited && fresh(prep));
  }

  /* ---- finish: send the one-time code to the backend ---- */
  function complete(code, state) {
    if (completing) return;
    completing = true;
    clearTimeout(finishWatch);
    say('Verifying Meta connection…');
    backend({
      action: 'complete',
      code: code,
      state: state,
      waba_id: info.waba_id,
      phone_number_id: info.phone_number_id,
      coexistence: info.coexistence
    }).then(function () {
      say(info.coexistence
        ? 'WhatsApp connected. You can keep using the WhatsApp Business app on your phone too.'
        : 'WhatsApp connected successfully.');
      try { localStorage.removeItem(LS_KEY); } catch (e) {}
      setTimeout(function () { location.reload(); }, info.coexistence ? 3000 : 800);
    }, function (e) {
      completing = false;
      prep = null;
      say(errText(e), true);
      resetBtn('Continue with Meta →');
    });
  }

  /* ---- open Meta signup directly inside the tap ---- */
  function launch() {
    var st = prep;
    prep = null; /* the state is single use */
    info = { coexistence: false, waba_id: null, phone_number_id: null, finished: false };
    callbackFired = false;
    saveAttempt(st.state);
    var btn = $('startConnect');
    if (btn) btn.disabled = true;
    say('Meta signup opened. Finish it there, then come back to this tab.');

    window.FB.login(function (resp) {
      callbackFired = true;
      var code = resp && resp.authResponse && resp.authResponse.code;
      log('FB.login callback status=' + (resp && resp.status) + ' code=' + (code ? 'yes' : 'no'));
      if (code) { complete(code, st.state); return; }
      if (info.finished) {
        say('Meta finished the signup but did not return the authorization code to this page. Keep this tab open and try again once.', true);
      } else {
        say('Meta signup was closed before it finished (status: ' + ((resp && resp.status) || 'none') + ').', true);
      }
      resetBtn('Continue with Meta →');
    }, {
      config_id: st.config_id,
      response_type: 'code',
      override_default_response_type: true,
      /* Coexistence — unchanged; setup now carries the optional business details */
      extras: { setup: setupData(), featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' }
    });
  }

  function onStartTap() {
    if (completing) return;
    if (ready()) { launch(); return; }
    /* not ready yet: prepare now, then ask for one more tap so the popup
       is opened by the tap itself and is not blocked */
    var btn = $('startConnect');
    if (btn) btn.disabled = true;
    say('Preparing secure Meta signup…');
    Promise.all([loadSdk(), prepare(true)]).then(function () {
      resetBtn('Open Meta signup →');
      say('Ready. Tap "Open Meta signup" once more.');
    }, function (e) {
      resetBtn('Continue with Meta →');
      say(errText(e), true);
    });
  }

  /* the capture listener runs before the page's own click handler */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('#startConnect') : null;
    if (!t) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    onStartTap();
  }, true);

  /* warm up when the connect dialog is opened */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('#connectBtn') : null;
    if (!t) return;
    fillFromAccount();
    loadSdk().catch(noop);
    prepare(false).catch(function (err) { log('prepare failed: ' + errText(err)); });
  });

  /* ---- Meta session events (waba, phone, coexistence, cancel, error) ---- */
  window.addEventListener('message', function (ev) {
    var host = '';
    try { host = new URL(ev.origin).hostname; } catch (e) { return; }
    if (host !== 'facebook.com' && !/\.facebook\.com$/.test(host)) return;
    var m = ev.data;
    try { if (typeof m === 'string') m = JSON.parse(m); } catch (e) { return; }
    if (!m || m.type !== 'WA_EMBEDDED_SIGNUP') return;
    var d = m.data || {};
    var evName = String(m.event || '');
    if (d.waba_id) info.waba_id = String(d.waba_id);
    if (d.phone_number_id) info.phone_number_id = String(d.phone_number_id);
    if (evName === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') info.coexistence = true;

    if (evName.indexOf('FINISH') === 0) {
      info.finished = true;
      log('Meta event ' + evName);
      clearTimeout(finishWatch);
      finishWatch = setTimeout(function () {
        if (callbackFired || completing) return;
        say('Meta finished the signup but did not return the authorization code to this page. Keep this tab open and try again once.', true);
        resetBtn('Continue with Meta →');
      }, 8000);
    } else if (evName === 'CANCEL') {
      say('Meta signup was cancelled at step: ' + (d.current_step || 'unknown') + '.', true);
      resetBtn('Continue with Meta →');
    } else if (evName === 'ERROR') {
      say('Meta reported an error: ' + (d.error_message || 'unknown') + (d.error_id ? ' (id ' + d.error_id + ')' : ''), true);
      resetBtn('Continue with Meta →');
    }
  });

  /* ---- Meta returned to this page with ?code=... (redirect instead of popup) ---- */
  function recoverFromUrl() {
    var code = null;
    try {
      var q = new URLSearchParams(location.search);
      var h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
      code = q.get('code') || h.get('code');
      if (!code) return;
      var u = new URL(location.href);
      ['code', 'state', 'e2e', 'fb'].forEach(function (n) { u.searchParams.delete(n); });
      u.hash = '';
      history.replaceState({}, document.title, u.pathname + (u.search || ''));
    } catch (e) { return; }

    var a = null;
    try { a = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) {}
    var modal = $('connectModal');
    if (modal) modal.classList.remove('hidden');
    if (!a || !a.state || Date.now() - a.at > MAX_AGE + 60000) {
      say('Meta returned to GLIME, but the signup session had expired. Tap Continue with Meta and try again.', true);
      return;
    }
    if (a.info) {
      info.waba_id = a.info.waba_id || null;
      info.phone_number_id = a.info.phone_number_id || null;
      info.coexistence = a.info.coexistence === true;
    }
    log('code received from URL');
    complete(code, a.state);
  }

  addStyles();
  buildDialog();
  document.addEventListener('gwa:ready', checkHealth);
  if (window.GWA && window.GWA.st && window.GWA.st.booted) checkHealth();
  loadSdk().catch(noop);
  recoverFromUrl();
})();
