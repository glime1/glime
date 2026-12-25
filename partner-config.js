/* =========================================================
   GLIME PARTNER PROGRAM — shared configuration
   Single source of truth for the partner landing page,
   partner dashboard and partner documentation.
   Change a number here and all three pages update.
========================================================= */
window.GLIME_PARTNER = {
  supabaseUrl: "https://ufoulgbiqgjriwapuopc.supabase.co",
  supabaseKey: "sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA",

  referralBase: "https://glime.online/",

  pages: {
    landing: "partner.html",
    dashboard: "partner-dashboard.html",
    docs: "partner-docs.html"
  },

  program: {
    name: "GLIME Partner Program",
    /* Rewards are GLIME tokens only, never money. Keep equal to
       first_tokens / monthly_tokens in glime_partner_program_settings. */
    firstTokens: 10000000,   /* 1 crore: referred customer first pays */
    monthlyTokens: 1000000,  /* 10 lakh: every month they stay paid */
    cookieDays: 60,
    plans: [
      { key: "growth", name: "GLIME Growth", monthly: 299 },
      { key: "omni",   name: "GLIME Omni",   monthly: 1499 }
    ]
  },

  /* Agency program. Keep these numbers equal to glime_agency_settings in
     Supabase. The public agency page uses them; the dashboard uses the
     live values returned by agency_get_dashboard() where available. */
  agency: {
    name: "GLIME Agency Program",
    pages: { landing: "agency.html", dashboard: "agency-dashboard.html" },
    termsVersion: "v1",
    graceDays: 7,
    minTopup: 1000,
    lowBalance: 500,
    tiers: [
      { name: "Starter", minClients: 0,  discount: 20 },
      { name: "Growth",  minClients: 10, discount: 25 },
      { name: "Scale",   minClients: 30, discount: 30 }
    ],
    roles: [
      { key: "manager", name: "Manager", desc: "clients and plans, no wallet or team" },
      { key: "staff",   name: "Staff",   desc: "view and set up clients" },
      { key: "viewer",  name: "Viewer",  desc: "read only" }
    ]
  }
};

/* Small helpers shared by the partner pages */
window.GLIME_PARTNER.util = {
  inr: function (n) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency", currency: "INR", maximumFractionDigits: 0
    }).format(Number(n) || 0);
  },
  num: function (n) {
    return new Intl.NumberFormat("en-IN").format(Number(n) || 0);
  },
  date: function (v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d)) return "—";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  },
  esc: function (s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  },
  /* 10000000 -> "1 crore", 1000000 -> "10 lakh" */
  tokens: function (n) {
    n = Number(n) || 0;
    var f = function (v) { return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(v); };
    if (n >= 1e7) return f(n / 1e7) + " crore";
    if (n >= 1e5) return f(n / 1e5) + " lakh";
    return f(n);
  }
};

/* Agency pages: load the "documents requested by admin" panel */
(function () {
  if (!/\/agency(-dashboard)?(\.html)?\/?$/.test(location.pathname)) return;
  var s = document.createElement("script");
  s.src = "agency-docs.js";
  s.defer = true;
  document.head.appendChild(s);
})();
