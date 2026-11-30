(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  /* X (Twitter) connect tab for the Others page.
     The Connect button asks the backend function "x-oauth-start" for the X authorize URL
     and sends the client there. X then returns to the callback URL:
     https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/x-oauth-callback */

  var START_FUNCTION = 'x-oauth-start';

  function injectCss() {
    if (document.getElementById('xconn-css')) return;
    var st = document.createElement('style');
    st.id = 'xconn-css';
    st.textContent =
      '.xconn .xhead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}' +
      '.xconn .xname{display:flex;align-items:center;gap:10px;font-size:1.05rem;font-weight:800}' +
      '.xconn .xlogo{width:34px;height:34px;border-radius:10px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:1rem;border:1px solid var(--bd)}' +
      '.xconn .badge{font-size:.66rem;font-weight:800;padding:4px 9px;border-radius:99px;border:1px solid var(--bd);color:var(--mu)}' +
      '.xconn .badge.on{color:var(--gr);border-color:rgba(80,245,168,.38)}' +
      '.xconn p{color:var(--mu);font-size:.8rem;margin:0 0 12px}' +
      '.xconn ul{margin:0 0 14px;padding-left:18px;color:var(--mu);font-size:.78rem;line-height:1.7}' +
      '.xconn .actions{display:flex;gap:9px;flex-wrap:wrap}' +
      '.xconn .xmsg{margin-top:12px;font-size:.76rem;color:var(--mu)}' +
      '.xconn .xmsg.bad{color:var(--rd)}';
    document.head.appendChild(st);
  }

  window.GLIME_OTHERS.register({
    id: 'x',
    label: 'X (Twitter)',
    order: 70,
    render: async function (ctx) {
      var container = ctx.container, api = ctx.api, ui = ctx.ui, esc = ui.escapeHtml;
      var sb = api.supabase;
      var client = ctx.state.client || {};

      injectCss();

      container.innerHTML =
        '<div class="section-head"><h2>X (Twitter)</h2>' +
        '<p>Connect your X account so GLIME AI can reply to comments on your posts.</p></div>' +
        '<div class="card xconn">' +
          '<div class="xhead">' +
            '<div class="xname"><span class="xlogo">X</span>' + esc(client.business_name || client.name || 'Your account') + '</div>' +
            '<span class="badge" id="xBadge">Not connected</span>' +
          '</div>' +
          '<p>Sign in to X and allow GLIME. You will be sent back here after approving.</p>' +
          '<ul>' +
            '<li>GLIME reads comments on your posts</li>' +
            '<li>GLIME AI replies on your behalf</li>' +
            '<li>You can disconnect from X at any time</li>' +
          '</ul>' +
          '<div class="actions"><button type="button" class="btn primary" id="xConnect">Connect X account</button></div>' +
          '<div class="xmsg" id="xMsg"></div>' +
        '</div>';

      var btn = container.querySelector('#xConnect');
      var msg = container.querySelector('#xMsg');

      function say(text, bad) {
        msg.textContent = text || '';
        msg.className = 'xmsg' + (bad ? ' bad' : '');
      }

      btn.onclick = async function () {
        btn.disabled = true;
        say('Opening X…');
        try {
          var r = await sb.functions.invoke(START_FUNCTION, { body: {} });
          if (r.error) throw r.error;
          var url = r.data && r.data.url;
          if (!url) throw new Error('No authorize URL returned');
          location.href = url;
        } catch (e) {
          console.error('X connect error:', e);
          say('Could not start the X connection. Please try again.', true);
          btn.disabled = false;
        }
      };
    }
  });
})();
