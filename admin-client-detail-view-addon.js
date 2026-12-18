/* GLIME Admin — Full Client Detail View Addon (v3 · 2026-12-19)
   Depends on:
   1) admin.html  (exposes window.supabaseClient + window.openClient)
   2) existing admin-control-gap-addon.js

   What this file does:
   - Wraps window.openClient ONCE (no more wrapper stacking / repeated reloads / page jumping)
   - Adds WhatsApp, Instagram and Activity tabs (+ keeps Audit and Billing Detail tabs)
   - Uses the shared admin Supabase client (no extra login sessions)
   - Reads connection info from the secure RPC admin_client_connections_list
     (never selects access tokens into the browser)
   - Shows real totals, a connection card, customer names on messages,
     a Refresh button on every tab, and visible errors instead of fake zeros
   - v3: Instagram tab = one row per customer (id). Tap a row to read the full
     chat (what the customer said + what GLIME replied). Every Instagram id is a
     deeplink to the Instagram profile, and the WhatsApp number (if the customer
     moved from Instagram to WhatsApp) is shown next to it, from the admin-only
     RPC admin_client_instagram_wa_links.
*/
(() => {
  'use strict';

  const SUPABASE_URL = 'https://ufoulgbiqgjriwapuopc.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA';

  // Reuse the single admin client created in admin.html (same session / MFA level).
  const sb = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: false }
  });

  const LIMIT = 100;
  const $ = id => document.getElementById(id);

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const nf = n => Number(n || 0).toLocaleString('en-IN');

  const dt = v => {
    if (!v) return '—';
    const d = new Date(v);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  const clip = (v, n = 600) => {
    const s = String(v ?? '');
    return s.length > n ? s.slice(0, n) + '…' : s;
  };

  const isInbound = d => String(d || '').toLowerCase().startsWith('in');

  const badge = value => {
    const s = String(value ?? '—');
    const l = s.toLowerCase();
    const has = list => list.some(k => l.includes(k));
    const cls =
      has(['fail', 'error', 'disconnect', 'revoked', 'reject', 'denied', 'cancel', 'expired', 'suspend', 'blocked'])
        ? 'red'
        : has(['pending', 'queue', 'await', 'trial', 'uncertain', 'review', 'retry', 'skipped'])
          ? 'orange'
          : has(['active', 'open', 'sent', 'deliver', 'read', 'connected', 'complete', 'approved', 'success', 'done'])
            ? 'green'
            : 'blue';
    return `<span class="badge ${cls}">${esc(s)}</span>`;
  };

  const dirBadge = d =>
    `<span class="badge ${isInbound(d) ? 'blue' : 'green'}">${esc(d || '—')}</span>`;

  const metric = (label, valueHtml, small = false) =>
    `<div class="card metric"><small>${esc(label)}</small><strong${small ? ' style="font-size:13px"' : ''}>${valueHtml}</strong></div>`;

  const card = (title, inner) =>
    `<div class="card" style="margin-bottom:12px"><h3>${esc(title)}</h3>${inner}</div>`;

  const notice = html => `<div class="notice" style="margin-bottom:12px">${html}</div>`;

  const toolbar = note =>
    `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">
       <span class="sub">${esc(note || '')}</span>
       <button class="btn" type="button" data-glime-refresh>↻ Refresh</button>
     </div>`;

  const tableHtml = (heads, rows, emptyText) => {
    const th = heads.map(h => `<th>${esc(h)}</th>`).join('');
    const body = rows.length
      ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${heads.length}">${esc(emptyText)}</td></tr>`;
    return `<div style="overflow:auto"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const textCell = text =>
    `<div style="min-width:200px;max-width:420px;white-space:pre-wrap;word-break:break-word">${esc(text)}</div>`;

  const showing = (shown, total) =>
    total > shown ? `Showing latest ${nf(shown)} of ${nf(total)}` : `${nf(total)} total`;

  /* ---------- current client ---------- */

  function currentClientId() {
    const sub = $('detailSub')?.textContent || '';
    return sub.split('•')[0].trim() || null;
  }

  /* ---------- request sequencing (ignore stale results) ---------- */

  let viewSeq = 0;

  /* ---------- connections (secure RPC, no tokens) ---------- */

  let connCache = { at: 0, rows: null };
  let connInflight = null;

  function getConnections(force = false) {
    if (!force && connCache.rows && Date.now() - connCache.at < 30000) {
      return Promise.resolve({ rows: connCache.rows, error: null });
    }
    if (connInflight) return connInflight;

    connInflight = (async () => {
      try {
        const r = await sb.rpc('admin_client_connections_list');
        if (r.error) throw r.error;
        const rows = Array.isArray(r.data) ? r.data : [];
        connCache = { at: Date.now(), rows };
        return { rows, error: null };
      } catch (e) {
        return { rows: [], error: e };
      } finally {
        connInflight = null;
      }
    })();

    return connInflight;
  }

  /* ---------- tabs ---------- */

  function ensureTab(tabName, label, afterName = null) {
    const tabs = document.querySelector('#clientModal .tabs');
    const modalBox = document.querySelector('#clientModal .modalbox');
    if (!tabs || !modalBox) return null;

    let button = tabs.querySelector(`[data-tab="${tabName}"]`);
    let panel = $(`tab-${tabName}`);

    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'tab';
      panel.id = `tab-${tabName}`;
      panel.innerHTML = '<div class="sub">Loading…</div>';
      modalBox.appendChild(panel);
    }

    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.dataset.tab = tabName;
      button.textContent = label;

      const after = afterName ? tabs.querySelector(`[data-tab="${afterName}"]`) : null;
      if (after) after.insertAdjacentElement('afterend', button);
      else tabs.appendChild(button);

      button.addEventListener('click', () => {
        tabs.querySelectorAll('button').forEach(x => x.classList.remove('active'));
        modalBox.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
        button.classList.add('active');
        $(`tab-${tabName}`)?.classList.add('active');
      });
    }

    return panel;
  }

  function addFullTabs() {
    ensureTab('whatsapp-admin', 'WhatsApp', 'storage');
    ensureTab('instagram-admin', 'Instagram', 'whatsapp-admin');
    ensureTab('activity-admin', 'Activity', 'voice');
    ensureTab('audit', 'Audit', 'activity-admin');
    ensureTab('billing-admin', 'Billing Detail', 'billing');
  }

  function setLoadingAll() {
    [['tab-whatsapp-admin', 'WhatsApp'], ['tab-instagram-admin', 'Instagram'], ['tab-activity-admin', 'client activity']]
      .forEach(([id, label]) => {
        const p = $(id);
        if (p) p.innerHTML = `<div class="sub">Loading ${esc(label)}…</div>`;
      });
  }

  /* ---------- WhatsApp / Instagram (shared loader) ---------- */

  const CHANNELS = {
    whatsapp: {
      label: 'WhatsApp',
      panelId: 'tab-whatsapp-admin',
      convTable: 'whatsapp_conversations',
      convCols:
        'id,client_id,customer_id,lead_id,phone_number_id,customer_phone,customer_name,status,' +
        'active_specialist_module_slug,last_message_at,last_inbound_at,last_outbound_at,' +
        'last_message_preview,last_message_direction,created_at,updated_at',
      msgTable: 'whatsapp_messages',
      msgCols:
        'id,conversation_id,provider_message_id,direction,message_type,text_body,status,' +
        'sender_phone,recipient_phone,provider_timestamp,specialist_module_slug,created_at,updated_at',
      connKey: 'whatsapp',
      hasPreview: true,
      whoHead: 'Phone',
      convName: c => c.customer_name || c.customer_phone || '—',
      convWho: c => c.customer_phone || '—',
      msgWho: m => (isInbound(m.direction) ? m.sender_phone : m.recipient_phone),
      connFields: c => [
        ['Number', esc(c.display_phone_number || '—')],
        ['Verified name', esc(c.verified_name || '—')],
        ['Business', esc(c.business_name || '—')],
        ['Status', badge(c.status || '—')],
        ['Connected', esc(dt(c.connected_at))]
      ]
    },
    instagram: {
      label: 'Instagram',
      panelId: 'tab-instagram-admin',
      convTable: 'instagram_conversations',
      convCols:
        'id,client_id,instagram_user_id,instagram_thread_id,username,customer_id,lead_id,status,' +
        'active_specialist_module_slug,last_message_at,last_inbound_at,last_outbound_at,created_at,updated_at',
      msgTable: 'instagram_messages',
      msgCols:
        'id,conversation_id,provider_message_id,direction,message_type,text_body,status,' +
        'sender_instagram_user_id,recipient_instagram_user_id,provider_timestamp,specialist_module_slug,created_at,updated_at',
      connKey: 'instagram',
      hasPreview: false,
      whoHead: 'Instagram user ID',
      convName: c => (c.username ? '@' + c.username : c.instagram_user_id || '—'),
      convWho: c => c.instagram_user_id || '—',
      msgWho: m => (isInbound(m.direction) ? m.sender_instagram_user_id : m.recipient_instagram_user_id),
      connFields: c => [
        ['Account', esc(c.username ? '@' + c.username : '—')],
        ['Type', esc(c.account_type || '—')],
        ['Status', badge(c.status || '—')],
        ['Connected', esc(dt(c.connected_at))]
      ]
    }
  };

  function connectionCard(cfg, clientId, conns) {
    if (conns.error) {
      return notice(
        `${esc(cfg.label)} connection details could not be loaded.<br><small>${esc(conns.error.message || 'Access/read error')}</small>`
      );
    }
    const row = (conns.rows || []).find(r => r.client_id === clientId);
    const c = row ? row[cfg.connKey] : null;
    if (!c) {
      return card(`${cfg.label} Connection`, `<div class="sub">No ${esc(cfg.label)} connection found for this client.</div>`);
    }
    const kv = cfg.connFields(c)
      .map(([k, v]) => `<div><small>${esc(k)}</small><b>${v}</b></div>`)
      .join('');
    return card(`${cfg.label} Connection`, `<div class="kv">${kv}</div>`);
  }

  async function loadChannel(key, clientId, seq, force = false) {
    const cfg = CHANNELS[key];
    const panel = $(cfg.panelId);
    if (!panel) return;

    panel.innerHTML = `<div class="sub">Loading ${esc(cfg.label)} data…</div>`;

    const bindRefresh = () => {
      panel.querySelector('[data-glime-refresh]')
        ?.addEventListener('click', () => loadChannel(key, clientId, viewSeq, true));
    };

    try {
      const [conv, msg, open, conns] = await Promise.all([
        sb.from(cfg.convTable)
          .select(cfg.convCols, { count: 'exact' })
          .eq('client_id', clientId)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .limit(LIMIT),
        sb.from(cfg.msgTable)
          .select(cfg.msgCols, { count: 'exact' })
          .eq('client_id', clientId)
          .order('created_at', { ascending: false })
          .limit(LIMIT),
        sb.from(cfg.convTable)
          .select('id', { count: 'exact', head: true })
          .eq('client_id', clientId)
          .eq('status', 'open'),
        getConnections(force)
      ]);

      if (seq !== viewSeq) return;
      if (conv.error) throw conv.error;
      if (msg.error) throw msg.error;

      const conversations = conv.data || [];
      const messages = msg.data || [];
      const convTotal = conv.count ?? conversations.length;
      const msgTotal = msg.count ?? messages.length;
      const openCount = open.error ? '—' : nf(open.count);

      const nameById = new Map(conversations.map(c => [c.id, cfg.convName(c)]));

      const convRows = conversations.map(c => {
        const row = [
          esc(cfg.convName(c)),
          esc(cfg.convWho(c)),
          badge(c.status),
          esc(c.active_specialist_module_slug || '—'),
          esc(dt(c.last_message_at))
        ];
        if (cfg.hasPreview) {
          row.push(
            c.last_message_preview
              ? `${dirBadge(c.last_message_direction)} ${esc(clip(c.last_message_preview, 120))}`
              : '—'
          );
        }
        return row;
      });

      const convHeads = ['Customer', cfg.whoHead, 'Status', 'Specialist', 'Last message'];
      if (cfg.hasPreview) convHeads.push('Preview');

      const msgRows = messages.map(m => [
        esc(nameById.get(m.conversation_id) || msgWhoSafe(cfg, m)),
        dirBadge(m.direction),
        esc(m.message_type || '—'),
        textCell(m.text_body ? clip(m.text_body) : `[${m.message_type || 'message'}]`),
        badge(m.status),
        esc(dt(m.created_at || m.provider_timestamp))
      ]);

      panel.innerHTML = `
        ${toolbar(`${cfg.label}: conversations ${showing(conversations.length, convTotal)} · messages ${showing(messages.length, msgTotal)}`)}
        <div class="grid" style="margin-bottom:12px">
          ${metric('Conversations', nf(convTotal))}
          ${metric('Open conversations', openCount)}
          ${metric('Messages', nf(msgTotal))}
          ${metric('Latest message', esc(dt(messages[0]?.created_at || conversations[0]?.last_message_at)), true)}
        </div>
        ${connectionCard(cfg, clientId, conns)}
        ${card(`${cfg.label} Conversations`, tableHtml(convHeads, convRows, `No ${cfg.label} conversations found.`))}
        ${card(`${cfg.label} Messages`,
          tableHtml(['Customer', 'Direction', 'Type', 'Message', 'Status', 'Time'], msgRows, `No ${cfg.label} messages found.`))}
      `;
      bindRefresh();
    } catch (e) {
      if (seq !== viewSeq) return;
      console.error(`[GLIME ${cfg.label} client view]`, e);
      panel.innerHTML = `
        ${toolbar('')}
        <div class="notice">
          ${esc(cfg.label)} data could not be loaded.<br>
          <small>${esc(e.message || 'Access/read error')}</small>
        </div>`;
      bindRefresh();
    }
  }

  function msgWhoSafe(cfg, m) {
    return cfg.msgWho(m) || '—';
  }

  /* ---------- Instagram: customer-wise list + full chat ---------- */

  const IG_LIST_LIMIT = 500;
  const IG_CHAT_LIMIT = 500;
  const IG_PREVIEW_SCAN = 400;

  let igState = null;

  function injectIgStyles() {
    if ($('gx-ig-style')) return;
    const st = document.createElement('style');
    st.id = 'gx-ig-style';
    st.textContent = `
      .gx-search{width:100%;box-sizing:border-box;padding:11px 14px;border-radius:12px;border:1px solid rgba(148,163,184,.25);background:rgba(15,23,42,.6);color:inherit;font:inherit;margin-bottom:10px}
      .gx-item{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid rgba(148,163,184,.18);border-radius:14px;margin-bottom:8px;cursor:pointer;background:rgba(15,23,42,.35)}
      .gx-item:hover,.gx-item:active{border-color:#22d3ee}
      .gx-av{flex:0 0 40px;width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;background:linear-gradient(135deg,#f58529,#dd2a7b,#8134af);color:#fff}
      .gx-main{min-width:0;flex:1}
      .gx-top{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center}
      .gx-name{font-weight:700;word-break:break-word}
      .gx-ig,.gx-wa{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;text-decoration:none}
      .gx-ig{background:rgba(221,42,123,.16);color:#f472b6}
      .gx-wa{background:rgba(37,211,102,.16);color:#4ade80}
      .gx-meta{font-size:12px;opacity:.7;margin-top:4px;word-break:break-all}
      .gx-prev{font-size:13px;opacity:.88;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .gx-head{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;margin-bottom:10px}
      .gx-chat{display:flex;flex-direction:column;gap:8px;max-height:58vh;overflow-y:auto;padding:10px;border:1px solid rgba(148,163,184,.18);border-radius:14px}
      .gx-b{max-width:86%;padding:9px 12px;border-radius:14px;font-size:14px;white-space:pre-wrap;word-break:break-word}
      .gx-in{align-self:flex-start;background:rgba(148,163,184,.16)}
      .gx-out{align-self:flex-end;background:rgba(34,211,238,.18)}
      .gx-lbl{font-size:11px;opacity:.75;margin-bottom:3px;font-weight:600}
      .gx-t{font-size:11px;opacity:.6;margin-top:4px;text-align:right}
      .gx-day{align-self:center;font-size:11px;opacity:.65;padding:2px 10px;border-radius:999px;background:rgba(148,163,184,.14)}
    `;
    document.head.appendChild(st);
  }

  const igProfileUrl = username =>
    username && /^[A-Za-z0-9._]+$/.test(username)
      ? `https://www.instagram.com/${username}/`
      : null;

  const waDigits = phone => String(phone || '').replace(/\D+/g, '');

  const waChip = phone => {
    const d = waDigits(phone);
    if (!d) return '';
    return `<a class="gx-wa" href="https://wa.me/${d}" target="_blank" rel="noopener noreferrer">WhatsApp +${esc(d)}</a>`;
  };

  const igChip = c => {
    const url = igProfileUrl(c.username);
    const label = c.username ? '@' + c.username : 'Instagram';
    return url
      ? `<a class="gx-ig" href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗ ${esc(label)}</a>`
      : `<span class="gx-name">${esc(c.instagram_user_id || '—')}</span>`;
  };

  function igPreviewLine(p) {
    if (!p) return '';
    const who = isInbound(p.direction) ? 'Customer' : 'GLIME';
    const text = p.text_body ? clip(p.text_body, 140) : `[${p.message_type || 'message'}]`;
    return `<div class="gx-prev"><b>${who}:</b> ${esc(text)}</div>`;
  }

  async function loadInstagramChats(clientId, seq, force = false) {
    const cfg = CHANNELS.instagram;
    const panel = $(cfg.panelId);
    if (!panel) return;

    injectIgStyles();
    panel.innerHTML = '<div class="sub">Loading Instagram data…</div>';

    try {
      const [conv, msgCount, open, recent, links, conns] = await Promise.all([
        sb.from('instagram_conversations')
          .select(cfg.convCols, { count: 'exact' })
          .eq('client_id', clientId)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .limit(IG_LIST_LIMIT),
        sb.from('instagram_messages')
          .select('id', { count: 'exact', head: true })
          .eq('client_id', clientId),
        sb.from('instagram_conversations')
          .select('id', { count: 'exact', head: true })
          .eq('client_id', clientId)
          .eq('status', 'open'),
        sb.from('instagram_messages')
          .select('conversation_id,direction,message_type,text_body,created_at')
          .eq('client_id', clientId)
          .order('created_at', { ascending: false })
          .limit(IG_PREVIEW_SCAN),
        sb.rpc('admin_client_instagram_wa_links', { p_client_id: clientId }),
        getConnections(force)
      ]);

      if (seq !== viewSeq) return;
      if (conv.error) throw conv.error;

      const conversations = conv.data || [];
      const previews = new Map();
      (recent.data || []).forEach(m => {
        if (!previews.has(m.conversation_id)) previews.set(m.conversation_id, m);
      });

      const linkMap = new Map();
      if (!links.error && Array.isArray(links.data)) {
        links.data.forEach(r => {
          if (r && r.instagram_user_id && r.phone) linkMap.set(r.instagram_user_id, r.phone);
        });
      }

      igState = {
        clientId,
        conversations,
        previews,
        linkMap,
        linksError: links.error ? (links.error.message || 'read error') : null,
        convTotal: conv.count ?? conversations.length,
        msgTotal: msgCount.error ? null : (msgCount.count ?? 0),
        openCount: open.error ? '—' : nf(open.count),
        latestAt: recent.data?.[0]?.created_at || conversations[0]?.last_message_at,
        conns,
        query: ''
      };

      renderIgList(seq);
    } catch (e) {
      if (seq !== viewSeq) return;
      console.error('[GLIME Instagram client view]', e);
      panel.innerHTML = `
        ${toolbar('')}
        <div class="notice">
          Instagram data could not be loaded.<br>
          <small>${esc(e.message || 'Access/read error')}</small>
        </div>`;
      panel.querySelector('[data-glime-refresh]')
        ?.addEventListener('click', () => loadInstagramChats(clientId, viewSeq, true));
    }
  }

  function igItemHtml(c) {
    const st = igState;
    const phone = st.linkMap.get(c.instagram_user_id);
    const initial = (c.username || c.instagram_user_id || '?').replace(/^@/, '').charAt(0).toUpperCase();
    return `
      <div class="gx-item" data-conv="${esc(c.id)}">
        <div class="gx-av">${esc(initial)}</div>
        <div class="gx-main">
          <div class="gx-top">
            ${igChip(c)}
            ${badge(c.status)}
            ${phone ? waChip(phone) : ''}
          </div>
          <div class="gx-meta">Instagram ID: ${esc(c.instagram_user_id || '—')}</div>
          <div class="gx-meta">Last message: ${esc(dt(c.last_message_at))}${c.active_specialist_module_slug ? ' · ' + esc(c.active_specialist_module_slug) : ''}</div>
          ${igPreviewLine(st.previews.get(c.id))}
        </div>
      </div>`;
  }

  function fillIgList() {
    const st = igState;
    const box = $('gx-ig-list');
    if (!st || !box) return;

    const q = st.query.trim().toLowerCase();
    const rows = !q
      ? st.conversations
      : st.conversations.filter(c => {
          const phone = st.linkMap.get(c.instagram_user_id) || '';
          return [c.username, c.instagram_user_id, phone]
            .some(v => String(v || '').toLowerCase().includes(q));
        });

    box.innerHTML = rows.length
      ? rows.map(igItemHtml).join('')
      : '<div class="sub">No Instagram customers found.</div>';
  }

  function renderIgList(seq) {
    const cfg = CHANNELS.instagram;
    const panel = $(cfg.panelId);
    const st = igState;
    if (!panel || !st) return;

    const linkedCount = st.conversations.filter(c => st.linkMap.has(c.instagram_user_id)).length;

    panel.innerHTML = `
      ${toolbar(`Instagram: ${showing(st.conversations.length, st.convTotal)} customers`)}
      <div class="grid" style="margin-bottom:12px">
        ${metric('Conversations', nf(st.convTotal))}
        ${metric('Open conversations', st.openCount)}
        ${metric('Messages', st.msgTotal == null ? '—' : nf(st.msgTotal))}
        ${metric('Latest message', esc(dt(st.latestAt)), true)}
      </div>
      ${connectionCard(cfg, st.clientId, st.conns)}
      ${st.linksError
        ? notice(`WhatsApp numbers could not be loaded.<br><small>${esc(st.linksError)}</small>`)
        : ''}
      ${card('Instagram Customers',
        `<div class="sub" style="margin-bottom:8px">${nf(linkedCount)} customers also have a WhatsApp number linked. Tap a customer to read the full chat.</div>
         <input class="gx-search" id="gx-ig-search" type="search" placeholder="Search username, Instagram ID or WhatsApp number" value="${esc(st.query)}">
         <div id="gx-ig-list"></div>`)}
    `;

    panel.querySelector('[data-glime-refresh]')
      ?.addEventListener('click', () => loadInstagramChats(st.clientId, viewSeq, true));

    $('gx-ig-search')?.addEventListener('input', e => {
      st.query = e.target.value || '';
      fillIgList();
    });

    $('gx-ig-list')?.addEventListener('click', e => {
      if (e.target.closest('a')) return; // let the Instagram / WhatsApp links open
      const item = e.target.closest('.gx-item');
      if (item) openIgChat(item.dataset.conv, viewSeq);
    });

    fillIgList();
  }

  async function openIgChat(convId, seq) {
    const st = igState;
    const panel = $(CHANNELS.instagram.panelId);
    if (!st || !panel) return;

    const c = st.conversations.find(x => x.id === convId);
    if (!c) return;

    const phone = st.linkMap.get(c.instagram_user_id);
    const customerName = c.username ? '@' + c.username : (c.instagram_user_id || 'Customer');

    const header = `
      <div class="gx-head">
        <button class="btn" type="button" data-gx-back>← Back</button>
        ${igChip(c)}
        ${badge(c.status)}
        ${phone ? waChip(phone) : ''}
      </div>
      <div class="gx-meta" style="margin:-4px 0 10px">Instagram ID: ${esc(c.instagram_user_id || '—')}${c.active_specialist_module_slug ? ' · ' + esc(c.active_specialist_module_slug) : ''}</div>`;

    const bindBack = () => {
      panel.querySelector('[data-gx-back]')
        ?.addEventListener('click', () => { if (igState === st) renderIgList(viewSeq); });
    };

    panel.innerHTML = `${header}<div class="sub">Loading chat…</div>`;
    bindBack();

    try {
      const r = await sb.from('instagram_messages')
        .select('id,direction,message_type,text_body,status,specialist_module_slug,created_at,provider_timestamp', { count: 'exact' })
        .eq('client_id', st.clientId)
        .eq('conversation_id', convId)
        .order('created_at', { ascending: false })
        .limit(IG_CHAT_LIMIT);

      if (seq !== viewSeq || igState !== st) return;
      if (r.error) throw r.error;

      const msgs = (r.data || []).slice().reverse();
      const total = r.count ?? msgs.length;

      let lastDay = '';
      const bubbles = msgs.map(m => {
        const when = m.created_at || m.provider_timestamp;
        const d = when ? new Date(when) : null;
        const day = d && !isNaN(d.getTime())
          ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
          : '';
        const sep = day && day !== lastDay ? `<div class="gx-day">${esc(day)}</div>` : '';
        if (day) lastDay = day;

        const inbound = isInbound(m.direction);
        const label = inbound
          ? customerName
          : 'GLIME' + (m.specialist_module_slug ? ' · ' + m.specialist_module_slug : '');
        const body = m.text_body ? m.text_body : `[${m.message_type || 'message'}]`;
        const time = d && !isNaN(d.getTime())
          ? d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
          : '';
        const failed = !inbound && /fail|error/i.test(String(m.status || ''));

        return `${sep}
          <div class="gx-b ${inbound ? 'gx-in' : 'gx-out'}">
            <div class="gx-lbl">${esc(label)}</div>
            ${esc(body)}
            <div class="gx-t">${esc(time)}${failed ? ' · ' + badge(m.status) : ''}</div>
          </div>`;
      }).join('');

      panel.innerHTML = `
        ${header}
        <div class="sub" style="margin-bottom:8px">${total > msgs.length ? `Showing latest ${nf(msgs.length)} of ${nf(total)} messages` : `${nf(total)} messages`}</div>
        <div class="gx-chat" id="gx-ig-chat">${bubbles || '<div class="sub">No messages found.</div>'}</div>`;
      bindBack();

      const chat = $('gx-ig-chat');
      if (chat) chat.scrollTop = chat.scrollHeight;
    } catch (e) {
      if (seq !== viewSeq || igState !== st) return;
      console.error('[GLIME Instagram chat view]', e);
      panel.innerHTML = `${header}
        <div class="notice">Chat could not be loaded.<br><small>${esc(e.message || 'Access/read error')}</small></div>`;
      bindBack();
    }
  }

  /* ---------- Activity ---------- */

  function summarize(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'string') return v;
    if (typeof v !== 'object') return String(v);
    try {
      return Object.entries(v)
        .slice(0, 6)
        .map(([k, val]) => `${k}: ${typeof val === 'object' ? JSON.stringify(val) : val}`)
        .join(' · ');
    } catch (_) {
      return '';
    }
  }

  async function loadActivity(clientId, seq) {
    const panel = $('tab-activity-admin');
    if (!panel) return;

    panel.innerHTML = '<div class="sub">Loading client activity…</div>';

    const bindRefresh = () => {
      panel.querySelector('[data-glime-refresh]')
        ?.addEventListener('click', () => loadActivity(clientId, viewSeq));
    };

    try {
      const [events, requests, timeline] = await Promise.all([
        sb.from('client_action_events')
          .select('id,event_type,details,created_at', { count: 'exact' })
          .eq('client_id', clientId)
          .order('created_at', { ascending: false })
          .limit(LIMIT),
        sb.from('client_action_requests')
          .select('id,intent,target_module_slug,target_action,target_label,status,risk_level,error_message,created_at,updated_at', { count: 'exact' })
          .eq('client_id', clientId)
          .order('created_at', { ascending: false })
          .limit(LIMIT),
        sb.from('lead_timeline')
          .select('id,event_type,title,description,source,created_at', { count: 'exact' })
          .eq('client_id', clientId)
          .order('created_at', { ascending: false })
          .limit(LIMIT)
      ]);

      if (seq !== viewSeq) return;

      const failed = [];
      const take = (res, label) => {
        if (res.error) {
          failed.push(`${label}: ${res.error.message || 'read error'}`);
          return [];
        }
        return res.data || [];
      };

      const eventRows = take(events, 'Client events');
      const requestRows = take(requests, 'Action requests');
      const timelineRows = take(timeline, 'Lead timeline');

      const merged = [
        ...eventRows.map(x => ({
          source: 'Client Event',
          action: x.event_type || 'event',
          status: '—',
          detail: summarize(x.details),
          at: x.created_at
        })),
        ...requestRows.map(x => ({
          source: 'Action Request',
          action: [x.intent, x.target_action].filter(Boolean).join(' → ') || 'request',
          status: x.status || '—',
          detail:
            x.error_message ||
            [x.target_label, x.target_module_slug, x.risk_level ? 'risk: ' + x.risk_level : '']
              .filter(Boolean).join(' · '),
          at: x.created_at || x.updated_at
        })),
        ...timelineRows.map(x => ({
          source: 'Lead Timeline',
          action: x.event_type || 'timeline',
          status: '—',
          detail: [x.title, x.description].filter(Boolean).join(' — ') || x.source || '',
          at: x.created_at
        }))
      ].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

      const total = (events.error ? 0 : events.count ?? eventRows.length) +
        (requests.error ? 0 : requests.count ?? requestRows.length) +
        (timeline.error ? 0 : timeline.count ?? timelineRows.length);

      const rows = merged.map(x => [
        esc(dt(x.at)),
        esc(x.source),
        `<b>${esc(x.action)}</b>`,
        x.status === '—' ? '—' : badge(x.status),
        textCell(clip(x.detail || '—', 400))
      ]);

      panel.innerHTML = `
        ${toolbar(`Activity: latest ${nf(LIMIT)} per source`)}
        ${failed.length
          ? notice(`Some activity could not be read, so the numbers below may be incomplete.<br><small>${esc(failed.join(' | '))}</small>`)
          : ''}
        <div class="grid" style="margin-bottom:12px">
          ${metric('Client events', events.error ? '—' : nf(events.count ?? eventRows.length))}
          ${metric('Action requests', requests.error ? '—' : nf(requests.count ?? requestRows.length))}
          ${metric('Lead timeline', timeline.error ? '—' : nf(timeline.count ?? timelineRows.length))}
          ${metric('Total activity', nf(total))}
        </div>
        ${card('Activity Timeline',
          tableHtml(['Time', 'Source', 'Action', 'Status', 'Detail'], rows, 'No activity records found for this client.'))}
      `;
      bindRefresh();
    } catch (e) {
      if (seq !== viewSeq) return;
      console.error('[GLIME Activity client view]', e);
      panel.innerHTML = `
        ${toolbar('')}
        <div class="notice">
          Activity data could not be loaded.<br>
          <small>${esc(e.message || 'Access/read error')}</small>
        </div>`;
      bindRefresh();
    }
  }

  /* ---------- openClient wrapper (installed exactly once) ---------- */

  function wrapOpenClient() {
    if (window.__glimeFullViewWrapped) return true;

    const original = window.openClient;
    if (typeof original !== 'function') return false;

    const wrapped = async function (id) {
      /*
       * admin.html puts x.id inside a quoted onclick, so numeric ids arrive as
       * strings. Normalize them before calling the original function.
       */
      let normalized = id;
      if (typeof id === 'string' && /^\d+$/.test(id.trim())) {
        normalized = Number(id.trim());
      }

      const seq = ++viewSeq;
      igState = null;
      addFullTabs();
      setLoadingAll();

      try {
        await original(normalized);
      } catch (e) {
        console.error('[GLIME client view]', e);
        return;
      }

      if (seq !== viewSeq) return; // another client was opened meanwhile

      addFullTabs();
      const clientId = currentClientId();
      if (!clientId) return;

      // Do not block the original open flow (or other addons) on these loads.
      loadChannel('whatsapp', clientId, seq);
      loadInstagramChats(clientId, seq);
      loadActivity(clientId, seq);
    };

    wrapped.__glimeFullViewWrapper = true;
    wrapped.__glimeOriginal = original;
    window.openClient = wrapped;
    window.__glimeFullViewWrapped = true;
    return true;
  }

  function boot() {
    if (!wrapOpenClient()) {
      let attempts = 0;
      const timer = setInterval(() => {
        attempts++;
        if (wrapOpenClient() || attempts >= 50) clearInterval(timer);
      }, 300);
    }

    addFullTabs();

    const modal = $('clientModal');
    if (modal) {
      // Class changes only (no subtree) so our own DOM edits never re-trigger this.
      new MutationObserver(() => {
        if (modal.classList.contains('open')) addFullTabs();
      }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
