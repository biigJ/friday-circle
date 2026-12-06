/* ============================================================
   WGA PATCH — Burger-Menü + Mailto-Anfrage
   Als separates <script defer> NACH wolfganggrope.js laden.
   ============================================================ */

/* ============================================================
   TEIL 1: Mailto-Anfrage
   ============================================================ */
(function () {
  'use strict';
  const CONTACT_EMAIL = 'studio@biig.works';

  function patchInquiryLink() {
    const mailEl = document.getElementById('wga-inquiry-mail');
    if (!mailEl) return;
    const popup = document.getElementById('wga-inquiry');
    if (!popup) return;

    function isEn() {
      return document.body.classList.contains('en') || document.documentElement.lang === 'en';
    }

    function updateHref() {
      const img  = document.getElementById('wga-inquiry-img');
      const text = document.getElementById('wga-inquiry-text');
      const alt  = img?.alt || '';
      const msg  = text?.textContent || '';
      const en   = isEn();
      const subject = en
        ? (alt ? 'Inquiry: ' + alt : 'Inquiry about a work – Wolfgang Grope')
        : (alt ? 'Anfrage: ' + alt : 'Anfrage zu einem Werk – Wolfgang Grope');
      const body = (en ? [
        'Hello,', '',
        'I am interested in the following work:',
        alt ? '  ' + alt : '', '',
        msg ? msg.split('\n')[0] : '', '',
        'I look forward to hearing from you.', '',
        '——',
        'Sent via biig.works/kunst/',
      ] : [
        'Guten Tag,', '',
        'ich interessiere mich für folgendes Werk:',
        alt ? '  ' + alt : '', '',
        msg ? msg.split('\n')[0] : '', '',
        'Ich freue mich auf Ihre Rückmeldung.', '',
        '——',
        'Gesendet über biig.works/kunst/',
      ]).join('\n');
      mailEl.href = 'mailto:' + CONTACT_EMAIL +
        '?subject=' + encodeURIComponent(subject) +
        '&body='    + encodeURIComponent(body);
      mailEl.textContent = en ? 'Send inquiry →' : 'Anfrage senden →';
    }

    new MutationObserver(function (mutations) {
      mutations.forEach(function (m) {
        if (m.attributeName === 'hidden' && !popup.hidden) setTimeout(updateHref, 20);
      });
    }).observe(popup, { attributes: true, attributeFilter: ['hidden'] });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', patchInquiryLink);
  } else { patchInquiryLink(); }
})();

/* ============================================================
   TEIL 2: Mobile Burger-Menü
   ============================================================ */
