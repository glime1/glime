/* GLIME dashboard: WhatsApp Support button in the top bar (mobile).
   It is a real wa.me link, so support-verify-addon.js adds the Verify Code to it
   exactly like the other WhatsApp Support buttons. */
(function () {
  'use strict';
  var NUM = '918504926242';

  function target() {
    var s = document.getElementById('whatsappSupportBtn');
    var h = s && s.getAttribute('href');
    return h && h.indexOf('https://wa.me/' + NUM) === 0 ? h : 'https://wa.me/' + NUM;
  }

  var tries = 0;
  var timer = setInterval(function () {
    if (++tries > 100) { clearInterval(timer); return; }

    var bar = document.querySelector('.gas-topbar');
    if (!bar) { return; }

    var a = document.getElementById('topSupportBtn');
    if (!a) {
      a = document.createElement('a');
      a.id = 'topSupportBtn';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = '💬 Support';
      a.style.cssText = 'margin-left:auto;padding:8px 12px;border-radius:10px;background:#25d366;color:#04110a;font-weight:700;font-size:.8rem;text-decoration:none;white-space:nowrap';
      var title = bar.querySelector('.gas-title');
      bar.insertBefore(a, title ? title.nextSibling : null);
    }
    a.href = target();
  }, 200);
})();
