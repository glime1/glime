/* GLIME Settings addon: "Flows"
   The client builds a WhatsApp Flow (a native form: name, mobile, address, pin code ...) and turns it on.
   When a customer wants to order, the AI sends this form instead of asking questions one by one.
   - The client only picks questions from a safe list (plus a few own questions). The Flow JSON is built on the server.
   - Standard keys match the customer columns used by whatsapp-address-capture:
     house_no, village_locality, landmark, district, state, pincode (plus name, phone, product, quantity, budget, email, note).
   Needs the edge function `whatsapp-flow-manage` (verify_jwt = true). Until it is deployed (HTTP 404) the form can be
   designed here but Save / Publish / Turn on are disabled and a notice is shown.
   Actions (POST body {action, ...}, answers are JSON {ok, ...} or {ok:false, message}):
     flow.status       -> {ok, flow:{title, intro, button_label, fields[], status, enabled, live, updated_at}|null, responses}
     flow.save         -> body {title, intro, button_label, fields[]}  -> {ok, flow:{status}}
     flow.publish      -> {ok}
     flow.set_enabled  -> body {enabled}  -> {ok}
     flow.preview      -> body {title, intro, button_label, fields[]}  -> {ok, preview_url}  (Meta's real WhatsApp preview)
   field = {key, label (max 20), type: text|phone|number|state|pincode|email|longtext|choice, required, options[] (choice only)} */
