/* GLIME Admin — Full Client Detail View Addon (v4 · 2026-12-19)
   Depends on:
   1) admin.html  (exposes window.supabaseClient + window.openClient)
   2) existing admin-control-gap-addon.js

   What this file does:
   - Wraps window.openClient ONCE (no more wrapper stacking / repeated reloads / page jumping)
   - Adds WhatsApp, Instagram and Activity tabs (+ keeps Audit and Billing Detail tabs)
   - Uses the shared admin Supabase client (no extra login sessions)
   - Reads connection info from the secure RPC admin_client_connections_list
     (never selects access tokens into the browser)
   - WhatsApp and Instagram tabs: one card per customer (id). Tap a card to read the
     full chat (what the customer said + what GLIME replied). Instagram ids are
     deeplinks to the Instagram profile, WhatsApp numbers open WhatsApp, and a customer
     who moved between the two channels shows both next to each other
     (RPCs admin_client_instagram_wa_links / admin_client_whatsapp_ig_links, admin only).
   - Storage tab: files + business data used vs quota, what takes the space,
     biggest files and repeated copies (RPCs admin_client_data_usage /
     admin_client_duplicate_files, admin only, read only).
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

  const fmtBytes = b => {
    b = Number(b) || 0;
    if (b < 1024) return b + ' B';
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
    return b.toFixed(b >= 100 ? 0 : 1) + ' ' + u[i];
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

  const metric = (label, valueHtml, small = false) =>
    `<div class="card metric"><small>${esc(label)}</small><strong${small ? ' style="font-size:13px"' : ''}>${valueHtml}</strong></div>`;

  const card = (title, inner) =>
    `<div class="card" style="margin-bottom:12px"><h3>${esc(title)}</h3>${inner}</div>`;

  const notice = html => `<div class="notice" style="margin-bottom:12px">${html}</div>`;

  const toolbar = (note, refreshAttr = 'data-glime-refresh') =>
    `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">
       <span class="sub">${esc(note || '')}</span>
       <button class="btn" type="button" ${refreshAttr}>↻ Refresh</button>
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

  /* ---------- shared styles ---------- */

  function injectStyles() {
    if ($('gx-style')) return;
    const st = document.createElement('style');
    st.id = 'gx-style';
    st.textContent = `
      .gx-search{width:100%;box-sizing:border-box;padding:11px 14px;border-radius:12px;border:1px solid rgba(148,163,184,.25);background:rgba(15,23,42,.6);color:inherit;font:inherit;margin-bottom:10px}
      .gx-item{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid rgba(148,163,184,.18);border-radius:14px;margin-bottom:8px;cursor:pointer;background:rgba(15,23,42,.35)}
      .gx-item:hover,.gx-item:active{border-color:#22d3ee}
      .gx-av{flex:0 0 40px;width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff}
      .gx-av.instagram{background:linear-gradient(135deg,#f58529,#dd2a7b,#8134af)}
      .gx-av.whatsapp{background:linear-gradient(135deg,#25d366,#128c7e)}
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
      .gx-empty{padding:18px 4px;text-align:center}
      .gx-empty b{display:block;font-size:16px;margin-bottom:6px}
      .gx-big{font-size:26px;font-weight:800;line-height:1.2}
      .gx-big small{font-size:14px;font-weight:600;opacity:.7}
      .gx-bar{height:10px;border-radius:999px;background:rgba(148,163,184,.2);overflow:hidden;margin:10px 0}
      .gx-bar i{display:block;height:100%;border-radius:999px}
      .gx-mini{height:6px;margin:4px 0 0}
    `;
    document.head.appendChild(st);
  }

  /* ---------- links: Instagram profile deeplink + WhatsApp ---------- */

  const igProfileUrl = username =>
    username && /^[A-Za-z0-9._]+$/.test(username)
      ? `https://www.instagram.com/${username}/`
      : null;

  const waDigits = phone => String(phone || '').replace(/\D+/g, '');

  const waChip = phone => {
    const d = waDigits(phone);
    if (!d) return '';
    return `<a class="gx-wa" href="https://wa.me/${d}" target="_blank" rel="noopener noreferrer">↗ WhatsApp +${esc(d)}</a>`;
  };

  const igChip = (username, igId) => {
    const url = igProfileUrl(username);
    return url
      ? `<a class="gx-ig" href="${esc(url)}" target="_blank" rel="noopener noreferrer">↗ Instagram @${esc(username)}</a>`
      : `<span class="gx-meta">Instagram ID ${esc(igId || '—')}</span>`;
  };

  /* ---------- WhatsApp / Instagram: customer-wise list + full chat ---------- */

  const CHAT_LIST_LIMIT = 500;
  const CHAT_MSG_LIMIT = 500;
  const IG_PREVIEW_SCAN = 400;

  const CHANNELS = {
    whatsapp: {
      label: 'WhatsApp',
      panelId: 'tab-whatsapp-admin',
      convTable: 'whatsapp_conversations',
      convCols:
        'id,client_id,customer_phone,customer_name,status,active_specialist_module_slug,' +
        'last_message_at,last_message_preview,last_message_direction',
      msgTable: 'whatsapp_messages',
      connKey: 'whatsapp',
      linkRpc: 'admin_client_whatsapp_ig_links',
      scanPreview: false,
      linkEntry: r => [r.phone, r],
      convKey: c => waDigits(c.customer_phone),
      connFields: c => [
        ['Number', esc(c.display_phone_number || '—')],
        ['Verified name', esc(c.verified_name || '—')],
        ['Business', esc(c.business_name || '—')],
        ['Status', badge(c.status || '—')],
        ['Connected', esc(dt(c.connected_at))]
      ],
      view: (c, link) => {
        const d = waDigits(c.customer_phone);
        const name = c.customer_name || (d ? '+' + d : '—');
        return {
          name,
          initial: (name.replace(/[^A-Za-z0-9]/g, '').charAt(0) || '#').toUpperCase(),
          primary: waChip(c.customer_phone),
          secondary: link ? igChip(link.username, link.instagram_user_id) : '',
          idLine: `Phone: ${d ? '+' + d : '—'}${link ? ' · also chatted on Instagram' : ''}`,
          search: [c.customer_name, d, link && link.username, link && link.instagram_user_id]
        };
      },
      preview: c => c.last_message_preview
        ? { direction: c.last_message_direction, text: c.last_message_preview }
        : null
    },
    instagram: {
      label: 'Instagram',
      panelId: 'tab-instagram-admin',
      convTable: 'instagram_conversations',
      convCols:
        'id,client_id,instagram_user_id,instagram_thread_id,username,status,' +
        'active_specialist_module_slug,last_message_at',
      msgTable: 'instagram_messages',
      connKey: 'instagram',
      linkRpc: 'admin_client_instagram_wa_links',
      scanPreview: true,
      linkEntry: r => [r.instagram_user_id, r.phone],
      convKey: c => c.instagram_user_id,
      connFields: c => [
        ['Account', esc(c.username ? '@' + c.username : '—')],
        ['Type', esc(c.account_type || '—')],
        ['Status', badge(c.status || '—')],
        ['Connected', esc(dt(c.connected_at))]
      ],
      view: (c, phone) => {
        const name = c.username ? '@' + c.username : (c.instagram_user_id || '—');
        return {
          name,
          initial: (c.username || c.instagram_user_id || '?').charAt(0).toUpperCase(),
          primary: igChip(c.username, c.instagram_user_id),
          secondary: phone ? waChip(phone) : '',
          idLine: `Instagram ID: ${c.instagram_user_id || '—'}${phone ? ' · also chatted on WhatsApp' : ''}`,
          search: [c.username, c.instagram_user_id, phone]
        };
      },
      preview: (c, st) => {
        const p = st.previews.get(c.id);
        return p ? { direction: p.direction, text: p.text_body || `[${p.message_type || 'message'}]` } : null;
      }
    }
  };

  const chatState = { whatsapp: null, instagram: null };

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

  const hasConnection = (cfg, clientId, conns) => {
    if (conns.error) return true; // unknown: show everything we can
    const row = (conns.rows || []).find(r => r.client_id === clientId);
    return !!(row && row[cfg.connKey]);
  };

  async function loadChats(key, clientId, seq, force = false) {
    const cfg = CHANNELS[key];
    const panel = $(cfg.panelId);
    if (!panel) return;

    injectStyles();
    panel.innerHTML = `<div class="sub">Loading ${esc(cfg.label)} data…</div>`;
    chatState[key] = null;

    try {
      const previewQ = cfg.scanPreview
        ? sb.from(cfg.msgTable)
            .select('conversation_id,direction,message_type,text_body,created_at')
            .eq('client_id', clientId)
            .order('created_at', { ascending: false })
            .limit(IG_PREVIEW_SCAN)
        : Promise.resolve({ data: [] });

      const [conv, msgCount, open, recent, links, conns] = await Promise.all([
        sb.from(cfg.convTable)
          .select(cfg.convCols, { count: 'exact' })
          .eq('client_id', clientId)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .limit(CHAT_LIST_LIMIT),
        sb.from(cfg.msgTable)
          .select('id', { count: 'exact', head: true })
          .eq('client_id', clientId),
        sb.from(cfg.convTable)
          .select('id', { count: 'exact', head: true })
          .eq('client_id', clientId)
          .eq('status', 'open'),
        previewQ,
        sb.rpc(cfg.linkRpc, { p_client_id: clientId }),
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
          const [k, v] = cfg.linkEntry(r);
          if (k && v) linkMap.set(k, v);
        });
      }

      chatState[key] = {
        clientId,
        conversations,
        previews,
        linkMap,
        linksError: links.error ? (links.error.message || 'read error') : null,
        convTotal: conv.count ?? conversations.length,
        msgTotal: msgCount.error ? null : (msgCount.count ?? 0),
        openCount: open.error ? '—' : nf(open.count),
        latestAt: conversations[0]?.last_message_at,
        conns,
        connected: hasConnection(cfg, clientId, conns),
        query: ''
      };

      renderChatList(key);
    } catch (e) {
      if (seq !== viewSeq) return;
      console.error(`[GLIME ${cfg.label} client view]`, e);
      panel.innerHTML = `
        ${toolbar('')}
        <div class="notice">
          ${esc(cfg.label)} data could not be loaded.<br>
          <small>${esc(e.message || 'Access/read error')}</small>
        </div>`;
      panel.querySelector('[data-glime-refresh]')
        ?.addEventListener('click', () => loadChats(key, clientId, viewSeq, true));
    }
  }

  function chatItemHtml(key, c) {
    const cfg = CHANNELS[key];
    const st = chatState[key];
    const v = cfg.view(c, st.linkMap.get(cfg.convKey(c)));
    const p = cfg.preview(c, st);
    const prev = p
      ? `<div class="gx-prev"><b>${isInbound(p.direction) ? 'Customer' : 'GLIME'}:</b> ${esc(clip(p.text, 140))}</div>`
      : '';
    return `
      <div class="gx-item" data-conv="${esc(c.id)}">
        <div class="gx-av ${key}">${esc(v.initial)}</div>
        <div class="gx-main">
          <div class="gx-top"><span class="gx-name">${esc(v.name)}</span>${badge(c.status)}</div>
          <div class="gx-top" style="margin-top:6px">${v.primary}${v.secondary}</div>
          <div class="gx-meta">${esc(v.idLine)}</div>
          <div class="gx-meta">Last message: ${esc(dt(c.last_message_at))}${c.active_specialist_module_slug ? ' · ' + esc(c.active_specialist_module_slug) : ''}</div>
          ${prev}
        </div>
      </div>`;
  }

  function fillChatList(key) {
    const cfg = CHANNELS[key];
    const st = chatState[key];
    const box = $(`gx-${key}-list`);
    if (!st || !box) return;

    const q = st.query.trim().toLowerCase();
    const rows = !q
      ? st.conversations
      : st.conversations.filter(c =>
          cfg.view(c, st.linkMap.get(cfg.convKey(c))).search
            .some(x => String(x || '').toLowerCase().includes(q)));

    box.innerHTML = rows.length
      ? rows.map(c => chatItemHtml(key, c)).join('')
      : `<div class="sub">No ${esc(cfg.label)} customers found.</div>`;
  }

  function renderChatList(key) {
    const cfg = CHANNELS[key];
    const panel = $(cfg.panelId);
    const st = chatState[key];
    if (!panel || !st) return;

    // Not connected and nothing ever received: one clear message instead of zeros.
    if (!st.connected && !st.conversations.length) {
      panel.innerHTML = `
        ${toolbar('')}
        ${card(`${cfg.label}`, `<div class="gx-empty"><b>${esc(cfg.label)} is not connected for this client</b><span class="sub">There are no ${esc(cfg.label)} customers or messages to show yet.</span></div>`)}`;
      panel.querySelector('[data-glime-refresh]')
        ?.addEventListener('click', () => loadChats(key, st.clientId, viewSeq, true));
      return;
    }

    const linkedCount = st.conversations.filter(c => st.linkMap.has(cfg.convKey(c))).length;
    const other = key === 'instagram' ? 'WhatsApp' : 'Instagram';

    panel.innerHTML = `
      ${toolbar(`${cfg.label}: ${showing(st.conversations.length, st.convTotal)} customers`)}
      <div class="grid" style="margin-bottom:12px">
        ${metric('Customers (chats)', nf(st.convTotal))}
        ${metric('Open conversations', st.openCount)}
        ${metric('Messages', st.msgTotal == null ? '—' : nf(st.msgTotal))}
        ${metric('Latest message', esc(dt(st.latestAt)), true)}
      </div>
      ${connectionCard(cfg, st.clientId, st.conns)}
      ${st.linksError
        ? notice(`${esc(other)} links could not be loaded.<br><small>${esc(st.linksError)}</small>`)
        : ''}
      ${card(`${cfg.label} Customers`,
        `<div class="sub" style="margin-bottom:8px">${nf(linkedCount)} customers are also linked on ${esc(other)}. Tap a customer to read the full chat.</div>
         <input class="gx-search" id="gx-${key}-search" type="search" placeholder="Search name, username, ID or phone number" value="${esc(st.query)}">
         <div id="gx-${key}-list"></div>`)}
    `;

    panel.querySelector('[data-glime-refresh]')
      ?.addEventListener('click', () => loadChats(key, st.clientId, viewSeq, true));

    $(`gx-${key}-search`)?.addEventListener('input', e => {
      st.query = e.target.value || '';
      fillChatList(key);
    });

    $(`gx-${key}-list`)?.addEventListener('click', e => {
      if (e.target.closest('a')) return; // let the Instagram / WhatsApp links open
      const item = e.target.closest('.gx-item');
      if (item) openChat(key, item.dataset.conv, viewSeq);
    });

    fillChatList(key);
  }

  async function openChat(key, convId, seq) {
    const cfg = CHANNELS[key];
    const st = chatState[key];
    const panel = $(cfg.panelId);
    if (!st || !panel) return;

    const c = st.conversations.find(x => x.id === convId);
    if (!c) return;

    const v = cfg.view(c, st.linkMap.get(cfg.convKey(c)));

    const header = `
      <div class="gx-head">
        <button class="btn" type="button" data-gx-back>← Back</button>
        <span class="gx-name">${esc(v.name)}</span>
        ${badge(c.status)}
      </div>
      <div class="gx-head" style="margin-top:-2px">${v.primary}${v.secondary}</div>
      <div class="gx-meta" style="margin:-4px 0 10px">${esc(v.idLine)}${c.active_specialist_module_slug ? ' · ' + esc(c.active_specialist_module_slug) : ''}</div>`;

    const bindBack = () => {
      panel.querySelector('[data-gx-back]')
        ?.addEventListener('click', () => { if (chatState[key] === st) renderChatList(key); });
    };

    panel.innerHTML = `${header}<div class="sub">Loading chat…</div>`;
    bindBack();

    try {
      const r = await sb.from(cfg.msgTable)
        .select('id,direction,message_type,text_body,status,specialist_module_slug,created_at', { count: 'exact' })
        .eq('client_id', st.clientId)
        .eq('conversation_id', convId)
        .order('created_at', { ascending: false })
        .limit(CHAT_MSG_LIMIT);

      if (seq !== viewSeq || chatState[key] !== st) return;
      if (r.error) throw r.error;

      const msgs = (r.data || []).slice().reverse();
      const total = r.count ?? msgs.length;

      let lastDay = '';
      const bubbles = msgs.map(m => {
        const d = m.created_at ? new Date(m.created_at) : null;
        const ok = d && !isNaN(d.getTime());
        const day = ok
          ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
          : '';
        const sep = day && day !== lastDay ? `<div class="gx-day">${esc(day)}</div>` : '';
        if (day) lastDay = day;

        const inbound = isInbound(m.direction);
        const label = inbound
          ? v.name
          : 'GLIME' + (m.specialist_module_slug ? ' · ' + m.specialist_module_slug : '');
        const body = m.text_body ? m.text_body : `[${m.message_type || 'message'}]`;
        const time = ok ? d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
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
        <div class="gx-chat" id="gx-${key}-chat">${bubbles || '<div class="sub">No messages found.</div>'}</div>`;
      bindBack();

      const chat = $(`gx-${key}-chat`);
      if (chat) chat.scrollTop = chat.scrollHeight;
    } catch (e) {
      if (seq !== viewSeq || chatState[key] !== st) return;
      console.error(`[GLIME ${cfg.label} chat view]`, e);
      panel.innerHTML = `${header}
        <div class="notice">Chat could not be loaded.<br><small>${esc(e.message || 'Access/read error')}</small></div>`;
      bindBack();
    }
  }

  /* ---------- Storage: files + business data ---------- */

  let storeState = { clientId: null, html: '' };

  const usageBar = (used, quota) => {
    const q = Number(quota) || 0;
    const u = Number(used) || 0;
    if (!q) {
      return { pct: null, bar: '', badge: '<span class="badge red">No limit set</span>', text: `${fmtBytes(u)} used` };
    }
    const pct = u / q * 100;
    const shown = pct < 1 && u > 0 ? '<1' : String(Math.round(pct));
    const color = pct >= 100 ? '#ef4444' : pct >= 80 ? '#f59e0b' : '#22c55e';
    const label = pct >= 100 ? '<span class="badge red">Full</span>'
      : pct >= 80 ? '<span class="badge orange">Almost full</span>'
      : '<span class="badge green">OK</span>';
    return {
      pct,
      bar: `<div class="gx-bar"><i style="width:${Math.min(100, Math.max(pct, u > 0 ? 1 : 0))}%;background:${color}"></i></div>`,
      badge: label,
      text: `${fmtBytes(u)} <small>of ${fmtBytes(q)} · ${shown}% used</small>`
    };
  };

  function buildStorageHtml(d, dup) {
    const f = d.files || {};
    const db = d.database || {};
    const fb = usageBar(f.recorded_bytes, f.quota_bytes);
    const dbb = usageBar(db.live_bytes, db.quota_bytes);
    const totalDb = Number(db.live_bytes) || 0;

    const catRows = (d.categories || []).map(c => {
      const share = totalDb ? Math.round(Number(c.bytes) / totalDb * 100) : 0;
      return [
        esc(c.category),
        `${fmtBytes(c.bytes)}<div class="gx-bar gx-mini"><i style="width:${Math.max(share, 1)}%;background:#22d3ee"></i></div>`,
        `${share}%`,
        nf(c.rows)
      ];
    });

    const tableRows = (d.top_tables || []).map(t => [
      `<b>${esc(t.table)}</b><div class="sub">${esc(t.category)}</div>`,
      nf(t.rows),
      fmtBytes(t.bytes)
    ]);

    const typeRows = (d.file_types || []).map(t => [esc(t.kind), nf(t.files), fmtBytes(t.bytes)]);

    const fileRows = (d.top_files || []).map(x => [
      `<div style="max-width:220px;word-break:break-all">${esc(clip(x.name, 46))}</div>`,
      fmtBytes(x.bytes),
      esc(x.source || '—'),
      esc(dt(x.created_at))
    ]);

    const dupNote = dup && Number(dup.wasted_bytes) > 0
      ? notice(`<b>${nf(dup.extra_files)} repeated copies found.</b> The same file was uploaded more than once in ${nf(dup.groups)} case(s). About <b>${fmtBytes(dup.wasted_bytes)}</b> can be freed by removing the extra copies.`)
      : '';

    const sw = d.switch || {};
    const refreshed = d.refreshed_at ? `Files figure last recorded ${dt(d.refreshed_at)}` : 'Measured live';

    return `<div data-gx-store="1">
      ${toolbar(`Storage & business data · business data measured live · ${refreshed}`, 'data-gx-store-refresh')}
      ${dupNote}
      ${card('Files & images',
        `<div class="gx-big">${fb.text}</div>${fb.bar}<div>${fb.badge}</div>
         <div class="kv" style="margin-top:12px">
           <div><small>Uploaded images &amp; files</small><b>${fmtBytes(f.uploaded_bytes)} <span class="sub">(${nf(f.uploaded_count)} files)</span></b></div>
           <div><small>Customer chat media</small><b>${fmtBytes(f.chat_media_bytes)} <span class="sub">(${nf(f.chat_media_count)} files)</span></b></div>
           <div><small>Largest single file allowed</small><b>${sw.max_file_bytes ? fmtBytes(sw.max_file_bytes) : '—'}</b></div>
           <div><small>Storage switch</small><b>${sw.enabled === false ? '<span class="badge red">off</span>' : '<span class="badge green">on</span>'}</b></div>
         </div>`)}
      ${card('Business data (leads, chats, logs)',
        `<div class="gx-big">${dbb.text}</div>${dbb.bar}<div>${dbb.badge}</div>
         <div class="sub" style="margin:12px 0 6px">What is taking the space</div>
         ${tableHtml(['Type', 'Size', 'Share', 'Rows'], catRows, 'No business data yet.')}
         <div class="sub" style="margin:14px 0 6px">Biggest tables</div>
         ${tableHtml(['Table', 'Rows', 'Size'], tableRows, 'No data yet.')}`)}
      ${card('File types', tableHtml(['Type', 'Files', 'Size'], typeRows, 'No files yet.'))}
      ${card('Biggest files', tableHtml(['File', 'Size', 'From', 'Added'], fileRows, 'No files yet.'))}
    </div>`;
  }

  function paintStorage() {
    const p = $('tab-storage');
    if (!p || !storeState.clientId || storeState.clientId !== currentClientId()) return;
    if (p.querySelector('[data-gx-store]')) return; // already ours
    p.innerHTML = storeState.html || '<div class="sub" data-gx-store="1">Loading storage…</div>';
  }

  async function loadStorage(clientId, seq) {
    injectStyles();
    storeState = { clientId, html: '' };
    paintStorage();

    try {
      const [u, dup] = await Promise.all([
        sb.rpc('admin_client_data_usage', { p_client_id: clientId }),
        sb.rpc('admin_client_duplicate_files', { p_client_id: clientId })
      ]);
      if (seq !== viewSeq) return;
      if (u.error) throw u.error;

      storeState.html = buildStorageHtml(u.data || {}, dup.error ? null : dup.data);
    } catch (e) {
      if (seq !== viewSeq) return;
      console.error('[GLIME Storage client view]', e);
      storeState.html = `<div data-gx-store="1">
        ${toolbar('', 'data-gx-store-refresh')}
        <div class="notice">Storage data could not be loaded.<br><small>${esc(e.message || 'Access/read error')}</small></div>
      </div>`;
    }

    const p = $('tab-storage');
    if (p && storeState.clientId === currentClientId()) p.innerHTML = storeState.html;
  }

  function bootStorage() {
    const p = $('tab-storage');
    if (!p || p.dataset.gxBound) return;
    p.dataset.gxBound = '1';

    // admin.html writes its own (older) storage view after we do; put ours back.
    new MutationObserver(paintStorage).observe(p, { childList: true });

    p.addEventListener('click', e => {
      if (!e.target.closest('[data-gx-store-refresh]')) return;
      const id = currentClientId();
      if (id) loadStorage(id, viewSeq);
    });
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
      chatState.whatsapp = null;
      chatState.instagram = null;
      storeState = { clientId: null, html: '' };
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
      bootStorage();
      const clientId = currentClientId();
      if (!clientId) return;

      // Do not block the original open flow (or other addons) on these loads.
      loadChats('whatsapp', clientId, seq);
      loadChats('instagram', clientId, seq);
      loadStorage(clientId, seq);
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
    bootStorage();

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
