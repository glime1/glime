/* =========================================================
   GLIME PARTNER LANDING PAGE
   - fills program numbers from partner-config.js
   - token estimator
   - "Continue with Google" sign-up / sign-in
========================================================= */
(function () {
  "use strict";

  var C = window.GLIME_PARTNER;
  if (!C) return;
  var P = C.program, U = C.util;

  /* ---------- fill program numbers ---------- */
  var values = {
    cookieDays: P.cookieDays,
    firstTokens: U.tokens(P.firstTokens),
    monthlyTokens: U.tokens(P.monthlyTokens)
  };
  document.querySelectorAll("[data-cfg]").forEach(function (el) {
    var k = el.getAttribute("data-cfg");
    if (values[k] != null) el.textContent = values[k];
  });

  /* ---------- token estimator ---------- */
  var range = document.getElementById("calcCustomers");
  if (range) {
    var calc = function () {
      var n = Number(range.value) || 0;
      document.getElementById("calcCustomersOut").textContent = n;
      document.getElementById("calcFirst").textContent = U.tokens(n * P.firstTokens);
      document.getElementById("calcYear").textContent = U.tokens(n * (P.firstTokens + 11 * P.monthlyTokens));
    };
    range.addEventListener("input", calc);
    calc();
  }

  /* ---------- Google sign-in ---------- */
  var sb = null;
  try {
    if (window.supabase && C.supabaseUrl) {
      sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
  } catch (e) { sb = null; }

  var buttons = document.querySelectorAll(".js-google-signin");
  var labels = document.querySelectorAll(".js-google-label");
  var msg = document.querySelector(".js-join-msg");
  var note = document.querySelector(".js-session-note");
  var noteEmail = document.querySelector(".js-session-email");
  var switchBtn = document.querySelector(".js-switch-account");
  var hasSession = false;

  function dashboardUrl() {
    return new URL(C.pages.dashboard, window.location.href).href;
  }
  function setLabel(text) { labels.forEach(function (l) { l.textContent = text; }); }
  function setBusy(busy) { buttons.forEach(function (b) { b.disabled = !!busy; }); }
  function showMsg(text) {
    if (!msg) return;
    msg.textContent = text;
    msg.hidden = !text;
  }

  /* An OAuth failure comes back to this page with an error in the URL. */
  (function readOAuthError() {
    var q = new URLSearchParams(window.location.search);
    var h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    var d = q.get("error_description") || h.get("error_description");
    if (d) {
      showMsg("Google sign-in could not be completed: " + d.replace(/\+/g, " ") + ". Please try again.");
      try { history.replaceState(null, "", window.location.pathname); } catch (e) {}
    }
  })();

  async function checkSession() {
    if (!sb) return;
    try {
      var res = await sb.auth.getSession();
      var s = res && res.data && res.data.session;
      if (s && s.user) {
        hasSession = true;
        setLabel("Open my partner dashboard");
        if (note) {
          note.hidden = false;
          if (noteEmail) noteEmail.textContent = s.user.email || "your account";
        }
      }
    } catch (e) { /* stay on the sign-in state */ }
  }

  async function startGoogle() {
    showMsg("");
    if (!sb) {
      showMsg("Sign-in is not available right now. Please refresh the page and try again.");
      return;
    }
    if (hasSession) {
      window.location.href = dashboardUrl();
      return;
    }
    setBusy(true);
    setLabel("Opening Google...");
    try {
      try { localStorage.setItem("glime_partner_intent", "1"); } catch (e) {}
      var res = await sb.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: dashboardUrl(),
          queryParams: { prompt: "select_account" }
        }
      });
      if (res && res.error) throw res.error;
      /* On success the browser is redirected to Google. */
    } catch (err) {
      console.error("Partner Google sign-in error:", err);
      showMsg("We could not start Google sign-in. Please check your connection and try again.");
      setBusy(false);
      setLabel(hasSession ? "Open my partner dashboard" : "Continue with Google");
    }
  }

  buttons.forEach(function (b) { b.addEventListener("click", startGoogle); });

  if (switchBtn) {
    switchBtn.addEventListener("click", async function () {
      try { await sb.auth.signOut(); } catch (e) {}
      hasSession = false;
      if (note) note.hidden = true;
      setLabel("Continue with Google");
    });
  }

  /* If the browser restores this page from the back/forward cache after
     the Google redirect, make sure the buttons are usable again. */
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) {
      setBusy(false);
      setLabel(hasSession ? "Open my partner dashboard" : "Continue with Google");
    }
  });

  checkSession();
})();
