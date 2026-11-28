/* GI section 2 — GLIME Action Impact.
 * get_client_action_impact_cards(p_limit) -> approved GLIME actions with before/after numbers.
 *
 * Goal: show the impact directly. Many actions are the same kind of message and are measured over the same
 * window, so they share the same before/after business numbers. We group them by that window and show ONE card
 * per window: "9 Nov -> 16 Nov, after 3 WhatsApp messages: leads +7, customers +5, paid orders 0, revenue 0".
 * Only the four numbers a client understands are shown. "newCustomers30d" is a rolling 30-day count that falls
 * on its own when old customers age out, so it is never used to call a result bad.
 * The numbers are for the whole business in that window. We never add them across windows (windows overlap)
 * and never claim an action caused a change. */
(() => {
  "use strict";
  const { $, $$, esc, isNum, cnt, stamp, dayLabel, IC } = GI;
  const SHOW = [["leads", "Leads"], ["customers", "Customers"], ["paidOrders", "Paid orders"], ["revenue", "Revenue"]];
  const NOUN = { leads: "new leads", customers: "new customers", paidOrders: "paid orders", revenue: "revenue" };
  const CH = {
    instagram: { icon: IC.ig, bg: "linear-gradient(135deg,#f9a03f,#e1306c 55%,#833ab4)", name: "Instagram" },
    whatsapp: { icon: IC.wa, bg: "#1fb66a", name: "WhatsApp" }, email: { icon: IC.mail, bg: "#2f7df6", name: "Email" }, other: { icon: IC.spark, bg: "#5b6b7d", name: "Other" }
  };
  const TARGET = { lead: "to a lead", whatsapp_conversation: "in a chat", recipient_snapshot: "to a broadcast list" };
  const F = { all: false };
  const SHOWN = 4;
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const day = v => (v ? String(v).slice(0, 10) : "");
  const chKey = a => { const c = String(a.channel || a.executor_module_slug || "").toLowerCase(); return c.startsWith("instagram") ? "instagram" : c.startsWith("whatsapp") ? "whatsapp" : c.startsWith("email") ? "email" : "other"; };
  const fmt = (k, v) => (!isNum(v) ? "—" : k === "revenue" ? GI.money(v) : cnt(v));
  const signed = (k, v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(k, Math.abs(v));

  /* before / after / change of one metric for one action */
  const dm = (a, k) => (a.metric_deltas && typeof a.metric_deltas[k] === "object" && a.metric_deltas[k]) || null;
  const rawBase = (a, k) => (a.baseline_metrics && isNum(a.baseline_metrics[k]) ? a.baseline_metrics[k] : null);
  const rawAfter = (a, k) => (a.after_metrics && isNum(a.after_metrics[k]) ? a.after_metrics[k] : null);
  const before = (a, k) => { const d = dm(a, k); return d && isNum(d.before) ? d.before : rawBase(a, k); };
  const after = (a, k) => { const d = dm(a, k); return d && isNum(d.after) ? d.after : rawAfter(a, k); };
  const deltaOf = (a, k) => { const d = dm(a, k); if (d && isNum(d.delta)) return d.delta; const b = before(a, k), af = after(a, k); return isNum(b) && isNum(af) ? af - b : null; };

  /* what one action was, in plain words */
  const label = a => (a.executor_action === "message" ? ((a.channel || CH[chKey(a)].name) + " message " + (TARGET[a.target_type] || "")).trim() : a.title || "GLIME action");

  /* actions that share a before/after window share the same numbers -> one group */
  function groupsOf(list) {
    const map = new Map();
    list.filter(a => a.impact_status === "measured").forEach(a => {
      const start = (a.baseline_metrics && a.baseline_metrics.captured_at) || a.job_completed_at || a.created_at;
      const end = (a.after_metrics && a.after_metrics.captured_at) || a.measured_at;
      const key = day(start) + "|" + day(end);
      if (!map.has(key)) map.set(key, { key, start, end, list: [] });
      map.get(key).list.push(a);
    });
    return Array.from(map.values()).sort((x, y) => new Date(y.end) - new Date(x.end));
  }
  const who = g => {
    const c = {}; g.list.forEach(a => { const k = chKey(a); c[k] = (c[k] || 0) + 1; });
    const msg = g.list.every(a => a.executor_action === "message"), n = g.list.length;
    return Object.keys(c).map(k => `${c[k]} ${CH[k].name}`).join(" + ") + (msg ? (n === 1 ? " message" : " messages") : (n === 1 ? " action" : " actions"));
  };
  const range = g => `${dayLabel(g.start)} → ${dayLabel(g.end)}`;
  /* the channel used most in a group (for the card logo) */
  const mainCh = g => { const c = {}; g.list.forEach(a => { const k = chKey(a); c[k] = (c[k] || 0) + 1; }); return Object.keys(c).sort((x, y) => c[y] - c[x])[0] || "other"; };

  /* one plain sentence for the result of a window */
  function line(a) {
    const up = [], down = [];
    SHOW.forEach(([k]) => {
      const v = deltaOf(a, k);
      if (!isNum(v) || v === 0) return;
      (v > 0 ? up : down).push(k === "revenue" ? `${fmt(k, Math.abs(v))} ${NOUN[k]}` : `${cnt(Math.abs(v))} ${NOUN[k]}`);
    });
    const bits = [];
    if (up.length) bits.push(up.join(", ").replace(/^./, c => c.toUpperCase()) + ".");
    if (down.length) bits.push("Down: " + down.join(", ") + ".");
    if (!up.length && !down.length) bits.push("No visible change in leads, customers, paid orders or revenue.");
    else if (deltaOf(a, "paidOrders") === 0 && deltaOf(a, "revenue") === 0) bits.push("No paid orders or revenue yet.");
    return bits.join(" ");
  }
  const stat = (a, k, l) => { const v = deltaOf(a, k); return `<div>${v === null ? `<b class="nil">—</b>` : `<b class="${v > 0 ? "pos" : v < 0 ? "neg" : "nil"}">${v === 0 ? "0" : signed(k, v)}</b>`}<small>${l}</small></div>`; };

  /* actions still being watched */
  function waitingNote(all) {
    const w = all.filter(a => a.impact_status !== "measured");
    if (!w.length) return "";
    const soon = w.filter(a => a.awaiting_measurement).length;
    const next = w.filter(a => !a.awaiting_measurement && a.observation_until).map(a => a.observation_until).sort()[0];
    return plural(w.length, "action is", "actions are") + " still being watched" + (soon ? ` (${soon} will be measured soon)` : "") + (next ? ". Next result expected by " + stamp(next) : "") + ".";
  }

  function render(b, st) {
    const all = st.data || [];
    if (!all.length) { b.innerHTML = `<div class="gi-state">No approved actions have been measured yet. Results appear here after a GLIME action runs and its observation window ends.</div>`; return; }
    const q = GI.S.q.toLowerCase(), gs = groupsOf(all), wn = waitingNote(all);
    const list = gs.filter(g => !q || (who(g) + " " + range(g)).toLowerCase().includes(q)), shown = F.all || q ? list : list.slice(0, SHOWN);
    const cards = shown.map(g => {
      const a = g.list[0], first = gs[0] && gs[0].key === g.key, c = CH[mainCh(g)];
      return `<article class="gi-imp measured"><div class="gi-imp-h"><span class="lg" style="background:${c.bg}">${c.icon}</span><b>${first ? "Latest · " : ""}${esc(range(g))}</b></div>
        <p class="gi-sum">${esc(line(a))}</p>
        <div class="gi-stats four">${SHOW.map(([k, l]) => stat(a, k, l)).join("")}</div>
        <div class="gi-imp-f">After ${esc(who(g))}</div>
        <button class="gi-btn" type="button" data-g="${esc(g.key)}">View details →</button></article>`;
    }).join("");
    b.innerHTML = `${wn ? `<div class="gi-advice" style="margin:0 0 12px"><span>${esc(wn)}</span></div>` : ""}
      ${gs.length ? (shown.length ? `<div class="gi-imp-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))">${cards}</div>` : `<div class="gi-state">No results match your search.</div>`)
        : `<div class="gi-state">No action has been measured yet. The first result appears here when its watching period ends.</div>`}
      ${!q && list.length > SHOWN ? `<button class="gi-link gi-more-btn" type="button" id="giImpAll">${F.all ? "Show fewer results" : `Show earlier results (${list.length - SHOWN} more)`} →</button>` : ""}
      <p class="gi-hint">Numbers are for your whole business in that period. They show what happened after GLIME's messages, not proof that the messages caused it. Leads are new contacts and are not verified.</p>`;
    const all2 = $("#giImpAll", b); if (all2) all2.onclick = () => { F.all = !F.all; GI.redraw("impact"); };
    $$(".gi-btn[data-g]", b).forEach(x => { x.onclick = () => modal(gs.find(g => g.key === x.dataset.g)); });
  }

  function modal(g) {
    if (!g) return; const a = g.list[0];
    const rows = SHOW.map(([k, l]) => { const d = deltaOf(a, k);
      return `<div class="row"><span>${l}</span><b>${fmt(k, before(a, k))} → ${fmt(k, after(a, k))} <em class="${d > 0 ? "" : d < 0 ? "neg" : ""}">${d === null || d === 0 ? "" : signed(k, d)}</em></b></div>`; }).join("");
    const acts = g.list.slice(0, 8).map(x => `<li><span>${esc(label(x))}</span><span>${x.job_completed_at ? "Sent " + esc(stamp(x.job_completed_at)) : ""}</span></li>`).join("");
    const md = GI.modal(`<h3>${esc(range(g))}</h3><p>${esc(line(a))}</p>${rows}
      <h4 class="gi-h3">Actions in this result (${g.list.length})</h4><ul class="gi-plain">${acts}</ul>${g.list.length > 8 ? `<p class="gi-hint">and ${g.list.length - 8} more</p>` : ""}
      <p class="gi-hint">Before → after numbers are for your whole business between ${esc(stamp(g.start))} and ${esc(stamp(g.end))}, not only for these messages.</p>
      <p class="gi-hint">${esc(a.causality_note || "Observed change after an action does not by itself prove the action caused it.")}</p>
      <button class="gi-ask wide" type="button" id="giImpAsk"><img class="gi-av" src="${GI.ANAYA_IMG}" alt="" width="20" height="20"><span>Ask Anaya about this result</span></button>`);
    $("#giImpAsk", md).onclick = () => {
      GI.closeModal();
      GI.askAnaya("impact", { question: `Explain this result (${range(g)}, after ${who(g)}) and tell me what to do next.`, lines: [`Period: ${range(g)}`, `After: ${who(g)}`].concat(SHOW.map(([k, l]) => `${l}: ${fmt(k, before(a, k))} before, ${fmt(k, after(a, k))} after`)) });
    };
  }

  GI.on("search", () => { if (GI.st.impact.s === "ok") GI.redraw("impact"); });
  GI.register({
    id: "impact", order: 2, short: "Action Impact", icon: IC.target, title: "GLIME Action Impact", sub: "What changed in your business after GLIME's approved actions", rpc: "get_client_action_impact_cards",
    load: async () => { const d = await GI.rpc("get_client_action_impact_cards", { p_limit: 50 }); return Array.isArray(d) ? d : []; },
    render,
    context: st => {
      const all = st.data || [], gs = groupsOf(all), wn = waitingNote(all);
      return [`Approved actions tracked: ${all.length}`].concat(wn ? [wn] : [], gs.slice(0, 3).map(g => `${range(g)} after ${who(g)}: ${line(g.list[0])}`));
    }
  });
})();
