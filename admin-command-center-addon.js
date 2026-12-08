/* =========================================================
   GLIME ADMIN - Command Center (Overview)
   - ONE server call (admin_dashboard_summary): the numbers are counted in the database,
     so it stays fast and exact however many clients GLIME has.
   - "Needs your attention": every queue waiting for the admin, each with a one-tap jump.
   - Signups per week, trials ending soon, recent signups.
   - Quick search (press / or Ctrl+K, or the Search button): finds any client on the server
     (name, email, GLM id, phone, business) or jumps to any admin section.
   - "Email verified" / "Mobile number verified" label next to a client's name everywhere.
   Needs window.supabaseClient (set by admin.html).
========================================================= */
(() => {
  "use strict";
  const ID = "glime-cmd", STYLE = ID + "-style";
  let busy = false, started = false, tick = null;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  const num = (v) => Number(v) || 0;
  const nf = (v) => num(v).toLocaleString("en-IN");
  const day = (v) => { const d = new Date(v); return v && !isNaN(d) ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"; };
  const getSb = () => (window.supabaseClient && window.supabaseClient.rpc ? window.supabaseClient : null);
  const nameOf = (c) => c.full_name || c.client_name || c.name || c.business_name || c.email || c.client_id || "Client";
  const DAY = 864e5;

  function go(view) { const b = document.querySelector('nav button[data-view="' + view + '"]'); if (b) b.click(); }
  const appVisible = () => { const a = $("app"); return a && !a.classList.contains("hidden"); };

  function styles() {
    if ($(STYLE)) return;
    const s = document.createElement("style");
    s.id = STYLE;
    s.textContent = `
      #${ID} .gc-top{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px}
      #${ID} .gc-top h2{margin:0;font-size:1rem;color:#fff}
      #${ID} .gc-top small{color:#687587;font-size:.7rem}
      #${ID} .gc-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
      #${ID} .gc-kpi{padding:14px;border:1px solid rgba(255,255,255,.09);border-radius:14px;background:rgba(255,255,255,.02)}
      #${ID} .gc-kpi small{display:block;color:#9ba7b7;font-size:.72rem}
      #${ID} .gc-kpi b{display:block;color:#fff;font-size:1.6rem;margin:4px 0 2px}
      #${ID} .gc-kpi span{color:#687587;font-size:.68rem}
      #${ID} .gc-card{padding:15px;border:1px solid rgba(255,255,255,.09);border-radius:14px;background:rgba(255,255,255,.02);margin-bottom:14px}
      #${ID} .gc-card h3{margin:0 0 10px;font-size:.88rem;color:#fff}
      #${ID} .gc-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.06)}
      #${ID} .gc-row:last-child{border-bottom:0}
      #${ID} .gc-row div{min-width:0;font-size:.78rem;color:#dfe7ef;word-break:break-word}
      #${ID} .gc-row small{display:block;color:#687587;font-size:.68rem;margin-top:2px}
      #${ID} .gc-n{display:inline-block;min-width:26px;text-align:center;padding:3px 8px;border-radius:999px;font-weight:700;font-size:.76rem;margin-right:8px;background:rgba(255,200,87,.15);color:#ffc857}
      #${ID} .gc-n.hot{background:rgba(255,82,99,.15);color:#ff5263}
      #${ID} button{border:0;border-radius:9px;padding:7px 12px;font:700 .72rem system-ui,sans-serif;cursor:pointer;background:rgba(255,255,255,.09);color:#fff;white-space:nowrap}
      #${ID} .gc-clear{padding:12px;border-radius:10px;background:rgba(0,255,136,.07);border:1px solid rgba(0,255,136,.25);color:#00ff88;font-size:.78rem}
      #${ID} .gc-chart{display:flex;align-items:flex-end;gap:8px;height:120px}
      #${ID} .gc-bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;font-size:.65rem;color:#687587}
      #${ID} .gc-bar i{display:block;width:100%;max-width:34px;min-height:3px;border-radius:6px 6px 0 0;background:#22d3ee}
      #${ID} .gc-bar b{color:#fff;font-size:.72rem;margin-bottom:3px}
      #${ID} .gc-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}
      #${ID} .gc-note{color:#687587;font-size:.72rem}
      @media(max-width:760px){#${ID} .gc-two{grid-template-columns:1fr}}
      #gcPalette{position:fixed;inset:0;z-index:99999;background:rgba(3,6,12,.72);display:none;align-items:flex-start;justify-content:center;padding:8vh 14px 0}
      #gcPalette.open{display:flex}
      #gcPalette .gc-box{width:100%;max-width:560px;background:#0d1522;border:1px solid rgba(255,255,255,.14);border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.5)}
      #gcPalette input{width:100%;box-sizing:border-box;padding:15px 16px;border:0;border-bottom:1px solid rgba(255,255,255,.1);background:transparent;color:#fff;font:inherit;font-size:.95rem;outline:none}
      #gcPalette .gc-res{max-height:52vh;overflow:auto}
      #gcPalette .gc-item{display:block;width:100%;text-align:left;border:0;background:transparent;color:#dfe7ef;padding:10px 16px;font:inherit;font-size:.82rem;cursor:pointer}
      #gcPalette .gc-item small{display:block;color:#687587;font-size:.7rem}
      #gcPalette .gc-item.on,#gcPalette .gc-item:hover{background:rgba(34,211,238,.12)}
      #gcPalette .gc-h{padding:8px 16px 4px;color:#687587;font-size:.66rem;text-transform:uppercase;letter-spacing:.06em}`;
    document.head.appendChild(s);
  }

  /* ---------- data: one call ---------- */
  async function fetchSummary() {
    const c = getSb(); if (!c) return null;
    const r = await c.rpc("admin_dashboard_summary");
    return r.error || !r.data ? null : r.data;
  }

  /* ---------- render ---------- */
  const ATT = [
    ["reviews", "Suspended clients asking for an account review", "reviews", 1],
    ["agencies", "Agency applications waiting for approval", "agency", 1],
    ["partners", "Partner applications waiting", "partner", 1],
    ["deletions_due", "Data deletion requests past the 30-day wait", "datareq", 1],
    ["failed_payouts", "Failed payouts", "payments", 1],
    ["contacts", "Open contact leads and support requests", "contact", 0],
    ["feedback", "Open feedback items", "feedback", 0],
    ["kyc_pending", "Payment accounts waiting for KYC review", "payments", 0],
    ["trials_ending", "Free trials ending within 3 days", "clients", 0]
  ];

  function render(d) {
    const box = $("gcBody"); if (!box) return;
    const c = d.clients || {}, q = d.queues || {}, par = d.partners || {}, pay = d.payments || {};
    const total = num(c.total);
    const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
    const conv = num(c.trial_converted) + num(c.trial_expired);
    const now = Date.now();
    const trials = (d.trials_ending || []).map((t) => ({ t, left: Math.ceil((new Date(t.ends_at).getTime() - now) / DAY) }));
    const kpis = [
      ["Total clients", nf(total), nf(c.new_7d) + " new in 7 days · " + nf(c.new_30d) + " in 30 days"],
      ["Active accounts", nf(c.active), pct(num(c.active), total) + " of all clients"],
      ["On free trial", nf(c.trial_active), trials.length + " ending within 7 days"],
      ["Trial conversion", conv ? pct(num(c.trial_converted), conv) : "—", nf(c.trial_converted) + " converted · " + nf(c.trial_expired) + " expired"],
      ["Suspended", nf(c.suspended), "accounts blocked by admin"]
    ];
    if (d.partners) kpis.push(["Partners", nf(par.total), nf(par.referral_signups) + " signups via referral"]);
    if (d.payments) kpis.push(["Payment accounts", nf(pay.accounts), nf(pay.kyc_verified) + " KYC verified"]);
    const att = ATT.filter((a) => num(q[a[0]]) > 0);
    const weeks = d.signups_by_week || [];
    const max = Math.max(1, ...weeks.map((w) => num(w.count)));
    const recent = d.recent_signups || [];
    box.innerHTML = `
      <div class="gc-kpis">${kpis.map(([a, b, x]) => `<div class="gc-kpi"><small>${esc(a)}</small><b>${esc(b)}</b><span>${esc(x)}</span></div>`).join("")}</div>
      <div class="gc-card"><h3>Needs your attention</h3>${att.length ? att.map(([key, label, view, hot]) => `<div class="gc-row"><div><span class="gc-n${hot ? " hot" : ""}">${nf(q[key])}</span>${esc(label)}</div><button data-go="${view}">Open</button></div>`).join("") : `<div class="gc-clear">All clear. Nothing is waiting for you.</div>`}</div>
      <div class="gc-two">
        <div class="gc-card"><h3>New signups per week</h3><div class="gc-chart">${weeks.map((w) => `<div class="gc-bar"><b>${nf(w.count)}</b><i style="height:${Math.round((num(w.count) / max) * 90)}px"></i>${esc(day(w.week_start))}</div>`).join("")}</div></div>
        <div class="gc-card"><h3>Free trials ending soon</h3>${trials.length ? trials.slice(0, 6).map(({ t, left }) => `<div class="gc-row"><div>${esc(t.name || t.client_id)}<small>${left < 0 ? "ended " + Math.abs(left) + " day(s) ago" : left === 0 ? "ends today" : left + " day(s) left"} · ${esc(t.client_id || "")}</small></div><button data-open="${esc(t.client_id)}">View</button></div>`).join("") + (trials.length > 6 ? `<div class="gc-note" style="margin-top:8px">and ${trials.length - 6} more. Use Clients → Free trial.</div>` : "") : `<div class="gc-note">No trial ends in the next 7 days.</div>`}</div>
      </div>
      <div class="gc-card"><h3>Recent signups</h3>${recent.length ? recent.map((x) => `<div class="gc-row"><div>${esc(nameOf(x))}<small>${esc(x.client_id || "")}${x.business_name ? " · " + esc(x.business_name) : ""} · ${esc(day(x.created_at))}</small></div><button data-open="${esc(x.client_id)}">View</button></div>`).join("") : `<div class="gc-note">No clients yet.</div>`}</div>`;
    const up = $("gcUpdated"); if (up) up.textContent = "Updated " + new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }

  async function load() {
    if (busy) return; busy = true;
    try {
      const d = await fetchSummary();
      const b = $("gcBody");
      if (!d) { if (b && !started) b.innerHTML = `<div class="gc-note">Loading...</div>`; return; }
      render(d); started = true;
    } catch (e) { console.warn("Command center:", (e && e.message) || e); }
    finally { busy = false; }
  }

  /* ---------- quick search (clients are searched on the server) ---------- */
  let pal = null, active = 0, items = [], seq = 0, timer = null;
  function buildPalette() {
    if (pal) return;
    pal = document.createElement("div");
    pal.id = "gcPalette";
    pal.innerHTML = `<div class="gc-box"><input id="gcQ" type="search" autocomplete="off" placeholder="Search a client (name, email, GLM id, phone, business) or jump to a section"><div class="gc-res" id="gcRes"></div></div>`;
    document.body.appendChild(pal);
    pal.addEventListener("click", (e) => { if (e.target === pal) closePal(); });
    $("gcQ").addEventListener("input", () => { active = 0; clearTimeout(timer); timer = setTimeout(search, 250); paint([]); });
    $("gcQ").addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePal();
      else if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(items.length - 1, active + 1); paint(null, true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); paint(null, true); }
      else if (e.key === "Enter") { e.preventDefault(); pick(active); }
    });
    $("gcRes").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) pick(Number(b.dataset.i)); });
  }
  const viewList = () => [...document.querySelectorAll("#app nav button[data-view]")].map((b) => ({ type: "view", label: b.textContent.trim(), view: b.dataset.view })).filter((v) => v.label);
  let found = [];
  async function search() {
    const t = ($("gcQ").value || "").trim(), my = ++seq;
    if (t.length < 2) { found = []; paint(found); return; }
    const c = getSb(); if (!c) return;
    const r = await c.rpc("admin_clients_page", { p_search: t, p_status: "all", p_limit: 8, p_offset: 0 });
    if (my !== seq) return;
    found = r.error ? [] : (r.data.rows || []);
    paint(found);
  }
  function paint(cl, keep) {
    if (cl) found = cl;
    const t = ($("gcQ").value || "").trim().toLowerCase();
    const cs = found.map((c) => ({ type: "client", c }));
    const vw = viewList().filter((v) => !t || v.label.toLowerCase().includes(t)).slice(0, t ? 5 : 20);
    items = [...cs, ...vw];
    let h = "";
    if (cs.length) h += `<div class="gc-h">Clients</div>` + cs.map((x, i) => `<button class="gc-item${i === active ? " on" : ""}" data-i="${i}">${esc(nameOf(x.c))}<small>${esc(x.c.client_id || "")} · ${esc(x.c.email || "")}${x.c.business_name ? " · " + esc(x.c.business_name) : ""}</small></button>`).join("");
    if (vw.length) h += `<div class="gc-h">Go to</div>` + vw.map((x, j) => { const i = cs.length + j; return `<button class="gc-item${i === active ? " on" : ""}" data-i="${i}">${esc(x.label)}</button>`; }).join("");
    $("gcRes").innerHTML = h || `<div class="gc-h">No match</div>`;
    if (keep) { const on = $("gcRes").querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest" }); }
  }
  function pick(i) {
    const x = items[i]; if (!x) return;
    closePal();
    if (x.type === "view") go(x.view);
    else if (typeof window.openClient === "function") window.openClient(x.c.client_id || x.c.id);
  }
  function openPal() {
    if (!appVisible()) return;
    buildPalette(); pal.classList.add("open"); $("gcQ").value = ""; active = 0; found = []; paint([]);
    setTimeout(() => $("gcQ").focus(), 30);
  }
  function closePal() { if (pal) pal.classList.remove("open"); }

  document.addEventListener("keydown", (e) => {
    const t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openPal(); }
    else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openPal(); }
  });

  /* ---------- mount ---------- */
  function create() {
    if ($(ID)) return true;
    const view = $("view-overview"), top = document.querySelector("#app .topbar");
    if (!view || !top) return false;
    styles();
    const s = document.createElement("div");
    s.id = ID;
    s.innerHTML = `<div class="gc-top"><div><h2>Command Center</h2><small id="gcUpdated">Loading...</small></div></div><div id="gcBody"><div class="gc-note">Loading...</div></div>`;
    view.insertBefore(s, view.firstChild);
    s.addEventListener("click", (e) => {
      const g = e.target.closest("[data-go]"), o = e.target.closest("[data-open]");
      if (g) go(g.dataset.go);
      else if (o && typeof window.openClient === "function") window.openClient(o.dataset.open);
    });
    const sb = document.createElement("button");
    sb.className = "btn"; sb.id = "gcSearchBtn"; sb.type = "button"; sb.textContent = "⌕ Search";
    const rf = $("refreshBtn");
    if (rf && rf.parentNode === top) top.insertBefore(sb, rf); else top.appendChild(sb);
    sb.addEventListener("click", openPal);
    if (rf) rf.addEventListener("click", () => { const a = document.querySelector("nav button[data-view].active"); if (!a || a.dataset.view === "overview") load(); });
    return true;
  }

  /* ---------- "Email verified" / "Mobile number verified" next to a client's name ----------
     An account made from the WhatsApp chat (GLM-0006) has its mobile number verified by WhatsApp.
     An account made on the website (OTP or Google) has its email verified. The server tells which
     one it is (admin_signup_sources), so nothing is guessed in the browser. */
  const srcMap = {}; let srcBusy = false, srcTimer = null, srcDirty = false;
  const CID = /GLM-[A-Z0-9]+/i;
  function badgeHtml(src) {
    if (src === "whatsapp") return `<span class="gc-ver wa" title="Account created on WhatsApp. The mobile number was verified by WhatsApp.">Mobile number verified</span>`;
    if (src === "website") return `<span class="gc-ver em" title="Account created on the website. The email was verified.">Email verified</span>`;
    return "";
  }
  function badgeStyle() {
    if ($(STYLE + "-ver")) return;
    const s = document.createElement("style"); s.id = STYLE + "-ver";
    s.textContent = `.gc-ver{display:inline-block;margin-left:7px;padding:1px 8px;border-radius:999px;font-size:.62rem;font-weight:600;line-height:1.5;vertical-align:middle;white-space:nowrap}
      .gc-ver.wa{background:rgba(37,211,102,.15);color:#4ade80;border:1px solid rgba(37,211,102,.35)}
      .gc-ver.em{background:rgba(96,165,250,.14);color:#7db8fb;border:1px solid rgba(96,165,250,.35)}`;
    document.head.appendChild(s);
  }
  /* every place that shows a client's name -> [element to put the badge after / before, client id] */
  function targets() {
    const out = [];
    document.querySelectorAll("#clientRows tr").forEach((tr) => {
      const td = tr.cells && tr.cells[0], b = td && td.querySelector("b"), sub = td && td.querySelector(".sub");
      const m = sub && CID.exec(sub.textContent || ""); if (b && m) out.push({ el: b, mode: "after", id: m[0].toUpperCase() });
    });
    document.querySelectorAll("#" + ID + " .gc-row").forEach((row) => {
      const btn = row.querySelector("button[data-open]"), small = row.querySelector("small");
      if (btn && small) out.push({ el: small, mode: "before", id: String(btn.dataset.open || "").toUpperCase() });
    });
    document.querySelectorAll("#gcRes .gc-item").forEach((it) => {
      const small = it.querySelector("small"), m = small && CID.exec(small.textContent || "");
      if (small && m) out.push({ el: small, mode: "before", id: m[0].toUpperCase() });
    });
    const dn = $("detailName"), ds = $("detailSub"), cm = ds && CID.exec(ds.textContent || "");
    if (dn && cm) out.push({ el: dn, mode: "inside", id: cm[0].toUpperCase() });
    return out;
  }
  async function decorate() {
    if (srcBusy) return; srcBusy = true;
    try {
      const c = getSb(); if (!c || !appVisible()) return;
      badgeStyle();
      const t = targets().filter((x) => /^GLM-/.test(x.id));
      const need = [...new Set(t.filter((x) => !(x.id in srcMap)).map((x) => x.id))].slice(0, 100);
      if (need.length) {
        const r = await c.rpc("admin_signup_sources", { p_client_ids: need });
        if (!r.error && r.data) need.forEach((id) => { srcMap[id] = r.data[id] || "unknown"; });
        else return;
      }
      targets().forEach((x) => {
        const h = badgeHtml(srcMap[x.id]); if (!h) return;
        if (x.mode === "inside") { if (x.el.querySelector(".gc-ver")) return; }
        else if (x.mode === "after") { if (x.el.nextElementSibling && x.el.nextElementSibling.classList.contains("gc-ver")) return; }
        else if (x.el.previousElementSibling && x.el.previousElementSibling.classList.contains("gc-ver")) return;
        const tmp = document.createElement("span"); tmp.innerHTML = h; const node = tmp.firstChild;
        if (x.mode === "inside") x.el.appendChild(node);
        else if (x.mode === "after") x.el.after(node);
        else x.el.parentNode.insertBefore(node, x.el);
      });
    } catch (e) { console.warn("Verified badge:", (e && e.message) || e); }
    finally { srcBusy = false; if (srcDirty) { srcDirty = false; schedule(); } }
  }
  function schedule() { if (srcBusy) { srcDirty = true; return; } clearTimeout(srcTimer); srcTimer = setTimeout(decorate, 200); }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });

  function init() {
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (create()) {
        if (appVisible() && getSb() && !started) load();
        if (!tick) tick = setInterval(() => { if (appVisible() && !document.hidden) load(); }, 300000);
        if (started || tries > 600) clearInterval(t);
      } else if (tries > 60) clearInterval(t);
    }, 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();
