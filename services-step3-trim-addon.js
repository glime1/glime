/* =========================================================
   GLIME — SERVICES STEP 3 TRIM ADDON
   ---------------------------------------------------------
   Step 3 (Details & Availability) now keeps only:
   - Delivery mode
   - FAQs for this item
   (plus Availability, which is shown only for catalog types that
   need booking hours).

   Removed from Step 3: Engagement details (deliverables, turnaround,
   advance, requirements, cancellation), the industry-specific blocks,
   "More details" and "AI guidance". Those extra fields were saved on
   every service and sent to the AI, which cost the client tokens.

   Not touched: the "Creator course" profile (it needs its own course
   link, delivery and AI rules to work).

   Load order: LAST, after every other services-*.js file.
   Frontend only. No backend change.
========================================================= */
(function () {
  'use strict';

  var D = window.GLIME_SERVICE_DETAILS;

  if (typeof state === 'undefined' || typeof supabaseClient === 'undefined' || !D || !D.profiles || !D.blocks) {
    console.warn('[GLIME STEP3] Services details addon not found; Step 3 left unchanged.');
    return;
  }

  var KEEP = 'professional'; /* same block id, so a saved "Delivery mode" is kept */
  var CREATOR = 'creator_course';
  var byId = function (id) { return document.getElementById(id); };

  /* ---------- 1) one block: Delivery mode ---------- */

  var block = D.blocks[KEEP];

  if (!block) {
    console.warn('[GLIME STEP3] Delivery block not found; Step 3 left unchanged.');
    return;
  }

  block.title = 'Delivery mode';
  block.hint = 'Your AI tells customers how this is delivered from here.';
  block.fields = (block.fields || []).filter(function (f) { return f.k === 'mode'; });

  /* ---------- 2) every kind of business shows only that block ---------- */

  Object.keys(D.profiles).forEach(function (k) {
    if (k === CREATOR) return;
    D.profiles[k].details = [KEEP];
  });

  /* ---------- 3) hide "More details" and "AI guidance" ---------- */

  var style = document.createElement('style');
  style.id = 'svStep3TrimStyle';
  style.textContent = '#sdExtras details.sd-fold[data-sv-hide]{display:none !important}';
  document.head.appendChild(style);

  function isCreator() {
    return !!(state.details && state.details.profile === CREATOR);
  }

  function trim() {
    var host = byId('sdExtras');
    if (!host) return;

    Array.prototype.forEach.call(host.querySelectorAll('details.sd-fold'), function (el) {
      var s = el.querySelector('summary');
      var t = s ? s.textContent.trim() : '';
      var extra = /^More details/i.test(t) || /^AI guidance/i.test(t);

      if (extra && !isCreator()) el.setAttribute('data-sv-hide', '1');
      else el.removeAttribute('data-sv-hide');
    });
  }

  var detailsHost = byId('detailBlocks');

  if (detailsHost && window.MutationObserver) {
    new MutationObserver(trim).observe(detailsHost, { childList: true, subtree: true });
  }

  trim();

  /* ---------- 4) nothing hidden is saved or sent to the AI ---------- */

  var baseSave = saveStructured;

  saveStructured = async function () {
    var d = state.details;

    if (d && !isCreator()) {
      d.facts = [];
      d.ai = d.ai || {};
      d.aiDirty = d.aiDirty || {};

      ['points', 'claims', 'restrictions', 'eligibility'].forEach(function (k) {
        d.ai[k] = '';
        d.aiDirty[k] = true;
      });
    }

    return baseSave.apply(this, arguments);
  };

  console.log('[GLIME STEP3] Step 3 trimmed to Delivery mode + FAQs.');
})();
