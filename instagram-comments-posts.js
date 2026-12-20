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
const P = { cid: null, posts: [], offers: [], ready: false, busy: false, f: 'all', stories: null, links: {}, sbusy: false, serr: '' };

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
  try {
    const sl = await db.from('instagram_story_offers').select('story_id,offer_id').eq('client_id', P.cid).limit(500);
    P.links = {}; (sl.data || []).forEach(r => { P.links[r.story_id] = r.offer_id; });
  } catch (_) { P.links = {}; }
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
    ${storiesHtml()}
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


/* Stories: a story lives 24 hours, so the owner loads the live ones and links each to a product.
   When a customer replies to a linked story, the AI answers from that product (real price). */
async function loadStories() {
  if (P.sbusy) return;
  P.sbusy = true; P.serr = ''; render();
  try {
    const r = await db.functions.invoke('instagram-stories', { body: {} });
    if (r.error) throw r.error;
    if (r.data?.error) throw new Error(r.data.error);
    P.stories = r.data?.stories || [];
  } catch (e) { P.serr = (e && e.message) || 'Could not load stories.'; P.stories = null; }
  finally { P.sbusy = false; render(); }
}

function storyOptions(sid) {
  const cur = P.links[sid] || '';
  const missing = cur && !P.offers.some(o => o.id === cur);
  return `<option value=''>Not linked</option>`
    + (missing ? `<option value='${esc(cur)}' selected>Linked offer (not active now)</option>` : '')
    + P.offers.map(o => `<option value='${esc(o.id)}'${o.id === cur ? ' selected' : ''}>${esc(o.name)}</option>`).join('');
}

function storiesHtml() {
  const head = `<div class='adc'><div class='ad-t'><b>Live stories</b><small>A story stays for 24 hours. Link it to a product, so when a customer replies to it, the AI answers with the real price.</small></div>`;
  if (P.sbusy) return head + `<div class='emp'>Loading stories…</div></div>`;
  if (P.serr) return head + `<p class='cap'>${esc(P.serr)}</p><button class='btn full' type='button' data-sload='1'>Try again</button></div>`;
  if (P.stories === null) return head + `<button class='btn full' type='button' data-sload='1'>Show my live stories</button></div>`;
  if (!P.stories.length) return head + `<div class='emp'>No live story right now.</div><button class='btn full' type='button' data-sload='1'>Refresh</button></div>`;
  return head + P.stories.map(st => `<div class='adc' data-sid='${esc(st.id)}'>
      <div class='ad-h'><div class='pp'>${st.image ? `<img src='${esc(st.image)}' data-ph='▣' referrerpolicy='no-referrer' alt='' loading='lazy'>` : `<span class='ph'>▣</span>`}</div>
        <div class='ad-t'><b>${esc(st.media_type === 'VIDEO' ? 'Video story' : 'Photo story')}</b>${st.timestamp ? `<small>${esc(new Date(st.timestamp).toLocaleString())}</small>` : ''}</div>
        <span class='b ${P.links[st.id] ? 'ok' : 'pw'}'>${P.links[st.id] ? 'Linked' : 'Not linked'}</span></div>
      <label class='lbl' for='ss-${esc(st.id)}'>Product shown in this story</label>
      <select id='ss-${esc(st.id)}' class='fld'>${storyOptions(st.id)}</select>
      <button class='btn full' type='button' data-ssave='${esc(st.id)}'>Save</button>
    </div>`).join('') + `<button class='btn full' type='button' data-sload='1'>Refresh stories</button></div>`;
}

async function saveStory(sid, btn) {
  const offerId = ($('ss-' + sid)?.value || '') || null;
  btn.disabled = true;
  try {
    const r = offerId
      ? await db.from('instagram_story_offers').upsert({ client_id: P.cid, story_id: sid, offer_id: offerId, updated_at: new Date().toISOString() }, { onConflict: 'client_id,story_id' }).select('story_id')
      : await db.from('instagram_story_offers').delete().eq('client_id', P.cid).eq('story_id', sid).select('story_id');
    if (r.error) throw r.error;
    if (offerId) P.links[sid] = offerId; else delete P.links[sid];
    const keep = {};
    document.querySelectorAll('#vP select, #vP textarea').forEach(el => { keep[el.id] = el.value; });
    render();
    Object.keys(keep).forEach(k => { const el = $(k); if (el) el.value = keep[k]; });
    toast('Saved.');
  } catch (err) { toast(err.message || 'Could not save.', true); } finally { btn.disabled = false; }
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
  const sl = e.target.closest('[data-sload]'); if (sl) { loadStories(); return; }
  const ss = e.target.closest('[data-ssave]'); if (ss && !ss.disabled) { saveStory(ss.dataset.ssave, ss); return; }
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
