/* GLIME — WhatsApp Sales add-on:
   1) "Needs attention": chats where the customer asked for the team and the AI is paused until it is solved.
      Data comes from the read-only function glime_wa_attention_list (active whatsapp_ai_pauses of the logged-in client).
   2) Removes the Timeline card from Customer context.
   Needs whatsapp-sales-specialist.js first (uses window.GWA). */
(() => {
'use strict';
const G = window.GWA; if (!G) return;
const { sb, st, $, esc } = G;
const q = (s, r = document) => r.querySelector(s);
const A = { map: new Map(), on: false, at: 0, busy: false, ok: false };

const ago = v => { const s = (Date.now() - new Date(v).getTime()) / 1000; if (!(s >= 0)) return ''; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago'; };
const cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '\u2026' : t; };

async function load(force) {
  if (A.busy || (!force && Date.now() - A.at < 20000)) return;
  A.busy = true;
  try {
    const r = await sb.rpc('glime_wa_attention_list');
    if (!r.error) { A.map = new Map((r.data || []).map(x => [x.conversation_id, x])); A.ok = true; }
  } catch (_) {}
  A.at = Date.now(); A.busy = false; paint();
}

function badge(a) {
  const lbl = a.team_replied ? 'Team replied \u00b7 waiting for \u201csolved\u201d' : 'Customer wants your team \u00b7 AI paused';
  return `<div class="gwa-att"><span class="gwa-att-b">\ud83d\ude4b ${lbl}</span>${a.request_text ? `<small>\u201c${esc(cut(a.request_text, 70))}\u201d</small>` : ''}<small>${esc(ago(a.paused_at))}</small></div>`;
}

function paint() {
  const box = $('list'); if (!box) return;
  const bar = $('gwaAttn'), ids = new Set((st.convs || []).map(c => c.id));
  let count = 0; A.map.forEach((_, id) => { if (ids.has(id)) count++; });
  if (bar) {
    const b = bar.firstElementChild, t = '\u26a0 Needs attention (' + count + ')';
    if (b.textContent !== t) b.textContent = t;
    b.classList.toggle('on', A.on);
    bar.classList.toggle('hidden', !A.ok);
  }
  const rows = [...box.querySelectorAll('.conv[data-id]')]; let shown = 0;
  rows.forEach(r => {
    const a = A.map.get(r.dataset.id);
    r.querySelectorAll('.gwa-att').forEach(x => x.remove());
    if (a) { const cp = r.querySelector('.conv-copy'); if (cp) cp.insertAdjacentHTML('beforeend', badge(a)); }
    const hide = A.on && !a; r.classList.toggle('gwa-noattn', hide);
    if (!hide && !r.classList.contains('hidden')) shown++;
  });
  let em = $('gwaAttnEmpty');
  if (A.on && !shown) {
    if (!em) { em = document.createElement('div'); em.id = 'gwaAttnEmpty'; em.className = 'gwa-attn-empty'; box.appendChild(em); }
    em.textContent = 'No chats are waiting for your team right now. When a customer asks for your team, the chat appears here until it is solved.';
  } else if (em) em.remove();
}

/* Timeline card is not needed in Customer context */
function dropTimeline() {
  const ctx = $('context'); if (!ctx) return;
  ctx.querySelectorAll('.context-card').forEach(card => {
    const f = card.firstElementChild;
    if (f && f.textContent.trim().toLowerCase() === 'timeline') card.remove();
  });
  ctx.querySelectorAll('#ctxDynamic [class*="timeline"]').forEach(el => { const card = el.closest('.context-card') || el; if (card.id !== 'ctxDynamic') card.remove(); });
}

let inited = false;
function init() {
  if (inited) return; inited = true;
  const f = q('.filters');
  if (f) {
    const bar = document.createElement('div'); bar.id = 'gwaAttn'; bar.className = 'gwa-attn hidden';
    bar.innerHTML = '<button type="button">\u26a0 Needs attention (0)</button>';
    f.after(bar);
    bar.addEventListener('click', () => { A.on = !A.on; paint(); const l = $('list'); if (l) l.scrollTop = 0; });
    /* choosing All / Open / Closed leaves the attention view */
    document.addEventListener('click', e => { if (A.on && e.target.closest('.filters button')) { A.on = false; setTimeout(paint, 0); } }, true);
  }
  const cx = $('context');
  if (cx) new MutationObserver(dropTimeline).observe(cx, { childList: true, subtree: true });
  dropTimeline();
  setInterval(() => { if (!document.hidden) load(true); }, 30000);
  load(true);
}
document.addEventListener('gwa:ready', init);
document.addEventListener('gwa:list', () => { setTimeout(() => { load(); paint(); }, 0); });
document.addEventListener('gwa:messages', () => load());
if (st.booted) init();
})();
