/*
  GLIME OTHERS ADDON: Comment Gate + DM button
  --------------------------------------------
  Two settings in one place (Others -> Comment Gate):

  1) DM BUTTON: where the button in Instagram DMs sends the customer.
     WhatsApp (default) or the client's published GLIME website. Only one can be on:
     switching one on switches the other off.

  2) FOLLOW GATE (like ManyChat): a comment gets a DM with a "Send me the access" button.
     - Follow required ON : the customer must follow the account first. Not following ->
       "Visit Profile" + "I'm following" buttons, repeated until they follow.
     - Follow required OFF: the button gives the access straight away.
     The whole gate can be switched ON / OFF. OFF = comments are answered exactly as before.

  Backend: RPC glime_comment_gate_get() and glime_comment_gate_save(p_settings jsonb)
  (table client_comment_gate_settings). Nothing else is touched by this file.

  Install: add 'others-comment-gate-addon.js' to OTHERS_ADDONS in others.html.
*/
(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  var SITE_BASE = 'https://glime.online/site?u=';
  var STYLE_ID = 'cgStyle';

  function addStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;

    /* Light mode: the grey text was too faint on white, so everything here uses deep black/slate. */
    var L = 'html[data-theme="light"] .oth .cg-root';
    var light = [
      L + ' .section-head h2{color:#05080d}',
      L + ' .section-head p,' + L + ' .cg-p{color:#1f2937;font-weight:600}',
      L + ' .cg-h{color:#05080d}',
      L + ' .cg-row{border-bottom-color:#c5ced8}',
      L + ' .cg-row .cg-t{color:#05080d}',
      L + ' .cg-row .cg-d{color:#1f2937;font-weight:600}',
      L + ' .cg-sw span{background:#9aa7b5}',
      L + ' .cg-sw span:before{box-shadow:0 1px 3px rgba(0,0,0,.35)}',
      L + ' .cg-sw input:checked+span{background:linear-gradient(105deg,#10b981,#06b6d4)}',
      L + ' .cg-f label{color:#05080d}',
      L + ' .cg-f input,' + L + ' .cg-f textarea{background:#fff;color:#05080d;border:1.5px solid #6b7a8a;font-weight:600}',
      L + ' .cg-f input::placeholder,' + L + ' .cg-f textarea::placeholder{color:#4b5563;font-weight:500}',
      L + ' .cg-f input:focus,' + L + ' .cg-f textarea:focus{outline:0;border-color:#0e7490;box-shadow:0 0 0 3px rgba(14,116,144,.18)}',
      L + ' .cg-f small{color:#1f2937;font-weight:600}',
      L + ' .cg-ok{color:#05080d;border-color:#6b7a8a;font-weight:600}',
      L + ' .cg-warn{color:#a1111f;border-color:#d9626d;font-weight:700}',
      L + ' #cgMsg{color:#1f2937}'
    ];

    st.textContent = [
      '.oth .cg-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 0;border-bottom:1px solid var(--bd)}',
      '.oth .cg-row:last-child{border-bottom:0}',
      '.oth .cg-row .cg-t{font-weight:800;font-size:.86rem}',
      '.oth .cg-row .cg-d{color:var(--mu);font-size:.74rem;margin-top:2px}',
      '.oth .cg-sw{position:relative;display:inline-block;width:46px;height:26px;flex:none}',
      '.oth .cg-sw input{opacity:0;width:0;height:0}',
      '.oth .cg-sw span{position:absolute;inset:0;background:rgba(156,171,185,.35);border-radius:26px;cursor:pointer;transition:.2s}',
      '.oth .cg-sw span:before{content:"";position:absolute;height:20px;width:20px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.2s}',
      '.oth .cg-sw input:checked+span{background:linear-gradient(105deg,var(--gr),var(--cy))}',
      '.oth .cg-sw input:checked+span:before{transform:translateX(20px)}',
      '.oth .cg-sw input:disabled+span{opacity:.4;cursor:not-allowed}',
      '.oth .cg-f{display:block;margin-top:12px}',
      '.oth .cg-f label{display:block;font-size:.72rem;font-weight:800;color:var(--mu);margin-bottom:5px;letter-spacing:.03em}',
      '.oth .cg-f input,.oth .cg-f textarea{width:100%;background:var(--surf2);border:1px solid var(--bd);border-radius:10px;color:var(--tx);padding:10px 12px;font:inherit;font-size:.82rem}',
      '.oth .cg-f textarea{min-height:84px;resize:vertical}',
      '.oth .cg-f small{display:block;color:var(--mu);font-size:.68rem;margin-top:4px}',
      '.oth .cg-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
      '.oth .cg-warn{margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,130,145,.38);color:var(--rd);font-size:.74rem}',
      '.oth .cg-ok{margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid var(--bd);color:var(--mu);font-size:.74rem;word-break:break-all}',
      '.oth .cg-dim{opacity:.45}',
      '.oth .cg-h{font-size:.98rem;font-weight:800;margin-bottom:2px}',
      '.oth .cg-p{color:var(--mu);font-size:.76rem;margin-bottom:6px}',
      '@media(max-width:760px){.oth .cg-grid{grid-template-columns:1fr}}'
    ].concat(light).join('\n');
    document.head.appendChild(st);
  }

  function sw(id, checked, disabled) {
    return '<label class="cg-sw"><input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span></span></label>';
  }

  window.GLIME_OTHERS.register({
    id: 'comment-gate',
    label: 'Comment Gate',
    order: 60,
    render: async function (ctx) {
      addStyle();
      var container = ctx.container, api = ctx.api, ui = ctx.ui;
      var esc = ui.escapeHtml;
      var sb = api.supabase;

      var res = await sb.rpc('glime_comment_gate_get');
      if (res.error) throw res.error;
      var s = res.data || {};

      var siteUrl = s.site_slug ? SITE_BASE + encodeURIComponent(s.site_slug) : '';
      var sitePublished = !!s.site_published;

      container.innerHTML =
        '<div class="cg-root">' +
        '<div class="section-head"><h2>Comment Gate</h2><p>Control where the DM button goes, and ask people to follow before they get the access.</p></div>' +

        /* ---------- DM button ---------- */
        '<div class="card">' +
          '<div class="cg-h">DM button</div>' +
          '<div class="cg-p">The button customers see in your Instagram DMs. Only one can be on.</div>' +
          '<div class="cg-row"><div><div class="cg-t">Chat on WhatsApp</div><div class="cg-d">Opens WhatsApp with your number.</div></div>' + sw('cgWa', s.dm_button_target !== 'website', false) + '</div>' +
          '<div class="cg-row"><div><div class="cg-t">Visit Website</div><div class="cg-d">Opens your GLIME website so the customer can browse.</div></div>' + sw('cgSite', s.dm_button_target === 'website', !sitePublished) + '</div>' +
          (sitePublished
            ? '<div class="cg-ok">Website link: ' + esc(siteUrl) + '</div>'
            : '<div class="cg-warn">Your website is not published yet, so the website button is not available. Publish it in Others &rarr; Website first.</div>') +
        '</div>' +

        /* ---------- Follow gate ---------- */
        '<div class="card">' +
          '<div class="cg-h">Follow gate</div>' +
          '<div class="cg-p">A comment gets a DM with a button. The access is sent after the person taps it.</div>' +
          '<div class="cg-row"><div><div class="cg-t">Comment gate</div><div class="cg-d">ON: every comment gets the button DM (no AI used for that first message). OFF: comments are answered as before.</div></div>' + sw('cgOn', s.gate_enabled === true, false) + '</div>' +
          '<div class="cg-row"><div><div class="cg-t">Follow required</div><div class="cg-d">ON: the person must follow you first, and is asked again until they do. OFF: the button gives the access straight away.</div></div>' + sw('cgFollow', s.require_follow !== false, false) + '</div>' +
          '<div id="cgFields">' +
            '<div class="cg-f"><label for="cgIntro">First DM message</label><textarea id="cgIntro" maxlength="600">' + esc(s.intro_text || '') + '</textarea></div>' +
            '<div class="cg-grid">' +
              '<div class="cg-f"><label for="cgBtn">Access button name</label><input id="cgBtn" maxlength="20" value="' + esc(s.button_text || '') + '"><small>Max 20 characters.</small></div>' +
              '<div class="cg-f" data-follow><label for="cgFol">"I\'m following" button name</label><input id="cgFol" maxlength="20" value="' + esc(s.following_button_text || '') + '"><small>Max 20 characters.</small></div>' +
            '</div>' +
            '<div data-follow>' +
              '<div class="cg-f"><label for="cgNot">Message when they have not followed</label><textarea id="cgNot" maxlength="600">' + esc(s.not_following_text || '') + '</textarea></div>' +
              '<div class="cg-f"><label for="cgVis">"Visit Profile" button name</label><input id="cgVis" maxlength="20" value="' + esc(s.visit_button_text || '') + '"><small>Max 20 characters. Opens your Instagram profile.</small></div>' +
            '</div>' +
            '<div class="cg-f"><label for="cgAcc">Access message (optional)</label><textarea id="cgAcc" maxlength="900" placeholder="Your link, offer or details. Leave empty to send the normal answer for the comment.">' + esc(s.access_text || '') + '</textarea><small>Sent after the person follows (or straight away if follow is not required). You can paste a link here.</small></div>' +
          '</div>' +
        '</div>' +

        '<div style="display:flex;gap:10px;align-items:center"><button class="btn primary" id="cgSave" type="button">Save</button><span id="cgMsg" style="color:var(--mu);font-size:.76rem"></span></div>' +
        '</div>';

      var $ = function (id) { return container.querySelector('#' + id); };

      /* WhatsApp <-> Website: switching one on switches the other off; one is always on. */
      $('cgWa').addEventListener('change', function () {
        if ($('cgWa').checked) $('cgSite').checked = false; else $('cgWa').checked = true;
      });
      $('cgSite').addEventListener('change', function () {
        if ($('cgSite').checked) $('cgWa').checked = false; else $('cgWa').checked = true;
      });

      function refreshDim() {
        var fields = $('cgFields');
        fields.classList.toggle('cg-dim', !$('cgOn').checked);
        container.querySelectorAll('[data-follow]').forEach(function (el) {
          el.classList.toggle('cg-dim', !$('cgFollow').checked);
        });
      }
      $('cgOn').addEventListener('change', refreshDim);
      $('cgFollow').addEventListener('change', refreshDim);
      refreshDim();

      $('cgSave').addEventListener('click', async function () {
        var btn = $('cgSave');
        btn.disabled = true;
        $('cgMsg').textContent = 'Saving...';
        try {
          var payload = {
            dm_button_target: $('cgSite').checked ? 'website' : 'whatsapp',
            gate_enabled: $('cgOn').checked,
            require_follow: $('cgFollow').checked,
            intro_text: $('cgIntro').value,
            button_text: $('cgBtn').value,
            following_button_text: $('cgFol').value,
            not_following_text: $('cgNot').value,
            visit_button_text: $('cgVis').value,
            access_text: $('cgAcc').value
          };
          var r = await sb.rpc('glime_comment_gate_save', { p_settings: payload });
          if (r.error) throw r.error;
          $('cgMsg').textContent = '';
          ui.toast('Saved');
        } catch (e) {
          console.error(e);
          $('cgMsg').textContent = '';
          ui.toast((e && e.message) || 'Could not save', true);
        } finally {
          btn.disabled = false;
        }
      });
    }
  });
})();
