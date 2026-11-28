/* GI section 2 — GLIME Impact.
 * Three plain numbers for the selected date range, nothing else:
 *   1. People   - new leads that came in through GLIME's channels (WhatsApp, Instagram, Voice AI)
 *   2. Time     - estimated time saved = AI replies x MIN_PER_REPLY minutes (an estimate, always labelled so)
 *   3. Revenue  - payments collected on orders that came through those same channels
 * Source: get_growth_channel_roi(p_range) -> { meta:{currency}, channels:[{ channel, leads, revenue|null, ai_messages|null, ... }] }
 * Revenue stays "Not tracked" when the client has no payment records. We never claim GLIME alone caused a sale. */
(() => {
  "use strict";
  const { esc, isNum, num, sum, cnt, IC, RANGES } = GI;
  const MIN_PER_REPLY = 2;
  const CH = { whatsapp: "WhatsApp", instagram: "Instagram", voice: "Voice AI" };
  const own = d => ((d && d.channels) || []).filter(c => CH[String(c.channel).toLowerCase()]);
  const nameOf = c => CH[String(c.channel).toLowerCase()];
  const dur = m => (m < 60 ? Math.round(m) + " min" : Math.floor(m / 60) + " h" + (Math.round(m) % 60 ? " " + (Math.round(m) % 60) + " min" : ""));
  const parts = (rows, f) => rows.filter(r => isNum(r[1]) && r[1] > 0).map(r => `${r[0]} ${f(r[1])}`).join(" · ");

  function calc(d) {
    const chs = own(d), cur = (d && d.meta && d.meta.currency) || undefined;
    const people = chs.map(c => [nameOf(c), num(c.leads) || 0]);
    const replies = chs.map(c => [nameOf(c), num(c.ai_messages) || 0]);
    const rev = chs.map(c => [nameOf(c), num(c.revenue)]);
    const nPeople = sum(people.map(r => r[1])), nReplies = sum(replies.map(r => r[1]));
    return { cur, people, replies, rev, nPeople, nReplies, minutes: nReplies * MIN_PER_REPLY, revKnown: ((d && d.channels) || []).some(c => isNum(num(c.revenue))), nRev: sum(rev.map(r => (isNum(r[1]) ? r[1] : 0))) };
  }

  const deco = `<svg class="deco" width="30" height="24" viewBox="0 0 30 24" fill="currentColor" opacity=".85"><rect x="2" y="12" width="5" height="10" rx="1.5"/><rect x="12" y="6" width="5" height="16" rx="1.5"/><rect x="22" y="1" width="5" height="21" rx="1.5"/></svg>`;
  const tile = (cls, icon, value, label, sub) => `<div class="gi-kpi ${cls}"><div class="ic">${icon}</div>${value}<div class="l">${label}</div><div class="d"><small>${esc(sub)}</small></div>${deco}</div>`;

  function render(b, st) {
    const c = calc(st.data), R = RANGES[GI.S.key];
    const tiles = [
      tile("k-purple", IC.users, `<div class="v">${cnt(c.nPeople)}</div>`, "People GLIME chatted with", parts(c.people, cnt) || "No new people in this range"),
      tile("k-orange", IC.clock, `<div class="v">${c.nReplies ? dur(c.minutes) : "0 min"}</div>`, "Time saved (estimate)", c.nReplies ? `${cnt(c.nReplies)} AI replies × ${MIN_PER_REPLY} min each` : "No AI replies in this range"),
      tile("k-green", IC.rupee, c.revKnown ? `<div class="v">${esc(GI.money(c.nRev, c.cur))}</div>` : `<div class="v small">Not tracked</div>`, "Revenue made", c.revKnown ? (parts(c.rev, v => GI.money(v, c.cur, true)) || "No payments collected in this range") : "Payment tracking is not set up yet")
    ].join("");
    const none = !c.nPeople && !c.nReplies && !(c.nRev > 0);
    b.innerHTML = `<div class="gi-kpis" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))">${tiles}</div>
      ${none ? `<p class="gi-note">Nothing recorded ${esc(R.title)} yet. Try a longer date range.</p>` : ""}
      <p class="gi-hint">People = new leads from WhatsApp, Instagram and Voice AI. Time saved is an estimate: AI replies × ${MIN_PER_REPLY} minutes each. Revenue = payments collected on orders that came through these channels; it does not prove GLIME alone made the sale.</p>`;
  }

  GI.register({
    id: "impact", order: 2, short: "GLIME Impact", icon: IC.target, title: "GLIME Impact", ranged: true,
    sub: () => `What GLIME did for your business ${RANGES[GI.S.key].title}`,
    rpc: "get_growth_channel_roi",
    load: async key => { const d = await GI.rpc("get_growth_channel_roi", { p_range: key }); return d && typeof d === "object" ? d : { channels: [] }; },
    render,
    context: st => {
      const c = calc(st.data);
      return [`People GLIME chatted with (new leads from WhatsApp, Instagram, Voice AI): ${cnt(c.nPeople)}`, `Estimated time saved: ${c.nReplies ? dur(c.minutes) : "0 min"} (${cnt(c.nReplies)} AI replies × ${MIN_PER_REPLY} min)`,
        `Revenue from these channels: ${c.revKnown ? GI.money(c.nRev, c.cur) : "not tracked"}`];
    }
  });
})();
