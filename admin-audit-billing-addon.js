/* GLIME Admin - Audit Logs + live Billing (read-only)
   Replaces admin-control-gap-addon.js. What changed:
   - No admin email inside the browser: the server (admin_session_status) decides who the admin is.
   - Uses the shared admin client (window.supabaseClient) - no extra login sessions.
   - Removed the old browser-side audit wrappers; the secure RPCs write their own audit rows.
   Adds: Audit Logs section, "Audit" and "Billing Detail" tabs in the client window, live Billing section.
   Billing Detail (client window) now shows: plan, what the client bought, tokens left / used,
   where tokens were spent and the tokens used by every AI reply (RPC admin_client_billing_summary).
   Needs: window.supabaseClient from admin.html. RPCs: admin_audit_list, admin_audit_write, admin_session_status,
   admin_client_billing_summary.
   Edge function: admin-billing-read (read-only, used by the global Billing page). */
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

  /* ---------- Client Billing Detail ---------- */
  const nfi = n => Number(n || 0).toLocaleString('en-IN');
  const cardBox = (title, inner) => `<div class="card" style="margin-bottom:12px"><h3>${esc(title)}</h3>${inner}</div>`;
  const ORDER_TYPES = {
    subscription_initial: 'New plan', subscription_upgrade: 'Plan upgrade', ai_credit_purchase: 'AI tokens',
    storage_addon: 'Extra storage', business_data_addon: 'Extra business data', wallet_topup: 'Wallet top-up', one_time: 'One-time purchase'
  };
  const GRANT_SOURCES = {
    free_trial: 'Free trial', subscription: 'Plan credit', razorpay_order: 'Bought by client',
    admin_manual: 'Gift from admin', promo: 'Promo code'
  };
  const PROVIDERS = { admin_manual: 'Given by admin (not paid)', razorpay: 'Razorpay' };
  const pill = s => {
    const l = String(s || '').toLowerCase();
    const cls = ['paid', 'active', 'success', 'captured', 'completed'].includes(l) ? 'green'
      : ['failed', 'cancelled', 'canceled', 'expired', 'refunded'].includes(l) ? 'red' : 'orange';
    return `<span class="badge ${cls}">${esc(String(s || '—').replace(/_/g, ' '))}</span>`;
  };
  const amountOrFree = (v, c) => (Number(v) === 0 ? 'Free' : money(v, c));

  async function loadClientBilling(id, panel) {
    panel.innerHTML = '<div class="sub">Loading billing…</div>';
    const bindRefresh = () => {
      const b = panel.querySelector('[data-bill-refresh]');
      if (b) b.addEventListener('click', () => loadClientBilling(id, panel));
    };
    try {
      const r = await sb.rpc('admin_client_billing_summary', { p_client_id: id });
      if (r.error) throw r.error;
      const d = r.data || {};
      const balance = Number(d.balance || 0), granted = Number(d.granted || 0), used = Number(d.used || 0);
      const plans = d.plans || [], addons = d.addons || [], purchases = d.purchases || [];
      const cats = d.categories || [], replies = d.replies || [], grants = d.grants || [], msgs = d.messages || [];
      const eventsTotal = Number(d.events_total || 0);

      const alert = balance <= 0
        ? `<div class="notice" style="margin-bottom:12px"><b>AI tokens are finished (0 left).</b> The AI cannot reply to customers until tokens are added or bought.</div>`
        : granted > 0 && balance / granted < 0.1
          ? `<div class="notice" style="margin-bottom:12px"><b>AI tokens are running low</b> (${nfi(balance)} left).</div>`
          : '';

      const planRows = plans.map(x => [
        `<b>${esc(x.product || 'Plan')}</b>`, pill(x.status), esc(x.billing_interval || '—'),
        amountOrFree(x.amount, x.currency), esc(PROVIDERS[x.provider_key] || x.provider_key || '—'),
        esc(dt(x.current_period_start)), esc(dt(x.current_period_end))
      ]);

      const buyRows = purchases.map(o => {
        const kind = ORDER_TYPES[o.order_type] || o.order_type || 'Order';
        return [
          esc(dt(o.paid_at || o.created_at)),
          `<b>${esc(kind)}</b>${o.items ? `<div class="sub">${esc(o.items)}</div>` : ''}`,
          amountOrFree(o.total_amount, o.currency),
          pill(o.status),
          esc(PROVIDERS[o.provider_key] || o.provider_key || '—')
        ];
      });

      const addonRows = addons.map(a => [
        `<b>${esc(a.name || 'Add-on')}</b>`, esc(a.quantity ?? '—'), pill(a.status),
        esc(dt(a.effective_from)), esc(dt(a.effective_until))
      ]);

      const catRows = cats.map(c => [
        `<b>${esc(c.category)}</b>`, nfi(c.events), nfi(c.tokens), nfi(c.avg_tokens),
        used ? Math.round(Number(c.tokens) / used * 100) + '%' : '—'
      ]);

      const replyRows = replies.map(x => [
        esc(dt(x.at)), esc(x.category), esc(x.customer || '—'), `<b>${nfi(x.tokens)}</b>`,
        x.note === 'capped_to_remaining' ? '<span class="badge red">Cut short: tokens ran out</span>' : ''
      ]);

      const grantRows = grants.map(g => [
        esc(dt(g.at)), esc(GRANT_SOURCES[g.source_type] || g.source_type || '—'), `<b>+${nfi(g.tokens)}</b>`, esc(g.description || '')
      ]);

      const msgRows = msgs.map(m => [
        esc(String(m.usage_code || '').replace(/_/g, ' ')), nfi(m.quantity), money(m.charged, 'INR')
      ]);

      const wallet = d.wallet ? money(d.wallet.balance, d.wallet.currency) : '—';

      panel.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px"><button class="btn" type="button" data-bill-refresh>↻ Refresh</button></div>
        ${alert}
        <div class="grid" style="margin:0 0 12px">
          ${metric('AI tokens left', nfi(balance))}
          ${metric('AI tokens used (all time)', nfi(used))}
          ${metric('Used in last 7 days', nfi(d.used_7d))}
          ${metric('Tokens added (all time)', nfi(granted))}
          ${metric('AI uses counted', nfi(eventsTotal))}
          ${metric('Money paid by client', Number(d.paid_total) ? money(d.paid_total, 'INR') : 'Nothing paid')}
          ${metric('Wallet balance', wallet.replace(/&amp;/g, '&'))}
        </div>
        ${cardBox('Current plan', tbl(['Plan', 'Status', 'Billing', 'Amount', 'Given via', 'Started', 'Ends'], planRows, 'No plan found.'))}
        ${cardBox('What this client bought', tbl(['Date', 'What', 'Amount', 'Status', 'Paid via'], buyRows, 'Nothing bought yet.'))}
        ${addonRows.length ? cardBox('Extra add-ons', tbl(['Add-on', 'Qty', 'Status', 'From', 'Until'], addonRows, '')) : ''}
        ${cardBox('Where the tokens were spent', tbl(['Used for', 'Times', 'Tokens', 'Average per use', 'Share'], catRows, 'No tokens used yet.'))}
        ${cardBox(`Tokens used by every AI reply (latest ${nfi(replies.length)} of ${nfi(eventsTotal)})`,
          `<div style="max-height:420px;overflow:auto">${tbl(['Time', 'Type', 'Customer', 'Tokens', ''], replyRows, 'No AI use yet.')}</div>`)}
        ${cardBox('Tokens added', tbl(['Date', 'From', 'Tokens', 'Note'], grantRows, 'No tokens added yet.'))}
        ${msgRows.length ? cardBox('Messages sent (billed per message)', tbl(['Type', 'Messages', 'Charged'], msgRows, '')) : ''}
        <div class="notice">Read-only. The billing backend stays the single source of truth.</div>`;
      bindRefresh();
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
