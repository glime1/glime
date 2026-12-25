/* =========================================================
   GLIME PARTNER GUIDE
   - fills token numbers from partner-config.js
   - table of contents highlight while scrolling
   - search across sections
========================================================= */
(function () {
  "use strict";

  var C = window.GLIME_PARTNER;
  if (!C) return;
  var P = C.program, U = C.util;

  /* ---------- program numbers ---------- */
  var values = {
    cookieDays: P.cookieDays,
    firstTokens: U.tokens(P.firstTokens),
    monthlyTokens: U.tokens(P.monthlyTokens)
  };
  document.querySelectorAll("[data-cfg]").forEach(function (el) {
    var k = el.getAttribute("data-cfg");
    if (values[k] != null) el.textContent = values[k];
  });

  /* ---------- scroll spy ---------- */
  var sections = Array.prototype.slice.call(document.querySelectorAll(".doc"));
  var links = Array.prototype.slice.call(document.querySelectorAll("#toc a"));

  function setActive(id) {
    links.forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("href") === "#" + id);
    });
  }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) setActive(e.target.id); });
    }, { rootMargin: "-20% 0px -70% 0px" });
    sections.forEach(function (s) { io.observe(s); });
  }
  setActive((window.location.hash || "#overview").slice(1));

  /* ---------- search ---------- */
  var input = document.getElementById("docSearch");
  var none = document.getElementById("noResults");
  if (input) {
    input.addEventListener("input", function () {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      sections.forEach(function (s) {
        var hit = !q || s.textContent.toLowerCase().indexOf(q) > -1;
        s.hidden = !hit;
        if (hit) shown++;
        var a = document.querySelector('#toc a[href="#' + s.id + '"]');
        if (a) a.classList.toggle("hide", !hit);
      });
      if (none) none.hidden = shown !== 0;
      if (q) {
        document.querySelectorAll(".faq details").forEach(function (d) {
          d.open = d.textContent.toLowerCase().indexOf(q) > -1;
        });
      }
    });
  }
})();
