/* GLIME — Instagram Sales add-on:
   1) Block customer (same idea as the WhatsApp page): AI and sending stop for that chat, fixed notice is stored with the block.
   2) When a customer taps the WhatsApp button and the two leads are linked, their WhatsApp number shows here automatically.
   Needs instagram-sales-specialist.js first (uses window.GIG). Frontend only.
   Block writes instagram_conversations.is_blocked / blocked_at / block_message; if those columns do not exist yet,
   the block is kept on this device only and the user is told so. */
(() => {
'use strict';
const G = window.GIG; if (!G) return;
const { db, S, $, toast } = G;
const c = v => String(v ?? '').trim();
const BLOCK_MSG = 'Namaste. Aapka yeh account is business ki taraf se block kar diya gaya hai. Hamare system ne aapke messages me spam ya galat istemal (misuse) jaisi activity payi hai, jaise bar-bar same message bhejna, bina matlab ke ya galat messages bhejna, ya business ko pareshan karne wali baatein. Isi wajah se ab is chat par aapko koi AI ya automatic reply nahi milega aur aapke naye messages par koi action nahi liya jayega.\n\nAgar aapko lagta hai ki yeh galti se hua hai, to kripya business se unke official contact number ya email par seedhe sampark karein. Dhanyavaad.';
const digits = v => { const d = c(v).replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };
const WA = {};            /* instagram lead id -> WhatsApp number found automatically */
let lastLeads = null;

/* the open chat, always as the freshest row */
const convOf = () => S.sel ? (S.convs.find(x => x.id === S.sel.id) || S.sel) : null;

/* ---------- blocked customers ---------- */
const blkLocal = () => { try { return JSON.parse(localStorage.getItem('gig_blocked') || '{}') || {}; } catch (_) { return {}; } };
const isBlk = x => { if (!x) return false; if (typeof x.is_blocked === 'boolean') return x.is_blocked; return !!blkLocal()[x.id]; };

function applyBlockUi() {
  const chat = $('chat'), on = isBlk(convOf());
  if (chat.classList.contains('gig-blocked') !== on) chat.classList.toggle('gig-blocked', on);
  const bar = $('gigBlk');
  if (bar) {
    const t = on ? '🚫 Customer blocked. Sending is off for this chat until you unblock.' : '';
    if (bar.textContent !== t) bar.textContent = t;
    if (bar.classList.contains('hide') === on) bar.classList.toggle('hide', !on);
  }
  const b = $('gigBlockBtn');
  if (b && !b.disabled) {
    const t = on ? '✓ Unblock customer' : '🚫 Block customer';
    if (b.textContent !== t) b.textContent = t;
    if (b.classList.contains('on') !== on) b.classList.toggle('on', on);
  }
}
function dlg(on) { const d = $('gigDlg'); if (d) d.classList.toggle('on', on); }
function blockDialog() {
  const x = convOf(); if (!x) return;
  const nm = x.username ? '@' + x.username : 'this customer';
  $('gigDlgText').textContent = 'AI will stop replying to ' + nm + ' and you won\u2019t be able to send messages in this chat until you unblock. If they message again, they receive this notice:';
  $('gigDlgMsg').textContent = BLOCK_MSG;
  dlg(true);
}
async function setBlocked(on, btn) {
  const x = convOf(); if (!x) return;
  if (btn) { btn.dataset.o = btn.textContent; btn.disabled = true; btn.textContent = on ? 'Blocking…' : 'Unblocking…'; }
  try {
    const patch = on ? { is_blocked: true, blocked_at: new Date().toISOString(), block_message: BLOCK_MSG } : { is_blocked: false, blocked_at: null };
    const r = await db.from('instagram_conversations').update(patch).eq('id', x.id).eq('client_id', S.cid).select('id');
    let cloud = true;
    if (r.error) {
      if (/column|schema cache|does not exist/i.test(String(r.error.message || ''))) cloud = false; else throw r.error;
    } else if (!r.data || !r.data.length) cloud = false;
    const l = blkLocal();
    if (cloud) { delete l[x.id]; [x, S.sel].forEach(o => { if (o && o.id === x.id) o.is_blocked = on; }); }
    else if (on) l[x.id] = 1; else delete l[x.id];
    try { localStorage.setItem('gig_blocked', JSON.stringify(l)); } catch (_) {}
    dlg(false); applyBlockUi(); decorate();
    if (cloud) toast(on ? 'Customer blocked.' : 'Customer unblocked.');
    else toast((on ? 'Blocked on this device only' : 'Unblocked on this device only') + ' \u2014 the server could not save it, so AI may still reply.', true);
  } catch (e) { toast(e.message || 'Could not update the block.', true); }
  finally { if (btn) { btn.disabled = false; if (btn.dataset.o) btn.textContent = btn.dataset.o; } applyBlockUi(); }
}
function blockToggle() { if (isBlk(convOf())) setBlocked(false); else blockDialog(); }

/* ---------- WhatsApp number found automatically ---------- */
/* Looks at (a) the link made when the customer taps the WhatsApp button in Instagram and (b) WhatsApp chats already attached to the lead. */
async function loadWaLinks() {
  const leads = S.leads, ids = Object.keys(leads || {}); if (!ids.length || !S.cid) return;
  const found = {};
  try {
    const d = await db.from('lead_duplicates').select('lead_id,possible_lead_id,status,match_reasons').neq('status', 'rejected').order('created_at', { ascending: false }).limit(1000);
    const pairs = [], others = new Set();
    (d.data || []).forEach(r => {
      if (!Array.isArray(r.match_reasons) || !r.match_reasons.some(m => m && m.field === 'instagram_whatsapp_link')) return;
      [[r.lead_id, r.possible_lead_id], [r.possible_lead_id, r.lead_id]].forEach(([a, o]) => { if (leads[a] && o) { pairs.push([a, o]); others.add(o); } });
    });
    const list = [...others], byId = {};
    for (let i = 0; i < list.length; i += 100) {
      const r = await db.from('leads').select('id,whatsapp,mobile').in('id', list.slice(i, i + 100));
      (r.data || []).forEach(x => { byId[x.id] = x; });
    }
    pairs.forEach(([a, o]) => { const t = byId[o], num = t && (t.whatsapp || t.mobile); if (num && !found[a]) found[a] = num; });
  } catch (_) {}
  try {
    const r = await db.from('whatsapp_conversations').select('lead_id,customer_phone').eq('client_id', S.cid).not('lead_id', 'is', null).limit(1000);
    (r.data || []).forEach(x => { if (leads[x.lead_id] && x.customer_phone && !found[x.lead_id]) found[x.lead_id] = x.customer_phone; });
  } catch (_) {}
  Object.keys(WA).forEach(k => delete WA[k]); Object.assign(WA, found);
}
function paintWa() {
  const cell = $('gigWaCell'); if (!cell) return;
  const x = convOf(), l = x && G.leadOf(x);
  if (!x || !l) { if (!cell.classList.contains('hide')) cell.classList.add('hide'); return; }
  const auto = !l.whatsapp && WA[l.id] ? WA[l.id] : '', wa = l.whatsapp || auto;
  if (cell.classList.contains('hide') === !!wa) cell.classList.toggle('hide', !wa);
  const t = wa ? wa + (auto ? ' \u00b7 linked automatically' : '') : '\u2014', n = $('gigWaNum');
  if (n.textContent !== t) n.textContent = t;
  const open = $('gigWaOpen');
  if (wa) { open.href = 'whatsapp-sales-specialist.html?lead=' + encodeURIComponent(l.id) + '&phone=' + encodeURIComponent(wa); open.classList.remove('hide'); }
  else open.classList.add('hide');
  if (auto) {
    const d = digits(auto);
    $('dCall').classList.remove('hide'); $('dCall').href = 'tel:+' + d;
    $('dWaLink').classList.remove('hide'); $('dWaLink').href = 'https://wa.me/' + d;
    const st = $('dLinkSt'), s = 'WhatsApp number linked automatically: ' + auto;
    if (st && st.textContent !== s) st.textContent = s;
  }
}

/* ---------- inbox badges ---------- */
function decorate() {
  if (!S.cid) return;
  if (S.leads !== lastLeads) { lastLeads = S.leads; loadWaLinks().then(() => { decorate(); paintWa(); }); }
  const rows = document.querySelectorAll('#list .row-i[data-id]'); if (!rows.length) return;
  const byId = new Map(S.convs.map(v => [v.id, v]));
  rows.forEach(r => {
    const conv = byId.get(r.dataset.id), bd = r.querySelector('.bd'); if (!conv || !bd) return;
    const has = bd.querySelector('.gig-b'), blk = isBlk(conv);
    if (blk && !has) bd.insertAdjacentHTML('afterbegin', '<span class="b wait gig-b">🚫 Blocked</span>');
    else if (!blk && has) has.remove();
    const l = G.leadOf(conv);
    if (l && !l.whatsapp && WA[l.id] && !bd.querySelector('.b.wa')) bd.insertAdjacentHTML('beforeend', '<span class="b wa">🔗 WhatsApp linked</span>');
  });
}

/* ---------- wiring ---------- */
function init() {
  /* banner inside the chat */
  const win = $('win');
  if (win) { const bar = document.createElement('div'); bar.id = 'gigBlk'; bar.className = 'gig-bar hide'; bar.setAttribute('role', 'status'); win.after(bar); }
  /* block button in customer details */
  const ai = $('dAi');
  if (ai) { ai.insertAdjacentHTML('afterend', '<button type="button" id="gigBlockBtn" class="btn ghost full gig-blkbtn">🚫 Block customer</button>'); $('gigBlockBtn').onclick = blockToggle; }
  /* WhatsApp number cell in customer details */
  const mob = $('dMobile'), cell = mob && mob.parentElement;
  if (cell) cell.insertAdjacentHTML('afterend', '<div id="gigWaCell" class="gig-wa hide"><small>WhatsApp</small><b id="gigWaNum">\u2014</b><a id="gigWaOpen" class="hide" href="#">Open WhatsApp Sales</a></div>');
  /* confirm dialog */
  document.body.insertAdjacentHTML('beforeend', '<div id="gigDlg" class="dlg"><div class="dlg-b"><h3>Block this customer?</h3><p id="gigDlgText"></p><div id="gigDlgMsg" class="gig-msg"></div><div class="row"><button id="gigDlgNo" class="btn ghost" type="button">Cancel</button><button id="gigDlgOk" class="btn dng" type="button">Block customer</button></div></div></div>');
  $('gigDlgNo').onclick = () => dlg(false);
  $('gigDlgOk').onclick = () => setBlocked(true, $('gigDlgOk'));
  $('gigDlg').addEventListener('click', e => { if (e.target === $('gigDlg')) dlg(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('gigDlg').classList.contains('on')) { e.stopImmediatePropagation(); dlg(false); } }, true);
  window.addEventListener('popstate', () => dlg(false));
  /* chat ⋮ menu: add Block / Unblock just above Delete chat (runs after the page's own handler built the menu) */
  $('cMore').addEventListener('click', () => {
    const p = $('pop'); if (!p.classList.contains('on')) return;
    const b = document.createElement('button'); b.className = 'd'; b.textContent = isBlk(convOf()) ? 'Unblock customer' : 'Block customer';
    b.onclick = () => { p.classList.remove('on'); blockToggle(); };
    p.insertBefore(b, p.lastElementChild);
  });
  /* a blocked customer: nothing is sent from this chat (runs before the page's own send handlers) */
  $('send').addEventListener('click', e => { if (isBlk(convOf())) { e.stopImmediatePropagation(); e.preventDefault(); toast('This customer is blocked. Unblock to send messages.', true); } }, true);
  $('input').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && isBlk(convOf())) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  /* react when the page opens a chat or redraws the details / inbox */
  const mo = new MutationObserver(() => { applyBlockUi(); paintWa(); });
  ['dTitle', 'dLinkSt', 'cName', 'cHandle'].forEach(id => { const e = $(id); if (e) mo.observe(e, { childList: true, characterData: true, subtree: true }); });
  mo.observe($('chat'), { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => decorate()).observe($('list'), { childList: true });
  applyBlockUi(); paintWa(); decorate();
}
init();
})();
