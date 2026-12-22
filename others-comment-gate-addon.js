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
      '.oth .cg-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:12px}',
      '.oth .cg-stat{background:var(--surf2);border:1px solid var(--bd);border-radius:14px;padding:14px}',
      '.oth .cg-n{font-size:1.6rem;font-weight:800;line-height:1.1}',
      '.oth .cg-l{color:var(--mu);font-size:.72rem;font-weight:700;margin-top:4px}',
      '.oth .cg-rng{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
      '.oth .cg-rng button{border:1px solid var(--bd);background:transparent;color:var(--mu);border-radius:999px;padding:6px 13px;font-size:.74rem;font-weight:800}',
      '.oth .cg-rng button.on{color:var(--cy);border-color:rgba(82,232,255,.4);background:rgba(82,232,255,.08)}',
      '@media(max-width:760px){.oth .cg-grid{grid-template-columns:1fr}.oth .cg-stats{grid-template-columns:1fr 1fr}}'
    ].join('\n');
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
        '<div class="section-head"><h2>Comment Gate</h2><p>Control where the DM button goes, and ask people to follow before they get the access.</p></div>' +

        /* ---------- Numbers ---------- */
        '<div class="card">' +
          '<div class="cg-h">Gate numbers</div>' +
          '<div class="cg-p">Counted from the comments that received the gate button.</div>' +
          '<div class="cg-rng" id="cgRng">' +
            '<button type="button" data-d="1">Today</button><button type="button" data-d="7" class="on">7 days</button>' +
            '<button type="button" data-d="30">30 days</button><button type="button" data-d="0">All time</button>' +
          '</div>' +
          '<div class="cg-stats">' +
            '<div class="cg-stat"><div class="cg-n" id="cgN1">-</div><div class="cg-l">Commented</div></div>' +
            '<div class="cg-stat"><div class="cg-n" id="cgN2">-</div><div class="cg-l">Pressed the button</div></div>' +
            '<div class="cg-stat"><div class="cg-n" id="cgN3">-</div><div class="cg-l">New followers</div></div>' +
            '<div class="cg-stat"><div class="cg-n" id="cgN4">-</div><div class="cg-l">Got the access</div></div>' +
          '</div>' +
          '<div class="cg-d" style="margin-top:10px">New followers = people who were not following when they pressed the button and followed afterwards. Waiting to follow: <b id="cgN5">-</b></div>' +
        '</div>' +

        /* ---------- DM button ---------- */
        '<div class="card">' +
          '<div class="cg-h">DM button</div>' +
          '<div class="cg-p">The button customers see in your Instagram DMs. Only one can be on.</div>' +
          '<div class="cg-row"><div><div class="cg-t">Chat on WhatsApp</div><div class="cg-d">Opens WhatsApp with your number.</div></div>' + sw('cgWa', s.dm_button_target !== 'website', false) + '</div>' +
          '<div class="cg-row"><div><div class="cg-t">Visit Website</div><div class="cg-d">Opens your GLIME website so the customer can browse.</div></div>' + sw('cgSite', s.dm_button_target === 'website', !sitePublished) + '</div>' +
          (sitePublished
            ? '<div class="cg-ok">Website link: ' + esc(siteUrl) + '</div>'
            : '<div class="cg-warn">Your GLIME website is not published yet, so that option is not available. Publish it in Others &rarr; Website first.</div>') +
          '<div class="cg-row"><div><div class="cg-t">My own website</div><div class="cg-d">Already have a website? The button opens it instead.</div></div>' + sw('cgCustom', s.dm_button_target === 'custom', false) + '</div>' +
          '<div class="cg-f" id="cgUrlBox"><label for="cgUrl">Your website link</label><input id="cgUrl" type="url" maxlength="500" placeholder="https://www.yourwebsite.com" value="' + esc(s.custom_site_url || '') + '"><small>Must start with https://</small></div>' +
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

        '<div style="display:flex;gap:10px;align-items:center"><button class="btn primary" id="cgSave" type="button">Save</button><span id="cgMsg" style="color:var(--mu);font-size:.76rem"></span></div>';

      var $ = function (id) { return container.querySelector('#' + id); };

      /* Numbers: read-only counts from glime_comment_gate_stats(p_days). A failure here only leaves "-". */
      async function loadStats(days) {
        ['cgN1', 'cgN2', 'cgN3', 'cgN4', 'cgN5'].forEach(function (x) { $(x).textContent = '-'; });
        try {
          var r = await sb.rpc('glime_comment_gate_stats', { p_days: days });
          if (r.error) throw r.error;
          var d = r.data || {};
          $('cgN1').textContent = d.commented || 0;
          $('cgN2').textContent = d.tapped || 0;
          $('cgN3').textContent = d.new_followers || 0;
          $('cgN4').textContent = d.access_sent || 0;
          $('cgN5').textContent = d.waiting_to_follow || 0;
        } catch (e) {
          console.error('gate stats', e);
        }
      }
      container.querySelectorAll('#cgRng button').forEach(function (b) {
        b.addEventListener('click', function () {
          container.querySelectorAll('#cgRng button').forEach(function (x) { x.classList.toggle('on', x === b); });
          loadStats(Number(b.getAttribute('data-d')));
        });
      });
      loadStats(7);

      /* WhatsApp / GLIME website / own website: switching one on switches the others off; one is always on. */
      var btnIds = ['cgWa', 'cgSite', 'cgCustom'];
      function pickButton(id) {
        btnIds.forEach(function (x) { $(x).checked = (x === id); });
        $('cgUrlBox').classList.toggle('cg-dim', id !== 'cgCustom');
      }
      btnIds.forEach(function (id) {
        $(id).addEventListener('change', function () {
          if ($(id).checked) pickButton(id); else pickButton('cgWa');
        });
      });
      pickButton($('cgCustom').checked ? 'cgCustom' : ($('cgSite').checked ? 'cgSite' : 'cgWa'));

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
          var customUrl = $('cgUrl').value.trim();
          if ($('cgCustom').checked && !/^https:\/\/\S+\.\S+$/i.test(customUrl)) {
            throw new Error('Enter your website link starting with https://');
          }
          var payload = {
            dm_button_target: $('cgCustom').checked ? 'custom' : ($('cgSite').checked ? 'website' : 'whatsapp'),
            custom_site_url: customUrl,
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
