/* =========================================================
   GLIME OTHERS > WEBSITE WIDGET
   ---------------------------------------------------------
   Adds a "Website Widget" section to others.html.

   Deep link: others.html#widget

   The client turns on a small chat bubble for their own website.
   The bubble answers visitors from the client's own GLIME data
   (AI brain, knowledge, offers, business profile) and moves them
   to the client's WhatsApp.

   This file manages:
   - the settings (on/off, title, first message, colour, position,
     WhatsApp button name, allowed websites) and the embed code
   - the website conversations: what visitors ask, who came to
     WhatsApp (their number, tap to open WhatsApp), view and delete

   The chat bubble itself is glime-widget.js (the script the client
   pastes into their website). Backend: Edge Function
   glime-website-widget.
========================================================= */
(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  var FN = 'https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/glime-website-widget';
  var PUB_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
  var SCRIPT_URL = 'https://glime.online/glime-widget.js';

  function injectCss() {
    if (document.getElementById('wwStyle')) return;
    var s = document.createElement('style');
    s.id = 'wwStyle';
    s.textContent =
      '.ww-top{display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-content:space-between}' +
      '.ww-top h3{font-size:1.02rem;margin:0 0 3px}' +
      '.ww-top p{color:var(--mu);font-size:.78rem;margin:0}' +
      '.ww-switch{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-size:.82rem;font-weight:800}' +
      '.ww-switch input{position:absolute;opacity:0;pointer-events:none}' +
      '.ww-track{width:46px;height:26px;border-radius:99px;background:rgba(156,171,185,.35);position:relative;transition:background .2s;flex:none}' +
      '.ww-track::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .2s}' +
      '.ww-switch input:checked + .ww-track{background:#0e9f6e}' +
      '.ww-switch input:checked + .ww-track::after{transform:translateX(20px)}' +
      '.ww-switch input:focus-visible + .ww-track{outline:2px solid var(--cy);outline-offset:2px}' +
      '.ww-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:16px}' +
      '.ww-field{display:flex;flex-direction:column;gap:6px;min-width:0}' +
      '.ww-field.full{grid-column:1/-1}' +
      '.ww-field label{font-size:.72rem;font-weight:800;color:var(--mu);letter-spacing:.04em}' +
      '.ww-field input[type=text],.ww-field textarea,.ww-field select{' +
        'width:100%;background:var(--surf2);color:var(--tx);border:1px solid var(--bd);border-radius:10px;' +
        'padding:11px 12px;font:inherit;font-size:.86rem}' +
      '.ww-field textarea{min-height:84px;resize:vertical}' +
      '.ww-field input[type=color]{width:100%;height:44px;border:1px solid var(--bd);border-radius:10px;background:var(--surf2);padding:4px;cursor:pointer}' +
      '.ww-hint{color:var(--mu);font-size:.72rem}' +
      '.ww-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:15px}' +
      '.ww-stat{background:var(--surf);border:1px solid var(--bd);border-radius:16px;padding:14px 16px}' +
      '.ww-stat b{display:block;font-size:1.5rem;letter-spacing:-.02em}' +
      '.ww-stat span{color:var(--mu);font-size:.72rem}' +
      '.ww-code{width:100%;min-height:92px;background:var(--surf2);color:var(--tx);border:1px solid var(--bd);border-radius:10px;padding:12px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;resize:none}' +
      '.ww-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}' +
      '.ww-note{border-radius:12px;padding:11px 13px;font-size:.78rem;margin-top:14px;border:1px solid var(--bd);color:var(--mu)}' +
      '.ww-note.warn{border-color:rgba(255,190,90,.45);color:#ffcf8a}' +
      '.ww-note.ok{border-color:rgba(80,245,168,.4);color:var(--gr)}' +
      'html[data-theme="light"] .ww-note.warn{color:#a15c00}' +
      'html[data-theme="light"] .ww-note.ok{color:#0b7a4f}' +
      '.ww-prev{display:flex;align-items:flex-end;justify-content:flex-end;gap:10px;margin-top:14px;padding:16px;border-radius:14px;border:1px dashed var(--bd);background:var(--surf2)}' +
      '.ww-prev.left{justify-content:flex-start;flex-direction:row-reverse}' +
      '.ww-bub{max-width:240px;background:#fff;color:#1b2430;border-radius:14px;border-bottom-right-radius:4px;padding:9px 12px;font-size:.8rem;line-height:1.45}' +
      '.ww-prev.left .ww-bub{border-bottom-right-radius:14px;border-bottom-left-radius:4px}' +
      '.ww-fab{width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none;box-shadow:0 6px 18px rgba(0,0,0,.3)}' +

      /* conversations */
      '.ww-filters .btn.on{background:rgba(82,232,255,.12);border-color:rgba(82,232,255,.4);color:var(--cy)}' +
      'html[data-theme="light"] .ww-filters .btn.on{color:#0e7490;background:rgba(14,116,144,.09);border-color:rgba(14,116,144,.45)}' +
      '.ww-list{display:flex;flex-direction:column;gap:12px;margin-top:14px}' +
      '.ww-conv{background:var(--surf2);border:1px solid var(--bd);border-radius:14px;padding:14px}' +
      '.ww-conv-q{font-size:.88rem;font-weight:700;overflow-wrap:anywhere}' +
      '.ww-conv-meta{color:var(--mu);font-size:.72rem;margin-top:4px}' +
      '.ww-tag{color:#0e9f6e}' +
      '.ww-conv-wa{margin-top:10px}' +
      '.ww-wa{display:inline-flex;align-items:center;gap:8px;background:#25d366;color:#04230f;font-weight:800;font-size:.82rem;text-decoration:none;padding:9px 13px;border-radius:10px}' +
      '.ww-conv-body{margin-top:12px;padding-top:12px;border-top:1px solid var(--bd);display:flex;flex-direction:column;gap:8px}' +
      '.ww-b{max-width:88%;padding:9px 12px;border-radius:12px;font-size:.82rem;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}' +
      '.ww-b.u{align-self:flex-end;background:rgba(82,232,255,.14);color:var(--tx)}' +
      '.ww-b.a{align-self:flex-start;background:var(--surf);border:1px solid var(--bd);color:var(--tx)}' +
      '.ww-b small{display:block;color:var(--mu);font-size:.66rem;margin-top:3px}' +
      '@media(max-width:760px){.ww-grid{grid-template-columns:1fr}.ww-b{max-width:94%}}';
    document.head.appendChild(s);
  }

  function textOn(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length !== 6) return '#ffffff';
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#0b1520' : '#ffffff';
  }

  function fmt(t) {
    try { return new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return ''; }
  }

  function callFn(token, body) {
    return fetch(FN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: PUB_KEY, Authorization: 'Bearer ' + token },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false }; }).then(function (j) { return { status: r.status, j: j }; });
    });
  }

  function snippet(key) {
    return '<script src="' + SCRIPT_URL + '" data-key="' + key + '" async></' + 'script>';
  }

  window.GLIME_OTHERS.register({
    id: 'widget',
    label: 'Website Widget',
    order: 35,
    render: async function (ctx) {
      injectCss();
      var esc = ctx.ui.escapeHtml;
      var box = ctx.container;

      var head =
        '<div class="section-head">' +
          '<h2>Website Widget</h2>' +
          '<p>A chat bubble for your own website. It answers visitors from your GLIME account and moves them to your WhatsApp.</p>' +
        '</div>';

      function unavailable(msg) {
        box.innerHTML = head + '<div class="empty">' + esc(msg) + '</div>';
      }

      async function getToken() {
        var s = await ctx.api.supabase.auth.getSession();
        return s && s.data && s.data.session ? s.data.session.access_token : '';
      }
      async function api(body) {
        var tk = await getToken();
        if (!tk) { location.href = 'login.html'; return { j: { ok: false } }; }
        return callFn(tk, body);
      }

      var first;
      try { first = await api({ action: 'owner_get' }); }
      catch (e) { unavailable('Website Widget could not be reached right now. Please try again in a little while.'); return; }
      if (!first.j || !first.j.ok) {
        unavailable('Website Widget is not available yet. It is being set up and will appear here soon.');
        return;
      }

      var data = first.j;

      function draw() {
        var s = data.settings, st = data.stats || {}, wa = data.whatsapp || {};
        var domains = (s.allowed_domains || []).join('\n');
        box.innerHTML = head +
          '<div class="ww-stats">' +
            '<div class="ww-stat"><b>' + (st.last_24h || 0) + '</b><span>Visitor messages, last 24 hours</span></div>' +
            '<div class="ww-stat"><b>' + (st.last_30d || 0) + '</b><span>Visitor messages, last 30 days</span></div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="ww-top">' +
              '<div><h3>Chat bubble</h3><p>Turn it on, then paste the code below into your website.</p></div>' +
              '<label class="ww-switch"><input type="checkbox" id="wwEnabled"' + (s.enabled ? ' checked' : '') + '><span class="ww-track"></span><span id="wwEnabledTxt">' + (s.enabled ? 'On' : 'Off') + '</span></label>' +
            '</div>' +
            (wa.connected
              ? '<div class="ww-note ok">WhatsApp button will open your WhatsApp number ' + esc(wa.number || '') + '.</div>'
              : '<div class="ww-note warn">No WhatsApp number found. Connect WhatsApp in Settings so the WhatsApp button can appear when a visitor wants to buy.</div>') +
            '<div class="ww-grid">' +
              '<div class="ww-field"><label for="wwTitle">Chat title</label><input type="text" id="wwTitle" maxlength="60" value="' + esc(s.title) + '"></div>' +
              '<div class="ww-field"><label for="wwLabel">WhatsApp button name</label><input type="text" id="wwLabel" maxlength="30" value="' + esc(s.whatsapp_label) + '"><span class="ww-hint">Write any name you like, for example: Order on WhatsApp, Book now, Talk to us.</span></div>' +
              '<div class="ww-field full"><label for="wwGreet">First message visitors see</label><textarea id="wwGreet" maxlength="300">' + esc(s.greeting) + '</textarea></div>' +
              '<div class="ww-field"><label for="wwColor">Colour</label><input type="color" id="wwColor" value="' + esc(s.color) + '"></div>' +
              '<div class="ww-field"><label for="wwPos">Position</label><select id="wwPos">' +
                '<option value="right"' + (s.position === 'right' ? ' selected' : '') + '>Bottom right</option>' +
                '<option value="left"' + (s.position === 'left' ? ' selected' : '') + '>Bottom left</option>' +
              '</select></div>' +
              '<div class="ww-field full"><label for="wwDomains">Allowed websites (optional)</label><textarea id="wwDomains" placeholder="mybusiness.com">' + esc(domains) + '</textarea>' +
                '<span class="ww-hint">One per line. If you fill this, the chat bubble works only on these websites. Leave empty to allow any website.</span></div>' +
            '</div>' +
            '<div class="ww-prev' + (s.position === 'left' ? ' left' : '') + '" id="wwPrev">' +
              '<div class="ww-fab" id="wwFab" style="background:' + esc(s.color) + ';color:' + textOn(s.color) + '">' +
                '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.6-.8L3 20l1-4.6A8.4 8.4 0 1 1 21 11.5z"/></svg>' +
              '</div>' +
              '<div class="ww-bub" id="wwBub">' + esc(s.greeting) + '</div>' +
            '</div>' +
            '<div class="ww-row"><button type="button" class="btn primary" id="wwSave">Save changes</button>' +
              (s.enabled ? '<button type="button" class="btn" id="wwTry">Try it on this page</button>' : '') +
            '</div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="ww-top"><div><h3>Your embed code</h3><p>Paste this just before the closing body tag of your website. It works on any website builder that allows custom code.</p></div></div>' +
            '<textarea class="ww-code" id="wwCode" readonly spellcheck="false" style="margin-top:12px">' + esc(snippet(s.public_key)) + '</textarea>' +
            '<div class="ww-row"><button type="button" class="btn" id="wwCopy">Copy code</button></div>' +
            (s.enabled ? '' : '<div class="ww-note warn">The bubble stays hidden on your website until you turn it on and save.</div>') +
          '</div>' +

          '<div class="card" id="wwChats">' +
            '<div class="ww-top"><div><h3>Website conversations</h3><p>What visitors ask on your website, and who moved to your WhatsApp. Each visitor sends a unique code with the WhatsApp message, so we know they came from your website.</p></div></div>' +
            '<div class="ww-stats" style="margin:14px 0 0">' +
              '<div class="ww-stat"><b id="wwSChats">\u2013</b><span>Chats started</span></div>' +
              '<div class="ww-stat"><b id="wwSWa">\u2013</b><span>Came to WhatsApp</span></div>' +
            '</div>' +
            '<div class="ww-row ww-filters">' +
              '<button type="button" class="btn on" data-f="all">All chats</button>' +
              '<button type="button" class="btn" data-f="wa">Came to WhatsApp</button>' +
              '<button type="button" class="btn" id="wwRefresh">Refresh</button>' +
            '</div>' +
            '<div class="ww-list" id="wwList"><div class="ww-hint">Loading\u2026</div></div>' +
          '</div>';

        bind();
        loadChats();
      }

      function bind() {
        var $ = function (id) { return box.querySelector('#' + id); };
        var en = $('wwEnabled');
        en.onchange = function () { $('wwEnabledTxt').textContent = en.checked ? 'On' : 'Off'; };
        function syncPreview() {
          var c = $('wwColor').value;
          var fab = $('wwFab');
          fab.style.background = c; fab.style.color = textOn(c);
          $('wwBub').textContent = $('wwGreet').value || 'Hi! How can I help you today?';
          $('wwPrev').className = 'ww-prev' + ($('wwPos').value === 'left' ? ' left' : '');
        }
        ['wwColor', 'wwGreet', 'wwPos'].forEach(function (id) { $(id).addEventListener('input', syncPreview); $(id).addEventListener('change', syncPreview); });

        $('wwCopy').onclick = function () {
          var code = $('wwCode').value;
          var done = function () { ctx.ui.toast('Code copied \u2713'); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done).catch(function () { $('wwCode').select(); });
          else { $('wwCode').select(); try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ } }
        };

        var tryBtn = $('wwTry');
        if (tryBtn) tryBtn.onclick = function () {
          if (window.GlimeWidget && window.GlimeWidget.open) { window.GlimeWidget.open(); return; }
          var sc = document.createElement('script');
          sc.src = SCRIPT_URL;
          sc.async = true;
          sc.setAttribute('data-key', data.settings.public_key);
          sc.onload = function () { setTimeout(function () { if (window.GlimeWidget && window.GlimeWidget.open) window.GlimeWidget.open(); }, 600); };
          document.head.appendChild(sc);
        };

        $('wwSave').onclick = async function () {
          var btn = $('wwSave');
          btn.disabled = true; btn.textContent = 'Saving\u2026';
          try {
            var res = await api({
              action: 'owner_save',
              settings: {
                enabled: $('wwEnabled').checked,
                title: $('wwTitle').value,
                greeting: $('wwGreet').value,
                color: $('wwColor').value,
                position: $('wwPos').value,
                whatsapp_label: $('wwLabel').value.trim() || 'Order on WhatsApp',
                allowed_domains: $('wwDomains').value.split(/[\s,;]+/).filter(Boolean)
              }
            });
            if (!res.j || !res.j.ok) {
              ctx.ui.toast(res.j && res.j.error === 'INVALID_COLOR' ? 'Please choose a valid colour' : 'Could not save. Please try again.', true);
              btn.disabled = false; btn.textContent = 'Save changes';
              return;
            }
            data = res.j;
            ctx.ui.toast('Saved \u2713');
            draw();
          } catch (e) {
            ctx.ui.toast('Could not save. Please try again.', true);
            btn.disabled = false; btn.textContent = 'Save changes';
          }
        };
      }

      /* ---------- website conversations ---------- */
      var chats = [];
      var filter = 'all';

      function rowHtml(c) {
        var digits = String(c.phone || '').replace(/\D/g, '');
        var n = Number(c.count) || 0;
        return '<div class="ww-conv" data-id="' + esc(c.id) + '">' +
          '<div class="ww-conv-q">' + esc(c.first_question || '(no message)') + '</div>' +
          '<div class="ww-conv-meta">' + esc(fmt(c.last_at)) + ' \u00b7 ' + n + (n === 1 ? ' message' : ' messages') +
            (digits ? ' \u00b7 <b class="ww-tag">Came to WhatsApp</b>' : '') + '</div>' +
          (digits
            ? '<div class="ww-conv-wa"><a class="ww-wa" href="https://wa.me/' + digits + '" target="_blank" rel="noopener noreferrer">Open WhatsApp: +' + esc(digits) + '</a></div>'
            : '') +
          '<div class="ww-row">' +
            '<button type="button" class="btn" data-act="view">View chat</button>' +
            '<button type="button" class="btn danger" data-act="del">Delete</button>' +
          '</div>' +
          '<div class="ww-conv-body" hidden></div>' +
        '</div>';
      }

      function renderList() {
        var list = box.querySelector('#wwList');
        if (!list) return;
        var rows = chats.filter(function (c) { return filter === 'all' || c.phone; });
        if (!rows.length) {
          list.innerHTML = '<div class="ww-hint">' + (filter === 'wa' ? 'Nobody has come from your website to WhatsApp yet.' : 'No website chats yet. They will appear here once visitors start chatting.') + '</div>';
          return;
        }
        list.innerHTML = rows.map(rowHtml).join('');
      }

      async function loadChats() {
        var list = box.querySelector('#wwList');
        if (!list) return;
        try {
          var res = await api({ action: 'owner_chats' });
          if (!res.j || !res.j.ok) { list.innerHTML = '<div class="ww-hint">Could not load the conversations. Please try again.</div>'; return; }
          chats = res.j.chats || [];
          var a = box.querySelector('#wwSChats'), b = box.querySelector('#wwSWa');
          if (a) a.textContent = (res.j.stats && res.j.stats.chats) || 0;
          if (b) b.textContent = (res.j.stats && res.j.stats.reached_whatsapp) || 0;
          renderList();
        } catch (e) {
          list.innerHTML = '<div class="ww-hint">Could not load the conversations. Please try again.</div>';
        }
      }

      box.addEventListener('click', async function (e) {
        var t = e.target;
        if (!t || !t.closest) return;

        var f = t.closest('[data-f]');
        if (f && box.contains(f)) {
          filter = f.getAttribute('data-f');
          box.querySelectorAll('.ww-filters [data-f]').forEach(function (x) { x.classList.toggle('on', x === f); });
          renderList();
          return;
        }
        if (t.closest('#wwRefresh')) { loadChats(); return; }

        var actBtn = t.closest('[data-act]');
        if (!actBtn) return;
        var conv = actBtn.closest('.ww-conv');
        if (!conv) return;
        var id = conv.getAttribute('data-id');
        var bodyEl = conv.querySelector('.ww-conv-body');

        if (actBtn.getAttribute('data-act') === 'view') {
          if (!bodyEl.hidden) { bodyEl.hidden = true; actBtn.textContent = 'View chat'; return; }
          actBtn.disabled = true;
          try {
            var res = await api({ action: 'owner_chat', visitor_id: id });
            var msgs = (res.j && res.j.messages) || [];
            bodyEl.innerHTML = msgs.length
              ? msgs.map(function (m) {
                  return '<div class="ww-b u">' + esc(m.user_message || '') + '<small>' + esc(fmt(m.created_at)) + '</small></div>' +
                         '<div class="ww-b a">' + esc(m.reply || '') + '</div>';
                }).join('')
              : '<div class="ww-hint">No messages found.</div>';
            bodyEl.hidden = false;
            actBtn.textContent = 'Hide chat';
          } catch (err) {
            ctx.ui.toast('Could not open the chat. Please try again.', true);
          }
          actBtn.disabled = false;
          return;
        }

        if (actBtn.getAttribute('data-act') === 'del') {
          var ok = await ctx.ui.confirm('Delete this website conversation? The chat messages will be removed for good.');
          if (!ok) return;
          actBtn.disabled = true;
          try {
            var del = await api({ action: 'owner_delete_chat', visitor_id: id });
            if (!del.j || !del.j.ok) { ctx.ui.toast('Could not delete. Please try again.', true); actBtn.disabled = false; return; }
            ctx.ui.toast('Conversation deleted');
            loadChats();
          } catch (err) {
            ctx.ui.toast('Could not delete. Please try again.', true);
            actBtn.disabled = false;
          }
        }
      });

      draw();
    }
  });
})();
