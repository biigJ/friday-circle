/* Berlin Architecture Tour: Gesamtliste + Tour bauen
 * Data: data/berlin-arch-tour.json (single source of truth)
 */
(function () {
  "use strict";

  var DATA = null;
  var lang = "de";
  var CAP = 360; // net minutes per day: visits + transfers, pauses excluded
  var DAY_COLORS = ["#c8312a", "#1f5fbf", "#0f8a5f", "#c77a00", "#7b3fb0", "#0a8fa6", "#d6336c"];
  var GROUP_TITLES = {
    era: { de: "Epoche", en: "Era" },
    style: { de: "Stil", en: "Style" },
    access: { de: "Zugang", en: "Access" },
  };
  var MEAL = {
    breakfast: { de: "Kaffee", en: "Coffee", min: 30 },
    lunch: { de: "Mittagessen", en: "Lunch", min: 60 },
    dinner: { de: "Abendessen", en: "Dinner", min: 90 },
  };

  var state = {
    view: "liste",
    list: { q: "", labels: new Set(), regions: new Set(), sort: "region" },
    tour: {
      mode: "thema",
      labels: new Set(),
      regions: new Set(),
      days: 3,
      start: "10:00",
      pauses: { breakfast: true, lunch: true, dinner: true },
      pins: new Set(),
      excluded: new Set(),
      activeDay: 0,
      manual: null,
      dayOpts: [],
      addQuery: "",
      addAll: false,
      addLimit: 12,
    },
  };
  var plan = null;
  var map = null;
  var mapLayers = null;

  /* ---------- helpers ---------- */
  function t(de, en) { return lang === "en" ? en : de; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function nameOf(p) { return lang === "en" ? p.nameEn || p.nameDe : p.nameDe; }
  function field(p, key) { return (lang === "en" ? p[key + "En"] : p[key + "De"]) || p[key + "De"] || ""; }
  function labelName(k) { var d = DATA.labels.defs[k]; return d ? (lang === "en" ? d.en : d.de) : k; }
  function regionName(k) { var r = DATA.regions[k]; return r ? (lang === "en" ? r.en : r.de) : k; }
  function byId(id) { return DATA.byId[id]; }
  function imgUrl(src) {
    if (!src) return "";
    if (/^https?:/.test(src)) return src;
    return typeof window.fcOptimizedUrl === "function" ? window.fcOptimizedUrl(src, 1200) : src;
  }
  function imgTag(src, alt, cls) {
    if (!src) return '<div class="' + (cls || "") + ' bat2-ph" aria-hidden="true"><span>' + esc(alt) + "</span></div>";
    return '<img class="' + (cls || "") + '" src="' + esc(imgUrl(src)) + '" data-orig="' + esc(src) +
      '" alt="' + esc(alt) + '" loading="lazy" decoding="async" onerror="if(this.dataset.orig&&this.src.indexOf(this.dataset.orig)<0){this.src=this.dataset.orig}else{this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'bat2-ph\'}))}">';
  }
  function fmtMin(m) {
    m = Math.round(m);
    var h = Math.floor(m / 60), r = m % 60;
    if (!h) return r + " min";
    return h + " h" + (r ? " " + (r < 10 ? "0" : "") + r : "");
  }
  function clock(min) {
    var h = Math.floor(min / 60) % 24, m = Math.round(min % 60);
    if (m === 60) { h += 1; m = 0; }
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
  }
  function parseClock(s) { var a = s.split(":"); return +a[0] * 60 + +a[1]; }

  /* ---------- geo + travel ---------- */
  function km(a, b) {
    var R = 6371, toR = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  var travelCache = {};
  function travel(a, b) {
    var key = a.id + "|" + b.id;
    if (travelCache[key]) return travelCache[key];
    var d = km(a, b) * 1.3; // street detour factor
    var res;
    if (d <= 1.6) res = { min: Math.max(3, Math.round((d / 4.5) * 60)), mode: "walk", km: d };
    else res = { min: Math.round(8 + d * 3.4), mode: "transit", km: d };
    travelCache[key] = res;
    return res;
  }

  /* ---------- filtering ---------- */
  function matchesLabels(p, labels) {
    if (!labels.size) return true;
    var groups = DATA.labels.groups;
    for (var g in groups) {
      var sel = groups[g].filter(function (k) { return labels.has(k); });
      if (!sel.length) continue;
      if (!sel.some(function (k) { return p.labels.indexOf(k) >= 0; })) return false;
    }
    return true;
  }
  function listPlaces() {
    var s = state.list;
    var q = s.q.trim().toLowerCase();
    var res = DATA.places.filter(function (p) {
      if (s.regions.size && !s.regions.has(p.region)) return false;
      if (!matchesLabels(p, s.labels)) return false;
      if (q) {
        var hay = (p.nameDe + " " + p.nameEn + " " + p.meta + " " + p.teaserDe).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if (s.sort === "name") res.sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b), lang); });
    else if (s.sort === "prio") res.sort(function (a, b) { return b.prio - a.prio || nameOf(a).localeCompare(nameOf(b), lang); });
    else {
      var order = Object.keys(DATA.regions);
      res.sort(function (a, b) {
        return order.indexOf(a.region) - order.indexOf(b.region) || b.prio - a.prio || nameOf(a).localeCompare(nameOf(b), lang);
      });
    }
    return res;
  }

  /* ---------- planner ---------- */
  function routeCost(route) {
    var tr = 0, visit = 0;
    for (var i = 0; i < route.length; i++) {
      visit += route[i].dur;
      if (i) tr += travel(route[i - 1], route[i]).min;
    }
    return { travel: tr, visit: visit, total: tr + visit };
  }
  function bestInsertion(route, p) {
    if (!route.length) return { pos: 0, add: p.dur };
    var best = { pos: 0, add: Infinity };
    for (var i = 0; i <= route.length; i++) {
      var add;
      if (i === 0) add = travel(p, route[0]).min;
      else if (i === route.length) add = travel(route[i - 1], p).min;
      else add = travel(route[i - 1], p).min + travel(p, route[i]).min - travel(route[i - 1], route[i]).min;
      if (add < best.add) best = { pos: i, add: add };
    }
    best.add += p.dur;
    return best;
  }
  function twoOpt(route) {
    if (route.length < 4) return route;
    var improved = true, guard = 0;
    while (improved && guard++ < 60) {
      improved = false;
      for (var i = 0; i < route.length - 2; i++) {
        for (var k = i + 1; k < route.length - 1; k++) {
          var cand = route.slice(0, i + 1).concat(route.slice(i + 1, k + 1).reverse(), route.slice(k + 1));
          if (routeCost(cand).travel + 0.5 < routeCost(route).travel) { route = cand; improved = true; }
        }
      }
      // also try reversing a prefix (open path start)
      for (var j = 1; j < route.length - 1; j++) {
        var c2 = route.slice(0, j + 1).reverse().concat(route.slice(j + 1));
        if (routeCost(c2).travel + 0.5 < routeCost(route).travel) { route = c2; improved = true; }
      }
    }
    return route;
  }
  function score(p) { return p.prio * 10 + (state.tour.pins.has(p.id) ? 100 : 0); }
  function workload(list) { return list.reduce(function (s, p) { return s + p.dur + 14; }, 0); }

  function candidates() {
    var T = state.tour;
    var list = DATA.places.filter(function (p) {
      if (T.excluded.has(p.id)) return false;
      if (T.pins.has(p.id)) return true;
      if (T.mode === "region" && T.regions.size && !T.regions.has(p.region)) return false;
      return matchesLabels(p, T.labels);
    });
    return list;
  }

  // Seed = place with the richest neighbourhood (sum of scores within 2.5 km).
  function pickSeed(pool) {
    var best = null, bs = -1;
    pool.forEach(function (p) {
      var sum = 0;
      pool.forEach(function (q) { if (km(p, q) <= 2.5) sum += score(q); });
      sum += score(p) * 0.5;
      if (sum > bs || (sum === bs && p.id < best.id)) { bs = sum; best = p; }
    });
    return best;
  }
  // Extend a day: repeatedly add the place with the best value per added minute.
  function extendDay(route, left, opt) {
    var seed = route[0];
    for (;;) {
      var rc = routeCost(route), cost = rc.total;
      var best = null, bv = -1, bins = null;
      left.forEach(function (p) {
        var pinned = state.tour.pins.has(p.id);
        if (!pinned) {
          if (km(seed, p) > opt.radius) return;
          var hop = Math.min.apply(null, route.map(function (q) { return km(q, p); }));
          if (hop > opt.hop) return;
        }
        var ins = bestInsertion(route, p);
        if (cost + ins.add > CAP) return;
        if (!pinned && rc.travel + (ins.add - p.dur) > CAP * 0.42) return;
        var v = Math.pow(score(p), 1.5) / Math.max(8, ins.add - p.dur * 0.35);
        if (v > bv || (v === bv && p.id < best.id)) { bv = v; best = p; bins = ins; }
      });
      if (!best) break;
      route.splice(bins.pos, 0, best);
      route = twoOpt(route);
      left = left.filter(function (p) { return p !== best; });
    }
    return { route: route, left: left };
  }
  function growDay(pool, radius) {
    var seed = pickSeed(pool);
    var g = extendDay([seed], pool.filter(function (p) { return p !== seed; }), { radius: radius, hop: 5 });
    if (routeCost(g.route).total < CAP * 0.6) g = extendDay(g.route, g.left, { radius: 12, hop: 6 });
    return { route: twoOpt(g.route), left: g.left };
  }

  function dayRegion(route) {
    var cnt = {};
    route.forEach(function (p) { cnt[p.region] = (cnt[p.region] || 0) + 1; });
    return Object.keys(cnt).sort(function (a, c) { return cnt[c] - cnt[a]; })[0] || null;
  }
  function manualPlan(cand) {
    var used = {};
    var days = state.tour.manual.map(function (ids, i) {
      var route = ids.map(byId).filter(Boolean);
      route.forEach(function (p) { used[p.id] = i; });
      return scheduleDay({ route: route, mainRegion: dayRegion(route) }, i);
    });
    var unplanned = cand.filter(function (p) { return used[p.id] == null; }).sort(function (a, b) { return score(b) - score(a); });
    return { days: days, unplanned: unplanned, candidates: cand, manual: true, used: used };
  }

  function makePlan() {
    var T = state.tour;
    var cand = candidates();
    if (T.manual) return manualPlan(cand);
    if (!cand.length) return { days: [], unplanned: [], candidates: [], used: {} };
    var D = T.days;
    var built = [];
    var unplanned = [];
    if (T.mode === "region") {
      var byRegion = {};
      cand.forEach(function (p) { (byRegion[p.region] = byRegion[p.region] || []).push(p); });
      var regs = Object.keys(byRegion).map(function (r) {
        var l = byRegion[r];
        return { r: r, list: l, w: workload(l), s: l.reduce(function (a, p) { return a + score(p); }, 0) };
      }).sort(function (a, b) { return b.s - a.s; });
      var alloc = {}, left = D;
      regs.forEach(function (x) { if (left > 0) { alloc[x.r] = 1; left--; } });
      while (left > 0) {
        var best = null, bestNeed = 0;
        regs.forEach(function (x) {
          if (!alloc[x.r]) return;
          var need = x.w / (CAP * 0.9) - alloc[x.r];
          if (need > bestNeed) { bestNeed = need; best = x; }
        });
        if (!best) break;
        alloc[best.r]++; left--;
      }
      regs.forEach(function (x) {
        var pool = x.list.slice();
        for (var i = 0; i < (alloc[x.r] || 0) && pool.length; i++) {
          var g = growDay(pool, 9);
          built.push({ route: g.route, region: x.r });
          pool = g.left;
        }
        unplanned = unplanned.concat(pool);
      });
      // short days may borrow nearby places from other selected areas
      built.forEach(function (b) {
        if (routeCost(b.route).total >= CAP * 0.6 || !unplanned.length) return;
        var g = extendDay(b.route, unplanned, { radius: 6, hop: 3 });
        b.route = twoOpt(g.route); unplanned = g.left;
      });
    } else {
      var pool = cand.slice();
      var radius = cand.length >= 10 * D ? 3.5 : 9;
      for (var d = 0; d < D && pool.length; d++) {
        var g = growDay(pool, radius);
        built.push({ route: g.route });
        pool = g.left;
      }
      unplanned = pool;
    }
    // saved places that did not fit: put them into the cheapest day anyway
    unplanned = unplanned.filter(function (p) {
      if (!T.pins.has(p.id) || !built.length) return true;
      var best = null, ba = Infinity;
      built.forEach(function (b) {
        if (T.mode === "region" && b.region !== p.region) return;
        var ins = bestInsertion(b.route, p);
        if (ins.add < ba) { ba = ins.add; best = { b: b, ins: ins }; }
      });
      if (!best) return true;
      best.b.route.splice(best.ins.pos, 0, p);
      best.b.route = twoOpt(best.b.route);
      return false;
    });
    var used = {};
    built.forEach(function (b, i) { b.mainRegion = dayRegion(b.route); b.route.forEach(function (p) { used[p.id] = i; }); });
    var days = built.map(function (b, i) { return scheduleDay(b, i); });
    unplanned.sort(function (a, b) { return score(b) - score(a); });
    return { days: days, unplanned: unplanned, candidates: cand, used: used };
  }

  function nearestDining(meal, from, to, maxKm) {
    var best = null, bd = Infinity;
    DATA.dining.forEach(function (d) {
      if (d.meals.indexOf(meal) < 0) return;
      var a = km(from, d);
      if (a > maxKm) return;
      var cost = a + (to ? km(d, to) - km(from, to) : 0);
      if (cost < bd) { bd = cost; best = d; }
    });
    return best;
  }

  function optsFor(idx) {
    var T = state.tour, o = T.dayOpts[idx];
    return o ? { start: o.start, pauses: o.pauses, own: true } : { start: T.start, pauses: T.pauses, own: false };
  }
  function scheduleDay(b, idx) {
    var O = optsFor(idx);
    var T = { start: O.start, pauses: O.pauses };
    var route = b.route;
    if (!route.length) {
      return { idx: idx, color: DAY_COLORS[idx % DAY_COLORS.length], route: [], items: [], net: 0, visit: 0, travel: 0, start: parseClock(T.start), end: parseClock(T.start), region: null, opts: O };
    }
    var items = [];
    var now = parseClock(T.start);
    var netVisit = 0, netTravel = 0;
    if (T.pauses.breakfast) {
      var cafe = nearestDining("breakfast", route[0], null, 2.0);
      items.push({ kind: "meal", meal: "breakfast", place: cafe, start: now, min: MEAL.breakfast.min });
      now += MEAL.breakfast.min;
      if (cafe) { var tc = travel(cafe, route[0]); items.push({ kind: "travel", tr: tc, start: now }); now += tc.min; }
    }
    var lunchDone = !T.pauses.lunch;
    for (var i = 0; i < route.length; i++) {
      var p = route[i];
      items.push({ kind: "stop", place: p, start: now, min: p.dur, n: i + 1 });
      now += p.dur; netVisit += p.dur;
      var next = route[i + 1];
      var elapsed = netVisit + netTravel;
      if (!lunchDone && next && elapsed >= 150) {
        var lunch = nearestDining("lunch", p, next, 2.5);
        if (lunch) {
          var t1 = travel(p, lunch);
          items.push({ kind: "travel", tr: t1, start: now }); now += t1.min;
          items.push({ kind: "meal", meal: "lunch", place: lunch, start: now, min: MEAL.lunch.min }); now += MEAL.lunch.min;
          var t2 = travel(lunch, next);
          items.push({ kind: "travel", tr: t2, start: now }); now += t2.min; netTravel += travel(p, next).min;
        } else {
          items.push({ kind: "meal", meal: "lunch", place: null, start: now, min: MEAL.lunch.min }); now += MEAL.lunch.min;
          var t3 = travel(p, next);
          items.push({ kind: "travel", tr: t3, start: now }); now += t3.min; netTravel += t3.min;
        }
        lunchDone = true;
        continue;
      }
      if (next) {
        var tr = travel(p, next);
        items.push({ kind: "travel", tr: tr, start: now }); now += tr.min; netTravel += tr.min;
      }
    }
    if (!lunchDone) { items.push({ kind: "meal", meal: "lunch", place: nearestDining("lunch", route[route.length - 1], null, 2.5), start: now, min: MEAL.lunch.min }); now += MEAL.lunch.min; }
    if (T.pauses.dinner) {
      var last = route[route.length - 1];
      var dinner = nearestDining("dinner", last, null, 3.0);
      if (dinner) { var td = travel(last, dinner); items.push({ kind: "travel", tr: td, start: now }); now += td.min; }
      items.push({ kind: "meal", meal: "dinner", place: dinner, start: now, min: MEAL.dinner.min });
      now += MEAL.dinner.min;
    }
    return {
      idx: idx, color: DAY_COLORS[idx % DAY_COLORS.length], route: route, items: items,
      net: netVisit + netTravel, visit: netVisit, travel: netTravel, start: parseClock(T.start), end: now, region: b.mainRegion, opts: O,
    };
  }

  /* ---------- URL state ---------- */
  function encodeState() {
    var T = state.tour;
    var p = new URLSearchParams();
    if (state.view === "konto") { history.replaceState(null, "", location.pathname + location.search + "#konto"); return; }
    p.set("v", state.view);
    if (state.view === "tour") {
      p.set("m", T.mode);
      if (T.labels.size) p.set("l", Array.from(T.labels).join(","));
      if (T.regions.size) p.set("r", Array.from(T.regions).join(","));
      p.set("d", T.days);
      p.set("s", T.start);
      p.set("p", ["breakfast", "lunch", "dinner"].filter(function (k) { return T.pauses[k]; }).map(function (k) { return k[0]; }).join(""));
      if (T.pins.size) p.set("pin", Array.from(T.pins).join(","));
      if (T.excluded.size) p.set("x", Array.from(T.excluded).join(","));
      if (T.dayOpts.some(Boolean)) p.set("do", T.dayOpts.map(function (o) { return o ? o.start.replace(":", "") + "-" + ["breakfast", "lunch", "dinner"].filter(function (k) { return o.pauses[k]; }).map(function (k) { return k[0]; }).join("") : ""; }).join("~"));
      if (T.manual) p.set("plan", T.manual.map(function (ids) { return ids.join("."); }).join("~"));
    }
    history.replaceState(null, "", location.pathname + location.search + "#" + p.toString());
  }
  function decodeState() {
    var h = location.hash.replace(/^#/, "");
    if (!h || /access_token=|error_description=/.test(h)) return;
    if (h === "tour" || h === "liste" || h === "konto") { state.view = h; return; }
    var p = new URLSearchParams(h);
    var T = state.tour;
    if (p.get("v")) state.view = p.get("v") === "tour" ? "tour" : p.get("v") === "konto" ? "konto" : "liste";
    if (p.get("m")) T.mode = p.get("m") === "region" ? "region" : "thema";
    var valid = function (k) { return !!DATA.byId[k]; };
    if (p.get("l")) T.labels = new Set(p.get("l").split(",").filter(function (k) { return DATA.labels.defs[k]; }));
    if (p.get("r")) T.regions = new Set(p.get("r").split(",").filter(function (k) { return DATA.regions[k]; }));
    if (p.get("d")) T.days = Math.min(7, Math.max(1, +p.get("d") || 3));
    if (p.get("s") && /^\d\d:\d\d$/.test(p.get("s"))) T.start = p.get("s");
    if (p.get("p") != null) {
      var s = p.get("p");
      T.pauses = { breakfast: s.indexOf("b") >= 0, lunch: s.indexOf("l") >= 0, dinner: s.indexOf("d") >= 0 };
    }
    if (p.get("pin")) T.pins = new Set(p.get("pin").split(",").filter(valid));
    if (p.get("x")) T.excluded = new Set(p.get("x").split(",").filter(valid));
    if (p.get("do")) {
      T.dayOpts = p.get("do").split("~").slice(0, 7).map(function (x) {
        var m = /^(\d\d)(\d\d)-([bld]*)$/.exec(x);
        return m ? { start: m[1] + ":" + m[2], pauses: { breakfast: m[3].indexOf("b") >= 0, lunch: m[3].indexOf("l") >= 0, dinner: m[3].indexOf("d") >= 0 } } : null;
      });
    }
    if (p.get("plan") != null) {
      T.manual = p.get("plan").split("~").slice(0, 10).map(function (x) { return x ? x.split(".").filter(valid) : []; });
      if (!T.manual.length) T.manual = null; else T.days = T.manual.length;
    }
  }

  /* ---------- rendering: shared ---------- */
  function chipsHTML(keys, active, attr, nameFn) {
    return keys.map(function (k) {
      var on = active.has(k);
      return '<button type="button" class="bat2-chip' + (on ? " is-on" : "") + '" ' + attr + '="' + esc(k) + '" aria-pressed="' + on + '">' + esc(nameFn(k)) + "</button>";
    }).join("");
  }
  function labelGroupsHTML(active, attr) {
    var g = DATA.labels.groups;
    return Object.keys(g).map(function (key) {
      return '<div class="bat2-chipgroup"><span class="bat2-chipgroup__title">' + esc(t(GROUP_TITLES[key].de, GROUP_TITLES[key].en)) +
        '</span><div class="bat2-chiprow">' + chipsHTML(g[key], active, attr, labelName) + "</div></div>";
    }).join("");
  }
  function stopLabelsHTML(p) {
    return p.labels.map(function (l) { return '<span class="bat2-tag">' + esc(labelName(l)) + "</span>"; }).join("");
  }

  function renderTabs() {
    $all("[data-view]").forEach(function (b) {
      var on = b.getAttribute("data-view") === state.view;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on);
    });
    $all(".bat2-view").forEach(function (v) { v.hidden = v.id !== "bat2-view-" + state.view; });
    var badge = $("#bat2-pin-count");
    if (badge) { badge.textContent = state.tour.pins.size; badge.hidden = !state.tour.pins.size; }
  }

  /* ---------- Gesamtliste ---------- */
  function renderListFilters() {
    var s = state.list;
    $("#bat2-list-labels").innerHTML = labelGroupsHTML(s.labels, "data-list-label");
    $("#bat2-list-regions").innerHTML = chipsHTML(Object.keys(DATA.regions), s.regions, "data-list-region", regionName);
  }
  function cardHTML(p) {
    var pinned = state.tour.pins.has(p.id);
    return '<article class="bat2-card" data-open="' + esc(p.id) + '" tabindex="0" role="button" aria-label="' + esc(nameOf(p)) + '">' +
      '<div class="bat2-card__img">' + imgTag(p.photos[0], nameOf(p), "") +
      '<div class="bat2-card__tags">' + stopLabelsHTML(p) + "</div>" +
      (pinned ? '<span class="bat2-card__pin" title="' + esc(t("Gemerkt", "Saved")) + '">★</span>' : "") + "</div>" +
      '<div class="bat2-card__body"><p class="bat2-card__meta">' + esc(p.meta) + "</p>" +
      '<h3 class="bat2-card__name">' + esc(nameOf(p)) + "</h3>" +
      '<p class="bat2-card__teaser">' + esc(field(p, "teaser")) + "</p>" +
      '<p class="bat2-card__foot">' + esc(regionName(p.region)) + " · " + esc(fmtMin(p.dur)) + "</p></div></article>";
  }
  function renderList() {
    var res = listPlaces();
    $("#bat2-list-count").textContent = res.length + " " + t(res.length === 1 ? "Projekt" : "Projekte", res.length === 1 ? "project" : "projects");
    var html = "";
    if (state.list.sort === "region") {
      var cur = null;
      res.forEach(function (p) {
        if (p.region !== cur) {
          if (cur !== null) html += "</div></section>";
          cur = p.region;
          var n = res.filter(function (x) { return x.region === cur; }).length;
          html += '<section class="bat2-group"><h2 class="bat2-group__title">' + esc(regionName(cur)) + ' <span>' + n + "</span></h2><div class=\"bat2-grid\">";
        }
        html += cardHTML(p);
      });
      if (cur !== null) html += "</div></section>";
    } else {
      html = '<div class="bat2-grid">' + res.map(cardHTML).join("") + "</div>";
    }
    if (!res.length) html = '<p class="bat2-empty">' + esc(t("Keine Projekte für diese Auswahl.", "No projects for this selection.")) + "</p>";
    $("#bat2-list").innerHTML = html;
    var reset = $("#bat2-list-reset");
    reset.hidden = !(state.list.labels.size || state.list.regions.size || state.list.q);
  }

  /* ---------- Modal ---------- */
  var modalId = null;
  function openModal(id) {
    var p = byId(id);
    if (!p) return;
    modalId = id;
    var pinned = state.tour.pins.has(id);
    var photos = p.photos.length ? p.photos : [null];
    var gal = '<div class="bat2-gal" data-gal>' +
      '<div class="bat2-gal__track">' + photos.map(function (src, i) {
        return '<figure class="bat2-gal__slide">' + imgTag(src, nameOf(p) + " " + (i + 1), "") + "</figure>";
      }).join("") + "</div>" +
      (photos.length > 1 ? '<button type="button" class="bat2-gal__nav bat2-gal__nav--prev" data-gal-prev aria-label="' + esc(t("Vorheriges Foto", "Previous photo")) + '">‹</button><button type="button" class="bat2-gal__nav bat2-gal__nav--next" data-gal-next aria-label="' + esc(t("Nächstes Foto", "Next photo")) + '">›</button><div class="bat2-gal__count"><span data-gal-i>1</span> / ' + photos.length + "</div>" : "") +
      "</div>";
    var story = field(p, "story");
    var mapsUrl = "https://www.google.com/maps/search/?api=1&query=" + p.lat + "," + p.lng;
    $("#bat2-modal-content").innerHTML = gal +
      '<div class="bat2-modal__text">' +
      '<div class="bat2-modal__tags">' + stopLabelsHTML(p) + "</div>" +
      '<p class="bat2-modal__meta">' + esc(p.meta) + "</p>" +
      '<h2 class="bat2-modal__title" id="bat2-modal-title">' + esc(nameOf(p)) + "</h2>" +
      '<p class="bat2-modal__lead">' + esc(field(p, "teaser")) + "</p>" +
      '<p class="bat2-modal__body">' + esc(field(p, "body")) + "</p>" +
      (story ? '<div class="bat2-modal__story">' + esc(story) + "</div>" : "") +
      '<dl class="bat2-modal__facts"><div><dt>' + esc(t("Zugang", "Access")) + "</dt><dd>" + esc(field(p, "access")) + "</dd></div>" +
      "<div><dt>" + esc(t("Region", "Area")) + "</dt><dd>" + esc(regionName(p.region)) + "</dd></div>" +
      "<div><dt>" + esc(t("Zeit vor Ort", "Time on site")) + "</dt><dd>" + esc(t("ca. ", "approx. ") + fmtMin(p.dur)) + "</dd></div></dl>" +
      '<div class="bat2-modal__actions">' +
      (state.view === "tour" && plan && plan.days.length ? "" : '<button type="button" class="bat2-btn' + (pinned ? " is-on" : "") + '" data-pin="' + esc(p.id) + '">' + (pinned ? "★ " + esc(t("Gemerkt für die Tour", "Saved for the tour")) : "☆ " + esc(t("Für die Tour merken", "Save for the tour"))) + "</button>") +
      '<a class="bat2-btn bat2-btn--ghost" href="' + mapsUrl + '" target="_blank" rel="noopener">' + esc(t("In Google Maps öffnen", "Open in Google Maps")) + " ↗</a></div>" +
      modalDayHTML(p) +
      (typeof window.BAT2.modalExtra === "function" ? window.BAT2.modalExtra(p) : "") +
      (p.credit ? '<p class="bat2-modal__credit">' + esc(t("Foto: ", "Photo: ")) + (p.creditUrl ? '<a href="' + esc(p.creditUrl) + '" target="_blank" rel="noopener">' + esc(p.credit) + "</a>" : esc(p.credit)) + "</p>" : "") +
      "</div>";
    var m = $("#bat2-modal");
    m.hidden = false;
    document.documentElement.classList.add("bat2-noscroll");
    $(".bat2-modal__close", m).focus();
    wireGallery($("[data-gal]", m));
  }
  function modalDayHTML(p) {
    if (state.view !== "tour" || !plan || !plan.days.length) return "";
    var inDay = plan.used ? plan.used[p.id] : null;
    var html = '<div class="bat2-modal__days"><span class="bat2-chipgroup__title">' + esc(inDay != null ? t("Eingeplant in " + dayLabel(inDay) + ". Verschieben:", "Planned on " + dayLabel(inDay) + ". Move:") : t("In die Tour aufnehmen:", "Add to the tour:")) + '</span><div class="bat2-chiprow">';
    plan.days.forEach(function (d, i) {
      html += '<button type="button" class="bat2-chip' + (inDay === i ? " is-on" : "") + '" data-add="' + esc(p.id) + '" data-target="' + i + '"' + (inDay === i ? " disabled" : "") + ">" + esc(dayLabel(i)) + "</button>";
    });
    if (plan.days.length < 7) html += '<button type="button" class="bat2-chip" data-add="' + esc(p.id) + '" data-target="new">' + esc(t("+ neuer Tag", "+ new day")) + "</button>";
    return html + "</div></div>";
  }
  function closeModal() {
    var m = $("#bat2-modal");
    if (m.hidden) return;
    m.hidden = true;
    modalId = null;
    document.documentElement.classList.remove("bat2-noscroll");
  }
  function wireGallery(root) {
    if (!root) return;
    var track = $(".bat2-gal__track", root);
    var n = track.children.length, i = 0;
    function go(k) {
      i = (k + n) % n;
      track.scrollTo({ left: track.clientWidth * i, behavior: "smooth" });
      var c = $("[data-gal-i]", root); if (c) c.textContent = i + 1;
    }
    var prev = $("[data-gal-prev]", root), next = $("[data-gal-next]", root);
    if (prev) prev.onclick = function () { go(i - 1); };
    if (next) next.onclick = function () { go(i + 1); };
    track.addEventListener("scroll", function () {
      var k = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (k !== i) { i = k; var c = $("[data-gal-i]", root); if (c) c.textContent = i + 1; }
    }, { passive: true });
  }

  /* ---------- Tour bauen ---------- */
  function renderTourControls() {
    var T = state.tour;
    $all("[data-mode]").forEach(function (b) {
      var on = b.getAttribute("data-mode") === T.mode;
      b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on);
    });
    $("#bat2-tour-regions-wrap").hidden = T.mode !== "region";
    $("#bat2-tour-regions").innerHTML = chipsHTML(Object.keys(DATA.regions), T.regions, "data-tour-region", regionName);
    $("#bat2-tour-labels").innerHTML = labelGroupsHTML(T.labels, "data-tour-label");
    $("#bat2-days-val").textContent = T.manual ? T.manual.length : T.days;
    $("#bat2-start").value = T.start;
    ["breakfast", "lunch", "dinner"].forEach(function (k) {
      var el = $('[data-pause="' + k + '"]');
      el.classList.toggle("is-on", !!T.pauses[k]); el.setAttribute("aria-pressed", !!T.pauses[k]);
    });
    var pins = Array.from(T.pins).map(byId).filter(Boolean);
    $("#bat2-pins-wrap").hidden = !pins.length;
    $("#bat2-pins").innerHTML = pins.map(function (p) {
      return '<span class="bat2-pinchip">' + esc(nameOf(p)) + '<button type="button" data-unpin="' + esc(p.id) + '" aria-label="' + esc(t("Entfernen", "Remove")) + '">×</button></span>';
    }).join("");
    var ex = Array.from(T.excluded).map(byId).filter(Boolean);
    $("#bat2-excl-wrap").hidden = !ex.length;
    $("#bat2-excl").innerHTML = ex.map(function (p) {
      return '<span class="bat2-pinchip bat2-pinchip--muted">' + esc(nameOf(p)) + '<button type="button" data-unexclude="' + esc(p.id) + '" aria-label="' + esc(t("Wieder aufnehmen", "Include again")) + '">↺</button></span>';
    }).join("");
  }

  function recompute() {
    travelCache = {};
    plan = makePlan();
    if (state.tour.activeDay >= plan.days.length) state.tour.activeDay = 0;
    renderPlan();
    renderMap();
    encodeState();
  }

  function travelLabel(tr) {
    return (tr.mode === "walk" ? t("zu Fuß", "on foot") : t("ÖPNV", "public transport")) + " · " + fmtMin(tr.min) + " · " + tr.km.toFixed(1).replace(".", lang === "en" ? "." : ",") + " km";
  }
  function gmapsDayUrl(day) {
    var pts = day.route.map(function (p) { return p.lat + "," + p.lng; });
    return "https://www.google.com/maps/dir/" + pts.join("/") + "/";
  }

  function dayLabel(i) { return t("Tag ", "Day ") + (i + 1); }
  function renderPlan() {
    var T = state.tour;
    var box = $("#bat2-plan");
    var cand = plan.candidates.length;
    var planned = plan.days.reduce(function (s, d) { return s + d.route.length; }, 0);
    var sum;
    if (plan.manual) {
      sum = "<strong>" + esc(t("Eigene Planung", "Your own plan")) + ":</strong> " + planned + " " + esc(t("Orte in", "places in")) + " " + plan.days.length + " " + esc(t(plan.days.length === 1 ? "Tag" : "Tagen", plan.days.length === 1 ? "day" : "days")) +
        ' <button type="button" class="bat2-mini" data-replan>↺ ' + esc(t("Neu vorschlagen", "Suggest again")) + "</button>" +
        '<span class="bat2-summary__hint">' + esc(t("Filter ändern jetzt nur die Vorschläge unten. Neu vorschlagen verwirft deine Änderungen.", "Filters now only change the suggestions below. Suggest again discards your changes.")) + "</span>";
    } else if (cand) {
      sum = "<strong>" + planned + "</strong> " + esc(t("von", "of")) + " " + cand + " " + esc(t("passenden Projekten in", "matching projects in")) + " <strong>" + plan.days.length + "</strong> " + esc(t(plan.days.length === 1 ? "Tag" : "Tagen", plan.days.length === 1 ? "day" : "days")) +
        '<span class="bat2-summary__hint">' + esc(t("Vorschlag. Orte verschieben, sortieren, entfernen oder unten hinzufügen: dann wird es deine eigene Planung.", "Suggestion. Move, reorder, remove or add places below: it then becomes your own plan.")) + "</span>";
    } else {
      sum = esc(t("Keine Projekte für diese Auswahl. Themen oder Regionen erweitern.", "No projects for this selection. Widen themes or areas."));
    }
    $("#bat2-summary").innerHTML = sum;
    if (!plan.days.length) { box.innerHTML = ""; return; }
    var nDays = plan.days.length;
    var tabs = '<div class="bat2-daytabs" role="tablist">' + plan.days.map(function (d, i) {
      return '<button type="button" role="tab" class="bat2-daytab' + (i === T.activeDay ? " is-active" : "") + (d.net > CAP + 10 ? " is-over" : "") + '" data-day="' + i + '" aria-selected="' + (i === T.activeDay) + '" style="--day:' + d.color + '">' +
        '<span class="bat2-daytab__n">' + esc(dayLabel(i)) + "</span>" +
        '<span class="bat2-daytab__r">' + esc(d.region ? regionName(d.region) : t("noch leer", "still empty")) + "</span>" +
        '<span class="bat2-daytab__m">' + d.route.length + " " + esc(t("Orte", "stops")) + " · " + esc(fmtMin(d.net)) + "</span></button>";
    }).join("") + (nDays < 7 ? '<button type="button" class="bat2-daytab bat2-daytab--add" data-addday>+ ' + esc(t("Tag", "Day")) + "</button>" : "") + "</div>";
    var d = plan.days[T.activeDay];
    var over = d.net > CAP + 10;
    var tl = '<div class="bat2-daysum' + (over ? " is-over" : "") + '" style="--day:' + d.color + '">' +
      "<div><strong>" + esc(fmtMin(d.net)) + "</strong> " + esc(t("netto", "net")) + " <span>(" + esc(t("Besichtigung", "visits")) + " " + esc(fmtMin(d.visit)) + " · " + esc(t("Wege", "transfers")) + " " + esc(fmtMin(d.travel)) + ")</span>" +
      (over ? ' <em class="bat2-over">' + esc(t("länger als 6 h", "longer than 6 h")) + "</em>" : "") + "</div>" +
      (d.route.length ? "<div>" + clock(d.start) + "–" + clock(d.end) + " " + esc(t("mit Pausen", "incl. breaks")) + "</div>" : "") +
      dayOptsHTML(d) +
      '<div class="bat2-daysum__actions">' +
      (d.route.length > 2 ? '<button type="button" class="bat2-mini" data-optimize="' + T.activeDay + '">⇅ ' + esc(t("Reihenfolge optimieren", "Optimise order")) + "</button>" : "") +
      (d.route.length ? '<a class="bat2-link" href="' + gmapsDayUrl(d) + '" target="_blank" rel="noopener">' + esc(t("Route in Google Maps", "Route in Google Maps")) + " ↗</a>" : "") +
      (nDays > 1 ? '<button type="button" class="bat2-mini bat2-mini--muted" data-delday="' + T.activeDay + '">' + esc(t("Tag löschen", "Delete day")) + "</button>" : "") +
      "</div></div>";
    if (!d.route.length) {
      tl += '<p class="bat2-empty bat2-empty--day">' + esc(t("Dieser Tag ist noch leer. Füge unten Orte hinzu oder tippe auf einen grauen Punkt in der Karte.", "This day is still empty. Add places below or tap a grey dot on the map.")) + "</p>";
    }
    var dayOpts = function (cur) {
      var o = "";
      for (var k = 0; k < nDays; k++) o += '<option value="' + k + '"' + (k === cur ? " selected" : "") + ">" + esc(dayLabel(k)) + "</option>";
      if (nDays < 7) o += '<option value="new">' + esc(t("+ neuer Tag", "+ new day")) + "</option>";
      o += '<option value="out">' + esc(t("aus dem Plan nehmen", "remove from plan")) + "</option>";
      return o;
    };
    tl += '<ol class="bat2-timeline" style="--day:' + d.color + '">' + d.items.map(function (it) {
      if (it.kind === "travel") return '<li class="bat2-tl bat2-tl--travel"><span class="bat2-tl__time"></span><span class="bat2-tl__line">' + (it.tr.mode === "walk" ? "🚶 " : "🚆 ") + esc(travelLabel(it.tr)) + "</span></li>";
      if (it.kind === "meal") {
        var m = MEAL[it.meal];
        var pl = it.place;
        return '<li class="bat2-tl bat2-tl--meal"><span class="bat2-tl__time">' + clock(it.start) + '</span><div class="bat2-tl__card"><p class="bat2-tl__kicker">' + esc(t(m.de, m.en)) + " · " + m.min + " min</p>" +
          (pl ? "<h4>" + (pl.url ? '<a href="' + esc(pl.url) + '" target="_blank" rel="noopener">' + esc(pl.name) + " ↗</a>" : esc(pl.name)) + "</h4><p>" + esc(lang === "en" ? pl.bodyEn : pl.bodyDe) + "</p>" :
            "<h4>" + esc(t(it.meal === "breakfast" ? "Kaffee in der Nähe" : it.meal === "lunch" ? "Pause in der Nähe" : "Abendessen in der Nähe", it.meal === "breakfast" ? "Coffee nearby" : it.meal === "lunch" ? "Break nearby" : "Dinner nearby")) + "</h4><p>" + esc(t("Hier haben wir noch keine Empfehlung mit Architekturbezug.", "No recommendation with an architectural link here yet.")) + "</p>") +
          "</div></li>";
      }
      var p = it.place;
      var pinned = T.pins.has(p.id);
      var first = it.n === 1, last = it.n === d.route.length;
      return '<li class="bat2-tl bat2-tl--stop" data-stop="' + esc(p.id) + '"><span class="bat2-tl__time">' + clock(it.start) + '</span><div class="bat2-tl__card bat2-tl__card--stop">' +
        '<span class="bat2-tl__num">' + it.n + "</span>" +
        '<button type="button" class="bat2-tl__thumb" data-open="' + esc(p.id) + '" aria-label="' + esc(nameOf(p)) + '">' + imgTag(p.photos[0], nameOf(p), "") + "</button>" +
        '<div class="bat2-tl__txt"><p class="bat2-tl__kicker">' + esc(p.meta) + " · " + esc(fmtMin(p.dur)) + (pinned ? " · ★" : "") + "</p>" +
        '<h4><button type="button" class="bat2-linkbtn" data-open="' + esc(p.id) + '">' + esc(nameOf(p)) + "</button></h4>" +
        "<p>" + esc(field(p, "teaser")) + "</p>" +
        '<div class="bat2-tl__ctrl">' +
        '<button type="button" class="bat2-drag" data-drag="' + esc(p.id) + '" aria-label="' + esc(t("Ziehen zum Verschieben, auch auf einen anderen Tag", "Drag to move, also onto another day")) + '" title="' + esc(t("Ziehen: Reihenfolge ändern oder auf einen Tages-Tab ziehen", "Drag: reorder or drop onto a day tab")) + '"><span aria-hidden="true">⠿</span> ' + esc(t("ziehen", "drag")) + "</button>" +
        (first ? "" : '<button type="button" class="bat2-ic bat2-ic--kb" data-step="' + esc(p.id) + '" data-dir="-1" aria-label="' + esc(t("früher", "earlier")) + '">↑</button>') +
        (last ? "" : '<button type="button" class="bat2-ic bat2-ic--kb" data-step="' + esc(p.id) + '" data-dir="1" aria-label="' + esc(t("später", "later")) + '">↓</button>') +
        '<label class="bat2-move"><span class="bat2-vh">' + esc(t("Tag wählen", "Choose day")) + '</span><select data-move="' + esc(p.id) + '">' + dayOpts(T.activeDay) + "</select></label>" +
        "</div></div>" +
        '<button type="button" class="bat2-tl__x" data-remove="' + esc(p.id) + '" title="' + esc(t("Aus dem Plan nehmen", "Remove from plan")) + '" aria-label="' + esc(t("Aus dem Plan nehmen", "Remove from plan")) + '">×</button>' +
        "</div></li>";
    }).join("") + "</ol>";
    var add = '<section class="bat2-add" style="--day:' + d.color + '">' +
      '<h3 class="bat2-add__title">' + esc(t("Orte zu " + dayLabel(T.activeDay) + " hinzufügen", "Add places to " + dayLabel(T.activeDay))) + "</h3>" +
      '<div class="bat2-add__bar"><input id="bat2-add-q" type="search" autocomplete="off" value="' + esc(T.addQuery) + '" placeholder="' + esc(t("Name, Architekt, Ort", "Name, architect, place")) + '">' +
      '<button type="button" class="bat2-chip' + (T.addAll ? " is-on" : "") + '" data-addall aria-pressed="' + T.addAll + '">' + esc(t("auch außerhalb der Filter", "beyond filters too")) + "</button></div>" +
      '<p class="bat2-add__hint">' + esc(d.route.length ? t("Sortiert nach Entfernung zur Route von " + dayLabel(T.activeDay) + ".", "Sorted by distance to the route of " + dayLabel(T.activeDay) + ".") : t("Sortiert nach Bedeutung.", "Sorted by significance.")) + "</p>" +
      '<ul class="bat2-addlist" id="bat2-addlist">' + addListHTML() + "</ul></section>";
    box.innerHTML = tabs + tl + add;
  }

  function addListHTML() {
    var T = state.tour;
    var d = plan.days[T.activeDay];
    var used = plan.used || {};
    var pool = (T.addAll ? DATA.places : plan.candidates).filter(function (p) { return used[p.id] == null; });
    var q = T.addQuery.trim().toLowerCase();
    if (q) pool = pool.filter(function (p) { return (p.nameDe + " " + p.nameEn + " " + p.meta + " " + regionName(p.region)).toLowerCase().indexOf(q) >= 0; });
    var dist = function (p) { return d && d.route.length ? Math.min.apply(null, d.route.map(function (r) { return km(r, p); })) : null; };
    pool = pool.map(function (p) { return { p: p, d: dist(p) }; });
    pool.sort(function (a, b) { return a.d != null ? a.d - b.d : score(b.p) - score(a.p); });
    if (!pool.length) return '<li class="bat2-addlist__empty">' + esc(t("Keine weiteren Orte. Filter erweitern oder 'auch außerhalb der Filter' wählen.", "No more places. Widen filters or choose 'beyond filters too'.")) + "</li>";
    var html = pool.slice(0, T.addLimit).map(function (x) {
      var p = x.p;
      return '<li class="bat2-addlist__item">' +
        '<article class="bat2-card bat2-card--row" data-open="' + esc(p.id) + '" tabindex="0" role="button" aria-label="' + esc(nameOf(p)) + '">' +
        '<div class="bat2-card__img">' + imgTag(p.photos[0], nameOf(p), "") + '<div class="bat2-card__tags">' + stopLabelsHTML(p) + "</div></div>" +
        '<div class="bat2-card__body"><p class="bat2-card__meta">' + esc(p.meta) + "</p>" +
        '<h3 class="bat2-card__name">' + esc(nameOf(p)) + "</h3>" +
        '<p class="bat2-card__teaser">' + esc(field(p, "teaser")) + "</p>" +
        '<p class="bat2-card__foot">' + esc(regionName(p.region)) + (x.d != null ? " · " + x.d.toFixed(1).replace(".", lang === "en" ? "." : ",") + " km" : "") + " · " + esc(fmtMin(p.dur)) + "</p></div></article>" +
        '<button type="button" class="bat2-addbtn" data-add="' + esc(p.id) + '" data-target="' + T.activeDay + '" aria-label="' + esc(t("Zu " + dayLabel(T.activeDay) + " hinzufügen", "Add to " + dayLabel(T.activeDay))) + '">+</button></li>';
    }).join("");
    if (pool.length > T.addLimit) html += '<li><button type="button" class="bat2-linkbtn" data-addmore>' + esc(t("Weitere " + (pool.length - T.addLimit) + " anzeigen", "Show " + (pool.length - T.addLimit) + " more")) + "</button></li>";
    return html;
  }

  var STARTS = ["07:30", "08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "13:00", "14:00"];
  function dayOptsHTML(d) {
    var o = d.opts, i = d.idx;
    var sel = '<select data-daystart="' + i + '" aria-label="' + esc(t("Start dieses Tages", "Start of this day")) + '">' + STARTS.map(function (v) { return "<option" + (v === o.start ? " selected" : "") + ">" + v + "</option>"; }).join("") + "</select>";
    var chips = ["breakfast", "lunch", "dinner"].map(function (k) {
      var lbl = { breakfast: t("Morgens", "Morning"), lunch: t("Mittags", "Lunch"), dinner: t("Abends", "Dinner") }[k];
      return '<button type="button" class="bat2-chip bat2-chip--sm' + (o.pauses[k] ? " is-on" : "") + '" data-daypause="' + k + '" data-dayidx="' + i + '" aria-pressed="' + !!o.pauses[k] + '">' + esc(lbl) + "</button>";
    }).join("");
    return '<div class="bat2-dayopts"><span class="bat2-dayopts__t">' + esc(t("Dieser Tag", "This day")) + "</span>" + sel + chips +
      (o.own ? '<button type="button" class="bat2-mini bat2-mini--muted" data-dayreset="' + i + '">' + esc(t("wie alle Tage", "same as all days")) + "</button>" : "") + "</div>";
  }
  function setDayOpt(i, fn) {
    var T = state.tour;
    var cur = optsFor(i);
    var o = { start: cur.start, pauses: { breakfast: cur.pauses.breakfast, lunch: cur.pauses.lunch, dinner: cur.pauses.dinner } };
    fn(o);
    T.dayOpts[i] = o;
    recompute();
  }

  /* ---------- drag and drop ---------- */
  var drag = null;
  function clearDropMarks() { $all(".is-drop, .drop-before, .drop-after").forEach(function (el) { el.classList.remove("is-drop", "drop-before", "drop-after"); }); }
  function onDragStart(e) {
    var h = e.target.closest && e.target.closest("[data-drag]");
    if (!h) return;
    e.preventDefault();
    var li = h.closest(".bat2-tl--stop");
    var r = li.getBoundingClientRect();
    var ghost = li.cloneNode(true);
    ghost.className += " bat2-ghost";
    ghost.style.width = r.width + "px";
    ghost.style.left = r.left + "px";
    ghost.style.top = r.top + "px";
    document.body.appendChild(ghost);
    li.classList.add("is-dragging");
    drag = { id: h.getAttribute("data-drag"), li: li, ghost: ghost, dy: e.clientY - r.top, target: null };
    try { h.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onDragMove(e) {
    if (!drag) return;
    e.preventDefault();
    drag.ghost.style.top = (e.clientY - drag.dy) + "px";
    clearDropMarks();
    drag.target = null;
    drag.ghost.style.display = "none";
    var el = document.elementFromPoint(e.clientX, e.clientY);
    drag.ghost.style.display = "";
    if (el) {
      var tab = el.closest(".bat2-daytab[data-day]");
      var stop = el.closest(".bat2-tl--stop");
      if (tab) { tab.classList.add("is-drop"); drag.target = { day: +tab.getAttribute("data-day") }; }
      else if (stop && stop !== drag.li) {
        var r = stop.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
        stop.classList.add(before ? "drop-before" : "drop-after");
        drag.target = { stop: stop.getAttribute("data-stop"), before: before };
      }
    }
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
  }
  function onDragEnd() {
    if (!drag) return;
    var d = drag; drag = null;
    clearDropMarks();
    d.ghost.remove();
    d.li.classList.remove("is-dragging");
    if (!d.target) return;
    ensureManual();
    if (d.target.day != null) { addToDay(d.id, d.target.day, true); editDone(); return; }
    if (d.target.stop === d.id) return;
    removeFromPlan(d.id);
    var l = locate(d.target.stop);
    if (!l) return;
    state.tour.manual[l.day].splice(l.pos + (d.target.before ? 0 : 1), 0, d.id);
    editDone();
  }

  /* ---------- manual editing ---------- */
  function ensureManual() {
    var T = state.tour;
    if (T.manual) return;
    T.manual = plan.days.map(function (d) { return d.route.map(function (p) { return p.id; }); });
    if (!T.manual.length) T.manual.push([]);
  }
  function locate(id) {
    var M = state.tour.manual;
    for (var i = 0; i < M.length; i++) { var k = M[i].indexOf(id); if (k >= 0) return { day: i, pos: k }; }
    return null;
  }
  function removeFromPlan(id) { var l = locate(id); if (l) state.tour.manual[l.day].splice(l.pos, 1); }
  function addToDay(id, di, stay) {
    ensureManual();
    var T = state.tour;
    removeFromPlan(id);
    T.excluded.delete(id);
    if (di === "new" || di >= T.manual.length) { if (T.manual.length >= 7) return; T.manual.push([]); di = T.manual.length - 1; }
    var route = T.manual[di].map(byId).filter(Boolean);
    var ins = bestInsertion(route, byId(id));
    T.manual[di].splice(ins.pos, 0, id);
    T.days = T.manual.length;
    if (!stay) T.activeDay = di;
  }
  function editDone() {
    state.tour.days = state.tour.manual ? state.tour.manual.length : state.tour.days;
    renderTourControls();
    recompute();
    if (modalId) openModal(modalId);
  }

  /* ---------- Map ---------- */
  function initMap() {
    if (map || typeof L === "undefined") return;
    map = L.map("bat2-map", { scrollWheelZoom: false, zoomControl: true, tap: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      className: "bat2-tiles",
    }).addTo(map);
    mapLayers = L.layerGroup().addTo(map);
    map.setView([52.515, 13.39], 11);
    map.on("focus", function () { map.scrollWheelZoom.enable(); });
    map.on("blur", function () { map.scrollWheelZoom.disable(); });
  }
  function numIcon(n, color) {
    return L.divIcon({ className: "bat2-pin", html: '<span style="background:' + color + '">' + n + "</span>", iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12] });
  }
  function renderMap() {
    if (state.view !== "tour") return;
    initMap();
    if (!map) return;
    setTimeout(function () { map.invalidateSize(); }, 60);
    mapLayers.clearLayers();
    var bounds = [];
    var inPlan = {};
    plan.days.forEach(function (d) { d.route.forEach(function (p) { inPlan[p.id] = d.idx; }); });
    plan.candidates.forEach(function (p) {
      if (inPlan[p.id] != null) return;
      L.circleMarker([p.lat, p.lng], { radius: 4, color: "#fff", weight: 1, fillColor: "#8a8a8a", fillOpacity: 0.9 })
        .bindTooltip(nameOf(p), { direction: "top" })
        .on("click", function () { openModal(p.id); })
        .addTo(mapLayers);
    });
    plan.days.forEach(function (d, i) {
      var active = i === state.tour.activeDay;
      var latlngs = d.route.map(function (p) { return [p.lat, p.lng]; });
      L.polyline(latlngs, { color: d.color, weight: active ? 4 : 2, opacity: active ? 0.9 : 0.35, dashArray: active ? null : "4 6" }).addTo(mapLayers);
      d.route.forEach(function (p, k) {
        var mk = active ? L.marker([p.lat, p.lng], { icon: numIcon(k + 1, d.color), zIndexOffset: 1000 }) :
          L.circleMarker([p.lat, p.lng], { radius: 5, color: "#fff", weight: 1.5, fillColor: d.color, fillOpacity: 0.85 });
        mk.bindTooltip((active ? k + 1 + ". " : t("Tag ", "Day ") + (i + 1) + " · ") + nameOf(p), { direction: "top" })
          .on("click", function () { if (active) openModal(p.id); else { state.tour.activeDay = i; renderPlan(); renderMap(); encodeState(); } })
          .addTo(mapLayers);
        if (active) bounds.push([p.lat, p.lng]);
      });
      if (active) d.items.forEach(function (it) {
        if (it.kind !== "meal" || !it.place) return;
        L.marker([it.place.lat, it.place.lng], { icon: L.divIcon({ className: "bat2-dpin", html: "<span>⌂</span>", iconSize: [20, 20], iconAnchor: [10, 10] }) })
          .bindTooltip(t(MEAL[it.meal].de, MEAL[it.meal].en) + ": " + it.place.name, { direction: "top" })
          .addTo(mapLayers);
        bounds.push([it.place.lat, it.place.lng]);
      });
    });
    if (bounds.length) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
    else map.setView([52.515, 13.39], 11);
  }

  /* ---------- events ---------- */
  var recomputeTimer = null;
  function scheduleRecompute() { clearTimeout(recomputeTimer); recomputeTimer = setTimeout(recompute, 60); }
  function togglePin(id) {
    var T = state.tour;
    if (T.pins.has(id)) T.pins.delete(id); else { T.pins.add(id); T.excluded.delete(id); }
    renderTabs();
    if (modalId === id) openModal(id);
    if (state.view === "liste") renderList();
    renderTourControls();
    scheduleRecompute();
  }

  function onClick(e) {
    var el;
    if ((el = e.target.closest("[data-view]"))) {
      state.view = el.getAttribute("data-view");
      renderTabs();
      if (state.view === "tour") { renderTourControls(); recompute(); } else if (state.view === "liste") { renderList(); encodeState(); } else { encodeState(); }
      document.dispatchEvent(new CustomEvent("bat2-view", { detail: { view: state.view } }));
      var top = $(".bat2-menu"); if (top && window.scrollY > top.offsetTop) window.scrollTo({ top: top.offsetTop - 40, behavior: "smooth" });
      return;
    }
    if ((el = e.target.closest("[data-open]"))) { openModal(el.getAttribute("data-open")); return; }
    if ((el = e.target.closest("[data-close]"))) { closeModal(); return; }
    if ((el = e.target.closest("[data-pin]"))) { togglePin(el.getAttribute("data-pin")); return; }
    if ((el = e.target.closest("[data-unpin]"))) { togglePin(el.getAttribute("data-unpin")); return; }
    if ((el = e.target.closest("[data-sort]"))) {
      state.list.sort = el.getAttribute("data-sort");
      $all("[data-sort]").forEach(function (b) { var on = b === el; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on); });
      renderList();
      var list = $("#bat2-list"), menu = $(".bat2-menu");
      var y = list.getBoundingClientRect().top + window.scrollY - (menu ? menu.getBoundingClientRect().bottom : 0) - 12;
      if (y < window.scrollY) window.scrollTo({ top: y, behavior: "smooth" });
      return;
    }
    if ((el = e.target.closest("[data-list-label]"))) { toggleSet(state.list.labels, el.getAttribute("data-list-label")); renderListFilters(); renderList(); return; }
    if ((el = e.target.closest("[data-list-region]"))) { toggleSet(state.list.regions, el.getAttribute("data-list-region")); renderListFilters(); renderList(); return; }
    if ((el = e.target.closest("#bat2-list-reset"))) { state.list.labels.clear(); state.list.regions.clear(); state.list.q = ""; $("#bat2-q").value = ""; renderListFilters(); renderList(); return; }
    if ((el = e.target.closest("[data-mode]"))) { state.tour.mode = el.getAttribute("data-mode"); renderTourControls(); scheduleRecompute(); return; }
    if ((el = e.target.closest("[data-tour-label]"))) { toggleSet(state.tour.labels, el.getAttribute("data-tour-label")); renderTourControls(); scheduleRecompute(); return; }
    if ((el = e.target.closest("[data-tour-region]"))) { toggleSet(state.tour.regions, el.getAttribute("data-tour-region")); renderTourControls(); scheduleRecompute(); return; }
    if ((el = e.target.closest("[data-days]"))) {
      var T2 = state.tour, dd2 = +el.getAttribute("data-days");
      if (T2.manual) {
        if (dd2 > 0 && T2.manual.length < 7) T2.manual.push([]);
        if (dd2 < 0 && T2.manual.length > 1) T2.manual.pop();
        if (T2.activeDay >= T2.manual.length) T2.activeDay = T2.manual.length - 1;
        editDone(); return;
      }
      T2.days = Math.min(7, Math.max(1, T2.days + dd2)); renderTourControls(); scheduleRecompute(); return;
    }
    if ((el = e.target.closest("[data-pause]"))) { var k = el.getAttribute("data-pause"); state.tour.pauses[k] = !state.tour.pauses[k]; renderTourControls(); scheduleRecompute(); return; }
    if ((el = e.target.closest("[data-day]"))) { state.tour.activeDay = +el.getAttribute("data-day"); renderPlan(); renderMap(); encodeState(); return; }
    if ((el = e.target.closest("[data-add]"))) {
      var tg = el.getAttribute("data-target");
      addToDay(el.getAttribute("data-add"), tg === "new" ? "new" : +tg);
      editDone(); return;
    }
    if ((el = e.target.closest("[data-remove]"))) { ensureManual(); removeFromPlan(el.getAttribute("data-remove")); editDone(); return; }
    if ((el = e.target.closest("[data-step]"))) {
      ensureManual();
      var l = locate(el.getAttribute("data-step")), dir = +el.getAttribute("data-dir");
      if (l) { var arr = state.tour.manual[l.day], j = l.pos + dir; if (j >= 0 && j < arr.length) { var tmp = arr[j]; arr[j] = arr[l.pos]; arr[l.pos] = tmp; } }
      editDone(); return;
    }
    if ((el = e.target.closest("[data-optimize]"))) {
      ensureManual();
      var di = +el.getAttribute("data-optimize"), r = [];
      state.tour.manual[di].map(byId).forEach(function (p) { var ins = bestInsertion(r, p); r.splice(ins.pos, 0, p); });
      state.tour.manual[di] = twoOpt(r).map(function (p) { return p.id; });
      editDone(); return;
    }
    if ((el = e.target.closest("[data-addday]"))) { ensureManual(); if (state.tour.manual.length < 7) { state.tour.manual.push([]); state.tour.activeDay = state.tour.manual.length - 1; } editDone(); return; }
    if ((el = e.target.closest("[data-delday]"))) {
      ensureManual();
      var dd = +el.getAttribute("data-delday");
      if (state.tour.manual.length > 1) { state.tour.manual.splice(dd, 1); state.tour.dayOpts.splice(dd, 1); state.tour.activeDay = Math.max(0, dd - 1); }
      editDone(); return;
    }
    if ((el = e.target.closest("[data-daypause]"))) { var pk = el.getAttribute("data-daypause"); setDayOpt(+el.getAttribute("data-dayidx"), function (o) { o.pauses[pk] = !o.pauses[pk]; }); return; }
    if ((el = e.target.closest("[data-dayreset]"))) { state.tour.dayOpts[+el.getAttribute("data-dayreset")] = null; recompute(); return; }
    if ((el = e.target.closest("[data-replan]"))) { state.tour.manual = null; editDone(); return; }
    if ((el = e.target.closest("[data-addall]"))) { state.tour.addAll = !state.tour.addAll; state.tour.addLimit = 12; renderPlan(); renderMap(); return; }
    if ((el = e.target.closest("[data-addmore]"))) { state.tour.addLimit += 24; $("#bat2-addlist").innerHTML = addListHTML(); return; }
    if ((el = e.target.closest("[data-unexclude]"))) { state.tour.excluded.delete(el.getAttribute("data-unexclude")); renderTourControls(); scheduleRecompute(); return; }
    if ((el = e.target.closest("#bat2-tour-reset"))) {
      resetTour();
      renderTabs(); renderTourControls(); scheduleRecompute(); return;
    }
    if ((el = e.target.closest("#bat2-share"))) {
      encodeState();
      var url = location.href;
      var done = function () { el.textContent = t("Link kopiert", "Link copied"); setTimeout(function () { el.textContent = t("Tour-Link kopieren", "Copy tour link"); }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { window.prompt("Link", url); });
      else window.prompt("Link", url);
      return;
    }
  }
  function resetTour() {
    var T = state.tour; T.labels.clear(); T.regions.clear(); T.pins.clear(); T.excluded.clear(); T.days = 3; T.mode = "thema"; T.manual = null; T.dayOpts = []; T.activeDay = 0;
    T.start = "10:00"; T.pauses = { breakfast: true, lunch: true, dinner: true };
  }
  function applyHash(h) {
    resetTour();
    history.replaceState(null, "", location.pathname + location.search + "#" + String(h || "").replace(/^#/, ""));
    decodeState();
    var st = $("#bat2-start"); if (st) st.value = state.tour.start;
    closeModal();
    renderAll();
    window.scrollTo({ top: 0 });
  }
  function mergeRemotePlaces(rows) {
    if (!Array.isArray(rows)) return;
    rows.forEach(function (r) {
      var d = r && r.data;
      if (!d || typeof d !== "object") return;
      var p = DATA.byId[r.id];
      if (p) {
        Object.keys(d).forEach(function (k) { if (k !== "id" && d[k] != null && d[k] !== "") p[k] = d[k]; });
        return;
      }
      if (!d.nameDe || !isFinite(+d.lat) || !isFinite(+d.lng) || !DATA.regions[d.region]) return;
      var np = {
        id: r.id, nameDe: d.nameDe, nameEn: d.nameEn || d.nameDe, meta: d.meta || "",
        labels: (d.labels || []).filter(function (k) { return DATA.labels.defs[k]; }),
        teaserDe: d.teaserDe || "", teaserEn: d.teaserEn || "", bodyDe: d.bodyDe || "", bodyEn: d.bodyEn || "",
        storyDe: d.storyDe || "", storyEn: d.storyEn || "", accessDe: d.accessDe || "", accessEn: d.accessEn || "",
        photos: Array.isArray(d.photos) ? d.photos : [], credit: d.credit || "", creditUrl: d.creditUrl || "",
        lat: +d.lat, lng: +d.lng, prio: Math.min(3, Math.max(1, +d.prio || 2)), dur: Math.min(240, Math.max(10, +d.dur || 30)), region: d.region, userAdded: true
      };
      DATA.places.push(np);
      DATA.byId[np.id] = np;
    });
  }
  function toggleSet(set, k) { if (set.has(k)) set.delete(k); else set.add(k); }

  function bind() {
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeModal();
      if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".bat2-card")) { e.preventDefault(); openModal(e.target.getAttribute("data-open")); }
    });
    $("#bat2-q").addEventListener("input", function (e) { state.list.q = e.target.value; renderList(); });
    $("#bat2-start").addEventListener("change", function (e) { state.tour.start = e.target.value; scheduleRecompute(); });
    document.addEventListener("input", function (e) {
      if (e.target.id === "bat2-add-q") { state.tour.addQuery = e.target.value; state.tour.addLimit = 12; $("#bat2-addlist").innerHTML = addListHTML(); }
    });
    document.addEventListener("pointerdown", onDragStart);
    document.addEventListener("pointermove", onDragMove, { passive: false });
    document.addEventListener("pointerup", onDragEnd);
    document.addEventListener("pointercancel", onDragEnd);
    document.addEventListener("change", function (e) {
      var ds = e.target.closest && e.target.closest("select[data-daystart]");
      if (ds) { var v0 = ds.value; setDayOpt(+ds.getAttribute("data-daystart"), function (o) { o.start = v0; }); return; }
      var sel = e.target.closest && e.target.closest("select[data-move]");
      if (!sel) return;
      var id = sel.getAttribute("data-move"), v = sel.value;
      ensureManual();
      if (v === "out") removeFromPlan(id);
      else addToDay(id, v === "new" ? "new" : +v, true);
      editDone();
    });
    document.addEventListener("fc-lang-change", function (e) {
      lang = (e.detail && e.detail.lang) || "de";
      renderAll();
      if (modalId) openModal(modalId);
    });
  }

  function renderAll() {
    renderTabs();
    renderListFilters();
    renderList();
    renderTourControls();
    if (state.view === "tour") recompute();
    $("#bat2-total").textContent = DATA.places.length;
  }

  function fitBrand() {
    var logo = document.querySelector(".bat-brand-logo");
    var inner = document.querySelector(".nav__inner");
    if (!logo || !inner) return;
    if (window.innerWidth > 900) { logo.style.fontSize = ""; return; }
    var cs = getComputedStyle(inner);
    var avail = inner.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    logo.style.fontSize = "20px";
    var rg = document.createRange();
    rg.selectNodeContents(logo);
    var w = rg.getBoundingClientRect().width;
    if (w > 0) logo.style.fontSize = Math.min(64, (20 * avail) / w) * 0.995 + "px";
  }
  function syncNavH() {
    fitBrand();
    var nav = document.querySelector(".nav");
    if (nav) document.documentElement.style.setProperty("--fc-nav-h", Math.ceil(nav.getBoundingClientRect().height) + "px");
  }

  function boot() {
    syncNavH();
    window.addEventListener("resize", syncNavH);
    window.addEventListener("load", syncNavH);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncNavH);
    lang = document.body.classList.contains("en") ? "en" : "de";
    fetch("data/berlin-arch-tour.json?v=" + (window.BAT2_VERSION || "1"))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        DATA = d;
        DATA.byId = {};
        DATA.places.forEach(function (p) { DATA.byId[p.id] = p; });
        DATA.dining.forEach(function (x) { x.id = x.id || x.name; });
        var remote = window.BAT2_REMOTE_PLACES || Promise.resolve(null);
        var timeout = new Promise(function (res) { setTimeout(function () { res(null); }, 2500); });
        return Promise.race([remote, timeout]).catch(function () { return null; });
      })
      .then(function (rows) {
        mergeRemotePlaces(rows);
        decodeState();
        bind();
        renderAll();
        if (state.view === "tour") recompute();
        $("#bat2-app").classList.add("is-ready");
        window.BAT2.isReady = true;
        document.dispatchEvent(new CustomEvent("bat2-ready"));
      })
      .catch(function (err) {
        $("#bat2-list").innerHTML = '<p class="bat2-empty">' + esc(t("Daten konnten nicht geladen werden.", "Data could not be loaded.")) + "</p>";
        if (window.console) console.error(err);
      });
  }

  // expose planner for tests
  window.BAT2 = {
    makePlan: function () { return makePlan(); }, state: state, data: function () { return DATA; },
    t: t, esc: esc, lang: function () { return lang; }, nameOf: nameOf, labelName: labelName, regionName: function (k) { return regionName(k); },
    field: field, imgTag: function (a, b, c) { return imgTag(a, b, c); }, fmtMin: function (m) { return fmtMin(m); },
    openModal: function (id) { openModal(id); }, closeModal: function () { closeModal(); }, renderAll: function () { renderAll(); },
    currentHash: function () { var v = state.view; state.view = "tour"; encodeState(); state.view = v; return location.hash.replace(/^#/, ""); },
    applyHash: applyHash, mergeRemotePlaces: function (rows) { mergeRemotePlaces(rows); renderAll(); },
    setView: function (v) { state.view = v; renderTabs(); if (v === "tour") { renderTourControls(); recompute(); } else if (v === "liste") renderList(); encodeState(); document.dispatchEvent(new CustomEvent("bat2-view", { detail: { view: v } })); },
    modalExtra: null, isReady: false
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
