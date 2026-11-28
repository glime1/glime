/* GI section 2 — GLIME Action Impact.
 * get_client_action_impact_cards(p_limit) -> approved GLIME actions with before/after numbers.
 * Layout: one plain-language headline first, then a per-channel roll-up, then the individual actions
 * (collapsed). Many actions are the same kind of message, so the roll-up counts actions ("customers went up
 * after 12 of 20 actions") instead of repeating the same business-level number on every card.
 * We never add numbers together across actions (their observation windows overlap) and never claim an
 * action caused a change. Every action still carries an honest verdict (positive / no change / mixed / too early). */
(() => {
  "use strict";
  const { $, $$, esc, isNum, cnt, human, stamp, IC } = GI;
  const LABEL = { customers: "Customers", paidOrders: "Paid orders", revenue: "Revenue", leads: "Leads (unverified)", enquiries: "Enquiries", newCustomers30d: "New customers (30d)" };
  const CH = {
    instagram: { icon: IC.ig, bg: "linear-gradient(135deg,#f9a03f,#e1306c 55%,#833ab4)", name: "Instagram" },
    whatsapp: { icon: IC.wa, bg: "#1fb66a", name: "WhatsApp" }, email: { icon: IC.mail, bg: "#2f7df6", name: "Email" }, other: { icon: IC.spark, bg: "#5b6b7d", name: "Other" }
  };
  const TARGET = { lead: "to a lead", whatsapp_conversation: "in a chat", recipient_snapshot: "to a broadcast list" };
  const F = { status: "all", ch: "all", all: false, open: false };
  const num0 = v => (isNum(v) ? v : 0);
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const chKey = a => { const c = String(a.channel || a.executor_module_slug || "").toLowerCase(); return c.startsWith("instagram") ? "instagram" : c.startsWith("whatsapp") ? "whatsapp" : c.startsWith("email") ? "email" : "other"; };
  const keysOf = a => Array.from(new Set([].concat(a.selected_metrics || [], Object.keys(a.metric_deltas || {})))).filter(k => !(a.baseline_metrics && typeof a.baseline_metrics[k] === "object" && a.baseline_metrics[k] !== null));
  function deltaOf(a, k) {
    const d = a.metric_deltas && a.metric_deltas[k], b = a.baseline_metrics && a.baseline_metrics[k], af = a.after_metrics && a.after_metrics[k];
    if (d && isNum(d.delta)) return d.delta; return isNum(b) && isNum(af) ? af - b : null;
  }
  const fmt = (k, v) => (!isNum(v) ? "—" : k === "revenue" ? GI.money(v) : cnt(v));
  const signed = (k, v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(k, Math.abs(v));

  /* what this action was, in words a client understands */
  const label = a => {
    if (a.executor_action === "message") return ((a.channel || CH[chKey(a)].name) + " message " + (TARGET[a.target_type] || "")).trim();
    return a.title || "GLIME action";
  };

  /* verdict = what we can honestly say about one action */
  function verdict(a) {
    if (a.impact_status === "pending") return a.awaiting_measurement ? { c: "amber", t: "Observation ended — measuring soon" } : { c: "amber", t: "Watching results" };
    if (a.impact_status === "insufficient_data") return { c: "blue", t: "Not enough data to judge fairly" };
    if (a.impact_status !== "measured") return { c: "blue", t: human(a.impact_status) };
    const ks = keysOf(a), ds = ks.map(k => deltaOf(a, k)).filter(isNum);
    if (!ds.length) return { c: "blue", t: "Measured, but no comparable numbers" };
    const pos = ds.some(d => d > 0), neg = ds.some(d => d < 0);
    const tiny = ks.reduce((s, k) => s + Math.abs(num0(a.baseline_metrics && a.baseline_metrics[k])), 0) < 3;
    if (!pos && !neg) return { c: "grey", t: "No visible change" };
    if (pos && !neg) return tiny ? { c: "green", t: "Early positive signal (small numbers)" } : { c: "green", t: "Positive signal" };
    if (neg && !pos) return { c: "red", t: "Negative signal" };
    return { c: "amber", t: "Mixed result" };
  }
  const stat = (a, k) => { const v = deltaOf(a, k); return `<div>${v === null ? `<b class="nil">—</b>` : `<b class="${v > 0 ? "pos" : v < 0 ? "neg" : "nil"}">${v === 0 ? "0" : signed(k, v)}</b>`}<small>${LABEL[k] || human(k)}</small></div>`; };
  const foot = a => [
    a.job_completed_at ? "Sent " + stamp(a.job_completed_at) : "",
    a.impact_status === "measured" ? "Measured " + stamp(a.measured_at) : a.awaiting_measurement ? "Watching ended, measuring soon" : a.observation_until ? "Result expected by " + stamp(a.observation_until) : "Observation window not set"
  ].filter(Boolean).join(" · ");

  /* counts of actions (never sums of business numbers) */
  function tally(list) {
    const t = { n: list.length, M: 0, W: 0, cust: 0, ord: 0, rev: 0, flat: 0, drop: 0, soon: 0, next: null };
    list.forEach(a => {
      if (a.impact_status !== "measured") {
        t.W++;
        if (a.awaiting_measurement) t.soon++;
        else if (a.observation_until && (!t.next || new Date(a.observation_until) < new Date(t.next))) t.next = a.observation_until;
        return;
      }
      t.M++;
      const v = verdict(a);
      if (deltaOf(a, "customers") > 0) t.cust++;
      if (deltaOf(a, "paidOrders") > 0) t.ord++;
      if (deltaOf(a, "revenue") > 0) t.rev++;
      if (v.c === "grey") t.flat++;
      if (v.c === "red" || v.c === "amber") t.drop++;
    });
    return t;
  }

  /* the one-sentence answer the client reads first */
  function headline(t) {
    if (!t.M) {
      const bits = [];
      if (t.soon) bits.push(plural(t.soon, "action finished", "actions finished") + " its watching period and will be measured soon.");
      if (t.next) bits.push("Next result expected by " + stamp(t.next) + ".");
      return { good: false, h: t.W ? plural(t.W, "action is", "actions are") + " being watched. No result yet." : "No result yet.", s: bits.join(" ") };
    }
    const of = n => `${n} of ${t.M} measured actions`;
    const h = t.rev ? `Revenue was higher after ${of(t.rev)}.`
      : t.ord ? `Paid orders were higher after ${of(t.ord)}.`
      : t.cust ? `Customers went up after ${of(t.cust)}, but no extra paid orders or revenue were recorded.`
      : `No visible change after ${plural(t.M, "measured action", "measured actions")} so far.`;
    const bits = [`${t.M} measured, ${t.W} still being watched.`];
    if (t.drop) bits.push(plural(t.drop, "action showed", "actions showed") + " a drop or a mixed result.");
    if (t.next) bits.push("Next result expected by " + stamp(t.next) + ".");
    return { good: !!(t.rev || t.ord), h, s: bits.join(" ") };
  }

  function visible(list) {
    const q = GI.S.q.toLowerCase();
    return list.filter(a => (!q || (label(a) + " " + (a.channel || "")).toLowerCase().includes(q))
      && (F.status === "all" || (F.status === "measured" ? a.impact_status === "measured" : a.impact_status !== "measured"))
      && (F.ch === "all" || chKey(a) === F.ch));
  }

  function render(b, st) {
    const all = st.data || [];
    if (!all.length) { b.innerHTML = `<div class="gi-state">No approved actions have been measured yet. Results appear here after a GLIME action runs and its observation window ends.</div>`; return; }
    const t = tally(all), hd = headline(t), of = n => (t.M ? `after ${n} of ${t.M}` : "none measured yet");
    const strip = [["Measured", t.M, "", "actions"], ["Waiting", t.W, "amber", t.soon ? t.soon + " measuring soon" : "being watched"],
      ["Customers up", t.cust, t.cust ? "green" : "", of(t.cust)], ["Paid orders up", t.ord, t.ord ? "green" : "", of(t.ord)], ["Revenue up", t.rev, t.rev ? "green" : "", of(t.rev)]]
      .map(([l, v, c, e]) => `<div class="gi-mini ${c}"><small>${l}</small><b>${v}</b><em>${e}</em></div>`).join("");
    const chs = Array.from(new Set(all.map(chKey)));
    const rolls = chs.map(k => {
      const c = CH[k], g = tally(all.filter(a => chKey(a) === k)), row = (l, v) => `<div class="gi-kv"><span>${l}</span><b>${v}</b></div>`;
      return `<div class="gi-ch"><div class="gi-ch-h"><span class="lg" style="background:${c.bg}">${c.icon}</span><b>${c.name}</b></div>
        ${row("Actions", g.n)}${row("Measured", g.M)}${row("Still watching", g.W)}
        ${g.M ? row("Customers up after", `${g.cust} of ${g.M}`) + row("Paid orders up after", `${g.ord} of ${g.M}`) + row("Revenue up after", `${g.rev} of ${g.M}`) + row("No visible change", `${g.flat} of ${g.M}`) + (g.drop ? row("Drop or mixed", `${g.drop} of ${g.M}`) : "") : ""}</div>`;
    }).join("");
    const open = F.open || !!GI.S.q;
    let more = "";
    if (open) {
      const list = visible(all), shown = F.all ? list : list.slice(0, 6);
      const chips = (items, cur, key) => items.map(([v, l]) => `<button type="button" class="${cur === v ? "on" : ""}" data-f="${key}:${v}">${l}</button>`).join("");
      const cards = shown.map(a => {
        const c = CH[chKey(a)], v = verdict(a), ks = keysOf(a), pri = ks.filter(k => ["customers", "paidOrders", "revenue"].includes(k)), use = pri.length ? pri : ks.slice(0, 3);
        return `<article class="gi-imp ${a.impact_status === "measured" ? "measured" : ""}"><div class="gi-imp-h"><span class="lg" style="background:${c.bg}">${c.icon}</span><b>${esc(label(a))}</b></div>
          <div class="gi-verdict ${v.c}"><i></i>${esc(v.t)}</div>
          ${a.impact_status === "measured" ? `<div class="gi-stats">${use.slice(0, 3).map(k => stat(a, k)).join("")}</div>` : ""}
          <div class="gi-imp-f">${esc(foot(a))}</div><button class="gi-btn" type="button" data-id="${esc(a.impact_id)}">View details →</button></article>`;
      }).join("");
      more = `<div class="gi-filters"><div class="gi-chips">${chips([["all", "All"], ["measured", "Measured"], ["waiting", "Waiting"]], F.status, "status")}</div>
          ${chs.length > 1 ? `<div class="gi-chips">${chips([["all", "Any channel"]].concat(chs.map(k => [k, CH[k].name])), F.ch, "ch")}</div>` : ""}</div>
        ${shown.length ? `<div class="gi-imp-grid">${cards}</div>` : `<div class="gi-state">No actions match these filters.</div>`}
        ${list.length > 6 ? `<button class="gi-link gi-more-btn" type="button" id="giImpAll">${F.all ? "Show less" : `Show all ${list.length} actions`} →</button>` : ""}`;
    }
    b.innerHTML = `<div class="gi-advice${hd.good ? " good" : ""}" style="margin:0 0 12px"><b>${esc(hd.h)}</b>${hd.s ? `<br><span>${esc(hd.s)}</span>` : ""}</div>
      <div class="gi-minis five">${strip}</div>
      <div class="gi-chgrid">${rolls}</div>
      <p class="gi-hint">These are counts of actions, not money. Several actions run in the same period, so their changes overlap and are not added together. A change after an action does not by itself prove the action caused it.</p>
      ${GI.S.q ? "" : `<button class="gi-link gi-more-btn" type="button" id="giImpOpen">${F.open ? "Hide individual actions" : `See each action (${all.length})`} ${F.open ? "↑" : "→"}</button>`}
      ${more}`;
    $$("[data-f]", b).forEach(x => { x.onclick = () => { const [k, v] = x.dataset.f.split(":"); F[k] = v; GI.redraw("impact"); }; });
    const op = $("#giImpOpen", b); if (op) op.onclick = () => { F.open = !F.open; GI.redraw("impact"); };
    const all2 = $("#giImpAll", b); if (all2) all2.onclick = () => { F.all = !F.all; GI.redraw("impact"); };
    $$(".gi-btn[data-id]", b).forEach(x => { x.onclick = () => modal(all.find(a => String(a.impact_id) === x.dataset.id)); });
  }

  function modal(a) {
    if (!a) return; const v = verdict(a);
    const rows = keysOf(a).map(k => { const d = deltaOf(a, k), bs = a.baseline_metrics && a.baseline_metrics[k], af = a.after_metrics && a.after_metrics[k];
      return `<div class="row"><span>${esc(LABEL[k] || human(k))}</span><b>${fmt(k, bs)} → ${fmt(k, af)} <em class="${d > 0 ? "" : "neg"}">${d === null ? "" : (d > 0 ? "+" : d < 0 ? "−" : "") + fmt(k, Math.abs(d))}</em></b></div>`; }).join("");
    const md = GI.modal(`<h3>${esc(label(a))}</h3><div class="gi-verdict ${v.c}"><i></i>${esc(v.t)}</div>
      <p>${a.job_completed_at ? "Action completed " + esc(stamp(a.job_completed_at)) + ". " : ""}${a.observation_days ? `Watched for ${esc(a.observation_days)} days${a.observation_until ? " (until " + esc(stamp(a.observation_until)) + ")" : ""}.` : ""}</p>
      <p class="gi-hint">Before → after numbers are for your whole business in that period, not only for this one message.</p>
      ${rows || "<p>No measured values yet.</p>"}
      <p class="gi-hint">${esc(a.causality_note || "Observed change after an action does not by itself prove the action caused it.")}</p>
      <button class="gi-ask wide" type="button" id="giImpAsk"><img class="gi-av" src="${GI.ANAYA_IMG}" alt="" width="20" height="20"><span>Ask Anaya about this action</span></button>`);
    $("#giImpAsk", md).onclick = () => {
      GI.closeModal();
      GI.askAnaya("impact", { question: `Explain the result of the action "${label(a)}" and tell me what to do next.`, lines: [`Action: ${label(a)}`, `Verdict: ${v.t}`].concat(keysOf(a).map(k => `${LABEL[k] || human(k)}: ${fmt(k, a.baseline_metrics && a.baseline_metrics[k])} before, ${fmt(k, a.after_metrics && a.after_metrics[k])} after`)) });
    };
  }

  GI.on("search", () => { if (GI.st.impact.s === "ok") GI.redraw("impact"); });
  GI.register({
    id: "impact", order: 2, short: "Action Impact", icon: IC.target, title: "GLIME Action Impact", sub: "What happened after GLIME's approved actions", rpc: "get_client_action_impact_cards",
    load: async () => { const d = await GI.rpc("get_client_action_impact_cards", { p_limit: 50 }); return Array.isArray(d) ? d : []; },
    render,
    context: st => {
      const all = st.data || [], t = tally(all);
      return [`Approved actions tracked: ${all.length} (${t.M} measured, ${t.W} still being watched)`, `Customers went up after ${t.cust} of ${t.M} measured actions`, `Paid orders went up after ${t.ord} of ${t.M}`, `Revenue went up after ${t.rev} of ${t.M}`]
        .concat(all.slice(0, 6).map(a => `${label(a)}: ${verdict(a).t}`));
    }
  });
})();
