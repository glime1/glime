/* =====================================================
   GLIME - SETTINGS > QUICK BUTTONS - ASSIST (added 2026-12-06)
   Sits on top of the Quick Buttons editor and changes nothing in it:
     1. "What to fill where" guide that follows the menu type.
     2. Generate with AI: the owner says what the menu is for, ticks the
        services to talk about (name, description and PRICE come from
        Services), and the AI fills the message, button names, replies or
        carousel cards. Nothing is saved until the owner presses Save.
        Tokens are charged to the client's AI credits (services-ai, task quick_menu).
     3. Clearer text boxes (higher contrast) inside the phone.
   The editor is filled the same way a person types (values + input/change
   events), so every limit and counter of the editor keeps working.
===================================================== */
(() => {
  'use strict';
  const shell = window.GLIME_SETTINGS;
  if (!shell?.state || !shell?.api) return;
  const { state, api } = shell;
  const ui = shell.ui || {};
  const db = api.supabase;
  const esc = ui.escapeHtml || (s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const toast = (m, bad) => (ui.toast ? ui.toast(m, !!bad) : alert(m));
  const wait = ms => new Promise(r => setTimeout(r, ms));

  const S = { services: null, loading: false, picked: new Set(), open: false, busy: false };

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById('qbaCss')) return;
    const st = document.createElement('style');
    st.id = 'qbaCss';
    st.textContent = `
      #qbPhone .qb-pi{border:1px dashed rgba(255,255,255,.6)!important;background:rgba(255,255,255,.08)!important;color:#fff!important}
      #qbPhone .qb-pi::placeholder{color:rgba(255,255,255,.72)!important}
      #qbPhone .qb-pi.dim{color:rgba(255,255,255,.92)!important}
      #qbPhone .qb-pi:focus{border:1px solid #fff!important;background:rgba(255,255,255,.14)!important}
      #qbPhone .qb-count{color:rgba(255,255,255,.8)!important}
      #qbEditor .qb-label,#qbEditor label{color:rgba(255,255,255,.92)}
      .qba{border:1px solid rgba(160,130,255,.55);background:rgba(120,90,255,.12);border-radius:14px;padding:14px;margin:0 0 14px;color:#fff}
      .qba h4{margin:0 0 4px;font-size:1rem;font-weight:800}
      .qba p{margin:0 0 8px;font-size:.86rem;line-height:1.5;color:rgba(255,255,255,.92)}
      .qba-row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
      .qba-btn{border:0;border-radius:10px;padding:10px 14px;font:inherit;font-weight:800;font-size:.9rem;cursor:pointer;background:linear-gradient(135deg,#8b5cf6,#ec4899);color:#fff}
      .qba-btn.ghost{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.4)}
      .qba-btn:disabled{opacity:.55;cursor:default}
      .qba input[type=text],.qba select{width:100%;box-sizing:border-box;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.5);color:#fff;border-radius:10px;padding:10px;font:inherit;font-size:16px}
      .qba label.lb{display:block;font-size:.8rem;font-weight:800;margin:10px 0 4px}
      .qba-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      @media(max-width:560px){.qba-grid{grid-template-columns:1fr}}
      .qba-svc{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid rgba(255,255,255,.3);border-radius:10px;margin:6px 0;cursor:pointer;background:rgba(0,0,0,.22)}
      .qba-svc.on{border-color:#c4b5fd;background:rgba(139,92,246,.28)}
      .qba-svc input{margin-top:3px;width:18px;height:18px}
      .qba-svc b{display:block;font-size:.9rem}
      .qba-svc span{font-size:.8rem;color:rgba(255,255,255,.85)}
      .qba-note{font-size:.8rem;line-height:1.5;color:rgba(255,255,255,.88);background:rgba(0,0,0,.25);border-radius:10px;padding:8px 10px;margin-top:8px}
      .qba ul{margin:6px 0 0;padding-left:18px;font-size:.84rem;line-height:1.55}
    `;
    document.head.appendChild(st);
  }

  /* ---------- Services (name, description, price) ---------- */
  const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ' };
  const fmt = (n, cur) => {
    const v = Number(n);
    if (!isFinite(v)) return '';
    const s = Number.isInteger(v) ? String(v) : v.toFixed(2);
    return (SYM[String(cur || 'INR').toUpperCase()] || String(cur || '') + ' ') + s;
  };
  function priceText(p) {
    if (!p) return '';
    const per = p.billing_period && !['one_time', 'once', 'none'].includes(String(p.billing_period)) ? ' / ' + String(p.billing_period).replace(/_/g, ' ') : '';
    if (p.price_type === 'range' && p.min_amount != null && p.max_amount != null) return fmt(p.min_amount, p.currency) + ' to ' + fmt(p.max_amount, p.currency) + per;
    if (p.price_type === 'starting_from') return 'Starting from ' + fmt(p.amount ?? p.min_amount, p.currency) + per;
    return p.amount != null ? fmt(p.amount, p.currency) + per : '';
  }
  async function loadServices() {
    if (S.services || S.loading) return;
    S.loading = true;
    try {
      const cid = state.client?.client_id;
      const { data: offers, error } = await db.from('offers').select('id,name,short_description,status,current_version_id').eq('client_id', cid).order('updated_at', { ascending: false }).limit(100);
      if (error) throw error;
      const rows = (offers || []).filter(o => o.name && (!o.status || !['archived', 'deleted'].includes(String(o.status))));
      const vids = rows.map(o => o.current_version_id).filter(Boolean);
      const price = {};
      if (vids.length) {
        const { data: ps } = await db.from('offer_prices').select('offer_version_id,amount,currency,price_type,min_amount,max_amount,billing_period,is_active,created_at').in('offer_version_id', vids).eq('is_active', true).order('created_at', { ascending: true });
        (ps || []).forEach(p => { if (!price[p.offer_version_id]) price[p.offer_version_id] = p; });
      }
      S.services = rows.map(o => ({ id: o.id, name: o.name, description: o.short_description || '', price: priceText(price[o.current_version_id]) }));
    } catch (e) {
      console.warn('[GLIME Quick Buttons assist] services:', e);
      S.services = [];
    }
    S.loading = false;
  }

  /* ---------- guide ---------- */
  function guideHtml(type, ig) {
    const common = '<li><b>Menu name</b> (top): only for you, customers never see it.</li>';
    const g = {
      buttons: `${common}<li><b>Message</b>: what the customer reads first, e.g. "Which service would you like?"</li><li><b>Button text</b> (max 20 letters): the short name on each button.</li><li><b>Tap a button, then fill "When the customer taps"</b>: the reply that customer gets. Put the price and one next step there.</li>`,
      list: `${common}<li><b>Message</b>, then <b>List button text</b> (e.g. "See services").</li><li>Each option: <b>title</b> (max 24), a short <b>description</b> (price fits well here) and optional <b>section</b> name.</li><li><b>Tap an option</b> to write the reply the customer gets.</li>`,
      cta: `${common}<li><b>Message</b> and <b>Button text</b>, then the <b>link</b> that opens when tapped (booking page, catalogue, website).</li>`,
      carousel: `${common}<li><b>Opening message</b>, then for each card: pick the <b>service</b> (photo comes from Services), a <b>card name</b> and a <b>card text</b> (price goes here).</li><li>Button names: first button default "Shop Now" starts the order and secure payment; the second can open another menu, send a text or be hidden.</li>`
    };
    return `<ul>${g[type] || g.buttons}${ig ? '<li>Instagram: only quick replies and one link button.</li>' : ''}</ul>`;
  }

  /* ---------- helpers on the editor ---------- */
  const q = (s, r) => (r || document).querySelector(s);
  const qa = (s, r) => Array.from((r || document).querySelectorAll(s));
  function setVal(el, v) {
    if (!el) return false;
    el.value = v;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    return true;
  }
  const cards = () => qa('#qbPhone [data-pi]');
  const fld = (f, i) => q(`#qbPhone [data-f="${f}"][data-i="${i}"]`);
  const gfld = f => q(`#qbPhone [data-f="${f}"]:not([data-i])`);

  async function ensureCount(n) {
    for (let k = 0; k < 14 && cards().length < n; k++) {
      const b = q('#qbPhone [data-act="add-item"]');
      if (!b || b.disabled) break;
      b.click();
      await wait(30);
    }
  }

  async function applyResult(type, ig, d, svcs) {
    setVal(gfld('body_text'), d.body || '');
    if (!ig && type !== 'carousel') {
      if (gfld('header_text')) setVal(gfld('header_text'), d.header || '');
      if (gfld('footer_text')) setVal(gfld('footer_text'), d.footer || '');
    }
    if (type === 'carousel') {
      await ensureCount(svcs.length);
      for (let i = 0; i < svcs.length; i++) {
        const sel = fld('offer_id', i);
        if (sel && qa('option', sel).some(o => o.value === svcs[i].id && !o.disabled)) { setVal(sel, svcs[i].id); await wait(30); }
        const c = (d.cards || [])[i] || {};
        setVal(fld('title', i), c.title || svcs[i].name);
        setVal(fld('card_text', i), c.card_text || '');
      }
      return;
    }
    if (type === 'cta') {
      setVal(fld('title', 0), d.title || '');
      return;
    }
    const items = d.items || [];
    await ensureCount(items.length);
    if (type === 'list' && gfld('list_button_text')) setVal(gfld('list_button_text'), d.list_button_text || '');
    for (let i = 0; i < items.length; i++) {
      setVal(fld('title', i), items[i].title);
      if (type === 'list') setVal(fld('description', i), items[i].description || '');
    }
    /* replies live under the tapped button */
    for (let i = 0; i < items.length; i++) {
      const w = q(`#qbPhone [data-pi="${i}"]`);
      if (w) w.click();
      await wait(40);
      const act = q('#qbFlow select[data-f="action"]');
      if (act && act.value !== 'text' && qa('option', act).some(o => o.value === 'text')) { setVal(act, 'text'); await wait(40); }
      setVal(q(`#qbFlow textarea[data-f="reply_text"]`), items[i].reply || '');
    }
    const first = q('#qbPhone [data-pi="0"]');
    if (first) first.click();
  }

  /* ---------- panel ---------- */
  function panelHtml(type, ig) {
    const word = { buttons: 'buttons', list: 'options', cta: '', carousel: 'cards' }[type] || 'buttons';
    const maxN = type === 'list' ? 10 : ig ? 13 : 3;
    const svcs = S.services;
    const svcHtml = !svcs
      ? '<div class="qba-note">Loading your services…</div>'
      : !svcs.length
        ? '<div class="qba-note">You have no services yet. Add them in <b>Services</b> and their name and price will appear here. You can still Generate: just describe your menu above.</div>'
        : svcs.map(s => `<label class="qba-svc ${S.picked.has(s.id) ? 'on' : ''}"><input type="checkbox" data-svc="${esc(s.id)}" ${S.picked.has(s.id) ? 'checked' : ''}><div><b>${esc(s.name)}</b><span>${s.price ? esc(s.price) : 'No price saved in Services'}</span></div></label>`).join('');
    return `
      <div class="qba" id="qba">
        <h4>✨ Generate with AI</h4>
        <p>Say what this menu is for, tick the services to talk about (their price comes from Services), press Generate. Check the texts, change anything you like, then press Save.</p>
        <label class="lb" for="qbaTopic">What is this menu for?</label>
        <input type="text" id="qbaTopic" maxlength="300" placeholder="e.g. Welcome message with our facial packages and prices">
        <div class="qba-grid">
          <div><label class="lb" for="qbaLang">Language</label><select id="qbaLang"><option value="hinglish">Hinglish</option><option value="hi">Hindi (Devanagari)</option><option value="en">English</option></select></div>
          ${type === 'buttons' || type === 'list' ? `<div><label class="lb" for="qbaN">How many ${word}?</label><select id="qbaN">${Array.from({ length: maxN }, (_, i) => `<option value="${i + 1}" ${i + 1 === (type === 'list' ? 5 : 3) ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div>` : ''}
        </div>
        <label class="lb">Services to include ${type === 'carousel' ? '(choose 2 to 10, one card each)' : '(optional)'}</label>
        <div id="qbaSvc" style="max-height:230px;overflow:auto">${svcHtml}</div>
        <div class="qba-row"><button type="button" class="qba-btn" id="qbaGo">✨ Generate</button><button type="button" class="qba-btn ghost" id="qbaGuideBtn">What to fill where</button></div>
        <div id="qbaGuide" style="display:${S.open ? 'block' : 'none'}">${guideHtml(type, ig)}</div>
        ${type === 'carousel' ? '<div class="qba-note"><b>Cards and Meta:</b> cards are delivered through your connected WhatsApp (Meta) number as normal chat messages: the opening text, then one message per card with the photo, text and buttons. No template approval is needed. Like any normal WhatsApp message they reach the customer within 24 hours of their last message.</div>' : ''}
        <div class="qba-note">The AI only uses the name, description and price saved in Services. It never makes up offers. Uses a few of your AI tokens.</div>
      </div>`;
  }

  function mount() {
    const ed = q('#qbEditor');
    const ph = q('#qbPhone');
    if (!ed || !ph) return;
    const type = (q('#qbType') || {}).value || 'buttons';
    const ig = !!q('#qbPhone .qb-phone.ig');
    const cur = q('#qba');
    if (cur && cur.dataset.t === type + ig) return;
    if (cur) cur.remove();
    css();
    const wrap = document.createElement('div');
    wrap.innerHTML = panelHtml(type, ig);
    const el = wrap.firstElementChild;
    el.dataset.t = type + ig;
    ph.parentNode.insertBefore(el, ph);
    if (!S.services) loadServices().then(() => { const c = q('#qba'); if (c) { c.remove(); mount(); } });
  }

  async function go() {
    if (S.busy) return;
    const type = (q('#qbType') || {}).value || 'buttons';
    const ig = !!q('#qbPhone .qb-phone.ig');
    const topic = (q('#qbaTopic') || {}).value?.trim();
    if (!topic) return toast('Write in a few words what this menu is for.', true);
    const svcs = (S.services || []).filter(s => S.picked.has(s.id)).slice(0, 10);
    if (type === 'carousel' && svcs.length < 2) return toast('Tick at least 2 services, one card is made for each.', true);
    const btn = q('#qbaGo');
    S.busy = true;
    btn.disabled = true;
    btn.textContent = 'Writing…';
    try {
      const { data, error } = await db.functions.invoke('services-ai', {
        body: { task: 'quick_menu', channel: ig ? 'instagram' : 'whatsapp', menu_type: type, topic, language: (q('#qbaLang') || {}).value || 'hinglish', item_count: Number((q('#qbaN') || {}).value) || 0, services: svcs.map(s => ({ name: s.name, description: s.description, price: s.price })) }
      });
      if (error) {
        let m = error.message;
        try { const j = await error.context.json(); m = j.error || m; } catch (_e) {}
        throw new Error(m);
      }
      if (!data || !data.ok) throw new Error((data && data.error) || 'AI could not write the menu.');
      await applyResult(type, ig, data.data, svcs);
      toast('Done. Check the texts, edit if needed, then press Save.');
    } catch (e) {
      toast(e.message || 'Something went wrong.', true);
    }
    S.busy = false;
    const b2 = q('#qbaGo');
    if (b2) { b2.disabled = false; b2.textContent = '✨ Generate'; }
  }

  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#qbaGo')) return void go();
    if (t.closest('#qbaGuideBtn')) { S.open = !S.open; const g = q('#qbaGuide'); if (g) g.style.display = S.open ? 'block' : 'none'; }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t && t.dataset && t.dataset.svc) {
      if (t.checked) S.picked.add(t.dataset.svc); else S.picked.delete(t.dataset.svc);
      const l = t.closest('.qba-svc'); if (l) l.classList.toggle('on', t.checked);
    }
  });

  let tm = null;
  new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(mount, 60); }).observe(document.body, { childList: true, subtree: true });
})();
