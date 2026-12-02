/* biig.works mobile layer (≤760px): header menu, swipe rows with dots, WhatsApp CTA icon. */
(function () {
  "use strict";
  var MQ = window.matchMedia("(max-width: 760px)");
  var WA_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 4.54 0 8.24 3.7 8.24 8.24 0 4.55-3.7 8.24-8.24 8.24zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28z"/></svg>';

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function biText(de, en) {
    return '<span class="de-t">' + de + '</span><span class="en-t">' + en + "</span>";
  }

  function waHref() {
    var cta = document.getElementById("whatsapp-cta");
    return cta && cta.getAttribute("href") && cta.getAttribute("href") !== "#"
      ? cta.getAttribute("href")
      : "https://wa.me/491747015500";
  }

  /* ---------- Header + menu ---------- */
  function buildMenu() {
    var inner = document.querySelector(".biig-interior-page .nav .nav__inner");
    if (!inner || document.querySelector(".bim-actions")) return;

    var actions = el("div", "bim-actions");
    var lang = el(
      "div",
      "bim-lang",
      '<button type="button" data-fc-lang="de">DE</button><button type="button" data-fc-lang="en">EN</button>'
    );
    lang.setAttribute("role", "group");
    lang.setAttribute("aria-label", "Sprache");
    var current = document.body.classList.contains("en") ? "en" : "de";
    lang.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-fc-lang") === current);
    });

    var burger = el(
      "button",
      "bim-burger",
      '<span class="bim-burger__lines" aria-hidden="true"><span class="bim-burger__line"></span><span class="bim-burger__line"></span><span class="bim-burger__line"></span></span>'
    );
    burger.type = "button";
    burger.setAttribute("aria-expanded", "false");
    burger.setAttribute("aria-controls", "bim-menu");
    burger.setAttribute("aria-label", "Menü öffnen");
    actions.appendChild(lang);
    actions.appendChild(burger);
    inner.appendChild(actions);

    var menu = el("div", "bim-menu");
    menu.id = "bim-menu";
    var panel = el("div", "bim-menu__panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Navigation");

    panel.appendChild(el("p", "bim-menu__label", biText("Service", "Services")));
    var nav = el("nav", "bim-menu__nav");
    document.querySelectorAll("#bi-service-panel .bi-service-panel__item").forEach(function (src) {
      var a = el("a", "bim-menu__item");
      a.href = "#bi-portfolio";
      a.setAttribute("data-bim-service", src.getAttribute("data-bi-service") || "");
      var t = src.querySelector(".bi-service-panel__title");
      var s = src.querySelector(".bi-service-panel__sub");
      a.innerHTML =
        '<span class="bim-menu__title">' + (t ? t.innerHTML : "") + "</span>" +
        '<span class="bim-menu__sub">' + (s ? s.innerHTML : "") + "</span>";
      nav.appendChild(a);
    });
    panel.appendChild(nav);

    var links = el("div", "bim-menu__links");
    links.innerHTML =
      '<a href="#bi-portfolio" data-bim-jump="#bi-portfolio">' + biText("Projekte", "Projects") + "</a>" +
      '<a href="#biig-konfigurator" data-bim-jump="#biig-konfigurator">' + biText("Kostenrechner", "Fee calculator") + "</a>" +
      '<a href="#bi-faq" data-bim-jump=".bi-faq--static">' + biText("Fragen &amp; Antworten", "FAQ") + "</a>";
    panel.appendChild(links);

    var calendly = document.querySelector(".bi-nav__cta--calendly");
    var cta = el("div", "bim-menu__cta");
    cta.innerHTML =
      '<a class="bim-btn bim-btn--solid" target="_blank" rel="noopener noreferrer" href="' +
      (calendly ? calendly.getAttribute("href") : "https://calendly.com/biig-meeting") +
      '">' + biText("Web Meeting buchen", "Book a web meeting") + "</a>" +
      '<a class="bim-btn bim-wa" target="_blank" rel="noopener noreferrer" href="' + waHref() + '">' +
      WA_SVG + biText("WhatsApp", "WhatsApp") + "</a>";
    panel.appendChild(cta);

    var foot = el("div", "bim-menu__foot");
    var sound = el("button", "bim-sound", '<span aria-hidden="true">♪</span><span class="bim-sound__state"></span>');
    sound.type = "button";
    foot.appendChild(sound);
    panel.appendChild(foot);

    menu.appendChild(panel);
    document.body.appendChild(menu);

    function syncSound() {
      var hs = document.getElementById("bi-hero-sound");
      var on = hs && hs.getAttribute("aria-pressed") === "true";
      sound.querySelector(".bim-sound__state").innerHTML = on
        ? biText("Ton aus", "Sound off")
        : biText("Ton an", "Sound on");
    }
    syncSound();
    sound.addEventListener("click", function () {
      var hs = document.getElementById("bi-hero-sound");
      if (hs) hs.click();
      setTimeout(syncSound, 50);
    });

    function setOpen(open) {
      menu.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      burger.setAttribute("aria-label", open ? "Menü schließen" : "Menü öffnen");
      document.body.classList.toggle("bim-menu-open", open);
      if (open) {
        var w = menu.querySelector(".bim-wa");
        if (w) w.href = waHref();
        syncSound();
      }
    }

    function jump(target) {
      setOpen(false);
      var t = document.querySelector(target);
      if (t) setTimeout(function () { t.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
    }

    burger.addEventListener("click", function () {
      setOpen(!menu.classList.contains("is-open"));
    });
    nav.addEventListener("click", function (e) {
      var a = e.target.closest("[data-bim-service]");
      if (!a) return;
      e.preventDefault();
      var key = a.getAttribute("data-bim-service");
      if (key && window.biApplyServiceFilter) window.biApplyServiceFilter(key);
      jump("#bi-portfolio");
    });
    links.addEventListener("click", function (e) {
      var a = e.target.closest("[data-bim-jump]");
      if (!a) return;
      e.preventDefault();
      jump(a.getAttribute("data-bim-jump"));
    });
    cta.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setOpen(false);
    });
    MQ.addEventListener("change", function (e) {
      if (!e.matches) setOpen(false);
    });
  }

  /* ---------- Swipe rows with dots ---------- */
  function visibleItems(row, selector) {
    return Array.prototype.filter.call(row.querySelectorAll(selector), function (n) {
      return n.offsetParent !== null && n.getBoundingClientRect().width > 0;
    });
  }

  function bindDots(row, selector, after, opts) {
    opts = opts || {};
    var dots = el("div", "bim-dots");
    dots.setAttribute("aria-hidden", "true");
    after.parentNode.insertBefore(dots, after.nextSibling);
    var items = [];

    function activeIndex() {
      var left = row.getBoundingClientRect().left;
      var best = 0;
      var bestD = Infinity;
      items.forEach(function (n, i) {
        var d = Math.abs(n.getBoundingClientRect().left - left - (opts.pad || 20));
        if (d < bestD) { bestD = d; best = i; }
      });
      if (row.scrollLeft + row.clientWidth >= row.scrollWidth - 4) best = items.length - 1;
      return best;
    }

    function render() {
      if (!MQ.matches) { dots.innerHTML = ""; return; }
      items = visibleItems(row, selector);
      dots.innerHTML = "";
      if (items.length < 2) return;
      var useCount = items.length > 9;
      if (useCount) {
        dots.appendChild(el("span", "bim-dots__count"));
      } else {
        items.forEach(function (n, i) {
          var b = el("button", "bim-dots__dot");
          b.type = "button";
          b.tabIndex = -1;
          b.addEventListener("click", function () {
            row.scrollTo({ left: n.offsetLeft - (opts.pad || 20), behavior: "smooth" });
          });
          dots.appendChild(b);
        });
      }
      update();
    }

    function update() {
      if (!items.length) return;
      var i = activeIndex();
      var c = dots.querySelector(".bim-dots__count");
      if (c) c.textContent = i + 1 + " / " + items.length;
      dots.querySelectorAll(".bim-dots__dot").forEach(function (d, k) {
        d.classList.toggle("is-active", k === i);
      });
    }

    var raf = 0;
    row.addEventListener("scroll", function () {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; update(); });
    }, { passive: true });
    MQ.addEventListener("change", render);
    window.addEventListener("resize", render);
    return { render: render };
  }

  var portfolioDots = null;
  var compareDots = null;
  function dotsRefresh() {
    if (portfolioDots) portfolioDots.render();
    if (compareDots) compareDots.render();
  }

  function initPortfolio() {
    var grid = document.querySelector("#bi-portfolio .bi-grid");
    if (!grid) return;
    portfolioDots = bindDots(grid, ".bi-tile", grid, { pad: 20 });
    var lede = document.querySelector("#bi-portfolio .bi-portfolio__lede");
    if (lede) {
      var hint = el("p", "bim-swipe-hint", biText("Wischen für mehr Projekte, tippen für Vollbild.", "Swipe for more projects, tap for full screen."));
      grid.parentNode.insertBefore(hint, grid);
    }
    var portfolio = document.getElementById("bi-portfolio");
    var mo = new MutationObserver(function () {
      grid.scrollLeft = 0;
      setTimeout(portfolioDots.render, 60);
    });
    mo.observe(portfolio, { attributes: true, attributeFilter: ["class"] });
    setTimeout(portfolioDots.render, 300);
    window.addEventListener("load", portfolioDots.render);
  }

  /* ---------- WhatsApp CTA icon ---------- */
  function initWaCta() {
    var cta = document.getElementById("whatsapp-cta");
    if (!cta || cta.querySelector("svg")) return;
    var wrap = el("span", "bim-wa-icon", WA_SVG);
    var svg = wrap.firstChild;
    svg.classList.add("bim-only");
    cta.insertBefore(svg, cta.firstChild);
    cta.querySelectorAll("br").forEach(function (br) {
      br.parentNode.insertBefore(document.createTextNode(" "), br.nextSibling);
    });
  }

  /* ---------- Lightbox: WhatsApp link under the dots ---------- */
  function initLightboxWa() {
    var stage = document.querySelector(".bi-lightbox__stage");
    var lb = document.querySelector(".bi-lightbox");
    if (!stage || !lb || stage.querySelector(".bim-lb-wa")) return;
    var a = el("a", "bim-lb-wa", WA_SVG + biText("Projektanfrage über WhatsApp ›", "Project enquiry via WhatsApp ›"));
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.href = waHref();
    a.addEventListener("click", function (e) { e.stopPropagation(); });
    stage.appendChild(a);
    new MutationObserver(function () { a.href = waHref(); }).observe(lb, { attributes: true, attributeFilter: ["hidden"] });
  }

  ready(function () {
    buildMenu();
    var row = document.querySelector("#bi-compare .bi-compare");
    if (row) compareDots = bindDots(row, ".bi-compare__col", row, { pad: 20 });
    initPortfolio();
    initWaCta();
    initLightboxWa();
    dotsRefresh();
    window.addEventListener("load", dotsRefresh);
    document.addEventListener("fc-lang-change", dotsRefresh);
  });
})();
