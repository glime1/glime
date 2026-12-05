/* =========================================================
   GLIME — Follow-up Specialist (simple version)
   3 sections: आज का काम · टेम्पलेट (एक क्लिक में Meta) · डिलीवरी अपडेट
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
    { id: 'shipped', key: 'delivery_shipped', label: 'ऑर्डर शिप हुआ', hint: 'Shiprocket से पिकअप होते ही' },
    { id: 'out_for_delivery', key: 'delivery_out_for_delivery', label: 'आज डिलीवरी होगी', hint: 'Out for delivery पर' },
    { id: 'delivered', key: 'delivery_delivered', label: 'डिलीवर हो गया', hint: 'डिलीवरी पूरी होने पर' },
    { id: 'delivery_failed', key: 'delivery_delivery_failed', label: 'डिलीवरी नहीं हो पाई', hint: 'ग्राहक से "कल भेजें / पता बदलें" का जवाब माँगता है' },
    { id: 'rto', key: 'delivery_rto', label: 'ऑर्डर वापस आ रहा है', hint: 'RTO / रिटर्न पर' }
  ];
  var EV_LABEL = { shipped: 'शिप हुआ', out_for_delivery: 'आज डिलीवरी', delivered: 'डिलीवर', delivery_failed: 'डिलीवरी फेल', rto: 'वापस आ रहा' };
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
    if (m < 1) return 'अभी';
    if (m < 60) return m + ' मिनट पहले';
    var h = Math.round(m / 60); if (h < 24) return h + ' घंटे पहले';
    return Math.round(h / 24) + ' दिन पहले';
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
    if (!s.data || !s.data.session) throw new Error('सेशन खत्म हो गया है। कृपया दोबारा लॉगिन करें।');
    return s.data.session.access_token;
  }
  async function callFn(url, payload) {
    var t = await token();
    var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t, apikey: SUPABASE_ANON_KEY }, body: JSON.stringify(payload) });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || data.ok === false || (data && data.error && !data.results)) {
      var e = new Error(data.error || data.message || 'अनुरोध पूरा नहीं हुआ।'); e.code = data.error_code || ''; e.data = data; throw e;
    }
    return data;
  }
  function friendly(e) {
    var c = e && e.code;
    if (c === 'WA_NOT_CONNECTED') return 'पहले WhatsApp जोड़ें (Connectors पेज से), फिर टेम्पलेट Meta को भेजें।';
    if (c === 'OMNI_REQUIRED') return 'यह सुविधा Omni प्लान में मिलती है।';
    if (c === 'AUTH_REQUIRED') return 'कृपया दोबारा लॉगिन करें।';
    return (e && e.message) || 'कुछ गड़बड़ हुई, दोबारा कोशिश करें।';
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
    if (!r.data) throw new Error('आपकी क्लाइंट प्रोफ़ाइल नहीं मिली।');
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
    if (s === 'approved') return { cls: 'ok', txt: '✔ Meta से पास' };
    if (s === 'submitted') return { cls: 'wait', txt: '⏳ Meta देख रहा है' };
    if (s === 'rejected') return { cls: 'bad', txt: '✖ रिजेक्ट' };
    if (s === 'paused') return { cls: 'bad', txt: '⏸ रुका हुआ' };
    return { cls: 'off', txt: 'भेजना बाकी' };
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
    $('engToggle').checked = on; var st = $('engState'); st.textContent = on ? 'चालू' : 'बंद'; st.classList.toggle('on', on);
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
      var l = byId(r.lead_id || reqPayload(r).lead_id); var name = (l && (l.name || l.full_name)) || 'लीड';
      return '<div class="row-card"><div class="row-top"><span class="av" style="--avbg:#2f6fed">' + esc(name.charAt(0).toUpperCase()) + '</span><div><b>' + esc(name) + '</b><small>' + esc(reqChannel(r)) + '</small></div></div>' +
        '<div class="draft">' + esc(reqMsg(r) || 'मैसेज तैयार हो रहा है…') + '</div>' +
        '<div class="row-acts"><button class="btn primary sm" data-act="send-draft" data-id="' + esc(r.id) + '" type="button">भेजें</button>' +
        '<button class="btn ghost sm" data-act="edit-draft" data-id="' + esc(r.id) + '" type="button">बदलें</button>' +
        '<button class="btn ghost sm" data-act="del-draft" data-id="' + esc(r.id) + '" type="button">हटाएँ</button></div></div>';
    }).join('') : '<div class="empty">कोई मैसेज approval के लिए नहीं है।</div>';

    var due = dueLeads();
    $('dueList').innerHTML = due.length ? due.map(function (l) {
      var name = l.name || l.full_name || 'लीड';
      return '<div class="row-card"><div class="row-top"><span class="av" style="--avbg:#a05bf0">' + esc(name.charAt(0).toUpperCase()) + '</span><div><b>' + esc(name) + '</b><small>' + esc(l.phone || l.whatsapp || '') + '</small></div>' +
        '<span class="tag today">' + (ts(l.next_follow_up_at) < Date.now() ? 'समय हो गया' : 'आज') + '</span></div>' +
        '<div class="row-acts"><button class="btn mini" data-act="make-draft" data-id="' + esc(l.id) + '" type="button">AI से मैसेज बनाएँ</button>' +
        '<a class="btn ghost sm" href="leads.html">लीड खोलें</a></div></div>';
    }).join('') : '<div class="empty">आज कोई फॉलो-अप बाकी नहीं। 🎉</div>';
  }

  function tplCard(t) {
    var st = tplState(t), s = lc(t.status), busy = !!S.busy[t.id];
    var acts = '';
    if (S.omni) {
      if (s === 'draft') acts = '<button class="btn primary sm" data-act="submit" data-id="' + t.id + '" type="button"' + (busy ? ' disabled' : '') + '>' + (busy ? 'भेज रहे हैं…' : 'Meta को भेजें') + '</button>';
      else if (s === 'rejected' || s === 'paused') acts = '<button class="btn primary sm" data-act="submit" data-id="' + t.id + '" type="button"' + (busy ? ' disabled' : '') + '>ठीक करके दोबारा भेजें</button>';
    }
    return '<div class="tcard"><div class="tcard-top"><b>' + esc(t.name) + '</b><span class="chip ' + st.cls + '">' + st.txt + '</span></div>' +
      '<p>' + esc(t.body || '') + '</p>' +
      (s === 'rejected' && t.rejection_reason ? '<div class="why">कारण: ' + esc(t.rejection_reason) + '</div>' : '') +
      (t.meta_submit_error && s === 'draft' ? '<div class="why">' + esc(t.meta_submit_error) + '</div>' : '') +
      '<div class="meta">' + esc((t.category || '').toUpperCase()) + ' · ' + esc(t.language || '') + (t.last_synced_at ? ' · जाँचा: ' + ago(ts(t.last_synced_at)) : '') + '</div>' +
      (acts ? '<div class="row-acts">' + acts + '</div>' : '') + '</div>';
  }
  function renderTemplates() {
    var note = $('tplNote'), top = $('tplTopActs');
    if (!S.omni) {
      note.innerHTML = 'टेम्पलेट Meta को भेजना और अपने आप स्टेटस देखना <b>Omni प्लान</b> में मिलता है।';
      top.innerHTML = '<a class="btn primary" href="billing.html">Omni प्लान देखें</a>';
    } else if (!waConnected()) {
      note.innerHTML = '<div class="hero-note">पहले WhatsApp जोड़ें, फिर टेम्पलेट Meta को भेजे जा सकेंगे।</div>';
      top.innerHTML = '<a class="btn primary" href="ai-connections.html">WhatsApp जोड़ें</a>';
    } else {
      var drafts = S.templates.filter(function (t) { return lc(t.status) === 'draft'; }).length;
      var sub = S.templates.filter(function (t) { return lc(t.status) === 'submitted'; }).length;
      note.innerHTML = 'टेम्पलेट Meta को भेजने के बाद स्टेटस <b>अपने आप</b> अपडेट होता रहता है (आमतौर पर कुछ मिनट से 24 घंटे)।' + (sub ? ' अभी <b>' + sub + '</b> Meta के पास जाँच में हैं।' : '');
      top.innerHTML = (drafts ? '<button class="btn primary" data-act="submit-all" type="button">सभी ' + drafts + ' Meta को भेजें</button>' : '') +
        '<button class="btn ghost" data-act="refresh" type="button">' + icon('i-refresh') + ' स्टेटस देखें</button>';
    }
    var dl = S.templates.filter(function (t) { return /^delivery_/.test(t.system_key || ''); });
    var fu = S.templates.filter(function (t) { return !/^delivery_/.test(t.system_key || ''); });
    var h = '';
    if (fu.length) h += '<div class="grp-h">फॉलो-अप टेम्पलेट</div>' + fu.map(tplCard).join('');
    if (dl.length) h += '<div class="grp-h">डिलीवरी टेम्पलेट (अपने आप बने)</div>' + dl.map(tplCard).join('');
    if (!h) h = '<div class="empty">अभी कोई टेम्पलेट नहीं। नीचे से तैयार टेम्पलेट जोड़ें।</div>';
    $('tplGroups').innerHTML = h;

    var have = {}; S.templates.forEach(function (t) { if (t.preset_key) have[t.preset_key] = 1; });
    var list = S.presets.filter(function (p) { return !p.system_key && !have[p.key]; });
    $('presetList').innerHTML = list.length ? list.map(function (p) {
      return '<div class="tcard"><div class="tcard-top"><b>' + esc(p.name) + '</b><span class="chip off">' + esc((p.category || '').toUpperCase()) + ' · ' + esc(p.language || '') + '</span></div>' +
        '<p>' + esc(p.body_text || '') + '</p>' +
        '<div class="row-acts"><button class="btn mini" data-act="add-preset" data-key="' + esc(p.key) + '" type="button"' + (S.omni ? '' : ' disabled') + '>जोड़ें और Meta को भेजें</button></div></div>';
    }).join('') : '<div class="empty">सभी तैयार टेम्पलेट जोड़े जा चुके हैं।</div>';
  }

  function renderDelivery() {
    var body = $('dlvBody');
    if (!S.omni) {
      body.innerHTML = '<div class="dlv-hero"><p>Shiprocket से डिलीवरी का हर बदलाव ग्राहक को WhatsApp पर अपने आप पहुँचाएँ। यह <b>Omni प्लान</b> में मिलता है।</p><a class="btn primary" href="billing.html">Omni प्लान देखें</a></div>';
    } else if (!S.dlv) {
      body.innerHTML = '<div class="dlv-hero"><p>चालू करते ही 5 डिलीवरी टेम्पलेट (हिंदी + English) बन जाएँगे और अपने आप Meta को भेज दिए जाएँगे। मंज़ूरी मिलते ही ग्राहकों को मैसेज जाने लगेंगे।</p>' +
        '<button class="btn primary" data-act="setup-delivery" type="button">डिलीवरी अपडेट चालू करें</button></div>';
    } else {
      var d = S.dlv, ev = d.events || {};
      body.innerHTML =
        '<div class="tog-row"><div><b>डिलीवरी मैसेज भेजें</b><small>बंद करने पर कोई मैसेज नहीं जाएगा</small></div><label class="switch"><input type="checkbox" id="dlvOn"' + (d.enabled !== false ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="lang-seg" id="dlvLang"><button type="button" data-lang="hi" class="' + (d.language === 'hi' ? 'on' : '') + '">हिंदी</button><button type="button" data-lang="en" class="' + (d.language !== 'hi' ? 'on' : '') + '">English</button></div>' +
        '<small class="muted">ग्राहक को इस भाषा में मैसेज जाएगा (अगर वह टेम्पलेट पास हो चुका हो)</small>' +
        '<div class="ev-list">' + EVENTS.map(function (e) {
          var ok = approvedFor(e.key), sub = S.templates.some(function (t) { return t.system_key === e.key && lc(t.status) === 'submitted'; });
          return '<div class="ev-row"><div class="ev-ic">' + icon('i-truck') + '</div><div><b>' + e.label + '</b><small>' + e.hint + ' · <span class="chip ' + (ok ? 'ok' : sub ? 'wait' : 'off') + '">' + (ok ? 'Meta से पास' : sub ? 'Meta देख रहा है' : 'तैयार हो रहा है') + '</span></small></div>' +
            '<label class="switch"><input type="checkbox" data-ev="' + e.id + '"' + (ev[e.id] !== false ? ' checked' : '') + '><span class="slider"></span></label></div>';
        }).join('') + '</div>' +
        '<small class="muted">Meta हर टेम्पलेट मैसेज का शुल्क लेता है; यह आपके GLIME वॉलेट से कटेगा। Shiprocket Cargo कनेक्टर जुड़ा होना चाहिए।</small>';
    }
    $('dlvEvents').innerHTML = S.events.length ? S.events.map(function (e) {
      var cls = e.status === 'sent' ? 'ok' : e.status === 'failed' ? 'bad' : e.status === 'skipped' ? 'off' : 'wait';
      var txt = { sent: 'भेजा गया', failed: 'फेल', skipped: 'छोड़ा गया', pending: 'कतार में', sending: 'भेज रहे हैं' }[e.status] || e.status;
      return '<div class="ev-row"><div class="ev-ic">' + icon('i-send') + '</div><div><b>' + esc(EV_LABEL[e.event] || e.event) + '</b><small>' + ago(ts(e.sent_at || e.created_at)) + (e.error ? ' · ' + esc(String(e.error).slice(0, 80)) : '') + '</small></div><span class="chip ' + cls + '">' + txt + '</span></div>';
    }).join('') : '<div class="empty">अभी कोई डिलीवरी मैसेज नहीं गया।</div>';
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
    if (bad.length) toast(bad.length + ' टेम्पलेट नहीं गए: ' + (bad[0].error || ''), 'error'); else toast(okMsg, 'success');
  }
  async function submitOne(id) {
    S.busy[id] = 1; renderTemplates();
    try { var r = await callFn(SUBMIT_FN, { action: 'submit', template_id: id }); summarize(r, 'Meta को भेज दिया गया। स्टेटस अपने आप दिखेगा।'); }
    finally { delete S.busy[id]; await reload(); }
  }
  async function submitAll() {
    var r = await callFn(SUBMIT_FN, { action: 'submit_all' }); summarize(r, 'सभी टेम्पलेट Meta को भेज दिए गए।'); await reload();
  }
  async function addPreset(key) {
    var r = await callFn(SUBMIT_FN, { action: 'add_preset', preset_key: key }); summarize(r, 'टेम्पलेट जोड़कर Meta को भेज दिया गया।'); await reload();
  }
  async function setupDelivery() {
    await callFn(SUBMIT_FN, { action: 'setup_delivery' });
    toast('डिलीवरी अपडेट चालू हो गए। टेम्पलेट Meta को भेजे जा रहे हैं…', 'success');
    await reload();
    callFn(SUBMIT_FN, { action: 'submit_all' }).then(reload).catch(function () { /* auto-submit cron will retry */ });
  }
  async function refreshStatus(silent) {
    if (Date.now() - S.lastSync < 61000) { if (!silent) toast('स्टेटस अभी-अभी जाँचा गया है, एक मिनट बाद देखें।', 'info'); return; }
    S.lastSync = Date.now();
    try { await callFn(SYNC_FN, {}); } catch (e) { if (!silent) throw e; }
    var prev = S.templates.map(function (t) { return t.id + t.status; }).join();
    await loadData(); renderAll();
    if (!silent) toast('स्टेटस अपडेट हो गया।', 'success');
    else if (prev !== S.templates.map(function (t) { return t.id + t.status; }).join()) toast('किसी टेम्पलेट का Meta स्टेटस बदला है।', 'success');
  }
  function schedulePoll() {
    clearInterval(S.pollTimer); S.pollTimer = null;
    var waiting = S.omni && S.templates.some(function (t) { return lc(t.status) === 'submitted'; });
    if (waiting) S.pollTimer = setInterval(function () { if (!document.hidden) refreshStatus(true); }, 90000);
  }

  async function makeDraft(id) {
    if (!S.settings || !S.settings.enabled) throw new Error('पहले ऊपर से AI Follow-up चालू करें।');
    var l = byId(id); if (!l) throw new Error('लीड नहीं मिली।');
    await callFn(HANDOFF_FN, { action: 'create_draft', lead_id: id, channel: leadChannel(l) });
    await reload(); toast('मैसेज तैयार है। देखकर भेजें।', 'success');
  }
  async function sendDraft(id) {
    if (!window.confirm('यह मैसेज अभी भेजें?')) return;
    await callFn(HANDOFF_FN, { action: 'approve_and_send', request_id: id }); await reload(); toast('मैसेज भेज दिया गया।', 'success');
  }
  async function delDraft(id) {
    if (!window.confirm('यह ड्राफ्ट हटाएँ?')) return;
    await callFn(HANDOFF_FN, { action: 'delete_draft', request_id: id }); await reload(); toast('ड्राफ्ट हटा दिया।', 'success');
  }
  function editDraft(id) {
    var r = S.requests.filter(function (x) { return String(x.id) === String(id); })[0]; if (!r) return;
    openModal('मैसेज बदलें', '<input type="hidden" id="draftId" value="' + esc(id) + '"><label class="fl" for="draftMsg">मैसेज</label><textarea id="draftMsg" rows="7" maxlength="2000">' + esc(reqMsg(r)) + '</textarea>' +
      '<div class="modal-acts"><button class="btn ghost" data-act="close-modal" type="button">रद्द करें</button><button class="btn primary" data-act="save-draft" type="button">सेव करें</button></div>');
  }
  async function saveDraft() {
    var id = $('draftId').value, msg = $('draftMsg').value.trim(); if (!msg) throw new Error('मैसेज खाली नहीं हो सकता।');
    await callFn(HANDOFF_FN, { action: 'save_draft', request_id: id, message: msg }); closeModal(); await reload(); toast('ड्राफ्ट सेव हो गया।', 'success');
  }
  async function saveDlv(patch) {
    var r = await db.from('client_delivery_updates_settings').update(Object.assign({}, patch, { updated_at: new Date().toISOString() })).eq('client_id', cid()).select().single();
    if (r.error) throw r.error; S.dlv = r.data; renderDelivery();
  }

  /* ---------- events ---------- */
  function bind() {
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
      try { await persistSettings({ enabled: want }); renderEngine(); toast(want ? 'AI Follow-up चालू हो गया।' : 'AI Follow-up बंद कर दिया।', 'success'); }
      catch (e) { $('engToggle').checked = !want; throw e; }
    }));
    Array.prototype.forEach.call(document.querySelectorAll('input[name="sendingMode"]'), function (r) {
      r.addEventListener('change', guard(async function () { await persistSettings({ sending_mode: r.value }); toast('सेव हो गया।', 'success'); }));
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
      if (!s.data || !s.data.session) { pageMsg('<strong>लॉगिन ज़रूरी है।</strong> <a href="login.html">Login</a>', 'error'); return; }
      S.user = s.data.session.user;
      await loadClient(); applyIdentity();
      await Promise.all([checkOmni(), loadSettings()]);
      await loadData();
      renderAll(); setTab('today');
      if (S.omni && S.templates.some(function (t) { return ['submitted', 'approved'].indexOf(lc(t.status)) > -1; })) refreshStatus(true);
    } catch (e) {
      console.error(e); pageMsg('पेज लोड नहीं हो पाया: ' + esc(e.message || e), 'error');
    } finally {
      var b = $('boot'); if (b) b.remove();
    }
  }
  window.showToast = toast;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
