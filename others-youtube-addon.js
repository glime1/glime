(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  /* YouTube connect tab for the Others page.
     - "Connect YouTube" asks the backend function "youtube-oauth-start" for the Google authorize URL.
     - Google returns to the callback function (youtube-oauth-callback), which saves the connection
       and sends the client back here with ?youtube_connected=1 or ?youtube_error=...
     - Connection status comes from the RPC get_my_youtube_connection (no tokens are exposed). */

  var START_FUNCTION = 'youtube-oauth-start';

  function injectCss() {
    if (document.getElementById('ytconn-css')) return;
    var st = document.createElement('style');
    st.id = 'ytconn-css';
    st.textContent =
      '.ytconn .yhead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}' +
      '.ytconn .yname{display:flex;align-items:center;gap:10px;font-size:1.05rem;font-weight:800}' +
      '.ytconn .ylogo{width:34px;height:34px;border-radius:10px;background:#ff0033;color:#fff;display:flex;align-items:center;justify-content:center;border:1px solid var(--bd)}' +
      '.ytconn .ylogo svg{width:16px;height:16px;fill:#fff}' +
      '.ytconn .badge{font-size:.66rem;font-weight:800;padding:4px 9px;border-radius:99px;border:1px solid var(--bd);color:var(--mu)}' +
      '.ytconn .badge.on{color:var(--gr);border-color:rgba(80,245,168,.38)}' +
      '.ytconn p{color:var(--mu);font-size:.8rem;margin:0 0 12px}' +
      '.ytconn ul{margin:0 0 14px;padding-left:18px;color:var(--mu);font-size:.78rem;line-height:1.7}' +
      '.ytconn .actions{display:flex;gap:9px;flex-wrap:wrap}' +
      '.ytconn .ymsg{margin-top:12px;font-size:.76rem;color:var(--mu)}' +
      '.ytconn .ymsg.bad{color:var(--rd)}';
    document.head.appendChild(st);
  }

  /* Read and remove the result that the callback put in the address bar */
  function takeResult() {
    var out = null;
    try {
      var u = new URL(location.href);
      var err = u.searchParams.get('youtube_error');
      var ok = u.searchParams.get('youtube_connected');
      var name = u.searchParams.get('youtube_channel');
      if (err) out = { error: err };
      else if (ok) out = { connected: true, channel: name || '' };
      if (err || ok || name) {
        u.searchParams.delete('youtube_error');
        u.searchParams.delete('youtube_connected');
        u.searchParams.delete('youtube_channel');
        history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  window.GLIME_OTHERS.register({
    id: 'youtube',
    label: 'YouTube',
    order: 80,
    render: async function (ctx) {
      var container = ctx.container, api = ctx.api, ui = ctx.ui, esc = ui.escapeHtml;
      var sb = api.supabase;
      var client = ctx.state.client || {};
      var result = takeResult();

      injectCss();

      container.innerHTML =
        '<div class="section-head"><h2>YouTube</h2>' +
        '<p>Connect your YouTube channel so GLIME AI can reply to comments on your videos.</p></div>' +
        '<div class="card ytconn">' +
          '<div class="yhead">' +
            '<div class="yname"><span class="ylogo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span><span id="ytTitle">' + esc(client.business_name || client.name || 'Your channel') + '</span></div>' +
            '<span class="badge" id="ytBadge">Checking…</span>' +
          '</div>' +
          '<p id="ytInfo">Sign in with the Google account that owns your channel and allow GLIME. You will be sent back here after approving.</p>' +
          '<ul>' +
            '<li>GLIME reads comments on your videos</li>' +
            '<li>GLIME AI replies on your behalf</li>' +
          '</ul>' +
          '<div class="actions"><button type="button" class="btn primary" id="ytConnect">Connect YouTube</button></div>' +
          '<div class="ymsg" id="ytMsg"></div>' +
        '</div>';

      var btn = container.querySelector('#ytConnect');
      var msg = container.querySelector('#ytMsg');
      var badge = container.querySelector('#ytBadge');
      var info = container.querySelector('#ytInfo');

      function say(text, bad) {
        msg.textContent = text || '';
        msg.className = 'ymsg' + (bad ? ' bad' : '');
      }

      function drawStatus(s) {
        if (s && s.connected) {
          badge.textContent = 'Connected';
          badge.className = 'badge on';
          info.textContent = 'Connected to ' + (s.channel_title || 'your YouTube channel') +
            (s.channel_handle ? ' (' + s.channel_handle + ')' : '') + '.';
          btn.textContent = 'Reconnect YouTube';
        } else {
          badge.textContent = 'Not connected';
          badge.className = 'badge';
          btn.textContent = 'Connect YouTube';
        }
      }

      try {
        var st = await sb.rpc('get_my_youtube_connection');
        if (st.error) throw st.error;
        drawStatus(st.data);
      } catch (e) {
        console.error('YouTube status error:', e);
        badge.textContent = 'Unknown';
        say('Could not check the YouTube connection status.', true);
      }

      if (result && result.error) {
        say(result.error, true);
      } else if (result && result.connected) {
        say('YouTube channel connected.');
        ui.toast('YouTube channel connected');
      }

      btn.onclick = async function () {
        btn.disabled = true;
        say('Opening Google…');
        try {
          var r = await sb.functions.invoke(START_FUNCTION, { body: {} });
          if (r.error) throw r.error;
          var url = r.data && r.data.url;
          if (!url) throw new Error('No authorize URL returned');
          location.href = url;
        } catch (e) {
          console.error('YouTube connect error:', e);
          say('Could not start the YouTube connection. Please try again.', true);
          btn.disabled = false;
        }
      };
    }
  });
})();
