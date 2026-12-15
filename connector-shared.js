/* =========================================================
   GLIME — CONNECTOR SHARED SETUP (one place for both pages)
   ---------------------------------------------------------
   Used by BOTH:
   - settings-connector-addon.js  (Settings > Connector)
   - ai-connections.html          (Connector Hub)

   Change the connector list or the note HERE and both pages follow.
   (Add-on cards such as Cargo, Webhooks, Telegram, Calendar, Creator
   are listed in connector-addons.js, which both pages already share.)

   Disconnect rule:
   - Disconnecting a connector is done ONLY in Settings > Connector.
   - ai-connections.html calls lockDisconnect(), which swaps every
     Disconnect block on that page for a short "go to Settings" note.
   ========================================================= */
(function(){
'use strict';
if(window.GLIME_CONNECTOR_SHARED)return;

/* Main provider cards shown on both pages (ids from connector-ui.js). */
const PROVIDERS=['chatgpt','claude','gmail','shopify','razorpay','slack'];

const NOTE_TEXT='WhatsApp and Instagram are managed under Channels.';
const DISCONNECT_HREF='settings.html#connector';

function isDisconnectZone(z){
  return !!z.querySelector('button')&&/disconnect/i.test(z.textContent||'');
}

/* Replaces each "Disconnect ..." block inside host with a note pointing to Settings.
   Runs again whenever the cards are redrawn. */
function lockDisconnect(host){
  if(!host||host._gcxLocked)return;
  host._gcxLocked=true;
  function apply(){
    host.querySelectorAll('.gcx-danger-zone').forEach(function(z){
      if(!isDisconnectZone(z))return;
      const p=document.createElement('p');
      p.className='gcx-small gcx-disc-lock';
      p.appendChild(document.createTextNode('To disconnect, go to '));
      const a=document.createElement('a');
      a.href=DISCONNECT_HREF;
      a.textContent='Settings > Connector';
      a.style.cssText='color:var(--gcx-cy);font-weight:800';
      p.appendChild(a);
      p.appendChild(document.createTextNode('.'));
      z.replaceWith(p);
    });
  }
  new MutationObserver(apply).observe(host,{childList:true,subtree:true});
  apply();
}

window.GLIME_CONNECTOR_SHARED={
  providers:PROVIDERS,
  noteText:NOTE_TEXT,
  disconnectHref:DISCONNECT_HREF,
  lockDisconnect:lockDisconnect
};
})();
