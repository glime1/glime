/* GLIME Admin — Secure Profile + Account Addon (v2 · 2026-11-27)
   Requires:
   - admin.html (exposes window.supabaseClient + window.openClient)
   - admin-control-gap-addon.js
   - admin-client-detail-view-addon.js

   Backend RPCs:
   - admin_client_profile_update
   - admin_client_account_action
   - admin_grant_client_plan (manual plan grant)

   Permanent delete:
   - existing admin-permanent-delete Edge Function

   v2 fixes:
   - openClient is wrapped exactly once (it used to be re-wrapped every 300 ms
     and fought with the detail-view addon, causing repeated reloads)
   - Removed the 300 ms timer that re-rendered Profile/Account while the modal
     was open (this was the cause of the page jumping up and down)
   - Uses the shared admin Supabase client instead of creating another one
*/
(() => {
  'use strict';

  const SUPABASE_URL = 'https://ufoulgbiqgjriwapuopc.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';

  const sb = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: false }
  });

  const $ = id => document.getElementById(id);

  const esc = value =>
    String(value ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));

  const dt = value => value ? new Date(value).toLocaleString() : '—';

  function getClientId() {
    const text = $('detailSub')?.textContent || '';
    return text.split('•')[0]?.trim() || null;
  }

  async function getClient(clientId) {
    const { data, error } = await sb
      .from('client_data')
      .select('*')
      .eq('client_id', clientId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function statusBadge(value) {
    const s = String(value || 'unknown');
    const l = s.toLowerCase();
    const cls =
      l === 'active' ? 'green'
        : l === 'suspended' || l === 'archived' || l === 'expired' ? 'red'
          : l === 'trial' ? 'orange'
            : 'blue';
    return `<span class="badge ${cls}">${esc(s)}</span>`;
  }

  function accountActionMessage(text) {
    let el = $('glimeAccountActionMsg');
    if (!el) {
      el = document.createElement('div');
      el.id = 'glimeAccountActionMsg';
      el.className = 'message';
      $('tab-account')?.appendChild(el);
    }
    el.textContent = text || '';
  }

  function renderProfile(c) {
    const panel = $('tab-profile');
    if (!panel) return;

    panel.innerHTML = `
      <div class="card">
        <h3>PROFILE</h3>
        <p class="sub">
          Admin can edit name, mobile and business name.
          Email remains read-only because it is tied to the Supabase Auth identity.
        </p>
        <div class="kv">
          <div><small>Client ID</small><b>${esc(c.client_id)}</b></div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <span style="min-width:0;overflow-wrap:anywhere"><small>Email</small><b>${esc(c.email || '—')}</b></span>
            ${c.email ? `<a class="btn" style="flex:none;text-decoration:none" href="mailto:${esc(c.email)}">✉️ Email</a>` : ''}
          </div>
        </div>
        <div style="margin-top:12px">
            <label>Name</label>
            <input id="glimeProfileName" value="${esc(c.full_name || c.client_name || c.name || '')}" autocomplete="off">
        </div>
        <div style="margin-top:10px">
          <label>Mobile</label>
          <div style="display:flex;align-items:center;gap:6px">
            <input id="glimeProfileMobile" type="tel" style="flex:1;min-width:0" value="${esc(c.phone || c.mobile || '')}" autocomplete="off">
            <a class="btn" id="glimeCallClient" style="flex:none;padding:10px;text-decoration:none">📞 Call</a>
            <a class="btn green" id="glimeWhatsAppClient" style="flex:none;padding:10px;text-decoration:none" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </div>
        </div>
        <div style="margin-top:10px">
          <label>Business Name</label>
          <input id="glimeProfileBusiness" value="${esc(c.business_name || '')}" autocomplete="organization">
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn primary" id="glimeSaveProfile" type="button">Save Profile</button>
          <button class="btn" id="glimeReloadProfile" type="button">Reset</button>
        </div>
        <div class="message" id="glimeProfileMsg"></div>
      </div>
    `;

    $('glimeSaveProfile').onclick = saveProfile;
    $('glimeProfileMobile').addEventListener('input', updateContactLinks);
    updateContactLinks();
    $('glimeReloadProfile').onclick = () => renderProfile(c);
  }

  // Call / WhatsApp links follow whatever number is in the Mobile box.
  function updateContactLinks() {
    const raw = $('glimeProfileMobile')?.value.trim() || '';
    let digits = raw.replace(/\D/g, '');
    if (!raw.startsWith('+')) {
      digits = digits.replace(/^0+/, '');
      if (digits.length === 10) digits = '91' + digits; // Indian number without country code
    }
    const valid = digits.length >= 10;
    [['glimeCallClient', `tel:+${digits}`], ['glimeWhatsAppClient', `https://wa.me/${digits}`]]
      .forEach(([id, href]) => {
        const link = $(id);
        if (!link) return;
        if (valid) link.href = href;
        else link.removeAttribute('href');
        link.style.opacity = valid ? '1' : '.45';
      });
  }

  async function saveProfile() {
    const clientId = getClientId();
    if (!clientId) return;

    const name = $('glimeProfileName')?.value.trim() || '';
    const mobile = $('glimeProfileMobile')?.value.trim() || '';
    const business = $('glimeProfileBusiness')?.value.trim() || '';
    const msg = $('glimeProfileMsg');
    const btn = $('glimeSaveProfile');

    if (!name) {
      msg.textContent = 'Name is required.';
      return;
    }

    btn.disabled = true;
    msg.textContent = 'Saving securely…';

    try {
      const { data, error } = await sb.rpc('admin_client_profile_update', {
        p_client_id: clientId,
        p_full_name: name,
        p_mobile: mobile,
        p_business_name: business
      });
      if (error) throw error;
      if (!data) throw new Error('Profile update returned no client.');

      msg.textContent = 'Profile updated successfully.';
      await refreshClientUI(data);
    } catch (e) {
      console.error('[GLIME secure profile update]', e);
      msg.textContent = e.message || 'Profile update failed.';
    } finally {
      btn.disabled = false;
    }
  }

  async function performAccountAction(action, reason = null) {
    const clientId = getClientId();
    if (!clientId) throw new Error('Client ID is unavailable.');

    const { data, error } = await sb.rpc('admin_client_account_action', {
      p_client_id: clientId,
      p_action: action,
      p_reason: reason
    });
    if (error) throw error;
    if (!data) throw new Error('Account action returned no client.');
    return data;
  }

  async function suspendClientSecure() {
    const clientId = getClientId();
    if (!clientId) return;

    const reason = prompt(
      `Suspension Reason for ${clientId}:

This reason is stored in the database
and shown to the client.`
    );
    if (reason === null) return;

    const clean = reason.trim();
    if (!clean) {
      alert('Suspension reason is required.');
      return;
    }

    if (!confirm(`Confirm suspension of ${clientId}?

Reason:
${clean}`)) return;

    try {
      accountActionMessage('Suspending client securely…');
      const data = await performAccountAction('suspend', clean);
      await refreshClientUI(data);
      accountActionMessage('Client suspended successfully.');
    } catch (e) {
      console.error('[GLIME secure suspend]', e);
      accountActionMessage(e.message || 'Suspension failed.');
    }
  }

  async function reactivateClientSecure() {
    const clientId = getClientId();
    if (!clientId) return;

    if (!confirm(`Reactivate ${clientId}?

The suspension reason will be cleared.`)) return;

    try {
      accountActionMessage('Reactivating client securely…');
      const data = await performAccountAction('reactivate', null);
      await refreshClientUI(data);
      accountActionMessage('Client reactivated successfully.');
    } catch (e) {
      console.error('[GLIME secure reactivate]', e);
      accountActionMessage(e.message || 'Reactivation failed.');
    }
  }

  async function archiveClientSecure() {
    const clientId = getClientId();
    if (!clientId) return;

    if (!confirm(`Archive ${clientId}?

This changes the account status to archived.
It does NOT permanently delete client data.`)) return;

    try {
      accountActionMessage('Archiving client securely…');
      const data = await performAccountAction('archive', null);
      await refreshClientUI(data);
      accountActionMessage('Client archived successfully.');
    } catch (e) {
      console.error('[GLIME secure archive]', e);
      accountActionMessage(e.message || 'Archive failed.');
    }
  }

  const GRANT_ERRORS = {
    CLIENT_NOT_FOUND: 'Client not found.',
    CLIENT_NOT_SIGNED_UP: 'This client has not signed up yet.',
    CLIENT_SUSPENDED: 'Client is suspended. Reactivate the client first.',
    CLIENT_HAS_ACTIVE_SUBSCRIPTION: 'This client already has an active paid subscription.',
    PLAN_NOT_AVAILABLE: 'This plan is not available.',
    INVALID_DURATION: 'Invalid duration.',
    not_admin: 'Admin access required (sign in with 2FA).'
  };

  function grantErrorText(e) {
    const m = String(e?.message || '');
    for (const k of Object.keys(GRANT_ERRORS)) {
      if (m.includes(k)) return GRANT_ERRORS[k];
    }
    return m || 'Plan grant failed.';
  }

  async function grantPlanSecure() {
    const clientId = getClientId();
    if (!clientId) return;

    const planSel = $('glimeGrantPlan');
    const durSel = $('glimeGrantDuration');
    const plan = planSel.value;
    const duration = durSel.value;
    const planName = planSel.selectedOptions[0].text;
    const durName = durSel.selectedOptions[0].text;
    const reason = ($('glimeGrantReason').value || '').trim();

    if (!confirm(`Grant ${planName} for ${durName} to ${clientId}?

No payment is taken. The plan activates immediately.`)) return;

    const btn = $('glimeGrantPlanBtn');
    const msg = $('glimeGrantPlanMsg');
    btn.disabled = true;
    msg.textContent = 'Granting plan…';

    try {
      const { data, error } = await sb.rpc('admin_grant_client_plan', {
        p_client_id: clientId,
        p_plan_code: plan,
        p_duration: duration,
        p_reason: reason || null
      });
      if (error) throw error;
      if (!data || !data.ok) throw new Error('Plan grant was not confirmed.');

      const fresh = await getClient(clientId);
      if (fresh) await refreshClientUI(fresh);

      const m = $('glimeGrantPlanMsg');
      if (m) {
        m.textContent = `${planName} (${durName}) active until ${dt(data.period_end)}${data.extended ? ' — extended from the current period' : ''}.`;
      }
    } catch (e) {
      console.error('[GLIME grant plan]', e);
      msg.textContent = grantErrorText(e);
      btn.disabled = false;
    }
  }

  function renderAccount(c) {
    const panel = $('tab-account');
    if (!panel) return;

    const status = String(c.account_status || 'unknown').toLowerCase();
    const suspended = status === 'suspended';
    const archived = status === 'archived';

    panel.innerHTML = `
      <div class="card">
        <h3>ACCOUNT CONTROL</h3>
        <div class="kv" style="margin-bottom:12px">
          <div><small>Account Status</small><b>${statusBadge(c.account_status)}</b></div>
          <div><small>Client ID</small><b>${esc(c.client_id)}</b></div>
          <div><small>Suspended At</small><b>${esc(dt(c.suspended_at))}</b></div>
          <div><small>Payment Status</small><b>${statusBadge(c.payment_status)}</b></div>
        </div>

        ${suspended ? `
          <div class="notice" style="border-color:rgba(255,83,102,.35);background:rgba(255,83,102,.06);color:#ffb0ba">
            <b>ACCOUNT SUSPENDED</b><br>
            Reason: ${esc(c.suspension_reason || 'No reason recorded.')}
          </div>` : ''}

        ${archived ? `
          <div class="notice">
            This client is archived. Reactivation requires an explicit Admin action.
          </div>` : ''}

        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${suspended || archived
            ? `<button class="btn green" id="glimeReactivateClient" type="button">Reactivate</button>`
            : `<button class="btn red" id="glimeSuspendClient" type="button">Suspend</button>`}
          ${!archived
            ? `<button class="btn orange" id="glimeArchiveClient" type="button">Archive</button>`
            : ''}
          <button class="btn red" id="glimePermanentDeleteClient" type="button">Permanent Delete</button>
        </div>

        <div class="message" id="glimeAccountActionMsg"></div>
      </div>

      <div class="card" style="margin-top:12px">
        <h3>GRANT PLAN (MANUAL)</h3>
        <p class="sub">
          Give this signed-up client a GLIME plan without payment.
          It works like a paid plan: modules, limits, storage and AI credits are activated.
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div>
            <label>Plan</label>
            <select id="glimeGrantPlan">
              <option value="glime_growth">Growth</option>
              <option value="glime_omni">Omni</option>
            </select>
          </div>
          <div>
            <label>Duration</label>
            <select id="glimeGrantDuration">
              <option value="7days">7 Days</option>
              <option value="monthly">1 Month</option>
              <option value="yearly">1 Year</option>
            </select>
          </div>
        </div>
        <div style="margin-top:10px">
          <label>Reason (optional)</label>
          <input id="glimeGrantReason" maxlength="500" autocomplete="off">
        </div>
        <div style="margin-top:12px">
          <button class="btn green" id="glimeGrantPlanBtn" type="button">Grant Plan</button>
        </div>
        <div class="message" id="glimeGrantPlanMsg"></div>
      </div>

      <div class="card" style="margin-top:12px">
        <h3>Permanent Delete Protection</h3>
        <p class="sub">
          Permanent deletion is backend-enforced.
          The client must be suspended first and the exact Client ID must be typed.
          The operation is irreversible.
        </p>
        ${!suspended
          ? `<div class="notice">
               Suspend the client first.
               Permanent Delete remains backend-blocked until the account is suspended.
             </div>`
          : `<div class="notice">
               Client is suspended. Permanent Delete is available.
             </div>`}
      </div>
    `;

    if ($('glimeSuspendClient')) $('glimeSuspendClient').onclick = suspendClientSecure;
    if ($('glimeReactivateClient')) $('glimeReactivateClient').onclick = reactivateClientSecure;
    if ($('glimeArchiveClient')) $('glimeArchiveClient').onclick = archiveClientSecure;
    $('glimeGrantPlanBtn').onclick = grantPlanSecure;
    $('glimePermanentDeleteClient').onclick = permanentDeleteSecure;
  }

  async function permanentDeleteSecure() {
    const clientId = getClientId();
    if (!clientId) return;

    let client;
    try {
      client = await getClient(clientId);
    } catch (e) {
      alert(e.message || 'Could not verify client.');
      return;
    }

    if (String(client?.account_status || '').toLowerCase() !== 'suspended') {
      alert('Permanent Delete requires the client to be suspended first.');
      return;
    }

    if (!confirm(`PERMANENT DELETE

Client: ${clientId}

This is irreversible.
All client-owned database data and
the client Auth account will be removed.

Continue?`)) return;

    const typed = prompt(`Type the exact Client ID:

${clientId}`);

    if (typed === null || typed.trim().toLowerCase() !== clientId.trim().toLowerCase()) {
      alert('Client ID confirmation did not match.');
      return;
    }

    if (!confirm(`FINAL CONFIRMATION

Permanently delete ${clientId}?`)) return;

    const btn = $('glimePermanentDeleteClient');
    btn.disabled = true;
    accountActionMessage('Permanently deleting client securely…');

    try {
      const { data, error } = await sb.functions.invoke('admin-permanent-delete', {
        body: { client_id: clientId, confirmation_client_id: typed.trim() }
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Permanent deletion was not confirmed.');

      alert(`Client ${clientId} was permanently deleted.`);
      $('clientModal')?.classList.remove('open');
      location.reload();
    } catch (e) {
      console.error('[GLIME permanent delete]', e);
      accountActionMessage(e.message || 'Permanent deletion failed.');
      btn.disabled = false;
    }
  }

  async function refreshClientUI(updated) {
    if (!updated) return;

    renderProfile(updated);
    renderAccount(updated);

    $('detailName').textContent =
      updated.full_name || updated.client_name || updated.email || 'Client';

    $('detailSub').textContent =
      `${updated.client_id || 'No Client ID'} • ${updated.email || ''}`;

    // Refresh the Clients list / counters behind the modal.
    try {
      if (typeof window.loadAll === 'function') {
        await window.loadAll();
      } else {
        $('refreshBtn')?.click();
      }
    } catch (e) {
      console.warn('[GLIME admin refresh]', e);
    }
  }

  /* ---------- openClient wrapper (installed exactly once) ---------- */

  let openSeq = 0;

  function wrapOpenClient() {
    if (window.__glimeSecureWrapped) return true;

    const original = window.openClient;
    if (typeof original !== 'function') return false;

    const wrapped = async function (id) {
      const seq = ++openSeq;
      await original(id);
      if (seq !== openSeq) return; // another client was opened meanwhile

      const clientId = getClientId();
      if (!clientId) return;

      try {
        const client = await getClient(clientId);
        if (!client || seq !== openSeq) return;
        renderProfile(client);
        renderAccount(client);
      } catch (e) {
        console.error('[GLIME secure client detail]', e);
      }
    };

    wrapped.__glimeSecureProfileAccount = true;
    wrapped.__glimeOriginal = original;
    window.openClient = wrapped;
    window.__glimeSecureWrapped = true;
    return true;
  }

  function boot() {
    if (wrapOpenClient()) return;

    // openClient is not defined yet: retry briefly, then stop.
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      if (wrapOpenClient() || attempts >= 50) clearInterval(timer);
    }, 300);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
