(() => {
'use strict';
/* Posts tab for instagram-comments.html: the client links each Instagram post to one of their offers
   and can add a short note for the AI. The AI then reads the offer (name, price, options) directly,
   so it needs fewer tokens and never guesses a price. Saved in instagram_posts.mapped_offer_id / ai_note. */
const U = 'https://ufoulgbiqgjriwapuopc.supabase.co';
const K = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
const db = window.supabase.createClient(U, K);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
const P = { cid: null, posts: [], offers: [], ready: false, busy: false, f: 'all' };

function toast(m, err) {
  document.querySelector('.toast')?.remove();
  const e = document.createElement('div');
  e.className = 'toast' + (err ? ' err' : ''); e.textContent = m;
  document.body.appendChild(e); setTimeout(() => e.remove(), 3800);
}

async function ensureClient() {
  if (P.cid) return;
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  if (!data.session) { location.href = 'login.html'; throw new Error('Please sign in.'); }
  const c = await db.from('client_data').select('client_id').eq('auth_user_id', data.session.user.id).maybeSingle();
  if (c.error) throw c.error;
  if (!c.data?.client_id) throw new Error('Client account not found.');
  P.cid = c.data.client_id;
}

async function loadAll() {
  await ensureClient();
  const [pr, of] = await Promise.all([
    db.from('instagram_posts').select('id,ig_media_id,media_url,permalink,caption,mapped_offer_id,ai_note,fetched_at')
      .eq('client_id', P.cid).order('fetched_at', { ascending: false }).limit(100),
    db.from('offers').select('id,name,status').eq('client_id', P.cid).eq('status', 'active').order('name', { ascending: true }).limit(300)
  ]);
  if (pr.error) throw pr.error;
  P.posts = pr.data || [];
  P.offers = of.data || [];
  P.ready = true;
}

/* Suggestion only (never saved automatically): find the offer whose name appears in the post caption.
   Runs in the browser, uses no AI tokens. A suggestion is made only when exactly one offer is the best match. */
const norm = t => String(t || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
function suggestFor(p) {
  if (p.mapped_offer_id) return null;
  const cap = ' ' + norm(p.caption) + ' ';
  if (cap.trim().length < 3) return null;
  const capTok = new Set(cap.trim().split(' '));
  let best = null, bestScore = 0, tie = false;
  for (const o of P.offers) {
    const n = norm(o.name); if (n.length < 3) continue;
    const toks = n.split(' ').filter(Boolean);
    let score = 0;
    if (cap.includes(' ' + n + ' ')) score = toks.length * 2 + 1;
    else if (toks.length > 1 && toks.every(t => capTok.has(t))) score = toks.length;
    if (!score) continue;
    if (score > bestScore) { best = o; bestScore = score; tie = false; }
    else if (score === bestScore) tie = true;
  }
  return best && !tie ? best : null;
}

function optionsFor(p) {
  const list = P.offers.slice();
  const missing = p.mapped_offer_id && !list.some(o => o.id === p.mapped_offer_id);
  return `<option value=''>Not linked (AI will not guess a price)</option>`
    + (missing ? `<option value='${esc(p.mapped_offer_id)}' selected>Linked offer (not active now)</option>` : '')
    + list.map(o => `<option value='${esc(o.id)}'${o.id === p.mapped_offer_id ? ' selected' : ''}>${esc(o.name)}</option>`).join('');
}

function card(p) {
  const cap = String(p.caption || '').replace(/\s+/g, ' ').trim().slice(0, 120) || '(no caption)';
  const linked = !!p.mapped_offer_id;
  const img = p.media_url
    ? `<img src='${esc(p.media_url)}' data-ph='▣' referrerpolicy='no-referrer' alt='' loading='lazy'>`
    : `<span class='ph'>▣</span>`;
  const sg = suggestFor(p);
  const sgHtml = sg ? `<div class='hint' style='margin:8px 0'>Suggestion: <b>${esc(sg.name)}</b> <button class='btn' type='button' data-use='${esc(p.id)}' data-off='${esc(sg.id)}' style='margin-left:6px'>Use this</button></div>` : '';
  return `<div class='adc' data-pid='${esc(p.id)}'>
    <div class='ad-h'><div class='pp'>${img}</div>
      <div class='ad-t'><b>${esc(cap)}</b>${p.permalink ? `<small><a class='cd-lk' href='${esc(p.permalink)}' target='_blank' rel='noopener noreferrer'>View on Instagram ↗</a></small>` : ''}</div>
      <span class='b ${linked ? 'ok' : 'pw'}'>${linked ? 'Linked' : 'Not linked'}</span></div>
    ${sgHtml}
    <label class='lbl' for='ps-${esc(p.id)}'>Product / offer shown in this post</label>
    <select id='ps-${esc(p.id)}' class='fld'>${optionsFor(p)}</select>
    <label class='lbl' for='pn-${esc(p.id)}'>Note for AI (optional)</label>
    <textarea id='pn-${esc(p.id)}' class='fld' rows='2' maxlength='300' placeholder='Example: only wholesale, stock is low, 4 colours'>${esc(p.ai_note || '')}</textarea>
    <button class='btn full' type='button' data-save='${esc(p.id)}'>Save</button>
  </div>`;
}

function render() {
  const box = $('vP'); if (!box) return;
  const total = P.posts.length, linked = P.posts.filter(p => p.mapped_offer_id).length;
  $('pN').textContent = total - linked > 0 ? ' (' + (total - linked) + ')' : '';
  const rows = P.posts.filter(p => P.f === 'all' || (P.f === 'no' && !p.mapped_offer_id) || (P.f === 'yes' && !!p.mapped_offer_id));
  const nSug = P.posts.filter(p => suggestFor(p)).length;
  const chip = (f, t) => `<button type='button' data-pf='${f}'${P.f === f ? " class='on'" : ''}>${t}</button>`;
  box.innerHTML = `<p class='hint'><b>${linked} of ${total}</b> posts are linked to a product. When a post is linked, the AI answers from your offer (real price and options) and uses fewer tokens. For a post that is not linked, the AI will not quote a price.</p>
    ${nSug ? `<div class='hint'><b>${nSug}</b> posts have a suggested product (matched from the caption). Check each one, or <button class='btn' type='button' data-useall='1'>Link all ${nSug} suggestions</button></div>` : ''}
    <div id='pChips' class='chips'>${chip('all', 'All (' + total + ')')}${chip('no', 'Not linked (' + (total - linked) + ')')}${chip('yes', 'Linked (' + linked + ')')}</div>
    <div class='list'>${rows.map(card).join('') || `<div class='emp'>${total ? 'Nothing here.' : 'No posts yet. A post appears here after someone comments on it.'}</div>`}</div>
    ${P.offers.length ? '' : `<p class='cap'>You have no active offers yet. Add your products in Services first, then link them here.</p>`}`;
}

async function save(id, btn, forceOffer) {
  const p = P.posts.find(x => x.id === id); if (!p) return;
  const offerId = (forceOffer || $('ps-' + id)?.value || '') || null;
  const note = ($('pn-' + id)?.value || '').trim().slice(0, 300) || null;
  const now = new Date().toISOString();
  const patch = { mapped_offer_id: offerId, ai_note: note, ai_note_updated_at: now, mapping_source: offerId ? 'manual' : null, confidence_score: offerId ? 1 : null };
  if (btn) btn.disabled = true;
  try {
    const r = await db.from('instagram_posts').update(patch).eq('id', id).eq('client_id', P.cid).select('id');
    if (r.error) throw r.error;
    if (!r.data?.length) throw new Error('Could not save this post.');
    p.mapped_offer_id = offerId; p.ai_note = note;
    // Keep what is typed in the other cards: only the stats and this card's badge are redrawn.
    const keep = {};
    document.querySelectorAll('#vP select, #vP textarea').forEach(el => { keep[el.id] = el.value; });
    render();
    Object.keys(keep).forEach(k => { const el = $(k); if (el) el.value = keep[k]; });
    toast('Saved.');
    return true;
  } catch (err) { toast(err.message || 'Could not save.', true); return false; } finally { if (btn) btn.disabled = false; }
}

async function openPosts() {
  if (P.ready || P.busy) { render(); return; }
  P.busy = true; $('vP').innerHTML = `<div class='emp'>Loading posts…</div>`;
  try { await loadAll(); render(); }
  catch (e) { $('vP').innerHTML = `<div class='emp'>${esc(e.message || 'Unable to load posts.')}</div>`; }
  finally { P.busy = false; }
}

$('seg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const on = b.dataset.v === 'posts';
  $('vP').classList.toggle('hide', !on);
  if (on) openPosts();
});

$('vP').addEventListener('click', e => {
  const f = e.target.closest('[data-pf]'); if (f) { P.f = f.dataset.pf; render(); return; }
  const u = e.target.closest('[data-use]');
  if (u && !u.disabled) { u.disabled = true; save(u.dataset.use, u, u.dataset.off); return; }
  const ua = e.target.closest('[data-useall]');
  if (ua && !ua.disabled) {
    const todo = P.posts.map(p => ({ p, o: suggestFor(p) })).filter(x => x.o);
    if (!todo.length || !confirm('Link ' + todo.length + ' posts to the suggested products? You can change any of them later.')) return;
    ua.disabled = true;
    (async () => { let ok = 0; for (const x of todo) { if (await save(x.p.id, null, x.o.id)) ok++; } toast(ok + ' posts linked.'); })();
    return;
  }
  const s = e.target.closest('[data-save]'); if (s && !s.disabled) save(s.dataset.save, s);
});
})();
