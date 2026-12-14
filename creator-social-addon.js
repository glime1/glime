(function () {
  'use strict';
  if (window.GLIME_CREATOR_SOCIAL) return;

  /* Creator > Accounts tab: connect / disconnect the creator's own social accounts.
     Providers today: YouTube and Facebook Page. LinkedIn (or any other platform) can be added later by adding one more entry to PROVIDERS.

     Each provider uses three backend pieces (see YOUTUBE_X_CREATOR_BACKEND_SPEC.md):
       - status RPC       -> returns { connected, ... }  (never exposes tokens)
       - start function   -> returns { url } to send the browser to the provider's consent page
       - disconnect func  -> removes the saved tokens (optional disconnectBody is sent as the request body)
     The provider's callback function brings the browser back to creator.html#social with ?<key>_connected=1 or ?<key>_error=...
     This page is only reachable for approved creators (creator.html checks it, and the backend must check it again).

     If a provider's status RPC does not exist yet (PostgREST error PGRST202), its card shows "Coming soon" instead of an error. */

  var PROVIDERS = [
    {
      id: 'youtube',
      name: 'YouTube',
      logoBg: '#ff0033',
      logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
      rpc: 'get_my_youtube_connection',
      /* YouTube OAuth runs on a Cloudflare Worker. */
      startUrl: 'https://glime-youtube-oauth.connect-glime.workers.dev/start',
      disconnect: 'youtube-disconnect',
      keys: { ok: 'youtube_connected', err: 'youtube_error', name: 'youtube_channel' },
      intro: 'Sign in with the Google account that owns your channel and allow GLIME. You will be sent back here after approving.',
      bullets: ['GLIME reads comments on your videos', 'GLIME AI replies on your behalf'],
      account: function (s) {
        return 'Connected to ' + (s.channel_title || 'your YouTube channel') + (s.channel_handle ? ' (' + s.channel_handle + ')' : '') + '.';
      }
    },
    {
      id: 'facebook',
      name: 'Facebook Page',
      logoBg: '#1877f2',
      logo: '<span style="font-weight:800;font-size:1.25rem;color:#fff;line-height:1">f</span>',
      rpc: 'get_my_facebook_connection',
      /* One backend function serves Facebook start, callback, webhook and disconnect (the project is at its function limit). */
      start: 'facebook-oauth-start',
      disconnect: 'facebook-oauth-start',
      disconnectBody: { action: 'disconnect' },
      keys: { ok: 'facebook_connected', err: 'facebook_error', name: 'facebook_page' },
      intro: 'Sign in with Facebook and choose the Page or Pages GLIME may manage. You will be sent back here after approving.',
      bullets: ['GLIME reads comments on your Page posts', 'GLIME AI replies on your behalf'],
      account: function (s) {
        var names = [];
        if (Array.isArray(s.pages)) {
          names = s.pages.map(function (p) { return p && p.name; }).filter(Boolean);
        }
        if (!names.length && s.page_name) names = [s.page_name];
        return names.length ? 'Connected to ' + names.join(', ') + '.' : 'Connected to your Facebook Page.';
      }
    }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function injectCss() {
    if (document.getElementById('soc-css')) return;
    var st = document.createElement('style');
    st.id = 'soc-css';
    st.textContent =
      '.soc-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}' +
      '.soc-name{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1rem}' +
      '.soc-logo{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex:0 0 auto;border:1px solid var(--border)}' +
      '.soc-logo svg{width:18px;height:18px;fill:#fff}' +
      '.soc-info{color:var(--muted);font-size:.82rem;line-height:1.55;margin:0 0 12px}' +
      '.soc-list{margin:0 0 14px;padding-left:18px;color:var(--muted);font-size:.8rem;line-height:1.7}' +
      '.soc-actions{display:flex;gap:10px;flex-wrap:wrap}' +
      '.soc-msg{margin-top:12px;font-size:.8rem;color:var(--muted);min-height:18px}' +
      '.soc-msg.bad{color:var(--danger-t)}';
    document.head.appendChild(st);
  }

  /* Read and remove the results that the callback functions put in the address bar. */
  function takeResults() {
    var out = {};
    try {
      var u = new URL(location.href);
      var touched = false;
      PROVIDERS.forEach(function (p) {
        var err = u.searchParams.get(p.keys.err);
        var ok = u.searchParams.get(p.keys.ok);
        var nm = u.searchParams.get(p.keys.name);
        if (err) out[p.id] = { error: err };
        else if (ok) out[p.id] = { connected: true, name: nm || '' };
        if (err || ok || nm) {
          touched = true;
          u.searchParams.delete(p.keys.err);
          u.searchParams.delete(p.keys.ok);
          u.searchParams.delete(p.keys.name);
        }
      });
      if (touched) history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
    } catch (e) { /* ignore */ }
    return out;
  }

  /* Show the backend's own message (for example "Only approved creators...") when it sent one. */
  async function errText(err, fallback) {
    try {
      if (err && err.context && typeof err.context.json === 'function') {
        var j = await err.context.json();
        if (j && j.error) return String(j.error);
      }
    } catch (e) { /* ignore */ }
    return fallback;
  }

  /* Call a Worker with the signed-in user's token; same { data, error } shape as functions.invoke. */
  async function callWorker(sb, url) {
    var s = await sb.auth.getSession();
    var token = s.data && s.data.session && s.data.session.access_token;
    if (!token) return { error: new Error('Not signed in') };
    var res = await fetch(url, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (!res.ok) return { error: { context: res } };
    return { data: await res.json() };
  }

  function cardHtml(p) {
    return '<section class="card" data-soc="' + p.id + '">' +
      '<div class="soc-head">' +
        '<div class="soc-name"><span class="soc-logo" style="background:' + p.logoBg + '">' + p.logo + '</span><span>' + esc(p.name) + '</span></div>' +
        '<span class="pill" data-soc-badge>Checking\u2026</span>' +
      '</div>' +
      '<p class="soc-info" data-soc-info>' + esc(p.intro) + '</p>' +
      '<ul class="soc-list">' + p.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
      '<div class="soc-actions">' +
        '<button type="button" class="btn" data-soc-connect>Connect ' + esc(p.name) + '</button>' +
        '<button type="button" class="btn danger hide" data-soc-disconnect>Disconnect</button>' +
      '</div>' +
      '<div class="soc-msg" data-soc-msg role="status"></div>' +
    '</section>';
  }

  function wire(p, container, sb, toast, result) {
    var card = container.querySelector('[data-soc="' + p.id + '"]');
    if (!card) return;
    var badge = card.querySelector('[data-soc-badge]');
    var info = card.querySelector('[data-soc-info]');
    var btn = card.querySelector('[data-soc-connect]');
    var off = card.querySelector('[data-soc-disconnect]');
    var msg = card.querySelector('[data-soc-msg]');
    var state = { connected: false };

    function say(text, bad) {
      msg.textContent = text || '';
      msg.className = 'soc-msg' + (bad ? ' bad' : '');
    }

    function draw(s) {
      state.connected = !!(s && s.connected);
      if (state.connected) {
        badge.textContent = 'Connected';
        badge.className = 'pill ok';
        info.textContent = p.account(s);
        btn.textContent = 'Reconnect ' + p.name;
        off.classList.remove('hide');
      } else {
        badge.textContent = 'Not connected';
        badge.className = 'pill';
        info.textContent = p.intro;
        btn.textContent = 'Connect ' + p.name;
        off.classList.add('hide');
      }
    }

    function comingSoon() {
      badge.textContent = 'Coming soon';
      badge.className = 'pill';
      info.textContent = p.name + ' connection is being set up and will be available soon.';
      btn.disabled = true;
      off.classList.add('hide');
    }

    async function refresh() {
      try {
        var r = await sb.rpc(p.rpc);
        if (r.error) throw r.error;
        if (r.data && r.data.reason === 'creator_not_approved') {
          badge.textContent = 'Locked';
          btn.disabled = true;
          say('Only approved creators can connect accounts.', true);
          return;
        }
        draw(r.data);
      } catch (e) {
        if (e && (e.code === 'PGRST202' || /could not find the function/i.test(String(e.message || '')))) {
          comingSoon();
          return;
        }
        console.error(p.name + ' status error:', e);
        badge.textContent = 'Unknown';
        say('Could not check the ' + p.name + ' connection status.', true);
      }
    }

    btn.onclick = async function () {
      btn.disabled = true;
      say('Opening ' + p.name + '\u2026');
      try {
        var r = p.startUrl ? await callWorker(sb, p.startUrl) : await sb.functions.invoke(p.start, { body: {} });
        if (r.error) throw r.error;
        var url = r.data && r.data.url;
        if (!url) throw new Error('No authorize URL returned');
        location.href = url;
      } catch (e) {
        console.error(p.name + ' connect error:', e);
        say(await errText(e, 'Could not start the ' + p.name + ' connection. Please try again.'), true);
        btn.disabled = false;
      }
    };

    off.onclick = async function () {
      if (!window.confirm('Disconnect ' + p.name + '? GLIME AI will stop replying to comments there.')) return;
      off.disabled = true;
      say('Disconnecting\u2026');
      try {
        var r = await sb.functions.invoke(p.disconnect, { body: p.disconnectBody || {} });
        if (r.error) {
          var status = r.error.context && r.error.context.status;
          if (status === 404) {
            say('Disconnect is not available yet. Please try again later.', true);
          } else {
            say(await errText(r.error, 'Could not disconnect ' + p.name + '. Please try again.'), true);
          }
          off.disabled = false;
          return;
        }
        say(p.name + ' disconnected.');
        toast(p.name + ' disconnected');
        await refresh();
      } catch (e) {
        console.error(p.name + ' disconnect error:', e);
        say('Could not disconnect ' + p.name + '. Please try again.', true);
      }
      off.disabled = false;
    };

    refresh().then(function () {
      if (result && result.error) say(result.error, true);
      else if (result && result.connected) {
        say(p.name + ' connected.');
        toast(p.name + ' connected');
      }
    });
  }

  function mount(container, opts) {
    opts = opts || {};
    var sb = opts.sb;
    var toast = opts.toast || function () {};
    if (!container || container._soc || !sb) return;
    container._soc = true;

    injectCss();
    var results = takeResults();

    container.innerHTML =
      '<div class="card-head" style="margin-top:18px"><div><h2>Connect your accounts</h2>' +
      '<div class="muted small">Connect your channels so GLIME AI can reply to comments on your content. Only approved creators can use this.</div></div></div>' +
      PROVIDERS.map(cardHtml).join('');

    PROVIDERS.forEach(function (p) { wire(p, container, sb, toast, results[p.id]); });
  }

  window.GLIME_CREATOR_SOCIAL = { mount: mount };
})();