(function () {
  'use strict';
  const MQ = window.matchMedia('(max-width: 760px)');

  function getChapterLinks() {
    return [...document.querySelectorAll('#wga-chapters-menu .wga-nav__chapters-link')]
      .map(a => ({ href: a.href, label: a.textContent.trim() }));
  }

  function buildMenu() {
    const chapters = getChapterLinks();
    const chapterItems = chapters
      .map(c => `<a class="wga-mobile-menu__chapter-link" href="${c.href}">${c.label}</a>`)
      .join('');
    const langButtons = [...document.querySelectorAll('.nav__lang button')]
      .map(b => `<button type="button" data-fc-lang="${b.dataset.fcLang}"${b.classList.contains('is-active') ? ' class="is-active"' : ''}>${b.textContent.trim()}</button>`)
      .join('');
    const shopHref = document.querySelector('.wga-nav__shop')?.href || '#';
    return `
<div class="wga-mobile-menu" id="wga-mobile-menu" role="dialog" aria-modal="true" aria-label="Navigation" hidden>
  <div class="wga-mobile-menu__inner">
    <span class="wga-mobile-menu__label"><span class="de-t">Navigation</span><span class="en-t">Navigation</span></span>
    <button type="button" class="wga-mobile-menu__item wga-mobile-menu__item--chapters"
            aria-expanded="false" aria-controls="wga-mobile-chapters">
      <span class="de-t">Kapitel</span><span class="en-t">Chapters</span>
      <span class="wga-mobile-menu__chevron" aria-hidden="true">▾</span>
    </button>
    <div class="wga-mobile-menu__chapters" id="wga-mobile-chapters" hidden>${chapterItems}</div>
    <button type="button" class="wga-mobile-menu__item" data-wga-action="bio">
      <span class="de-t">Lebenslauf</span><span class="en-t">CV</span>
    </button>
    <a href="${shopHref}" class="wga-mobile-menu__item">
      <span class="de-t">Kaufen</span><span class="en-t">Shop</span>
    </a>
    <a href="/" class="wga-mobile-menu__secondary"><span class="de-t">BIIG Interior</span><span class="en-t">BIIG Interior</span></a>
    <div class="wga-mobile-menu__lang" role="group" aria-label="Sprache">${langButtons}</div>
  </div>
</div>`;
  }

  function buildBurger() {
    return `<button type="button" class="wga-burger" id="wga-burger"
        aria-label="Menü öffnen" aria-expanded="false" aria-controls="wga-mobile-menu">
  <span class="wga-burger__line" aria-hidden="true"></span>
  <span class="wga-burger__line" aria-hidden="true"></span>
  <span class="wga-burger__line" aria-hidden="true"></span>
</button>`;
  }

  function init() {
    const nav = document.querySelector('.wga-nav');
    const navInner = nav?.querySelector('.nav__inner');
    const trailing = nav?.querySelector('.wga-nav__trailing');
    if (!navInner) return;

    if (trailing) trailing.insertAdjacentHTML('afterend', buildBurger());
    else navInner.insertAdjacentHTML('beforeend', buildBurger());
    document.body.insertAdjacentHTML('beforeend', buildMenu());

    const burger   = document.getElementById('wga-burger');
    const menu     = document.getElementById('wga-mobile-menu');
    const chapBtn  = menu.querySelector('.wga-mobile-menu__item--chapters');
    const chapList = document.getElementById('wga-mobile-chapters');

    function openMenu() {
      menu.hidden = false;
      menu.classList.add('is-open');
      burger.classList.add('is-open');
      burger.setAttribute('aria-expanded', 'true');
      burger.setAttribute('aria-label', 'Menü schließen');
      document.body.classList.add('wga-mobile-open');
      menu.querySelector('button, a')?.focus();
    }
    function closeMenu() {
      menu.hidden = true;
      menu.classList.remove('is-open');
      burger.classList.remove('is-open');
      burger.setAttribute('aria-expanded', 'false');
      burger.setAttribute('aria-label', 'Menü öffnen');
      document.body.classList.remove('wga-mobile-open');
      burger.focus();
    }

    burger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.hidden) openMenu(); else closeMenu();
    });

    // Tippen außerhalb des Menüs schließt es (Landingpage darunter bleibt bedienbar)
    document.addEventListener('click', (e) => {
      if (menu.hidden) return;
      if (menu.contains(e.target) || burger.contains(e.target)) return;
      closeMenu();
    });

    chapBtn.addEventListener('click', () => {
      const isOpen = !chapList.hidden;
      chapList.hidden = isOpen;
      chapList.classList.toggle('is-open', !isOpen);
      chapBtn.classList.toggle('is-open', !isOpen);
      chapBtn.setAttribute('aria-expanded', String(!isOpen));
    });

    menu.querySelector('[data-wga-action="bio"]')?.addEventListener('click', () => {
      closeMenu();
      setTimeout(() => document.getElementById('wga-bio-open')?.click(), 80);
    });

    chapList.querySelectorAll('.wga-mobile-menu__chapter-link').forEach(a => {
      a.addEventListener('click', () => closeMenu());
    });

    menu.querySelectorAll('.wga-mobile-menu__lang button').forEach(btn => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.fcLang;
        document.querySelector(`.nav__lang button[data-fc-lang="${lang}"]`)?.click();
        menu.querySelectorAll('.wga-mobile-menu__lang button').forEach(b => {
          b.classList.toggle('is-active', b.dataset.fcLang === lang);
        });
      });
    });

    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) closeMenu(); });
    MQ.addEventListener('change', e => { if (!e.matches && !menu.hidden) closeMenu(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();
