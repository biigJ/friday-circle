/* ============================================================
   WGA PREISE — einzige Quelle für Kunstpreise
   Genutzt von /kunst/ (wolfganggrope.js) und /kaufen/kunst.html (kaufen.js).
   Reihenfolge der Regeln zählt: erste Übereinstimmung gewinnt.
   Ein Werk mit eigenem Feld "price" ({value} oder {min,max}) überschreibt die Regeln.
   ============================================================ */
(function () {
  "use strict";

  function norm(v) {
    return String(v || "").normalize("NFC").toLowerCase();
  }

  // l = sectionLabel, m = medium, s = sectionTitle (alle normalisiert)
  var RULES = [
    { m: function (l) { return /obst in aquarell/.test(l); }, p: { min: 250, max: 1400 } },
    { m: function (l) { return /skizzenbuch|skribbel/.test(l); }, p: { min: 300, max: 900 } },
    { m: function (l, m, s) { return /kreide acryl radierung/.test(l) || /kreide acryl radierung/.test(s); }, p: { min: 300, max: 500 } },
    { m: function (l) { return /naives malen/.test(l); }, p: { value: 150 } },
    { m: function (l) { return /grafikdruck/.test(l); }, p: { value: 1600 } },
    { m: function (l, m) { return /collagen/.test(l) || /collage/.test(m); }, p: { value: 900 } },
    { m: function (l, m) { return l === "tuschezeichnung" || l === "tuschestrichzeichnungen" || (/tuschezeichnung/.test(m) && !/skizze/.test(m)); }, p: { value: 550 } },
    { m: function (l, m) { return /holzschnitt/.test(m) || /holzschnitt/.test(l); }, p: { min: 780, max: 1300 } },
    { m: function (l, m) { return /aquarell/.test(m) || /aquarell/.test(l); }, p: { min: 650, max: 2100 } },
    { m: function (l, m) { return /skizze|skizzen|buntstift/.test(m) || /skizzen|buntstift/.test(l); }, p: { min: 300, max: 900 } },
    { m: function (l, m) { return /radierung|grafik/.test(m) || /radierung/.test(l); }, p: { min: 350, max: 590 } },
    { m: function (l, m) { return /acryl/.test(m) || /acryl/.test(l); }, p: { min: 2500, max: 3500 } },
    { m: function (l, m) { return /ölkreide|kreidezeichnung/.test(m) || /ölkreide/.test(l); }, p: { min: 800, max: 1200 } },
    { m: function (l, m) { return /ölmalerei|ölgemälde|olgem/.test(m) || /ölmalerei/.test(l); }, p: { min: 2000, max: 5000 } },
    { m: function (l, m) { return /keramik/.test(m) || /keramik/.test(l); }, p: { min: 500, max: 800 } },
  ];

  function forWork(work, section) {
    if (work && work.price && (work.price.value || work.price.min)) return work.price;
    var l = norm(section && section.sectionLabel);
    var s = norm(section && section.title);
    var m = norm(work && work.medium);
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i].m(l, m, s)) return RULES[i].p;
    }
    return null;
  }

  function amount(n, lang) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "en" ? "," : ".");
  }

  // "550 €" / "650 – 2.100 €" (de) · "€550" / "€650 – €2,100" (en)
  function format(price, lang) {
    if (!price) return lang === "en" ? "Price on request" : "Preis auf Anfrage";
    if (price.value) return lang === "en" ? "€" + amount(price.value, lang) : amount(price.value, lang) + " €";
    return lang === "en"
      ? "€" + amount(price.min, lang) + " – €" + amount(price.max, lang)
      : amount(price.min, lang) + " – " + amount(price.max, lang) + " €";
  }

  window.WGA_PRICES = { forWork: forWork, format: format };
})();
