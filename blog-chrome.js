/* GLIME blog: एक जगह से header और footer. nav बदलना हो तो सिर्फ़ यही फ़ाइल बदलिए.
   पेज में <div id="site-header"></div> और <div id="site-footer"></div> रखिए. */
(function () {
  var HEADER =
'<header class="glime-global-header">' +
'<div class="glime-nav-inner">' +
'<a href="/index.html" class="glime-brand" aria-label="GLIME Home"><img src="/glime_logo_clean.svg" alt="GLIME"></a>' +
'<nav class="glime-desktop-nav" aria-label="Main navigation">' +
'<a href="/index.html" data-nav="home">Home</a>' +
'<a href="/demo.html" data-nav="demo">Live Demo</a>' +
'<a href="/why-glime.html" data-nav="why">Why GLIME</a>' +
'<a href="/how-it-works.html" data-nav="how">How It Works</a>' +
'<a href="/index.html#packages" data-nav="packages">Packages</a>' +
'<a href="/blog.html" data-nav="blog" class="active">Blog</a>' +
'<a href="/contact.html" data-nav="contact">Contact</a>' +
'<a href="/login.html">Login</a>' +
'<a href="/signup.html" class="glime-nav-trial">7-Day Free Trial</a>' +
'</nav>' +
'<button class="glime-menu-button" id="glime-menu-button" type="button" aria-label="Open navigation menu" aria-expanded="false" aria-controls="glime-mobile-nav"><span></span><span></span><span></span></button>' +
'</div>' +
'<nav class="glime-mobile-nav" id="glime-mobile-nav" aria-label="Mobile navigation">' +
'<a href="/index.html" data-nav="home">Home</a>' +
'<a href="/demo.html" data-nav="demo">Live Demo</a>' +
'<a href="/why-glime.html" data-nav="why">Why GLIME</a>' +
'<a href="/how-it-works.html" data-nav="how">How It Works</a>' +
'<a href="/index.html#packages" data-nav="packages">Packages</a>' +
'<a href="/blog.html" data-nav="blog" class="active">Blog</a>' +
'<a href="/contact.html" data-nav="contact">Contact</a>' +
'<a href="/login.html">Login</a>' +
'<a href="/signup.html" class="glime-mobile-cta">Start 7-Day Free Trial <span aria-hidden="true">→</span></a>' +
'</nav>' +
'</header>';

  var FOOTER =
'<footer><div class="c"><div class="fg">' +
'<div><a href="/index.html" aria-label="GLIME Home"><img src="/glime_logo_clean.svg" alt="GLIME"></a><p>Your Business. All Connected.</p></div>' +
'<div class="fc">' +
'<div><h4>Product</h4><a href="/index.html#agents">Meet the Team</a><a href="/how-it-works.html">How It Works</a><a href="/demo.html">Live Demo</a><a href="/ai-problem-solver.html">AI Tools</a><a href="/glime-ai.html">GLIME AI</a></div>' +
'<div><h4>AI Agents</h4><a href="/agent-whatsapp-sales.html">WhatsApp Sales</a><a href="/agent-instagram-sales.html">Instagram Sales</a><a href="/agent-follow-up.html">Follow-up</a><a href="/agent-growth-intelligence.html">Growth Intelligence</a><a href="/agent-anaya.html">AI Assistant</a><a href="/agent-team.html">How Agents Work Together</a></div>' +
'<div><h4>Get Started</h4><a href="/signup.html">Free Trial</a><a href="/why-glime.html">Why GLIME</a><a href="/index.html#packages">Packages</a><a href="/packages.html">All Plans</a><a href="/login.html">Login</a></div>' +
'<div><h4>Resources</h4><a href="/blog.html">Blog</a><a href="/documentation.html">Documentation</a><a href="/GLIME_Official_Integration_Guide.html">Integration Guide</a><a href="/help.html">Help Center</a><a href="/case-studies.html">Case Studies</a></div>' +
'<div><h4>Company</h4><a href="/about.html">About</a><a href="/industries.html">Industries</a><a href="/partner.html">Partner Program</a><a href="/creator-program.html">Creator Program</a><a href="/agency.html">Agency</a><a href="/export-program.html">Export Network</a><a href="/contact.html">Contact</a></div>' +
'<div><h4>Legal</h4><a href="/privacy.html">Privacy Policy</a><a href="/terms.html">Terms</a><a href="/acceptable-use.html">Acceptable Use</a><a href="/security.html">Security</a><a href="/refund-cancellation.html">Refund &amp; Cancellation</a><a href="/data-deletion.html">Data Deletion</a></div>' +
'</div></div>' +
'<div class="fi">' +
'<a href="mailto:connect@glime.online">connect@glime.online</a>' +
'<a href="tel:+918504926242">+91 8504926242</a>' +
'<p>Sawai Madhopur, India<br>Udyam Registration: <strong>UDYAM-RJ-29-0042695</strong></p>' +
'<div class="so">' +
'<a href="https://www.instagram.com/glime_online/" target="_blank" rel="noopener" aria-label="GLIME on Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none"/></svg></a>' +
'<a href="https://www.linkedin.com/company/glimeai/" target="_blank" rel="noopener" aria-label="GLIME on LinkedIn"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg></a>' +
'<a href="https://x.com/glime_web" target="_blank" rel="noopener" aria-label="GLIME on X"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg></a>' +
'<a href="https://youtube.com/@glimeonline?si=BTvqCiyaXaOJC8IB" target="_blank" rel="noopener" aria-label="GLIME on YouTube"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></a>' +
'</div></div>' +
'<p class="cp">© 2026 GLIME. All rights reserved.</p>' +
'</div></footer>';

  /* header: तुरंत (script header के ठीक बाद है). footer: पेज पढ़े जाने के बाद. */
  var h = document.getElementById('site-header');
  if (h) h.outerHTML = HEADER;
  function putFooter() {
    var f = document.getElementById('site-footer');
    if (f) f.outerHTML = FOOTER;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', putFooter);
  else putFooter();
})();
