/* GLIME Orders <-> Follow-up connection.
   Adds a "Customer updates" card to the order detail: the delivery WhatsApp messages sent for this order,
   and a link to the Follow-up page. Read-only; uses the existing order_delivery_events table. */
(function () {
  'use strict';
  var URL_ = 'https://ufoulgbiqgjriwapuopc.supabase.co';
  var KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
  var db = window.supabase.createClient(URL_, KEY);
  var LABEL = { shipped: 'Order shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delivery_failed: 'Delivery failed', rto: 'Order returning' };
  var STAT = { sent: ['Sent', 'ok'], failed: ['Failed', 'bad'], skipped: ['Skipped', ''], pending: ['Queued', 'wait'], sending: ['Sending', 'wait'] };
  var busy = false, lastId = null, cache = {};

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m]; }); }
  function when(v) { var t = v ? new Date(v) : null; return t && !isNaN(t) ? t.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'; }
  function orderId() { return new URLSearchParams(location.search).get('id'); }

  async function load(id) {
    var r = await db.from('order_delivery_events').select('id,event,status,error,sent_at,created_at').eq('order_id', id).order('created_at', { ascending: false }).limit(20);
    return r.error ? [] : (r.data || []);
  }
  function html(list) {
    var rows = list.length ? list.map(function (e) {
      var s = STAT[e.status] || [e.status, ''];
      return '<div class="fu-row"><div><b>' + esc(LABEL[e.event] || e.event) + '</b><small>' + esc(when(e.sent_at || e.created_at)) + (e.error ? ' · ' + esc(String(e.error).slice(0, 70)) : '') + '</small></div><span class="fu-st ' + s[1] + '">' + esc(s[0]) + '</span></div>';
    }).join('') : '<div class="fu-empty">No WhatsApp delivery updates have gone out for this order yet. They are sent automatically when the courier status changes.</div>';
    return '<h2>Customer updates</h2>' + rows + '<div class="link-row"><a class="btn" href="follow-up.html">Delivery update settings</a></div>';
  }
  async function inject() {
    if (busy) return;
    var view = document.getElementById('detailView'); var id = orderId();
    if (!view || view.hidden || !id) return;
    var anchor = view.querySelector('.card.c8'); if (!anchor) return;
    var card = view.querySelector('#fuCard');
    if (card && lastId === id) return;
    busy = true;
    try {
      var list = cache[id] || (cache[id] = await load(id));
      if (orderId() !== id) return;
      card = view.querySelector('#fuCard');
      if (!card) { card = document.createElement('section'); card.id = 'fuCard'; card.className = 'card c8 fu-card'; anchor.parentNode.insertBefore(card, anchor); }
      card.innerHTML = html(list); lastId = id;
    } catch (e) { console.warn('[Orders/Follow-up]', e); } finally { busy = false; }
  }
  var view = document.getElementById('detailView');
  if (view) new MutationObserver(function () { inject(); }).observe(view, { childList: true, subtree: false });
  window.addEventListener('popstate', function () { lastId = null; });
  setInterval(function () { if (!document.hidden) { var v = document.getElementById('detailView'); if (v && !v.hidden && !v.querySelector('#fuCard')) { lastId = null; inject(); } } }, 1500);
})();
