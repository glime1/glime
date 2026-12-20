/* =========================================================
   GLIME OTHERS > INVOICE GENERATOR
   ---------------------------------------------------------
   Deep link: others.html#invoices

   TWO PARTS IN THIS TAB
   1) Automatic invoice (existing backend, unchanged)
      - When a customer's payment is completed, the Edge Function
        glime-razorpay-commerce-webhook sends the customer a WhatsApp
        message and then an invoice PDF built by order-pdf.ts.
      - The PDF header is read from:
          table client_profile_details (columns)
            business_display_name, contact_phone, contact_email,
            address_line1, address_line2, city, state, postal_code, website
            (falls back to client_data: business_name, phone, email)
          logo: profile_media, entity_type "business" (Settings > Profile)
      - This part edits exactly those columns and shows a preview that
        follows the PDF layout.
      - Invoice number (set by the system, the client cannot change it)
          {CLIENT_ID}-{YYYYMMDD}        for example GLM-0006-20261121

      BACKEND CONTRACT for saving (frontend is ready):
        rpc client_save_invoice_profile(p_details jsonb)  returns jsonb
      - client_id comes from auth.uid(), never from the browser
      - upserts client_profile_details for that client
      - p_details keys (all text, trimmed; empty string = clear the value):
          business_display_name, contact_phone, contact_email,
          address_line1, address_line2, city, state, postal_code, website

   2) "Make your own invoice" (added 2026-12-20, frontend only)
      - The client fills customer, items, GST, discount, shipping, COD
        and gets an invoice in THEIR OWN brand (no GLIME branding).
      - Seller header = the details saved in part 1 + logo from
        Settings > Profile.
      - Extra seller fields (GSTIN, PAN, UPI, bank, terms, number prefix)
        are kept only in this browser (localStorage). Nothing is sent to
        the database, GLIME does not number or send these invoices.
      - Download PDF / Share / WhatsApp are done in the browser with
        html2canvas + jsPDF loaded from cdnjs when first needed.
========================================================= */
(function () {
  'use strict';
  if (!window.GLIME_OTHERS) return;

  var STYLE_ID = 'othInvStyle';

  var COLS = ['business_display_name', 'contact_phone', 'contact_email', 'address_line1', 'address_line2', 'city', 'state', 'postal_code', 'website'];

  var H2C_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  var JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

  var PAPER_CSS =
    '.oi-paper{background:#fff;color:#111827;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;padding:26px;border-radius:12px}' +
    '.oi-paper *{box-sizing:border-box}' +
    '.oi-paper .p-head{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;border-bottom:1px solid #dbdfe6;padding-bottom:14px;margin-bottom:16px}' +
    '.oi-paper .p-brandrow{display:flex;align-items:flex-start;gap:12px}' +
    '.oi-paper .p-logo{width:56px;height:56px;object-fit:contain;flex:none}' +
    '.oi-paper .p-brand{font-size:18px;font-weight:800;color:#1c2130}' +
    '.oi-paper .p-muted{color:#667085;font-size:12px}' +
    '.oi-paper .p-title{text-align:right}' +
    '.oi-paper .p-title b{display:block;font-size:16px;letter-spacing:.06em;color:#1c2130}' +
    '.oi-paper .p-badge{display:inline-block;margin-top:8px;border:1px solid #0d8c54;color:#0d8c54;font-weight:800;font-size:11px;padding:2px 12px}' +
    '.oi-paper .p-badge.w{border-color:#b45309;color:#b45309}' +
    '.oi-paper .p-lbl{font-size:10px;font-weight:800;letter-spacing:.12em;color:#667085;margin-bottom:4px}' +
    '.oi-paper .p-two{display:flex;flex-wrap:wrap;gap:18px;margin-bottom:16px}' +
    '.oi-paper .p-two>div{flex:1 1 220px;min-width:0}' +
    '.oi-paper .p-kv{display:flex;gap:10px;font-size:12px;margin-bottom:2px}' +
    '.oi-paper .p-kv span{color:#667085;min-width:92px}' +
    '.oi-paper .p-kv b{word-break:break-all}' +
    '.oi-paper .p-wrap{overflow-x:auto}' +
    '.oi-paper table{width:100%;border-collapse:collapse;margin-bottom:12px;min-width:420px}' +
    '.oi-paper th{background:#f2f4f8;color:#667085;text-align:left;font-size:10px;letter-spacing:.08em;padding:8px 9px}' +
    '.oi-paper td{padding:8px 9px;border-bottom:1px solid #e5e7eb;vertical-align:top}' +
    '.oi-paper .r{text-align:right}' +
    '.oi-paper .p-tot{margin-left:auto;width:100%;max-width:290px}' +
    '.oi-paper .p-tot div{display:flex;justify-content:space-between;gap:10px;padding:4px 0;color:#667085}' +
    '.oi-paper .p-tot .g{border-top:1px solid #dbdfe6;margin-top:5px;padding-top:8px;font-size:14px;font-weight:800;color:#1c2130}' +
    '.oi-paper .p-tot .d{color:#b45309;font-weight:800}' +
    '.oi-paper .p-words{font-size:12px;color:#344054;margin:6px 0 12px}' +
    '.oi-paper .p-box{border:1px solid #e5e7eb;border-radius:8px;padding:9px 11px;margin-bottom:10px;font-size:12px;color:#344054}' +
    '.oi-paper .p-foot{display:flex;justify-content:space-between;gap:12px;margin-top:22px;padding-top:10px;border-top:1px solid #dbdfe6;color:#667085;font-size:11px}' +
    '.oi-paper .p-glime{text-align:center;margin-top:12px;padding:8px 0;border-top:1px solid #d3dedc;border-bottom:1px solid #d3dedc;color:#667085;font-size:11px}' +
    '.oi-paper .p-glime b{display:block;color:#0f8f87;font-size:13px;margin-top:2px}' +
    '.oi-paper.oi-own{border:2px solid #1c2130}' +
    '.oi-paper.oi-pdf{border-radius:0;padding:26px 28px}';

  var PAGE_CSS =
    '.oi .oi-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}' +
    '.oi .oi-full{grid-column:1/-1}' +
    '.oi label{display:block;font-size:.72rem;font-weight:800;color:var(--mu);margin-bottom:5px}' +
    '.oi input,.oi select,.oi textarea{width:100%;background:transparent;color:var(--tx);border:1px solid var(--bd);border-radius:10px;padding:11px 12px;font:inherit;font-size:.86rem}' +
    '.oi select option{color:#111;background:#fff}' +
    '.oi textarea{resize:vertical;min-height:64px}' +
    '.oi input[type=checkbox]{width:auto;margin-right:8px;vertical-align:middle}' +
    '.oi input:focus,.oi select:focus,.oi textarea:focus{outline:2px solid rgba(14,116,144,.45);outline-offset:1px}' +
    '.oi small{display:block;color:var(--mu);font-size:.7rem;margin-top:4px}' +
    '.oi h3{font-size:1.02rem;margin:0 0 12px}' +
    '.oi .oi-sub{color:var(--mu);font-size:.78rem;margin:-6px 0 12px}' +
    '.oi .oi-info{border:1px solid var(--bd);border-radius:14px;padding:13px 14px;margin-bottom:15px;font-size:.8rem;color:var(--mu);background:var(--surf)}' +
    '.oi .oi-info b{color:var(--tx)}' +
    '.oi .oi-info code{font-family:inherit;font-weight:800;color:var(--tx)}' +
    '.oi .oi-logo{display:flex;gap:12px;align-items:center;border:1px solid var(--bd);border-radius:12px;padding:12px;margin-top:14px;font-size:.82rem}' +
    '.oi .oi-logo em{display:block;font-style:normal;font-size:.74rem;color:var(--mu);margin-top:2px}' +
    '.oi .oi-logo a{color:inherit;text-decoration:underline}' +
    '.oi .oi-dot{flex:none;width:10px;height:10px;border-radius:50%;background:#19e68c}' +
    '.oi .oi-dot.off{background:#9aa5b1}' +
    '.oi .oi-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px}' +
    '.oi .oi-note{font-size:.76rem;color:var(--mu);min-height:1em}' +
    '.oi .oi-note.ok{color:var(--gr)}.oi .oi-note.err{color:var(--rd)}' +
    'html[data-theme="light"] .oi .oi-note.ok{color:#047857}' +
    'html[data-theme="light"] .oi .oi-note.err{color:#c62828}' +
    '.oi .oi-seg{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}' +
    '.oi .oi-segbtn{flex:1 1 160px;background:transparent;color:var(--mu);border:1px solid var(--bd);border-radius:12px;padding:11px 12px;font:inherit;font-size:.84rem;font-weight:800;cursor:pointer}' +
    '.oi .oi-segbtn.on{color:var(--tx);border-color:var(--tx);background:var(--surf)}' +
    '.oi .oi-item{border:1px solid var(--bd);border-radius:12px;padding:12px;margin-bottom:10px}' +
    '.oi .oi-item .oi-grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:10px}' +
    '.oi .oi-itemhead{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:.74rem;font-weight:800;color:var(--mu)}' +
    '.oi .oi-rm{background:transparent;border:1px solid var(--bd);color:var(--mu);border-radius:8px;padding:4px 10px;font:inherit;font-size:.72rem;cursor:pointer}' +
    '.oi .oi-chk{display:flex;align-items:center;font-size:.8rem;font-weight:700;color:var(--tx);margin:0}' +
    '.oi .oi-chk input{margin-right:8px}' +
    '@media(max-width:760px){' +
      '.oi .oi-grid{grid-template-columns:1fr}' +
      '.oi .oi-item .oi-grid4{grid-template-columns:1fr 1fr}' +
      '.oi input,.oi select,.oi textarea{font-size:16px}' +
      '.oi .oi-paper{padding:18px}' +
    '}';

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = PAGE_CSS + PAPER_CSS;
    document.head.appendChild(s);
  }

  function money(n) {
    return 'Rs. ' + (n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function yyyymmdd() {
    var d = new Date();
    return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
  }

  function isoToday() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function prettyToday() {
    return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function prettyIso(iso) {
    if (!iso) return '';
    var p = String(iso).split('-');
    if (p.length !== 3) return iso;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function isMissingFn(err) {
    var m = String((err && err.message) || '');
    return !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function|does not exist|schema cache/i.test(m));
  }

  function t(v) { return String(v == null ? '' : v).trim(); }

  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
    return isFinite(n) && n > 0 ? n : 0;
  }

  /* ---------- amount in words (Indian system) ---------- */
  var ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  var TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }

  function three(n) {
    var s = '';
    if (n > 99) s = ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '');
    if (n % 100) s += two(n % 100);
    return s;
  }

  function words(n) {
    n = Math.floor(n);
    if (n === 0) return 'Zero';
    var out = [];
    var cr = Math.floor(n / 10000000); n = n % 10000000;
    var lk = Math.floor(n / 100000); n = n % 100000;
    var th = Math.floor(n / 1000); n = n % 1000;
    if (cr) out.push(words(cr) + ' Crore');
    if (lk) out.push(two(lk) + ' Lakh');
    if (th) out.push(two(th) + ' Thousand');
    if (n) out.push(three(n));
    return out.join(' ');
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('Could not load the PDF tools. Check your internet and try again.')); };
      document.head.appendChild(s);
    });
  }

  async function loadPdfLibs() {
    if (!window.html2canvas) await loadScript(H2C_URL);
    if (!(window.jspdf && window.jspdf.jsPDF)) await loadScript(JSPDF_URL);
  }

  function lsGet(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
  }

  function phoneDigits(p) {
    var d = String(p || '').replace(/[^0-9]/g, '');
    if (d.length === 10) d = '91' + d;
    return d;
  }

  async function renderInvoices(ctx) {
    injectStyle();

    var esc = ctx.ui.escapeHtml;
    var sb = ctx.api.supabase;
    var client = ctx.state.client || {};
    var clientId = client.client_id || '';

    /* shared photo system (loaded by the app shell): used only to show the logo in the preview */
    var Photo = window.GlimePhoto || null;
    if (Photo) { try { await Photo.ready(); } catch (e) { /* ignore */ } }

    /* current values: the same sources the invoice PDF reads */
    var cpd = {}, cd = {};
    try {
      var r1 = await sb.from('client_profile_details').select(COLS.join(',')).eq('client_id', clientId).maybeSingle();
      if (!r1.error && r1.data) cpd = r1.data;
    } catch (e) { /* ignore */ }
    try {
      var r2 = await sb.from('client_data').select('business_name,project_name,client_name,phone,email').eq('client_id', clientId).maybeSingle();
      if (!r2.error && r2.data) cd = r2.data;
    } catch (e) { /* ignore */ }

    var v = {};
    COLS.forEach(function (k) { v[k] = t(cpd[k]); });
    if (!v.business_display_name) v.business_display_name = t(cd.business_name) || t(cd.project_name) || t(cd.client_name) || t(client.business_name) || t(client.name);
    if (!v.contact_phone) v.contact_phone = t(cd.phone);
    if (!v.contact_email) v.contact_email = t(cd.email);

    function logoUrl() {
      if (!Photo || !clientId) return null;
      try { return Photo.url('business', clientId) || null; } catch (e) { return null; }
    }

    function nl(x) { return esc(x); }

    function paperHtml() {
      var logo = logoUrl();
      var addr = [v.address_line1, v.address_line2, v.city, v.state, v.postal_code].map(t).filter(Boolean).join(', ');
      var contact = [v.contact_phone, v.contact_email].map(t).filter(Boolean).join('  |  ');
      var invNo = clientId ? clientId + '-' + yyyymmdd() : '';

      return '<div class="oi-paper">' +
        '<div class="p-head">' +
          '<div class="p-brandrow">' +
            (logo ? '<img class="p-logo" src="' + esc(logo) + '" alt="" referrerpolicy="no-referrer">' : '') +
            '<div><div class="p-brand">' + (nl(v.business_display_name) || 'Your business') + '</div>' +
            (addr ? '<div class="p-muted">' + nl(addr) + '</div>' : '') +
            (contact ? '<div class="p-muted">' + nl(contact) + '</div>' : '') +
            (t(v.website) ? '<div class="p-muted">' + nl(v.website) + '</div>' : '') +
            '</div></div>' +
          '<div class="p-title"><b>INVOICE</b><span class="p-badge">PAID</span></div>' +
        '</div>' +
        '<div class="p-two">' +
          '<div><div class="p-lbl">INVOICE DETAILS</div>' +
            '<div class="p-kv"><span>Invoice no.</span><b>' + esc(invNo) + '</b></div>' +
            '<div class="p-kv"><span>Order no.</span><b>GLM-1A2B3C4D5E</b></div>' +
            '<div class="p-kv"><span>Order date</span><b>' + esc(prettyToday()) + '</b></div>' +
            '<div class="p-kv"><span>Paid on</span><b>' + esc(prettyToday()) + '</b></div>' +
            '<div class="p-kv"><span>Payment method</span><b>UPI</b></div></div>' +
          '<div><div class="p-lbl">DELIVER TO</div>' +
            '<div><b>Sample Customer</b></div>' +
            '<div class="p-muted">+91 98765 43210</div>' +
            '<div class="p-muted">Sample address, City, State, 000000</div></div>' +
        '</div>' +
        '<div class="p-wrap"><table><thead><tr><th>ITEM</th><th class="r">QTY</th><th class="r">PRICE</th><th class="r">AMOUNT</th></tr></thead>' +
          '<tbody><tr><td><b>Sample product</b></td><td class="r">2</td><td class="r">' + money(500) + '</td><td class="r"><b>' + money(1000) + '</b></td></tr></tbody></table></div>' +
        '<div class="p-tot"><div><span>Subtotal</span><span>' + money(1000) + '</span></div>' +
          '<div class="g"><span>Total</span><span>' + money(1000) + '</span></div>' +
          '<div><span>Amount paid</span><span>' + money(1000) + '</span></div></div>' +
        '<div class="p-foot"><span>Thank you for your order!</span><span>Page 1 of 1</span></div>' +
        '<div class="p-glime">This is a computer-generated invoice issued by GLIME billing.<b>glime.online</b></div>' +
      '</div>';
    }

    var hasLogo = !!logoUrl();

    /* ======================================================
       PART 2 state: own invoice
    ====================================================== */
    var XKEY = 'glimeOwnInvX_' + clientId;
    var NKEY = 'glimeOwnInvN_' + clientId;
    var x = lsGet(XKEY) || {};
    ['gstin', 'pan', 'upi', 'bank', 'terms', 'prefix'].forEach(function (k) { x[k] = t(x[k]); });
    if (!x.prefix) x.prefix = 'INV';

    function nextNo() {
      var n = Number(lsGet(NKEY)) || 0;
      return (x.prefix || 'INV') + '-' + ('0000' + (n + 1)).slice(-4);
    }

    function newItem() { return { name: '', hsn: '', qty: '1', price: '', gst: '0' }; }

    var m = {
      inv_no: nextNo(),
      inv_date: isoToday(),
      cust_name: '', cust_phone: '', cust_email: '', cust_gstin: '', cust_addr: '', cust_state: '',
      pay: 'UPI',
      status: 'paid',
      supply: 'auto',
      incl: false,
      items: [newItem()],
      discount: '', shipping: '', codfee: '', advance: '',
      notes: ''
    };

    var GST_RATES = ['0', '0.25', '3', '5', '12', '18', '28'];
    var PAY_MODES = ['UPI', 'Cash', 'Card', 'Bank transfer', 'COD'];

    function stateCode(g) { var s = t(g).toUpperCase(); return /^[0-9]{2}/.test(s) ? s.slice(0, 2) : ''; }

    function isInter() {
      if (m.supply === 'inter') return true;
      if (m.supply === 'intra') return false;
      var a = stateCode(x.gstin), b = stateCode(m.cust_gstin);
      if (a && b) return a !== b;
      var s1 = t(v.state).toLowerCase(), s2 = t(m.cust_state).toLowerCase();
      if (s1 && s2) return s1 !== s2;
      return false;
    }

    function calc() {
      var items = m.items.map(function (it) {
        var q = num(it.qty), p = num(it.price), g = num(it.gst);
        var line = q * p;
        var base = m.incl ? line / (1 + g / 100) : line;
        return { name: t(it.name), hsn: t(it.hsn), q: q, p: p, g: g, base: base, tv: 0 };
      });
      var sub = 0;
      items.forEach(function (i) { sub += i.base; });
      var d = Math.min(num(m.discount), sub);
      var f = sub > 0 ? (sub - d) / sub : 1;
      var taxable = 0, byRate = {}, tax = 0;
      items.forEach(function (i) {
        i.tv = i.base * f;
        taxable += i.tv;
        if (i.g > 0) {
          var tx = i.tv * i.g / 100;
          byRate[i.g] = (byRate[i.g] || 0) + tx;
          tax += tx;
        }
      });
      var ship = num(m.shipping);
      var cod = m.pay === 'COD' ? num(m.codfee) : 0;
      var raw = taxable + tax + ship + cod;
      var total = Math.round(raw);
      var paid = 0;
      if (m.pay === 'COD') paid = 0;
      else if (m.status === 'paid') paid = total;
      else paid = Math.min(num(m.advance), total);
      return {
        items: items, sub: sub, discount: d, taxable: taxable, byRate: byRate, tax: tax,
        ship: ship, cod: cod, round: total - raw, total: total, paid: paid, due: total - paid,
        inter: isInter()
      };
    }

    function statusInfo(c) {
      if (m.pay === 'COD') return { label: 'COD - PAY ON DELIVERY', warn: true };
      if (m.status === 'paid') return { label: 'PAID', warn: false };
      if (c.paid > 0) return { label: 'PARTLY PAID', warn: true };
      return { label: 'UNPAID', warn: true };
    }

    function ownPaperHtml(forPdf) {
      var c = calc();
      var logo = logoUrl();
      var addr = [v.address_line1, v.address_line2, v.city, v.state, v.postal_code].map(t).filter(Boolean).join(', ');
      var contact = [v.contact_phone, v.contact_email].map(t).filter(Boolean).join('  |  ');
      var st = statusInfo(c);
      var hasGstin = !!t(x.gstin);
      var anyGst = hasGstin || c.tax > 0;
      var anyHsn = c.items.some(function (i) { return !!i.hsn; });
      var title = hasGstin ? 'TAX INVOICE' : 'INVOICE';
      var cust = [];
      if (t(m.cust_phone)) cust.push(esc(m.cust_phone));
      if (t(m.cust_email)) cust.push(esc(m.cust_email));

      var rows = c.items.filter(function (i) { return i.name || i.q || i.p; }).map(function (i) {
        return '<tr><td><b>' + (esc(i.name) || '-') + '</b></td>' +
          (anyHsn ? '<td>' + esc(i.hsn) + '</td>' : '') +
          '<td class="r">' + esc(String(i.q)) + '</td>' +
          '<td class="r">' + money(m.incl ? i.p / (1 + i.g / 100) : i.p) + '</td>' +
          (anyGst ? '<td class="r">' + esc(String(i.g)) + '%</td>' : '') +
          '<td class="r"><b>' + money(i.base) + '</b></td></tr>';
      }).join('');

      var taxRows = '';
      Object.keys(c.byRate).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (rate) {
        var amt = c.byRate[rate];
        if (c.inter) {
          taxRows += '<div><span>IGST @' + esc(rate) + '%</span><span>' + money(amt) + '</span></div>';
        } else {
          var half = Number(rate) / 2;
          taxRows += '<div><span>CGST @' + esc(String(half)) + '%</span><span>' + money(amt / 2) + '</span></div>' +
                     '<div><span>SGST @' + esc(String(half)) + '%</span><span>' + money(amt / 2) + '</span></div>';
        }
      });

      var payBox = '';
      if ((t(x.upi) || t(x.bank)) && c.due > 0) {
        payBox = '<div class="p-box"><div class="p-lbl">PAYMENT DETAILS</div>' +
          (t(x.upi) ? '<div>UPI: <b>' + esc(x.upi) + '</b></div>' : '') +
          (t(x.bank) ? '<div>' + esc(x.bank).replace(/\n/g, '<br>') + '</div>' : '') + '</div>';
      }
      var notesBox = t(m.notes) ? '<div class="p-box"><div class="p-lbl">NOTES</div>' + esc(m.notes).replace(/\n/g, '<br>') + '</div>' : '';
      var termsBox = t(x.terms) ? '<div class="p-box"><div class="p-lbl">TERMS &amp; CONDITIONS</div>' + esc(x.terms).replace(/\n/g, '<br>') + '</div>' : '';

      var totHtml =
        '<div><span>Subtotal</span><span>' + money(c.sub) + '</span></div>' +
        (c.discount > 0 ? '<div><span>Discount</span><span>- ' + money(c.discount) + '</span></div>' : '') +
        (anyGst ? '<div><span>Taxable value</span><span>' + money(c.taxable) + '</span></div>' : '') +
        taxRows +
        (c.ship > 0 ? '<div><span>Shipping</span><span>' + money(c.ship) + '</span></div>' : '') +
        (c.cod > 0 ? '<div><span>COD charge</span><span>' + money(c.cod) + '</span></div>' : '') +
        (Math.abs(c.round) >= 0.005 ? '<div><span>Round off</span><span>' + (c.round < 0 ? '- ' : '') + money(Math.abs(c.round)) + '</span></div>' : '') +
        '<div class="g"><span>Total</span><span>' + money(c.total) + '</span></div>' +
        (m.pay === 'COD'
          ? '<div class="d"><span>Amount to collect (COD)</span><span>' + money(c.due) + '</span></div>'
          : '<div><span>Amount paid</span><span>' + money(c.paid) + '</span></div>' +
            (c.due > 0 ? '<div class="d"><span>Balance due</span><span>' + money(c.due) + '</span></div>' : ''));

      return '<div class="oi-paper' + (forPdf ? ' oi-pdf' : ' oi-own') + '">' +
        '<div class="p-head">' +
          '<div class="p-brandrow">' +
            (logo ? '<img class="p-logo" src="' + esc(logo) + '" alt="" referrerpolicy="no-referrer" crossorigin="anonymous">' : '') +
            '<div><div class="p-brand">' + (nl(v.business_display_name) || 'Your business') + '</div>' +
            (addr ? '<div class="p-muted">' + nl(addr) + '</div>' : '') +
            (contact ? '<div class="p-muted">' + nl(contact) + '</div>' : '') +
            (t(v.website) ? '<div class="p-muted">' + nl(v.website) + '</div>' : '') +
            (t(x.gstin) ? '<div class="p-muted">GSTIN: <b>' + esc(x.gstin.toUpperCase()) + '</b></div>' : '') +
            (t(x.pan) ? '<div class="p-muted">PAN: <b>' + esc(x.pan.toUpperCase()) + '</b></div>' : '') +
            '</div></div>' +
          '<div class="p-title"><b>' + title + '</b><span class="p-badge' + (st.warn ? ' w' : '') + '">' + esc(st.label) + '</span></div>' +
        '</div>' +
        '<div class="p-two">' +
          '<div><div class="p-lbl">INVOICE DETAILS</div>' +
            '<div class="p-kv"><span>Invoice no.</span><b>' + esc(m.inv_no) + '</b></div>' +
            '<div class="p-kv"><span>Invoice date</span><b>' + esc(prettyIso(m.inv_date)) + '</b></div>' +
            '<div class="p-kv"><span>Payment method</span><b>' + esc(m.pay) + '</b></div>' +
            (anyGst && t(m.cust_state) ? '<div class="p-kv"><span>Place of supply</span><b>' + esc(m.cust_state) + '</b></div>' : '') +
          '</div>' +
          '<div><div class="p-lbl">BILL TO</div>' +
            '<div><b>' + (esc(m.cust_name) || '-') + '</b></div>' +
            (cust.length ? '<div class="p-muted">' + cust.join('  |  ') + '</div>' : '') +
            (t(m.cust_addr) ? '<div class="p-muted">' + esc(m.cust_addr).replace(/\n/g, '<br>') + '</div>' : '') +
            (t(m.cust_state) ? '<div class="p-muted">' + esc(m.cust_state) + '</div>' : '') +
            (t(m.cust_gstin) ? '<div class="p-muted">GSTIN: <b>' + esc(m.cust_gstin.toUpperCase()) + '</b></div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="p-wrap"><table><thead><tr><th>ITEM</th>' + (anyHsn ? '<th>HSN/SAC</th>' : '') +
          '<th class="r">QTY</th><th class="r">RATE</th>' + (anyGst ? '<th class="r">GST</th>' : '') + '<th class="r">AMOUNT</th></tr></thead>' +
          '<tbody>' + rows + '</tbody></table></div>' +
        '<div class="p-tot">' + totHtml + '</div>' +
        '<div class="p-words">Amount in words: <b>Indian Rupees ' + esc(words(c.total)) + ' Only</b></div>' +
        payBox + notesBox + termsBox +
        '<div class="p-foot"><span>Thanks for choosing <b>' + (nl(v.business_display_name) || 'us') + '</b></span></div>' +
        '<div class="p-glime">Invoice made with GLIME<b>glime.online</b></div>' +
      '</div>';
    }

    function ownFormHtml() {
      function opt(list, cur) {
        return list.map(function (o) { return '<option value="' + esc(o) + '"' + (String(o) === String(cur) ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('');
      }
      return '' +
        '<div class="oi-info"><b>Your own invoice, in your brand.</b> Fill the details, then download or share it. ' +
          'GLIME does not number, store or send these invoices. You are the one who issues them, so enter only real sales of your own business. ' +
          'Your business name, address and logo come from the <b>Invoice details</b> you saved in the first tab.</div>' +

        '<div class="card"><h3>Your business (on the invoice)</h3>' +
          '<p class="oi-sub">These are kept only on this device.</p>' +
          '<div class="oi-grid">' +
            '<div><label for="oxGstin">GSTIN (optional)</label><input id="oxGstin" data-x="gstin" maxlength="15" autocapitalize="characters" placeholder="22AAAAA0000A1Z5" value="' + esc(x.gstin) + '"><small>With GSTIN the invoice becomes a Tax Invoice.</small></div>' +
            '<div><label for="oxPan">PAN (optional)</label><input id="oxPan" data-x="pan" maxlength="10" autocapitalize="characters" value="' + esc(x.pan) + '"></div>' +
            '<div><label for="oxUpi">UPI ID (optional)</label><input id="oxUpi" data-x="upi" maxlength="80" placeholder="name@bank" value="' + esc(x.upi) + '"></div>' +
            '<div><label for="oxPrefix">Invoice number prefix</label><input id="oxPrefix" data-x="prefix" maxlength="10" value="' + esc(x.prefix) + '"></div>' +
            '<div class="oi-full"><label for="oxBank">Bank details (optional)</label><textarea id="oxBank" data-x="bank" maxlength="300" placeholder="Account name, A/C no., IFSC, bank">' + esc(x.bank) + '</textarea></div>' +
            '<div class="oi-full"><label for="oxTerms">Terms &amp; conditions (optional)</label><textarea id="oxTerms" data-x="terms" maxlength="500" placeholder="Returns, warranty, payment terms">' + esc(x.terms) + '</textarea></div>' +
          '</div></div>' +

        '<div class="card"><h3>Customer</h3>' +
          '<div class="oi-grid">' +
            '<div class="oi-full"><label for="omName">Customer name</label><input id="omName" data-m="cust_name" maxlength="120" value="' + esc(m.cust_name) + '"></div>' +
            '<div><label for="omPhone">Mobile number</label><input id="omPhone" data-m="cust_phone" type="tel" inputmode="tel" maxlength="20" placeholder="+91 98765 43210" value="' + esc(m.cust_phone) + '"></div>' +
            '<div><label for="omEmail">Email (optional)</label><input id="omEmail" data-m="cust_email" type="email" inputmode="email" maxlength="120" value="' + esc(m.cust_email) + '"></div>' +
            '<div class="oi-full"><label for="omAddr">Address (optional)</label><textarea id="omAddr" data-m="cust_addr" maxlength="250">' + esc(m.cust_addr) + '</textarea></div>' +
            '<div><label for="omState">State (optional)</label><input id="omState" data-m="cust_state" maxlength="60" value="' + esc(m.cust_state) + '"></div>' +
            '<div><label for="omGstin">Customer GSTIN (optional)</label><input id="omGstin" data-m="cust_gstin" maxlength="15" autocapitalize="characters" value="' + esc(m.cust_gstin) + '"></div>' +
          '</div></div>' +

        '<div class="card"><h3>Invoice</h3>' +
          '<div class="oi-grid">' +
            '<div><label for="omNo">Invoice number</label><input id="omNo" data-m="inv_no" maxlength="30" value="' + esc(m.inv_no) + '"></div>' +
            '<div><label for="omDate">Invoice date</label><input id="omDate" data-m="inv_date" type="date" value="' + esc(m.inv_date) + '"></div>' +
            '<div><label for="omPay">Payment method</label><select id="omPay" data-m="pay" data-redraw="1">' + opt(PAY_MODES, m.pay) + '</select></div>' +
            '<div id="omStatusBox"></div>' +
            '<div><label for="omSupply">GST type</label><select id="omSupply" data-m="supply">' +
              '<option value="auto"' + (m.supply === 'auto' ? ' selected' : '') + '>Auto (by state)</option>' +
              '<option value="intra"' + (m.supply === 'intra' ? ' selected' : '') + '>Same state (CGST + SGST)</option>' +
              '<option value="inter"' + (m.supply === 'inter' ? ' selected' : '') + '>Other state (IGST)</option></select></div>' +
            '<div style="display:flex;align-items:flex-end"><label class="oi-chk"><input type="checkbox" id="omIncl" data-m="incl"' + (m.incl ? ' checked' : '') + '>Prices already include GST</label></div>' +
          '</div></div>' +

        '<div class="card"><h3>Items</h3><div id="omItems"></div>' +
          '<button type="button" class="btn" id="omAdd">+ Add item</button></div>' +

        '<div class="card"><h3>Charges &amp; notes</h3>' +
          '<div class="oi-grid">' +
            '<div><label for="omDisc">Discount (Rs.)</label><input id="omDisc" data-m="discount" inputmode="decimal" placeholder="0" value="' + esc(m.discount) + '"></div>' +
            '<div><label for="omShip">Shipping (Rs.)</label><input id="omShip" data-m="shipping" inputmode="decimal" placeholder="0" value="' + esc(m.shipping) + '"></div>' +
            '<div id="omExtraBox" class="oi-full"></div>' +
            '<div class="oi-full"><label for="omNotes">Note on invoice (optional)</label><textarea id="omNotes" data-m="notes" maxlength="300">' + esc(m.notes) + '</textarea></div>' +
          '</div></div>' +

        '<div class="card"><h3>Your invoice</h3>' +
          '<div id="omPaper"></div>' +
          '<div class="oi-actions">' +
            '<button type="button" class="btn primary" id="omDl">Download PDF</button>' +
            '<button type="button" class="btn" id="omShare">Share</button>' +
            '<button type="button" class="btn" id="omWa">WhatsApp to customer</button>' +
            '<span class="oi-note" id="omNote" role="status"></span>' +
          '</div>' +
          '<small>Share opens your phone\u2019s share sheet (WhatsApp, email, anything) with the PDF attached. ' +
          '"WhatsApp to customer" opens a chat with the customer\u2019s number and a ready message; attach the downloaded PDF there.</small>' +
        '</div>';
    }

    /* ======================================================
       PAGE
    ====================================================== */
    ctx.container.innerHTML =
      '<div class="oi">' +
        '<div class="section-head">' +
          '<h2>Invoice Generator</h2>' +
          '<p>Set the details that appear on your invoices, or make an invoice of your own.</p>' +
        '</div>' +

        '<div class="oi-seg">' +
          '<button type="button" class="oi-segbtn on" id="oiTabAuto">Invoice details</button>' +
          '<button type="button" class="oi-segbtn" id="oiTabOwn">Make your own invoice</button>' +
        '</div>' +

        '<div id="oiPanelAuto">' +
          '<div class="oi-info"><b>Invoices are created automatically.</b> As soon as a customer\u2019s payment is completed, GLIME sends the invoice PDF on WhatsApp. ' +
            'You only keep the details below up to date.<br><br>' +
            '<b>Automatic invoices are only for real paid orders.</b> They are issued by GLIME for an actual paid order of your business and cannot be edited by hand. ' +
            'For an invoice you want to make yourself, use <b>Make your own invoice</b> above.<br><br>' +
            '<b>Invoice number</b> of automatic invoices is set by GLIME: your client ID and the date, for example <code>' + esc((clientId || 'GLM-0000') + '-' + yyyymmdd()) + '</code>. It cannot be changed, and it always shows which business an order belongs to.</div>' +

          '<div class="card">' +
            '<h3>Details on the invoice</h3>' +
            '<div class="oi-grid">' +
              '<div class="oi-full"><label for="oiName">Business name</label><input id="oiName" data-k="business_display_name" maxlength="120" value="' + esc(v.business_display_name) + '"></div>' +
              '<div><label for="oiPhone">Mobile number</label><input id="oiPhone" data-k="contact_phone" type="tel" inputmode="tel" maxlength="20" placeholder="+91 98765 43210" value="' + esc(v.contact_phone) + '"></div>' +
              '<div><label for="oiEmail">Email</label><input id="oiEmail" data-k="contact_email" type="email" inputmode="email" maxlength="120" value="' + esc(v.contact_email) + '"></div>' +
              '<div class="oi-full"><label for="oiA1">Address line 1</label><input id="oiA1" data-k="address_line1" maxlength="160" value="' + esc(v.address_line1) + '"></div>' +
              '<div class="oi-full"><label for="oiA2">Address line 2 (optional)</label><input id="oiA2" data-k="address_line2" maxlength="160" value="' + esc(v.address_line2) + '"></div>' +
              '<div><label for="oiCity">City</label><input id="oiCity" data-k="city" maxlength="80" value="' + esc(v.city) + '"></div>' +
              '<div><label for="oiState">State</label><input id="oiState" data-k="state" maxlength="80" value="' + esc(v.state) + '"></div>' +
              '<div><label for="oiPin">PIN / postal code</label><input id="oiPin" data-k="postal_code" maxlength="10" inputmode="text" value="' + esc(v.postal_code) + '"></div>' +
              '<div><label for="oiWeb">Website (optional)</label><input id="oiWeb" data-k="website" type="url" inputmode="url" maxlength="200" placeholder="https://" value="' + esc(v.website) + '"></div>' +
            '</div>' +
            '<div class="oi-logo"><span class="oi-dot' + (hasLogo ? '' : ' off') + '"></span><div>' +
              '<b>' + (hasLogo ? 'Your business logo is on every invoice' : 'No business logo yet') + '</b>' +
              '<em>' + (hasLogo ? 'Change it any time in <a href="settings.html">Settings &gt; Profile</a>.' : 'Upload it in <a href="settings.html">Settings &gt; Profile</a> and it will appear on every invoice automatically.') + '</em>' +
            '</div></div>' +
            '<div class="oi-actions">' +
              '<button type="button" class="btn primary" id="oiSave">Save invoice details</button>' +
              '<span class="oi-note" id="oiNote" role="status"></span>' +
            '</div>' +
          '</div>' +

          '<div class="card">' +
            '<h3>Preview</h3>' +
            '<p class="oi-sub">This is a sample. Real invoices use the details of each order.</p>' +
            '<div id="oiPaper"></div>' +
          '</div>' +
        '</div>' +

        '<div id="oiPanelOwn" hidden>' + ownFormHtml() + '</div>' +
      '</div>';

    var root = ctx.container.querySelector('.oi');
    var paperBox = root.querySelector('#oiPaper');
    var noteBox = root.querySelector('#oiNote');
    var saveBtn = root.querySelector('#oiSave');

    function refresh() { paperBox.innerHTML = paperHtml(); }

    function setNote(text, kind) {
      noteBox.textContent = text || '';
      noteBox.className = 'oi-note' + (kind ? ' ' + kind : '');
    }

    root.addEventListener('input', function (e) {
      var k = e.target.getAttribute('data-k');
      if (!k) return;
      v[k] = e.target.value;
      setNote('');
      refresh();
      refreshOwn();
    });

    saveBtn.onclick = async function () {
      var payload = {};
      COLS.forEach(function (k) { payload[k] = t(v[k]); });

      if (payload.contact_phone && !/^\+?[0-9 ()-]{7,20}$/.test(payload.contact_phone)) {
        setNote('Please enter a valid mobile number.', 'err'); return;
      }
      if (payload.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.contact_email)) {
        setNote('Please enter a valid email address.', 'err'); return;
      }
      if (payload.postal_code && !/^[A-Za-z0-9 -]{3,10}$/.test(payload.postal_code)) {
        setNote('Please enter a valid PIN / postal code.', 'err'); return;
      }
      if (payload.website && !/^https?:\/\//i.test(payload.website)) {
        payload.website = 'https://' + payload.website;
        v.website = payload.website;
        root.querySelector('#oiWeb').value = payload.website;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      setNote('');
      try {
        var r = await sb.rpc('client_save_invoice_profile', { p_details: payload });
        if (r.error) throw r.error;
        setNote('Saved. Your next invoices will use these details.', 'ok');
        ctx.ui.toast('Invoice details saved');
        refresh();
        refreshOwn();
      } catch (err) {
        setNote(isMissingFn(err)
          ? 'Saving is not switched on for your account yet, so nothing was changed.'
          : ((err && err.message) || 'Could not save. Please try again.'), 'err');
      }
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save invoice details';
    };

    refresh();

    /* ======================================================
       PART 2 wiring: own invoice
    ====================================================== */
    var panelAuto = root.querySelector('#oiPanelAuto');
    var panelOwn = root.querySelector('#oiPanelOwn');
    var tabAuto = root.querySelector('#oiTabAuto');
    var tabOwn = root.querySelector('#oiTabOwn');
    var ownPaperBox = root.querySelector('#omPaper');
    var itemsBox = root.querySelector('#omItems');
    var statusBox = root.querySelector('#omStatusBox');
    var extraBox = root.querySelector('#omExtraBox');
    var ownNote = root.querySelector('#omNote');

    function showTab(own) {
      panelAuto.hidden = own;
      panelOwn.hidden = !own;
      tabAuto.className = 'oi-segbtn' + (own ? '' : ' on');
      tabOwn.className = 'oi-segbtn' + (own ? ' on' : '');
      if (own) refreshOwn();
    }
    tabAuto.onclick = function () { showTab(false); };
    tabOwn.onclick = function () { showTab(true); };

    function setOwnNote(text, kind) {
      ownNote.textContent = text || '';
      ownNote.className = 'oi-note' + (kind ? ' ' + kind : '');
    }

    function refreshOwn() { ownPaperBox.innerHTML = ownPaperHtml(); }

    function drawStatusAndExtras() {
      if (m.pay === 'COD') {
        statusBox.innerHTML = '<label>Status</label><div class="oi-note" style="padding-top:10px">COD: the customer pays on delivery</div>';
        extraBox.innerHTML = '<label for="omCod">COD charge (Rs.)</label><input id="omCod" data-m="codfee" inputmode="decimal" placeholder="0" value="' + esc(m.codfee) + '">';
      } else {
        statusBox.innerHTML = '<label for="omStatus">Status</label><select id="omStatus" data-m="status" data-redraw="1">' +
          '<option value="paid"' + (m.status === 'paid' ? ' selected' : '') + '>Paid</option>' +
          '<option value="unpaid"' + (m.status === 'unpaid' ? ' selected' : '') + '>Unpaid / part paid</option></select>';
        extraBox.innerHTML = m.status === 'unpaid'
          ? '<label for="omAdv">Amount already paid (Rs.)</label><input id="omAdv" data-m="advance" inputmode="decimal" placeholder="0" value="' + esc(m.advance) + '">'
          : '';
      }
    }

    function drawItems() {
      itemsBox.innerHTML = m.items.map(function (it, idx) {
        return '<div class="oi-item">' +
          '<div class="oi-itemhead"><span>Item ' + (idx + 1) + '</span>' +
            (m.items.length > 1 ? '<button type="button" class="oi-rm" data-rm="' + idx + '">Remove</button>' : '') + '</div>' +
          '<label for="omIn' + idx + '">Item name</label>' +
          '<input id="omIn' + idx + '" data-i="' + idx + '" data-f="name" maxlength="140" value="' + esc(it.name) + '">' +
          '<div class="oi-grid4">' +
            '<div><label>HSN/SAC</label><input data-i="' + idx + '" data-f="hsn" maxlength="10" inputmode="numeric" value="' + esc(it.hsn) + '"></div>' +
            '<div><label>Qty</label><input data-i="' + idx + '" data-f="qty" inputmode="decimal" value="' + esc(it.qty) + '"></div>' +
            '<div><label>Price (Rs.)</label><input data-i="' + idx + '" data-f="price" inputmode="decimal" value="' + esc(it.price) + '"></div>' +
            '<div><label>GST %</label><select data-i="' + idx + '" data-f="gst">' +
              GST_RATES.map(function (g) { return '<option value="' + g + '"' + (String(it.gst) === g ? ' selected' : '') + '>' + g + '%</option>'; }).join('') +
            '</select></div>' +
          '</div></div>';
      }).join('');
    }

    function onOwnChange(e) {
      var el = e.target;
      var kx = el.getAttribute('data-x');
      var km = el.getAttribute('data-m');
      var ki = el.getAttribute('data-i');
      if (kx) {
        x[kx] = el.value;
        lsSet(XKEY, x);
      } else if (km) {
        m[km] = el.type === 'checkbox' ? el.checked : el.value;
        if (el.getAttribute('data-redraw') && e.type === 'change') drawStatusAndExtras();
      } else if (ki !== null) {
        m.items[Number(ki)][el.getAttribute('data-f')] = el.value;
      } else {
        return;
      }
      setOwnNote('');
      refreshOwn();
    }
    panelOwn.addEventListener('input', onOwnChange);
    panelOwn.addEventListener('change', function (e) {
      if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') onOwnChange(e);
    });

    panelOwn.addEventListener('click', function (e) {
      var rm = e.target.getAttribute && e.target.getAttribute('data-rm');
      if (rm !== null && rm !== undefined) {
        m.items.splice(Number(rm), 1);
        if (!m.items.length) m.items.push(newItem());
        drawItems();
        refreshOwn();
      }
    });

    root.querySelector('#omAdd').onclick = function () {
      m.items.push(newItem());
      drawItems();
      refreshOwn();
    };

    drawStatusAndExtras();
    drawItems();
    refreshOwn();

    /* ---------- checks + file ---------- */
    function checkOwn() {
      if (!t(v.business_display_name)) return 'Add your business name in the Invoice details tab first.';
      if (!t(m.cust_name)) return 'Enter the customer name.';
      if (t(m.cust_phone) && !/^\+?[0-9 ()-]{7,20}$/.test(t(m.cust_phone))) return 'Please enter a valid customer mobile number.';
      if (t(x.gstin) && !/^[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][0-9A-Za-z]Z[0-9A-Za-z]$/.test(t(x.gstin))) return 'Your GSTIN does not look right (15 characters).';
      if (t(m.cust_gstin) && !/^[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][0-9A-Za-z]Z[0-9A-Za-z]$/.test(t(m.cust_gstin))) return 'The customer GSTIN does not look right (15 characters).';
      if (!t(m.inv_no)) return 'Enter an invoice number.';
      var okItem = m.items.some(function (i) { return t(i.name) && num(i.qty) > 0 && num(i.price) > 0; });
      if (!okItem) return 'Add at least one item with a name, quantity and price.';
      var bad = m.items.some(function (i) { return (t(i.name) || t(i.price)) && !(t(i.name) && num(i.qty) > 0 && num(i.price) > 0); });
      if (bad) return 'Every item needs a name, a quantity and a price.';
      return '';
    }

    function fileName() {
      return 'Invoice-' + String(m.inv_no).replace(/[^A-Za-z0-9._-]+/g, '-') + '.pdf';
    }

    async function makePdfBlob() {
      await loadPdfLibs();
      var host = document.createElement('div');
      /* kept on screen at left:0 (behind the page): off-screen hosts make html2canvas cut the left side */
      host.style.cssText = 'position:absolute;left:0;top:0;width:794px;background:#fff;z-index:-1;pointer-events:none';
      host.innerHTML = ownPaperHtml(true);
      document.body.appendChild(host);
      var node = host.firstChild;
      var canvas;
      var opts = { scale: 2, backgroundColor: '#ffffff', useCORS: true, x: 0, y: 0, scrollX: 0, scrollY: 0, windowWidth: 794 };
      try {
        try {
          canvas = await window.html2canvas(node, opts);
        } catch (e1) {
          var im = node.querySelector('.p-logo');
          if (im) im.remove();
          canvas = await window.html2canvas(node, opts);
        }
      } finally {
        document.body.removeChild(host);
      }
      var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      /* page frame: 8 mm margin, a line on all four sides of every page */
      var pw = 210, ph = 297, mg = 8;
      var cw = pw - 2 * mg, chh = ph - 2 * mg;
      var pagePx = Math.floor(canvas.width * chh / cw);
      var y = 0, first = true;
      while (y < canvas.height) {
        var h = Math.min(pagePx, canvas.height - y);
        var part = document.createElement('canvas');
        part.width = canvas.width;
        part.height = h;
        var pc = part.getContext('2d');
        pc.fillStyle = '#ffffff';
        pc.fillRect(0, 0, part.width, part.height);
        pc.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (!first) pdf.addPage();
        pdf.addImage(part.toDataURL('image/jpeg', 0.95), 'JPEG', mg, mg, cw, h * cw / canvas.width);
        pdf.setDrawColor(28, 33, 48);
        pdf.setLineWidth(0.5);
        pdf.rect(mg, mg, cw, chh);
        first = false;
        y += h;
      }
      return pdf.output('blob');
    }

    function bumpCounter() {
      var n = Number(lsGet(NKEY)) || 0;
      var mm = String(m.inv_no).match(/(\d+)\s*$/);
      var used = mm ? Number(mm[1]) : n + 1;
      if (used > n) lsSet(NKEY, used);
    }

    function shareText() {
      var c = calc();
      var line = (t(v.business_display_name) || 'Invoice') + ' - Invoice ' + m.inv_no + '\n' +
        'Date: ' + prettyIso(m.inv_date) + '\n' +
        'Total: ' + money(c.total) + '\n';
      if (m.pay === 'COD') line += 'Pay on delivery (COD): ' + money(c.due) + '\n';
      else if (c.due > 0) line += 'Balance due: ' + money(c.due) + '\n';
      else line += 'Status: Paid\n';
      return line + 'Thank you for your business!';
    }

    function downloadBlob(blob, name) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 1500);
    }

    async function guarded(btn, label, work) {
      var err = checkOwn();
      if (err) { setOwnNote(err, 'err'); return; }
      btn.disabled = true;
      btn.textContent = 'Please wait...';
      setOwnNote('');
      try { await work(); }
      catch (e) {
        if (!(e && e.name === 'AbortError')) setOwnNote((e && e.message) || 'Something went wrong. Please try again.', 'err');
      }
      btn.disabled = false;
      btn.textContent = label;
    }

    var dlBtn = root.querySelector('#omDl');
    var shBtn = root.querySelector('#omShare');
    var waBtn = root.querySelector('#omWa');

    dlBtn.onclick = function () {
      guarded(dlBtn, 'Download PDF', async function () {
        var blob = await makePdfBlob();
        downloadBlob(blob, fileName());
        bumpCounter();
        setOwnNote('Invoice downloaded.', 'ok');
      });
    };

    shBtn.onclick = function () {
      guarded(shBtn, 'Share', async function () {
        var blob = await makePdfBlob();
        var file = new File([blob], fileName(), { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Invoice ' + m.inv_no, text: shareText() });
          bumpCounter();
          setOwnNote('Shared.', 'ok');
        } else {
          downloadBlob(blob, fileName());
          bumpCounter();
          window.open('https://wa.me/?text=' + encodeURIComponent(shareText()), '_blank', 'noopener');
          setOwnNote('This browser cannot attach files while sharing. The PDF was downloaded: attach it in the chat that opened.', 'ok');
        }
      });
    };

    waBtn.onclick = function () {
      var err = checkOwn();
      if (err) { setOwnNote(err, 'err'); return; }
      var d = phoneDigits(m.cust_phone);
      window.open('https://wa.me/' + d + '?text=' + encodeURIComponent(shareText()), '_blank', 'noopener');
      setOwnNote(d ? 'WhatsApp opened. Download the PDF and attach it in the chat.' : 'Add the customer\u2019s mobile number to open their chat directly.', d ? 'ok' : 'err');
    };
  }

  window.GLIME_OTHERS.register({
    id: 'invoices',
    label: 'Invoice Generator',
    order: 20,
    render: renderInvoices
  });
})();
