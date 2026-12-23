/*
  GLIME – Common Footer (index.html के footer जैसा)
  उपयोग: पेज में </body> से ठीक पहले यह लाइन जोड़ें:
    <script src="glime-footer.js" defer></script>
  अगर पेज में <div id="glime-footer"></div> है तो footer वहीं लगेगा,
  नहीं तो पेज के सबसे नीचे जुड़ जाएगा।
  ध्यान: जिस पेज में पहले से अपना <footer> है (जैसे index.html), वहाँ पुराना footer हटाकर यह लगाएँ।
*/
(function () {
  'use strict';
  if (window.__glimeFooterLoaded) return;
  window.__glimeFooterLoaded = true;

  var ICON = {
    instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>'
  };

  var CONFIG = {
    logo: 'glime_logo_clean.svg',
    tagline: 'Your Business. All Connected.',
    columns: [
      { title: 'Product', links: [
        ['Meet the Team', 'index.html#agents'],
        ['Export Agent', 'about.html#export-agent'],
        ['How It Works', 'how-it-works.html'],
        ['Live Demo', 'demo.html'],
        ['AI Tools', 'ai-problem-solver.html'],
        ['GLIME AI', 'glime-ai.html']
      ]},
      { title: 'AI Agents', links: [
        ['WhatsApp Sales', 'agent-whatsapp-sales.html'],
        ['Instagram Sales', 'agent-instagram-sales.html'],
        ['Follow-up', 'agent-follow-up.html'],
        ['Growth Intelligence', 'agent-growth-intelligence.html'],
        ['AI Assistant', 'agent-anaya.html'],
        ['How Agents Work Together', 'agent-team.html']
      ]},
      { title: 'Get Started', links: [
        ['Free Trial', 'signup.html'],
        ['Why GLIME', 'why-glime.html'],
        ['Packages', 'index.html#packages'],
        ['All Plans', 'packages.html'],
        ['Login', 'login.html']
      ]},
      { title: 'Resources', links: [
        ['Blog', 'blog.html'],
        ['Documentation', 'documentation.html'],
        ['Integration Guide', 'GLIME_Official_Integration_Guide.html'],
        ['Help Center', 'help.html'],
        ['Portfolio', 'portfolio.html'],
        ['Case Studies', 'case-studies.html']
      ]},
      { title: 'Compare', links: [
        ['AiSensy Alternative', 'aisensy-alternative.html'],
        ['Wati Alternative', 'wati-alternative.html'],
        ['Interakt Alternative', 'interakt-alternative.html'],
        ['ManyChat Alternative', 'manychat-alternative.html'],
        ['DoubleTick Alternative', 'doubletick-alternative.html']
      ]},
      { title: 'Company', links: [
        ['About', 'about.html'],
        ['Industries', 'industries.html'],
        ['Partner Program', 'partner.html'],
        ['Creator Program', 'creator-program.html'],
        ['Agency', 'agency.html'],
        ['Contact', 'contact.html']
      ]},
      { title: 'Legal', links: [
        ['Privacy Policy', 'privacy.html'],
        ['Terms', 'terms.html'],
        ['Acceptable Use', 'acceptable-use.html'],
        ['Security', 'security.html'],
        ['Refund & Cancellation', 'refund-cancellation.html'],
        ['Data Deletion', 'data-deletion.html']
      ]}
    ],
    email: 'connect@glime.online',
    phoneHref: 'tel:+918504926242',
    phoneText: '+91 8504926242',
    address: 'Sawai Madhopur, India',
    udyam: 'UDYAM-RJ-29-0042695',
    social: [
      { label: 'GLIME on Instagram', href: 'https://www.instagram.com/glime_online/', icon: 'instagram' },
      { label: 'GLIME on LinkedIn', href: 'https://www.linkedin.com/company/glimeai/', icon: 'linkedin' },
      { label: 'GLIME on X', href: 'https://x.com/glime_web', icon: 'x' },
      { label: 'GLIME on YouTube', href: 'https://youtube.com/@glimeonline?si=BTvqCiyaXaOJC8IB', icon: 'youtube' }
    ],
    founderName: 'Vishal Gouttam',
    founder: [
      { label: 'Vishal Gouttam on Instagram', href: 'https://www.instagram.com/vishal.gouttam_/', icon: 'instagram' },
      { label: 'Vishal Gouttam on LinkedIn', href: 'https://www.linkedin.com/in/vishal-gouttam-b7834742a', icon: 'linkedin' }
    ]
  };

  var CSS = '' +
    '.gf{--gf-bg:#050b10;--gf-line:rgba(184,222,234,.08);--gf-cy:#52e8ff;--gf-mu:#9cabb9;--gf-dm:#6f818c;' +
    'padding:50px 0 28px;background:var(--gf-bg);border-top:1px solid var(--gf-line);color:var(--gf-mu);' +
    'font:400 16px/1.6 Manrope,Arial,sans-serif;box-sizing:border-box;width:100%}' +
    '.gf *{box-sizing:border-box;margin:0;padding:0}' +
    '.gf-c{width:min(1180px,calc(100% - 32px));margin-inline:auto}' +
    '.gf a{text-decoration:none;overflow-wrap:break-word}' +
    '.gf a:focus-visible{outline:2px solid var(--gf-cy);outline-offset:3px}' +
    '.gf-g{display:grid;gap:30px}' +
    '.gf-g img{display:block;width:130px;max-width:100%}' +
    '.gf-g>div:first-child p{margin-top:12px;color:var(--gf-mu);font-size:.78rem}' +
    '.gf-cols{display:grid;grid-template-columns:repeat(2,1fr);gap:26px 18px}' +
    '.gf-cols h4{margin-bottom:12px;color:var(--gf-cy);font:500 .64rem "DM Mono",monospace;letter-spacing:.12em;text-transform:uppercase}' +
    '.gf-cols a,.gf-i a{display:block;margin-bottom:9px;color:var(--gf-mu);font-size:.76rem;font-weight:700}' +
    '.gf-cols a:hover,.gf-i a:hover{color:var(--gf-cy)}' +
    '.gf-i{margin-top:26px;padding-top:22px;border-top:1px solid var(--gf-line)}' +
    '.gf-i p{color:var(--gf-dm);font-size:.72rem;line-height:1.8}' +
    '.gf-i strong{color:var(--gf-cy)}' +
    '.gf-so{display:flex;gap:10px;margin-top:16px}' +
    '.gf-i .gf-so a{width:44px;height:44px;display:grid;place-items:center;margin:0;color:var(--gf-cy);background:rgba(255,255,255,.025);border:1px solid rgba(82,232,255,.2);border-radius:12px;transition:transform .2s,border-color .2s,box-shadow .2s}' +
    '.gf-i .gf-so a:hover{color:var(--gf-cy);border-color:rgba(82,232,255,.55);transform:translateY(-2px);box-shadow:0 0 22px rgba(82,232,255,.25)}' +
    '.gf-so svg{width:20px;height:20px;display:block}' +
    '.gf-i .gf-fn{margin-top:18px}.gf-i .gf-fn+.gf-so{margin-top:10px}' +
    '.gf-cp{margin-top:18px;color:var(--gf-dm);font-size:.66rem}' +
    '@media(min-width:800px){.gf-g{grid-template-columns:.7fr 2.3fr}.gf-cols{grid-template-columns:repeat(4,1fr)}}' +
    '@media(prefers-reduced-motion:reduce){.gf *{transition:none!important}}';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function build() {
    var cols = CONFIG.columns.map(function (c) {
      return '<div><h4>' + esc(c.title) + '</h4>' +
        c.links.map(function (l) {
          return '<a href="' + esc(l[1]) + '">' + esc(l[0]) + '</a>';
        }).join('') + '</div>';
    }).join('');

    var link = function (s) {
      return '<a href="' + esc(s.href) + '" target="_blank" rel="noopener" aria-label="' + esc(s.label) + '">' + ICON[s.icon] + '</a>';
    };
    var soc = CONFIG.social.map(link).join('');
    var founder = CONFIG.founder.map(link).join('');

    return '<footer class="gf" role="contentinfo"><div class="gf-c">' +
      '<div class="gf-g">' +
        '<div><a href="index.html" aria-label="GLIME Home"><img src="' + esc(CONFIG.logo) + '" alt="GLIME"></a><p>' + esc(CONFIG.tagline) + '</p></div>' +
        '<div class="gf-cols">' + cols + '</div>' +
      '</div>' +
      '<div class="gf-i">' +
        '<a href="mailto:' + esc(CONFIG.email) + '">' + esc(CONFIG.email) + '</a>' +
        '<a href="' + esc(CONFIG.phoneHref) + '">' + esc(CONFIG.phoneText) + '</a>' +
        '<p>' + esc(CONFIG.address) + '<br>Udyam Registration: <strong>' + esc(CONFIG.udyam) + '</strong></p>' +
        '<div class="gf-so">' + soc + '</div>' +
        '<p class="gf-fn">Founder: <strong>' + esc(CONFIG.founderName) + '</strong></p>' +
        '<div class="gf-so">' + founder + '</div>' +
      '</div>' +
      '<p class="gf-cp">© ' + new Date().getFullYear() + ' GLIME. All rights reserved.</p>' +
    '</div></footer>';
  }

  function mount() {
    if (document.querySelector('footer.gf')) return;
    var style = document.createElement('style');
    style.id = 'glime-footer-css';
    style.textContent = CSS;
    document.head.appendChild(style);

    var host = document.getElementById('glime-footer');
    if (host) {
      host.innerHTML = build();
    } else {
      var wrap = document.createElement('div');
      wrap.innerHTML = build();
      document.body.appendChild(wrap.firstChild);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
