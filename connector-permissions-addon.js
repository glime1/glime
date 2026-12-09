/* =========================================================
   GLIME — CONNECTOR PERMISSIONS (Settings > Connector)
   ---------------------------------------------------------
   The client decides what ChatGPT / Claude may see or change.
   Every row is an ON / OFF switch. Saved through the signed-in
   client's own RPC: ai_client_set_permission(p_permission_key, p_enabled)
   (client_id comes from auth.uid() on the server, never from the browser).
   The MCP gateway checks the same switches on every call.

   Customer mobile numbers are never shared with AI. There is no switch for that.

   Loaded on demand by settings-connector-addon.js. If this file fails
   to load, the old read-only permission list is shown instead.
   ========================================================= */
(function(){
'use strict';
if(window.GLIME_CONNECTOR_PERMS)return;

const GROUPS=[
  {title:'Business profile',items:[
    ['profile.read','See profile details'],
    ['profile.update','Fill and change profile details',true]
  ]},
  {title:'AI settings',items:[
    ['ai_settings.read','See AI behaviour, handoff and support knowledge'],
    ['ai_settings.update','Change AI behaviour, handoff and support knowledge',true]
  ]},
  {title:'Services',items:[
    ['services.read','See services'],
    ['services.create','Add services',true],
    ['services.update','Change services',true],
    ['services.delete','Delete services',true]
  ]},
  {title:'Leads',items:[
    ['leads.read','See leads'],
    ['leads.create','Add leads',true],
    ['leads.update','Change leads',true],
    ['leads.delete','Delete leads',true]
  ]},
  {title:'Orders',items:[
    ['orders.read','See orders']
  ]},
  {title:'Follow-ups',items:[
    ['followups.read','See follow-ups'],
    ['followups.create','Add follow-ups',true],
    ['followups.update','Change follow-ups',true],
    ['followups.delete','Delete follow-ups',true]
  ]}
];

function esc(v){
  return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function mount(container,opts){
  opts=opts||{};
  const sb=opts.sb;
  if(!container||!sb)return false;

  const hasConnection=Array.isArray(opts.rows)&&opts.rows.length>0;
  const perms={};
  (opts.rows||[]).forEach(function(r){perms[r.permission_key]=r.enabled===true;});
  const busy={};
  let message=null;

  function rowHtml(item){
    const key=item[0],label=item[1],risky=item[2];
    const on=perms[key]===true;
    const dis=busy[key]||!hasConnection;
    const flag=risky?' <small style="color:var(--gcx-rd)">· changes data</small>':'';
    return '<div class="gcx-perm"><span>'+esc(label)+flag+'</span>'+
      '<label class="gcx-check" style="margin:0"><input type="checkbox" data-gcp="'+esc(key)+'" '+(on?'checked':'')+' '+(dis?'disabled':'')+
      ' aria-label="'+esc((on?'Turn off: ':'Turn on: ')+label)+'"><b class="'+(on?'allowed':'blocked')+'">'+(on?'ON':'OFF')+'</b></label></div>';
  }

  function draw(){
    if(!container.isConnected)return;
    const msg=message?'<div class="gcx-status '+(message.type==='ok'?'ok':'err')+'" role="'+(message.type==='ok'?'status':'alert')+'">'+esc(message.text)+'</div>':'';
    const empty=hasConnection?'':'<div class="gcx-status">These switches appear after you connect ChatGPT or Claude for the first time.</div>';
    const groups=GROUPS.map(function(g){
      return '<div class="gcx-group" style="margin-bottom:14px"><h4 class="gcx-group-title">'+esc(g.title)+'</h4><div class="gcx-perm-list" style="margin-top:0">'+g.items.map(rowHtml).join('')+'</div></div>';
    }).join('');
    container.innerHTML=
      '<section class="gcx-perms" aria-labelledby="gcx-perm-title">'+
      '<h3 id="gcx-perm-title">What ChatGPT and Claude can do</h3>'+
      '<p class="gcx-small" style="margin-top:0">You decide. Everything starts OFF except reading. Turn a switch OFF at any time and it stops working straight away.</p>'+
      msg+empty+groups+
      '<div class="gcx-perm-list"><div class="gcx-perm"><span>Customer mobile numbers</span><b class="blocked">NEVER SHARED</b></div>'+
      '<div class="gcx-perm"><span>Database, source code and secrets</span><b class="blocked">NEVER SHARED</b></div></div>'+
      '</section>';
  }

  container.addEventListener('change',async function(ev){
    const t=ev.target;
    if(!t||!t.matches||!t.matches('[data-gcp]'))return;
    const key=t.getAttribute('data-gcp');
    const want=t.checked;
    if(busy[key])return;
    busy[key]=true;message=null;perms[key]=want;draw();
    try{
      const r=await sb.rpc('ai_client_set_permission',{p_permission_key:key,p_enabled:want});
      if(r.error)throw r.error;
    }catch(e){
      console.error('GLIME connector permission error:',e);
      perms[key]=!want;
      message={type:'err',text:'Could not save this change. Please try again.'};
    }
    delete busy[key];draw();
  });

  draw();
  return true;
}

window.GLIME_CONNECTOR_PERMS={mount:mount};
})();
