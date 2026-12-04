/* =========================================================
   GLIME SITE LEGAL ADD-ON  (glime-site-legal.js)
   ---------------------------------------------------------
   Loaded after glime-site-cards.js (editor website-generator.html and public site.html).
   Lets every client write their OWN Privacy Policy and Terms & Conditions:
     - Editor: Customize > "Privacy Policy & Terms" has two big text boxes and a preview button for each.
       The text is saved inside the site config as cfg.legal = { privacy, terms } (no database change needed).
     - Public site: when a text is written, a footer link appears ("Privacy Policy", "Terms & Conditions").
       Each opens its own page:  <site link>&page=privacy   and   <site link>&page=terms
       These pages use the client's own colours, font and logo.
     - A box left empty means no link and no page. Nothing is written for the client.
   Every text is escaped before it is shown. If anything fails, the page from the previous layer is returned unchanged.
========================================================= */
(function (root) {
  'use strict';
  var GS = root.GlimeSite;
  if (!GS || GS.__legal) return;
  GS.__legal = true;

  var esc = GS.esc, MAX = 20000;
  var KINDS = { privacy: 'Privacy Policy', terms: 'Terms & Conditions' };
  var ORDER = ['privacy', 'terms'];

  /* ---------- helpers ---------- */
  function clean(l) {
    l = l && typeof l === 'object' ? l : {};
    return {
      privacy: String(l.privacy == null ? '' : l.privacy).slice(0, MAX),
      terms: String(l.terms == null ? '' : l.terms).slice(0, MAX)
    };
  }
  function has(L, k) { return !!String(L[k] || '').trim(); }
  function kindOf(v) { return v === 'privacy' || v === 'terms' ? v : ''; }
  function pageUrl(slug, k) { return slug ? GS.SITE_BASE + encodeURIComponent(slug) + '&page=' + k : '#'; }
  function paras(t) {
    return String(t).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().split(/\n{2,}/).map(function (p) {
      return '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  /* The editor preview runs in a sandboxed iframe, so links inside it only tell the editor what to show. */
  var PV_SCRIPT = '<script>document.addEventListener("click",function(e){var t=e.target&&e.target.closest?e.target.closest("[data-lg],[data-lgback]"):null;if(!t)return;e.preventDefault();e.stopPropagation();try{parent.postMessage({gs:"legal",kind:t.getAttribute("data-lg")||""},"*");}catch(x){}},true);<\/script>';

  /* ---------- the policy page ---------- */
  function legalCss(th) {
    var bd = th.dark ? 'rgba(255,255,255,.10)' : 'rgba(15,23,34,.10)';
    return ':root{--p:' + th.p + ';--bg:' + th.bg + ';--sf:' + th.sf + ';--tx:' + th.tx + ';--mu:' + th.mu + ';--bd:' + bd + '}' +
      '*{box-sizing:border-box;margin:0;padding:0}' +
      'body{background:var(--bg);color:var(--tx);line-height:1.75;-webkit-text-size-adjust:100%}' +
      'a{color:var(--p);text-decoration:none;font-weight:700}' +
      '.w{width:min(780px,100% - 32px);margin:0 auto}' +
      '.hd{background:var(--sf);border-bottom:1px solid var(--bd)}.hd .w{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:62px}' +
      '.br{display:flex;align-items:center;gap:10px;color:var(--tx);min-width:0}.br span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.lg{width:36px;height:36px;border-radius:10px;object-fit:cover;flex:none}' +
      '.lg.ph{display:grid;place-items:center;background:var(--p);color:var(--bg);font-weight:800}' +
      '.bk{flex:none;font-size:.9rem}' +
      'main{padding:34px 0 40px}h1{line-height:1.25;letter-spacing:-.01em;font-size:clamp(1.6rem,5vw,2.3rem);margin-bottom:6px}' +
      '.sub{color:var(--mu);margin-bottom:26px;font-size:.95rem}' +
      '.doc p{margin:0 0 16px;overflow-wrap:anywhere}.doc .mu{color:var(--mu)}' +
      '.ft{border-top:1px solid var(--bd);padding:22px 0 30px;text-align:center;color:var(--mu);font-size:.85rem}.ft p{margin-top:6px}';
  }

  function legalDoc(c, L, slug, kind, preview) {
    var th = GS.THEMES[c.theme] || GS.THEMES.emerald, fp = GS.FONTS[c.font] || GS.FONTS.modern;
    var name = c.brand.name || 'Our business', title = KINDS[kind], other = kind === 'privacy' ? 'terms' : 'privacy';
    var logo = GS.safeUrl(c.brand.logoUrl);
    var home = preview ? '#' : (slug ? GS.SITE_BASE + encodeURIComponent(slug) : 'https://glime.online');
    var logoHtml = logo ? '<img class="lg" alt="" src="' + esc(logo) + '">' : '<span class="lg ph">' + esc(name.trim().charAt(0).toUpperCase()) + '</span>';
    var body = has(L, kind)
      ? paras(L[kind])
      : '<p class="mu">' + (preview ? 'Nothing is written here yet. Type it in the box and this page updates.' : 'This page is not available.') + '</p>';
    var otherLink = has(L, other)
      ? '<p><a href="' + esc(preview ? '#' : pageUrl(slug, other)) + '"' + (preview ? ' data-lg="' + other + '"' : '') + '>' + esc(KINDS[other]) + '</a></p>'
      : '';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
      '<title>' + esc(title + ' – ' + name) + '</title><meta name="theme-color" content="' + th.p + '">' +
      (logo ? '<link rel="icon" href="' + esc(logo) + '">' : '') +
      '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=' + fp.g + '&display=swap">' +
      '<style>' + legalCss(th) + 'body{font-family:' + fp.b + ',system-ui,-apple-system,"Segoe UI",sans-serif}h1{font-family:' + fp.h + ',system-ui,sans-serif}</style></head><body>' +
      '<header class="hd"><div class="w"><a class="br" href="' + esc(home) + '" data-lgback>' + logoHtml + '<span>' + esc(name) + '</span></a>' +
      '<a class="bk" href="' + esc(home) + '" data-lgback>← Back to site</a></div></header>' +
      '<main><div class="w"><h1>' + esc(title) + '</h1><p class="sub">' + esc(name) + '</p><div class="doc">' + body + '</div></div></main>' +
      '<footer class="ft"><div class="w">© ' + new Date().getFullYear() + ' ' + esc(name) + otherLink + '</div></footer>' +
      (preview ? PV_SCRIPT : '') + '</body></html>';
  }

  /* ---------- footer links on the main site ---------- */
  var CSS_MAIN = '.lgl{display:flex;justify-content:center;flex-wrap:wrap;gap:6px 10px;margin-top:8px}.lgl a{color:var(--p);font-weight:700}.lgl span{color:var(--mu)}';

  function addLinks(html, L, slug, preview) {
    var ks = ORDER.filter(function (k) { return has(L, k); });
    if (!ks.length) return html;
    var links = ks.map(function (k) {
      return '<a href="' + esc(preview ? '#' : pageUrl(slug, k)) + '"' + (preview ? ' data-lg="' + k + '"' : '') + '>' + esc(KINDS[k]) + '</a>';
    }).join('<span>·</span>');
    var out = html.replace('</div></footer>', function () { return '<div class="lgl">' + links + '</div></div></footer>'; });
    out = out.replace('</style></head>', function () { return CSS_MAIN + '</style></head>'; });
    if (preview) {
      var end = out.lastIndexOf('</body>');
      if (end > -1) out = out.slice(0, end) + PV_SCRIPT + out.slice(end);
    }
    return out;
  }

  /* ---------- keep legal text through GlimeSite.normalize (used when saving) ---------- */
  var baseNorm = GS.normalize;
  GS.normalize = function (cfg) {
    var o = baseNorm(cfg);
    o.legal = clean(cfg && cfg.legal);
    GS.__cur = cfg;
    return o;
  };

  /* ---------- wrap the page builder ---------- */
  var prevBuild = GS.buildDocument;
  GS.buildDocument = function (cfg, data, opts) {
    opts = opts || {}; data = data || {};
    if (opts.mini) return prevBuild(cfg, data, opts);
    var L = clean(cfg && cfg.legal), slug = data.slug || '', preview = !!opts.preview;
    if (preview) { GS.__lastCfg = cfg; GS.__lastData = data; }
    var page = kindOf(opts.page) || (preview ? kindOf(GS.__legalView) : '');
    if (page) {
      try { return legalDoc(baseNorm(cfg), L, slug, page, preview); } catch (e) { /* fall back to the normal page */ }
    }
    var html = prevBuild(cfg, data, opts);
    try { return addLinks(html, L, slug, preview); } catch (e2) { return html; }
  };
  GS.buildLegalDocument = function (cfg, slug, kind) { return legalDoc(baseNorm(cfg), clean(cfg && cfg.legal), slug || '', kindOf(kind) || 'privacy', false); };

  /* ---------- editor control (only exists on website-generator.html) ---------- */
  var panel = root.document && root.document.getElementById('panel');
  if (!panel) return;
  var legalOpen = false;

  function setView(kind) {
    GS.__legalView = kindOf(kind);
    var f = root.document.getElementById('pvFrame'), c = GS.__lastCfg;
    if (!f || !c) return;
    f.srcdoc = GS.buildDocument(c, GS.__lastData || { offers: [], slug: '' }, { preview: true });
  }

  function control() {
    var L = clean(GS.__cur && GS.__cur.legal);
    function box(k, label, ph) {
      return '<label class="fld"><span>' + label + '</span><textarea data-f="legal.' + k + '" maxlength="' + MAX + '" rows="10" style="min-height:220px" placeholder="' + esc(ph) + '">' + esc(L[k]) + '</textarea></label>' +
        '<div class="btns" style="margin:-2px 0 18px"><button type="button" class="btn ghost sm" data-lgp="' + k + '">👁 Preview ' + label + '</button></div>';
    }
    return '<details class="acc" data-k="legal"' + (legalOpen ? ' open' : '') + '><summary>📜 Privacy Policy &amp; Terms</summary><div>' +
      '<p class="hint">Write your own Privacy Policy and Terms &amp; Conditions. They appear as links at the bottom of your website and open as their own pages. Leave a box empty to hide that link.</p>' +
      box('privacy', 'Privacy Policy', 'Write your Privacy Policy here. Leave a blank line between paragraphs.') +
      box('terms', 'Terms &amp; Conditions', 'Write your Terms &amp; Conditions here. Leave a blank line between paragraphs.') +
      '<div class="btns"><button type="button" class="btn ghost sm" data-lgp="">↩ Back to website preview</button></div></div></details>';
  }

  function inject() {
    var a = panel.querySelector('details.acc[data-k="ann"]');
    if (!a || panel.querySelector('details.acc[data-k="legal"]')) return;
    a.insertAdjacentHTML('afterend', control());
  }

  if (root.MutationObserver) new MutationObserver(inject).observe(panel, { childList: true });
  inject();

  panel.addEventListener('toggle', function (e) {
    var d = e.target;
    if (d && d.getAttribute && d.getAttribute('data-k') === 'legal') legalOpen = d.open;
  }, true);

  panel.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-lgp]') : null;
    if (!b) return;
    e.preventDefault();
    var k = b.getAttribute('data-lgp');
    setView(k);
    var w = root.document.getElementById('pvWrap');
    if (k && w) w.classList.add('open');
  });

  ['steps', 'prevBtn', 'nextBtn'].forEach(function (id) {
    var el = root.document.getElementById(id);
    if (el) el.addEventListener('click', function () { if (GS.__legalView) setView(''); });
  });

  root.addEventListener('message', function (e) {
    var f = root.document.getElementById('pvFrame');
    if (!f || e.source !== f.contentWindow || !e.data || e.data.gs !== 'legal') return;
    setView(e.data.kind);
  });
})(typeof window !== 'undefined' ? window : this);
