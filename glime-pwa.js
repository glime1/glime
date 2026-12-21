
/* =========================================================
   GLIME PWA
   ---------------------------------------------------------
   Makes glime.online installable as an app.

   - adds the web app manifest link and theme colour
   - registers the service worker (/sw.js)
   - adds a permanent "Install App" item to the client sidebar
   - tracks unique install funnel events through Supabase
   - tracks actual install completion separately
   - on dashboard.html only: shows install banner
   - standalone mode adds "glime-standalone" to <html>
   - inside the Android app, billing links open in the browser

   No login, data or payment logic lives here.

   Public API: GLIME_PWA.install() / isStandalone()
   ========================================================= */
(function () {
  'use strict';
  if (window.GLIME_PWA) return;

  var THEME = '#071016';
  var DISMISS_KEY = 'glime_pwa_install_dismissed_v2';
  var DAY = 24 * 60 * 60 * 1000;
  var STYLE_ID = 'glimePwaStyle';
  var MENU_ID = 'gasInstallApp';

  var deferred = null;
  var bar = null;

  /* ---- Install tracking -------------------------------------- */

  var INSTALL_TRACKING_ENDPOINT =
    'https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/website-install-tracking';

  var VISITOR_KEY = 'glime_visitor_id';

  function getVisitorId() {
    try {
      var id = localStorage.getItem(VISITOR_KEY);

      if (!id) {
        if (window.crypto && crypto.randomUUID) {
          id = crypto.randomUUID();
        } else {
          id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            var r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 3 | 8)).toString(16);
          });
        }

        localStorage.setItem(VISITOR_KEY, id);
      }

      return id;
    } catch (e) {
      return null;
    }
  }

  function trackInstallEvent(eventName) {
    var visitorId = getVisitorId();
    if (!visitorId) return;

    try {
      fetch(INSTALL_TRACKING_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          visitor_id: visitorId,
          event_name: eventName,
          page: (location.pathname || '/').slice(0, 160)
        }),
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---- helpers ----------------------------------------------- */

  function lsGet(k) {
    try { return localStorage.getItem(k); }
    catch (e) { return null; }
  }

  function lsSet(k, v) {
    try { localStorage.setItem(k, v); }
    catch (e) {}
  }

  function isStandalone() {
    try {
      if (
        window.matchMedia &&
        window.matchMedia('(display-mode: standalone)').matches
      ) return true;
    } catch (e) {}

    return window.navigator.standalone === true;
  }

  function isDashboard() {
    return /\/dashboard(\.html)?$/i.test(location.pathname);
  }

  function hasSidebar() {
    return !!document.getElementById('gasSidebar');
  }

  function isIOS() {
    var ua = navigator.userAgent || '';

    return /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' &&
       navigator.maxTouchPoints > 1);
  }

  function dismissed() {
    var until = Number(lsGet(DISMISS_KEY));
    return !!until && Date.now() < until;
  }

  function dismissFor(days) {
    lsSet(DISMISS_KEY, String(Date.now() + days * DAY));
  }

  function whenBody(fn) {
    if (document.body) {
      fn();
      return;
    }

    document.addEventListener('DOMContentLoaded', fn, { once: true });
  }

  /* ---- manifest, colours, service worker --------------------- */

  function addMeta(name, content) {
    if (document.querySelector('meta[name="' + name + '"]')) return;

    var m = document.createElement('meta');
    m.name = name;
    m.content = content;

    (document.head || document.documentElement).appendChild(m);
  }

  function setupHead() {
    if (!document.querySelector('link[rel="manifest"]')) {
      var l = document.createElement('link');
      l.rel = 'manifest';
      l.href = '/manifest.json';

      (document.head || document.documentElement).appendChild(l);
    }

    addMeta('theme-color', THEME);
    addMeta('mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-title', 'GLIME');
  }

  function registerWorker() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

    var go = function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .catch(function () {});
    };

    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  }

  /* ---- install banner / help ------------------------------- */

  var CSS = [
    '.gpw{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));transform:translate(-50%,24px);width:min(520px,calc(100% - 24px));z-index:2147481000;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:12px 14px;background:#101b29;color:#f4fbfd;border:1px solid rgba(184,222,234,.16);border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.55);font-family:Manrope,Arial,sans-serif;opacity:0;transition:opacity .22s ease,transform .22s ease}',
    '.gpw.in{opacity:1;transform:translate(-50%,0)}',
    '.gpw-ico{flex:none;width:42px;height:42px;border-radius:11px}',
    '.gpw-body{flex:1;min-width:0}',
    '.gpw-t{font-size:.88rem;font-weight:800;letter-spacing:-.01em;margin-bottom:2px}',
    '.gpw-m{color:#9cabb9;font-size:.76rem;line-height:1.45}',
    '.gpw-act{display:flex;gap:8px;flex:none}',
    '.gpw-btn{min-height:40px;border:1px solid rgba(184,222,234,.16);background:transparent;color:#f4fbfd;border-radius:10px;padding:8px 13px;font:inherit;font-size:.76rem;font-weight:800;cursor:pointer;white-space:nowrap}',
    '.gpw-btn:focus-visible{outline:2px solid #52e8ff;outline-offset:2px}',
    '.gpw-btn.ok{background:linear-gradient(105deg,#50f5a8,#52e8ff);color:#031014;border:0}',
    '@media(max-width:480px){.gpw{flex-wrap:wrap}.gpw-act{width:100%}.gpw-btn{flex:1}}',
    '.gpw-gate{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:#071016;color:#f4fbfd;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;font-family:Manrope,Arial,sans-serif}',
    '.gpw-gate-box{width:100%;max-width:380px;text-align:center}',
    '.gpw-gate-box h2{margin:0 0 10px;font-size:1.25rem;letter-spacing:-.01em}',
    '.gpw-gate-box p{margin:0 0 20px;color:#9cabb9;font-size:.9rem;line-height:1.55}',
    '.gpw-gate-box .gpw-btn{display:block;width:100%;margin-top:10px;min-height:46px;font-size:.88rem}',
    '@media(prefers-reduced-motion:reduce){.gpw{transition:none}}'
  ].join('');

  function el(tag, cls, text) {
    var n = document.createElement(tag);

    if (cls) n.className = cls;
    if (text != null) n.textContent = text;

    return n;
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;

    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;

    (document.head || document.documentElement).appendChild(s);
  }

  function hideBar() {
    if (!bar) return;

    var b = bar;
    bar = null;
    b.classList.remove('in');

    setTimeout(function () {
      if (b.parentNode) b.parentNode.removeChild(b);
    }, 240);
  }

  /* ---- real install prompt ---------------------------------- */

  function install() {
    if (!deferred) return Promise.resolve(false);

    var d = deferred;
    deferred = null;

    try {
      d.prompt();
    } catch (e) {
      return Promise.resolve(false);
    }

    return Promise.resolve(d.userChoice)
      .then(function (c) {
        var accepted = !!(c && c.outcome === 'accepted');

        trackInstallEvent(
          accepted
            ? 'install_prompt_accepted'
            : 'install_prompt_dismissed'
        );

        return accepted;
      })
      .catch(function () {
        trackInstallEvent('install_prompt_dismissed');
        return false;
      });
  }

  /* ---- banner ----------------------------------------------- */

  function showBar(mode, force) {
    if (!document.body || isStandalone()) return;

    if (!force && (!isDashboard() || dismissed())) return;

    if (bar) hideBar();

    ensureStyle();

    if (mode !== 'install') {
      trackInstallEvent('manual_install_instructions_shown');
    }

    bar = el('div', 'gpw');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Install the GLIME app');

    var ico = el('img', 'gpw-ico');
    ico.src = '/icons/icon.svg';
    ico.alt = '';
    ico.width = 42;
    ico.height = 42;

    bar.appendChild(ico);

    var msg = 'Open GLIME from your home screen like any other app.';

    if (mode === 'ios') {
      msg = 'Tap the Share button, then choose Add to Home Screen.';
    }

    if (mode === 'manual') {
      msg = 'Open your browser menu (\u22EE) and tap Install app or Add to Home screen.';
    }

    var body = el('div', 'gpw-body');

    body.appendChild(el('div', 'gpw-t', 'Install the GLIME app'));
    body.appendChild(el('div', 'gpw-m', msg));

    bar.appendChild(body);

    var act = el('div', 'gpw-act');

    var later = el(
      'button',
      'gpw-btn',
      mode === 'install' ? 'Not now' : 'Got it'
    );

    later.type = 'button';

    later.addEventListener('click', function () {
      if (!force) dismissFor(mode === 'install' ? 7 : 30);
      hideBar();
    });

    act.appendChild(later);

    if (mode === 'install') {
      var go = el('button', 'gpw-btn ok', 'Install');
      go.type = 'button';

      go.addEventListener('click', function () {
        trackInstallEvent('install_button_clicked');

        install().then(function (accepted) {
          if (!accepted && !force) dismissFor(7);
          hideBar();
        });
      });

      act.appendChild(go);
    }

    bar.appendChild(act);

    document.body.appendChild(bar);

    requestAnimationFrame(function () {
      if (bar) bar.classList.add('in');
    });
  }

  /* ---- permanent sidebar item ------------------------------- */

  var DL_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M12 4v11"/><path d="M7.5 11 12 15.5 16.5 11"/><path d="M5 20h14"/></svg>';

  function removeMenuItem() {
    var n = document.getElementById(MENU_ID);

    if (n && n.parentNode) {
      n.parentNode.removeChild(n);
    }
  }

  function onMenuClick(e) {
    e.preventDefault();

    trackInstallEvent('install_button_clicked');

    if (
      window.GlimeAppShell &&
      window.GlimeAppShell.close
    ) {
      window.GlimeAppShell.close();
    }

    if (isStandalone()) {
      removeMenuItem();
      return;
    }

    if (deferred) {
      install().then(function (accepted) {
        if (accepted) removeMenuItem();
      });

      return;
    }

    showBar(isIOS() ? 'ios' : 'manual', true);
  }

  function addMenuItem() {
    if (isStandalone() || document.getElementById(MENU_ID)) return;

    var nav = document.querySelector('#gasSidebar .gas-nav');
    if (!nav) return;

    var groups = nav.querySelectorAll('.gas-group');
    var group = groups.length
      ? groups[groups.length - 1]
      : nav;

    var a = document.createElement('a');

    a.className = 'gas-link';
    a.id = MENU_ID;
    a.href = '#';
    a.setAttribute('data-label', 'Install App');

    a.innerHTML =
      DL_ICON + '<span class="gas-label">Install App</span>';

    a.addEventListener('click', onMenuClick);

    group.appendChild(a);
  }

  /* ---- billing opens in the real browser (Android app) ------ */
  /* Payments stay on the website. Inside the installed app, any
     link to billing.html is handed to Chrome instead. Chrome and
     the app share the same login, so the client stays signed in. */

  var BILLING_RE = /\/billing(\.html)?\/?$/i;

  function isAndroidApp() {
    return isStandalone() && /Android/i.test(navigator.userAgent || '');
  }

  function isBillingUrl(u) {
    return !!u && u.origin === location.origin && BILLING_RE.test(u.pathname);
  }

  function openInBrowser(href) {
    var u;

    try { u = new URL(href, location.href); }
    catch (e) { return; }

    location.href = 'intent://' + u.host + u.pathname + u.search + u.hash +
      '#Intent;scheme=https;package=com.android.chrome;' +
      'S.browser_fallback_url=' + encodeURIComponent(u.href) + ';end';
  }

  document.addEventListener('click', function (e) {
    if (!isAndroidApp()) return;

    var a = e.target && e.target.closest
      ? e.target.closest('a[href]')
      : null;

    if (!a) return;

    var u;

    try { u = new URL(a.getAttribute('href'), location.href); }
    catch (err) { return; }

    if (!isBillingUrl(u)) return;

    e.preventDefault();
    e.stopPropagation();

    openInBrowser(u.href);
  }, true);

  /* If billing.html is reached some other way (a script redirect,
     a saved link), cover it with a one-tap "open in browser" screen. */
  function showBillingGate() {
    if (!isAndroidApp() || !BILLING_RE.test(location.pathname)) return;
    if (document.getElementById('gpwBillingGate')) return;

    ensureStyle();

    var gate = el('div', 'gpw-gate');
    gate.id = 'gpwBillingGate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');

    var box = el('div', 'gpw-gate-box');

    box.appendChild(el('h2', '', 'Payments open in your browser'));
    box.appendChild(el(
      'p',
      '',
      'Billing and plans are managed on the GLIME website. Tap below to continue, and come back to the app when you are done.'
    ));

    var go = el('button', 'gpw-btn ok', 'Open billing in browser');
    go.type = 'button';

    go.addEventListener('click', function () {
      openInBrowser(location.href);
    });

    var back = el('button', 'gpw-btn', 'Back to app');
    back.type = 'button';

    back.addEventListener('click', function () {
      location.href = '/dashboard.html';
    });

    box.appendChild(go);
    box.appendChild(back);
    gate.appendChild(box);

    document.body.appendChild(gate);
  }

  /* ---- start ------------------------------------------------ */

  window.GLIME_PWA = {
    install: install,
    isStandalone: isStandalone
  };

  if (isStandalone()) {
    document.documentElement.classList.add('glime-standalone');
    trackInstallEvent('install_completed');
  }

  setupHead();
  registerWorker();

  window.addEventListener('beforeinstallprompt', function (e) {
    if (!isDashboard() && !hasSidebar()) return;

    e.preventDefault();
    deferred = e;

    if (isDashboard()) {
      whenBody(function () {
        showBar('install');
      });
    }
  });

  window.addEventListener('appinstalled', function () {
    trackInstallEvent('install_completed');

    deferred = null;
    hideBar();
    removeMenuItem();
  });

  whenBody(addMenuItem);
  whenBody(showBillingGate);

  if (isIOS() && !isStandalone() && isDashboard()) {
    whenBody(function () {
      setTimeout(function () {
        showBar('ios');
      }, 2500);
    });
  }

})();
 
