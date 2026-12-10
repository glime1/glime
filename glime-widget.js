/* =========================================================
   GLIME WEBSITE WIDGET (the script a client pastes into their website)

   <script src="https://glime.online/glime-widget.js" data-key="gw_..." async></script>

   Shows an animated chat bubble with Anaya, the GLIME AI assistant.
   Visitors chat with the client's GLIME AI, which answers only from the
   client's own account data and warmly moves them to the client's
   WhatsApp (the WhatsApp button is shown under the latest reply).

   - Everything lives in a Shadow DOM, so it never clashes with the
     host website's styles.
   - Settings (title, colour, position, button text) come from the
     server, so the client changes them in Others > Website Widget
     without touching the website again.
   - Anaya's photo (glime-library/anaya-avatar-primary.webp) blinks and
     breathes gently. If the photo cannot load, a small robot face with
     blinking eyes is shown instead.
   - The button has a friendly animation and a small hello note; the
     chat opens by itself once per visit after a few seconds.
   - Backend: Edge Function glime-website-widget.
   - Optional: window.GlimeWidget.open() / .close()
========================================================= */
(function () {
  'use strict';
  if (window.__glimeWidgetLoaded) return;

  var API = 'https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/glime-website-widget';
  var PUB_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
  var PHOTO = 'https://glime.online/glime-library/anaya-avatar-primary.webp';
  var TIP_DELAY = 2500;       // hello note appears after 2.5 seconds
  var AUTO_OPEN_DELAY = 8000; // chat opens by itself after 8 seconds (once per visit)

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
  function rgbOf(hex) {
    var h = String(hex || '').replace('#', '');
    return parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4, 6), 16);
  }

  /* Fallback face (only used if Anaya's photo cannot load): white robot head, blinking eyes. */
  var FACE =
    '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<line x1="24" y1="6" x2="24" y2="12" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle class="ant" cx="24" cy="4.6" r="2.8" fill="#ffd166"/>' +
      '<rect x="2.5" y="22" width="4.5" height="10" rx="2.2" fill="#fff" opacity=".85"/>' +
      '<rect x="41" y="22" width="4.5" height="10" rx="2.2" fill="#fff" opacity=".85"/>' +
      '<rect x="7" y="12" width="34" height="29" rx="12.5" fill="#fff"/>' +
      '<rect class="fc" x="11" y="17" width="26" height="19" rx="9.5" opacity=".13"/>' +
      '<ellipse class="fc eye" cx="18" cy="26" rx="3.1" ry="3.8"/>' +
      '<ellipse class="fc eye" cx="30" cy="26" rx="3.1" ry="3.8"/>' +
      '<circle cx="18.9" cy="24.6" r="1" fill="#fff"/><circle cx="30.9" cy="24.6" r="1" fill="#fff"/>' +
      '<path class="sk" d="M19.5 32.4c1.9 1.9 7.1 1.9 9 0" fill="none" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="13.2" cy="31" r="1.7" fill="#ff8fab" opacity=".65"/><circle cx="34.8" cy="31" r="1.7" fill="#ff8fab" opacity=".65"/>' +
    '</svg>';

  /* Anaya's photo, framed so her whole head shows, cropped to a circle. Two small skin-coloured
     eyelids sit on top of her eyes and close for a moment every few seconds, so she blinks. */
  var AV = '<span class="ph"><span class="in"><img class="pimg" src="' + PHOTO + '" alt="" draggable="false" decoding="async"><i class="lid l"></i><i class="lid r"></i></span></span>';

  var CSS =
    ':host{all:initial}' +
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
    'svg{display:block}' +
    '.fc{fill:var(--c)}.sk{stroke:var(--c)}' +
    '.eye{transform-box:fill-box;transform-origin:center;animation:blink 4.2s infinite}' +
    '.ant{animation:glow 1.8s ease-in-out infinite}' +
    '@keyframes blink{0%,91%,100%{transform:scaleY(1)}95%{transform:scaleY(.08)}}' +
    '@keyframes glow{0%,100%{opacity:1}50%{opacity:.35}}' +

    /* Anaya's photo: zoomed a little, anchored near the top so the hair and head are visible */
    '.ph{position:relative;display:block;width:100%;height:100%;border-radius:50%;overflow:hidden;background:#cfd8e3}' +
    '.ph .in{position:absolute;left:0;top:0;width:100%;height:100%;transform:scale(1.6);transform-origin:53.5% 12%;animation:breathe 5s ease-in-out infinite}' +
    '.ph img{display:block;width:100%;height:100%;object-fit:cover;user-select:none;-webkit-user-select:none;pointer-events:none}' +
    '.lid{position:absolute;width:6.2%;height:2.8%;border-radius:50%;background:radial-gradient(ellipse at 50% 30%,#d8aa95 0%,#c9967f 70%,#b98672 100%);transform-origin:50% 0;transform:rotate(7deg) scaleY(0);animation:lid 4.6s infinite;pointer-events:none}' +
    '.lid.l{left:45.8%;top:29.4%}.lid.r{left:55.9%;top:30.6%}' +
    '@keyframes lid{0%,92%,100%{transform:rotate(7deg) scaleY(0)}95%{transform:rotate(7deg) scaleY(1)}}' +
    '@keyframes breathe{0%,100%{transform:scale(1.6)}50%{transform:scale(1.66)}}' +
    '.ph.robot{background:var(--c);display:flex;align-items:center;justify-content:center}' +
    '.ph.robot svg{width:72%;height:72%}' +

    /* floating button */
    '.fab{position:fixed;bottom:20px;width:64px;height:64px;border-radius:50%;border:0;padding:0;background:var(--c);cursor:pointer;display:block;z-index:2147483000;box-shadow:0 10px 26px rgba(0,0,0,.32);animation:float 3.2s ease-in-out infinite,pulse 2.4s ease-out infinite;transition:transform .15s}' +
    '.fab:hover{transform:scale(1.08)}' +
    '.fab .face{display:block;width:100%;height:100%;padding:3px}' +
    '.fab .face .ph{border:2px solid #fff}' +
    '.fab .badge{position:absolute;top:1px;right:1px;width:15px;height:15px;border-radius:50%;background:#22c55e;border:2px solid #fff}' +
    '@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}' +
    '@keyframes pulse{0%{box-shadow:0 10px 26px rgba(0,0,0,.32),0 0 0 0 rgba(var(--rgb),.55)}70%{box-shadow:0 10px 26px rgba(0,0,0,.32),0 0 0 18px rgba(var(--rgb),0)}100%{box-shadow:0 10px 26px rgba(0,0,0,.32),0 0 0 0 rgba(var(--rgb),0)}}' +
    '.fab:focus-visible,.send:focus-visible,.x:focus-visible,.tip:focus-visible{outline:3px solid rgba(37,99,235,.65);outline-offset:2px}' +
    '.right .fab,.right .panel{right:20px}.left .fab,.left .panel{left:20px}' +

    /* hello note */
    '.tip{position:fixed;bottom:34px;max-width:min(240px,calc(100vw - 120px));background:#fff;color:#1b2430;border:0;border-radius:14px;padding:10px 14px;font-size:14px;line-height:1.35;font-weight:600;text-align:left;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.25);z-index:2147483000;opacity:0;transform:translateY(8px) scale(.96);pointer-events:none;transition:opacity .3s,transform .3s}' +
    '.right .tip{right:94px}.left .tip{left:94px}' +
    '.tip.show{opacity:1;transform:none;pointer-events:auto}' +

    /* chat window */
    '.panel{position:fixed;bottom:96px;width:372px;max-width:calc(100vw - 24px);height:min(560px,calc(var(--vh,1vh) * 100 - 118px));background:#fff;color:#1b2430;border-radius:20px;box-shadow:0 20px 56px rgba(0,0,0,.34);display:flex;flex-direction:column;overflow:hidden;z-index:2147483000;opacity:0;visibility:hidden;transform:translateY(14px) scale(.97);transform-origin:bottom right;transition:opacity .22s,transform .22s,visibility .22s}' +
    '.left .panel{transform-origin:bottom left}' +
    '.panel.open{opacity:1;visibility:visible;transform:none}' +
    '.hd{flex:none;background:var(--c);color:var(--ct);padding:14px 14px 14px 16px;display:flex;align-items:center;gap:12px}' +
    '.hd .av{width:46px;height:46px;border-radius:50%;flex:none;border:2px solid rgba(255,255,255,.7)}' +
    '.hd .tt{flex:1;min-width:0}' +
    '.hd b{display:block;font-size:16px;line-height:1.25;font-weight:800;letter-spacing:.01em;overflow-wrap:anywhere}' +
    '.hd small{display:flex;align-items:center;gap:6px;font-size:12px;opacity:.92;margin-top:2px}' +
    '.hd small i{width:8px;height:8px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.28)}' +
    '.x{flex:none;background:rgba(255,255,255,.18);border:0;color:inherit;width:34px;height:34px;border-radius:50%;font-size:22px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.x:hover{background:rgba(255,255,255,.3)}' +
    '.list{flex:1;min-height:0;overflow-y:auto;padding:16px 14px 8px;background:#f4f7fa;display:flex;flex-direction:column;overscroll-behavior:contain}' +
    '.row{display:flex;align-items:flex-end;gap:8px;margin-bottom:10px;animation:pop .22s ease-out}' +
    '.row.ru{justify-content:flex-end}' +
    '.row .av{width:32px;height:32px;border-radius:50%;flex:none;border:1.5px solid var(--c)}' +
    '@keyframes pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}' +
    '.m{max-width:78%;padding:10px 13px;border-radius:16px;font-size:15px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.m.u{background:var(--c);color:var(--ct);border-bottom-right-radius:5px}' +
    '.m.a{background:#fff;color:#1b2430;border:1px solid #e1e7ee;border-bottom-left-radius:5px}' +
    '.wa{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;margin:0 0 12px 40px;padding:11px 16px;border-radius:14px;background:#25d366;color:#04230f;font-weight:800;font-size:15px;text-decoration:none;box-shadow:0 6px 16px rgba(37,211,102,.35);animation:pop .25s ease-out}' +
    '.wa:hover{filter:brightness(.96)}' +
    '.dots{display:flex;gap:5px;padding:12px 14px;background:#fff;border:1px solid #e1e7ee;border-radius:16px;border-bottom-left-radius:5px}' +
    '.dots i{width:7px;height:7px;border-radius:50%;background:#9aa7b4;animation:b 1s infinite}' +
    '.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}' +
    '@keyframes b{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-4px);opacity:1}}' +
    '.bar{flex:none;display:flex;gap:8px;padding:10px;border-top:1px solid #e1e7ee;background:#fff}' +
    '.bar .in{flex:1;min-width:0;border:1px solid #d5dce4;border-radius:14px;padding:11px 13px;font-size:16px;color:#1b2430;background:#fff;outline:none}' +
    '.bar .in:focus{border-color:var(--c)}' +
    '.send{flex:none;width:48px;border:0;border-radius:14px;background:var(--c);color:var(--ct);cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.send:disabled{opacity:.5;cursor:default}' +
    '@media(max-width:480px){.panel{left:8px!important;right:8px!important;width:auto;max-width:none;bottom:90px;height:calc(var(--vh,1vh) * 100 - 106px)}.tip{display:none}}' +
    '@media(prefers-reduced-motion:reduce){.fab,.eye,.ant,.row,.wa,.lid,.ph .in{animation:none!important}.panel{transition:none}}';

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
      '<div class="wrap ' + side + '" style="--c:' + color + ';--ct:' + textOn(color) + ';--rgb:' + rgbOf(color) + '">' +
        '<div class="panel" role="dialog" aria-label="Chat">' +
          '<div class="hd"><div class="av">' + AV + '</div><div class="tt"><b></b><small><i></i>AI assistant \u00b7 Online</small></div>' +
            '<button type="button" class="x" aria-label="Close chat">\u00d7</button></div>' +
          '<div class="list" aria-live="polite"></div>' +
          '<form class="bar"><input class="in" type="text" maxlength="500" placeholder="Type your message\u2026" aria-label="Your message" autocomplete="off"><button type="submit" class="send" aria-label="Send">' + ICON_SEND + '</button></form>' +
        '</div>' +
        '<button type="button" class="tip">\ud83d\udc4b Need help? Ask me anything!</button>' +
        '<button type="button" class="fab" aria-label="Open chat"><span class="face">' + AV + '</span><span class="badge"></span></button>' +
      '</div>';
    document.body.appendChild(host);

    var q = function (s) { return root.querySelector(s); };
    var wrap = q('.wrap'), panel = q('.panel'), list = q('.list'), input = q('.bar .in'), sendBtn = q('.send'), fab = q('.fab'), tip = q('.tip');
    q('.hd b').textContent = title;

    /* If Anaya's photo cannot load, show the robot face instead (image errors do not bubble, so listen while capturing) */
    root.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t.tagName === 'IMG' && t.classList.contains('pimg')) {
        var ph = t.closest('.ph');
        if (ph) { ph.classList.add('robot'); ph.innerHTML = FACE; }
      }
    }, true);

    /* real visible height (mobile browsers: 100vh is taller than the screen) */
    function setVh() { wrap.style.setProperty('--vh', ((window.innerHeight || 700) * 0.01) + 'px'); }
    setVh();
    window.addEventListener('resize', setVh);

    var STORE = 'glime_w_' + key;
    var SEEN = 'glime_w_seen_' + key;
    var msgs = [];
    var busy = false;
    try { msgs = JSON.parse(store(true, STORE) || '[]'); if (!Array.isArray(msgs)) msgs = []; } catch (e) { msgs = []; }

    function save() { store(false, STORE, JSON.stringify(msgs.slice(-30))); }
    function scroll() { list.scrollTop = list.scrollHeight; }

    function draw(m) {
      var row = document.createElement('div');
      row.className = 'row ' + (m.r === 'user' ? 'ru' : 'ra');
      if (m.r !== 'user') { var av = document.createElement('div'); av.className = 'av'; av.innerHTML = AV; row.appendChild(av); }
      var b = document.createElement('div');
      b.className = 'm ' + (m.r === 'user' ? 'u' : 'a');
      b.textContent = m.t;
      row.appendChild(b);
      list.appendChild(row);
      if (m.wa && /^https:\/\/wa\.me\/\d{7,15}(\?|$)/.test(m.wa.url || '')) {
        var a = document.createElement('a');
        a.className = 'wa';
        a.href = m.wa.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = m.wa.label || 'Order on WhatsApp';
        list.appendChild(a);
      }
      scroll();
    }
    function add(r, t, wa, greeting) {
      /* only the latest reply keeps its WhatsApp button, so the chat never fills up with buttons */
      if (wa) {
        for (var k = 0; k < msgs.length; k++) msgs[k].wa = null;
        var olds = list.querySelectorAll('.wa');
        for (var j = 0; j < olds.length; j++) olds[j].remove();
      }
      var m = { r: r, t: t, wa: wa || null, g: greeting ? 1 : 0 };
      msgs.push(m); save(); draw(m);
    }

    if (!msgs.length) add('assistant', cfg.greeting || 'Hi! How can I help you today?', null, true);
    else msgs.forEach(draw);

    var isTouch = false;
    try { isTouch = window.matchMedia('(pointer:coarse)').matches; } catch (e) { /* ignore */ }
    function setBusy(v) { busy = v; sendBtn.disabled = v; input.disabled = v; if (!v && panel.classList.contains('open') && !isTouch) input.focus(); }

    function typing(on) {
      var d = list.querySelector('.trow');
      if (on && !d) {
        d = document.createElement('div'); d.className = 'row ra trow';
        d.innerHTML = '<div class="av">' + AV + '</div><div class="dots"><i></i><i></i><i></i></div>';
        list.appendChild(d); scroll();
      }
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

    var tipTimer = 0, autoTimer = 0;
    function hideTip() { tip.classList.remove('show'); clearTimeout(tipTimer); }
    function markSeen() { store(false, SEEN, '1'); clearTimeout(autoTimer); }

    function open(byUser) {
      hideTip(); markSeen();
      setVh();
      panel.classList.add('open');
      fab.setAttribute('aria-label', 'Close chat');
      scroll();
      if (byUser !== false && !isTouch) setTimeout(function () { input.focus(); }, 80);
    }
    function close() {
      markSeen();
      panel.classList.remove('open');
      fab.setAttribute('aria-label', 'Open chat');
    }

    fab.addEventListener('click', function () { panel.classList.contains('open') ? close() : open(true); });
    tip.addEventListener('click', function () { open(true); });
    q('.x').addEventListener('click', close);
    q('.bar').addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    window.GlimeWidget = { open: function () { open(true); }, close: close };

    /* Greeting note, then the chat opens by itself, once per visit */
    if (!store(true, SEEN)) {
      tipTimer = setTimeout(function () { if (!panel.classList.contains('open')) tip.classList.add('show'); }, TIP_DELAY);
      autoTimer = setTimeout(function () { if (!panel.classList.contains('open')) open(false); }, AUTO_OPEN_DELAY);
    }
  }

  function boot() {
    post({ action: 'config', key: key }).then(function (res) {
      if (res && res.j && res.j.ok) start(res.j);
    }).catch(function () { /* widget stays hidden if the server cannot be reached */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
