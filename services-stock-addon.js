/* GLIME Services: simple stock count. "How many pieces?" per product.
   Blank = no counting. Confirmed or paid orders reduce it, cancelled orders add it back (done in the database).
   Uses client_stock_list / client_stock_set. */
(function () {
  'use strict';
  if (window.GLIME_STOCK || typeof supabaseClient === 'undefined') return;
  window.GLIME_STOCK = true;

  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]; }); };
  var css = document.createElement('style');
  css.textContent =
    '#gstBtn{position:fixed;left:14px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:40;padding:12px 16px;border-radius:999px;border:0;font-weight:700;background:#00e58a;color:#04110a;box-shadow:0 8px 24px rgba(0,0,0,.35);cursor:pointer}' +
    '#gstWrap{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.65);display:none;align-items:flex-end;justify-content:center}#gstWrap.on{display:flex}' +
    '#gstBox{width:100%;max-width:560px;max-height:85vh;overflow:auto;background:#0c1218;color:#e8eef5;border-radius:20px 20px 0 0;padding:16px}' +
    'html[data-theme="light"] #gstBox{background:#fff;color:#0b1220}' +
    '.gst-h{display:flex;justify-content:space-between;align-items:center;gap:10px}.gst-p{opacity:.7;font-size:13px;margin:6px 0 12px}' +
    '.gst-r{border-top:1px solid rgba(128,128,128,.25);padding:10px 0}.gst-r b{display:block;margin-bottom:6px;word-break:break-word}' +
    '.gst-c{display:flex;gap:8px}.gst-c button,#gstX{min-width:44px;height:42px;border-radius:10px;border:1px solid rgba(128,128,128,.4);background:none;color:inherit;font-size:18px;cursor:pointer}' +
    '.gst-c input{flex:1;min-width:0;height:42px;border-radius:10px;border:1px solid rgba(128,128,128,.4);background:none;color:inherit;font-size:16px;text-align:center}' +
    '.gst-c .gst-s{font-size:14px;font-weight:700;padding:0 14px}.gst-m{font-size:12px;margin-top:5px;min-height:15px}';
  document.head.appendChild(css);

  var btn = document.createElement('button');
  btn.id = 'gstBtn'; btn.type = 'button'; btn.textContent = '\uD83D\uDCE6 Stock';
  var wrap = document.createElement('div');
  wrap.id = 'gstWrap';
  wrap.innerHTML = '<div id="gstBox" role="dialog" aria-modal="true" aria-label="Stock"><div class="gst-h"><h3>How many pieces?</h3><button id="gstX" type="button" aria-label="Close">\u2715</button></div>' +
    '<p class="gst-p">Leave blank to stop counting. Confirmed or paid orders reduce the number. At 0 the AI is told the product is out of stock.</p><div id="gstList"></div></div>';
  document.body.appendChild(btn);
  document.body.appendChild(wrap);
  var list = wrap.querySelector('#gstList');

  function errorText(e) {
    var m = (e && e.message) || 'Please try again.';
    return /PLAN_REQUIRED/.test(m) ? 'Choose a GLIME plan to continue.' : m;
  }

  function state(q) { return q == null ? 'Not counted' : q === 0 ? 'Out of stock' : q <= 3 ? 'Low stock' : 'In stock'; }

  async function load() {
    list.innerHTML = '<p class="gst-p">Loading...</p>';
    var r = await supabaseClient.rpc('client_stock_list');
    if (r.error) { list.innerHTML = '<p class="gst-p">' + esc(errorText(r.error)) + '</p>'; return; }
    list.innerHTML = (r.data || []).map(function (p) {
      return '<div class="gst-r" data-id="' + esc(p.offer_id) + '"><b>' + esc(p.name) + '</b><div class="gst-c">' +
        '<button type="button" data-d="-1" aria-label="One less">\u2212</button>' +
        '<input type="number" inputmode="numeric" min="0" step="1" aria-label="Pieces" value="' + (p.quantity == null ? '' : Number(p.quantity)) + '">' +
        '<button type="button" data-d="1" aria-label="One more">+</button><button type="button" class="gst-s">Save</button></div>' +
        '<div class="gst-m">' + state(p.quantity) + '</div></div>';
    }).join('') || '<p class="gst-p">No active products yet.</p>';
  }

  list.addEventListener('click', async function (e) {
    var row = e.target.closest('.gst-r');
    if (!row) return;
    var input = row.querySelector('input'), msg = row.querySelector('.gst-m'), step = e.target.closest('[data-d]');
    if (step) {
      input.value = Math.max(0, (Number(input.value) || 0) + Number(step.dataset.d));
      msg.textContent = 'Tap Save to keep this';
      return;
    }
    var save = e.target.closest('.gst-s');
    if (!save) return;
    var raw = input.value.trim(), q = raw === '' ? null : Math.floor(Number(raw));
    if (q !== null && !(q >= 0)) { msg.textContent = 'Enter 0 or more'; return; }
    save.disabled = true;
    var r = await supabaseClient.rpc('client_stock_set', { p_offer_id: row.dataset.id, p_quantity: q });
    save.disabled = false;
    msg.textContent = r.error ? errorText(r.error) : 'Saved \u2713 ' + state(q);
  });

  btn.addEventListener('click', function () { wrap.classList.add('on'); load(); });
  wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.closest('#gstX')) wrap.classList.remove('on'); });
})();
