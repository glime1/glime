/* =========================================================
   GLIME ADMIN - COD Risk Network
   Adds a "COD Risk Network" tab to the admin sidebar. Clients see
   Others > COD Risk Network (others-risk-addon.js) locked until the
   admin turns it on for them here. Only the admin can turn it on or off.
   Reads : rpc admin_risk_network_access_list(p_search)
   Writes: rpc admin_risk_network_access_set(p_client_id, p_allow, p_note)
   Loaded by admin-upi-addon.js (admin.html is not edited).
========================================================= */
(() => {
  "use strict";
  const URL_ = "https://ufoulgbiqgjriwapuopc.supabase.co";
  const KEY = "sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA";
  const VIEW = "view-risk";

  let sb = null, rows = [], query = "", filter = "all", loadError = "", loaded = false;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const when = (v) => { const d = new Date(v); return v && !isNaN(d) ? d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; };

  function client() {
    if (sb) return sb;
    if (window.supabaseClient && window.supabaseClient.rpc) return (sb = window.supabaseClient);
    if (window.supabase && typeof window.supabase.createClient === "function") sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    return sb;
  }

  function css() {
    if ($("rkStyle")) return;
    const s = document.createElement("style"); s.id = "rkStyle";
    s.textContent = `
      #${VIEW} .rk-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}
      #${VIEW} .rk-stat{padding:14px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03)}
      #${VIEW} .rk-stat b{display:block;font-size:1.35rem;letter-spacing:-.02em}#${VIEW} .rk-stat span{color:#9ba7b7;font-size:.72rem}
      #${VIEW} .rk-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center}
      #${VIEW} .rk-bar input[type=search],#${VIEW} .rk-bar select{padding:9px 11px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.03);color:#fff;font:inherit}
      #${VIEW} .rk-bar input[type=search]{flex:1 1 200px;min-width:0}
      #${VIEW} .rk-card{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;padding:14px;border:1px solid rgba(255,255,255,.1);border-radius:14px;background:rgba(255,255,255,.02);margin-bottom:10px}
      #${VIEW} .rk-name{font-weight:700;font-size:.92rem}#${VIEW} .rk-meta{color:#7b8797;font-size:.72rem;margin-top:3px;word-break:break-word}
      #${VIEW} .rk-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
      #${VIEW} .rk-chip{padding:3px 10px;border-radius:999px;font-size:.68rem;font-weight:700;border:1px solid rgba(255,255,255,.14);color:#c9d3df;white-space:nowrap}
      #${VIEW} .rk-chip.on{color:#00ff88;border-color:rgba(0,255,136,.45)}#${VIEW} .rk-chip.off{color:#ff9f43;border-color:rgba(255,159,67,.5)}
      #${VIEW} .rk-act button{border:0;border-radius:9px;padding:9px 15px;font:700 .78rem system-ui,sans-serif;cursor:pointer;background:#00ff88;color:#06100b}
      #${VIEW} .rk-act button.lock{background:rgba(255,82,99,.15);color:#ff7a8a;border:1px solid rgba(255,82,99,.5)}
      #${VIEW} .rk-act button:disabled{opacity:.5;cursor:default}
      #${VIEW} .rk-empty{padding:22px;border:1px dashed rgba(255,255,255,.14);border-radius:14px;color:#9ba7b7;text-align:center;font-size:.82rem}
      #${VIEW} .rk-note{padding:12px 14px;border-radius:12px;background:rgba(255,200,87,.07);border:1px solid rgba(255,200,87,.35);color:#ffd98a;font-size:.78rem;line-height:1.55;margin-bottom:12px}
      @media(max-width:760px){#${VIEW} .rk-stats{grid-template-columns:1fr 1fr}}`;
    document.head.appendChild(s);
  }

  async function load() {
    const c = client(); if (!c) return;
    try {
      const r = await c.rpc("admin_risk_network_access_list", { p_search: null });
      if (r.error) throw r.error;
      rows = Array.isArray(r.data) ? r.data : [];
      loadError = "";
    } catch (e) {
      rows = [];
      loadError = String((e && e.message) || e || "Could not load clients.");
    }
    loaded = true;
  }

  function visible() {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "on" && !r.approved) return false;
      if (filter === "off" && r.approved) return false;
      if (!q) return true;
      return [r.client_id, r.business_name, r.full_name, r.email].join(" ").toLowerCase().indexOf(q) > -1;
    });
  }

  function card(r) {
    return `<div class="rk-card" data-cid="${esc(r.client_id)}">
      <div><div class="rk-name">${esc(r.business_name || r.full_name || r.client_id)}</div>
        <div class="rk-meta">${esc(r.client_id)}${r.email ? " · " + esc(r.email) : ""}</div>
        <div class="rk-chips">
          <span class="rk-chip ${r.approved ? "on" : "off"}">${r.approved ? "On" : "Locked"}</span>
          ${r.approved && r.granted_at ? `<span class="rk-chip">Since ${esc(when(r.granted_at))}</span>` : ""}
        </div></div>
      <div class="rk-act"><button type="button" class="${r.approved ? "lock" : ""}" data-allow="${r.approved ? "0" : "1"}">${r.approved ? "Turn off" : "Turn on"}</button></div></div>`;
  }

  function render() {
    const v = $(VIEW); if (!v) return;
    const list = visible();
    const on = rows.filter((r) => r.approved).length;
    v.innerHTML = `<div class="card">
      <h3>COD Risk Network</h3>
      <p class="sub">Clients see Others &rarr; COD Risk Network locked. Pick a client below and turn it on to let them see the COD risk indicator for their customers. Turning it off locks it again.</p>
      ${loadError ? `<div class="rk-note">Could not load clients: ${esc(loadError)}</div>` : ""}
      <div class="rk-stats"><div class="rk-stat"><b>${rows.length}</b><span>Total clients</span></div><div class="rk-stat"><b>${on}</b><span>On</span></div><div class="rk-stat"><b>${rows.length - on}</b><span>Locked</span></div></div>
      <div class="rk-bar"><input id="rkSearch" type="search" placeholder="Search client, client ID or email" value="${esc(query)}">
        <select id="rkFilter">${[["all", "All clients"], ["on", "On"], ["off", "Locked"]].map((s) => `<option value="${s[0]}"${filter === s[0] ? " selected" : ""}>${s[1]}</option>`).join("")}</select>
        <button class="btn" id="rkRefresh" type="button">&#8635; Refresh</button></div>
      <div id="rkList">${list.length ? list.map(card).join("") : `<div class="rk-empty">${loaded ? "No clients found." : "Loading..."}</div>`}</div></div>`;
    $("rkSearch").addEventListener("input", (e) => { query = e.target.value; renderList(); });
  }
  function renderList() { const l = $("rkList"); if (!l) return; const list = visible(); l.innerHTML = list.length ? list.map(card).join("") : `<div class="rk-empty">No clients found.</div>`; }

  async function setAllow(cid, allow, btn) {
    const c = client(); if (!c) return;
    const r0 = rows.find((x) => x.client_id === cid) || {};
    const who = r0.business_name || r0.full_name || cid;
    const ok = allow
      ? window.confirm("Turn on COD Risk Network for " + who + " (" + cid + ")?")
      : window.confirm("Turn off COD Risk Network for " + who + " (" + cid + ")? It will be locked for them again.");
    if (!ok) return;
    btn.disabled = true;
    try {
      const r = await c.rpc("admin_risk_network_access_set", { p_client_id: cid, p_allow: allow, p_note: null });
      if (r.error) throw r.error;
      await load(); render();
    } catch (e) { window.alert("Could not update: " + String((e && e.message) || e)); btn.disabled = false; }
  }

  function onClick(e) {
    const b = e.target.closest("[data-allow]");
    if (b) { const card = b.closest(".rk-card"); setAllow(card.dataset.cid, b.dataset.allow === "1", b); return; }
    if (e.target.id === "rkRefresh") load().then(render);
  }

  function open() {
    document.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
    $(VIEW).classList.add("active");
    document.querySelectorAll("nav button[data-view]").forEach((x) => x.classList.toggle("active", x.dataset.view === "risk"));
    const ti = $("title"); if (ti) ti.textContent = "COD Risk Network";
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
    sec.addEventListener("change", (e) => { if (e.target.id === "rkFilter") { filter = e.target.value; renderList(); } });
    const b = document.createElement("button"); b.type = "button"; b.dataset.view = "risk"; b.textContent = "COD Risk Network";
    nav.insertBefore(b, nav.querySelector('[data-view="settings"]') || nav.querySelector(".logout"));
    b.addEventListener("click", open);
    return true;
  }

  let tries = 0;
  const t = setInterval(() => { tries++; if (create() || tries > 40) clearInterval(t); }, 800);
})();

/* AI Providers admin tab lives in admin-ai-provider-addon.js.
   admin.html is left untouched, so that file is loaded from here. */
(() => {
  if (document.querySelector('script[src^="admin-ai-provider-addon.js"]')) return;
  const s = document.createElement("script");
  s.src = "admin-ai-provider-addon.js?v=20261214";
  document.head.appendChild(s);
})();
