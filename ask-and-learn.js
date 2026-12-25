(() => {
'use strict';
/* Ask & Learn: when a customer asks a price GLIME does not know, GLIME asks the owner on
   Telegram / WhatsApp, then saves the offer and links the post.
   Frontend only. All data comes from the RPCs in ASK_AND_LEARN_BACKEND_SPEC.md. */
const db = window.supabase.createClient('https://ufoulgbiqgjriwapuopc.supabase.co', 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA');
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
const url = v => /^https:\/\//i.test(String(v || '')) ? String(v) : '';
const S = { data: null, channel: 'telegram', ready: false, loading: false };

function toast(message, isError) {
  document.querySelector('.toast')?.remove();
  const e = document.createElement('div');
  e.className = 'toast' + (isError ? ' err' : '');
  e.textContent = message;
  document.body.appendChild(e);
  setTimeout(() => e.remove(), 3800);
}

function note(message) {
  $('note').textContent = message || '';
  $('note').classList.toggle('hide', !message);
}

const missing = err => err && (err.code === 'PGRST202' || /could not find the function/i.test(err.message || ''));

async function rpc(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}

function setEnabled(ok) {
  S.ready = ok;
  ['on', 'save', 'wa'].forEach(id => { $(id).disabled = !ok; });
  $('modes').querySelectorAll('button').forEach(b => { b.disabled = !ok; });
}

function drawChannel() {
  $('modes').querySelectorAll('button').forEach(b => {
    const on = b.dataset.ch === S.channel;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  $('tgBox').classList.toggle('hide', S.channel === 'whatsapp');
  $('waBox').classList.toggle('hide', S.channel === 'telegram');
}

function status(el, ok, html) {
  el.className = 'al-st ' + (ok ? 'ok' : 'no');
  el.innerHTML = html;
}

function drawSettings() {
  const d = S.data;
  $('on').checked = !!d.enabled;
  S.channel = d.channel || 'telegram';
  $('wa').value = d.owner_whatsapp || '';
  status($('tgSt'), d.telegram_ready, d.telegram_ready
    ? 'Telegram connected' + (d.telegram_name ? ': ' + esc(d.telegram_name) : '')
    : "Telegram is not connected. <a href='telegram.html'>Connect Telegram</a>");
  status($('waSt'), d.whatsapp_ready, d.whatsapp_ready
    ? 'WhatsApp is ready.'
    : 'WhatsApp is not ready yet. Your business WhatsApp and the Meta template must be active.');
  drawChannel();
}

function drawPending() {
  const rows = S.data.pending || [];
  $('pending').innerHTML = rows.map(r => `<div class='al-card' data-id='${esc(r.id)}'>
    <div class='al-top'>
      ${url(r.image_url) ? `<img class='al-img' src='${esc(r.image_url)}' alt='Post photo' referrerpolicy='no-referrer' loading='lazy'>` : `<span class='al-img'></span>`}
      <div><b>${esc(r.question || 'Customer asked the price')}</b>
        <small>${esc(r.customer_label || 'Customer')}${Number(r.waiting_count) > 1 ? ' and ' + (Number(r.waiting_count) - 1) + ' more waiting' : ''}</small>
        <small>${esc(String(r.caption || '').slice(0, 100))}</small>
        ${url(r.permalink) ? `<a class='cd-lk' href='${esc(r.permalink)}' target='_blank' rel='noopener noreferrer'>View post</a>` : ''}
      </div>
    </div>
    <input class='fld' data-f='name' type='text' maxlength='80' placeholder='Product name (optional)' aria-label='Product name' value='${esc(r.suggested_name || '')}'>
    <input class='fld' data-f='price' type='number' inputmode='decimal' min='1' step='any' placeholder='Price in \u20b9' aria-label='Price in rupees'>
    <input class='fld' data-f='note' type='text' maxlength='300' placeholder='Details, e.g. size M L, COD available' aria-label='Details'>
    <div class='row'><button class='btn ghost' type='button' data-act='skip'>Skip</button><button class='btn' type='button' data-act='answer'>Send and save</button></div>
  </div>`).join('') || `<div class='emp'>No customer is waiting.</div>`;
}

function drawLearned() {
  const rows = S.data.learned || [];
  $('learned').innerHTML = rows.map(r => `<div class='row-i'>
    ${url(r.image_url) ? `<img class='al-img' src='${esc(r.image_url)}' alt='' referrerpolicy='no-referrer' loading='lazy'>` : `<span class='al-img'></span>`}
    <div class='rc'><div class='rn'><b>${esc(r.name || 'Product')}</b><small>\u20b9${esc(Number(r.price || 0).toLocaleString('en-IN'))}</small></div>
      <div class='rp'>Learned on ${esc(r.via || 'website')}${r.learned_at ? ', ' + esc(new Date(r.learned_at).toLocaleDateString('en-IN')) : ''}</div></div>
  </div>`).join('') || `<div class='emp'>Nothing learned yet.</div>`;
}

async function load(listsOnly) {
  if (S.loading) return;
  S.loading = true;
  try {
    const { data: auth } = await db.auth.getSession();
    if (!auth.session) { location.href = 'login.html'; return; }
    S.data = await rpc('ask_learn_get') || {};
    note('');
    setEnabled(true);
    if (!listsOnly) drawSettings();
    drawPending();
    drawLearned();
  } catch (err) {
    setEnabled(false);
    note(missing(err) ? 'Ask & Learn is not switched on yet. It will work once the server setup is complete.' : (err.message || 'Could not load. Please try again.'));
    $('pending').innerHTML = `<div class='emp'>Nothing to show.</div>`;
    $('learned').innerHTML = `<div class='emp'>Nothing to show.</div>`;
    drawChannel();
  } finally { S.loading = false; }
}

$('modes').addEventListener('click', e => {
  const b = e.target.closest('[data-ch]');
  if (!b || b.disabled) return;
  S.channel = b.dataset.ch;
  drawChannel();
});

$('save').addEventListener('click', async () => {
  if (!S.ready) return;
  const enabled = $('on').checked;
  const phone = $('wa').value.replace(/\D/g, '');
  if (enabled && S.channel !== 'telegram' && (phone.length < 11 || phone.length > 15)) return toast('Enter your WhatsApp number with country code.', true);
  if (enabled && S.channel === 'telegram' && !S.data.telegram_ready) return toast('Connect Telegram first.', true);
  $('save').disabled = true;
  try {
    await rpc('ask_learn_save_settings', { p_enabled: enabled, p_channel: S.channel, p_whatsapp: phone || null });
    toast('Saved.');
    await load();
  } catch (err) { toast(err.message || 'Could not save.', true); }
  finally { $('save').disabled = !S.ready; }
});

$('pending').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const card = b.closest('[data-id]');
  const val = f => card.querySelector(`[data-f='${f}']`).value.trim();
  const answer = b.dataset.act === 'answer';
  const price = Number(val('price'));
  if (answer && !(price > 0)) return toast('Enter the price.', true);
  if (!answer && !confirm('Skip this question? GLIME will not quote a price for it.')) return;
  card.querySelectorAll('button').forEach(x => { x.disabled = true; });
  try {
    if (answer) await rpc('ask_learn_answer', { p_request_id: card.dataset.id, p_price: price, p_name: val('name') || null, p_note: val('note') || null });
    else await rpc('ask_learn_skip', { p_request_id: card.dataset.id });
    toast(answer ? 'Saved. GLIME will answer the customer.' : 'Skipped.');
    await load(true);
  } catch (err) {
    toast(err.message || 'Could not save.', true);
    card.querySelectorAll('button').forEach(x => { x.disabled = false; });
  }
});

$('refresh').addEventListener('click', () => load());
setEnabled(false);
drawChannel();
load();
})();
