/* =====================================================
   GLIME - SETTINGS > QUICK BUTTONS - INSTAGRAM REVIEW
   A test screen that behaves like an Instagram DM, for Instagram menus only.
     - Quick replies sit above the message box and disappear after a tap.
     - A link button is part of the message card.
     - The customer can also type instead of tapping.
   It takes over the "Review" button of Instagram menus. WhatsApp Review is
   unchanged. Nothing is sent to anyone and no tokens are used.
===================================================== */
(() => {
  'use strict';
  const shell = window.GLIME_SETTINGS;
  if (!shell?.state || !shell?.api) return;
  const { state, api } = shell;
  const db = api.supabase;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let el = null;
  let V = null; // { menus, start, biz, log, chips, live }

  const CSS = `
    .igr{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.8);display:flex;justify-content:center;align-items:center;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .igr-box{width:100%;max-width:400px;height:100%;max-height:780px;background:#000;color:#f5f5f5;display:flex;flex-direction:column;overflow:hidden}
    @media(min-width:460px){.igr-box{border-radius:28px;border:1px solid #333;height:92vh}}
    .igr-top{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #262626}
    .igr-av{width:32px;height:32px;flex:none;border-radius:50%;background:linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7);display:flex;align-items:center;justify-content:center;font-weight:800}
    .igr-top b{flex:1;font-size:.95rem;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    .igr-top button{background:none;border:1px solid #444;color:#fff;border-radius:8px;padding:6px 10px;font:inherit;font-size:.78rem;cursor:pointer}
    .igr-chat{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:6px;font-size:.93rem;line-height:1.4}
    .igr-in,.igr-out{max-width:78%;padding:9px 13px;border-radius:20px;white-space:pre-wrap;word-break:break-word}
    .igr-in{align-self:flex-start;background:#262626}
    .igr-out{align-self:flex-end;background:#3797f0;color:#fff}
    .igr-card{align-self:flex-start;max-width:78%;background:#262626;border-radius:18px;overflow:hidden}
    .igr-card div{padding:10px 13px;white-space:pre-wrap;word-break:break-word}
    .igr-card button{width:100%;background:none;border:0;border-top:1px solid #3a3a3a;color:#fff;font:inherit;font-weight:700;padding:11px;cursor:pointer}
    .igr-note{align-self:center;text-align:center;color:#a8a8a8;font-size:.75rem;max-width:92%;margin:4px 0;word-break:break-word}
    .igr-chips{display:flex;gap:8px;overflow-x:auto;padding:8px 12px;flex:none}
    .igr-chips button{flex:none;background:#000;border:1px solid #555;color:#fff;border-radius:999px;padding:8px 15px;font:inherit;font-size:.87rem;font-weight:600;cursor:pointer}
    .igr-bar{display:flex;gap:8px;padding:8px 12px;border-top:1px solid #262626}
    .igr-bar input{flex:1;min-width:0;background:#121212;border:1px solid #333;color:#fff;border-radius:999px;padding:10px 14px;font:inherit;font-size:16px}
    .igr-bar button{background:none;border:0;color:#3797f0;font:inherit;font-weight:800;cursor:pointer}
    .igr-foot{color:#8e8e8e;font-size:.7rem;text-align:center;padding:0 12px 10px}`;

  const items = m => (Array.isArray(m?.items) ? m.items : []);

  function showMenu(m) {
    V.chips = null;
    if (m.menu_type === 'cta') {
      V.log.push({ k: 'card', m });
    } else {
      V.log.push({ k: 'in', t: m.body_text });
      V.chips = m;
    }
  }

  function start() {
    const m = V.start;
    V.log = [];
    V.chips = null;
    if (m.is_welcome) {
      V.log.push({ k: 'out', t: 'Hi' });
      V.log.push({ k: 'note', t: 'First message (or first after 24 hours): your welcome menu is sent.' });
    } else if (V.question) {
      V.log.push({ k: 'out', t: V.question });
    } else {
      V.log.push({ k: 'note', t: 'This menu opens from a button in another menu.' });
    }
    if (m.is_active === false) V.log.push({ k: 'note', t: 'This menu is Off. Customers will not get it until you turn it on.' });
    showMenu(m);
  }

  function tap(menu, n) {
    const it = items(menu)[n];
    if (!it) return;
    V.chips = null; // Instagram removes quick replies once one is used
    if (it.action === 'url') {
      V.log.push({ k: 'note', t: 'Opens in the customer\'s browser: ' + (it.url || '(no link set)') });
      return;
    }
    V.log.push({ k: 'out', t: it.title });
    if (it.action === 'menu') {
      const next = V.menus.find(x => x.id === it.target_menu_id);
      if (!next) V.log.push({ k: 'note', t: 'The menu this button should open was not found. Edit the button and choose a menu.' });
      else if (next.is_active === false) V.log.push({ k: 'note', t: 'The menu "' + next.name + '" is Off, so the customer will not get it.' });
      else showMenu(next);
      return;
    }
    if (it.reply_text) V.log.push({ k: 'in', t: it.reply_text });
    if (it.action === 'human') V.log.push({ k: 'note', t: 'The chat is handed over to your team.' });
  }

  function render() {
    const chat = V.log.map((s, i) => {
      if (s.k === 'card') {
        const b = items(s.m)[0];
        const live = i === V.log.length - 1;
        return `<div class="igr-card"><div>${esc(s.m.body_text)}</div>${b ? `<button type="button" data-igr="card" data-i="${i}" ${live ? '' : 'disabled'}>${esc(b.title)}</button>` : ''}</div>`;
      }
      return `<div class="igr-${s.k}">${esc(s.t)}</div>`;
    }).join('');
    el.querySelector('.igr-chat').innerHTML = chat;
    el.querySelector('.igr-chips').innerHTML = V.chips
      ? items(V.chips).slice(0, 13).map((it, n) => `<button type="button" data-igr="chip" data-i="${n}">${esc(it.title)}</button>`).join('')
      : '';
    const sc = el.querySelector('.igr-chat');
    sc.scrollTop = sc.scrollHeight;
  }

  function close() {
    el?.remove();
    el = null;
    V = null;
    document.removeEventListener('keydown', onKey);
  }
  const onKey = e => { if (e.key === 'Escape') close(); };

  function frame() {
    if (!document.getElementById('igrCss')) {
      const st = document.createElement('style');
      st.id = 'igrCss';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    el = document.createElement('div');
    el.className = 'igr';
    const biz = state.client?.business_name || 'Your business';
    el.innerHTML = `
      <div class="igr-box" role="dialog" aria-modal="true" aria-label="Instagram review">
        <div class="igr-top"><span class="igr-av">${esc(Array.from(biz)[0].toUpperCase())}</span><b>${esc(biz)}</b>
          <button type="button" data-igr="restart">Start again</button><button type="button" data-igr="close" aria-label="Close">✕</button></div>
        <div class="igr-chat"><div class="igr-note">Loading…</div></div>
        <div class="igr-chips"></div>
        <form class="igr-bar"><input placeholder="Message…" aria-label="Type as a customer" maxlength="500"><button type="submit">Send</button></form>
        <div class="igr-foot">Test only, nothing is sent. Instagram shows quick replies in the mobile app, not on desktop.</div>
      </div>`;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-igr]');
      if (e.target === el || b?.dataset.igr === 'close') return close();
      if (!b || !V?.log) return;
      if (b.dataset.igr === 'restart') start();
      else if (b.dataset.igr === 'chip') tap(V.chips, Number(b.dataset.i));
      else if (b.dataset.igr === 'card') tap(V.log[Number(b.dataset.i)].m, 0);
      render();
    });
    el.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      const input = e.currentTarget.querySelector('input');
      const t = input.value.trim();
      if (!t || !V?.log) return;
      input.value = '';
      V.chips = null;
      V.log.push({ k: 'out', t });
      V.log.push({ k: 'note', t: 'Typed messages are answered by your Fixed Q&A or AI. This test does not run them.' });
      render();
    });
    document.body.appendChild(el);
    document.addEventListener('keydown', onKey);
  }

  async function open(id) {
    close();
    frame();
    const mine = el;
    try {
      const { data, error } = await db.from('client_quick_menus')
        .select('id,name,channel,menu_type,body_text,items,is_active,is_welcome,trigger_qa_id')
        .eq('client_id', state.client?.client_id).eq('channel', 'instagram');
      if (error) throw error;
      const m = (data || []).find(x => x.id === id);
      if (!m) throw new Error('menu not found');
      let question = '';
      if (m.trigger_qa_id) {
        const q = await db.from('client_fixed_qa').select('question').eq('id', m.trigger_qa_id).maybeSingle();
        question = q.data?.question || 'A question that matches your Fixed Q&A';
      }
      if (el !== mine) return;
      V = { menus: data, start: m, question, log: [], chips: null };
      start();
      render();
    } catch (e) {
      console.warn('[GLIME instagram review]', e);
      if (el === mine) el.querySelector('.igr-chat').innerHTML = '<div class="igr-note">Could not load this menu. Close and try again.</div>';
    }
  }

  /* Capture phase: runs before the editor's own click handler. */
  document.addEventListener('click', e => {
    const btn = e.target.closest?.('#qbRoot [data-act="review"]');
    if (!btn) return;
    const tab = document.querySelector('#qbRoot [data-act="tab"][aria-selected="true"]');
    if (tab?.dataset.v !== 'instagram') return;
    e.preventDefault();
    e.stopPropagation();
    open(btn.dataset.id);
  }, true);
})();
