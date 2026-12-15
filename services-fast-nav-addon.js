/* =========================================================
   GLIME — SERVICES FAST NAVIGATION ADDON
   ---------------------------------------------------------
   Problem:
   "Continue" waited for the whole save (offer, version, price,
   variants, availability, media, then a full catalog reload)
   before moving to the next step. The button looked frozen for
   2-3 seconds, people tapped it again, and the taps then fired
   together.

   Fix:
   - Continue moves to the next step immediately.
   - The draft save runs in the background, one save at a time
     (a queue), so repeated taps can never run two saves at once
     or create a duplicate service.
   - If a background save fails, the wizard returns to the step
     that failed and shows the error.
   - The full catalog reload after each step is skipped while the
     wizard is open and done once when it closes.
   - Media upload is locked only while the Step 3 -> 4 save runs,
     so the saved media list cannot be overwritten.
   - Save draft and Publish wait for any pending background save.
   - The Category dropdown keeps the chosen category when the
     catalogue is redrawn (it used to jump back to "No category").

   FAST PUBLISH (new):
   - Publish no longer re-saves everything. Every Continue already
     saved the draft, so when nothing changed since the last save
     Publish makes ONE database call
     (client_publish_offer_version_fast = submit + approve + publish
     in a single transaction) and closes the wizard at once.
   - The service card is updated on screen immediately; the full
     catalogue reload runs in the background afterwards.
   - If something changed since the last save, Publish saves the
     draft first (same as before) and then publishes in one call.
   - If the new database function is missing, it falls back to the
     old publish flow automatically.

   Load order: LAST, after every other services-*.js file.
   Needs the Supabase function client_publish_offer_version_fast.
========================================================= */
(function () {
  'use strict';

  if (typeof state === 'undefined' || typeof supabaseClient === 'undefined') {
    console.error('[GLIME FAST NAV] Core services context is unavailable.');
    return;
  }

  var byId = function (id) { return document.getElementById(id); };
  var val = function (id) { var el = byId(id); return el ? el.value : ''; };

  var chain = Promise.resolve(true);
  var quiet = false;
  var dirty = false;
  var mediaLocks = 0;

  /* change tracking: rev goes up on every real edit, savedRev is the
     revision that the last successful draft save covered */
  var rev = 0;
  var savedRev = 0;
  var publishing = false;

  /* ---------- serialized draft save ---------- */

  var pendingSaves = 0;
  var queuedQuiet = null;

  function runSave(silent, step, isQuiet) {
    /* Several quick Continue taps: one queued save is enough, because it
       reads the whole form when it starts. */
    if (isQuiet && queuedQuiet && !queuedQuiet.started) return queuedQuiet.promise;

    /* Nothing was edited since the last successful save: nothing to save. */
    if (isQuiet && !pendingSaves && state.versionId && rev === savedRev && !hasUnsavedMedia()) {
      return Promise.resolve(true);
    }

    var entry = { started: false, promise: null };

    var task = async function () {
      entry.started = true;
      if (queuedQuiet === entry) queuedQuiet = null;
      quiet = !!isQuiet;

      var realStep = state.step;
      var startRev = rev;

      try {
        var pending;

        /* saveDraft validates state.step synchronously before its first
           await. The wizard may already be on the next step, so validate
           the step the person just left. */
        try {
          if (step) state.step = step;
          pending = saveDraft(silent);
        } finally {
          state.step = realStep;
        }

        var ok = await pending;

        if (ok && state.versionId && startRev > savedRev) savedRev = startRev;

        return ok;
      } catch (e) {
        console.error(e);
        return false;
      } finally {
        quiet = false;
      }
    };

    pendingSaves++;

    entry.promise = chain.then(task, task).then(function (v) {
      pendingSaves = Math.max(0, pendingSaves - 1);
      return v;
    });

    if (isQuiet) queuedQuiet = entry;

    chain = entry.promise;
    return chain;
  }

  /* ---------- skip per-step catalog reload while the wizard is open ---------- */

  var baseLoadServices = loadServices;

  loadServices = function () {
    if (quiet) {
      dirty = true;
      return Promise.resolve();
    }

    dirty = false;
    return baseLoadServices.apply(this, arguments);
  };

  var baseRenderAll = renderAll;

  renderAll = function () {
    if (quiet) return undefined;
    return baseRenderAll.apply(this, arguments);
  };

  function refreshIfDirty() {
    if (!dirty) return undefined;

    return loadServices()
      .then(function () { return renderAll(); })
      .catch(function (e) { console.warn('[GLIME FAST NAV] catalog refresh failed:', e); });
  }

  var baseCloseWizard = closeWizard;

  closeWizard = function () {
    var result = baseCloseWizard.apply(this, arguments);
    chain.then(refreshIfDirty);
    return result;
  };

  /* A new wizard must not open while an old save is still running. */
  var baseOpenWizard = openWizard;

  openWizard = async function () {
    await chain;
    var out = await baseOpenWizard.apply(this, arguments);
    savedRev = rev; /* a freshly opened wizard matches the database */
    return out;
  };

  /* AI "Generate" fills a field without a user event: count it as an edit. */
  if (typeof generateAI === 'function') {
    var baseGenerateAI = generateAI;

    generateAI = async function () {
      try {
        return await baseGenerateAI.apply(this, arguments);
      } finally {
        rev++;
      }
    };
  }

  /* ---------- keep the chosen category when the catalogue redraws ----------
     fillCategorySelect() rebuilds the dropdown, which reset it to
     "No category" and made the next save write an empty category. */

  if (typeof fillCategorySelect === 'function') {
    var baseFillCategorySelect = fillCategorySelect;

    fillCategorySelect = function () {
      var el = byId('fCategory');
      var keep = el ? el.value : '';

      var result = baseFillCategorySelect.apply(this, arguments);

      el = byId('fCategory');

      if (el && keep) {
        try { el.value = keep; } catch (_) { /* option no longer exists */ }
      }

      return result;
    };
  }

  /* ---------- media lock (only while Step 3 -> 4 is saving) ---------- */

  function lockMedia(on) {
    mediaLocks = Math.max(0, mediaLocks + (on ? 1 : -1));

    var locked = mediaLocks > 0;

    ['chooseMediaBtn', 'uploadZone'].forEach(function (id) {
      var el = byId(id);
      if (!el) return;
      el.style.pointerEvents = locked ? 'none' : '';
      el.style.opacity = locked ? '.55' : '';
    });
  }

  /* ---------- publish ---------- */

  function wizardIsOpen() {
    var w = byId('wizardOverlay');
    return !!w && !w.classList.contains('hidden');
  }

  var closing = false;

  /* If the version this wizard is working on is already published in the
     database, the job is done: close the wizard and refresh the catalogue.
     Returns true when it did so. (Used by the fallback publish only.) */
  async function finishIfPublished() {
    if (closing || !wizardIsOpen() || !state.versionId) return false;

    var vid = state.versionId;

    try {
      var r = await supabaseClient
        .from('offer_versions')
        .select('status')
        .eq('id', vid)
        .maybeSingle();

      if (r.error || !r.data || r.data.status !== 'published') return false;
    } catch (_) {
      return false;
    }

    if (closing || !wizardIsOpen()) return true;

    closing = true;

    try {
      state.publishPending = false;
      showAlert('');
      closeWizard();
      toast('Service published successfully.', 'ok');
    } finally {
      closing = false;
    }

    try {
      await loadServices();
      renderAll();
    } catch (e) {
      console.warn('[GLIME FAST NAV] catalog refresh after publish failed:', e);
    }

    return true;
  }

  /* A publish error is shown in the alert at the top of the wizard.
     On Step 5 the person is scrolled far below it, so bring it into view. */
  function revealAlert() {
    var a = byId('wizardAlert');
    if (!a || a.classList.contains('hidden') || !a.textContent) return;

    try { a.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { /* old browser */ }
  }

  /* The old publish flow, kept as a fallback. */
  function slowPublish() {
    var polls = 0;

    var watcher = setInterval(function () {
      polls++;

      if (polls > 12 || !wizardIsOpen()) {
        clearInterval(watcher);
        return;
      }

      finishIfPublished();
    }, 2500);

    var stop = function () { clearInterval(watcher); };

    return finishIfPublished()
      .then(function (done) {
        if (done) return undefined;

        return Promise.resolve(submitPublish())
          .then(function () { return finishIfPublished(); })
          .then(function (finished) {
            if (!finished) revealAlert();
          });
      })
      .then(stop, function (e) { stop(); throw e; });
  }

  function hasUnsavedMedia() {
    return (state.media || []).some(function (m) { return m && (m.file || m.carry); });
  }

  /* One database call: submit + approve + publish in one transaction. */
  async function callFastPublish(vid) {
    var last = null;

    for (var attempt = 0; attempt < 2; attempt++) {
      var r;

      try {
        r = await supabaseClient.rpc('client_publish_offer_version_fast', {
          p_version_id: vid,
          p_notes: 'Client approved from Services wizard.'
        });
      } catch (e) {
        r = { error: e };
      }

      if (!r.error) return r.data || { ok: true };

      last = r.error;

      var msg = String(last.message || '') + ' ' + String(last.code || '');

      /* the new function is not installed: use the old flow */
      if (/PGRST202|could not find the function|schema cache/i.test(msg)) return 'fallback';

      /* only a network problem is worth a second try (the call is safe to repeat) */
      if (!/network|fetch|timeout|failed to fetch|load failed/i.test(msg)) break;

      await new Promise(function (res) { setTimeout(res, 600); });
    }

    throw last;
  }

  /* Show the published service on its card right away; the real catalogue
     reload follows in the background. */
  function showPublishedNow(vid) {
    try {
      var det = null;

      try {
        det = window.GLIME_SERVICE_DETAILS && window.GLIME_SERVICE_DETAILS.buildPayload
          ? window.GLIME_SERVICE_DETAILS.buildPayload()
          : null;
      } catch (_) { det = null; }

      var name = val('fName').trim();
      var desc = val('fDescription').trim();
      var priceType = val('fPriceType') || 'fixed';
      if (priceType === 'starting_at') priceType = 'starting_from';

      if (!Array.isArray(state.services)) state.services = [];

      var i = state.services.findIndex(function (x) { return x.id === state.offerId; });
      var cur = i >= 0 ? state.services[i] : {};

      var prim = (state.media || []).filter(function (m) {
        return m && m.primary && m.type === 'image' && m.url && !/^blob:/.test(m.url);
      })[0];

      var meta = Object.assign({}, (cur.version && cur.version.metadata) || {});
      if (det) meta.offer_details = det;

      var s = Object.assign({}, cur, {
        id: state.offerId,
        client_id: state.client.client_id,
        name: name,
        short_description: val('fShort').trim(),
        description: desc,
        category_id: val('fCategory') || null,
        status: 'active',
        offer_type: val('fType') || 'service',
        current_version_id: vid,
        version: { id: vid, offer_id: state.offerId, status: 'published', title: name, description: desc, metadata: meta },
        price: {
          offer_version_id: vid,
          amount: Number(val('fPrice') || 0),
          currency: val('fCurrency') || 'INR',
          price_type: priceType,
          billing_period: val('fBilling') || null,
          is_active: true
        },
        pending: null,
        thumb: (prim && prim.url) || cur.thumb || '',
        sdDetails: det || cur.sdDetails || null
      });

      if (i >= 0) state.services[i] = s;
      else state.services.unshift(s);

      renderAll();
    } catch (e) {
      console.warn('[GLIME FAST NAV] instant card update failed:', e);
    }
  }

  /* Returns 'done', 'stop' (alert already shown) or 'fallback'. */
  async function fastPublish() {
    var missing = [];

    if (!val('fName').trim()) missing.push('service name');
    if (!val('fDescription').trim()) missing.push('description');
    if (val('fPrice') === '' || Number(val('fPrice')) < 0) missing.push('price');

    if (missing.length) {
      showAlert('Complete before publishing: ' + missing.join(', ') + '.');
      revealAlert();
      return 'stop';
    }

    /* creator course: re-check the approval before publishing */
    if (state.details && state.details.profile === 'creator_course' &&
        window.GLIME_CREATOR_SERVICES && window.GLIME_CREATOR_SERVICES.refresh) {
      try { await window.GLIME_CREATOR_SERVICES.refresh(); } catch (_) { /* keep cached status */ }
    }

    for (var n = 1; n <= 3; n++) {
      var err = validateStep(n);

      if (err) {
        showAlert(err);
        setStep(n);
        revealAlert();
        return 'stop';
      }
    }

    /* a half-finished old-style publish: let the old flow resume it */
    if (state.publishPending) return 'fallback';

    var needSave = !state.offerId || !state.versionId || rev !== savedRev || hasUnsavedMedia();

    if (needSave) {
      var ok = await runSave(true, 0, true);

      if (!ok) {
        revealAlert();
        return 'stop';
      }

      if (!state.versionId) return 'fallback';
    }

    var vid = state.versionId;
    var res = await callFastPublish(vid);

    if (res === 'fallback') return 'fallback';

    state.publishPending = false;

    showAlert('');
    showPublishedNow(vid);
    closeWizard();
    toast('Service published successfully.', 'ok');

    /* real reload in the background (also cancels the close-time refresh) */
    loadServices()
      .then(function () { return renderAll(); })
      .catch(function (e) { console.warn('[GLIME FAST NAV] catalog refresh after publish failed:', e); });

    return 'done';
  }

  function onPublish() {
    if (publishing) return;

    publishing = true;

    var btn = byId('publishBtn');

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Publishing…';
    }

    chain
      .then(function () { return fastPublish(); })
      .then(function (r) { return r === 'fallback' ? slowPublish() : undefined; })
      .catch(function (e) {
        console.error(e);
        showAlert((e && e.message) || 'Service could not be published.');
        revealAlert();
      })
      .then(function () {
        publishing = false;

        if (btn) btn.textContent = 'Publish service';

        try { updateChecklist(); } catch (_) { /* wizard closed */ }
      });
  }

  function onNext() {
    var err = validateStep(state.step);

    if (err) {
      showAlert(err);
      return;
    }

    if (state.step >= 5) return;

    showAlert('');

    var from = state.step;

    setStep(from + 1);

    if (from === 3) lockMedia(true);

    runSave(true, from, true).then(function (ok) {
      if (from === 3) lockMedia(false);

      if (!ok && state.step === from + 1) {
        setStep(from);
      }
    });
  }

  function onSaveDraft() {
    runSave(false, 0, false);
  }

  /* Capture phase on the wizard: the original click handlers on these
     buttons never run, so nothing can save twice. */
  var overlay = byId('wizardOverlay');

  if (overlay) {
    overlay.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('#nextStep, #saveDraftBtn, #publishBtn');
      if (!btn) return;

      e.stopPropagation();
      e.preventDefault();

      if (btn.id === 'nextStep') onNext();
      else if (btn.id === 'saveDraftBtn') onSaveDraft();
      else onPublish();
    }, true);

    /* Edit tracking (real user actions only, not scripted events). */
    ['input', 'change'].forEach(function (type) {
      overlay.addEventListener(type, function (e) {
        if (e.isTrusted) rev++;
      }, true);
    });

    overlay.addEventListener('click', function (e) {
      if (!e.isTrusted) return;

      var hit = e.target.closest && e.target.closest(
        '[data-remove-variant], [data-primary], [data-remove-media], [data-sd-act], [data-ai-target], #addVariantBtn, #chooseMediaBtn'
      );

      if (hit) rev++;
    }, true);

    overlay.addEventListener('drop', function () { rev++; }, true);
  }

  console.log('[GLIME FAST NAV] Fast navigation addon loaded.');
})();
