/* =========================================================
   GLIME — Follow-up Specialist (simple version)
   3 sections: Today · Templates (one-click Meta) · Delivery updates
   Uses existing tables/functions + followup-template-submit.
   ========================================================= */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://ufoulgbiqgjriwapuopc.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';
  var HANDOFF_FN = SUPABASE_URL + '/functions/v1/lead-followup-handoff-v2';
  var SUBMIT_FN = SUPABASE_URL + '/functions/v1/followup-template-submit';
  var SYNC_FN = SUPABASE_URL + '/functions/v1/whatsapp-template-sync';
  var db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  var S = {
    user: null, client: null, omni: false, settings: null, tab: 'today',
    leads: [], requests: [], connections: [], templates: [], presets: [],
    dlv: null, events: [], busy: {}, pollTimer: null, lastSync: 0
  };

  var EVENTS = [
    { id: 'shipped', key: 'delivery_shipped', label: 'Order shipped', hint: 'As soon as the courier picks it up' },
    { id: 'out_for_delivery', key: 'delivery_out_for_delivery', label: 'Out for delivery', hint: 'When the parcel is out for delivery' },
    { id: 'delivered', key: 'delivery_delivered', label: 'Delivered', hint: 'When delivery is completed' },
    { id: 'delivery_failed', key: 'delivery_delivery_failed', label: 'Delivery failed', hint: 'Asks the customer to reply "Deliver tomorrow" or "Change address"' },
    { id: 'rto', key: 'delivery_rto', label: 'Order returning', hint: 'On RTO / return to origin' }
  ];
  var EV_LABEL = { shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delivery_failed: 'Delivery failed', rto: 'Returning' };
  var DONE = ['won', 'converted', 'customer', 'closed_won', 'completed', 'paid', 'lost', 'closed_lost', 'not_interested', 'dead', 'junk', 'spam'];

  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); }
  function lc(v) { return String(v == null ? '' : v).toLowerCase().trim().replace(/[\s-]+/g, '_'); }
  function ts(v) { var t = v ? new Date(v).getTime() : NaN; return isNaN(t) ? 0 : t; }
  function icon(id) { return '<svg class="ni"><use href="#' + id + '"/></svg>'; }
  function cid() { var c = S.client || {}; return c.client_id || c.id || null; }
  function ago(t) {
    if (!t) return '—';
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60); if (h < 24) return h + ' hr ago';
    var d = Math.round(h / 24); return d + (d === 1 ? ' day ago' : ' days ago');
  }
  function toast(msg, type) {
    var box = $('toasts'); if (!box) return;
    var el = document.createElement('div'); el.className = 'toast ' + (type || 'info'); el.textContent = msg; box.appendChild(el);
    setTimeout(function () { el.remove(); }, 4200);
  }
  function pageMsg(html, kind) { var m = $('pageMsg'); m.className = 'page-msg' + (kind === 'error' ? ' error' : ''); m.innerHTML = html; m.hidden = false; }
  function openModal(title, html) { $('modalTitle').textContent = title; $('modalBody').innerHTML = html; $('modal').classList.remove('hidden'); }
  function closeModal() { $('modal').classList.add('hidden'); }

  /* ---------- API ---------- */
  async function token() {
    var s = await db.auth.getSession();
    if (!s.data || !s.data.session) throw new Error('Session expired. Please log in again.');
    return s.data.session.access_token;
  }
  async function callFn(url, payload) {
    var t = await token();
    var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t, apikey: SUPABASE_ANON_KEY }, body: JSON.stringify(payload) });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || data.ok === false || (data && data.error && !data.results)) {
      var e = new Error(data.error || data.message || 'Request failed.'); e.code = data.error_code || ''; e.data = data; throw e;
    }
    return data;
  }
  function friendly(e) {
    var c = e && e.code;
    if (c === 'WA_NOT_CONNECTED') return 'Connect WhatsApp first (Connectors page), then send templates to Meta.';
    if (c === 'OMNI_REQUIRED') return 'This feature is available on the Omni plan.';
    if (c === 'AUTH_REQUIRED') return 'Please log in again.';
    return (e && e.message) || 'Something went wrong. Please try again.';
  }
  function guard(fn) {
    return async function (ev) {
      try { await fn(ev); } catch (e) { console.error(e); toast(friendly(e), 'error'); }
    };
  }

  /* ---------- load ---------- */
  async function safe(q, label) {
    var r = await q; if (r.error) { console.warn('load', label, r.error); return []; } return r.data || [];
  }
  async function loadClient() {
    var uid = S.user.id, email = S.user.email || '';
    var r = await db.from('client_data').select('*').eq('auth_user_id', uid).maybeSingle();
    if (!r.data && email) r = await db.from('client_data').select('*').eq('email', email).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) throw new Error('Your client profile was not found.');
    S.client = r.data;
  }
  async function checkOmni() {
    var m = await db.from('modules').select('id').eq('slug', 'ai-connections').maybeSingle();
    if (!m.data) { S.omni = false; return; }
    var r = await db.from('client_modules').select('enabled,visible_to_client,status,expires_at').eq('client_id', cid()).eq('module_id', m.data.id).maybeSingle();
    var d = r.data;
    S.omni = !!(d && d.enabled && d.visible_to_client !== false && ['active', 'trial'].indexOf(lc(d.status)) > -1 && (!d.expires_at || ts(d.expires_at) > Date.now()));
  }
  async function loadSettings() {
    var r = await db.from('client_followup_settings').select('*').eq('client_id', cid()).maybeSingle();
    if (r.data) { S.settings = r.data; return; }
    var ins = await db.from('client_followup_settings').insert({ client_id: cid(), enabled: false, sending_mode: 'manual_approval' }).select().single();
    if (ins.error) throw ins.error; S.settings = ins.data;
  }
  async function loadData() {
    var id = cid();
    var res = await Promise.all([
      safe(db.from('leads').select('*').eq('client_id', id).order('created_at', { ascending: false }).limit(500), 'leads'),
      safe(db.from('client_action_requests').select('*').eq('client_id', id).eq('intent', 'lead_follow_up').order('created_at', { ascending: false }).limit(100), 'requests'),
      safe(db.from('client_channel_connections').select('*').eq('client_id', id), 'connections'),
      safe(db.from('client_followup_templates').select('*').eq('client_id', id).order('created_at', { ascending: true }).limit(300), 'templates'),
      safe(db.from('whatsapp_template_presets').select('*').eq('is_active', true).order('sort_order', { ascending: true }), 'presets'),
      safe(db.from('order_delivery_events').select('id,event,status,error,sent_at,created_at,order_id').eq('client_id', id).order('created_at', { ascending: false }).limit(20), 'events')
    ]);
    S.leads = res[0]; S.requests = res[1]; S.connections = res[2]; S.templates = res[3]; S.presets = res[4]; S.events = res[5];
    var d = await db.from('client_delivery_updates_settings').select('*').eq('client_id', id).maybeSingle();
    S.dlv = d.data || null;
  }

  /* ---------- helpers on data ---------- */
  function waConnected() { return S.connections.some(function (c) { return lc(c.channel) === 'whatsapp' && c.status === 'connected'; }); }
  function pendingDrafts() { return S.requests.filter(function (r) { return ['proposed', 'drafted'].indexOf(lc(r.status)) > -1; }); }
  function dueLeads() {
    var now = Date.now(), skip = {};
    pendingDrafts().forEach(function (r) { var p = r.action_payload || {}; skip[String(r.lead_id || p.lead_id || '')] = 1; });
    return S.leads.filter(function (l) {
      var st = lc(l.status || l.stage);
      if (DONE.indexOf(st) > -1 || skip[String(l.id)]) return false;
      var t = ts(l.next_follow_up_at); return t && t <= now + 12 * 3600000;
    }).sort(function (a, b) { return ts(a.next_follow_up_at) - ts(b.next_follow_up_at); }).slice(0, 30);
  }
  function leadChannel(l) {
    if (l.instagram_thread_id) return 'instagram';
    var s = lc(l.source || l.channel || '');
    if (s.indexOf('insta') > -1) return 'instagram';
    if (s.indexOf('whats') > -1 || l.whatsapp || l.phone) return 'whatsapp';
    return 'instagram';
  }
  function byId(id) { return S.leads.filter(function (l) { return String(l.id) === String(id); })[0] || null; }
  function reqPayload(r) { return r.action_payload || r.payload || {}; }
  function reqMsg(r) { var p = reqPayload(r); return p.message || p.body || p.text || ''; }
  function reqChannel(r) { return r.channel || r.target_channel || reqPayload(r).channel || 'instagram'; }
  function tplState(t) {
    var s = lc(t.status);
    if (s === 'approved') return { cls: 'ok', txt: '✔ Approved by Meta' };
    if (s === 'submitted') return { cls: 'wait', txt: '⏳ Under Meta review' };
    if (s === 'rejected') return { cls: 'bad', txt: '✖ Rejected' };
    if (s === 'paused') return { cls: 'bad', txt: '⏸ Paused' };
    return { cls: 'off', txt: 'Not sent yet' };
  }
  function approvedFor(key) { return S.templates.some(function (t) { return t.system_key === key && lc(t.status) === 'approved'; }); }

  /* ---------- render ---------- */
  function applyIdentity() {
    var c = S.client || {};
    var name = c.business_name || c.company_name || c.name || c.full_name || (S.user && S.user.email) || 'GLIME workspace';
    $('acctName').textContent = name; $('acctId').textContent = cid() ? String(cid()) : '';
    var l = String(name).charAt(0).toUpperCase(); $('acctAv').textContent = l; $('meAv').textContent = l;
  }
  function renderEngine() {
    var on = !!(S.settings && S.settings.enabled);
    $('engToggle').checked = on; var st = $('engState'); st.textContent = on ? 'On' : 'Off'; st.classList.toggle('on', on);
    var mode = (S.settings && S.settings.sending_mode) || 'manual_approval';
    var r = document.querySelector('input[name="sendingMode"][value="' + mode + '"]'); if (r) r.checked = true;
  }
  function renderKPIs() {
    var due = dueLeads().length, dr = pendingDrafts().length;
    $('kDue').textContent = due; $('kDraft').textContent = dr;
    $('kApproved').textContent = S.templates.filter(function (t) { return lc(t.status) === 'approved'; }).length;
    var n = $('tabTodayN'); n.textContent = due + dr; n.classList.toggle('hidden', !(due + dr));
  }
  function renderToday() {
    var dr = pendingDrafts();
    $('draftList').innerHTML = dr.length ? dr.map(function (r) {
      var l = byId(r.lead_id || reqPayload(r).lead_id); var name = (l && (l.name || l.full_name)) || 'Lead';
      return '<div class="row-card"><div class="row-top"><span class="av" style="--avbg:#2f6fed">' + esc(name.charAt(0).toUpperCase()) + '</span><div><b>' + esc(name) + '</b><small>' + esc(reqChannel(r)) + '</small></div></div>' +
        '<div class="draft">' + esc(reqMsg(r) || 'Message is being prepared…') + '</div>' +
        '<div class="row-acts"><button class="btn primary sm" data-act="send-draft" data-id="' + esc(r.id) + '" type="button">Send</button>' +
        '<button class="btn ghost sm" data-act="edit-draft" data-id="' + esc(r.id) + '" type="button">Edit</button>' +
        '<button class="btn ghost sm" data-act="del-draft" data-id="' + esc(r.id) + '" type="button">Delete</button></div></div>';
    }).join('') : '<div class="empty">No messages waiting for approval.</div>';

    var due = dueLeads();
    $('dueList').innerHTML = due.length ? due.map(function (l) {
      var name = l.name || l.full_name || 'Lead';
      return '<div class="row-card"><div class="row-top"><span class="av" style="--avbg:#a05bf0">' + esc(name.charAt(0).toUpperCase()) + '</span><div><b>' + esc(name) + '</b><small>' + esc(l.phone || l.whatsapp || '') + '</small></div>' +
        '<span class="tag today">' + (ts(l.next_follow_up_at) < Date.now() ? 'Due now' : 'Today') + '</span></div>' +
        '<div class="row-acts"><button class="btn mini" data-act="make-draft" data-id="' + esc(l.id) + '" type="button">Draft with AI</button>' +
        '<a class="btn ghost sm" href="leads.html">Open lead</a></div></div>';
    }).join('') : '<div class="empty">Nothing to follow up today. 🎉</div>';
  }

  function tplCard(t) {
    var st = tplState(t), s = lc(t.status), busy = !!S.busy[t.id];
    var acts = '';
    if (S.omni) {
      if (s === 'draft') acts = '<button class="btn primary sm" data-act="submit" data-id="' + t.id + '" type="button"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Sending…' : 'Send to Meta') + '</button>';
      else if (s === 'rejected' || s === 'paused') acts = '<button class="btn primary sm" data-act="submit" data-id="' + t.id + '" type="button"' + (busy ? ' disabled' : '') + '>Fix and resend</button>';
    }
    var isDlv = /^delivery_/.test(t.system_key || '');
    if (S.omni && s === 'approved' && !isDlv && ['utility', 'marketing'].indexOf(lc(t.category)) > -1) acts += '<a class="btn wa sm" href="settings.html#broadcast">Send as broadcast</a>';
    var hasPhoto = !!(t.header && lc(t.header.type) === 'image');
    return '<div class="tcard"><div class="tcard-top"><b>' + esc(t.name) + '</b>' + (hasPhoto ? '<span class="chip off">📷 Photo</span>' : '') + '<span class="chip ' + st.cls + '">' + st.txt + '</span></div>' +
      (t.header && lc(t.header.type) === 'text' && t.header.text ? '<p><b>' + esc(t.header.text) + '</b></p>' : '') +
      '<p>' + esc(t.body || '') + '</p>' +
      (s === 'rejected' && t.rejection_reason ? '<div class="why">Reason: ' + esc(t.rejection_reason) + '</div>' : '') +
      (t.meta_submit_error && s === 'draft' ? '<div class="why">' + esc(t.meta_submit_error) + '</div>' : '') +
      '<div class="meta">' + esc((t.category || '').toUpperCase()) + ' · ' + esc(t.language || '') + (t.last_synced_at ? ' · Checked ' + ago(ts(t.last_synced_at)) : '') + '</div>' +
      (acts ? '<div class="row-acts">' + acts + '</div>' : '') + '</div>';
  }
  function renderTemplates() {
    var note = $('tplNote'), top = $('tplTopActs');
    if (!S.omni) {
      note.innerHTML = 'Sending templates to Meta and automatic status tracking are available on the <b>Omni plan</b>.';
      top.innerHTML = '<a class="btn primary" href="billing.html">View Omni plan</a>';
    } else if (!waConnected()) {
      note.innerHTML = '<div class="hero-note">Connect WhatsApp first, then you can send templates to Meta.</div>';
      top.innerHTML = '<a class="btn primary" href="ai-connections.html">Connect WhatsApp</a>';
    } else {
      var drafts = S.templates.filter(function (t) { return lc(t.status) === 'draft'; }).length;
      var sub = S.templates.filter(function (t) { return lc(t.status) === 'submitted'; }).length;
      note.innerHTML = 'After you send a template to Meta, its status updates <b>automatically</b> (usually a few minutes to 24 hours).' + (sub ? ' <b>' + sub + '</b> currently under Meta review.' : '');
      top.innerHTML = '<button class="btn wa" data-act="new-template" type="button">+ Create your own template</button>' +
        (drafts ? '<button class="btn primary" data-act="submit-all" type="button">Send all ' + drafts + ' to Meta</button>' : '') +
        '<button class="btn ghost" data-act="refresh" type="button">' + icon('i-refresh') + ' Check status</button>';
    }
    var dl = S.templates.filter(function (t) { return /^delivery_/.test(t.system_key || ''); });
    var fu = S.templates.filter(function (t) { return !/^delivery_/.test(t.system_key || ''); });
    var h = '';
    if (fu.length) h += '<div class="grp-h">Follow-up and broadcast templates</div>' + fu.map(tplCard).join('');
    if (dl.length) h += '<div class="grp-h">Delivery templates (created automatically)</div>' + dl.map(tplCard).join('');
    if (!h) h = '<div class="empty">No templates yet. Create your own or add a ready-made one below.</div>';
    $('tplGroups').innerHTML = h;

    var have = {}; S.templates.forEach(function (t) { if (t.preset_key) have[t.preset_key] = 1; });
    var list = S.presets.filter(function (p) { return !p.system_key && !have[p.key]; });
    $('presetList').innerHTML = list.length ? list.map(function (p) {
      return '<div class="tcard"><div class="tcard-top"><b>' + esc(p.name) + '</b><span class="chip off">' + esc((p.category || '').toUpperCase()) + ' · ' + esc(p.language || '') + '</span></div>' +
        '<p>' + esc(p.body_text || '') + '</p>' +
        '<div class="row-acts"><button class="btn mini" data-act="add-preset" data-key="' + esc(p.key) + '" type="button"' + (S.omni ? '' : ' disabled') + '>Add and send to Meta</button></div></div>';
    }).join('') : '<div class="empty">All ready-made templates have been added.</div>';
  }

  function renderDelivery() {
    var body = $('dlvBody');
    if (!S.omni) {
      body.innerHTML = '<div class="dlv-hero"><p>Send every Shiprocket delivery change to your customer on WhatsApp automatically. Available on the <b>Omni plan</b>.</p><a class="btn primary" href="billing.html">View Omni plan</a></div>';
    } else if (!S.dlv) {
      body.innerHTML = '<div class="dlv-hero"><p>Turning this on creates 5 delivery templates (English and Hindi) and sends them to Meta automatically. Customers start receiving messages as soon as Meta approves them.</p>' +
        '<button class="btn primary" data-act="setup-delivery" type="button">Turn on delivery updates</button></div>';
    } else {
      var d = S.dlv, ev = d.events || {};
      body.innerHTML =
        '<div class="tog-row"><div><b>Send delivery messages</b><small>Nothing is sent while this is off</small></div><label class="switch"><input type="checkbox" id="dlvOn"' + (d.enabled !== false ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="lang-seg" id="dlvLang"><button type="button" data-lang="en" class="' + (d.language !== 'hi' ? 'on' : '') + '">English</button><button type="button" data-lang="hi" class="' + (d.language === 'hi' ? 'on' : '') + '">Hindi (हिंदी)</button></div>' +
        '<small class="muted">Customers receive messages in this language (when that template is approved).</small>' +
        '<div class="ev-list">' + EVENTS.map(function (e) {
          var ok = approvedFor(e.key), sub = S.templates.some(function (t) { return t.system_key === e.key && lc(t.status) === 'submitted'; });
          return '<div class="ev-row"><div class="ev-ic">' + icon('i-truck') + '</div><div><b>' + e.label + '</b><small>' + e.hint + ' · <span class="chip ' + (ok ? 'ok' : sub ? 'wait' : 'off') + '">' + (ok ? 'Approved' : sub ? 'Under review' : 'Preparing') + '</span></small></div>' +
            '<label class="switch"><input type="checkbox" data-ev="' + e.id + '"' + (ev[e.id] !== false ? ' checked' : '') + '><span class="slider"></span></label></div>';
        }).join('') + '</div>' +
        '<small class="muted">Meta charges for every template message; it is deducted from your GLIME wallet. The Shiprocket Cargo connector must be connected.</small>';
    }
    $('dlvEvents').innerHTML = S.events.length ? S.events.map(function (e) {
      var cls = e.status === 'sent' ? 'ok' : e.status === 'failed' ? 'bad' : e.status === 'skipped' ? 'off' : 'wait';
      var txt = { sent: 'Sent', failed: 'Failed', skipped: 'Skipped', pending: 'Queued', sending: 'Sending' }[e.status] || e.status;
      return '<div class="ev-row"><div class="ev-ic">' + icon('i-send') + '</div><div><b>' + esc(EV_LABEL[e.event] || e.event) + '</b><small>' + ago(ts(e.sent_at || e.created_at)) + (e.error ? ' · ' + esc(String(e.error).slice(0, 80)) : '') + '</small></div><span class="chip ' + cls + '">' + txt + '</span></div>';
    }).join('') : '<div class="empty">No delivery messages sent yet.</div>';
  }

  function renderAll() { renderEngine(); renderKPIs(); renderToday(); renderTemplates(); renderDelivery(); schedulePoll(); }
  function setTab(t) {
    S.tab = t;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { var on = b.getAttribute('data-tab') === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    ['today', 'templates', 'delivery'].forEach(function (k) { $('pane-' + k).classList.toggle('hidden', k !== t); });
  }

  /* ---------- actions ---------- */
  async function reload() { await Promise.all([loadData(), loadSettings()]); renderAll(); }
  async function persistSettings(patch) {
    var r = await db.from('client_followup_settings').update(Object.assign({}, patch, { updated_at: new Date().toISOString() })).eq('client_id', cid()).select().single();
    if (r.error) throw r.error; S.settings = r.data;
  }
  function summarize(r, okMsg) {
    var res = (r && r.results) || [], bad = res.filter(function (x) { return !x.ok; });
    if (bad.length) toast(bad.length + ' template(s) could not be sent: ' + (bad[0].error || ''), 'error'); else toast(okMsg, 'success');
  }
  async function submitOne(id) {
    S.busy[id] = 1; renderTemplates();
    try { var r = await callFn(SUBMIT_FN, { action: 'submit', template_id: id }); summarize(r, 'Sent to Meta. The status will update automatically.'); }
    finally { delete S.busy[id]; await reload(); }
  }
  async function submitAll() {
    var r = await callFn(SUBMIT_FN, { action: 'submit_all' }); summarize(r, 'All templates sent to Meta.'); await reload();
  }
  async function addPreset(key) {
    var r = await callFn(SUBMIT_FN, { action: 'add_preset', preset_key: key }); summarize(r, 'Template added and sent to Meta.'); await reload();
  }
  async function setupDelivery() {
    await callFn(SUBMIT_FN, { action: 'setup_delivery' });
    toast('Delivery updates are on. Sending templates to Meta…', 'success');
    await reload();
    callFn(SUBMIT_FN, { action: 'submit_all' }).then(reload).catch(function () { /* auto-submit cron will retry */ });
  }
  async function refreshStatus(silent) {
    if (Date.now() - S.lastSync < 61000) { if (!silent) toast('Status was just checked. Try again in a minute.', 'info'); return; }
    S.lastSync = Date.now();
    try { await callFn(SYNC_FN, {}); } catch (e) { if (!silent) throw e; }
    var prev = S.templates.map(function (t) { return t.id + t.status; }).join();
    await loadData(); renderAll();
    if (!silent) toast('Status updated.', 'success');
    else if (prev !== S.templates.map(function (t) { return t.id + t.status; }).join()) toast("A template's Meta status has changed.", 'success');
  }
  function schedulePoll() {
    clearInterval(S.pollTimer); S.pollTimer = null;
    var waiting = S.omni && S.templates.some(function (t) { return lc(t.status) === 'submitted'; });
    if (waiting) S.pollTimer = setInterval(function () { if (!document.hidden) refreshStatus(true); }, 90000);
  }

  async function makeDraft(id) {
    if (!S.settings || !S.settings.enabled) throw new Error('Turn on AI Follow-up above first.');
    var l = byId(id); if (!l) throw new Error('Lead not found.');
    await callFn(HANDOFF_FN, { action: 'create_draft', lead_id: id, channel: leadChannel(l) });
    await reload(); toast('Message is ready. Review and send.', 'success');
  }
  async function sendDraft(id) {
    if (!window.confirm('Send this message now?')) return;
    await callFn(HANDOFF_FN, { action: 'approve_and_send', request_id: id }); await reload(); toast('Message sent.', 'success');
  }
  async function delDraft(id) {
    if (!window.confirm('Delete this draft?')) return;
    await callFn(HANDOFF_FN, { action: 'delete_draft', request_id: id }); await reload(); toast('Draft deleted.', 'success');
  }
  function editDraft(id) {
    var r = S.requests.filter(function (x) { return String(x.id) === String(id); })[0]; if (!r) return;
    openModal('Edit message', '<input type="hidden" id="draftId" value="' + esc(id) + '"><label class="fl" for="draftMsg">Message</label><textarea id="draftMsg" rows="7" maxlength="2000">' + esc(reqMsg(r)) + '</textarea>' +
      '<div class="modal-acts"><button class="btn ghost" data-act="close-modal" type="button">Cancel</button><button class="btn primary" data-act="save-draft" type="button">Save</button></div>');
  }
  async function saveDraft() {
    var id = $('draftId').value, msg = $('draftMsg').value.trim(); if (!msg) throw new Error('Message cannot be empty.');
    await callFn(HANDOFF_FN, { action: 'save_draft', request_id: id, message: msg }); closeModal(); await reload(); toast('Draft saved.', 'success');
  }
  async function saveDlv(patch) {
    var r = await db.from('client_delivery_updates_settings').update(Object.assign({}, patch, { updated_at: new Date().toISOString() })).eq('client_id', cid()).select().single();
    if (r.error) throw r.error; S.dlv = r.data; renderDelivery();
  }

  /* ---------- create your own template ---------- */
  var FIELDS = [['name', 'Customer name'], ['city_area', 'City / area'], ['interest', 'Interest'], ['product_service', 'Product / service']];
  var TF = { photo: null, vars: {} };
  function varsOf(txt) { var o = {}, m, re = /\{\{(\d+)\}\}/g; while ((m = re.exec(txt || ''))) o[+m[1]] = 1; return Object.keys(o).map(Number).sort(function (a, b) { return a - b; }); }
  function newTemplate() {
    TF = { photo: null, vars: {} };
    openModal('Create your own template',
      '<p class="muted" style="margin:0 0 10px">Write it once, Meta approves it, then use it for follow-ups or send it as a <b>Broadcast</b> (for example a Diwali offer with a photo).</p>' +
      '<label class="fl" for="tfName">Template name</label><input class="tf" id="tfName" maxlength="60" placeholder="diwali offer 2026"><small class="muted" id="tfSlug"></small>' +
      '<div class="tf-two"><div><label class="fl" for="tfLang">Language</label><select class="tf" id="tfLang"><option value="en">English</option><option value="hi">Hindi</option></select></div>' +
      '<div><label class="fl" for="tfCat">Type</label><select class="tf" id="tfCat"><option value="marketing">Marketing (offers, promotions)</option><option value="utility">Utility (updates about an order or booking)</option></select></div></div>' +
      '<label class="fl" for="tfHead">Top of the message</label><select class="tf" id="tfHead"><option value="none">Nothing</option><option value="image">Photo (for example your offer poster)</option><option value="text">Short title</option></select>' +
      '<div id="tfHeadText" hidden><input class="tf" id="tfHeadTxt" maxlength="60" placeholder="Festival offer"></div>' +
      '<div id="tfHeadPhoto" hidden><input class="tf" id="tfFile" type="file" accept="image/jpeg,image/png"><small class="muted">Optional sample photo for Meta (JPG or PNG, up to 5 MB). You choose the real photo each time you send a broadcast.</small></div>' +
      '<label class="fl" for="tfBody">Message</label><textarea class="tf" id="tfBody" rows="6" maxlength="1024" placeholder="Hi {{1}}, our Diwali sale is live! Get 20% off on all orders this week."></textarea>' +
      '<div class="row-acts"><button class="btn ghost sm" data-act="tpl-add-var" type="button">+ Add customer detail</button><small class="muted">Do not start or end the message with a detail.</small></div>' +
      '<div id="tfVars"></div>' +
      '<label class="fl" for="tfFoot">Footer (optional)</label><input class="tf" id="tfFoot" maxlength="60" placeholder="Reply STOP to opt out">' +
      '<label class="fl" for="tfBtn">Button (optional)</label><select class="tf" id="tfBtn"><option value="none">No button</option><option value="url">Open a website</option><option value="quick_reply">Quick reply</option></select>' +
      '<div id="tfBtnBox" hidden><input class="tf" id="tfBtnText" maxlength="25" placeholder="Button text, e.g. Shop now"><input class="tf" id="tfBtnVal" placeholder="https://yourshop.com" hidden></div>' +
      '<div class="modal-acts"><button class="btn ghost" data-act="close-modal" type="button">Cancel</button><button class="btn wa" data-act="tpl-create" type="button" id="tfSave">Save and send to Meta</button></div>');
  }
  function renderVars() {
    var vs = varsOf($('tfBody').value);
    $('tfVars').innerHTML = vs.length ? vs.map(function (n) {
      var cur = TF.vars[n] || { f: 'name', s: '' };
      return '<div class="tf-var"><b>{{' + n + '}}</b><select class="tf" data-vf="' + n + '">' + FIELDS.map(function (f) { return '<option value="' + f[0] + '"' + (cur.f === f[0] ? ' selected' : '') + '>' + f[1] + '</option>'; }).join('') + '</select>' +
        '<input class="tf" data-vs="' + n + '" maxlength="60" placeholder="Example for Meta, e.g. Rahul" value="' + esc(cur.s) + '"></div>';
    }).join('') : '';
  }
  function addVar() {
    var ta = $('tfBody'), n = (varsOf(ta.value).pop() || 0) + 1, at = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
    ta.value = ta.value.slice(0, at) + '{{' + n + '}}' + ta.value.slice(at); ta.focus(); renderVars();
  }
  async function createTemplate() {
    var name = $('tfName').value.trim(), body = $('tfBody').value.trim();
    if (!name) throw new Error('Give the template a name.');
    if (!body) throw new Error('Write the message.');
    var vs = varsOf(body), map = [], samples = [];
    vs.forEach(function (n) { var v = TF.vars[n] || { f: 'name', s: '' }; if (!v.s.trim()) throw new Error('Add an example for {{' + n + '}}.'); map.push(v.f); samples.push(v.s.trim()); });
    var ht = $('tfHead').value, header = { type: ht, text: ht === 'text' ? $('tfHeadTxt').value.trim() : '' };
    var bt = $('tfBtn').value, buttons = [];
    if (bt !== 'none') {
      var txt = $('tfBtnText').value.trim(); if (!txt) throw new Error('Add the button text.');
      buttons.push({ type: bt === 'url' ? 'url' : 'quick_reply', text: txt, value: bt === 'url' ? $('tfBtnVal').value.trim() : '' });
    }
    var save = $('tfSave'); save.disabled = true; save.textContent = 'Sending…';
    try {
      if (ht === 'image' && TF.photo) {
        var f = TF.photo, ext = f.type === 'image/png' ? 'png' : 'jpg', path = cid() + '/templates/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        var up = await db.storage.from('client-assets').upload(path, f, { contentType: f.type, upsert: false });
        if (up.error) throw new Error(up.error.message || 'Could not upload the photo.');
        header.sample_path = path;
      }
      var r = await callFn(SUBMIT_FN, { action: 'create', template: { name: name, language: $('tfLang').value, category: $('tfCat').value, header: header, body: body, footer: $('tfFoot').value.trim(), buttons: buttons, samples: samples, var_map: map } });
      closeModal(); summarize(r, 'Template sent to Meta. Its status will update automatically.'); await reload();
    } catch (e) {
      save.disabled = false; save.textContent = 'Save and send to Meta';
      if (e && e.data && e.data.results) { closeModal(); toast(friendly(e), 'error'); await reload(); return; }
      throw e;
    }
  }
  function bindForm() {
    document.addEventListener('input', function (e) {
      var t = e.target; if (!t || !$('tfBody')) return;
      if (t.id === 'tfName') $('tfSlug').textContent = t.value.trim() ? 'Saved as: ' + t.value.toLowerCase().trim().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') : '';
      if (t.id === 'tfBody') renderVars();
      if (t.getAttribute && t.getAttribute('data-vs')) { var n = t.getAttribute('data-vs'); TF.vars[n] = TF.vars[n] || { f: 'name', s: '' }; TF.vars[n].s = t.value; }
    });
    document.addEventListener('change', function (e) {
      var t = e.target; if (!t || !$('tfBody')) return;
      if (t.id === 'tfHead') { $('tfHeadText').hidden = t.value !== 'text'; $('tfHeadPhoto').hidden = t.value !== 'image'; }
      if (t.id === 'tfBtn') { $('tfBtnBox').hidden = t.value === 'none'; $('tfBtnVal').hidden = t.value !== 'url'; }
      if (t.id === 'tfFile') {
        var f = t.files && t.files[0];
        if (f && (['image/jpeg', 'image/png'].indexOf(f.type) < 0 || f.size > 5 * 1024 * 1024)) { toast('Choose a JPG or PNG photo up to 5 MB.', 'error'); t.value = ''; TF.photo = null; return; }
        TF.photo = f || null;
      }
      if (t.getAttribute && t.getAttribute('data-vf')) { var n = t.getAttribute('data-vf'); TF.vars[n] = TF.vars[n] || { f: 'name', s: '' }; TF.vars[n].f = t.value; }
    });
  }

  /* ---------- events ---------- */
  function bind() {
    bindForm();
    function menu(on) { document.body.classList.toggle('menu-open', on); }
    $('burger').addEventListener('click', function () { menu(true); });
    $('sbClose').addEventListener('click', function () { menu(false); });
    $('scrim').addEventListener('click', function () { menu(false); });
    $('modalClose').addEventListener('click', closeModal);
    $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(); });
    $('meBtn').addEventListener('click', function () { location.href = 'settings.html'; });
    $('logoutBtn').addEventListener('click', function () {
      var done = function () { try { localStorage.removeItem('glime_client_email'); } catch (e) { /* ignore */ } location.replace('login.html'); };
      Promise.resolve(db.auth.signOut({ scope: 'local' })).then(done, done);
    });
    $('tabs').addEventListener('click', function (e) { var b = e.target.closest('.tab'); if (b) setTab(b.getAttribute('data-tab')); });
    $('engToggle').addEventListener('change', guard(async function () {
      var want = $('engToggle').checked;
      try { await persistSettings({ enabled: want }); renderEngine(); toast(want ? 'AI Follow-up is on.' : 'AI Follow-up is off.', 'success'); }
      catch (e) { $('engToggle').checked = !want; throw e; }
    }));
    Array.prototype.forEach.call(document.querySelectorAll('input[name="sendingMode"]'), function (r) {
      r.addEventListener('change', guard(async function () { await persistSettings({ sending_mode: r.value }); toast('Saved.', 'success'); }));
    });
    document.addEventListener('click', guard(async function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var a = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (a === 'close-modal') return closeModal();
      if (a === 'save-draft') return saveDraft();
      if (a === 'send-draft') return sendDraft(id);
      if (a === 'edit-draft') return editDraft(id);
      if (a === 'del-draft') return delDraft(id);
      if (a === 'make-draft') { b.disabled = true; try { await makeDraft(id); } finally { b.disabled = false; } return; }
      if (a === 'submit') return submitOne(id);
      if (a === 'submit-all') { b.disabled = true; try { await submitAll(); } finally { b.disabled = false; } return; }
      if (a === 'add-preset') { b.disabled = true; try { await addPreset(b.getAttribute('data-key')); } finally { b.disabled = false; } return; }
      if (a === 'new-template') return newTemplate();
      if (a === 'tpl-add-var') return addVar();
      if (a === 'tpl-create') return createTemplate();
      if (a === 'refresh') return refreshStatus(false);
      if (a === 'setup-delivery') { b.disabled = true; try { await setupDelivery(); } finally { b.disabled = false; } return; }
    }));
    $('dlvBody').addEventListener('change', guard(async function (e) {
      var t = e.target;
      if (t.id === 'dlvOn') return saveDlv({ enabled: t.checked });
      if (t.getAttribute('data-ev')) { var ev = Object.assign({}, (S.dlv && S.dlv.events) || {}); ev[t.getAttribute('data-ev')] = t.checked; return saveDlv({ events: ev }); }
    }));
    $('dlvBody').addEventListener('click', guard(async function (e) {
      var b = e.target.closest('#dlvLang button'); if (b) await saveDlv({ language: b.getAttribute('data-lang') });
    }));
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeModal(); menu(false); } });
  }

  async function init() {
    bind();
    try {
      var s = await db.auth.getSession();
      if (s.error) throw s.error;
      if (!s.data || !s.data.session) { pageMsg('<strong>Login required.</strong> <a href="login.html">Login</a>', 'error'); return; }
      S.user = s.data.session.user;
      await loadClient(); applyIdentity();
      await Promise.all([checkOmni(), loadSettings()]);
      await loadData();
      renderAll(); setTab('today');
      if (S.omni && S.templates.some(function (t) { return ['submitted', 'approved'].indexOf(lc(t.status)) > -1; })) refreshStatus(true);
    } catch (e) {
      console.error(e); pageMsg('Could not load the page: ' + esc(e.message || e), 'error');
    } finally {
      var b = $('boot'); if (b) b.remove();
    }
  }
  window.showToast = toast;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
