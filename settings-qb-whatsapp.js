/* GLIME Settings > Quick Buttons: WhatsApp (buttons, list, link button, cards) only.
   Loads before settings-quick-buttons-addon.js (see SETTINGS_ADDONS in settings.html). */
(() => {
  'use strict';
  const parts = (window.GLIME_QB_PARTS = window.GLIME_QB_PARTS || {});

  parts.whatsapp = {
    rules: {
      label: 'WhatsApp',
      customerWord: 'WhatsApp',
      types: ['buttons', 'list', 'cta', 'carousel'],
      typeInfo: {
        buttons: { label: 'Reply buttons', hint: 'Up to 3 buttons under your message.' },
        list: { label: 'List menu', hint: 'One "open list" button with up to 10 options.' },
        cta: { label: 'Link button', hint: 'One button that opens a website link.' },
        carousel: { label: 'Cards (carousel)', hint: 'Swipeable cards with a photo, a text and up to 2 buttons. You choose the button names and what each button does.' }
      },
      lim: {
        body: 1024,
        header: 60,
        footer: 60,
        listBtn: 20,
        btnTitle: 20,
        rowTitle: 24,
        rowDesc: 72,
        section: 24,
        reply: 1024,
        maxButtons: 3,
        maxRows: 10,
        maxSections: 10
      },
      hasHeaderFooter: true
    },

    /* editor: the phone preview */
    phone({ d, t, lim, word, tMax, selCls, addBtn, pin, pta, newItem, esc, len, S }) {
      let menu = '';
      const bub = `<div class="qb-ph-bub">
        ${pin('header_text', null, d.header_text, lim.header, 'Header (optional)', 'bold')}
        ${pta('body_text', null, d.body_text, lim.body, 'Type your message, e.g. Sure! Which service would you like to book?')}
        ${pin('footer_text', null, d.footer_text, lim.footer, 'Footer (optional)', 'dim')}
      </div>`;
      if (t === 'list') {
        menu =
          bub +
          `<div class="qb-pbtn"><span class="qb-ico">☰</span>${pin('list_button_text', null, d.list_button_text, lim.listBtn, 'Text on the list button')}</div>` +
          `<div class="qb-ph-list">${d.items
            .map(
              (i, n) => `
            <div class="qb-ph-row ${selCls(n)}" data-pi="${n}">
              ${pin('section', n, i.section, lim.section, 'Section (optional)', 'sec')}
              ${pin('title', n, i.title, tMax, 'Option title')}
              ${pin('description', n, i.description, lim.rowDesc, 'Description (optional)', 'dim')}
            </div>`
            )
            .join('')}</div>` +
          addBtn;
      } else if (t === 'cta') {
        const i = d.items[0] || newItem('cta');
        menu = bub + `<div class="qb-pbtn ${selCls(0)}" data-pi="0"><span class="qb-ico">↗</span>${pin('title', 0, i.title, tMax, 'Button text')}</div>`;
      } else {
        menu =
          bub +
          d.items
            .map((i, n) => `<div class="qb-pbtn ${selCls(n)}" data-pi="${n}">${pin('title', n, i.title, tMax, 'Button text')}</div>`)
            .join('') +
          addBtn;
      }
          return menu;
    },

    /* Review: what the customer sees */
    review({ m, t, items, dis, active, RVS, esc }) {
    const head = m.header_text ? `<div class="qb-rv-h">${esc(m.header_text)}</div>` : '';
    const foot = m.footer_text ? `<div class="qb-rv-f">${esc(m.footer_text)}</div>` : '';
    const bub = `<div class="qb-ph-bub">${head}<div class="qb-rv-b">${esc(m.body_text)}</div>${foot}</div>`;

    if (t === 'list') {
      let out = bub + `<button type="button" class="qb-rvb" data-rv="list" ${dis}>☰ ${esc(m.list_button_text || 'Choose option')}</button>`;
      if (active && RVS.list) {
        let last = null;
        const rows = items
          .map((i, n) => {
            const sec = (i.section || '').trim();
            let secHtml = '';
            if (sec && sec !== last) {
              secHtml = `<div class="qb-rv-sec">${esc(sec)}</div>`;
              last = sec;
            }
            return (
              secHtml +
              `<button type="button" class="qb-rvr" data-rv="tap" data-i="${n}">${esc(i.title)}${i.description ? `<small>${esc(i.description)}</small>` : ''}</button>`
            );
          })
          .join('');
        out += `<div class="qb-rv-list">${rows}</div>`;
      }
      return out;
    }
    if (t === 'cta') {
      const i = items[0];
      return bub + (i ? `<button type="button" class="qb-rvb" data-rv="tap" data-i="0" ${dis}>↗ ${esc(i.title)}</button>` : '');
    }
    return bub + items.map((i, n) => `<button type="button" class="qb-rvb" data-rv="tap" data-i="${n}" ${dis}>${esc(i.title)}</button>`).join('');
      }
  };

  /* Cards (carousel) exist only on WhatsApp */
  parts.whatsapp.cards = ctx => {
    const { S, db, ui, esc, errMsg, len, itemsOf, withBusy, actionLabel, b1Name, cName, DEF_B1, DEF_C, pin, pta, flowHtml, renderBody, renderList } = ctx;

  /* Meta template of the carousel (one per card count), made by the Edge Function whatsapp-carousel-template */
  async function callTpl(n, action) {
    const { data, error } = await db.functions.invoke('whatsapp-carousel-template', { body: { card_count: n, action } });
    if (error) {
      let msg = errMsg(error);
      try {
        const j = await error.context.json();
        msg = j.message || j.error || msg;
      } catch (_) {}
      throw new Error(msg === 'whatsapp_not_connected' ? 'Connect your WhatsApp first.' : msg);
    }
    return data || {};
  }

  async function loadTplStatus() {
    const counts = [...new Set(S.items.filter(m => m.menu_type === 'carousel').map(m => (m.items || []).length))];
    for (const n of counts) {
      try {
        const r = await callTpl(n, 'status');
        S.tpl[n] = { status: r.status || 'UNKNOWN', reason: r.reason || '' };
      } catch (e) {
        S.tpl[n] = { status: 'UNKNOWN', reason: errMsg(e) };
      }
    }
    if (counts.length && !S.draft && ctx.root()) renderList();
  }

  function tplMessage(st) {
    if (!st) return '';
    if (st.status === 'APPROVED') return 'Approved by Meta. Your carousel is ready to send.';
    if (st.status === 'PENDING') return 'Sent to Meta. Customers will get the carousel after Meta approves it (usually minutes to a day).';
    if (st.status === 'REJECTED') return 'Meta rejected this template' + (st.reason ? ': ' + st.reason : '.');
    if (st.status === 'NOT_CREATED') return 'Not sent to Meta yet.';
    return st.reason || 'Status unknown.';
  }

  async function refreshTpl(n, create, btn) {
    await withBusy(btn, create ? 'Sending…' : 'Checking…', async () => {
      try {
        const r = await callTpl(n, create ? 'create' : 'status');
        S.tpl[n] = { status: r.status || 'UNKNOWN', reason: r.reason || '' };
        ui.toast(tplMessage(S.tpl[n]));
      } catch (e) {
        ui.toast(errMsg(e), true);
      }
    });
    if (S.draft) renderBody();
    else renderList();
  }

  function validateCarousel(d) {
    const body = d.body_text.trim();
    if (!body) return 'Write the opening message customers see above the cards.';
    if (len(body) > 1000) return 'The opening message can be up to 1000 characters.';
    const items = d.items;
    if (items.length < 2) return 'A carousel needs at least 2 cards.';
    if (items.length > 10) return 'A carousel allows up to 10 cards.';
    const ids = new Set(itemsOf('whatsapp').map(m => m.id));
    for (let n = 0; n < items.length; n++) {
      const i = items[n];
      const lb = 'card ' + (n + 1);
      /* a service (and its photo) is optional: a card without one is sent as text only */
      if (i.offer_id) {
        const o = S.offers.find(x => x.id === i.offer_id);
        if (!o) return 'The service of ' + lb + ' was not found. Choose another one, or choose "No photo".';
        if (!o.ok) return 'The service of ' + lb + ' needs a published photo in Services (JPG, PNG or WebP), or choose "No photo".';
      }
      const t1 = i.title.trim();
      if (!t1) return 'Write the name of ' + lb + '.';
      if (len(t1) > 60) return 'The name of ' + lb + ' can be up to 60 characters.';
      const ct = i.card_text.trim();
      if (!ct) return 'Write the text of ' + lb + '.';
      if (len(ct) > 160) return 'The text of ' + lb + ' can be up to 160 characters.';

      /* first button */
      if (len(i.b1_label.trim()) > 20) return 'The first button name of ' + lb + ' can be up to 20 characters.';
      if (!['buy', 'text', 'menu', 'human'].includes(i.b1_action)) return 'Choose what the first button does on ' + lb + '.';
      if (i.b1_action === 'text') {
        const r = i.b1_reply_text.trim();
        if (!r) return 'Write the reply of the first button of ' + lb + '.';
        if (len(r) > 1024) return 'The reply of the first button of ' + lb + ' can be up to 1024 characters.';
      } else if (i.b1_action === 'human') {
        if (len(i.b1_reply_text.trim()) > 1024) return 'The message of the first button of ' + lb + ' can be up to 1024 characters.';
      } else if (i.b1_action === 'menu') {
        if (!i.b1_target_menu_id) return 'Choose which menu the first button opens on ' + lb + '.';
        if (d.id && i.b1_target_menu_id === d.id) return 'A menu cannot open itself (' + lb + ').';
        if (!ids.has(i.b1_target_menu_id)) return 'Choose another WhatsApp menu for the first button of ' + lb + '.';
      }

      /* second button */
      if (len(i.c_label.trim()) > 20) return 'The second button name of ' + lb + ' can be up to 20 characters.';
      if (!['text', 'menu', 'human', 'none'].includes(i.c_action)) return 'Choose what the second button does on ' + lb + '.';
      if (i.c_action === 'text') {
        const r = i.c_reply_text.trim();
        if (!r) return 'Write the reply of the second button of ' + lb + ', or hide that button.';
        if (len(r) > 1024) return 'The reply of the second button of ' + lb + ' can be up to 1024 characters.';
      } else if (i.c_action === 'human') {
        if (len(i.c_reply_text.trim()) > 1024) return 'The message of the second button of ' + lb + ' can be up to 1024 characters.';
      } else if (i.c_action === 'menu') {
        if (!i.c_target_menu_id) return 'Choose which menu the second button opens on ' + lb + '.';
        if (d.id && i.c_target_menu_id === d.id) return 'A menu cannot open itself (' + lb + ').';
        if (!ids.has(i.c_target_menu_id)) return 'Choose another WhatsApp menu for the second button of ' + lb + '.';
      }
      if (i.c_action !== 'none' && b1Name(i).toLowerCase() === cName(i).toLowerCase()) {
        return 'The two buttons of ' + lb + ' have the same name. WhatsApp needs different names.';
      }
    }
    return '';
  }

  /* the result of one card button tap (first button when coll is false, second button when true) */
  function rvCardTap(it, coll) {
    const label = coll ? cName(it) : b1Name(it);
    const act = coll ? it.c_action || 'text' : it.b1_action || 'buy';
    const reply = coll ? it.c_reply_text : it.b1_reply_text;
    const target = coll ? it.c_target_menu_id : it.b1_target_menu_id;
    ctx.rvs().steps.push({ k: 'out', t: label });
    if (act === 'buy') {
      ctx.rvs().steps.push({ k: 'in', t: 'Do you want to buy ' + (it.title || 'this item') + '?   [Yes, buy it]  [No, thanks]' });
      ctx.rvs().steps.push({ k: 'note', t: 'If the customer taps Yes, GLIME creates the order and sends the Pay securely button.' });
    } else if (act === 'text') {
      ctx.rvs().steps.push({ k: 'in', t: reply || '' });
    } else if (act === 'human') {
      if (reply) ctx.rvs().steps.push({ k: 'in', t: reply });
      ctx.rvs().steps.push({ k: 'note', t: 'The chat is handed over to your team.' });
    } else if (act === 'menu') {
      const tg = itemsOf(ctx.rvs().ch).find(x => x.id === target);
      if (tg) ctx.rvs().steps.push({ k: 'menu', m: tg });
      else ctx.rvs().steps.push({ k: 'note', t: 'The menu this button should open was not found. Edit the card and choose a menu.' });
    }
  }

  /* ---------------------------------------------------------
     CAROUSEL UI
  --------------------------------------------------------- */
  function tplPillHtml(n) {
    return '';
  }

  function tplBtnHtml(n) {
    return '';
  }

  function tplPanelHtml(d) {
    return `
      <div class="qb-tpl">
        <b>How customers get this</b>
        GLIME sends your opening message, then one message per card: the service photo (if the card has one), its text and the buttons you named. These are normal chat messages (no Meta approval and no Meta template fee). 3 to 5 cards work best. Each message counts as one WhatsApp message in your GLIME wallet. A button name can be up to 20 characters and the two buttons of a card need different names.
      </div>`;
  }

  function carouselPhoneHtml(d) {
    const canAdd = d.items.length < 10;
    const cards = d.items
      .map((i, n) => {
        const img = S.offerImg[i.offer_id];
        const second =
          i.c_action === 'none'
            ? ''
            : `<div class="qb-cc-b">${pin('c_label', n, i.c_label, 20, DEF_C)}</div>`;
        return `
        <div class="qb-cc ${S.sel === n ? 'sel' : ''}" data-pi="${n}">
          <div class="qb-cc-img">${img ? `<img src="${esc(img)}" alt="">` : i.offer_id ? 'Photo of this service' : 'No photo (text only card)'}</div>
          <select class="qb-select" data-f="offer_id" data-i="${n}" data-change="1">
            <option value="">No photo (text only)</option>
            ${S.offers
              .map(
                o =>
                  `<option value="${esc(o.id)}" ${i.offer_id === o.id ? 'selected' : ''} ${o.ok || i.offer_id === o.id ? '' : 'disabled'}>${esc(String(o.name).slice(0, 50))}${o.ok ? '' : ' (needs a published photo)'}</option>`
              )
              .join('')}
          </select>
          ${pin('title', n, i.title, 60, 'Card name', 'bold')}
          ${pta('card_text', n, i.card_text, 160, 'Text on the card')}
          <div class="qb-cc-b">${pin('b1_label', n, i.b1_label, 20, DEF_B1)}</div>
          ${second}
        </div>`;
      })
      .join('');
    return `
      <div class="qb-phone">
        <div class="qb-ph-cap">WhatsApp · what the customer receives</div>
        <div class="qb-ph-bub">${pta('body_text', null, d.body_text, 1000, 'Opening message, e.g. Here are some options you might like. (write {name} for the customer name)')}</div>
        <div class="qb-cc-strip">${cards}</div>
        <div><button type="button" class="qb-ph-add" data-act="add-item" ${canAdd ? '' : 'disabled'}>+ Add card (${d.items.length}/10)</button></div>
        <div class="qb-flow" id="qbFlow">${flowHtml(d)}</div>
      </div>`;
  }

  /* reply area of one card button: text, hand-over or another menu */
  function cardReplyHtml(d, n, action, replyField, targetField, i) {
    if (action === 'text') {
      return `<div class="qb-in">${pta(replyField, n, i[replyField], 1024, 'Type the reply or link, e.g. Start your free trial here: https://yourbusiness.com/signup')}</div>`;
    }
    if (action === 'human') {
      return (
        `<div class="qb-in-note">Your team takes over this chat. You can send a message first (optional):</div>` +
        `<div class="qb-in">${pta(replyField, n, i[replyField], 1024, 'e.g. Our team will reply to you shortly.')}</div>`
      );
    }
    if (action === 'menu') {
      const others = itemsOf('whatsapp').filter(m => m.id !== d.id);
      const tgt = others.find(m => m.id === i[targetField]);
      return `
        <select class="qb-select" data-f="${targetField}" data-i="${n}" data-change="1">
          <option value="">Choose a WhatsApp menu to open</option>
          ${others.map(m => `<option value="${esc(m.id)}" ${i[targetField] === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
        </select>
        ${tgt ? `<div class="qb-in"><div class="qb-in-note">This menu opens next:</div><div class="qb-in-body">${esc(tgt.body_text)}</div></div>` : ''}`;
    }
    return '';
  }

  function carouselFlowHtml(d, n) {
    const i = d.items[n];
    const total = d.items.length;
    const title = i.title.trim() || 'Card ' + (n + 1);
    const a1 = ['buy', 'text', 'menu', 'human'].includes(i.b1_action) ? i.b1_action : 'buy';
    const a2 = ['text', 'menu', 'human', 'none'].includes(i.c_action) ? i.c_action : 'text';
    const tools = `<div class="qb-row-tools">
        <button type="button" class="qb-btn small" aria-label="Move left" data-act="up" data-i="${n}" ${n === 0 ? 'disabled' : ''}>◀</button>
        <button type="button" class="qb-btn small" aria-label="Move right" data-act="down" data-i="${n}" ${n === total - 1 ? 'disabled' : ''}>▶</button>
        <button type="button" class="qb-btn small danger" data-act="del-item" data-i="${n}" ${total <= 2 ? 'disabled' : ''}>Remove</button>
      </div>`;
    const buyNote =
      a1 === 'buy'
        ? `<div class="qb-in-note">GLIME asks “Do you want to buy ${esc(title)}?” with Yes / No buttons. On Yes, GLIME creates the order and sends the Pay securely button. Choose another action below if this card is not something to buy (a free trial, a booking, a link).</div>`
        : '';
    return `
      <div class="qb-flow-head">
        <b>Card ${n + 1}: “${esc(title)}”</b>
        ${tools}
      </div>
      <div class="qb-in-note"><b>First button: “${esc(b1Name(i))}”</b>. Type its name on the card above. When the customer taps it:</div>
      <select class="qb-select" data-f="b1_action" data-i="${n}" data-change="1">
        ${['buy', 'text', 'menu', 'human'].map(a => `<option value="${a}" ${a1 === a ? 'selected' : ''}>${esc(actionLabel(a))}</option>`).join('')}
      </select>
      <div class="qb-out">${esc(b1Name(i))}</div>
      ${buyNote}
      ${cardReplyHtml(d, n, a1, 'b1_reply_text', 'b1_target_menu_id', i)}
      <div class="qb-in-note" style="margin-top:12px"><b>Second button${a2 === 'none' ? '' : ': “' + esc(cName(i)) + '”'}</b>${a2 === 'none' ? ' is hidden. Pick an action to show it.' : '. Type its name on the card above. When the customer taps it:'}</div>
      <select class="qb-select" data-f="c_action" data-i="${n}" data-change="1">
        ${['text', 'menu', 'human', 'none'].map(a => `<option value="${a}" ${a2 === a ? 'selected' : ''}>${esc(actionLabel(a))}</option>`).join('')}
      </select>
      ${a2 === 'none' ? '' : `<div class="qb-out">${esc(cName(i))}</div>`}
      ${cardReplyHtml(d, n, a2, 'c_reply_text', 'c_target_menu_id', i)}`;
  }

  function rvCarouselHtml(m, active) {
    const items = Array.isArray(m.items) ? m.items : [];
    const dis = active ? '' : 'disabled';
    const top = String(m.body_text || '').replace(/\{name\}/gi, 'Riya');
    const cards = items
      .map((i, n) => {
        const img = S.offerImg[i.offer_id];
        return `
        <div class="qb-cc" style="cursor:default">
          ${i.offer_id ? `<div class="qb-cc-img">${img ? `<img src="${esc(img)}" alt="">` : 'No photo'}</div>` : ''}
          <div class="qb-cc-t">${esc(i.card_text || i.title)}</div>
          <button type="button" class="qb-rvb" style="width:100%" data-rv="tap" data-i="${n}" ${dis}>${esc(b1Name(i))}</button>
          ${i.c_action === 'none' ? '' : `<button type="button" class="qb-rvb" style="width:100%" data-rv="tapc" data-i="${n}" ${dis}>${esc(cName(i))}</button>`}
        </div>`;
      })
      .join('');
    return `<div class="qb-ph-bub"><div class="qb-rv-b">${esc(top)}</div></div><div class="qb-cc-strip">${cards}</div>`;
  }

    return { refreshTpl, validateCarousel, rvCardTap, tplPillHtml, tplBtnHtml, tplPanelHtml, carouselPhoneHtml, carouselFlowHtml, rvCarouselHtml };
  };
})();
