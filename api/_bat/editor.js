// Redaktionsmodul. Wird als Funktionskörper mit Parameter ctx ausgeführt und gibt { mount, openForm } zurück.
var sb = ctx.sb, A = ctx.account, BAT = ctx.BAT2, t = ctx.t, esc = ctx.esc;
var root = null;
var S = { mine: [], form: null, pick: "", busy: false, msg: "" };

var TEXT_FIELDS = [
  ["teaser", "Kurztext", "Short text", 2, 300],
  ["body", "Beschreibung", "Description", 6, 3000],
  ["story", "Hintergrund und Geschichte", "Background and story", 5, 3000],
  ["access", "Zugang", "Access", 2, 600]
];
var FIELDS = ["nameDe", "nameEn", "meta", "region", "labels", "teaserDe", "teaserEn", "bodyDe", "bodyEn", "storyDe", "storyEn", "accessDe", "accessEn", "lat", "lng", "dur", "prio", "photos", "credit", "creditUrl"];

function D() { return BAT.data(); }
function place(id) { return D().byId[id]; }
function loadMine() {
  return sb.from("bat_place_edits").select("id,place_id,payload,status,review_note,created_at,result_place_id").eq("user_id", A.session.user.id).order("created_at", { ascending: false }).limit(30)
    .then(function (r) { S.mine = r.data || []; });
}

function mount(el) {
  root = el;
  if (!root) return;
  loadMine().then(draw);
}
function draw() {
  if (!root || !document.body.contains(root)) return;
  var panel = root.closest(".bat2-panel");
  if (panel) panel.classList.toggle("bat2-panel--wide", !!S.form);
  if (S.form) { root.innerHTML = formHTML(); wireForm(); return; }
  var q = S.pick.trim().toLowerCase();
  var hits = q.length > 1 ? D().places.filter(function (p) { return (p.nameDe + " " + (p.nameEn || "") + " " + (p.meta || "")).toLowerCase().indexOf(q) >= 0; }).slice(0, 8) : [];
  root.innerHTML =
    "<p>" + esc(t("Lege ein neues Projekt an oder ergänze ein bestehendes. Alles geht vor der Veröffentlichung an die Admins.", "Add a new project or extend an existing one. Everything is reviewed before it goes live.")) + "</p>" +
    '<div class="bat2-form__row"><button type="button" class="bat2-btn" data-ed="new">' + esc(t("Neues Projekt", "New project")) + "</button></div>" +
    '<label class="bat2-field"><span>' + esc(t("Bestehendes Projekt ergänzen", "Extend an existing project")) + '</span><input type="search" data-ed-pick value="' + esc(S.pick) + '" placeholder="' + esc(t("Name oder Architekt suchen", "Search name or architect")) + '"></label>' +
    (hits.length ? '<ul class="bat2-edpick">' + hits.map(function (p) { return '<li><button type="button" data-ed="edit" data-id="' + esc(p.id) + '">' + esc(BAT.nameOf(p)) + "<small>" + esc(p.meta || "") + "</small></button></li>"; }).join("") + "</ul>" : "") +
    (S.msg ? '<p class="bat2-acct__msg">' + esc(S.msg) + "</p>" : "") +
    '<h3 class="bat2-panel__sub">' + esc(t("Meine Vorschläge", "My submissions")) + "</h3>" + mineHTML();
  var inp = root.querySelector("[data-ed-pick]");
  if (inp && S.pickFocus) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}
