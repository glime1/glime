/* =========================================================
   GLIME WEBSITE WIDGET (the script a client pastes into their website)

   <script src="https://glime.online/glime-widget.js" data-key="gw_..." async></script>

   Shows a chat bubble. Visitors chat with the client's GLIME AI, which
   answers only from the client's own account data. When a visitor is
   ready to buy, the client's WhatsApp button appears in the chat.

   - Everything lives in a Shadow DOM, so it never clashes with the
     host website's styles.
   - Settings (title, colour, position) come from the server, so the
     client changes them in Others > Website Widget without touching
     the website again.
   - Backend: Edge Function glime-website-widget.
   - Optional: window.GlimeWidget.open() / .close()
========================================================= */
(function () {
  'use strict';
  if (window.__glimeWidgetLoaded) return;

  var API = 'https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/glime-website-widget';
  var PUB_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';

  var script = document.currentScript;
  if (!script) {
    var all = document.getElementsByTagName('script');
    for (var i = all.length - 1; i >= 0; i--) {
      if (/glime-widget\.js/.test(all[i].src || '') && all[i].getAttribute('data-key')) { script = all[i]; break; }
    }
  }
  var key = script ? (script.getAttribute('data-key') || '') : '';
  if (!/^gw_[a-f0-9]{24}$/.test(key)) return;
  window.__glimeWidgetLoaded = true;

  function store(get, k, v) {
    try { return get ? window.sessionStorage.getItem(k) : window.sessionStorage.setItem(k, v); } catch (e) { return null; }
  }
  function lstore(get, k, v) {
    try { return get ? window.localStorage.getItem(k) : window.localStorage.setItem(k, v); } catch (e) { return null; }
  }

  var vid = lstore(true, 'glime_w_vid');
  if (!vid) {
    vid = 'v' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    lstore(false, 'glime_w_vid', vid);
  }

  function post(body) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: PUB_KEY },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) { return { status: r.status, j: j }; });
    });
  }

  function textOn(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length !== 6) return '#ffffff';
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#0b1520' : '#ffffff';
  }

  var CSS =
    ':host{all:initial}' +
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
    '.fab{position:fixed;bottom:20px;width:58px;height:58px;border-radius:50%;border:0;background:var(--c);color:var(--ct);cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center;z-index:2147483000;transition:transform .15s}' +
    '.fab:hover{transform:scale(1.06)}' +
    '.fab:focus-visible,.send:focus-visible,.x:focus-visible{outline:3px solid rgba(37,99,235,.6);outline-offset:2px}' +
    '.right .fab,.right .panel{right:20px}.left .fab,.left .panel{left:20px}' +
    '.panel{position:fixed;bottom:90px;width:360px;max-width:calc(100vw - 24px);height:520px;max-height:calc(100vh - 110px);background:#fff;color:#1b2430;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.3);display:none;flex-direction:column;overflow:hidden;z-index:2147483000}' +
    '.panel.open{display:flex}' +
    '.hd{background:var(--c);color:var(--ct);padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px}' +
    '.hd b{font-size:15px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.x{background:transparent;border:0;color:inherit;font-size:24px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:8px}' +
    '.list{flex:1;overflow-y:auto;padding:14px;background:#f6f8fa;display:flex;flex-direction:column}' +
    '.m{max-width:84%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:8px}' +
    '.m.u{align-self:flex-end;background:var(--c);color:var(--ct);border-bottom-right-radius:4px}' +
    '.m.a{align-self:flex-start;background:#fff;border:1px solid #e3e8ee;border-bottom-left-radius:4px}' +
    '.wa{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;margin:0 0 10px;padding:10px 14px;border-radius:12px;background:#25d366;color:#04230f;font-weight:700;font-size:14px;text-decoration:none}' +
    '.wa:hover{filter:brightness(.95)}' +
    '.dots{align-self:flex-start;display:flex;gap:4px;padding:10px 12px;background:#fff;border:1px solid #e3e8ee;border-radius:14px;margin-bottom:8px}' +
    '.dots i{width:7px;height:7px;border-radius:50%;background:#9aa7b4;animation:b 1s infinite}' +
    '.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}' +
    '@keyframes b{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}' +
    '.bar{display:flex;gap:8px;padding:10px;border-top:1px solid #e3e8ee;background:#fff}' +
    '.in{flex:1;min-width:0;border:1px solid #d5dce4;border-radius:12px;padding:10px 12px;font-size:16px;color:#1b2430;background:#fff;outline:none}' +
    '.in:focus{border-color:var(--c)}' +
    '.send{border:0;border-radius:12px;background:var(--c);color:var(--ct);padding:0 14px;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.send:disabled{opacity:.5;cursor:default}' +
    '@media(max-width:480px){.panel{left:8px!important;right:8px!important;width:auto;max-width:none;bottom:86px;height:calc(100vh - 110px)}}';

  var ICON_CHAT = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.6-.8L3 20l1-4.6A8.4 8.4 0 1 1 21 11.5z"/></svg>';
  var ICON_SEND = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/></svg>';

  function start(cfg) {
    var host = document.createElement('div');
    host.id = 'glime-widget-host';
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var color = /^#[0-9a-fA-F]{6}$/.test(cfg.color) ? cfg.color : '#0e7490';
    var side = cfg.position === 'left' ? 'left' : 'right';
    var title = cfg.title || 'Chat with us';

    root.innerHTML =
      '<style>' + CSS + '</style>' +
      '<div class="' + side + '" style="--c:' + color + ';--ct:' + textOn(color) + '">' +
        '<div class="panel" role="dialog" aria-label="Chat">' +
          '<div class="hd"><b></b><button type="button" class="x" aria-label="Close chat">\u00d7</button></div>' +
          '<div class="list" aria-live="polite"></div>' +
          '<form class="bar"><input class="in" type="text" maxlength="500" placeholder="Type your message\u2026" aria-label="Your message" autocomplete="off"><button type="submit" class="send" aria-label="Send">' + ICON_SEND + '</button></form>' +
        '</div>' +
        '<button type="button" class="fab" aria-label="Open chat">' + ICON_CHAT + '</button>' +
      '</div>';
    document.body.appendChild(host);

    var q = function (s) { return root.querySelector(s); };
    var panel = q('.panel'), list = q('.list'), input = q('.in'), sendBtn = q('.send'), fab = q('.fab');
    q('.hd b').textContent = title;

    var STORE = 'glime_w_' + key;
    var msgs = [];
    var busy = false;
    try { msgs = JSON.parse(store(true, STORE) || '[]'); if (!Array.isArray(msgs)) msgs = []; } catch (e) { msgs = []; }

    function save() { store(false, STORE, JSON.stringify(msgs.slice(-30))); }
    function scroll() { list.scrollTop = list.scrollHeight; }

    function draw(m) {
      var b = document.createElement('div');
      b.className = 'm ' + (m.r === 'user' ? 'u' : 'a');
      b.textContent = m.t;
      list.appendChild(b);
      if (m.wa && /^https:\/\/wa\.me\/\d{7,15}(\?|$)/.test(m.wa.url || '')) {
        var a = document.createElement('a');
        a.className = 'wa';
        a.href = m.wa.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = m.wa.label || 'Chat on WhatsApp';
        list.appendChild(a);
      }
      scroll();
    }
    function add(r, t, wa, greeting) {
      var m = { r: r, t: t, wa: wa || null, g: greeting ? 1 : 0 };
      msgs.push(m); save(); draw(m);
    }

    if (!msgs.length) add('assistant', cfg.greeting || 'Hi! How can I help you today?', null, true);
    else msgs.forEach(draw);

    function setBusy(v) { busy = v; sendBtn.disabled = v; input.disabled = v; if (!v) input.focus(); }
    function typing(on) {
      var d = list.querySelector('.dots');
      if (on && !d) { d = document.createElement('div'); d.className = 'dots'; d.innerHTML = '<i></i><i></i><i></i>'; list.appendChild(d); scroll(); }
      if (!on && d) d.remove();
    }
    function historyForApi() {
      return msgs.filter(function (m) { return !m.g; }).slice(-9, -1).map(function (m) { return { role: m.r === 'user' ? 'user' : 'assistant', text: m.t }; });
    }

    function send(text) {
      text = String(text || '').trim().slice(0, 500);
      if (!text || busy) return;
      add('user', text);
      input.value = '';
      setBusy(true); typing(true);
      post({ action: 'chat', key: key, visitor_id: vid, message: text, history: historyForApi() })
        .then(function (res) {
          typing(false);
          var j = res && res.j;
          if (j && j.reply) add('assistant', j.reply, j.whatsapp && j.whatsapp.show ? j.whatsapp : null);
          else add('assistant', 'Sorry, something went wrong. Please try again in a moment.');
        })
        .catch(function () { typing(false); add('assistant', 'Sorry, I could not connect. Please check your internet and try again.'); })
        .then(function () { setBusy(false); });
    }

    function open() { panel.classList.add('open'); fab.setAttribute('aria-label', 'Close chat'); scroll(); setTimeout(function () { input.focus(); }, 50); }
    function close() { panel.classList.remove('open'); fab.setAttribute('aria-label', 'Open chat'); }

    fab.addEventListener('click', function () { panel.classList.contains('open') ? close() : open(); });
    q('.x').addEventListener('click', close);
    q('.bar').addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    window.GlimeWidget = { open: open, close: close };
  }

  function boot() {
    post({ action: 'config', key: key }).then(function (res) {
      if (res && res.j && res.j.ok) start(res.j);
    }).catch(function () { /* widget stays hidden if the server cannot be reached */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
