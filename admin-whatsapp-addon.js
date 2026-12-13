/* =========================================================
   GLIME ADMIN - WhatsApp Connections
   Adds a "WhatsApp" tab to the admin sidebar. Read-only overview of
   every client's WhatsApp setup:
     - which client has connected WhatsApp (client ID + business name)
     - the IDs Meta gives back: Business ID, WABA ID, Phone Number ID, number
     - connection status, Meta health (can it send, display name, quality)
     - problems the client is facing (Meta health issues, alerts, token,
       webhook, suspended account) with the fix text from Meta
     - payment: GLIME payment/plan/wallet and Meta WhatsApp payment method
   Reads : rpc admin_whatsapp_overview(p_search)  (admin only, never
           returns the access token)
   Writes: nothing.
   Loaded by admin-upi-addon.js (admin.html is not edited).
========================================================= */
(() => {
  "use strict";
  const URL_ = "https://ufoulgbiqgjriwapuopc.supabase.co";
  const KEY = "sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA";
  const VIEW = "view-whatsapp";

  let sb = null, rows = [], query = "", filter = "all", loadError = "", loaded = false, busy = false;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const when = (v) => {
    const d = new Date(v);
    return v && !isNaN(d) ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  };
  const day = (v) => {
    const d = new Date(v);
    return v && !isNaN(d) ? d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }) : "";
  };
  const money = (v) => (v === null || v === undefined || v === "" || isNaN(Number(v))) ? "" : "₹" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });

  function client() {
    if (sb) return sb;
    if (window.supabaseClient && window.supabaseClient.rpc) return (sb = window.supabaseClient);
    if (window.supabase && typeof window.supabase.createClient === "function") sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    return sb;
  }

  function css() {
    if ($("waAdmStyle")) return;
    const s = document.createElement("style"); s.id = "waAdmStyle";
    s.textContent = `
      #${VIEW} .wa-stats{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:14px}
      #${VIEW} .wa-stat{padding:14px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03)}
      #${VIEW} .wa-stat b{display:block;font-size:1.35rem;letter-spacing:-.02em}#${VIEW} .wa-stat span{color:#9ba7b7;font-size:.72rem}
      #${VIEW} .wa-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center}
      #${VIEW} .wa-bar input[type=search],#${VIEW} .wa-bar select{padding:9px 11px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.03);color:#fff;font:inherit}
      #${VIEW} .wa-bar input[type=search]{flex:1 1 220px;min-width:0}
      #${VIEW} .wa-card{padding:14px;border:1px solid rgba(255,255,255,.1);border-radius:14px;background:rgba(255,255,255,.02);margin-bottom:10px}
      #${VIEW} .wa-card.bad{border-color:rgba(255,82,99,.45)}#${VIEW} .wa-card.warn{border-color:rgba(255,159,67,.45)}
      #${VIEW} .wa-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start}
      #${VIEW} .wa-name{font-weight:700;font-size:.95rem}#${VIEW} .wa-meta{color:#7b8797;font-size:.72rem;margin-top:3px;word-break:break-word}
      #${VIEW} .wa-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
      #${VIEW} .wa-chip{padding:3px 10px;border-radius:999px;font-size:.68rem;font-weight:700;border:1px solid rgba(255,255,255,.14);color:#c9d3df;white-space:nowrap}
      #${VIEW} .wa-chip.on{color:#00ff88;border-color:rgba(0,255,136,.45)}
      #${VIEW} .wa-chip.warn{color:#ff9f43;border-color:rgba(255,159,67,.5)}
      #${VIEW} .wa-chip.bad{color:#ff7a8a;border-color:rgba(255,82,99,.5)}
      #${VIEW} .wa-chip.mute{color:#7b8797}
      #${VIEW} .wa-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}
      #${VIEW} .wa-box{padding:11px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.02);min-width:0}
      #${VIEW} .wa-box h4{margin:0 0 8px;font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;color:#9ba7b7}
      #${VIEW} .wa-kv{display:flex;justify-content:space-between;gap:10px;font-size:.78rem;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.05)}
      #${VIEW} .wa-kv:last-child{border-bottom:0}
      #${VIEW} .wa-kv span{color:#7b8797;flex:0 0 auto}
      #${VIEW} .wa-kv em{font-style:normal;text-align:right;word-break:break-all;min-width:0}
      #${VIEW} .wa-copy{border:0;background:rgba(255,255,255,.08);color:#c9d3df;border-radius:6px;padding:1px 7px;margin-left:6px;font-size:.66rem;cursor:pointer}
      #${VIEW} .wa-prob{padding:9px 11px;border-radius:10px;margin-top:8px;font-size:.76rem;line-height:1.5;border:1px solid rgba(255,255,255,.1)}
      #${VIEW} .wa-prob.bad{background:rgba(255,82,99,.08);border-color:rgba(255,82,99,.4);color:#ffb3bc}
      #${VIEW} .wa-prob.warn{background:rgba(255,159,67,.08);border-color:rgba(255,159,67,.4);color:#ffcf99}
      #${VIEW} .wa-prob.info{background:rgba(255,255,255,.03);color:#9ba7b7}
      #${VIEW} .wa-prob small{display:block;color:#9ba7b7;margin-top:2px}
      #${VIEW} .wa-ok{padding:9px 11px;border-radius:10px;margin-top:8px;font-size:.76rem;background:rgba(0,255,136,.06);border:1px solid rgba(0,255,136,.3);color:#7dffbf}
      #${VIEW} .wa-empty{padding:22px;border:1px dashed rgba(255,255,255,.14);border-radius:14px;color:#9ba7b7;text-align:center;font-size:.82rem}
      #${VIEW} .wa-note{padding:12px 14px;border-radius:12px;background:rgba(255,200,87,.07);border:1px solid rgba(255,200,87,.35);color:#ffd98a;font-size:.78rem;line-height:1.55;margin-bottom:12px}
      @media(max-width:900px){#${VIEW} .wa-stats{grid-template-columns:repeat(2,1fr)}#${VIEW} .wa-grid{grid-template-columns:1fr}}`;
    document.head.appendChild(s);
  }

  /* ---------- logic ---------- */
  const isConnected = (r) => !!(r.wa && r.wa.status === "connected");

  function problems(r) {
    const out = [];
    const wa = r.wa;
    if (r.account_status && r.account_status !== "active") {
      out.push({ level: "bad", text: "Account is " + r.account_status + (r.suspension_reason ? ": " + r.suspension_reason : "") });
    }
    if (!wa) return out;
    if (wa.status !== "connected") {
      out.push({ level: "info", text: "WhatsApp is " + (wa.status || "not connected") + (wa.revoked_at ? " since " + when(wa.revoked_at) : "") });
      return out;
    }
    const h = wa.health || null;
    if (h && h.can_send_message === "BLOCKED") out.push({ level: "bad", text: "Meta is blocking this number from sending messages", fix: "Fix the issues listed below." });
    if (h && Array.isArray(h.issues)) {
      h.issues.forEach((i) => {
        const code = i.code ? " (code " + i.code + ")" : "";
        const bad = i.code === 141006 || i.code === 141010 || /block/i.test(String(i.text || ""));
        out.push({ level: bad ? "bad" : "warn", text: String(i.text || "Meta reported an issue") + code + (i.entity ? " [" + i.entity + "]" : ""), fix: i.fix || "" });
      });
    }
    if (!wa.has_token) out.push({ level: "bad", text: "Access token is missing, client must reconnect WhatsApp" });
    if (wa.token_expires_at && new Date(wa.token_expires_at) < new Date()) out.push({ level: "bad", text: "Access token expired on " + day(wa.token_expires_at) });
    if (wa.registered === "false") out.push({ level: "bad", text: "Phone number is not registered with WhatsApp Cloud API" });
    if (wa.subscribed === "false") out.push({ level: "bad", text: "Webhook subscription failed, incoming messages will not reach GLIME" });
    if (/^(RED|LOW)$/i.test(wa.quality_rating || "")) out.push({ level: "warn", text: "Number quality rating is " + wa.quality_rating });
    if (r.channel && r.channel.can_send === false) out.push({ level: "warn", text: "GLIME marks this channel as unable to send" });
    if (r.settings && r.settings.connection_enabled === false) out.push({ level: "warn", text: "Client switched the WhatsApp connection off in settings" });
    if (r.settings && r.settings.ai_enabled === false) out.push({ level: "info", text: "WhatsApp AI is switched off for this client" });
    if (!h) out.push({ level: "info", text: "Meta health has not been checked yet for this number" });
    return out;
  }

  const hasProblem = (r) => problems(r).some((p) => p.level === "bad" || p.level === "warn");
  const unpaid = (r) => String(r.payment_status || "").toLowerCase() !== "paid";

  function metaPayment(r) {
    const h = r.wa && r.wa.health;
    if (!r.wa || r.wa.status !== "connected") return { cls: "mute", label: "Meta payment: n/a" };
    if (!h) return { cls: "mute", label: "Meta payment: not checked" };
    const err = (h.issues || []).some((i) => i.code === 141006 || /payment method/i.test(String(i.text || "")));
    return err ? { cls: "bad", label: "Meta payment method: error" } : { cls: "on", label: "Meta payment method: no error reported" };
  }

  function bizVerify(r) {
    const h = r.wa && r.wa.health;
    if (!r.wa || r.wa.status !== "connected" || !h) return null;
    const bad = (h.issues || []).some((i) => i.code === 141010 || /business verification/i.test(String(i.text || "")));
    return bad ? { cls: "warn", label: "Business not verified" } : { cls: "on", label: "Business verification ok" };
  }

  function visible() {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "connected" && !isConnected(r)) return false;
      if (filter === "disconnected" && !(r.wa && r.wa.status !== "connected")) return false;
      if (filter === "never" && r.wa) return false;
      if (filter === "problems" && !hasProblem(r)) return false;
      if (filter === "unpaid" && !(isConnected(r) && unpaid(r))) return false;
      if (!q) return true;
      const w = r.wa || {};
      return [r.client_id, r.business_name, r.full_name, r.email, r.phone, w.business_id, w.waba_id, w.phone_number_id, w.display_phone_number, w.verified_name].join(" ").toLowerCase().indexOf(q) > -1;
    });
  }

  /* ---------- render ---------- */
  function kv(label, value, copy) {
    const has = value !== null && value !== undefined && String(value) !== "";
    return `<div class="wa-kv"><span>${esc(label)}</span><em>${has ? esc(value) : "&mdash;"}${has && copy ? `<button type="button" class="wa-copy" data-copy="${esc(value)}">Copy</button>` : ""}</em></div>`;
  }

  function card(r) {
    const w = r.wa;
    const probs = problems(r);
    const worst = probs.some((p) => p.level === "bad") ? "bad" : probs.some((p) => p.level === "warn") ? "warn" : "";
    const connected = isConnected(r);
    const statusChip = !w ? `<span class="wa-chip mute">Never connected</span>`
      : connected ? `<span class="wa-chip on">WhatsApp connected</span>`
      : `<span class="wa-chip warn">WhatsApp ${esc(w.status || "disconnected")}</span>`;
    const can = connected && w.health ? (w.health.can_send_message === "BLOCKED" ? `<span class="wa-chip bad">Cannot send</span>` : w.health.can_send_message === "AVAILABLE" ? `<span class="wa-chip on">Can send</span>` : "") : "";
    const mp = metaPayment(r), bv = bizVerify(r);
    const paid = !unpaid(r);
    const sub = r.subscription;
    const planTxt = sub ? (sub.status || "") + (sub.amount ? " " + money(sub.amount) : "") : "";

    const idBox = w ? `<div class="wa-box"><h4>WhatsApp IDs from Meta</h4>
        ${kv("Business ID", w.business_id, true)}
        ${kv("WABA ID", w.waba_id, true)}
        ${kv("Phone Number ID", w.phone_number_id, true)}
        ${kv("WhatsApp number", w.display_phone_number, true)}
        ${kv("Verified name", w.verified_name)}
        ${kv("Business name (Meta)", w.meta_business_name || w.waba_name)}
        ${kv("Connected at", when(w.connected_at))}
        ${kv("Last verified", when(w.last_verified_at))}
      </div>` : `<div class="wa-box"><h4>WhatsApp IDs from Meta</h4><div class="wa-meta">This client has not connected WhatsApp yet.</div></div>`;

    const h = w && w.health;
    const healthBox = connected ? `<div class="wa-box"><h4>Meta health</h4>
        ${kv("Sending", h ? (h.can_send_message || "") : "Not checked")}
        ${kv("Display name", h ? h.name_status : "")}
        ${kv("Quality rating", w.quality_rating)}
        ${kv("Code verification", w.code_verification_status)}
        ${kv("Registered", w.registered)}
        ${kv("Webhook subscribed", w.subscribed)}
        ${kv("Checked at", h ? when(h.checked_at) : "")}
      </div>` : "";

    const payBox = `<div class="wa-box"><h4>Payment</h4>
        ${kv("GLIME payment", r.payment_status || "Pending")}
        ${kv("Plan", planTxt)}
        ${kv("Plan valid till", sub && sub.current_period_end ? day(sub.current_period_end) : "")}
        ${kv("Free trial", r.free_trial_status ? r.free_trial_status + (r.free_trial_ends_at ? " (" + day(r.free_trial_ends_at) + ")" : "") : "")}
        ${kv("Token wallet", money(r.wallet_balance))}
        ${kv("Meta payment method", connected ? mp.label.replace("Meta payment method: ", "").replace("Meta payment: ", "") : "")}
      </div>`;

    const alerts = Array.isArray(r.alerts) ? r.alerts : [];
    const alertBox = alerts.length ? `<div class="wa-box"><h4>Recent Meta alerts (${esc(r.alerts_7d || 0)} in 7 days)</h4>
        ${alerts.map((a) => `<div class="wa-kv"><span>${esc(when(a.created_at))}</span><em>${esc(a.event || a.summary || "")}</em></div>`).join("")}
      </div>` : "";

    const probHtml = probs.length
      ? probs.map((p) => `<div class="wa-prob ${p.level}">${esc(p.text)}${p.fix ? `<small>Fix: ${esc(p.fix)}</small>` : ""}</div>`).join("")
      : (connected ? `<div class="wa-ok">No problem found for this client.</div>` : "");

    return `<div class="wa-card ${worst}" data-cid="${esc(r.client_id)}">
      <div class="wa-head"><div>
        <div class="wa-name">${esc(r.business_name || r.full_name || r.client_id)}</div>
        <div class="wa-meta">${esc(r.client_id)}${r.email ? " &middot; " + esc(r.email) : ""}${r.phone ? " &middot; " + esc(r.phone) : ""}</div>
        <div class="wa-chips">
          ${statusChip}${can}
          <span class="wa-chip ${paid ? "on" : "warn"}">${paid ? "GLIME paid" : "GLIME payment pending"}</span>
          <span class="wa-chip ${mp.cls}">${esc(mp.label)}</span>
          ${bv ? `<span class="wa-chip ${bv.cls}">${esc(bv.label)}</span>` : ""}
          ${worst ? `<span class="wa-chip ${worst}">${probs.filter((p) => p.level !== "info").length} problem(s)</span>` : ""}
        </div></div></div>
      ${probHtml}
      <div class="wa-grid">${idBox}${payBox}${healthBox}${alertBox}</div></div>`;
  }

  function render() {
    const v = $(VIEW); if (!v) return;
    const list = visible();
    const connected = rows.filter(isConnected).length;
    const disconnected = rows.filter((r) => r.wa && r.wa.status !== "connected").length;
    const withProblem = rows.filter((r) => isConnected(r) && hasProblem(r)).length;
    const connUnpaid = rows.filter((r) => isConnected(r) && unpaid(r)).length;
    v.innerHTML = `<div class="card">
      <h3>WhatsApp Connections</h3>
      <p class="sub">See which client has connected WhatsApp, the Business ID, WABA ID and Phone Number ID from Meta, what problem the client is facing, and whether payment is done. Read-only.</p>
      ${loadError ? `<div class="wa-note">Could not load: ${esc(loadError)}</div>` : ""}
      <div class="wa-stats">
        <div class="wa-stat"><b>${rows.length}</b><span>Total clients</span></div>
        <div class="wa-stat"><b>${connected}</b><span>WhatsApp connected</span></div>
        <div class="wa-stat"><b>${disconnected}</b><span>Disconnected</span></div>
        <div class="wa-stat"><b>${withProblem}</b><span>Connected with problems</span></div>
        <div class="wa-stat"><b>${connUnpaid}</b><span>Connected, GLIME payment pending</span></div>
      </div>
      <div class="wa-bar"><input id="waSearch" type="search" placeholder="Search client, client ID, Business ID, WABA ID, number" value="${esc(query)}">
        <select id="waFilter">${[["all", "All clients"], ["connected", "Connected"], ["disconnected", "Disconnected"], ["never", "Never connected"], ["problems", "Has problems"], ["unpaid", "Connected, payment pending"]].map((s) => `<option value="${s[0]}"${filter === s[0] ? " selected" : ""}>${s[1]}</option>`).join("")}</select>
        <button class="btn" id="waRefresh" type="button">&#8635; Refresh</button></div>
      <div id="waList">${list.length ? list.map(card).join("") : `<div class="wa-empty">${loaded ? "No clients found." : "Loading..."}</div>`}</div></div>`;
    const s = $("waSearch");
    s.addEventListener("input", (e) => { query = e.target.value; renderList(); });
  }

  function renderList() {
    const l = $("waList"); if (!l) return;
    const list = visible();
    l.innerHTML = list.length ? list.map(card).join("") : `<div class="wa-empty">No clients found.</div>`;
  }

  async function load() {
    const c = client(); if (!c || busy) return;
    busy = true;
    try {
      const r = await c.rpc("admin_whatsapp_overview", { p_search: null });
      if (r.error) throw r.error;
      rows = Array.isArray(r.data) ? r.data : [];
      loadError = "";
    } catch (e) {
      rows = [];
      loadError = String((e && e.message) || e || "Could not load clients.");
    }
    busy = false;
    loaded = true;
  }

  function onClick(e) {
    const cp = e.target.closest("[data-copy]");
    if (cp) {
      const val = cp.getAttribute("data-copy") || "";
      const done = () => { const old = cp.textContent; cp.textContent = "Copied"; setTimeout(() => { cp.textContent = old; }, 1200); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(val).then(done, () => {});
      } catch (_) { /* clipboard not available */ }
      return;
    }
    if (e.target.id === "waRefresh") load().then(render);
  }

  function open() {
    document.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
    $(VIEW).classList.add("active");
    document.querySelectorAll("nav button[data-view]").forEach((x) => x.classList.toggle("active", x.dataset.view === "whatsapp"));
    const ti = $("title"); if (ti) ti.textContent = "WhatsApp Connections";
    render();
    load().then(render);
  }

  function create() {
    if ($(VIEW)) return true;
    const main = document.querySelector("#app main"), nav = document.querySelector("#app nav");
    if (!main || !nav) return false;
    css();
    const sec = document.createElement("section"); sec.className = "view"; sec.id = VIEW;
    main.appendChild(sec);
    sec.addEventListener("click", onClick);
    sec.addEventListener("change", (e) => { if (e.target.id === "waFilter") { filter = e.target.value; renderList(); } });
    const b = document.createElement("button"); b.type = "button"; b.dataset.view = "whatsapp"; b.textContent = "WhatsApp";
    nav.insertBefore(b, nav.querySelector('[data-view="settings"]') || nav.querySelector(".logout"));
    b.addEventListener("click", open);
    return true;
  }

  let tries = 0;
  const t = setInterval(() => { tries++; if (create() || tries > 40) clearInterval(t); }, 800);
})();
