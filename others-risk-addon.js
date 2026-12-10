/* =========================================================
   GLIME OTHERS > COD RISK NETWORK  (locked)
   ---------------------------------------------------------
   Deep link: others.html#cod-risk

   This section is LOCKED for every client. It opens only after a GLIME
   admin turns it on for that client (admin panel > COD Risk Network).

   What it is
     A shared network that helps every approved client decide whether to
     offer Cash on Delivery. Clients never see another business's orders,
     names or amounts. They see ONE indicator (Low / Medium / High / No
     history) and only for a customer who has ALREADY contacted them.
     Until that customer reaches the client, no lead or data is shown.
     Clients help the network by reporting how each COD order ended.

   Backend
     Built and live (access lock):
       risk_network_my_access() -> { approved: true }
         The lock fails closed: if the RPC is missing, errors, or returns
         anything other than approved, the client sees the locked screen.
       admin_risk_network_access_list(p_search) / admin_risk_network_access_set(...)
         used by admin-risk-addon.js.

     To be built (every RPC is security definer and must check
     risk_network_is_approved()):

       risk_network_my_customers( p_search text, p_risk text,
                                  p_limit int, p_offset int ) -> jsonb
         p_risk: '' (all) | low | medium | high | unknown
         Only customers who are already this client's leads or orders.
         {
           "total": 40,
           "summary": { "low": 20, "medium": 8, "high": 4, "unknown": 8 },
           "items": [{
             "id": "uuid", "name": "", "phone_masked": "+91 98••• ••142",
             "channel": "whatsapp" | "instagram",
             "risk": "low" | "medium" | "high" | "unknown",
             "reasons": ["Refused a COD order before"],
             "last_order_at": "2026-12-01T10:00:00Z" | null
           }]
         }

       risk_network_report_outcome( p_order_ref text, p_outcome text,
                                    p_note text ) -> jsonb
         p_outcome: delivered | rto | refused | cancelled
         { "ok": true }
         Raises: not_approved, not_found, invalid.
========================================================= */
(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  var esc = function (v) { return window.GLIME_OTHERS.ui.escapeHtml(v); };
  var PAGE_SIZE = 24;

  function arr(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
  function fmtDate(v) {
    if (!v) return '';
    var d = new Date(v);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function rpcMissing(err) {
    return !!err && /could not find the function|pgrst202|42883/i.test(((err.code || '') + ' ' + (err.message || '')));
  }
  function errText(err) {
    var t = ((err && err.message) || '').toLowerCase();
    if (/not_approved/.test(t)) return 'Your account is not approved for the COD Risk Network.';
    if (/not_found/.test(t)) return 'We could not find that order.';
    if (/invalid/.test(t)) return 'Please check the details and try again.';
    if (rpcMissing(err)) return 'This feature is not available yet.';
    return 'Something went wrong. Please try again.';
  }

  var RISK = {
    low:     { label: 'Low risk',   cls: 'ok',   tip: 'COD is fine for this customer.' },
    medium:  { label: 'Medium risk', cls: 'warn', tip: 'Confirm the order on chat before you dispatch.' },
    high:    { label: 'High risk',  cls: 'bad',  tip: 'Ask for prepaid or a part-payment first.' },
    unknown: { label: 'No history', cls: '',     tip: 'This customer is new to the network.' }
  };
  function riskChip(r) {
    var m = RISK[r] || RISK.unknown;
    return '<span class="rkn-chip ' + m.cls + '">' + esc(m.label) + '</span>';
  }

  async function isApproved(api) {
    try {
      var res = await api.supabase.rpc('risk_network_my_access');
      if (res.error) return false;
      var d = res.data;
      if (Array.isArray(d)) d = d[0];
      if (d === true) return true;
      return !!(d && typeof d === 'object' && d.approved === true);
    } catch (e) {
      return false;
    }
  }

  function ensureStyles() {
    if (document.getElementById('rkn-style')) return;
    var s = document.createElement('style');
    s.id = 'rkn-style';
    s.textContent =
      '.rkn .tabs{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}' +
      '.rkn .tab{border:1px solid var(--bd);background:transparent;color:var(--mu);border-radius:10px;padding:9px 15px;font-size:.8rem;font-weight:800}' +
      '.rkn .tab.active{color:var(--cy);border-color:rgba(82,232,255,.4);background:rgba(82,232,255,.08)}' +
      'html[data-theme="light"] .rkn .tab.active{color:#0e7490;border-color:rgba(14,116,144,.45);background:rgba(14,116,144,.09)}' +
      '.rkn .filters{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;gap:10px;margin-bottom:12px}' +
      '.rkn input,.rkn select,.rkn textarea{width:100%;background:var(--surf2);color:var(--tx);border:1px solid var(--bd);border-radius:10px;padding:10px 12px;font:inherit;font-size:.82rem;min-width:0}' +
      '.rkn input:focus-visible,.rkn select:focus-visible,.rkn textarea:focus-visible,.rkn button:focus-visible{outline:2px solid var(--cy);outline-offset:2px}' +
      '.rkn .sumrow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}' +
      '.rkn .sum{background:var(--surf);border:1px solid var(--bd);border-radius:14px;padding:12px 14px}' +
      '.rkn .sum b{display:block;font-size:1.3rem;letter-spacing:-.02em}.rkn .sum span{color:var(--mu);font-size:.72rem}' +
      '.rkn .meta{color:var(--mu);font-size:.76rem;margin-bottom:10px;min-height:20px}' +
      '.rkn .row{background:var(--surf);border:1px solid var(--bd);border-radius:14px;padding:14px 15px;margin-bottom:10px;display:flex;gap:12px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}' +
      '.rkn .rn{font-weight:800;font-size:.9rem;word-break:break-word}.rkn .rs{color:var(--mu);font-size:.74rem;margin-top:2px}' +
      '.rkn .tip{font-size:.76rem;margin-top:6px}' +
      '.rkn .tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}' +
      '.rkn .tag{background:var(--surf2);border:1px solid var(--bd);border-radius:8px;padding:3px 8px;font-size:.7rem}' +
      '.rkn-chip{display:inline-flex;align-items:center;border:1px solid var(--bd);color:var(--mu);border-radius:99px;padding:3px 10px;font-size:.7rem;font-weight:800;white-space:nowrap}' +
      '.rkn-chip.ok{color:var(--gr);border-color:rgba(80,245,168,.4);background:rgba(80,245,168,.07)}' +
      '.rkn-chip.warn{color:#ffc857;border-color:rgba(255,200,87,.4);background:rgba(255,200,87,.07)}' +
      '.rkn-chip.bad{color:var(--rd);border-color:rgba(255,130,145,.4);background:rgba(255,130,145,.07)}' +
      'html[data-theme="light"] .rkn-chip.ok{color:#047857}html[data-theme="light"] .rkn-chip.warn{color:#b45309}' +
      '.rkn .more{text-align:center;margin:16px 0 4px}' +
      '.rkn .form{display:grid;gap:12px;max-width:520px}' +
      '.rkn .form label{display:block;font-size:.72rem;color:var(--mu);font-weight:800;margin-bottom:5px}' +
      '.rkn .how p{font-size:.84rem;margin:0 0 10px}.rkn .how b{font-weight:800}' +
      '@media(max-width:700px){.rkn .filters{grid-template-columns:1fr 1fr}.rkn .filters .q{grid-column:1/-1}.rkn .sumrow{grid-template-columns:1fr 1fr}}';
    document.head.appendChild(s);
  }

  function head() {
    return '<div class="section-head"><h2>COD Risk Network</h2>' +
      '<p>See whether a customer is safe for Cash on Delivery, using signals from the GLIME network.</p></div>';
  }

  function lockedView() {
    return head() +
      '<div class="card" style="text-align:center;padding:38px 20px">' +
        '<div style="font-size:2.4rem;line-height:1" aria-hidden="true">🔒</div>' +
        '<h2 style="font-size:1.1rem;margin:12px 0 6px">This section is locked</h2>' +
        '<p style="color:var(--mu);font-size:.82rem;max-width:460px;margin:0 auto">' +
          'The COD Risk Network opens only after GLIME approves your account.' +
        '</p>' +
      '</div>';
  }

  function mountApproved(ctx) {
    ensureStyles();
    var api = ctx.api;
    var root = ctx.container;
    var S = { tab: 'customers', q: '', risk: '', items: [], total: 0, summary: {}, token: 0, timer: null };

    function tabBtn(id, label, on) {
      return '<button type="button" class="tab' + (on ? ' active' : '') + '" role="tab" data-tab="' + id +
        '" aria-selected="' + (on ? 'true' : 'false') + '">' + esc(label) + '</button>';
    }
    root.innerHTML = '<div class="rkn">' + head() +
      '<div class="tabs" role="tablist">' +
        tabBtn('customers', 'My customers', true) +
        tabBtn('report', 'Report an outcome', false) +
        tabBtn('how', 'How it works', false) +
      '</div><div id="rknBody"></div></div>';
    var body = root.querySelector('#rknBody');

    root.querySelector('.tabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-tab]') : null;
      if (!b || b.getAttribute('data-tab') === S.tab) return;
      S.tab = b.getAttribute('data-tab');
      [].forEach.call(root.querySelectorAll('.tab'), function (t) {
        var on = t.getAttribute('data-tab') === S.tab;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      show();
    });

    function show() {
      if (S.tab === 'customers') showCustomers();
      else if (S.tab === 'report') showReport();
      else showHow();
    }

    /* ----- my customers ----- */
    function showCustomers() {
      body.innerHTML =
        '<div class="filters">' +
          '<input class="q" type="search" id="rknQ" placeholder="Search by name or phone" aria-label="Search customers" maxlength="60" value="' + esc(S.q) + '">' +
          '<select id="rknRisk" aria-label="Risk level">' +
            '<option value="">All risk levels</option>' +
            ['low', 'medium', 'high', 'unknown'].map(function (k) {
              return '<option value="' + k + '"' + (S.risk === k ? ' selected' : '') + '>' + esc(RISK[k].label) + '</option>';
            }).join('') +
          '</select>' +
          '<button type="button" class="btn" id="rknClear">Clear</button>' +
        '</div>' +
        '<div id="rknSum"></div><div class="meta" id="rknCount"></div><div id="rknList"></div>';
      body.querySelector('#rknQ').addEventListener('input', function (e) {
        S.q = e.target.value;
        clearTimeout(S.timer);
        S.timer = setTimeout(function () { load(false); }, 350);
      });
      body.querySelector('#rknRisk').addEventListener('change', function (e) { S.risk = e.target.value; load(false); });
      body.querySelector('#rknClear').addEventListener('click', function () {
        S.q = ''; S.risk = '';
        body.querySelector('#rknQ').value = '';
        body.querySelector('#rknRisk').value = '';
        load(false);
      });
      body.querySelector('#rknList').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-act="more"]') : null;
        if (b) { b.disabled = true; load(true); }
      });
      load(false);
    }

    async function load(append) {
      var listEl = body.querySelector('#rknList');
      if (!listEl) return;
      var my = ++S.token;
      if (!append) {
        S.items = [];
        listEl.innerHTML = '<div class="loading">Loading customers…</div>';
        body.querySelector('#rknCount').textContent = '';
      }
      var res;
      try {
        res = await api.supabase.rpc('risk_network_my_customers', {
          p_search: S.q.trim(), p_risk: S.risk, p_limit: PAGE_SIZE, p_offset: append ? S.items.length : 0
        });
      } catch (e) { res = { error: e }; }
      if (my !== S.token || S.tab !== 'customers') return;
      if (res.error) {
        console.error('Risk customers error:', res.error);
        if (append) { ctx.ui.toast('Could not load more customers.', true); renderList(); return; }
        listEl.innerHTML = '<div class="error">' + esc(rpcMissing(res.error) ? 'The customer list is not available yet.' : 'Could not load customers.') +
          ' <button type="button" class="btn" id="rknRetry" style="margin-left:8px">Try again</button></div>';
        var r = listEl.querySelector('#rknRetry'); if (r) r.onclick = function () { load(false); };
        return;
      }
      var d = res.data;
      if (Array.isArray(d)) d = d[0];
      d = d || {};
      var got = arr(d.items);
      S.items = append ? S.items.concat(got) : got;
      S.total = typeof d.total === 'number' ? d.total : S.items.length;
      if (d.summary && !append) S.summary = d.summary;
      renderSummary();
      renderList();
    }

    function renderSummary() {
      var el = body.querySelector('#rknSum');
      if (!el) return;
      el.innerHTML = '<div class="sumrow">' + ['low', 'medium', 'high', 'unknown'].map(function (k) {
        return '<div class="sum"><b>' + esc(S.summary[k] || 0) + '</b><span>' + esc(RISK[k].label) + '</span></div>';
      }).join('') + '</div>';
    }

    function row(it) {
      var m = RISK[it.risk] || RISK.unknown;
      var reasons = arr(it.reasons).map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('');
      return '<div class="row"><div style="min-width:0">' +
        '<div class="rn">' + esc(it.name || 'Customer') + '</div>' +
        '<div class="rs">' + esc([it.phone_masked, it.channel, it.last_order_at ? 'Last order ' + fmtDate(it.last_order_at) : ''].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="tip">' + esc(m.tip) + '</div>' +
        (reasons ? '<div class="tags">' + reasons + '</div>' : '') +
      '</div>' + riskChip(it.risk) + '</div>';
    }

    function renderList() {
      var listEl = body.querySelector('#rknList');
      var countEl = body.querySelector('#rknCount');
      if (!listEl) return;
      countEl.textContent = S.total + (S.total === 1 ? ' customer' : ' customers');
      if (!S.items.length) {
        listEl.innerHTML = '<div class="empty">' + (S.q || S.risk
          ? 'No customers match these filters.'
          : 'No customers yet. A customer appears here after they contact your business.') + '</div>';
        return;
      }
      listEl.innerHTML = S.items.map(row).join('') +
        (S.items.length < S.total ? '<div class="more"><button type="button" class="btn" data-act="more">Show more</button></div>' : '');
    }

    /* ----- report an outcome ----- */
    function showReport() {
      body.innerHTML =
        '<div class="card"><div class="form">' +
          '<p style="color:var(--mu);font-size:.8rem">Tell the network how a Cash on Delivery order ended. This keeps the indicator accurate for every business.</p>' +
          '<div><label for="rknRef">Order number</label><input id="rknRef" maxlength="60" placeholder="For example GLM-0006-20261001"></div>' +
          '<div><label for="rknOut">What happened?</label><select id="rknOut">' +
            '<option value="delivered">Delivered and paid</option>' +
            '<option value="rto">Returned to origin (RTO)</option>' +
            '<option value="refused">Customer refused at the door</option>' +
            '<option value="cancelled">Customer cancelled</option>' +
          '</select></div>' +
          '<div><label for="rknNote">Note (optional)</label><textarea id="rknNote" rows="3" maxlength="300"></textarea></div>' +
          '<div><button type="button" class="btn primary" id="rknSend">Send report</button></div>' +
        '</div></div>';
      body.querySelector('#rknSend').addEventListener('click', async function (e) {
        var btn = e.currentTarget;
        var ref = (body.querySelector('#rknRef').value || '').trim();
        if (!ref) { ctx.ui.toast('Enter the order number.', true); return; }
        btn.disabled = true; btn.textContent = 'Sending…';
        var res;
        try {
          res = await api.supabase.rpc('risk_network_report_outcome', {
            p_order_ref: ref,
            p_outcome: body.querySelector('#rknOut').value,
            p_note: (body.querySelector('#rknNote').value || '').trim()
          });
        } catch (err) { res = { error: err }; }
        btn.disabled = false; btn.textContent = 'Send report';
        if (res.error) {
          console.error('Risk report error:', res.error);
          ctx.ui.toast(errText(res.error), true);
          return;
        }
        body.querySelector('#rknRef').value = '';
        body.querySelector('#rknNote').value = '';
        ctx.ui.toast('Report sent. Thank you.');
      });
    }

    /* ----- how it works ----- */
    function showHow() {
      body.innerHTML = '<div class="card how">' +
        '<p><b>What you see.</b> A single indicator for each customer: Low, Medium, High or No history.</p>' +
        '<p><b>When you see it.</b> Only after that customer has contacted your business. Until then, nothing about them is shown to you.</p>' +
        '<p><b>What stays private.</b> You never see another business’s orders, products, amounts or customer details, and they never see yours.</p>' +
        '<p><b>How you help.</b> Report how your COD orders end, so the indicator stays accurate for everyone.</p>' +
      '</div>';
    }

    show();
  }

  window.GLIME_OTHERS.register({
    id: 'cod-risk',
    label: 'COD Risk Network',
    order: 50,
    render: async function (ctx) {
      ctx.container.innerHTML = '<div class="loading">Checking access…</div>';
      var ok = await isApproved(ctx.api);
      if (!ok) { ctx.container.innerHTML = lockedView(); return; }
      mountApproved(ctx);
    }
  });
})();
