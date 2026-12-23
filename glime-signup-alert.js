/* Signup page errors -> GLIME admin Telegram. Passwords and codes are never read or sent. */
(function () {
  var URL_ = 'https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/glime-signup-alert';
  var realFetch = window.fetch.bind(window);
  var sent = {}, count = 0, last = null;

  function val(a, b) {
    var x = document.getElementById(a), y = document.getElementById(b);
    return ((x && x.value) || (y && y.value) || '').trim();
  }

  function report(stage, error, detail) {
    error = String(error || '').trim();
    if (!error || sent[error] || count >= 5) return;
    sent[error] = 1; count++;
    var who = document.getElementById('profileEmail');
    realFetch(URL_, {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: val('fullName', 'gFullName'),
        business_name: val('businessName', 'gBusinessName'),
        email: val('email', 'email') || (who ? who.textContent.trim() : ''),
        phone: val('phone', 'gPhone'),
        stage: stage, error: error, detail: detail || ''
      })
    }).catch(function () {});
  }

  /* Remember the technical reason of the last failed signup request. */
  window.fetch = function (input, init) {
    var url = String((input && input.url) || input);
    var watch = /\/auth\/v1\/(signup|verify|resend|token|user|otp)|glime-provision-self|glime_signup_check/.test(url);
    var p = realFetch(input, init);
    if (!watch) return p;
    var step = url.split('?')[0].split('/').pop();
    return p.then(function (res) {
      if (!res.ok) {
        res.clone().json().catch(function () { return {}; }).then(function (b) {
          last = { at: Date.now(), step: step, text: res.status + ' ' + (b.error_code || b.error || b.code || '') + ' ' + (b.msg || b.message || b.error_description || '') };
        });
      }
      return res;
    }, function (e) {
      last = { at: Date.now(), step: step, text: 'Network error: ' + (e && e.message) };
      throw e;
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    var box = document.getElementById('errorMessage');
    if (!box) return;
    new MutationObserver(function () {
      setTimeout(function () {
        if (box.style.display !== 'block') return;
        var fresh = last && Date.now() - last.at < 15000 ? last : null;
        report(fresh ? fresh.step : 'form', box.textContent, fresh ? fresh.text : '');
      }, 300);
    }).observe(box, { childList: true, attributes: true, characterData: true, subtree: true });
  });

  /* The page script itself crashing. */
  window.addEventListener('error', function (e) {
    if (e.filename && e.filename.indexOf(location.origin) === 0) {
      report('page crash', e.message, e.filename.split('/').pop() + ':' + e.lineno);
    }
  });
})();
