/* GLIME Admin - Audit Logs + live Billing (read-only)
   Replaces admin-control-gap-addon.js. What changed:
   - No admin email inside the browser: the server (admin_session_status) decides who the admin is.
   - Uses the shared admin client (window.supabaseClient) - no extra login sessions.
   - Removed the old browser-side audit wrappers; the secure RPCs write their own audit rows.
   Adds: Audit Logs section, "Audit" and "Billing Detail" tabs in the client window, live Billing section.
   Needs: window.supabaseClient from admin.html. RPCs: admin_audit_list, admin_audit_write, admin_session_status.
   Edge function: admin-billing-read (read-only). */
(() => {
  'use strict';
  const sb = window.supabaseClient;
  if (!sb) return;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dt = v => (v ? new Date(v).toLocaleString('en-IN') : '—');
  const money = (v, c) => (v === null || v === undefined || v === '' ? '—' : esc(c || 'INR') + ' ' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const clientIdFromDetail = () => (($('detailSub') && $('detailSub').textContent) || '').split('•')[0].trim() || null;
  const tbl = (heads, rows, empty) => `<div style="overflow:auto"><table><thead><tr>${heads.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length}" class="sub">${esc(empty)}</td></tr>`}</tbody></table></div>`;
  const metric = (l, v) => `<div class="card metric"><small>${esc(l)}</small><strong>${esc(v)}</strong></div>`;
  const err = e => `<div class="notice">${esc((e && e.message) || e || 'Request failed.')}</div>`;

  /* ---------- tabs and sections ---------- */
  function setView(name, title) {
    document.querySelectorAll('.view').forEach(x => x.classList.remove('active'));
    const v = $('view-' + name); if (v) v.classList.add('active');
    document.querySelectorAll('nav button[data-view]').forEach(x => x.classList.toggle('active', x.dataset.view === name));
    if ($('title')) $('title').textContent = title;
  }

  function addClientTab(name, label, onOpen) {
    const tabs = document.querySelector('#clientModal .tabs'), box = document.querySelector('#clientModal .modalbox');
    if (!tabs || !box || tabs.querySelector(`[data-tab="${name}"]`)) return;
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn'; btn.dataset.tab = name; btn.textContent = label;
    tabs.appendChild(btn);
    const panel = document.createElement('div'); panel.className = 'tab'; panel.id = 'tab-' + name;
    panel.innerHTML = '<div class="sub">Open this tab to load the data.</div>';
    box.appendChild(panel);
    btn.addEventListener('click', () => {
      tabs.querySelectorAll('button').forEach(x => x.classList.remove('active'));
      box.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      btn.classList.add('active'); panel.classList.add('active');
      const id = clientIdFromDetail(); if (id) onOpen(id, panel);
    });
  }

  /* ---------- Audit Logs ---------- */
  let auditRows = [];
  function addAudit() {
    const nav = document.querySelector('aside.sidebar nav'), main = document.querySelector('main');
    if (!nav || !main || nav.querySelector('[data-view="audit"]')) return;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.view = 'audit'; b.textContent = 'Audit Logs';
    nav.insertBefore(b, nav.querySelector('[data-view="settings"]') || nav.querySelector('.logout'));
    const s = document.createElement('section'); s.className = 'view'; s.id = 'view-audit';
    s.innerHTML = `<div class="card"><div class="toolbar"><input class="search" id="auditSearch" type="search" placeholder="Filter by action, entity, client ID or admin"><button class="btn" id="auditRefreshBtn" type="button">↻ Refresh</button></div><p class="sub" id="auditNote"></p><div id="auditBody"></div></div>`;
    main.appendChild(s);
    b.addEventListener('click', () => { setView('audit', 'Audit Logs'); loadAudit(); });
    $('auditRefreshBtn').onclick = loadAudit;
    $('auditSearch').oninput = paintAudit;
  }
  async function loadAudit() {
    $('auditBody').innerHTML = '<div class="sub">Loading audit logs…</div>';
    const r = await sb.rpc('admin_audit_list', { p_client_id: null, p_limit: 300 });
    if (r.error) { $('auditBody').innerHTML = err(r.error); return; }
    auditRows = r.data || []; paintAudit();
  }
  function paintAudit() {
    const t = ($('auditSearch').value || '').trim().toLowerCase();
    const rows = auditRows.filter(x => !t || [x.action, x.entity, x.client_id, x.actor].join(' ').toLowerCase().includes(t));
    $('auditNote').textContent = `Showing ${rows.length} of the latest ${auditRows.length} records. Search by client ID to narrow down.`;
    $('auditBody').innerHTML = tbl(['Time', 'Action', 'Entity', 'Client', 'Admin', 'Result'], rows.map(x => [esc(dt(x.at)), `<b>${esc(x.action)}</b>`, esc(x.entity), esc(x.client_id || '—'), esc(x.actor || '—'), esc((x.after && (x.after.status || x.after.result)) || 'Recorded')]), 'No audit records found.');
  }
  async function loadClientAudit(id, panel) {
    panel.innerHTML = '<div class="sub">Loading audit history…</div>';
    const r = await sb.rpc('admin_audit_list', { p_client_id: id, p_limit: 200 });
    panel.innerHTML = r.error ? err(r.error) : tbl(['Time', 'Action', 'Entity', 'Admin', 'Result'], (r.data || []).map(x => [esc(dt(x.at)), `<b>${esc(x.action)}</b>`, esc(x.entity), esc(x.actor || '—'), esc((x.after && (x.after.status || x.after.result)) || 'Recorded')]), 'No audit history for this client.');
  }

  /* ---------- Billing (live, read-only) ---------- */
  async function readBilling(clientId) {
    const r = await sb.functions.invoke('admin-billing-read', { body: { client_id: clientId, limit: 100 } });
    if (r.error) throw r.error;
    if (!r.data || !r.data.ok) throw new Error((r.data && r.data.error) || 'Billing read failed.');
    return r.data;
  }
  async function loadGlobalBilling() {
    const v = $('view-billing'); if (!v) return;
    v.innerHTML = '<div class="card"><div class="sub">Loading live billing…</div></div>';
    try {
      const d = await readBilling(null), s = d.subscriptions || [], p = d.payments || [], i = d.invoices || [];
      v.innerHTML = `<div class="card"><h3>Billing — Read Only</h3><p class="sub">Live data from the GLIME billing backend. The latest 100 of each kind are shown; open a client for its full billing.</p>
        <div class="grid" style="margin:14px 0">${metric('Subscriptions shown', s.length)}${metric('Payments shown', p.length)}${metric('Invoices shown', i.length)}${metric('Orders shown', (d.orders || []).length)}</div>
        <h3>Subscriptions</h3>${tbl(['Client', 'Status', 'Provider', 'Plan', 'Amount', 'Period end'], s.map(x => [esc(x.client_id), esc(x.status || x.provider_status || '—'), esc(x.provider_key || '—'), esc(x.provider_plan_id || '—'), money(x.amount, x.currency), esc(dt(x.current_period_end))]), 'No subscriptions.')}
        <h3 style="margin-top:18px">Payments</h3>${tbl(['Order', 'Provider', 'Status', 'Amount', 'Paid'], p.map(x => [esc(x.order_id || '—'), esc(x.provider_key || '—'), esc(x.status || '—'), money(x.amount, x.currency), esc(dt(x.paid_at))]), 'No payments.')}
        <h3 style="margin-top:18px">Invoices</h3>${tbl(['Client', 'Invoice', 'Status', 'Total', 'Due', 'Paid'], i.map(x => [esc(x.client_id), esc(x.invoice_number || '—'), esc(x.status || '—'), money(x.total_amount, x.currency), esc(dt(x.due_at)), esc(dt(x.paid_at))]), 'No invoices.')}
        <div class="notice" style="margin-top:14px">Read-only. Payments, subscriptions and activation cannot be changed from here.</div></div>`;
    } catch (e) { v.innerHTML = `<div class="card">${err(e)}</div>`; }
  }
  async function loadClientBilling(id, panel) {
    panel.innerHTML = '<div class="sub">Loading live billing…</div>';
    try {
      const d = await readBilling(id), s = d.subscriptions || [], o = d.orders || [], pay = d.payments || [], i = d.invoices || [], a = d.addons || [], b = d.ai_credit_balances || [], at = d.ai_credit_transactions || [], w = d.wallets || [], u = d.usage_events || [];
      panel.innerHTML = `<div class="grid" style="margin:0 0 12px">${metric('Subscriptions', s.length)}${metric('Orders', o.length)}${metric('Payments', pay.length)}${metric('Invoices', i.length)}</div>
        <div class="card" style="margin-bottom:12px"><h3>Subscriptions</h3>${tbl(['Status', 'Provider', 'Plan', 'Amount', 'End'], s.map(x => [esc(x.status || '—'), esc(x.provider_key || '—'), esc(x.provider_plan_id || '—'), money(x.amount, x.currency), esc(dt(x.current_period_end))]), 'No subscriptions.')}</div>
        <div class="card" style="margin-bottom:12px"><h3>Orders &amp; payments</h3>${tbl(['Order', 'Order status', 'Total', 'Payment', 'Paid'], o.map(x => { const pp = pay.find(y => y.order_id === x.id); return [esc(x.order_number || x.id), esc(x.status || '—'), money(x.total_amount, x.currency), esc((pp && pp.status) || '—'), esc(dt((pp && pp.paid_at) || x.paid_at))]; }), 'No orders.')}</div>
        <div class="card" style="margin-bottom:12px"><h3>Invoices &amp; add-ons</h3>${tbl(['Invoice / add-on', 'Status', 'Amount / qty', 'Start', 'End'], [...i.map(x => [esc(x.invoice_number || 'Invoice'), esc(x.status || '—'), money(x.total_amount, x.currency), esc(dt(x.period_start)), esc(dt(x.paid_at))]), ...a.map(x => [esc(x.addon_code || 'Add-on'), esc(x.status || '—'), esc(x.quantity), esc(dt(x.effective_from)), esc(dt(x.effective_until))])], 'No invoices or add-ons.')}</div>
        <div class="split" style="margin-bottom:12px"><div class="card"><h3>AI credits</h3>${b.map(x => `<p>Balance: <b>${esc(x.balance_credits)}</b></p>`).join('') || '<p class="sub">No balance.</p>'}${tbl(['Type', 'Credits', 'Date'], at.slice(0, 20).map(x => [esc(x.transaction_type), esc(x.credits_delta), esc(dt(x.created_at))]), 'No transactions.')}</div>
        <div class="card"><h3>Wallet</h3>${w.map(x => `<p>Balance: <b>${money(x.balance, x.currency)}</b></p><p>Status: ${esc(x.status || '—')}</p>`).join('') || '<p class="sub">No wallet.</p>'}</div></div>
        <div class="card"><h3>Usage</h3>${tbl(['Code', 'Qty', 'Charge', 'Time'], u.slice(0, 50).map(x => [esc(x.usage_code), esc(x.quantity), money(x.charge_amount, x.currency), esc(dt(x.occurred_at))]), 'No usage events.')}</div>
        <div class="notice" style="margin-top:12px">Read-only. The billing backend stays the single source of truth.</div>`;
    } catch (e) { panel.innerHTML = err(e); }
  }

  /* ---------- who logged in (audit) - the server decides if this is the admin ---------- */
  async function auditLogin() {
    try {
      const { data } = await sb.auth.getSession(); const u = data && data.session && data.session.user;
      if (!u) return;
      const st = await sb.rpc('admin_session_status');
      if (st.error || !st.data || !st.data.is_admin) return;
      const key = 'glime_admin_audit_session_' + u.id;
      if (sessionStorage.getItem(key)) return;
      const w = await sb.rpc('admin_audit_write', { p_action: 'ADMIN_LOGIN', p_entity: 'admin', p_client_id: null, p_before: null, p_after: { status: 'authenticated_aal2', two_factor_verified: true } });
      if (!w.error) sessionStorage.setItem(key, '1');
    } catch (e) { console.warn('[GLIME audit login]', e); }
  }

  function boot() {
    addAudit();
    addClientTab('billing-admin', 'Billing Detail', loadClientBilling);
    addClientTab('audit', 'Audit', loadClientAudit);
    const bb = document.querySelector('nav button[data-view="billing"]');
    if (bb) bb.addEventListener('click', loadGlobalBilling);
    const rf = $('refreshBtn');
    if (rf) rf.addEventListener('click', () => {
      const a = document.querySelector('nav button[data-view].active');
      if (a && a.dataset.view === 'billing') loadGlobalBilling();
      else if (a && a.dataset.view === 'audit') loadAudit();
    });
    sb.auth.onAuthStateChange(ev => {
      if (ev === 'SIGNED_OUT') { try { Object.keys(sessionStorage).filter(k => k.startsWith('glime_admin_audit_session_')).forEach(k => sessionStorage.removeItem(k)); } catch (_) {} }
      if (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED') setTimeout(auditLogin, 300);
    });
    auditLogin();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