(function () {
  'use strict';
  const G = window.GLIME_SETTINGS;
  if (!G || typeof G.register !== 'function') return;
  const sb = G.api.supabase, esc = G.ui.escapeHtml, toast = G.ui.toast;

  const FN = 'whatsapp-flow-manage';
  const MAX_FIELDS = 10;
  const INP = 'background:var(--surf2);color:var(--tx);border:1px solid var(--bd);border-radius:9px;padding:9px 10px;outline:none';

  const CATALOG = [
    { key: 'name', label: 'Full name', type: 'text', req: true },
    { key: 'phone', label: 'Mobile number', type: 'phone', req: true },
    { key: 'house_no', label: 'House / street', type: 'text', req: true },
    { key: 'village_locality', label: 'Area / village', type: 'text' },
    { key: 'landmark', label: 'Landmark', type: 'text' },
    { key: 'district', label: 'City / district', type: 'text', req: true },
    { key: 'state', label: 'State', type: 'state', req: true },
    { key: 'pincode', label: 'Pin code', type: 'pincode', req: true },
    { key: 'product', label: 'Product / service', type: 'text' },
    { key: 'quantity', label: 'Quantity', type: 'number' },
    { key: 'budget', label: 'Budget', type: 'text' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'note', label: 'Anything else?', type: 'longtext' }
  ];
  const DEFAULT_ON = ['name', 'phone', 'house_no', 'district', 'state', 'pincode'];
  const TYPE_NAME = { text: 'Text', phone: 'Phone number', number: 'Number', state: 'State list', pincode: '6-digit pin code', email: 'Email', longtext: 'Long text', choice: 'Choice list' };
  const STATUS_NAME = { none: 'Not created', draft: 'Draft', published: 'Published', error: 'Needs attention' };

  const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

  /* Meta sometimes refuses to publish for reasons about the WhatsApp account, not the form. Say so in plain words. */
  function friendlyPublishError(msg) {
    const m = String(msg || '');
    if (/integrity/i.test(m)) {
      return 'Meta has not allowed publishing for this WhatsApp account yet (an account check on Meta\'s side, not a problem with your form). Please check in Meta Business Manager: business verification is complete, there is no warning or restriction on the WhatsApp account, the display name is approved and billing is fine. Then try again. Meta said: ' + m;
    }
    return m || 'Could not publish the form.';
  }

  function parseOpts(s) {
    const seen = {};
    return String(s || '').split(',').map(x => clean(x, 30)).filter(x => {
      const k = x.toLowerCase();
      if (!x || seen[k]) return false;
      seen[k] = 1;
      return true;
    }).slice(0, 20);
  }

  function buildModel(cfg) {
    const f = cfg && Array.isArray(cfg.fields) ? cfg.fields : null;
    const rows = CATALOG.map(c => {
      const hit = f ? f.find(x => x.key === c.key) : null;
      return {
        key: c.key, type: c.type,
        on: f ? !!hit : DEFAULT_ON.indexOf(c.key) >= 0,
        label: hit ? hit.label : c.label,
        required: hit ? !!hit.required : !!c.req
      };
    });
    const custom = f ? f.filter(x => /^custom_/.test(x.key)).map(x => ({
      label: x.label || '', type: x.type || 'text', required: !!x.required, options: (x.options || []).join(', ')
    })) : [];
    return {
      title: (cfg && cfg.title) || 'Share your details',
      intro: (cfg && cfg.intro) || 'Please fill in a few details so we can help you faster.',
      button: (cfg && cfg.button_label) || 'Submit',
      rows: rows, custom: custom
    };
  }

  function collect(m) {
    const out = [];
    m.rows.forEach(r => { if (r.on) out.push({ key: r.key, label: clean(r.label, 20), type: r.type, required: !!r.required }); });
    m.custom.forEach((c, i) => {
      const o = { key: 'custom_' + (i + 1), label: clean(c.label, 20), type: c.type, required: !!c.required };
      if (c.type === 'choice') o.options = parseOpts(c.options);
      out.push(o);
    });
    return out;
  }

  function check(m, fields) {
    if (!clean(m.title, 30)) return 'Add a form title.';
    if (!clean(m.button, 30)) return 'Add a button label.';
    if (!fields.length) return 'Choose at least one question.';
    if (fields.length > MAX_FIELDS) return 'A form can have at most ' + MAX_FIELDS + ' questions.';
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f.label) return 'Every question needs a label.';
      if (f.type === 'choice' && (!f.options || f.options.length < 2)) return '"' + f.label + '" needs at least 2 options, separated by commas.';
    }
    return '';
  }

  async function call(action, body) {
    try {
      const res = await sb.functions.invoke(FN, { body: Object.assign({ action: action }, body || {}) });
      if (res.error) {
        const status = res.error.context && res.error.context.status;
        let msg = '';
        try { const j = await res.error.context.json(); msg = j.message || j.error || ''; } catch (e) { /* ignore */ }
        return { ok: false, missing: status === 404, message: msg };
      }
      const d = res.data || {};
      if (d.ok === false) return { ok: false, message: d.message || d.error || '' };
      return { ok: true, data: d };
    } catch (e) {
      return { ok: false, message: '' };
    }
  }

  function previewHtml(m) {
    const f = collect(m);
    return '<div style="background:#0b1520;border:1px solid var(--bd);border-radius:18px;padding:14px;max-width:320px">' +
      '<b style="display:block;font-size:.9rem">' + esc(clean(m.title, 30) || 'Form title') + '</b>' +
      (clean(m.intro, 200) ? '<p class="note" style="margin:6px 0 10px">' + esc(clean(m.intro, 200)) + '</p>' : '') +
      f.map(x => '<div style="border:1px solid var(--bd);border-radius:9px;padding:8px 10px;margin-bottom:7px;font-size:.74rem;color:var(--mu)">' + esc(x.label || '—') + (x.required ? ' *' : '') + '</div>').join('') +
      '<div style="background:var(--gr);color:#031014;text-align:center;border-radius:99px;padding:9px;font-weight:800;font-size:.78rem;margin-top:6px">' + esc(clean(m.button, 30) || 'Submit') + '</div></div>';
  }

  /* Real WhatsApp preview from Meta, shown in a popup with a phone-sized frame.
     Meta's preview page needs flow_action + flow_action_payload whenever interactive=true is used. */
  function showLivePreview(url) {
    let src = url;
    try {
      const u = new URL(url);
      u.searchParams.set('interactive', 'true');
      u.searchParams.set('flow_action', 'navigate');
      u.searchParams.set('flow_action_payload', JSON.stringify({ screen: 'DETAILS' }));
      src = u.toString();
    } catch (e) { src = url; }
    const old = document.getElementById('flLiveModal');
    if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'flLiveModal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:12px';
    wrap.innerHTML =
      '<div style="background:var(--surf,#111c28);border:1px solid var(--bd,#25374a);border-radius:18px;width:100%;max-width:460px;max-height:96vh;display:flex;flex-direction:column;overflow:hidden">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px"><b style="font-size:.92rem">How it looks on WhatsApp</b>' +
      '<button type="button" class="btn" id="flLiveClose">Close</button></div>' +
      '<iframe id="flLiveFrame" title="WhatsApp form preview" style="border:0;width:100%;height:min(74vh,720px);background:#fff"></iframe>' +
      '<p class="note" style="margin:0;padding:10px 14px">This is a test view. Nothing is sent to anyone. <a href="' + esc(src) + '" target="_blank" rel="noopener" style="color:var(--gr)">Open in a new tab</a></p></div>';
    document.body.appendChild(wrap);
    document.getElementById('flLiveFrame').src = src;
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    document.getElementById('flLiveClose').onclick = close;
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  }

  async function render(ctx) {
    const container = ctx.container;
    let m = buildModel(null);
    let meta = { status: 'none', enabled: false, live: false, updated_at: null, responses: 0 };
    let offline = false, loadFailed = false, busy = false;

    const st = await call('flow.status');
    if (st.missing) offline = true;
    else if (st.ok) {
      const fl = st.data.flow;
      if (fl) {
        m = buildModel(fl);
        meta = { status: fl.status || 'draft', enabled: !!fl.enabled, live: !!fl.live, updated_at: fl.updated_at || null, responses: st.data.responses || 0 };
      }
    } else { loadFailed = true; toast(st.message || 'Could not load your form.', true); }

    const blocked = () => offline || loadFailed;
    const $ = id => document.getElementById(id);

    function counts() { return m.rows.filter(r => r.on).length + m.custom.length; }
    function refreshPreview() { const p = $('flPrev'); if (p) p.innerHTML = previewHtml(m); const c = $('flCount'); if (c) c.textContent = counts() + ' of ' + MAX_FIELDS + ' questions'; }

    async function save() {
      const fields = collect(m);
      const err = check(m, fields);
      if (err) { toast(err, true); return false; }
      const r = await call('flow.save', { title: clean(m.title, 30), intro: clean(m.intro, 200), button_label: clean(m.button, 30), fields: fields });
      if (!r.ok) { toast(r.message || 'Could not save the form.', true); return false; }
      const fl = r.data && r.data.flow;
      meta.status = (fl && fl.status) || (meta.status === 'none' ? 'draft' : meta.status);
      if (fl && typeof fl.live === 'boolean') meta.live = fl.live;
      if (fl && typeof fl.enabled === 'boolean') meta.enabled = fl.enabled;
      return true;
    }

    function draw() {
      const conn = (ctx.state.connections || []).find(x => x.channel === 'whatsapp');
      const warn = [];
      if (!conn || conn.status !== 'connected') warn.push('WhatsApp is not connected. Connect it in Settings > Connector first.');
      if (offline) warn.push('The Flows service is not switched on yet. You can design the form here, but saving, publishing and turning it on are disabled until it is.');
      if (loadFailed) warn.push('Your saved form could not be loaded. Refresh this page and try again.');

      const rowsHtml = m.rows.map((r, i) =>
        '<div class="row" data-r="' + i + '" style="gap:12px;flex-wrap:wrap">' +
        '<label class="sw" title="Include this question"><input type="checkbox" class="fl-on"' + (r.on ? ' checked' : '') + '><span></span></label>' +
        '<div style="flex:1;min-width:150px"><input class="fl-label" maxlength="20" value="' + esc(r.label) + '" aria-label="Question label" style="' + INP + ';width:100%">' +
        '<small class="note" style="display:block;margin:3px 0 0">' + esc(TYPE_NAME[r.type] || r.type) + '</small></div>' +
        '<label class="note" style="display:flex;align-items:center;gap:6px;margin:0"><input type="checkbox" class="fl-req"' + (r.required ? ' checked' : '') + '> Required</label></div>'
      ).join('');

      const customHtml = m.custom.map((c, i) =>
        '<div class="row" data-c="' + i + '" style="gap:10px;flex-wrap:wrap">' +
        '<div style="flex:1;min-width:150px"><input class="fc-label" maxlength="20" placeholder="Your question" value="' + esc(c.label) + '" aria-label="Your question" style="' + INP + ';width:100%"></div>' +
        '<select class="select fc-type" style="min-width:120px"><option value="text"' + (c.type === 'text' ? ' selected' : '') + '>Text</option><option value="number"' + (c.type === 'number' ? ' selected' : '') + '>Number</option><option value="choice"' + (c.type === 'choice' ? ' selected' : '') + '>Choice list</option></select>' +
        (c.type === 'choice' ? '<input class="fc-opts" placeholder="Options, separated by commas" value="' + esc(c.options) + '" aria-label="Options" style="' + INP + ';width:100%;flex-basis:100%">' : '') +
        '<label class="note" style="display:flex;align-items:center;gap:6px;margin:0"><input type="checkbox" class="fc-req"' + (c.required ? ' checked' : '') + '> Required</label>' +
        '<button type="button" class="btn danger fc-del">Remove</button></div>'
      ).join('');

      const published = meta.status === 'published';
      const canEnable = (published || meta.live) && !blocked();
      const enableHint = canEnable
        ? (meta.live && !published ? ' You have unpublished changes: customers still get the last published version until you publish again.' : '')
        : ' This switch is off until you publish: scroll down and tap "Publish to WhatsApp" first, then come back and turn it on.';
      container.innerHTML =
        '<div class="section-head"><h2>Flows</h2><p>Instead of the AI asking for name, mobile and address one message at a time, the customer fills one native WhatsApp form. Fewer messages, less AI usage and cleaner details.</p></div>' +
        (warn.length ? '<div class="empty" style="margin-bottom:14px;color:#ffd58a">' + warn.map(w => '• ' + esc(w)).join('<br>') + '</div>' : '') +
        '<section class="channel-card">' +
        '<div class="channel-head"><div class="channel-name">Order details form</div><span class="badge ' + (published ? 'on' : '') + '">' + esc(STATUS_NAME[meta.status] || meta.status) + '</span></div>' +
        '<div class="row" style="border-top:0"><div class="row-info"><b>Let the AI send this form</b><small>When a customer says they want to order, the AI sends this form instead of asking questions one by one.' + esc(enableHint) + '</small></div>' +
        '<label class="sw"><input type="checkbox" id="flEnabled"' + (meta.enabled ? ' checked' : '') + (canEnable ? '' : ' disabled') + '><span></span></label></div>' +
        '</section>' +
        '<section class="channel-card">' +
        '<div class="row" style="border-top:0"><div class="row-info"><b>Form title</b><small>Shown at the top of the form. Up to 30 characters.</small></div><input id="flTitle" maxlength="30" value="' + esc(m.title) + '" style="' + INP + ';min-width:200px"></div>' +
        '<div class="row"><div class="row-info"><b>Short message</b><small>Optional. Up to 200 characters.</small></div><input id="flIntro" maxlength="200" value="' + esc(m.intro) + '" style="' + INP + ';min-width:200px"></div>' +
        '<div class="row"><div class="row-info"><b>Button text</b><small>Up to 30 characters.</small></div><input id="flBtn" maxlength="30" value="' + esc(m.button) + '" style="' + INP + ';min-width:200px"></div>' +
        '</section>' +
        '<div class="section-head" style="margin-top:20px"><h2>Questions</h2><p id="flCount">' + counts() + ' of ' + MAX_FIELDS + ' questions</p></div>' +
        '<section class="channel-card">' + rowsHtml + customHtml +
        '<div class="actions"><button type="button" class="btn" id="flAdd">＋ Add your own question</button></div>' +
        '<p class="note">Name, mobile, address and pin code answers are saved to the customer profile, order and lead. Labels can be up to 20 characters.</p>' +
        '</section>' +
        '<div class="section-head" style="margin-top:20px"><h2>Preview</h2><p>A quick sketch of your form. Tap the button below to see the real thing as it opens on WhatsApp.</p></div>' +
        '<div id="flPrev">' + previewHtml(m) + '</div>' +
        '<div class="actions">' +
        '<button type="button" class="btn" id="flLive"' + (blocked() ? ' disabled' : '') + '>See it on WhatsApp</button>' +
        '<button type="button" class="btn" id="flSave"' + (blocked() ? ' disabled' : '') + '>Save draft</button>' +
        '<button type="button" class="btn primary" id="flPublish"' + (blocked() ? ' disabled' : '') + '>Publish to WhatsApp</button></div>' +
        '<p class="note">After publishing, changing the questions creates a new version of the form.' + (meta.updated_at ? ' Last updated ' + esc(new Date(meta.updated_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '.' : '') + (meta.responses ? ' ' + esc(String(meta.responses)) + ' forms filled so far.' : '') + '</p>';
      bind();
    }

    function bind() {
      const upd = fn => ev => { fn(ev); refreshPreview(); };
      container.querySelectorAll('[data-r]').forEach(el => {
        const r = m.rows[+el.getAttribute('data-r')];
        el.querySelector('.fl-on').onchange = upd(e => { r.on = e.target.checked; });
        el.querySelector('.fl-label').oninput = upd(e => { r.label = e.target.value; });
        el.querySelector('.fl-req').onchange = upd(e => { r.required = e.target.checked; });
      });
      container.querySelectorAll('[data-c]').forEach(el => {
        const c = m.custom[+el.getAttribute('data-c')];
        el.querySelector('.fc-label').oninput = upd(e => { c.label = e.target.value; });
        el.querySelector('.fc-req').onchange = upd(e => { c.required = e.target.checked; });
        el.querySelector('.fc-type').onchange = e => { c.type = e.target.value; draw(); };
        const o = el.querySelector('.fc-opts');
        if (o) o.oninput = upd(e => { c.options = e.target.value; });
        el.querySelector('.fc-del').onclick = () => { m.custom.splice(+el.getAttribute('data-c'), 1); draw(); };
      });
      $('flTitle').oninput = upd(e => { m.title = e.target.value; });
      $('flIntro').oninput = upd(e => { m.intro = e.target.value; });
      $('flBtn').oninput = upd(e => { m.button = e.target.value; });
      $('flAdd').onclick = () => {
        if (counts() >= MAX_FIELDS) { toast('A form can have at most ' + MAX_FIELDS + ' questions.', true); return; }
        m.custom.push({ label: '', type: 'text', required: false, options: '' });
        draw();
      };

      $('flLive').onclick = async e => {
        if (busy) return;
        const fields = collect(m), err = check(m, fields);
        if (err) { toast(err, true); return; }
        busy = true;
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Loading preview...';
        const r = await call('flow.preview', { title: clean(m.title, 30), intro: clean(m.intro, 200), button_label: clean(m.button, 30), fields: fields });
        busy = false;
        b.disabled = blocked(); b.textContent = 'See it on WhatsApp';
        if (!r.ok || !r.data || !r.data.preview_url) { toast(r.message || 'Could not load the preview.', true); return; }
        showLivePreview(r.data.preview_url);
      };

      $('flSave').onclick = async e => {
        if (busy) return; busy = true; const b = e.currentTarget; b.disabled = true;
        const ok = await save();
        busy = false;
        if (ok) toast('Form saved as draft.');
        draw();
      };
      $('flPublish').onclick = async () => {
        if (busy) return;
        const fields = collect(m), err = check(m, fields);
        if (err) { toast(err, true); return; }
        if (!(await G.ui.confirm('Publish this form to your WhatsApp Business account?', { title: 'Publish form', confirmText: 'Publish' }))) return;
        busy = true;
        $('flPublish').disabled = true;
        const ok = await save();
        if (!ok) { busy = false; draw(); return; }
        const r = await call('flow.publish');
        busy = false;
        if (!r.ok) { toast(friendlyPublishError(r.message), true); draw(); return; }
        meta.status = 'published';
        meta.live = true;
        toast('Form published. Now you can turn on "Let the AI send this form".');
        draw();
      };
      $('flEnabled').onchange = async e => {
        const want = e.target.checked;
        if (busy) { e.target.checked = !want; return; }
        busy = true;
        const r = await call('flow.set_enabled', { enabled: want });
        busy = false;
        if (!r.ok) { e.target.checked = !want; toast(r.message || 'Could not change this setting.', true); return; }
        meta.enabled = want;
        toast(want ? 'The AI will now send this form for orders.' : 'The AI will no longer send this form.');
      };
    }

    draw();
  }

  G.register({ id: 'flows', label: 'Flows', order: 27, render: render });
})();
