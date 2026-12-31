/* =====================================================
   GLIME - SETTINGS > QUICK BUTTONS - INSTAGRAM SALES KIT
   One tap builds a selling menu from Services:
     welcome message with a quick reply for each service
       -> service details with price and a "Buy now" button (GLIME checkout)
     plus "Talk to us" (hands the chat to the team).
   They are normal Instagram quick menus: edit, turn off, delete and
   Review them in the editor. No AI tokens.
===================================================== */
(() => {
  'use strict';
  const shell = window.GLIME_SETTINGS;
  if (!shell?.state || !shell?.api) return;
  const { state, api } = shell;
  const db = api.supabase;
  const TAG = 'Sales: ';
  const MAX_PICK = 12; // 13 quick replies: 12 services + "Talk to us"
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cut = (s, n) => Array.from(String(s ?? '').trim()).slice(0, n).join('').trim();

  const CSS = `
    .gsk{border:1px solid rgba(214,41,118,.55);border-radius:14px;padding:12px 14px;margin:0 0 14px}
    .gsk summary{font-weight:800;cursor:pointer}
    .gsk label{display:block;font-weight:700;font-size:.86rem;margin:10px 0 4px}
    .gsk label.ck{display:flex;gap:8px;align-items:center;margin:8px 0}
    .gsk label.ck input{width:18px;height:18px;flex:none}
    .gsk input[type=text],.gsk textarea{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:9px;border-radius:10px;border:1px solid rgba(128,128,128,.5);background:transparent;color:inherit}
    .gsk button{width:100%;font:inherit;font-weight:800;border:0;border-radius:10px;padding:12px;margin-top:12px;cursor:pointer;color:#fff;background:linear-gradient(105deg,#d62976,#962fbf)}
    .gsk button:disabled{opacity:.55}
    .gsk p{font-size:.82rem;opacity:.85;margin:6px 0}
    .gsk .msg{font-weight:700;font-size:.86rem;margin-top:8px}`;

  const money = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  async function loadData() {
    const cid = state.client?.client_id;
    const [set, offers, menus] = await Promise.all([
      db.from('client_checkout_settings').select('enabled').eq('client_id', cid).maybeSingle(),
      db.from('offers').select('id,name,short_description,current_version_id').eq('client_id', cid).eq('status', 'active').order('name').limit(100),
      db.from('client_quick_menus').select('id,name,is_welcome,is_active').eq('client_id', cid).eq('channel', 'instagram')
    ]);
    for (const r of [set, offers, menus]) if (r.error) throw r.error;
    const ids = (offers.data || []).map(o => o.current_version_id).filter(Boolean);
    const price = {};
    if (ids.length) {
      const p = await db.from('offer_prices').select('offer_version_id,amount,currency,price_type,created_at')
        .in('offer_version_id', ids).eq('is_active', true).order('created_at');
      if (p.error) throw p.error;
      for (const x of p.data || []) if (!(x.offer_version_id in price)) price[x.offer_version_id] = x;
    }
    const sellable = (offers.data || []).filter(o => {
      const p = price[o.current_version_id];
      return p && Number(p.amount) >= 1 && !['range', 'starting_from'].includes(String(p.price_type)) && String(p.currency || 'INR').toUpperCase() === 'INR';
    }).map(o => ({ ...o, amount: Number(price[o.current_version_id].amount) }));
    return { on: !!set.data?.enabled, offers: sellable, menus: menus.data || [] };
  }

  async function paint(box) {
    const body = box.querySelector('.body');
    body.textContent = 'Loading…';
    try {
      const d = await loadData();
      box.data = d;
      if (!d.on) { body.innerHTML = '<p>First turn on <b>GLIME checkout page</b> in "Buy button and GLIME checkout", save, then close and open this card again.</p>'; return; }
      if (!d.offers.length) { body.innerHTML = '<p>Add a service with one fixed price in Services first.</p>'; return; }
      if (d.menus.some(m => m.name.startsWith(TAG))) { body.innerHTML = '<p>Your sales menus are already made (names start with "Sales:"). Edit them below. To build again, delete them first.</p>'; return; }
      const hasWelcome = d.menus.some(m => m.is_welcome && m.is_active);
      body.innerHTML = `
        <label for="gskHello">Welcome message</label>
        <textarea id="gskHello" rows="2" maxlength="900">Hi! 👋 What would you like to see? Tap one below.</textarea>
        <label for="gskBuy">Buy button name</label>
        <input type="text" id="gskBuy" maxlength="20" value="Buy now">
        <label>Services to sell (up to ${MAX_PICK})</label>
        ${d.offers.map((o, i) => `<label class="ck"><input type="checkbox" value="${esc(o.id)}" ${i < MAX_PICK ? 'checked' : ''}> ${esc(o.name)} · ${esc(money(o.amount))}</label>`).join('')}
        ${hasWelcome ? '<p>You already have an Instagram welcome menu, so this one will not replace it. Turn the old one off and set this as welcome in the editor.</p>'
          : '<label class="ck"><input type="checkbox" name="welcome" checked> Send on a customer\'s first message</label>'}
        <p>The price written in the message does not change by itself if you change it in Services. The checkout page always charges the current price.</p>
        <button type="button">Build my Instagram sales menu</button>
        <div class="msg" role="status"></div>`;
    } catch (e) {
      console.warn('[GLIME sales kit]', e);
      body.textContent = 'Could not load. Close and open this card again.';
    }
  }

  async function build(box, btn) {
    const msg = box.querySelector('.msg');
    const d = box.data;
    const picked = [...box.querySelectorAll('input[type=checkbox][value]:checked')].filter(x => x.value !== 'on').map(x => d.offers.find(o => o.id === x.value)).filter(Boolean);
    const hello = box.querySelector('#gskHello').value.trim();
    const buy = cut(box.querySelector('#gskBuy').value, 20) || 'Buy now';
    if (!hello) { msg.textContent = 'Write a welcome message.'; return; }
    if (!picked.length || picked.length > MAX_PICK) { msg.textContent = 'Choose 1 to ' + MAX_PICK + ' services.'; return; }
    if (d.menus.length + picked.length + 1 > 30) { msg.textContent = 'You can have 30 Instagram menus. Delete some or choose fewer services.'; return; }

    const cid = state.client?.client_id;
    const base = { client_id: cid, channel: 'instagram', is_active: true, is_welcome: false, trigger_qa_id: null };
    const made = [];
    btn.disabled = true;
    msg.textContent = 'Building…';
    try {
      const used = new Set(['talk to us']);
      const chips = [];
      for (const [i, o] of picked.entries()) {
        const price = money(o.amount);
        const text = cut(o.name + '\nPrice: ' + price + (o.short_description ? '\n\n' + o.short_description : ''), 640);
        const r = await db.from('client_quick_menus').insert({ ...base, name: cut(TAG + o.name, 60), menu_type: 'cta', body_text: text,
          items: [{ key: 'b1', title: buy, action: 'url', url: 'https://glime.online/checkout.html?o=' + o.id }] }).select('id').single();
        if (r.error) throw r.error;
        made.push(r.data.id);
        let title = cut(o.name, 20);
        for (let n = 2; used.has(title.toLowerCase()); n++) title = cut(o.name, 17) + ' ' + n;
        used.add(title.toLowerCase());
        chips.push({ key: 's' + (i + 1), title, action: 'menu', target_menu_id: r.data.id });
      }
      chips.push({ key: 'team', title: 'Talk to us', action: 'human', reply_text: 'Sure! Our team will reply to you shortly.' });
      const welcome = !!box.querySelector('[name=welcome]')?.checked;
      const main = await db.from('client_quick_menus').insert({ ...base, name: TAG + 'Main menu', menu_type: 'buttons', body_text: hello, items: chips, is_welcome: welcome });
      if (main.error) throw main.error;
      box.querySelector('.body').innerHTML = '<p class="msg">Done! Your sales menu is ready. Reload, open the Instagram tab and press Review on "Sales: Main menu".</p><button type="button" data-reload>Reload now</button>';
    } catch (e) {
      console.warn('[GLIME sales kit]', e);
      if (made.length) await db.from('client_quick_menus').delete().eq('client_id', cid).in('id', made);
      btn.disabled = false;
      msg.textContent = 'Could not build the menu. Nothing was saved. Please try again.';
    }
  }

  function mount() {
    const root = document.getElementById('qbRoot');
    if (!root || !root.parentNode || root.dataset.channel !== 'instagram' || root.parentNode.querySelector(':scope > .gsk')) return;
    if (!document.getElementById('gskCss')) {
      const st = document.createElement('style');
      st.id = 'gskCss';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    const box = document.createElement('details');
    box.className = 'gsk';
    box.innerHTML = '<summary>Instagram sales menu in one tap</summary><div class="body"></div>';
    box.addEventListener('toggle', () => { if (box.open) paint(box); });
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-reload')) { location.hash = 'instagram-buttons'; location.reload(); }
      else build(box, b);
    });
    root.parentNode.insertBefore(box, root);
  }

  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
})();
