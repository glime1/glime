/* =========================================================
   GLIME SETTINGS — FLOWS MODULE (WhatsApp Flows)
   ---------------------------------------------------------
   Registers Settings > Flows through window.GLIME_SETTINGS.

   What the client does here:
   1. Picks which details the form should ask (name, phone, address,
      PIN code ...) from a fixed list, or starts from a preset.
   2. Saves the draft and publishes it to WhatsApp (Meta).
   3. Turns "Let AI send this form" ON. The AI then sends the form when
      the customer wants to order, instead of asking details one by one.

   FRONTEND ONLY. The backend this file talks to is the Edge Function
   `whatsapp-flow-manage` (verify_jwt = true). Until it is deployed it
   answers 404 and this page shows a preview-only "Coming soon" notice,
   exactly like the Webhook connector card does.

   Edge Function contract (POST, JSON, user JWT; always JSON back)
   ---------------------------------------------------------------
   { action:'status' }
       -> { ok:true, flow:null | {
              status:'draft'|'published'|'changes_pending'|'error',
              enabled:boolean, meta_flow_id:string|null, last_error:string|null,
              title, intro, button_text, submit_text, trigger:'order'|'lead',
              fields:[{key,label,required}], updated_at } }
   { action:'save', flow:{ title, intro, button_text, submit_text, trigger, fields[] } }
       -> { ok:true, status }
   { action:'publish' }
       -> { ok:true, status:'published', meta_flow_id }
   { action:'set_enabled', enabled:boolean }
       -> { ok:true, enabled }
   Errors: { ok:false, message:'...' } with a non-2xx status.
   Do NOT answer 404 for normal errors (404 means "not deployed").

   Field keys match the existing customer columns on purpose
   (house_no, village_locality, landmark, district, state, pincode),
   so the answer can be saved the same way whatsapp-address-capture does.
   ========================================================= */
