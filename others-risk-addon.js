/* =========================================================
   GLIME OTHERS > COD RISK NETWORK  (locked)
   ---------------------------------------------------------
   Deep link: others.html#cod-risk

   This section is LOCKED for every client. It opens only after a GLIME
   admin turns it on for that client (admin panel > COD Risk Network).

   What it is
     A shared network that helps every approved client decide whether to
     offer Cash on Delivery. Clients never see another business's orders,
     names or amounts. They see ONE risk score from 0 to 100 (0 is safest,
     100 is riskiest) with a level (Low / Medium / High / No history),
     and only for a customer who has ALREADY contacted them.

   Identity is the MOBILE NUMBER only
     Customers are listed by mobile number. If the same person also chats
     on Instagram and GLIME has linked the two (Instagram to WhatsApp),
     the Instagram ID is shown next to the number and opens Instagram when
     tapped. Instagram-only leads with no mobile number are not listed.

   Where the signals come from
     - customer paid online before            -> lowers the score
     - COD order delivered (Shiprocket)       -> lowers the score
     - COD order returned / refused (RTO)     -> raises the score
     - COD order cancelled                    -> raises it slightly
     - the client reports a customer by mobile number -> same as above,
       but counts for less than a confirmed Shiprocket result
     Failed COD counts for more than a success earns, and events older
     than 180 days count less. Demo orders are never counted.

   Backend (built and live in Supabase)
     risk_network_my_access() -> { approved: true }
       The lock fails closed: if the RPC is missing, errors, or returns
       anything other than approved, the client sees the locked screen.
     risk_network_my_customers( p_search, p_risk, p_limit, p_offset ) -> jsonb
       { total, summary: { low, medium, high, unknown },
         items: [{ id, name, phone_masked, instagram: [username],
                   risk: low | medium | high | unknown,
                   risk_score: 0..100 | null,
                   reasons: [text], last_order_at }] }
     risk_network_report_customer( p_phone, p_reason, p_note ) -> jsonb
       p_reason: delivered | rto | refused | fake_order | cancelled
       Only numbers that are the client's own leads or customers are
       accepted (error not_your_customer). One report per customer per
       business (a new report replaces the old one), 30 reports a day.
       Errors: invalid_phone, invalid, not_your_customer, rate_limited,
       not_approved.
     Admin side: admin_risk_network_access_list / admin_risk_network_access_set
     (admin-risk-addon.js).
========================================================= */
(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  var esc = function (v) { return window.GLIME_OTHERS.ui.escapeHtml(v); };
  var PAGE_SIZE = 24;
  var IG_RE = /^[A-Za-z0-9._]{1,30}$/;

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
    if (/not_your_customer/.test(t)) return 'This number is not one of your customers. You can report only your own customers.';
    if (/invalid_phone/.test(t)) return 'Enter a valid mobile number (at least 10 digits).';
    if (/policy_required/.test(t)) return 'Please accept the policy first. Reload this page.';
    if (/rate_limited/.test(t)) return 'You have reached today\u2019s report limit. Please try again tomorrow.';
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

  /* Returns { approved, policy }. Fails closed: any error means locked. */
  async function getAccess(api) {
    try {
      var res = await api.supabase.rpc('risk_network_my_access');
      if (res.error) return { approved: false, policy: false };
      var d = res.data;
      if (Array.isArray(d)) d = d[0];
      if (d === true) return { approved: true, policy: true };
      var ok = !!(d && typeof d === 'object' && d.approved === true);
      return { approved: ok, policy: ok && d.policy_accepted === true };
    } catch (e) {
      return { approved: false, policy: false };
    }
  }

  function policyView() {
    return head() +
      '<div class="card rkn" style="max-width:640px">' +
        '<h2 style="font-size:1.05rem;margin:0 0 10px">COD Risk Network policy</h2>' +
        '<ul style="margin:0 0 14px;padding-left:18px;font-size:.82rem;line-height:1.6">' +
          '<li>Only a customer\u2019s mobile number (kept as an unreadable code) and how their orders ended are shared. Names, products, amounts and chats are never shared.</li>' +
          '<li>Use the score only to decide about Cash on Delivery. Never use it to harass or shame a customer.</li>' +
          '<li>Report only what truly happened. False reports can lead to your access being removed.</li>' +
          '<li>Customers can ask for their data to be corrected or removed. Contact GLIME support and we will handle it.</li>' +
          '<li>You will tell your customers that their details are used for order safety, as the data protection law requires.</li>' +
        '</ul>' +
        '<label style="display:flex;gap:10px;align-items:flex-start;font-size:.84rem;cursor:pointer">' +
          '<input type="checkbox" id="rknAgree" style="width:18px;height:18px;margin-top:2px;flex:none"> ' +
          '<span>I have read and agree to this policy.</span></label>' +
        '<div style="margin-top:14px"><button type="button" class="btn primary" id="rknAccept" disabled>Continue</button></div>' +
      '</div>';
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
      '.rkn input:focus-visible,.rkn select:focus-visible,.rkn textarea:focus-visible,.rkn button:focus-visible,.rkn a:focus-visible{outline:2px solid var(--cy);outline-offset:2px}' +
      '.rkn .sumrow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}' +
      '.rkn .sum{background:var(--surf);border:1px solid var(--bd);border-radius:14px;padding:12px 14px}' +
      '.rkn .sum b{display:block;font-size:1.3rem;letter-spacing:-.02em}.rkn .sum span{color:var(--mu);font-size:.72rem}' +
      '.rkn .meta{color:var(--mu);font-size:.76rem;margin-bottom:10px;min-height:20px}' +
      '.rkn .row{background:var(--surf);border:1px solid var(--bd);border-radius:14px;padding:14px 15px;margin-bottom:10px;display:flex;gap:12px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}' +
      '.rkn .rn{font-weight:800;font-size:.9rem;word-break:break-word}.rkn .rs{color:var(--mu);font-size:.74rem;margin-top:2px;word-break:break-word}' +
      '.rkn a.ig{color:var(--cy);font-weight:800;text-decoration:none}.rkn a.ig:hover{text-decoration:underline}' +
      'html[data-theme="light"] .rkn a.ig{color:#0e7490}' +
      '.rkn .tip{font-size:.76rem;margin-top:6px}' +
      '.rkn .tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}' +
      '.rkn .tag{background:var(--surf2);border:1px solid var(--bd);border-radius:8px;padding:3px 8px;font-size:.7rem}' +
      '.rkn .side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;min-width:104px}' +
      '.rkn .score{font-size:1.4rem;font-weight:800;line-height:1;letter-spacing:-.02em}' +
      '.rkn .score small{font-size:.7rem;color:var(--mu);font-weight:700;letter-spacing:0}' +
      '.rkn .meter{height:6px;width:104px;border-radius:99px;background:var(--surf2);border:1px solid var(--bd);overflow:hidden}' +
      '.rkn .meter i{display:block;height:100%;border-radius:99px;background:var(--mu)}' +
      '.rkn .meter i.ok{background:var(--gr)}.rkn .meter i.warn{background:#ffc857}.rkn .meter i.bad{background:var(--rd)}' +
      'html[data-theme="light"] .rkn .meter i.ok{background:#059669}html[data-theme="light"] .rkn .meter i.warn{background:#d97706}' +
      '.rkn-chip{display:inline-flex;align-items:center;border:1px solid var(--bd);color:var(--mu);border-radius:99px;padding:3px 10px;font-size:.7rem;font-weight:800;white-space:nowrap}' +
      '.rkn-chip.ok{color:var(--gr);border-color:rgba(80,245,168,.4);background:rgba(80,245,168,.07)}' +
      '.rkn-chip.warn{color:#ffc857;border-color:rgba(255,200,87,.4);background:rgba(255,200,87,.07)}' +
      '.rkn-chip.bad{color:var(--rd);border-color:rgba(255,130,145,.4);background:rgba(255,130,145,.07)}' +
      'html[data-theme="light"] .rkn-chip.ok{color:#047857}html[data-theme="light"] .rkn-chip.warn{color:#b45309}' +
      '.rkn .more{text-align:center;margin:16px 0 4px}' +
      '.rkn .form{display:grid;gap:12px;max-width:520px}' +
      '.rkn .form label{display:block;font-size:.72rem;color:var(--mu);font-weight:800;margin-bottom:5px}' +
      '.rkn .form .hint{color:var(--mu);font-size:.74rem;margin-top:5px}' +
      '.rkn .how p{font-size:.84rem;margin:0 0 10px}.rkn .how b{font-weight:800}' +
      '@media(max-width:700px){.rkn .filters{grid-template-columns:1fr 1fr}.rkn .filters .q{grid-column:1/-1}.rkn .sumrow{grid-template-columns:1fr 1fr}.rkn .side{flex-direction:row;align-items:center;min-width:0;flex-wrap:wrap}.rkn .meter{width:70px}}';
    document.head.appendChild(s);
  }

  function head() {
    return '<div class="section-head"><h2>COD Risk Network</h2>' +
      '<p>See whether a customer is safe for Cash on Delivery, using signals from the GLIME network.</p></div>';
  }

  function lockedView() {
    return head() +
      '<div class="card" style="text-align:center;padding:38px 20px">' +
        '<div style="font-size:2.4rem;line-height:1" aria-hidden="true">\uD83D\uDD12</div>' +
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
        tabBtn('report', 'Report a customer', false) +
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
          '<input class="q" type="search" id="rknQ" placeholder="Search by name, phone or Instagram ID" aria-label="Search customers" maxlength="60" value="' + esc(S.q) + '">' +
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
        listEl.innerHTML = '<div class="loading">Loading customers\u2026</div>';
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

    /* Phone and Instagram ID(s) written together. Each Instagram ID opens
       that profile on Instagram when tapped. */
    function contactLine(it) {
      var parts = [];
      if (it.phone_masked) parts.push(esc(it.phone_masked));
      arr(it.instagram).forEach(function (u) {
        u = String(u);
        if (!IG_RE.test(u)) return;
        parts.push('Instagram <a class="ig" href="https://www.instagram.com/' + encodeURIComponent(u) +
          '/" target="_blank" rel="noopener noreferrer">@' + esc(u) + '</a>');
      });
      if (it.last_order_at) parts.push('Last order ' + esc(fmtDate(it.last_order_at)));
      return parts.join(' \u00b7 ');
    }

    function row(it) {
      var m = RISK[it.risk] || RISK.unknown;
      var score = (typeof it.risk_score === 'number' && isFinite(it.risk_score))
        ? Math.max(0, Math.min(100, Math.round(it.risk_score))) : null;
      var reasons = arr(it.reasons).map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('');
      var side = '<div class="side">' +
        (score !== null
          ? '<div class="score">' + score + '<small>/100</small></div>' +
            '<div class="meter" role="img" aria-label="Risk score ' + score + ' out of 100"><i class="' + m.cls + '" style="width:' + score + '%"></i></div>'
          : '') +
        riskChip(it.risk) + '</div>';
      return '<div class="row"><div style="min-width:0">' +
        '<div class="rn">' + esc(it.name || 'Customer') + '</div>' +
        '<div class="rs">' + contactLine(it) + '</div>' +
        '<div class="tip">' + esc(m.tip) + '</div>' +
        (reasons ? '<div class="tags">' + reasons + '</div>' : '') +
      '</div>' + side + '</div>';
    }

    function renderList() {
      var listEl = body.querySelector('#rknList');
      var countEl = body.querySelector('#rknCount');
      if (!listEl) return;
      countEl.textContent = S.total + (S.total === 1 ? ' customer' : ' customers');
      if (!S.items.length) {
        listEl.innerHTML = '<div class="empty">' + (S.q || S.risk
          ? 'No customers match these filters.'
          : 'No customers yet. A customer appears here once their mobile number is saved with your business.') + '</div>';
        return;
      }
      listEl.innerHTML = S.items.map(row).join('') +
        (S.items.length < S.total ? '<div class="more"><button type="button" class="btn" data-act="more">Show more</button></div>' : '');
    }

    /* ----- report a customer (by mobile number) ----- */
    function showReport() {
      body.innerHTML =
        '<div class="card"><div class="form">' +
          '<p style="color:var(--mu);font-size:.8rem">Tell the network how a customer behaved with you. Enter their mobile number and pick what happened. This keeps the score accurate for every business.</p>' +
          '<div><label for="rknPhone">Customer mobile number</label>' +
            '<input id="rknPhone" type="tel" inputmode="tel" autocomplete="off" maxlength="20" placeholder="For example 98XXXXXXXX">' +
            '<div class="hint">Only your own customers can be reported.</div></div>' +
          '<div><label for="rknReason">What happened?</label><select id="rknReason">' +
            '<option value="rto">Order came back (RTO)</option>' +
            '<option value="refused">Refused at the door</option>' +
            '<option value="fake_order">Fake order</option>' +
            '<option value="cancelled">Cancelled the order</option>' +
            '<option value="delivered">Delivered and paid (good customer)</option>' +
          '</select></div>' +
          '<div><label for="rknTimes">How many times?</label>' +
            '<input id="rknTimes" type="number" inputmode="numeric" min="1" max="10" step="1" value="1">' +
            '<div class="hint">For example, an order cancelled 3 times, or returned (RTO) 2 times. Choose 1 to 10.</div></div>' +
          '<div><label for="rknNote">Note (optional, only you can see it)</label><textarea id="rknNote" rows="3" maxlength="300"></textarea></div>' +
          '<div><button type="button" class="btn primary" id="rknSend">Send report</button></div>' +
        '</div></div>';
      body.querySelector('#rknSend').addEventListener('click', async function (e) {
        var btn = e.currentTarget;
        var phone = (body.querySelector('#rknPhone').value || '').trim();
        if (phone.replace(/\D/g, '').length < 10) { ctx.ui.toast('Enter a valid mobile number.', true); return; }
        var times = parseInt(body.querySelector('#rknTimes').value, 10);
        if (!(times >= 1 && times <= 10)) { ctx.ui.toast('Enter how many times, from 1 to 10.', true); return; }
        btn.disabled = true; btn.textContent = 'Sending\u2026';
        var res;
        try {
          res = await api.supabase.rpc('risk_network_report_customer', {
            p_phone: phone,
            p_reason: body.querySelector('#rknReason').value,
            p_note: (body.querySelector('#rknNote').value || '').trim(),
            p_times: times
          });
        } catch (err) { res = { error: err }; }
        btn.disabled = false; btn.textContent = 'Send report';
        if (res.error) {
          console.error('Risk report error:', res.error);
          ctx.ui.toast(errText(res.error), true);
          return;
        }
        body.querySelector('#rknPhone').value = '';
        body.querySelector('#rknNote').value = '';
        body.querySelector('#rknTimes').value = '1';
        ctx.ui.toast('Report sent. Thank you.');
      });
    }

    /* ----- how it works ----- */
    function showHow() {
      body.innerHTML = '<div class="card how">' +
        '<p><b>Mobile number is the identity.</b> Every customer is matched by mobile number. If the same person also chats with you on Instagram and GLIME has linked the two, you see the Instagram ID next to the number. Tap it to open their Instagram.</p>' +
        '<p><b>Risk score.</b> Every customer with history gets a score from 0 to 100. 0 is the safest and 100 is the riskiest. Under 36 is Low, 36 to 54 is Medium and 55 or more is High. Customers with no history show No history instead of a score.</p>' +
        '<p><b>What lowers it.</b> Paying online before, and Cash on Delivery orders that were delivered.</p>' +
        '<p><b>What raises it.</b> Cash on Delivery orders that were returned, refused at the door, cancelled, or reported as fake. A failed order counts for more than a successful one, and older history counts less.</p>' +
        '<p><b>Reporting.</b> Delivery results from Shiprocket arrive on their own. If you ship with India Post or any other courier, report the result here by mobile number and say how many times it happened. Reports from one business count for less than a confirmed Shiprocket result, and a single business cannot make a customer High risk on its own.</p>' +
        '<p><b>What stays private.</b> You never see another business\u2019s orders, products, amounts, notes or customer details, and they never see yours.</p>' +
      '</div>';
    }

    show();
  }

  window.GLIME_OTHERS.register({
    id: 'cod-risk',
    label: 'COD Risk Network',
    order: 50,
    render: async function (ctx) {
      ctx.container.innerHTML = '<div class="loading">Checking access\u2026</div>';
      var acc = await getAccess(ctx.api);
      if (!acc.approved) { ctx.container.innerHTML = lockedView(); return; }
      if (acc.policy) { mountApproved(ctx); return; }
      ensureStyles();
      ctx.container.innerHTML = policyView();
      var box = ctx.container.querySelector('#rknAgree');
      var go = ctx.container.querySelector('#rknAccept');
      box.addEventListener('change', function () { go.disabled = !box.checked; });
      go.addEventListener('click', async function () {
        if (!box.checked) return;
        go.disabled = true; go.textContent = 'Please wait\u2026';
        var res;
        try { res = await ctx.api.supabase.rpc('risk_network_accept_policy'); } catch (e) { res = { error: e }; }
        if (res.error) {
          console.error('Risk policy error:', res.error);
          ctx.ui.toast(errText(res.error), true);
          go.disabled = false; go.textContent = 'Continue';
          return;
        }
        mountApproved(ctx);
      });
    }
  });
})();