function statusName(s) { return { pending: t("in Prüfung", "in review"), approved: t("freigegeben", "approved"), rejected: t("abgelehnt", "declined") }[s] || s; }
function mineHTML() {
  if (!S.mine.length) return '<p class="bat2-acct__meta">' + esc(t("Noch nichts eingereicht.", "Nothing submitted yet.")) + "</p>";
  return '<ul class="bat2-tours">' + S.mine.map(function (e) {
    var p = e.place_id ? place(e.place_id) : null;
    var name = (e.payload && e.payload.nameDe) || (p && BAT.nameOf(p)) || e.place_id || "?";
    return '<li class="bat2-tours__item"><div class="bat2-tours__txt"><strong>' + esc(name) + "</strong><span>" + esc(e.place_id ? t("Ergänzung", "Edit") : t("Neues Projekt", "New project")) + " · " + esc(ctx.fmtDate(e.created_at)) + "</span>" +
      (e.review_note ? "<span>" + esc(e.review_note) + "</span>" : "") + '</div><span class="bat2-status bat2-status--' + esc(e.status) + '">' + esc(statusName(e.status)) + "</span></li>";
  }).join("") + "</ul>";
}

/* ---------- form ---------- */
function openForm(id) {
  var p = id ? place(id) : null;
  var base = {};
  FIELDS.forEach(function (k) { base[k] = p ? (Array.isArray(p[k]) ? p[k].slice() : p[k]) : (k === "labels" || k === "photos" ? [] : ""); });
  if (!p) { base.dur = 30; base.prio = 2; }
  S.form = { id: id || null, orig: p ? JSON.parse(JSON.stringify(base)) : null, v: base, note: "" };
  if (BAT.state.view !== "konto") BAT.setView("konto");
  BAT.closeModal();
  setTimeout(function () { draw(); var el = root && root.closest(".bat2-panel"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
}
function input(name, label, val, opts) {
  opts = opts || {};
  var attrs = ' name="' + name + '"' + (opts.max ? ' maxlength="' + opts.max + '"' : "") + (opts.req ? " required" : "") + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : "");
  var ctl = opts.rows ? "<textarea" + attrs + ' rows="' + opts.rows + '">' + esc(val == null ? "" : val) + "</textarea>"
    : "<input" + attrs + ' type="' + (opts.type || "text") + '"' + (opts.step ? ' step="' + opts.step + '"' : "") + ' value="' + esc(val == null ? "" : val) + '">';
  return '<label class="bat2-field' + (opts.cls ? " " + opts.cls : "") + '"><span>' + esc(label) + (opts.req ? " *" : "") + "</span>" + ctl + "</label>";
}
function formHTML() {
  var f = S.form, v = f.v, d = D();
  var p = f.id ? place(f.id) : null;
  var regions = Object.keys(d.regions).map(function (k) { return '<option value="' + k + '"' + (v.region === k ? " selected" : "") + ">" + esc(BAT.regionName(k)) + "</option>"; }).join("");
  var groups = d.labels.groups, gt = { era: t("Epoche", "Era"), style: t("Stil", "Style"), access: t("Zugang", "Access") };
  var labels = Object.keys(groups).map(function (g) {
    return '<div class="bat2-chipgroup"><span class="bat2-chipgroup__title">' + esc(gt[g] || g) + '</span><div class="bat2-chiprow">' + groups[g].map(function (k) {
      var on = v.labels.indexOf(k) >= 0;
      return '<button type="button" class="bat2-chip' + (on ? " is-on" : "") + '" data-ed-label="' + k + '" aria-pressed="' + on + '">' + esc(BAT.labelName(k)) + "</button>";
    }).join("") + "</div></div>";
  }).join("");
  var photos = v.photos.map(function (src, i) {
    return '<li class="bat2-edphoto">' + BAT.imgTag(src, "", "") + '<button type="button" class="bat2-ic" data-ed-photo-del="' + i + '" aria-label="' + esc(t("Foto entfernen", "Remove photo")) + '">×</button></li>';
  }).join("");
  var texts = TEXT_FIELDS.map(function (x) {
    return '<div class="bat2-ed2">' + input(x[0] + "De", x[1] + " DE", v[x[0] + "De"], { rows: x[3], max: x[4], req: !p && x[0] === "teaser" }) + input(x[0] + "En", x[2] + " EN", v[x[0] + "En"], { rows: x[3], max: x[4] }) + "</div>";
  }).join("");
  return '<form class="bat2-form bat2-edform" data-ed-form>' +
    '<div class="bat2-edform__head"><h3 class="bat2-panel__sub">' + esc(p ? t("Ergänzen: ", "Edit: ") + BAT.nameOf(p) : t("Neues Projekt", "New project")) + '</h3><button type="button" class="bat2-linkbtn" data-ed="cancel">' + esc(t("Abbrechen", "Cancel")) + "</button></div>" +
    '<div class="bat2-ed2">' + input("nameDe", t("Name DE", "Name DE"), v.nameDe, { req: true, max: 140 }) + input("nameEn", t("Name EN", "Name EN"), v.nameEn, { max: 140 }) + "</div>" +
    input("meta", t("Architekt und Jahr", "Architect and year"), v.meta, { max: 160, ph: "Hans Scharoun · 1963" }) +
    '<div class="bat2-ed2"><label class="bat2-field"><span>Region *</span><select name="region" required><option value="">–</option>' + regions + "</select></label>" +
    '<div class="bat2-ed2">' + input("dur", t("Zeit vor Ort (min)", "Time on site (min)"), v.dur, { type: "number", step: 5 }) +
    '<label class="bat2-field"><span>' + esc(t("Bedeutung", "Weight")) + '</span><select name="prio">' + [[3, t("Highlight", "Highlight")], [2, t("Wichtig", "Important")], [1, t("Ergänzung", "Extra")]].map(function (o) { return '<option value="' + o[0] + '"' + (+v.prio === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label></div></div>" +
    '<div class="bat2-field"><span>' + esc(t("Labels", "Labels")) + "</span>" + labels + "</div>" +
    texts +
    '<div class="bat2-field"><span>' + esc(t("Lage", "Location")) + ' *</span><div class="bat2-edgeo"><input type="search" data-ed-geo placeholder="' + esc(t("Adresse suchen, z. B. Potsdamer Str. 50", "Search address")) + '"><button type="button" class="bat2-btn bat2-btn--sm" data-ed="geo">' + esc(t("Suchen", "Search")) + '</button></div><div class="bat2-edmap" data-ed-map></div>' +
    '<div class="bat2-ed2">' + input("lat", "Lat", v.lat, { type: "number", step: "any", req: true }) + input("lng", "Lng", v.lng, { type: "number", step: "any", req: true }) + "</div>" +
    '<p class="bat2-acct__meta">' + esc(t("Tippe auf die Karte, um den Punkt zu setzen.", "Tap the map to set the point.")) + "</p></div>" +
    '<div class="bat2-field"><span>' + esc(t("Fotos", "Photos")) + "</span>" + (photos ? '<ul class="bat2-edphotos">' + photos + "</ul>" : "") +
    '<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-ed-file><p class="bat2-acct__meta">' + esc(t("Nur eigene Fotos oder freie Lizenzen, bitte Urheber angeben. Max. 8 MB.", "Only your own photos or free licences; please credit. Max 8 MB.")) + "</p></div>" +
    '<div class="bat2-ed2">' + input("credit", t("Foto Urheber", "Photo credit"), v.credit, { max: 200 }) + input("creditUrl", t("Link zur Quelle", "Source link"), v.creditUrl, { type: "url", max: 400 }) + "</div>" +
    input("note", t("Hinweis an die Redaktion", "Note to the editors"), f.note, { rows: 2, max: 2000 }) +
    (S.msg ? '<p class="bat2-acct__msg">' + esc(S.msg) + "</p>" : "") +
    '<div class="bat2-form__row"><button class="bat2-btn" type="submit"' + (S.busy ? " disabled" : "") + ">" + esc(t("Zur Prüfung einreichen", "Submit for review")) + "</button></div></form>";
}

var edMap = null, edMarker = null;
function wireForm() {
  var el = root.querySelector("[data-ed-map]");
  if (!el || !window.L) return;
  var v = S.form.v;
  var c = isFinite(parseFloat(v.lat)) ? [+v.lat, +v.lng] : [52.515, 13.39];
  edMap = L.map(el, { scrollWheelZoom: false }).setView(c, isFinite(parseFloat(v.lat)) ? 16 : 11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap", className: "bat2-tiles" }).addTo(edMap);
  if (isFinite(parseFloat(v.lat))) edMarker = L.marker(c).addTo(edMap);
  edMap.on("click", function (e) { setPoint(e.latlng.lat, e.latlng.lng); });
}
function setPoint(lat, lng, zoom) {
  var f = root.querySelector("[data-ed-form]");
  f.lat.value = lat.toFixed(6); f.lng.value = lng.toFixed(6);
  S.form.v.lat = f.lat.value; S.form.v.lng = f.lng.value;
  if (edMarker) edMarker.setLatLng([lat, lng]); else edMarker = L.marker([lat, lng]).addTo(edMap);
  if (zoom) edMap.setView([lat, lng], zoom);
}
function readForm() {
  var f = root.querySelector("[data-ed-form]");
  if (!f) return;
  var v = S.form.v;
  ["nameDe", "nameEn", "meta", "region", "teaserDe", "teaserEn", "bodyDe", "bodyEn", "storyDe", "storyEn", "accessDe", "accessEn", "lat", "lng", "dur", "prio", "credit", "creditUrl"].forEach(function (k) { if (f[k]) v[k] = f[k].value.trim(); });
  S.form.note = f.note.value.trim();
}
function payload() {
  var v = S.form.v, o = S.form.orig, out = {};
  var norm = function (k, x) {
    if (k === "lat" || k === "lng") return x === "" ? null : Math.round(parseFloat(x) * 1e6) / 1e6;
    if (k === "dur" || k === "prio") return x === "" ? null : Math.round(+x);
    return x;
  };
  FIELDS.forEach(function (k) {
    var nv = norm(k, v[k]);
    if (!o) { if (nv !== "" && nv != null && !(Array.isArray(nv) && !nv.length)) out[k] = nv; return; }
    var ov = norm(k, o[k]);
    if (JSON.stringify(nv) !== JSON.stringify(ov == null ? (Array.isArray(nv) ? [] : "") : ov)) out[k] = nv;
  });
  return out;
}

function upload(files) {
  var uid = A.session.user.id;
  var list = Array.prototype.slice.call(files, 0, 6);
  S.msg = t("Fotos werden hochgeladen …", "Uploading photos …"); readForm(); draw();
  return Promise.all(list.map(function (file) {
    if (file.size > 8 * 1024 * 1024) return null;
    var ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z]/g, "");
    var key = uid + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
    return sb.storage.from("bat-photos").upload(key, file, { contentType: file.type, upsert: false }).then(function (r) {
      if (r.error) return null;
      return sb.storage.from("bat-photos").getPublicUrl(key).data.publicUrl;
    });
  })).then(function (urls) {
    var ok = urls.filter(Boolean);
    S.form.v.photos = S.form.v.photos.concat(ok);
    S.msg = ok.length === list.length ? "" : t("Nicht alle Fotos konnten hochgeladen werden.", "Some photos could not be uploaded.");
    draw();
  });
}

function submit() {
  readForm();
  var v = S.form.v;
  if (!S.form.id) {
    if (!v.nameDe || !v.region || !v.teaserDe || !isFinite(parseFloat(v.lat)) || !isFinite(parseFloat(v.lng))) { S.msg = t("Bitte Name, Region, Kurztext und Lage angeben.", "Please add name, region, short text and location."); draw(); return; }
  }
  var lat = parseFloat(v.lat), lng = parseFloat(v.lng);
  if (lat < 52.3 || lat > 52.7 || lng < 13.05 || lng > 13.8) { S.msg = t("Die Lage liegt nicht in Berlin.", "The location is not in Berlin."); draw(); return; }
  var pl = payload();
  if (!Object.keys(pl).length) { S.msg = t("Du hast noch nichts geändert.", "You have not changed anything yet."); draw(); return; }
  S.busy = true; S.msg = ""; draw();
  sb.from("bat_place_edits").insert({ place_id: S.form.id, payload: pl, note: S.form.note || null }).select("id").single().then(function (r) {
    S.busy = false;
    if (r.error) { S.msg = t("Einreichen fehlgeschlagen: ", "Submitting failed: ") + r.error.message; draw(); return; }
    ctx.notify("edit", r.data.id);
    S.form = null;
    S.msg = t("Danke, dein Vorschlag ist eingereicht und wird geprüft.", "Thanks, your submission is in review.");
    return loadMine().then(draw);
  });
}

/* ---------- events (bound once per page) ---------- */
document.addEventListener("click", function (e) {
  if (!root || !document.body.contains(root)) return;
  var el = e.target.closest("[data-ed], [data-ed-label], [data-ed-photo-del]");
  if (!el || !root.contains(el)) return;
  if (el.hasAttribute("data-ed-label")) {
    readForm();
    var k = el.getAttribute("data-ed-label"), L2 = S.form.v.labels, i = L2.indexOf(k);
    if (i >= 0) L2.splice(i, 1); else L2.push(k);
    el.classList.toggle("is-on", i < 0); el.setAttribute("aria-pressed", i < 0);
    return;
  }
  if (el.hasAttribute("data-ed-photo-del")) { readForm(); S.form.v.photos.splice(+el.getAttribute("data-ed-photo-del"), 1); draw(); return; }
  var a = el.getAttribute("data-ed");
  if (a === "new") { S.msg = ""; openForm(null); return; }
  if (a === "edit") { S.msg = ""; S.pick = ""; openForm(el.getAttribute("data-id")); return; }
  if (a === "cancel") { S.form = null; S.msg = ""; draw(); return; }
  if (a === "geo") {
    var q = root.querySelector("[data-ed-geo]").value.trim();
    if (!q) return;
    fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de&q=" + encodeURIComponent(q + ", Berlin"), { headers: { "Accept-Language": BAT.lang() } })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j[0]) setPoint(+j[0].lat, +j[0].lon, 17); else window.alert(t("Adresse nicht gefunden.", "Address not found.")); })
      .catch(function () {});
  }
});
document.addEventListener("input", function (e) {
  if (!root || !e.target.matches || !e.target.matches("[data-ed-pick]")) return;
  S.pick = e.target.value; S.pickFocus = true; draw(); S.pickFocus = false;
});
document.addEventListener("keydown", function (e) {
  if (e.key === "Enter" && e.target.matches && e.target.matches("[data-ed-geo]")) { e.preventDefault(); var b = root.querySelector('[data-ed="geo"]'); if (b) b.click(); }
});
document.addEventListener("change", function (e) {
  if (!root || !e.target.matches || !e.target.matches("[data-ed-file]")) return;
  if (e.target.files && e.target.files.length) upload(e.target.files);
});
document.addEventListener("submit", function (e) {
  if (!e.target.matches || !e.target.matches("[data-ed-form]")) return;
  e.preventDefault();
  submit();
});

// Button im Projekt-Popup
BAT.modalExtra = function (p) {
  return '<div class="bat2-modal__edit"><button type="button" class="bat2-btn bat2-btn--ghost bat2-btn--sm" data-ed-modal="' + esc(p.id) + '">✎ ' + esc(t("Texte ergänzen", "Edit texts")) + "</button></div>";
};
document.addEventListener("click", function (e) {
  var el = e.target.closest && e.target.closest("[data-ed-modal]");
  if (!el) return;
  openForm(el.getAttribute("data-ed-modal"));
});

return { mount: mount, openForm: openForm };