(function(){
'use strict';

const S = window.GLIME_SETTINGS;
if(!S || typeof S.register !== 'function'){
  console.warn('GLIME Flows: Settings shell not found');
  return;
}

const FN = 'whatsapp-flow-manage';
const MAX_FIELDS = 12;

const LIMITS = {title:30, intro:200, button:20, submit:20, label:40};

/* Fixed list of questions a client can switch on. Keys are stable (backend maps them). */
const CATALOG = [
  {key:'full_name',        label:'Full name',                 group:'Contact',  kind:'text'},
  {key:'phone',            label:'Mobile number',             group:'Contact',  kind:'phone'},
  {key:'email',            label:'Email',                     group:'Contact',  kind:'email'},
  {key:'house_no',         label:'House / flat no.',          group:'Address',  kind:'text'},
  {key:'village_locality', label:'Area / village',            group:'Address',  kind:'text'},
  {key:'landmark',         label:'Landmark',                  group:'Address',  kind:'text'},
  {key:'district',         label:'City / district',           group:'Address',  kind:'text'},
  {key:'state',            label:'State',                     group:'Address',  kind:'state'},
  {key:'pincode',          label:'PIN code',                  group:'Address',  kind:'pin'},
  {key:'product',          label:'Product / service wanted',  group:'Business', kind:'text'},
  {key:'quantity',         label:'Quantity',                  group:'Business', kind:'number'},
  {key:'budget',           label:'Budget',                    group:'Business', kind:'text'},
  {key:'preferred_date',   label:'Preferred date',            group:'Business', kind:'date'},
  {key:'payment_method',   label:'Payment method',            group:'Business', kind:'choice', options:['Cash on delivery','UPI / online']},
  {key:'notes',            label:'Anything else?',            group:'Business', kind:'long'}
];

const KIND_NAME = {
  text:'Short text', phone:'Phone number', email:'Email', state:'State list',
  pin:'6-digit PIN code', number:'Number', date:'Date', choice:'Choice', long:'Long text'
};

const PRESETS = {
  order: {
    name:'Order & delivery',
    title:'Order details',
    intro:'Please fill in your details so we can complete your order.',
    keys:['full_name','phone','house_no','village_locality','landmark','district','state','pincode','notes'],
    required:['full_name','phone','house_no','village_locality','district','state','pincode']
  },
  lead: {
    name:'Lead / enquiry',
    title:'Tell us what you need',
    intro:'Share a few details and our team will get back to you.',
    keys:['full_name','phone','product','budget','notes'],
    required:['full_name','phone','product']
  },
  appointment: {
    name:'Appointment',
    title:'Book an appointment',
    intro:'Choose a date and we will confirm your slot.',
    keys:['full_name','phone','preferred_date','notes'],
    required:['full_name','phone','preferred_date']
  }
};

const TRIGGERS = [
  {v:'order', t:'When the customer wants to order'},
  {v:'lead',  t:'When the customer shows interest (lead details)'}
];

const STATUS_TEXT = {
  draft:'Draft',
  published:'Published',
  changes_pending:'Unpublished changes',
  error:'Needs attention'
};

const STYLE = `
.gfl-card{background:var(--surf);border:1px solid var(--bd);border-radius:18px;padding:18px;margin-bottom:15px}
.gfl-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px}
.gfl-title b{font-size:1.02rem}
.gfl-intro{color:var(--mu);font-size:.74rem;margin-bottom:10px}
.gfl-banner{border-radius:14px;padding:13px 15px;font-size:.76rem;margin-bottom:14px;border:1px solid var(--bd);background:var(--surf);color:var(--mu)}
.gfl-banner b{color:var(--tx)}
.gfl-banner.warn{border-color:rgba(255,130,145,.38);color:var(--rd)}
.gfl-banner a{color:var(--cy);font-weight:800}
.gfl-badge{font-size:.64rem;font-weight:800;padding:4px 9px;border-radius:99px;border:1px solid var(--bd);color:var(--mu);white-space:nowrap}
.gfl-badge.published{color:var(--gr);border-color:rgba(80,245,168,.38)}
.gfl-badge.changes_pending{color:#ffd166;border-color:rgba(255,209,102,.4)}
.gfl-badge.error{color:var(--rd);border-color:rgba(255,130,145,.38)}
.gfl-chips{display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 14px}
.gfl-chip{border:1px solid var(--bd);background:transparent;color:var(--tx);border-radius:99px;padding:8px 14px;font-size:.74rem;font-weight:800}
.gfl-chip:hover{border-color:rgba(82,232,255,.45);color:var(--cy)}
.gfl-lbl{display:block;font-size:.72rem;font-weight:800;margin:12px 0 5px}
.gfl-lbl small{color:var(--mu);font-weight:600}
.gfl-txt,.gfl-area{
  width:100%;background:var(--surf2);color:var(--tx);border:1px solid var(--bd);
  border-radius:9px;padding:10px 11px;outline:none
}
.gfl-txt:focus,.gfl-area:focus{border-color:rgba(82,232,255,.45)}
.gfl-area{min-height:70px;resize:vertical}
.gfl-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.gfl-group{color:var(--mu);font-size:.66rem;font-weight:800;letter-spacing:.12em;margin:16px 0 4px}
.gfl-field{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--bd)}
.gfl-field.off .gfl-fmain{opacity:.45}
.gfl-fmain{flex:1;min-width:0}
.gfl-fmain small{display:block;color:var(--mu);font-size:.66rem;margin-top:3px}
.gfl-req{display:flex;align-items:center;gap:6px;font-size:.7rem;color:var(--mu);flex:none}
.gfl-count{color:var(--mu);font-size:.72rem;margin-top:10px}
.gfl-warn{color:var(--rd);font-size:.72rem;margin-top:8px;display:none}
.gfl-warn.show{display:block}
.gfl-phone{
  max-width:330px;margin:0 auto;background:#0b141a;border:1px solid var(--bd);border-radius:24px;padding:14px
}
.gfl-sheet{background:#fff;color:#111;border-radius:16px;padding:16px}
.gfl-sheet h4{font-size:1rem;margin-bottom:4px}
.gfl-sheet p{font-size:.74rem;color:#555;margin-bottom:12px}
.gfl-pf{margin-bottom:10px}
.gfl-pf span{display:block;font-size:.68rem;color:#444;margin-bottom:3px}
.gfl-pf i{display:block;border:1px solid #cfd6dc;border-radius:8px;height:32px;font-style:normal;font-size:.68rem;color:#9aa5ae;padding:8px 9px}
.gfl-pf i.long{height:58px}
.gfl-pf i.sel:after{content:"▾";float:right}
.gfl-pf em{display:block;font-style:normal;font-size:.7rem;color:#444;padding:2px 0}
.gfl-go{display:block;background:#25d366;color:#05230f;text-align:center;font-weight:800;font-size:.78rem;border-radius:99px;padding:10px;margin-top:6px}
.gfl-empty{color:#889;font-size:.72rem;text-align:center;padding:14px 0}
@media(max-width:760px){
  .gfl-two{grid-template-columns:1fr}
  .gfl-field{flex-wrap:wrap}
  .gfl-fmain{flex-basis:calc(100% - 70px)}
}
`;

function injectStyle(){
  if(document.getElementById('gflStyle')) return;
  const el = document.createElement('style');
  el.id = 'gflStyle';
  el.textContent = STYLE;
  document.head.appendChild(el);
}

const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

/* ---------- field selection helpers ---------- */
function blankSel(){
  const sel = {};
  CATALOG.forEach(f => { sel[f.key] = {on:false, label:f.label, required:false}; });
  return sel;
}

function applyPreset(sel, p){
  CATALOG.forEach(f => {
    sel[f.key].on = p.keys.indexOf(f.key) >= 0;
    sel[f.key].required = p.required.indexOf(f.key) >= 0;
    sel[f.key].label = f.label;
  });
}

function fromFlow(flow){
  const sel = blankSel();
  (flow && Array.isArray(flow.fields) ? flow.fields : []).forEach(x => {
    if(x && sel[x.key]){
      sel[x.key].on = true;
      sel[x.key].label = clean(x.label) || sel[x.key].label;
      sel[x.key].required = !!x.required;
    }
  });
  return sel;
}

function toFields(sel){
  return CATALOG.filter(f => sel[f.key].on).map(f => ({
    key: f.key,
    label: clean(sel[f.key].label) || f.label,
    required: !!sel[f.key].required
  }));
}

/* ---------- backend call (Edge Function, one endpoint, many actions) ---------- */
async function call(sb, body){
  const {data, error} = await sb.functions.invoke(FN, {body});
  if(error){
    let status = error.context && error.context.status;
    let message = '';
    try{
      const j = await error.context.json();
      message = (j && (j.message || j.error)) || '';
    }catch(e){ /* not JSON */ }
    return {ok:false, status, message: message || error.message || 'Request failed'};
  }
  if(data && data.ok === false) return {ok:false, status:200, message: data.message || 'Request failed'};
  return {ok:true, data: data || {}};
}

function previewField(esc, f, spec){
  const star = spec.required ? ' *' : '';
  const label = `<span>${esc(clean(spec.label) || f.label)}${star}</span>`;
  if(f.kind === 'choice'){
    return `<div class="gfl-pf">${label}${(f.options || []).map(o => `<em>○ ${esc(o)}</em>`).join('')}</div>`;
  }
  const cls = f.kind === 'long' ? 'long' : (f.kind === 'state' ? 'sel' : '');
  const ph = f.kind === 'date' ? 'dd / mm / yyyy' : (f.kind === 'state' ? 'Select' : 'Type here');
  return `<div class="gfl-pf">${label}<i class="${cls}">${ph}</i></div>`;
}

S.register({
  id:'flows',
  label:'Flows',
  order:27,
  render: async function({container, api, state, ui}){
    injectStyle();
    const esc = ui.escapeHtml;
    const sb = api.supabase;

    const head = `
      <div class="section-head">
        <h2>Flows</h2>
        <p>A simple WhatsApp form your AI sends to collect order or lead details in one go.</p>
      </div>`;

    container.innerHTML = head + '<div class="loading">Loading Flows…</div>';

    if(!sb || !state.client){
      container.innerHTML = head + '<div class="error">Your account could not be identified. Please refresh the page.</div>';
      return;
    }

    const waConnected = (api.getConnections() || []).some(c => c.channel === 'whatsapp' && c.status === 'connected');

    /* ---- load current flow ---- */
    let notReady = false;
    let remote = null;
    const first = await call(sb, {action:'status'});
    if(first.ok){
      remote = first.data.flow || null;
    }else if(first.status === 404){
      notReady = true;
    }else{
      container.innerHTML = head + `
        <div class="error">Could not load Flows. ${esc(first.message)}</div>
        <div class="actions"><button class="btn" type="button" id="gflRetry">Try again</button></div>`;
      container.querySelector('#gflRetry').onclick = () => S.openModule ? S.openModule('flows') : location.reload();
      return;
    }

    /* ---- working model ---- */
    const m = {
      title:  remote ? clean(remote.title)       : PRESETS.order.title,
      intro:  remote ? clean(remote.intro)       : PRESETS.order.intro,
      button: remote ? clean(remote.button_text) : 'Fill details',
      submit: remote ? clean(remote.submit_text) : 'Submit',
      trigger: remote && remote.trigger ? remote.trigger : 'order',
      status: remote ? (remote.status || 'draft') : 'draft',
      enabled: !!(remote && remote.enabled),
      flowId: remote ? (remote.meta_flow_id || null) : null,
      lastError: remote ? (remote.last_error || '') : '',
      dirty: false,
      sel: remote ? fromFlow(remote) : blankSel()
    };
    if(!remote) applyPreset(m.sel, PRESETS.order);

    const hasLive = () => !!m.flowId && (m.status === 'published' || m.status === 'changes_pending');
    const shownStatus = () => (m.dirty && m.status === 'published') ? 'changes_pending' : m.status;

    /* ---- layout ---- */
    const banners = [];
    if(notReady){
      banners.push('<div class="gfl-banner"><b>Coming soon.</b> You can design your form and see the preview below. Saving and publishing will switch on as soon as Flows is live on your account.</div>');
    }
    if(!waConnected){
      banners.push('<div class="gfl-banner warn"><b>WhatsApp is not connected.</b> Connect WhatsApp in <a href="#channels" data-gfl-go="channels">Channels</a> before you publish a Flow.</div>');
    }

    const groups = ['Contact','Address','Business'];
    const fieldRows = groups.map(g => `
      <div class="gfl-group">${esc(g.toUpperCase())}</div>
      ${CATALOG.filter(f => f.group === g).map(f => `
        <div class="gfl-field" data-gfl-row="${esc(f.key)}">
          <label class="sw" title="Ask this question">
            <input type="checkbox" data-gfl-on data-key="${esc(f.key)}">
            <span></span>
          </label>
          <div class="gfl-fmain">
            <input class="gfl-txt" type="text" maxlength="${LIMITS.label}" data-gfl-label data-key="${esc(f.key)}" aria-label="Question text">
            <small>${esc(KIND_NAME[f.kind] || '')}</small>
          </div>
          <label class="gfl-req"><input type="checkbox" data-gfl-req data-key="${esc(f.key)}"> Required</label>
        </div>`).join('')}
    `).join('');

    container.innerHTML = head + banners.join('') + `
      <section class="gfl-card">
        <div class="gfl-title">
          <b>Status</b>
          <span class="gfl-badge" id="gflBadge"></span>
        </div>
        <div class="row" style="border-top:0">
          <div class="row-info">
            <b>Let AI send this form</b>
            <small>When ON, the AI sends this form instead of asking details one by one. It saves tokens and the details come in correct.</small>
          </div>
          <label class="sw" title="Let AI send this form">
            <input type="checkbox" id="gflEnabled">
            <span></span>
          </label>
        </div>
        <div class="row">
          <div class="row-info">
            <b>When should the AI send it?</b>
            <small>Choose the moment the form is sent to the customer.</small>
          </div>
          <select class="select" id="gflTrigger">
            ${TRIGGERS.map(t => `<option value="${t.v}">${esc(t.t)}</option>`).join('')}
          </select>
        </div>
        <p class="note" id="gflStatusNote"></p>
      </section>

      <section class="gfl-card">
        <div class="gfl-title"><b>Build your form</b></div>
        <p class="gfl-intro">Start from a ready form, then switch questions on or off. Keep it short, because shorter forms get filled more often.</p>

        <div class="gfl-chips" id="gflPresets">
          ${Object.keys(PRESETS).map(k => `<button class="gfl-chip" type="button" data-gfl-preset="${k}">${esc(PRESETS[k].name)}</button>`).join('')}
        </div>

        <label class="gfl-lbl" for="gflTitle">Form title <small>(max ${LIMITS.title} characters)</small></label>
        <input class="gfl-txt" id="gflTitle" maxlength="${LIMITS.title}" type="text">

        <label class="gfl-lbl" for="gflIntro">Short message above the questions <small>(optional)</small></label>
        <textarea class="gfl-area" id="gflIntro" maxlength="${LIMITS.intro}"></textarea>

        <div class="gfl-two">
          <div>
            <label class="gfl-lbl" for="gflButton">Button shown in chat <small>(max ${LIMITS.button})</small></label>
            <input class="gfl-txt" id="gflButton" maxlength="${LIMITS.button}" type="text">
          </div>
          <div>
            <label class="gfl-lbl" for="gflSubmit">Send button <small>(max ${LIMITS.submit})</small></label>
            <input class="gfl-txt" id="gflSubmit" maxlength="${LIMITS.submit}" type="text">
          </div>
        </div>

        ${fieldRows}
        <div class="gfl-count" id="gflCount"></div>
        <div class="gfl-warn" id="gflWarn" role="alert"></div>

        <div class="actions">
          <button class="btn" type="button" id="gflSave">Save draft</button>
          <button class="btn primary" type="button" id="gflPublish">Publish to WhatsApp</button>
        </div>
        <p class="note">Publishing sends the form to Meta for your WhatsApp number. After you change a published form, publish it again.</p>
      </section>

      <section class="gfl-card">
        <div class="gfl-title"><b>Preview</b></div>
        <p class="gfl-intro">This is how your customer will see the form.</p>
        <div class="gfl-phone"><div class="gfl-sheet" id="gflPreview"></div></div>
      </section>`;

    const $ = id => container.querySelector('#' + id);

    /* ---- paint helpers ---- */
    function paintFields(){
      CATALOG.forEach(f => {
        const row = container.querySelector(`[data-gfl-row="${f.key}"]`);
        const s = m.sel[f.key];
        row.classList.toggle('off', !s.on);
        row.querySelector('[data-gfl-on]').checked = s.on;
        row.querySelector('[data-gfl-req]').checked = s.required;
        row.querySelector('[data-gfl-label]').value = s.label;
      });
    }

    function paintPreview(){
      const fields = CATALOG.filter(f => m.sel[f.key].on);
      $('gflPreview').innerHTML = `
        <h4>${esc(m.title || 'Your form')}</h4>
        ${m.intro ? `<p>${esc(m.intro)}</p>` : ''}
        ${fields.length
          ? fields.map(f => previewField(esc, f, m.sel[f.key])).join('')
          : '<div class="gfl-empty">Switch on at least one question.</div>'}
        <span class="gfl-go">${esc(m.submit || 'Submit')}</span>`;
    }

    function paintCount(){
      const n = toFields(m.sel).length;
      $('gflCount').textContent = `${n} of ${MAX_FIELDS} questions switched on`;
    }

    function paintStatus(){
      const st = shownStatus();
      const badge = $('gflBadge');
      badge.textContent = STATUS_TEXT[st] || 'Draft';
      badge.className = 'gfl-badge ' + st;

      const box = $('gflEnabled');
      const live = hasLive();
      box.checked = m.enabled && live;
      box.disabled = !live || notReady;

      let note = '';
      if(m.lastError && st === 'error') note = 'Meta said: ' + m.lastError;
      else if(!live) note = 'Publish the form first. Then you can switch it on for the AI.';
      else if(st === 'changes_pending') note = 'Your latest changes are not live yet. Publish again to update the form your customers get.';
      else if(m.enabled) note = 'The AI is sending this form to your customers.';
      else note = 'Published. Switch it on whenever you want the AI to start using it.';
      $('gflStatusNote').textContent = note;

      $('gflSave').disabled = notReady;
      $('gflPublish').disabled = notReady || !waConnected;
    }

    function paintAll(){
      $('gflTitle').value = m.title;
      $('gflIntro').value = m.intro;
      $('gflButton').value = m.button;
      $('gflSubmit').value = m.submit;
      $('gflTrigger').value = m.trigger;
      paintFields();
      paintCount();
      paintPreview();
      paintStatus();
    }

    function touch(){
      m.dirty = true;
      paintCount();
      paintPreview();
      paintStatus();
    }

    function warn(text){
      const w = $('gflWarn');
      w.textContent = text || '';
      w.classList.toggle('show', !!text);
    }

    function validate(){
      const fields = toFields(m.sel);
      if(!clean(m.title)) return 'Give your form a title.';
      if(clean(m.title).length > LIMITS.title) return `Form title can be at most ${LIMITS.title} characters.`;
      if(m.intro && m.intro.length > LIMITS.intro) return `The short message can be at most ${LIMITS.intro} characters.`;
      if(!clean(m.button)) return 'Give the chat button a name.';
      if(clean(m.button).length > LIMITS.button) return `Chat button can be at most ${LIMITS.button} characters.`;
      if(!clean(m.submit)) return 'Give the send button a name.';
      if(clean(m.submit).length > LIMITS.submit) return `Send button can be at most ${LIMITS.submit} characters.`;
      if(!fields.length) return 'Switch on at least one question.';
      if(fields.length > MAX_FIELDS) return `Please keep the form to ${MAX_FIELDS} questions or fewer.`;
      return '';
    }

    function payload(){
      return {
        title: clean(m.title),
        intro: String(m.intro || '').trim(),
        button_text: clean(m.button),
        submit_text: clean(m.submit),
        trigger: m.trigger,
        fields: toFields(m.sel)
      };
    }

    /* ---- events ---- */
    $('gflTitle').addEventListener('input', e => { m.title = e.target.value; touch(); });
    $('gflIntro').addEventListener('input', e => { m.intro = e.target.value; touch(); });
    $('gflButton').addEventListener('input', e => { m.button = e.target.value; touch(); });
    $('gflSubmit').addEventListener('input', e => { m.submit = e.target.value; touch(); });
    $('gflTrigger').addEventListener('change', e => { m.trigger = e.target.value; touch(); });

    container.querySelectorAll('[data-gfl-on]').forEach(box => {
      box.addEventListener('change', () => {
        const key = box.dataset.key;
        if(box.checked && toFields(m.sel).length >= MAX_FIELDS){
          box.checked = false;
          ui.toast(`Keep the form to ${MAX_FIELDS} questions or fewer`, true);
          return;
        }
        m.sel[key].on = box.checked;
        container.querySelector(`[data-gfl-row="${key}"]`).classList.toggle('off', !box.checked);
        touch();
      });
    });

    container.querySelectorAll('[data-gfl-req]').forEach(box => {
      box.addEventListener('change', () => { m.sel[box.dataset.key].required = box.checked; touch(); });
    });

    container.querySelectorAll('[data-gfl-label]').forEach(input => {
      input.addEventListener('input', () => { m.sel[input.dataset.key].label = input.value; touch(); });
      input.addEventListener('blur', () => {
        const f = CATALOG.find(x => x.key === input.dataset.key);
        if(!clean(input.value)){ input.value = f.label; m.sel[f.key].label = f.label; touch(); }
      });
    });

    container.querySelectorAll('[data-gfl-preset]').forEach(btn => {
      btn.onclick = async () => {
        const p = PRESETS[btn.dataset.gflPreset];
        if(toFields(m.sel).length){
          const ok = await ui.confirm(
            'This replaces the questions and texts you have set up now.',
            {title:`Start from "${p.name}"?`, confirmText:'Replace'}
          );
          if(!ok) return;
        }
        applyPreset(m.sel, p);
        m.title = p.title;
        m.intro = p.intro;
        paintAll();
        m.dirty = true;
        paintStatus();
      };
    });

    container.querySelectorAll('[data-gfl-go]').forEach(a => {
      a.addEventListener('click', e => {
        e.preventDefault();
        const btn = document.querySelector(`[data-module="${a.dataset.gflGo}"]`);
        if(btn) btn.click();
      });
    });

    async function saveDraft(){
      const problem = validate();
      warn(problem);
      if(problem) return false;
      const res = await call(sb, {action:'save', flow: payload()});
      if(!res.ok){ warn(res.message); ui.toast(res.message, true); return false; }
      m.dirty = false;
      if(res.data && res.data.status) m.status = res.data.status;
      else if(m.status !== 'published') m.status = 'draft';
      return true;
    }

    $('gflSave').onclick = async () => {
      const btn = $('gflSave');
      btn.disabled = true;
      const ok = await saveDraft();
      btn.disabled = notReady;
      paintStatus();
      if(ok) ui.toast('Draft saved');
    };

    $('gflPublish').onclick = async () => {
      const btn = $('gflPublish');
      btn.disabled = true;
      const saved = await saveDraft();
      if(!saved){ paintStatus(); return; }
      const res = await call(sb, {action:'publish'});
      if(!res.ok){
        m.status = 'error';
        m.lastError = res.message;
        warn(res.message);
        ui.toast(res.message, true);
        paintStatus();
        return;
      }
      m.status = 'published';
      m.dirty = false;
      m.lastError = '';
      if(res.data && res.data.meta_flow_id) m.flowId = res.data.meta_flow_id;
      paintStatus();
      ui.toast('Form published to WhatsApp');
    };

    $('gflEnabled').addEventListener('change', async e => {
      const box = e.target;
      const want = box.checked;
      box.disabled = true;
      const res = await call(sb, {action:'set_enabled', enabled: want});
      if(!res.ok){
        box.checked = !want;
        box.disabled = false;
        ui.toast(res.message, true);
        return;
      }
      m.enabled = want;
      paintStatus();
      ui.toast(want ? 'AI will now send this form' : 'AI will stop sending this form');
    });

    paintAll();
  }
});
})();
