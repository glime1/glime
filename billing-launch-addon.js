/* GLIME Launch (done-for-you setup) card on the Billing page.
   Arranged on WhatsApp, not an online checkout. Loaded by support-verify-addon.js. */
(function () {
  'use strict';
  var box = document.getElementById('plans');
  if (!box || typeof CLIENT_SUPPORT_NUMBER === 'undefined') return;

  function link() {
    var b = state.billing || {};
    var id = state.clientId || (b.customer && b.customer.client_id) || (b.account_state && b.account_state.client_id) || b.client_id || 'Not available';
    var name = state.clientName || (b.customer && b.customer.name) || nameFromEmail(state.userEmail);
    var msg = 'Hi GLIME Team!\n\nI want the GLIME Launch setup (₹1,799 first time, including the first month of Growth, then ₹299/month).' +
      '\n\nClient Name: ' + name + '\nEmail: ' + (state.userEmail || '') + '\nClient ID: ' + id;
    return 'https://wa.me/' + CLIENT_SUPPORT_NUMBER + '?text=' + encodeURIComponent(msg);
  }

  function add() {
    /* Wait for the plan cards; the page redraws them, so add the card again each time. */
    if (!box.querySelector('.plan') || document.getElementById('plan-glime_launch')) return;
    var card = document.createElement('article');
    card.className = 'card plan';
    card.id = 'plan-glime_launch';
    card.style.gridColumn = '1 / -1';
    card.innerHTML =
      '<div class="plan-head"><span class="tag pop">DONE FOR YOU</span></div>' +
      '<h2>GLIME Launch</h2>' +
      '<div class="desc">We set up GLIME for your business: WhatsApp and Instagram connection, your services, AI setup and testing, and a short training call.</div>' +
      '<div class="price">₹1,799 <small>first time, then ₹299 / month</small></div>' +
      '<div class="price-note">Includes your first month of Growth, counted from the day setup is complete.</div>' +
      '<a class="btn primary block" target="_blank" rel="noopener noreferrer">💬 Get GLIME Launch on WhatsApp</a>';
    var a = card.querySelector('a');
    a.href = link();
    /* Refresh the client details just before the tap is handled. */
    a.addEventListener('pointerdown', function () { a.href = link(); });
    box.appendChild(card);
  }

  new MutationObserver(add).observe(box, { childList: true });
  add();
})();
