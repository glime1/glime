/* =========================================================
   GLIME ADMIN - AI Providers (usage and cost)
   Adds an "AI Providers" tab to the admin sidebar. Analysis only:
     - which provider answered how many replies and used how many tokens
     - average tokens per reply and estimated cost (INR)
     - split by paid vs free clients, by WhatsApp vs Instagram
     - per-client usage (paged on the server, 20 per page), and a day-by-day chart
   It does NOT switch providers on or off and does not touch any AI
   function. Provider order stays exactly as the live functions run it.
   Cost is an estimate: tokens x the "rupees per 1 million tokens" rate
   set here for each provider (free providers are 0).
   Paid/free = the client's current payment status (Paid = paid).
   Reads : rpc admin_ai_provider_usage(p_days)        (admin only)
           rpc admin_ai_provider_clients(...)         (admin only, paged)
   Writes: rpc admin_ai_provider_rate_set(p_provider, p_inr_per_million)
           (admin only, changes only the cost rate, nothing else)
   Loaded by admin-risk-addon.js (admin.html is not edited).
========================================================= */
(() => {
  "use strict";
  const URL_ = "https://ufoulgbiqgjriwapuopc.supabase.co";
  const KEY = "sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA";
  const VIEW = "view-aiprov";
  const NAMES = { groq: "Groq", cloudflare: "Cloudflare", openrouter: "OpenRouter", gemini: "Gemini", openai: "OpenAI", anthropic: "Claude", unknown: "Unknown" };
  const COLORS = { groq: "#f97316", cloudflare: "#fbbf24", openrouter: "#a78bfa", gemini: "#38bdf8", openai: "#34d399", anthropic: "#f472b6", unknown: "#94a3b8" };

  let sb = null, data = null, days = 30, tab = "overview", loadError = "", loaded = false, busy = false;
  let cQuery = "", cProv = "all", cTier = "all", cSort = "tokens";
  let cRows = [], cTotal = 0, cOff = 0, cLoading = false, cErr = "", cLoaded = false, cTimer = null, cSeq = 0;
  const PAGE = 20;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => Number(v) || 0;
  const n0 = (v) => num(v).toLocaleString("en-IN", { maximumFractionDigits: 0 });
  const inr = (v) => {
    if (v === null || v === undefined || v === "") return "—";
    const x = Number(v);
    if (!isFinite(x)) return "—";
    return "₹" + x.toLocaleString("en-IN", { minimumFractionDigits: x !== 0 && Math.abs(x) < 1 ? 4 : 2, maximumFractionDigits: x !== 0 && Math.abs(x) < 1 ? 4 : 2 });
  };
  const nm = (p) => NAMES[p] || String(p || "unknown");
  const col = (p) => COLORS[p] || "#94a3b8";
  const ago = (v) => {
    const d = new Date(v);
    if (!v || isNaN(d)) return "—";
    return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  };
  const per = (a, b) => (num(b) > 0 ? num(a) / num(b) : 0);

  function client() {
    if (sb) return sb;
    if (window.supabaseClient && window.supabaseClient.rpc) return (sb = window.supabaseClient);
    if (window.supabase && typeof window.supabase.createClient === "function") sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    return sb;
  }

  function css() {
    if ($("apStyle")) return;
    const s = document.createElement("style"); s.id = "apStyle";
    s.textContent = `
      #${VIEW} .ap-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
      #${VIEW} .ap-stat{padding:14px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03)}
      #${VIEW} .ap-stat b{display:block;font-size:1.35rem;letter-spacing:-.02em}#${VIEW} .ap-stat span{color:#9ba7b7;font-size:.72rem}
      #${VIEW} .ap-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center}
      #${VIEW} .ap-bar input[type=search],#${VIEW} .ap-bar select{padding:9px 11px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.03);color:#fff;font:inherit}
      #${VIEW} .ap-bar input[type=search]{flex:1 1 200px;min-width:0}
      #${VIEW} .ap-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
      #${VIEW} .ap-tabs button{border:1px solid rgba(255,255,255,.14);background:transparent;color:#c9d3df;border-radius:999px;padding:7px 14px;font:700 .76rem system-ui,sans-serif;cursor:pointer}
      #${VIEW} .ap-tabs button.on{background:#00ff88;color:#06100b;border-color:#00ff88}
      #${VIEW} .ap-card{padding:14px;border:1px solid rgba(255,255,255,.1);border-radius:14px;background:rgba(255,255,255,.02);margin-bottom:10px}
      #${VIEW} .ap-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center}
      #${VIEW} .ap-name{font-weight:700;font-size:.95rem;display:flex;align-items:center;gap:8px}
      #${VIEW} .ap-dot{width:10px;height:10px;border-radius:50%;display:inline-block}
      #${VIEW} .ap-meta{color:#7b8797;font-size:.72rem;margin-top:3px;word-break:break-word}
      #${VIEW} .ap-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:12px}
      #${VIEW} .ap-box{padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.02);min-width:0}
      #${VIEW} .ap-box span{display:block;color:#7b8797;font-size:.68rem;margin-bottom:3px}#${VIEW} .ap-box b{font-size:.98rem}
      #${VIEW} .ap-box small{display:block;color:#9ba7b7;font-size:.68rem;margin-top:2px}
      #${VIEW} .ap-meter{height:8px;border-radius:99px;background:rgba(255,255,255,.07);overflow:hidden;margin-top:12px;display:flex}
      #${VIEW} .ap-rate{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:12px;font-size:.74rem;color:#9ba7b7}
      #${VIEW} .ap-rate input{width:110px;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.03);color:#fff;font:inherit}
      #${VIEW} .ap-rate button,#${VIEW} .ap-bar .btn{border:0;border-radius:8px;padding:7px 12px;font:700 .72rem system-ui,sans-serif;cursor:pointer;background:#00ff88;color:#06100b}
      #${VIEW} .ap-rate button:disabled{opacity:.5;cursor:default}
      #${VIEW} .ap-tblwrap{overflow-x:auto;border:1px solid rgba(255,255,255,.1);border-radius:14px}
      #${VIEW} table.ap-tbl{width:100%;border-collapse:collapse;font-size:.78rem}
      #${VIEW} .ap-pager{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;flex-wrap:wrap}
      #${VIEW} .ap-pager button{border:1px solid rgba(255,255,255,.14);background:transparent;color:#c9d3df;border-radius:9px;padding:8px 14px;font:700 .74rem system-ui,sans-serif;cursor:pointer}
      #${VIEW} .ap-pager button:disabled{opacity:.4;cursor:default}
      #${VIEW} .ap-pager span{color:#9ba7b7;font-size:.74rem}
      #${VIEW} .ap-tbl th{text-align:left;color:#9ba7b7;font-weight:700;font-size:.68rem;letter-spacing:.05em;text-transform:uppercase;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.1);white-space:nowrap}
      #${VIEW} .ap-tbl td{padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.05);vertical-align:top}
      #${VIEW} .ap-tbl tr:last-child td{border-bottom:0}
      #${VIEW} .ap-tbl .r{text-align:right;white-space:nowrap}
      #${VIEW} .ap-chip{padding:2px 9px;border-radius:999px;font-size:.66rem;font-weight:700;border:1px solid rgba(255,255,255,.14);color:#c9d3df;white-space:nowrap}
      #${VIEW} .ap-chip.paid{color:#00ff88;border-color:rgba(0,255,136,.45)}#${VIEW} .ap-chip.free{color:#ff9f43;border-color:rgba(255,159,67,.5)}
      #${VIEW} .ap-days{display:flex;align-items:flex-end;gap:4px;height:170px;padding:8px 4px 0;overflow-x:auto}
      #${VIEW} .ap-day{flex:1 0 18px;max-width:46px;display:flex;flex-direction:column;justify-content:flex-end;height:100%;min-width:18px}
      #${VIEW} .ap-day i{display:block;width:100%}
      #${VIEW} .ap-dlabels{display:flex;gap:4px;padding:4px 4px 0;overflow-x:auto}
      #${VIEW} .ap-dlabels span{flex:1 0 18px;max-width:46px;min-width:18px;text-align:center;color:#7b8797;font-size:.6rem}
      #${VIEW} .ap-legend{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0;font-size:.72rem;color:#c9d3df}
      #${VIEW} .ap-empty{padding:22px;border:1px dashed rgba(255,255,255,.14);border-radius:14px;color:#9ba7b7;text-align:center;font-size:.82rem}
      #${VIEW} .ap-note{padding:12px 14px;border-radius:12px;background:rgba(255,200,87,.07);border:1px solid rgba(255,200,87,.35);color:#ffd98a;font-size:.78rem;line-height:1.55;margin-bottom:12px}
      #${VIEW} .ap-info{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);color:#9ba7b7;font-size:.74rem;line-height:1.55;margin-bottom:12px}
      @media(max-width:900px){#${VIEW} .ap-stats{grid-template-columns:repeat(2,1fr)}#${VIEW} .ap-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:759px){
        #${VIEW} .ap-tblwrap{border:0;overflow:visible}
        #${VIEW} table.ap-tbl{display:block;font-size:.8rem}
        #${VIEW} .ap-tbl thead{display:none}
        #${VIEW} .ap-tbl tbody{display:block}
        #${VIEW} .ap-tbl tr{display:grid;grid-template-columns:1fr 1fr;gap:2px 14px;padding:10px 12px;margin:0 0 8px;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(255,255,255,.02)}
        #${VIEW} .ap-tbl td{display:block;padding:3px 0;border:0;min-width:0;text-align:left;white-space:normal}
        #${VIEW} .ap-tbl td:first-child{grid-column:1/-1;padding-bottom:6px;margin-bottom:2px;border-bottom:1px solid rgba(255,255,255,.08)}
        #${VIEW} .ap-tbl td.r{text-align:left}
        #${VIEW} .ap-tbl td::before{content:attr(data-label);display:block;color:#7b8797;font-size:.6rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;margin:0}
        #${VIEW} .ap-tbl td:first-child::before{content:none}
        #${VIEW} .ap-tbl td:not([data-label])::before{content:none}
        #${VIEW} .ap-wide{grid-column:1/-1}
        #${VIEW} .ap-desk{display:none}
        #${VIEW} .ap-h{margin-top:4px!important}
      }`;
    document.head.appendChild(s);
  }

  /* ---------- data ---------- */
  async function load() {
    const c = client(); if (!c || busy) return;
    busy = true;
    try {
      const r = await c.rpc("admin_ai_provider_usage", { p_days: days });
      if (r.error) throw r.error;
      data = r.data && typeof r.data === "object" ? r.data : null;
      loadError = "";
    } catch (e) {
      data = null;
      loadError = String((e && e.message) || e || "Could not load usage.");
    }
    busy = false;
    loaded = true;
  }

  function totals() {
    const p = (data && data.providers) || [];
    const t = { replies: 0, tokens: 0, cost: 0, costKnown: true, paidR: 0, freeR: 0 };
    p.forEach((x) => {
      t.replies += num(x.replies); t.tokens += num(x.tokens);
      t.paidR += num(x.paid_replies); t.freeR += num(x.free_replies);
      if (x.cost === null || x.cost === undefined) { if (num(x.tokens) > 0) t.costKnown = false; } else t.cost += num(x.cost);
    });
    return t;
  }

  /* ---------- views ---------- */
  function provCard(x) {
    const rate = x.rate;
    const avg = per(x.tokens, x.replies);
    const cpr = x.cost === null || x.cost === undefined ? null : per(x.cost, x.replies);
    const tot = num(x.tokens) || 1;
    const paidPct = (num(x.paid_tokens) / tot) * 100;
    return `<div class="ap-card" data-prov="${esc(x.provider)}">
      <div class="ap-head"><div>
        <div class="ap-name"><span class="ap-dot" style="background:${col(x.provider)}"></span>${esc(nm(x.provider))}</div>
        <div class="ap-meta">${esc(n0(x.clients))} client(s) &middot; last reply ${esc(ago(x.last_used))}</div></div>
      </div>
      <div class="ap-grid">
        <div class="ap-box"><span>Replies</span><b>${esc(n0(x.replies))}</b><small>WhatsApp ${esc(n0(x.whatsapp_replies))} &middot; Instagram ${esc(n0(x.instagram_replies))}</small></div>
        <div class="ap-box"><span>Tokens used</span><b>${esc(n0(x.tokens))}</b><small>${esc(n0(avg))} per reply</small></div>
        <div class="ap-box"><span>Estimated cost</span><b>${esc(inr(x.cost))}</b><small>${cpr === null ? "Set a rate below" : esc(inr(cpr)) + " per reply"}</small></div>
        <div class="ap-box"><span>Paid vs free clients</span><b>${esc(n0(x.paid_replies))} / ${esc(n0(x.free_replies))}</b><small>replies (paid / free)</small></div>
      </div>
      <div class="ap-meter" title="Paid tokens ${esc(n0(x.paid_tokens))}, free tokens ${esc(n0(x.free_tokens))}">
        <i style="width:${paidPct.toFixed(1)}%;background:#00ff88"></i><i style="width:${(100 - paidPct).toFixed(1)}%;background:#ff9f43"></i></div>
      <div class="ap-meta">Green = paid clients' tokens, orange = free clients' tokens</div>
      <div class="ap-rate">Rate: &#8377;<input type="number" min="0" step="any" inputmode="decimal" data-rate-input="${esc(x.provider)}" value="${rate === null || rate === undefined ? "" : esc(rate)}" placeholder="not set"> per 1 million tokens
        <button type="button" data-rate-save="${esc(x.provider)}">Save rate</button></div>
    </div>`;
  }

  function overview() {
    const p = (data && data.providers) || [];
    if (!p.length) return `<div class="ap-empty">No AI replies found in this period.</div>`;
    const sorted = p.slice().sort((a, b) => num(b.replies) - num(a.replies));
    const rows = sorted.map((x) => `<tr>
        <td data-label="Provider"><b><span class="ap-dot" style="background:${col(x.provider)}"></span> ${esc(nm(x.provider))}</b></td>
        <td class="r" data-label="Replies">${esc(n0(x.replies))}</td><td class="r" data-label="Tokens">${esc(n0(x.tokens))}</td><td class="r" data-label="Tokens / reply">${esc(n0(per(x.tokens, x.replies)))}</td>
        <td class="r" data-label="Est. cost">${esc(inr(x.cost))}</td><td class="r" data-label="Cost / reply">${x.cost === null || x.cost === undefined ? "—" : esc(inr(per(x.cost, x.replies)))}</td>
        <td class="r" data-label="Paid replies">${esc(n0(x.paid_replies))}</td><td class="r" data-label="Free replies">${esc(n0(x.free_replies))}</td></tr>`).join("");
    return `<div class="ap-tblwrap ap-desk"><table class="ap-tbl"><thead><tr><th>Provider</th><th class="r">Replies</th><th class="r">Tokens</th><th class="r">Tokens / reply</th><th class="r">Est. cost</th><th class="r">Cost / reply</th><th class="r">Paid replies</th><th class="r">Free replies</th></tr></thead><tbody>${rows}</tbody></table></div>
      <h4 class="ap-h" style="margin:18px 0 10px">Details and cost rates</h4>${sorted.map(provCard).join("")}`;
  }

  function clientRows() {
    if (cErr) return `<div class="ap-note">Could not load clients: ${esc(cErr)}</div>`;
    if (!cLoaded) return `<div class="ap-empty">Loading...</div>`;
    if (!cRows.length) return `<div class="ap-empty">No usage found for these filters.</div>`;
    const rows = cRows.map((r) => `<tr>
        <td data-label="Client"><b>${esc(r.business_name || r.client_id)}</b> <span class="ap-chip ${r.tier === "paid" ? "paid" : "free"}">${r.tier === "paid" ? "Paid" : "Free"}</span><div class="ap-meta">${esc(r.client_id)}</div></td>
        <td data-label="Provider"><span class="ap-dot" style="background:${col(r.provider)}"></span> ${esc(nm(r.provider))}</td>
        <td class="r" data-label="Replies">${esc(n0(r.replies))}</td><td class="r" data-label="Tokens">${esc(n0(r.tokens))}</td>
        <td class="r" data-label="Tokens / reply">${esc(n0(per(r.tokens, r.replies)))}</td><td class="r" data-label="Est. cost">${esc(inr(r.cost))}</td>
        <td data-label="Last reply" class="ap-wide">${esc(ago(r.last_used))}</td></tr>`).join("");
    const from = cOff + 1, to = cOff + cRows.length;
    return `<div class="ap-tblwrap"><table class="ap-tbl"><thead><tr><th>Client</th><th>Provider</th><th class="r">Replies</th><th class="r">Tokens</th><th class="r">Tokens / reply</th><th class="r">Est. cost</th><th>Last reply</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="ap-pager"><button type="button" data-page="prev"${cOff <= 0 || cLoading ? " disabled" : ""}>&larr; Previous</button>
        <span>${esc(n0(from))}–${esc(n0(to))} of ${esc(n0(cTotal))}</span>
        <button type="button" data-page="next"${to >= cTotal || cLoading ? " disabled" : ""}>Next &rarr;</button></div>`;
  }

  async function loadClients() {
    const c = client(); if (!c) return;
    const seq = ++cSeq;
    cLoading = true;
    try {
      const r = await c.rpc("admin_ai_provider_clients", {
        p_days: days, p_search: cQuery.trim() || null, p_provider: cProv === "all" ? null : cProv,
        p_tier: cTier === "all" ? null : cTier, p_sort: cSort, p_limit: PAGE, p_offset: cOff,
      });
      if (seq !== cSeq) return;
      if (r.error) throw r.error;
      const d = r.data || {};
      cRows = Array.isArray(d.rows) ? d.rows : [];
      cTotal = num(d.total);
      cErr = "";
    } catch (e) {
      if (seq !== cSeq) return;
      cRows = []; cTotal = 0;
      cErr = String((e && e.message) || e || "Could not load clients.");
    }
    cLoading = false; cLoaded = true;
    refreshClients();
  }
  function reloadClients(resetPage) {
    if (resetPage) cOff = 0;
    cLoaded = false;
    refreshClients();
    loadClients();
  }

  function clientsView() {
    const provs = ((data && data.providers) || []).map((p) => p.provider).sort();
    return `<div class="ap-bar"><input id="apSearch" type="search" placeholder="Search client name, client ID or provider" value="${esc(cQuery)}">
        <select id="apProv"><option value="all">All providers</option>${provs.map((p) => `<option value="${esc(p)}"${cProv === p ? " selected" : ""}>${esc(nm(p))}</option>`).join("")}</select>
        <select id="apTier">${[["all", "Paid and free"], ["paid", "Paid clients"], ["free", "Free clients"]].map((s) => `<option value="${s[0]}"${cTier === s[0] ? " selected" : ""}>${s[1]}</option>`).join("")}</select>
        <select id="apSort">${[["tokens", "Most tokens"], ["replies", "Most replies"], ["recent", "Most recent"]].map((s) => `<option value="${s[0]}"${cSort === s[0] ? " selected" : ""}>${s[1]}</option>`).join("")}</select></div>
      <div id="apClientList">${clientRows()}</div>`;
  }

  function dailyView() {
    const rows = (data && data.daily) || [];
    if (!rows.length) return `<div class="ap-empty">No AI replies found in this period.</div>`;
    const byDay = {};
    rows.forEach((r) => { const d = String(r.day); (byDay[d] = byDay[d] || []).push(r); });
    const dayKeys = Object.keys(byDay).sort().slice(-45);
    const sums = dayKeys.map((d) => byDay[d].reduce((a, r) => a + num(r.tokens), 0));
    const max = Math.max.apply(null, sums.concat([1]));
    const provs = Array.from(new Set(rows.map((r) => r.provider))).sort();
    const bars = dayKeys.map((d, i) => {
      const segs = byDay[d].slice().sort((a, b) => String(a.provider).localeCompare(String(b.provider))).map((r) => `<i style="height:${(num(r.tokens) / max * 100).toFixed(2)}%;background:${col(r.provider)}" title="${esc(d)} · ${esc(nm(r.provider))}: ${esc(n0(r.replies))} replies, ${esc(n0(r.tokens))} tokens"></i>`).join("");
      return `<div class="ap-day" title="${esc(d)}: ${esc(n0(sums[i]))} tokens">${segs}</div>`;
    }).join("");
    const labels = dayKeys.map((d) => `<span>${esc(d.slice(8, 10))}</span>`).join("");
    const table = dayKeys.slice().reverse().map((d) => {
      const r = byDay[d];
      const rep = r.reduce((a, x) => a + num(x.replies), 0), tok = r.reduce((a, x) => a + num(x.tokens), 0);
      return `<tr><td data-label="Date"><b>${esc(d)}</b></td><td class="r" data-label="Replies">${esc(n0(rep))}</td><td class="r" data-label="Tokens">${esc(n0(tok))}</td><td class="ap-wide" data-label="Replies by provider">${r.slice().sort((a, b) => num(b.replies) - num(a.replies)).map((x) => `${esc(nm(x.provider))} ${esc(n0(x.replies))}`).join(" &middot; ")}</td></tr>`;
    }).join("");
    return `<div class="ap-legend">${provs.map((p) => `<span><span class="ap-dot" style="background:${col(p)}"></span> ${esc(nm(p))}</span>`).join("")}</div>
      <div class="ap-card"><div class="ap-meta">Tokens per day (India date). Hover a bar for details.</div><div class="ap-days">${bars}</div><div class="ap-dlabels">${labels}</div></div>
      <div class="ap-tblwrap"><table class="ap-tbl"><thead><tr><th>Date</th><th class="r">Replies</th><th class="r">Tokens</th><th>Replies by provider</th></tr></thead><tbody>${table}</tbody></table></div>`;
  }

  function render() {
    const v = $(VIEW); if (!v) return;
    const t = totals();
    const body = !loaded ? `<div class="ap-empty">Loading...</div>` : !data ? "" : tab === "clients" ? clientsView() : tab === "daily" ? dailyView() : overview();
    v.innerHTML = `<div class="card">
      <h3>AI Providers</h3>
      <p class="sub">Which AI provider answered how many replies, how many tokens each reply used and the estimated cost. Analysis only: provider order and ON/OFF are not changed from here.</p>
      ${loadError ? `<div class="ap-note">Could not load: ${esc(loadError)}</div>` : ""}
      <div class="ap-bar"><select id="apDays">${[[1, "Last 24 hours"], [7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [365, "Last 1 year"]].map((s) => `<option value="${s[0]}"${days === s[0] ? " selected" : ""}>${s[1]}</option>`).join("")}</select>
        <button class="btn" id="apRefresh" type="button">&#8635; Refresh</button></div>
      <div class="ap-stats">
        <div class="ap-stat"><b>${esc(n0(t.replies))}</b><span>AI replies</span></div>
        <div class="ap-stat"><b>${esc(n0(t.tokens))}</b><span>Tokens used</span></div>
        <div class="ap-stat"><b>${esc(n0(per(t.tokens, t.replies)))}</b><span>Average tokens per reply</span></div>
        <div class="ap-stat"><b>${esc(inr(t.cost))}${t.costKnown ? "" : "+"}</b><span>Estimated cost${t.costKnown ? "" : " (some provider rates not set)"}</span></div>
      </div>
      <div class="ap-tabs"><button type="button" data-tab="overview" class="${tab === "overview" ? "on" : ""}">Providers</button><button type="button" data-tab="clients" class="${tab === "clients" ? "on" : ""}">Clients</button><button type="button" data-tab="daily" class="${tab === "daily" ? "on" : ""}">Day by day</button></div>
      <div class="ap-info">Cost is an estimate: tokens &times; the rate you save for that provider. Free providers are 0. Paid/free is each client's current payment status. A reply is counted when the AI answer is recorded against the client's tokens.</div>
      <div id="apBody">${body}</div></div>`;
  }

  /* ---------- events ---------- */
  async function saveRate(provider, btn) {
    const c = client(); if (!c) return;
    const input = document.querySelector(`#${VIEW} [data-rate-input="${(window.CSS && CSS.escape) ? CSS.escape(provider) : provider}"]`);
    if (!input) return;
    const raw = String(input.value).trim();
    let val = null;
    if (raw !== "") {
      val = Number(raw);
      if (!isFinite(val) || val < 0 || val > 100000) { window.alert("Enter a rate between 0 and 100000, or leave it empty to clear."); return; }
    }
    if (!window.confirm("Save the cost rate for " + nm(provider) + (val === null ? " as not set?" : " as ₹" + val + " per 1 million tokens?") + "\nThis only changes the cost estimate shown here.")) return;
    btn.disabled = true;
    try {
      const r = await c.rpc("admin_ai_provider_rate_set", { p_provider: provider, p_inr_per_million: val });
      if (r.error) throw r.error;
      await load(); render();
    } catch (e) {
      window.alert("Could not save: " + String((e && e.message) || e));
      btn.disabled = false;
    }
  }

  function onClick(e) {
    const t = e.target.closest("[data-tab]");
    if (t) { tab = t.getAttribute("data-tab"); render(); if (tab === "clients" && !cLoaded && !cLoading) loadClients(); return; }
    const rs = e.target.closest("[data-rate-save]");
    if (rs) { saveRate(rs.getAttribute("data-rate-save"), rs); return; }
    const pg = e.target.closest("[data-page]");
    if (pg && !pg.disabled) { cOff = Math.max(0, cOff + (pg.getAttribute("data-page") === "next" ? PAGE : -PAGE)); reloadClients(false); return; }
    if (e.target.id === "apRefresh") { loaded = false; cLoaded = false; render(); load().then(render).then(() => { if (tab === "clients") loadClients(); }); }
  }

  function onChange(e) {
    const id = e.target.id;
    if (id === "apDays") { days = Number(e.target.value) || 30; loaded = false; data = null; cLoaded = false; cOff = 0; render(); load().then(render).then(() => { if (tab === "clients") loadClients(); }); return; }
    if (id === "apProv") { cProv = e.target.value; reloadClients(true); }
    else if (id === "apTier") { cTier = e.target.value; reloadClients(true); }
    else if (id === "apSort") { cSort = e.target.value; reloadClients(true); }
  }
  function refreshClients() { const l = $("apClientList"); if (l) l.innerHTML = clientRows(); }
  function onInput(e) {
    if (e.target.id !== "apSearch") return;
    cQuery = e.target.value;
    clearTimeout(cTimer);
    cTimer = setTimeout(() => reloadClients(true), 350);
  }

  function open() {
    document.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
    $(VIEW).classList.add("active");
    document.querySelectorAll("nav button[data-view]").forEach((x) => x.classList.toggle("active", x.dataset.view === "aiprov"));
    const ti = $("title"); if (ti) ti.textContent = "AI Providers";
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
    sec.addEventListener("change", onChange);
    sec.addEventListener("input", onInput);
    const b = document.createElement("button"); b.type = "button"; b.dataset.view = "aiprov"; b.textContent = "AI Providers";
    nav.insertBefore(b, nav.querySelector('[data-view="settings"]') || nav.querySelector(".logout"));
    b.addEventListener("click", open);
    return true;
  }

  let tries = 0;
  const t = setInterval(() => { tries++; if (create() || tries > 40) clearInterval(t); }, 800);
})();
