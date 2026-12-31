/* GLIME Settings > Quick Buttons: Instagram only.
   Loads before settings-quick-buttons-addon.js (see SETTINGS_ADDONS in settings.html). */
(() => {
  'use strict';
  const parts = (window.GLIME_QB_PARTS = window.GLIME_QB_PARTS || {});

  parts.instagram = {
    rules: {
      label: 'Instagram',
      customerWord: 'Instagram',
      types: ['buttons', 'cta'],
      typeInfo: {
        buttons: { label: 'Quick replies', hint: 'Up to 13 quick reply chips under your message.' },
        cta: { label: 'Link button', hint: 'One button that opens a website link.' }
      },
      lim: {
        body: 1000,
        btnTitle: 20,
        reply: 1000,
        maxButtons: 13
      },
      hasHeaderFooter: false
    },

    /* editor: the phone preview */
    phone({ d, t, lim, word, tMax, selCls, addBtn, pin, pta, newItem, esc, len, S }) {
      let menu = '';
      const bub = `<div class="qb-ph-bub">${pta('body_text', null, d.body_text, lim.body, 'Type your message, e.g. Sure! Which service would you like to book?')}</div>`;
      if (t === 'cta') {
        const i = d.items[0] || newItem('cta');
        menu = bub + `<div class="qb-pbtn ${selCls(0)}" data-pi="0"><span class="qb-ico">↗</span>${pin('title', 0, i.title, tMax, 'Button text')}</div>`;
      } else {
        menu =
          bub +
          `<div class="qb-ig-chips">${d.items
            .map(
              (i, n) =>
                `<div class="qb-ig-pc ${selCls(n)}" data-pi="${n}">${pin('title', n, i.title, tMax, 'Quick reply', 'qb-ig-in', `size="${Math.max(8, len(i.title) + 1)}"`)}</div>`
            )
            .join('')}</div>` +
          addBtn;
      }
      return menu;
    },

    /* Review: what the customer sees */
    review({ m, t, items, dis, active, RVS, esc }) {
      const bub = `<div class="qb-ph-bub"><div class="qb-rv-b">${esc(m.body_text)}</div></div>`;
      if (t === 'cta') {
        const i = items[0];
        return bub + (i ? `<button type="button" class="qb-rvb" data-rv="tap" data-i="0" ${dis}>↗ ${esc(i.title)}</button>` : '');
      }
      return (
        bub +
        `<div class="qb-rv-chips">${items.map((i, n) => `<button type="button" class="qb-rvc" data-rv="tap" data-i="${n}" ${dis}>${esc(i.title)}</button>`).join('')}</div>`
      );
        }
  };
})();
