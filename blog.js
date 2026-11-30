/* GLIME blog: blog-posts.js की सूची से कार्ड बनाता है. इसे बदलने की ज़रूरत नहीं. */
(function () {
  var box = document.getElementById('posts');
  var empty = document.getElementById('empty');
  var filters = document.getElementById('filters');
  if (!box) return;

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function fmt(d) {
    var t = new Date(d + 'T00:00:00');
    if (isNaN(t)) return '';
    return t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  var posts = (window.GLIME_POSTS || []).filter(function (p) { return p && p.title && p.url; });
  posts.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });

  if (!posts.length) { if (empty) empty.hidden = false; return; }

  function card(p, i) {
    var img = p.image
      ? '<img src="' + esc(p.image) + '" alt="" loading="' + (i < 2 ? 'eager' : 'lazy') + '">'
      : '<span class="ph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8 11h8M8 15h8M8 8h4"/></svg></span>';
    var meta = [];
    if (p.date) meta.push('<time datetime="' + esc(p.date) + '">' + esc(fmt(p.date)) + '</time>');
    if (p.minutes) meta.push(esc(p.minutes) + ' min read');
    return '<a class="pc' + (i === 0 ? ' first' : '') + '" href="' + esc(p.url) + '" data-tag="' + esc(p.tag || '') + '">' +
      '<div class="pc-i">' + img + '</div>' +
      '<div class="pc-b">' +
      (p.tag ? '<span class="chip">' + esc(p.tag) + '</span>' : '') +
      '<h2>' + esc(p.title) + '</h2>' +
      (p.summary ? '<p>' + esc(p.summary) + '</p>' : '') +
      '<div class="pc-m">' + meta.join(' · ') + '</div>' +
      '<span class="pc-go">Read article →</span>' +
      '</div></a>';
  }

  box.innerHTML = posts.map(card).join('');

  var tags = [];
  posts.forEach(function (p) { if (p.tag && tags.indexOf(p.tag) === -1) tags.push(p.tag); });
  if (filters && tags.length > 1) {
    filters.innerHTML = ['All'].concat(tags).map(function (t, i) {
      return '<button type="button" class="fb' + (i === 0 ? ' on' : '') + '" data-t="' + esc(t === 'All' ? '' : t) + '">' + esc(t) + '</button>';
    }).join('');
    filters.hidden = false;
    filters.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.fb') : null;
      if (!b) return;
      var t = b.getAttribute('data-t');
      [].forEach.call(filters.children, function (x) { x.classList.toggle('on', x === b); });
      [].forEach.call(box.children, function (c) {
        c.hidden = !!t && c.getAttribute('data-tag') !== t;
      });
    });
  }
})();
