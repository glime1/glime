/* =====================================================
   GLIME - SETTINGS > QUICK BUTTONS - CHECKOUT CARD
   The owner chooses, for the carousel card Buy button:
     WhatsApp order, GLIME checkout page, or both;
   what the checkout page asks the customer; Cash on delivery;
   and copies a buy link of any service (for Instagram link buttons).
   Table: client_checkout_settings (owner only). Off by default.
===================================================== */
(() => {
  'use strict';
  const shell = window.GLIME_SETTINGS;
  if (!shell?.state || !shell?.api) return;
  const { state, api } = shell;
  const db = api.supabase;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const FIELDS = [['address', 'Address'], ['landmark', 'Landmark'], ['city', 'City / District'], ['state', 'State'],
    ['pincode', 'PIN code'], ['email', 'Email'], ['quantity', 'Quantity'], ['note', 'Note from customer']];
  const DEF = { enabled: false, buy_mode: 'whatsapp', allow_online: true, allow_cod: false, heading_note: '',
    fields: { address: 'required', pincode: 'required', city: 'required', state: 'optional', email: 'off', landmark: 'off', note: 'off', quantity: 'optional' } };

  const CSS = `
    .gco{border:1px solid var(--bd,rgba(128,128,128,.35));border-radius:14px;padding:12px 14px;margin:0 0 14px}
    .gco summary{font-weight:800;cursor:pointer}
    .gco label{display:block;font-weight:700;font-size:.86rem;margin:10px 0 4px}
    .gco label.ck{display:flex;gap:8px;align-items:center}
    .gco label.ck input{width:18px;height:18px}
    .gco select,.gco input[type=text]{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:9px;border-radius:10px;border:1px solid var(--bd,rgba(128,128,128,.5));background:var(--surf,Canvas);color:inherit}
    .gco .row{display:grid;grid-template-columns:1fr 130px;gap:8px;align-items:center;margin:6px 0;font-size:.86rem}
    .gco button{font:inherit;font-weight:800;border-radius:10px;border:1px solid var(--bd,rgba(128,128,128,.5));background:transparent;color:inherit;padding:8px 12px;cursor:pointer}
    .gco button.save{width:100%;background:#0e7490;border-color:#0e7490;color:#fff;margin-top:12px;padding:11px}
    .gco .msg{font-size:.84rem;font-weight:700;margin-top:8px;word-break:break-all}
    .gco p{font-size:.82rem;opacity:.85;margin:6px 0}`;

  const opt = (value, text, cur) => `<option value="${value}" ${value === cur ? 'selected' : ''}>${esc(text)}</option>`;

  function formHtml(s, offers) {
    const f = { ...DEF.fields, ...(s.fields || {}) };
    return `
      <label class="ck"><input type="checkbox" name="enabled" ${s.enabled ? 'checked' : ''}> GLIME checkout page ON</label>
      <label for="gcoMode">When a customer taps Buy on a WhatsApp card</label>
      <select id="gcoMode" name="buy_mode">
        ${opt('whatsapp', 'Order on WhatsApp (as now)', s.buy_mode)}
        ${opt('checkout', 'Send the GLIME checkout page', s.buy_mode)}
        ${opt('both', 'Offer both, customer chooses', s.buy_mode)}
      </select>
      <label class="ck"><input type="checkbox" name="allow_online" ${s.allow_online ? 'checked' : ''}> Online payment (needs Razorpay or UPI connected)</label>
      <label class="ck"><input type="checkbox" name="allow_cod" ${s.allow_cod ? 'checked' : ''}> Cash on delivery</label>
      <label>What the checkout page asks (name and mobile are always asked)</label>
      ${FIELDS.map(([k, t]) => `<div class="row"><span>${t}</span><select aria-label="${t}" data-field="${k}">
        ${opt('required', 'Must fill', f[k])}${opt('optional', 'Optional', f[k])}${opt('off', 'Do not ask', f[k])}</select></div>`).join('')}
      <label for="gcoNote">Message shown on the page</label>
      <input type="text" id="gcoNote" name="heading_note" maxlength="200" value="${esc(s.heading_note || '')}">
      <button type="button" class="save" data-gco="save">Save checkout settings</button>
      <label for="gcoOffer">Buy link of a service (paste it in an Instagram link button)</label>
      ${offers.length
        ? `<select id="gcoOffer">${offers.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select>
           <p><button type="button" data-gco="copy">Copy buy link</button></p>
           <p>The link works when checkout is ON and the service has one fixed price.</p>`
        : '<p>Add a service in Services first.</p>'}
      <div class="msg" role="status"></div>`;
  }

  async function fill(box) {
    const body = box.querySelector('.body');
    const cid = state.client?.client_id;
    try {
      const [set, offers] = await Promise.all([
        db.from('client_checkout_settings').select('*').eq('client_id', cid).maybeSingle(),
        db.from('offers').select('id,name,status').eq('client_id', cid).eq('status', 'active').order('name').limit(200)
      ]);
      if (set.error) throw set.error;
      if (offers.error) throw offers.error;
      body.innerHTML = formHtml(set.data || DEF, offers.data || []);
    } catch (e) {
      console.warn('[GLIME checkout settings]', e);
      body.textContent = 'Could not load checkout settings. Reload the page and try again.';
    }
  }

  async function onClick(box, btn) {
    const msg = box.querySelector('.msg');
    if (btn.dataset.gco === 'copy') {
      const link = 'https://glime.online/checkout.html?o=' + box.querySelector('#gcoOffer').value;
      try { await navigator.clipboard.writeText(link); msg.textContent = 'Copied: ' + link; }
      catch (_) { msg.textContent = link; }
      return;
    }
    const on = n => box.querySelector(`[name=${n}]`).checked;
    const fields = {};
    box.querySelectorAll('[data-field]').forEach(x => { fields[x.dataset.field] = x.value; });
    const row = { client_id: state.client?.client_id, enabled: on('enabled'), buy_mode: box.querySelector('[name=buy_mode]').value,
      allow_online: on('allow_online'), allow_cod: on('allow_cod'), heading_note: box.querySelector('[name=heading_note]').value.trim() || null,
      fields, updated_at: new Date().toISOString() };
    if (row.enabled && !row.allow_online && !row.allow_cod) { msg.textContent = 'Turn on online payment or cash on delivery.'; return; }
    btn.disabled = true;
    msg.textContent = 'Saving…';
    const { error } = await db.from('client_checkout_settings').upsert(row, { onConflict: 'client_id' });
    btn.disabled = false;
    msg.textContent = error ? 'Not saved. Please try again.' : 'Saved.';
  }

  function mount() {
    const root = document.getElementById('qbRoot');
    if (!root || !root.parentNode || root.parentNode.querySelector(':scope > .gco')) return;
    if (!document.getElementById('gcoCss')) {
      const st = document.createElement('style');
      st.id = 'gcoCss';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    const box = document.createElement('details');
    box.className = 'gco';
    box.innerHTML = '<summary>Buy button and GLIME checkout</summary><div class="body">Loading…</div>';
    let loaded = false;
    box.addEventListener('toggle', () => { if (box.open && !loaded) { loaded = true; fill(box); } });
    box.addEventListener('click', e => { const b = e.target.closest('[data-gco]'); if (b) onClick(box, b); });
    root.parentNode.insertBefore(box, root);
  }

  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
})();
