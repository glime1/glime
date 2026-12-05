/* =========================================================
   GLIME CONTACTS INBOX  (CRM view: one customer = one row)
   ---------------------------------------------------------
   - Every customer is ONE row: name, phone, Instagram, email,
     address, status and the latest message.
   - WhatsApp and Instagram are merged into one customer using
     what GLIME already knows:
       1) conversation.lead_id            (chat -> lead)
       2) lead_duplicates "Chat on WhatsApp" link (lead <-> lead)
       3) same phone number / same Instagram user id
   - Click a customer: side panel with the profile and the full
     merged chat (WhatsApp + Instagram together), with who answered.
   - Read-only: only SELECTs data (RLS limits every query to the
     logged-in client). Nothing is written, nothing is merged in
     the database.
   - The list and the open chat keep refreshing.
========================================================= */
(() => {
  "use strict";

  const CFG = Object.assign(
    {
      supabaseUrl: "https://ufoulgbiqgjriwapuopc.supabase.co",
      supabaseKey: "sb_publishable_BRqfs9ElsX5mPJgrIxdFrQ_884V2SwA",
      loginUrl: "login.html",
      refreshMs: 15000,
      convLimit: 1000,
      leadLimit: 2000,
      msgLimit: 500,
      pageSize: 100,
      stackedQuery: "(max-width: 900px)"
    },
    window.GLIME_INBOX_CONFIG || {}
  );

  if (!window.supabase) {
    console.error("[GLIME Inbox] Supabase library not loaded.");
    return;
  }

  const db = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);

  const CHANNELS = {
    whatsapp: { label: "WhatsApp", table: "whatsapp_messages" },
    instagram: { label: "Instagram", table: "instagram_messages" }
  };
  const LINK_FIELD = "instagram_whatsapp_link";
  const IG_RE = /^[A-Za-z0-9._]{1,30}$/;
  const AVATAR_COLORS = ["#6c5ce7", "#e17055", "#00b894", "#0984e3", "#d63031", "#e84393", "#fdcb6e", "#00cec9", "#a29bfe", "#fab1a0"];

  const state = {
    clientId: null,
    busy: false,
    contacts: [],
    loaded: false,
    search: "",
    filter: "all",
    sort: "recent",
    shown: CFG.pageSize,
    selected: null, // { members:Set, convs:[], token:number }
    tab: "all",
    threadToken: 0,
    drawerPushed: false
  };

  const $ = (id) => document.getElementById(id);
  const stacked = () => !!(window.matchMedia && window.matchMedia(CFG.stackedQuery).matches);

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  /* ---------- formatting ---------- */

  function fmtClock(iso) {
    return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }
  function isSameDay(a, b) {
    return a.toDateString() === b.toDateString();
  }
  function fmtListTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const now = new Date();
    if (isSameDay(d, now)) return fmtClock(iso);
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (isSameDay(d, y)) return "Yesterday";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }
  function fmtDayLabel(iso) {
    const d = new Date(iso);
    const now = new Date();
    if (isSameDay(d, now)) return "Today";
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (isSameDay(d, y)) return "Yesterday";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  }
  function initials(name) {
    const parts = String(name || "").replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  function colorFor(seed) {
    let n = 0;
    const s = String(seed || "");
    for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[n % AVATAR_COLORS.length];
  }
  function ts(iso) {
    const t = iso ? new Date(iso).getTime() : 0;
    return Number.isNaN(t) ? 0 : t;
  }
  function digits(p) {
    return String(p || "").replace(/\D/g, "");
  }
  function last10(p) {
    return digits(p).slice(-10);
  }
  function messageText(text, type) {
    const t = String(text || "").trim();
    if (t) return t;
    switch (String(type || "").toLowerCase()) {
      case "image": return "Image";
      case "video": return "Video";
      case "audio": return "Audio message";
      case "document": return "Document";
      case "sticker": return "Sticker";
      case "location": return "Location";
      case "interactive": return "Interactive message";
      case "template": return "Template message";
      case "unsupported": return "Unsupported message";
      default: return type ? "[" + type + "]" : "Message";
    }
  }
  function answeredBy(slug) {
    const s = String(slug || "").toLowerCase();
    if (!s) return { label: "Business", kind: "business" };
    if (s.includes("whatsapp")) return { label: "WhatsApp Sales AI", kind: "ai" };
    if (s.includes("instagram")) return { label: "Instagram Sales AI", kind: "ai" };
    if (s.includes("follow")) return { label: "Follow-up AI", kind: "ai" };
    const pretty = s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return { label: pretty, kind: "ai" };
  }
  function cleanName(v) {
    const t = String(v || "").trim();
    if (!t || /^unknown$/i.test(t) || /^\d{12,}$/.test(t)) return "";
    return t;
  }
  function igUrl(user) {
    return "https://www.instagram.com/" + encodeURIComponent(user) + "/";
  }

  /* ---------- auth ---------- */

  async function ensureClient() {
    if (state.clientId) return state.clientId;
    const {
      data: { user },
      error: authError
    } = await db.auth.getUser();
    if (authError || !user) {
      window.location.href = CFG.loginUrl;
      return null;
    }
    const { data, error } = await db
      .from("client_data")
      .select("client_id,business_name")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    if (!data?.client_id) throw new Error("No client profile is linked to this account.");
    state.clientId = data.client_id;
    return state.clientId;
  }

  /* ---------- data ---------- */

  async function fetchWhatsapp(cid) {
    const { data, error } = await db
      .from("whatsapp_conversations")
      .select(
        "id,lead_id,customer_id,customer_phone,customer_name,status,last_message_at,last_message_preview,last_message_direction,created_at"
      )
      .eq("client_id", cid)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(CFG.convLimit);
    if (error) throw error;
    return (data || []).map((r) => ({
      ch: "whatsapp",
      id: r.id,
      leadId: r.lead_id || null,
      customerId: r.customer_id || null,
      phone: r.customer_phone || "",
      name: cleanName(r.customer_name),
      username: "",
      igUserId: "",
      preview: r.last_message_preview || "",
      previewOut: r.last_message_direction === "outbound",
      lastAt: r.last_message_at || r.created_at,
      needsReply: r.last_message_direction === "inbound",
      status: r.status || "open"
    }));
  }

  async function fetchInstagram(cid) {
    const { data, error } = await db
      .from("instagram_conversations")
      .select(
        "id,lead_id,customer_id,instagram_user_id,username,status,last_message_at,last_inbound_at,last_outbound_at,created_at"
      )
      .eq("client_id", cid)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(CFG.convLimit);
    if (error) throw error;

    const rows = data || [];
    const last = new Map();
    if (rows.length) {
      const { data: msgs, error: mErr } = await db
        .from("instagram_messages")
        .select("conversation_id,text_body,message_type,direction,created_at")
        .eq("client_id", cid)
        .in("conversation_id", rows.slice(0, 300).map((r) => r.id))
        .order("created_at", { ascending: false })
        .limit(900);
      if (!mErr) (msgs || []).forEach((m) => { if (!last.has(m.conversation_id)) last.set(m.conversation_id, m); });
    }

    return rows.map((r) => {
      const m = last.get(r.id);
      const inAt = ts(r.last_inbound_at);
      const outAt = ts(r.last_outbound_at);
      const user = String(r.username || "").trim();
      return {
        ch: "instagram",
        id: r.id,
        leadId: r.lead_id || null,
        customerId: r.customer_id || null,
        phone: "",
        name: "",
        username: IG_RE.test(user) ? user : "",
        igUserId: r.instagram_user_id ? String(r.instagram_user_id) : "",
        preview: m ? messageText(m.text_body, m.message_type) : "",
        previewOut: m ? m.direction === "outbound" : false,
        lastAt: r.last_message_at || r.created_at,
        needsReply: inAt > 0 && inAt > outAt,
        status: r.status || "open"
      };
    });
  }

  async function fetchLeads(cid) {
    const { data, error } = await db
      .from("leads")
      .select(
        "id,customer_id,name,mobile,whatsapp,email,address,city_area,source,status,instagram_user_id,created_at,updated_at,last_contacted_at,last_instagram_contacted_at"
      )
      .eq("client_id", cid)
      .order("created_at", { ascending: false })
      .limit(CFG.leadLimit);
    if (error) throw error;
    return data || [];
  }

  async function fetchLinks(cid) {
    const { data, error } = await db
      .from("lead_duplicates")
      .select("lead_id,possible_lead_id,status,match_reasons")
      .eq("client_id", cid)
      .limit(3000);
    if (error) throw error;
    return (data || []).filter(
      (r) =>
        r.status !== "rejected" &&
        Array.isArray(r.match_reasons) &&
        r.match_reasons.some((m) => m && m.field === LINK_FIELD)
    );
  }

  async function fetchCustomers(cid) {
    const { data, error } = await db
      .from("customers")
      .select("id,house_no,village_locality,district,state,pincode,landmark")
      .eq("client_id", cid)
      .limit(CFG.leadLimit);
    if (error) throw error;
    return data || [];
  }

  async function fetchMessages(ch, convId) {
    const cid = await ensureClient();
    const { data, error } = await db
      .from(CHANNELS[ch].table)
      .select("id,direction,message_type,text_body,media_id,status,created_at,provider_timestamp,specialist_module_slug")
      .eq("client_id", cid)
      .eq("conversation_id", convId)
      .order("created_at", { ascending: false })
      .limit(CFG.msgLimit);
    if (error) throw error;

    return (data || []).map((m) => {
      const out = m.direction !== "inbound";
      const by = out ? answeredBy(m.specialist_module_slug) : null;
      return {
        id: ch + ":" + m.id,
        ch,
        dir: out ? "out" : "in",
        byLabel: by ? by.label : "",
        byKind: by ? by.kind : "customer",
        text: messageText(m.text_body, m.message_type),
        type: m.message_type,
        isMedia: !m.text_body && !!m.media_id,
        status: out ? m.status || "" : "",
        at: m.provider_timestamp || m.created_at
      };
    });
  }

  async function fetchControl(convId) {
    const cid = await ensureClient();
    const { data, error } = await db
      .from("client_conversation_controls")
      .select("conversation_id,ai_enabled,human_takeover_enabled")
      .eq("client_id", cid)
      .eq("conversation_id", convId)
      .limit(1);
    if (error || !Array.isArray(data) || !data.length) return null;
    return data[0];
  }

  /* ---------- build one contact per customer ---------- */

  function joinAddress(c) {
    return [c.house_no, c.village_locality, c.landmark, c.district, c.state, c.pincode]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .join(", ");
  }

  function buildContacts(d) {
    const parent = new Map();
    const find = (x) => {
      if (!parent.has(x)) parent.set(x, x);
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r);
      let c = x;
      while (parent.get(c) !== r) {
        const n = parent.get(c);
        parent.set(c, r);
        c = n;
      }
      return r;
    };
    const union = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    };

    const leadById = new Map(d.leads.map((l) => [l.id, l]));
    const custById = new Map(d.customers.map((c) => [c.id, c]));
    const byPhone = new Map();
    const byIg = new Map();

    d.leads.forEach((l) => {
      find("L:" + l.id);
      [l.mobile, l.whatsapp].forEach((p) => {
        const k = last10(p);
        if (k.length === 10 && !byPhone.has(k)) byPhone.set(k, l.id);
      });
      if (l.instagram_user_id && !byIg.has(String(l.instagram_user_id))) byIg.set(String(l.instagram_user_id), l.id);
    });

    d.links.forEach((r) => {
      if (leadById.has(r.lead_id) && leadById.has(r.possible_lead_id)) {
        union("L:" + r.lead_id, "L:" + r.possible_lead_id);
      }
    });

    const convNode = (c) => (c.ch === "whatsapp" ? "W:" : "I:") + c.id;

    d.wa.forEach((c) => {
      const n = convNode(c);
      find(n);
      let lid = c.leadId && leadById.has(c.leadId) ? c.leadId : null;
      if (!lid) {
        const k = last10(c.phone);
        if (k.length === 10) lid = byPhone.get(k) || null;
      }
      if (lid) union(n, "L:" + lid);
    });

    d.ig.forEach((c) => {
      const n = convNode(c);
      find(n);
      let lid = c.leadId && leadById.has(c.leadId) ? c.leadId : null;
      if (!lid && c.igUserId) lid = byIg.get(c.igUserId) || null;
      if (lid) union(n, "L:" + lid);
    });

    const groups = new Map();
    const group = (node) => {
      const r = find(node);
      if (!groups.has(r)) groups.set(r, { members: new Set(), leads: [], convs: [] });
      const g = groups.get(r);
      g.members.add(node);
      return g;
    };
    d.leads.forEach((l) => group("L:" + l.id).leads.push(l));
    d.wa.concat(d.ig).forEach((c) => group(convNode(c)).convs.push(c));

    const list = [];
    groups.forEach((g) => {
      g.leads.sort((a, b) => ts(b.updated_at || b.created_at) - ts(a.updated_at || a.created_at));
      g.convs.sort((a, b) => ts(b.lastAt) - ts(a.lastAt));

      const wa = g.convs.filter((c) => c.ch === "whatsapp");
      const ig = g.convs.filter((c) => c.ch === "instagram");

      const phones = [];
      const seenP = new Set();
      const addPhone = (p) => {
        const dg = digits(p);
        if (dg.length < 6) return;
        const k = dg.length >= 10 ? dg.slice(-10) : dg;
        if (seenP.has(k)) return;
        seenP.add(k);
        phones.push(String(p).trim());
      };
      g.leads.forEach((l) => { addPhone(l.whatsapp); addPhone(l.mobile); });
      wa.forEach((c) => addPhone(c.phone));

      const igs = [];
      const seenI = new Set();
      ig.forEach((c) => {
        if (c.username && !seenI.has(c.username.toLowerCase())) {
          seenI.add(c.username.toLowerCase());
          igs.push(c.username);
        }
      });

      const lead0 = g.leads[0] || null;
      let name = "";
      for (const l of g.leads) { name = cleanName(l.name); if (name) break; }
      if (!name) { const w = wa.find((c) => c.name); if (w) name = w.name; }
      if (!name && igs.length) name = "@" + igs[0];
      if (!name && phones.length) name = phones[0];
      if (!name) name = "Unknown";

      let email = "";
      for (const l of g.leads) { if (String(l.email || "").trim()) { email = String(l.email).trim(); break; } }

      let address = "";
      for (const l of g.leads) {
        const a = String(l.address || "").trim();
        if (a) { address = a; break; }
      }
      if (!address) {
        for (const l of g.leads) {
          const cu = l.customer_id ? custById.get(l.customer_id) : null;
          const a = cu ? joinAddress(cu) : "";
          if (a) { address = a; break; }
        }
      }
      if (!address) {
        for (const c of g.convs) {
          const cu = c.customerId ? custById.get(c.customerId) : null;
          const a = cu ? joinAddress(cu) : "";
          if (a) { address = a; break; }
        }
      }
      if (!address) {
        for (const l of g.leads) {
          const a = String(l.city_area || "").trim();
          if (a) { address = a; break; }
        }
      }

      const hasWa = wa.length > 0 || phones.length > 0 && g.leads.some((l) => l.source === "whatsapp");
      const hasIg = ig.length > 0 || g.leads.some((l) => l.source === "instagram" || l.instagram_user_id);

      const latestConv = g.convs[0] || null;
      const leadAt = g.leads.reduce(
        (m, l) => Math.max(m, ts(l.last_contacted_at), ts(l.last_instagram_contacted_at), ts(l.updated_at), ts(l.created_at)),
        0
      );
      const lastAt = latestConv ? latestConv.lastAt : leadAt ? new Date(leadAt).toISOString() : null;

      const members = Array.from(g.members);
      list.push({
        key: members.slice().sort()[0],
        members: new Set(members),
        name,
        phones,
        igs,
        email,
        address,
        status: lead0 ? String(lead0.status || "").toLowerCase() : "",
        hasWa,
        hasIg,
        convs: g.convs,
        preview: latestConv ? latestConv.preview : "",
        previewOut: latestConv ? latestConv.previewOut : false,
        previewCh: latestConv ? latestConv.ch : "",
        lastAt,
        needsReply: g.convs.some((c) => c.needsReply)
      });
    });
    return list;
  }

  /* ---------- filter / sort ---------- */

  function visibleContacts() {
    const q = state.search.trim().toLowerCase();
    const qd = digits(q);
    let list = state.contacts;

    switch (state.filter) {
      case "whatsapp": list = list.filter((c) => c.hasWa); break;
      case "instagram": list = list.filter((c) => c.hasIg); break;
      case "both": list = list.filter((c) => c.hasWa && c.hasIg); break;
      case "reply": list = list.filter((c) => c.needsReply); break;
      default: break;
    }

    if (q) {
      list = list.filter((c) => {
        if (c.name.toLowerCase().includes(q)) return true;
        if (c.email.toLowerCase().includes(q)) return true;
        if (c.address.toLowerCase().includes(q)) return true;
        if (c.preview.toLowerCase().includes(q)) return true;
        if (c.igs.some((u) => u.toLowerCase().includes(q.replace(/^@/, "")))) return true;
        if (qd.length >= 3 && c.phones.some((p) => digits(p).includes(qd))) return true;
        return false;
      });
    }

    const out = list.slice();
    if (state.sort === "name") {
      out.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    } else {
      out.sort((a, b) => ts(b.lastAt) - ts(a.lastAt));
    }
    return out;
  }

  /* ---------- render: table ---------- */

  function chBadge(ch) {
    const b = h("span", "ib-chb ch-" + ch, ch === "whatsapp" ? "WA" : "IG");
    b.title = CHANNELS[ch].label;
    return b;
  }

  function cell(label, cls) {
    const c = h("div", "ib-cell " + cls);
    c.dataset.label = label;
    return c;
  }

  function dash() {
    return h("span", "ib-dash", "—");
  }

  function renderCounts(total, shown) {
    $("contactCount").textContent = total + (total === 1 ? " Contact" : " Contacts");
    const need = state.contacts.filter((c) => c.needsReply).length;
    $("needCount").textContent = need ? need + " need reply" : "";
    $("showMore").classList.toggle("hidden", shown >= total);
  }

  function renderTable() {
    const body = $("tableBody");
    const keepTop = $("tableScroll").scrollTop;
    body.textContent = "";

    if (!state.loaded) return;

    const all = visibleContacts();
    const items = all.slice(0, state.shown);
    renderCounts(all.length, items.length);

    if (!items.length) {
      const e = h("div", "ib-empty");
      e.appendChild(h("strong", "", state.contacts.length ? "No matching contacts" : "No contacts yet"));
      e.appendChild(
        h("span", "", state.contacts.length ? "Try a different search or filter." : "Customers will appear here when they message you.")
      );
      body.appendChild(e);
      return;
    }

    const selKey = state.selected ? state.selected.key : null;
    const frag = document.createDocumentFragment();

    items.forEach((c) => {
      const row = h("div", "ib-crow" + (c.key === selKey ? " active" : ""));
      row.dataset.key = c.key;
      row.tabIndex = 0;
      row.setAttribute("role", "button");

      const nameCell = cell("Contact", "c-name");
      const av = h("span", "ib-avatar", initials(c.name));
      av.style.background = colorFor(c.key);
      const nm = h("span", "ib-nm");
      nm.appendChild(h("strong", "", c.name));
      const chs = h("span", "ib-chs");
      if (c.hasWa) chs.appendChild(chBadge("whatsapp"));
      if (c.hasIg) chs.appendChild(chBadge("instagram"));
      nm.appendChild(chs);
      nameCell.appendChild(av);
      nameCell.appendChild(nm);
      row.appendChild(nameCell);

      const ph = cell("Phone", "c-phone");
      if (c.phones.length) {
        ph.appendChild(h("span", "", c.phones[0]));
        if (c.phones.length > 1) ph.appendChild(h("span", "ib-more", "+" + (c.phones.length - 1)));
      } else ph.appendChild(dash());
      row.appendChild(ph);

      const ig = cell("Instagram", "c-ig");
      if (c.igs.length) {
        const a = h("a", "ib-iglink", "@" + c.igs[0]);
        a.href = igUrl(c.igs[0]);
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        ig.appendChild(a);
        if (c.igs.length > 1) ig.appendChild(h("span", "ib-more", "+" + (c.igs.length - 1)));
      } else ig.appendChild(dash());
      row.appendChild(ig);

      const em = cell("Email", "c-email");
      if (c.email) em.appendChild(h("span", "", c.email));
      else em.appendChild(dash());
      row.appendChild(em);

      const ad = cell("Address", "c-addr");
      if (c.address) ad.appendChild(h("span", "", c.address));
      else ad.appendChild(dash());
      row.appendChild(ad);

      const st = cell("Status", "c-status");
      if (c.status) st.appendChild(h("span", "ib-status st-" + c.status.replace(/[^a-z_-]/g, ""), c.status.replace(/_/g, " ")));
      else st.appendChild(dash());
      row.appendChild(st);

      const lm = cell("Last message", "c-last");
      if (c.convs.length) {
        const wrap = h("span", "ib-lm");
        const top = h("span", "ib-lm-top");
        const txt = h("span", "ib-lm-text");
        if (c.previewOut && c.preview) txt.appendChild(h("em", "", "You: "));
        txt.appendChild(document.createTextNode(c.preview || "No messages"));
        top.appendChild(txt);
        if (c.needsReply) {
          const dot = h("span", "ib-dot");
          dot.title = "Waiting for a reply";
          top.appendChild(dot);
        }
        wrap.appendChild(top);
        wrap.appendChild(h("span", "ib-lm-time", fmtListTime(c.lastAt)));
        lm.appendChild(wrap);
      } else {
        lm.appendChild(h("span", "ib-dash", "No chats yet"));
      }
      row.appendChild(lm);

      frag.appendChild(row);
    });

    body.appendChild(frag);
    $("tableScroll").scrollTop = keepTop;
  }

  /* ---------- render: side panel ---------- */

  function findContact(sel) {
    if (!sel) return null;
    const direct = state.contacts.find((c) => c.key === sel.key);
    if (direct) return direct;
    return state.contacts.find((c) => {
      for (const m of sel.members) if (c.members.has(m)) return true;
      return false;
    }) || null;
  }

  function profileRow(label, node) {
    const r = h("div", "ib-prow");
    r.appendChild(h("span", "ib-plabel", label));
    const v = h("div", "ib-pval");
    v.appendChild(node);
    r.appendChild(v);
    return r;
  }

  function renderDrawerHead(c) {
    const head = $("drawerHead");
    head.textContent = "";
    const av = h("span", "ib-avatar big", initials(c.name));
    av.style.background = colorFor(c.key);
    head.appendChild(av);
    const info = h("div", "ib-chat-info");
    info.appendChild(h("strong", "", c.name));
    const chs = h("span", "ib-chs");
    if (c.hasWa) chs.appendChild(chBadge("whatsapp"));
    if (c.hasIg) chs.appendChild(chBadge("instagram"));
    if (c.status) chs.appendChild(h("span", "ib-status st-" + c.status.replace(/[^a-z_-]/g, ""), c.status.replace(/_/g, " ")));
    info.appendChild(chs);
    head.appendChild(info);
    const close = h("button", "ib-close", "×");
    close.type = "button";
    close.id = "drawerClose";
    close.setAttribute("aria-label", "Close");
    head.appendChild(close);
  }

  function renderProfile(c) {
    const box = $("drawerProfile");
    box.textContent = "";

    const phones = h("div", "ib-pstack");
    if (c.phones.length) {
      c.phones.forEach((p) => {
        const a = h("a", "ib-plink", p);
        a.href = "tel:+" + digits(p);
        phones.appendChild(a);
      });
    } else phones.appendChild(dash());
    box.appendChild(profileRow("Phone", phones));

    const igs = h("div", "ib-pstack");
    if (c.igs.length) {
      c.igs.forEach((u) => {
        const a = h("a", "ib-plink", "@" + u + " ↗");
        a.href = igUrl(u);
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        igs.appendChild(a);
      });
    } else igs.appendChild(c.hasIg ? h("span", "ib-dash", "Username not available yet") : dash());
    box.appendChild(profileRow("Instagram", igs));

    const em = h("div", "ib-pstack");
    if (c.email) {
      const a = h("a", "ib-plink", c.email);
      a.href = "mailto:" + c.email;
      em.appendChild(a);
    } else em.appendChild(dash());
    box.appendChild(profileRow("Email", em));

    const ad = h("div", "ib-pstack");
    if (c.address) ad.appendChild(h("span", "", c.address));
    else ad.appendChild(dash());
    box.appendChild(profileRow("Address", ad));
  }

  function renderTabs(c) {
    const tabs = $("drawerTabs");
    tabs.textContent = "";
    const both = c.convs.some((x) => x.ch === "whatsapp") && c.convs.some((x) => x.ch === "instagram");
    tabs.classList.toggle("hidden", !both);
    if (!both) {
      state.tab = "all";
      return;
    }
    [["all", "All"], ["whatsapp", "WhatsApp"], ["instagram", "Instagram"]].forEach(([k, label]) => {
      const b = h("button", "ib-tab" + (state.tab === k ? " on" : ""), label);
      b.type = "button";
      b.dataset.tab = k;
      tabs.appendChild(b);
    });
  }

  function renderThread(c, msgs, keepScroll) {
    const box = $("drawerThread");
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const prevTop = box.scrollTop;
    box.textContent = "";

    const both = c.hasWa && c.hasIg;
    const sorted = msgs
      .filter((m) => state.tab === "all" || m.ch === state.tab)
      .sort((a, b) => ts(a.at) - ts(b.at));

    if (!sorted.length) {
      const e = h("div", "ib-empty small");
      e.appendChild(h("strong", "", c.convs.length ? "No messages here" : "No chats with this customer yet"));
      box.appendChild(e);
      return;
    }

    let lastDay = "";
    const frag = document.createDocumentFragment();
    sorted.forEach((m) => {
      const dayKey = new Date(m.at).toDateString();
      if (dayKey !== lastDay) {
        lastDay = dayKey;
        frag.appendChild(h("div", "ib-day", fmtDayLabel(m.at)));
      }
      const row = h("div", "ib-row " + m.dir);
      const bubble = h("div", "ib-bubble by-" + m.byKind);

      const top = h("div", "ib-btop");
      if (m.dir === "out") top.appendChild(h("span", "ib-who", m.byLabel));
      if (both) top.appendChild(chBadge(m.ch));
      if (top.childNodes.length) bubble.appendChild(top);

      if (m.type && ["comment", "comment_reply"].includes(String(m.type))) {
        bubble.appendChild(h("span", "ib-tag", m.type === "comment" ? "Comment" : "Comment reply"));
      }
      bubble.appendChild(h("div", "ib-text" + (m.isMedia || !m.text ? " media" : ""), m.text));

      const foot = h("div", "ib-foot");
      foot.appendChild(h("span", "", fmtClock(m.at)));
      if (m.status) foot.appendChild(h("span", "ib-msg-status", m.status));
      bubble.appendChild(foot);

      row.appendChild(bubble);
      frag.appendChild(row);
    });
    box.appendChild(frag);

    if (keepScroll && !atBottom) box.scrollTop = prevTop;
    else box.scrollTop = box.scrollHeight;
  }

  function renderControls(c, controls) {
    const box = $("drawerCtl");
    box.textContent = "";
    const both = c.hasWa && c.hasIg;
    c.convs.forEach((conv, i) => {
      const control = controls[i];
      if (!control) return;
      let text;
      let cls;
      if (control.human_takeover_enabled) { text = "Human takeover"; cls = "human"; }
      else if (control.ai_enabled === false) { text = "AI off"; cls = "off"; }
      else { text = "AI replying"; cls = "on"; }
      box.appendChild(h("span", "ib-ctl " + cls, (both ? CHANNELS[conv.ch].label + ": " : "") + text));
    });
    box.classList.toggle("hidden", !box.childNodes.length);
  }

  async function loadThread(silent) {
    const sel = state.selected;
    const c = findContact(sel);
    if (!c) return;
    const token = ++state.threadToken;

    if (!silent) {
      const box = $("drawerThread");
      box.textContent = "";
      box.appendChild(h("div", "ib-empty small", c.convs.length ? "Loading messages…" : ""));
    }
    if (!c.convs.length) {
      renderThread(c, [], false);
      renderControls(c, []);
      return;
    }

    try {
      const [msgSets, controls] = await Promise.all([
        Promise.all(c.convs.map((x) => fetchMessages(x.ch, x.id))),
        Promise.all(c.convs.map((x) => fetchControl(x.id)))
      ]);
      if (token !== state.threadToken || state.selected !== sel) return;
      const msgs = [].concat.apply([], msgSets);
      state.selected.msgs = msgs;
      renderThread(c, msgs, silent);
      renderControls(c, controls);
    } catch (err) {
      if (token !== state.threadToken) return;
      console.error("[GLIME Inbox] thread failed:", err);
      if (!silent) {
        const box = $("drawerThread");
        box.textContent = "";
        box.appendChild(h("div", "ib-empty small", "Messages could not be loaded. Please refresh."));
      }
    }
  }

  function openContact(key) {
    const c = state.contacts.find((x) => x.key === key);
    if (!c) return;
    state.selected = { key: c.key, members: new Set(c.members), msgs: [] };
    state.tab = "all";
    $("drawer").classList.add("open");
    $("backdrop").classList.add("open");
    document.body.classList.add("ib-lock");
    renderDrawerHead(c);
    renderProfile(c);
    renderTabs(c);
    renderControls(c, []);
    renderTable();
    loadThread(false);

    if (stacked() && !state.drawerPushed) {
      try {
        history.pushState({ ibOpen: true }, "");
        state.drawerPushed = true;
      } catch (e) {
        /* history unavailable: the close button still works */
      }
    }
  }

  function closeDrawerUi() {
    state.selected = null;
    state.threadToken++;
    $("drawer").classList.remove("open");
    $("backdrop").classList.remove("open");
    document.body.classList.remove("ib-lock");
    renderTable();
  }

  function closeContact() {
    if (state.drawerPushed && history.state && history.state.ibOpen) {
      history.back(); // popstate closes it
      return;
    }
    state.drawerPushed = false;
    closeDrawerUi();
  }

  /* ---------- refresh ---------- */

  function showError(msg) {
    const el = $("ibError");
    if (!msg) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  async function refresh(opts) {
    if (state.busy) return;
    state.busy = true;
    const btn = $("refreshBtn");
    if (opts && opts.manual) btn.disabled = true;
    try {
      const cid = await ensureClient();
      if (!cid) return;

      const [wa, ig, leads, links, custs] = await Promise.allSettled([
        fetchWhatsapp(cid),
        fetchInstagram(cid),
        fetchLeads(cid),
        fetchLinks(cid),
        fetchCustomers(cid)
      ]);

      const failed = [];
      const ok = (r, label, required) => {
        if (r.status === "fulfilled") return r.value;
        console.error("[GLIME Inbox] " + label + " failed:", r.reason);
        if (required) failed.push(label);
        return null;
      };

      const waRows = ok(wa, "WhatsApp", true);
      const igRows = ok(ig, "Instagram", true);
      const leadRows = ok(leads, "Customer details", false);
      const linkRows = ok(links, "Instagram–WhatsApp links", false);
      const custRows = ok(custs, "Addresses", false);

      if (waRows === null && igRows === null && !state.loaded) {
        throw new Error("Contacts could not be loaded. Please press Refresh.");
      }

      // If one channel failed, keep what was already shown for it.
      const keepWa = waRows === null ? state.raw && state.raw.wa : waRows;
      const keepIg = igRows === null ? state.raw && state.raw.ig : igRows;

      state.raw = {
        wa: keepWa || [],
        ig: keepIg || [],
        leads: leadRows || (state.raw && state.raw.leads) || [],
        links: linkRows || (state.raw && state.raw.links) || [],
        customers: custRows || (state.raw && state.raw.customers) || []
      };

      state.contacts = buildContacts(state.raw);
      state.loaded = true;

      if (state.selected) {
        const c = findContact(state.selected);
        if (!c) {
          closeContact();
        } else {
          state.selected.key = c.key;
          state.selected.members = new Set(c.members);
          renderDrawerHead(c);
          renderProfile(c);
          renderTabs(c);
          loadThread(true);
        }
      }
      renderTable();

      const msgs = [];
      if (failed.length) msgs.push("Could not load " + failed.join(" and ") + ". Showing the rest.");
      showError(msgs.join(" "));
    } catch (err) {
      console.error("[GLIME Inbox] refresh failed:", err);
      showError(err && err.message ? err.message : "Contacts could not be loaded.");
    } finally {
      state.busy = false;
      btn.disabled = false;
      $("loadingScreen").classList.add("hidden");
    }
  }

  /* ---------- init ---------- */

  function bind() {
    $("tableBody").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const row = e.target.closest(".ib-crow");
      if (row) openContact(row.dataset.key);
    });
    $("tableBody").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest("a")) return;
      const row = e.target.closest(".ib-crow");
      if (row) {
        e.preventDefault();
        openContact(row.dataset.key);
      }
    });

    $("drawerHead").addEventListener("click", (e) => {
      if (e.target.closest(".ib-close")) closeContact();
    });
    $("backdrop").addEventListener("click", closeContact);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.selected) closeContact();
    });

    $("drawerTabs").addEventListener("click", (e) => {
      const b = e.target.closest(".ib-tab");
      if (!b || !state.selected) return;
      state.tab = b.dataset.tab;
      const c = findContact(state.selected);
      if (!c) return;
      renderTabs(c);
      renderThread(c, state.selected.msgs || [], false);
    });

    $("filterChips").addEventListener("click", (e) => {
      const b = e.target.closest(".ib-chip");
      if (!b) return;
      state.filter = b.dataset.filter;
      state.shown = CFG.pageSize;
      document.querySelectorAll("#filterChips .ib-chip").forEach((x) => x.classList.toggle("on", x === b));
      renderTable();
    });

    $("sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderTable();
    });

    $("showMore").addEventListener("click", () => {
      state.shown += CFG.pageSize;
      renderTable();
    });

    let timer = null;
    $("searchInput").addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.search = e.target.value;
        state.shown = CFG.pageSize;
        renderTable();
      }, 150);
    });

    $("refreshBtn").addEventListener("click", () => refresh({ manual: true }));

    window.addEventListener("popstate", () => {
      if (state.drawerPushed) {
        state.drawerPushed = false;
        closeDrawerUi();
      }
    });

    setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, CFG.refreshMs);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refresh();
    });
  }

  function start() {
    try {
      if (history.state && history.state.ibOpen) history.replaceState(null, "");
    } catch (e) {
      /* ignore */
    }
    bind();
    refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
