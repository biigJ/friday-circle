// Adminmodul. Wird als Funktionskörper mit Parameter ctx ausgeführt und gibt { mount } zurück.
var sb = ctx.sb, BAT = ctx.BAT2, t = ctx.t, esc = ctx.esc;
var root = null;
var S = { tab: "edits", requests: [], edits: [], users: [], live: [], open: null, msg: "" };

var LABEL = {
  nameDe: "Name DE", nameEn: "Name EN", meta: t("Architekt und Jahr", "Architect and year"), region: "Region", labels: "Labels",
  teaserDe: t("Kurztext DE", "Short text DE"), teaserEn: t("Kurztext EN", "Short text EN"), bodyDe: t("Beschreibung DE", "Description DE"), bodyEn: t("Beschreibung EN", "Description EN"),
  storyDe: t("Geschichte DE", "Story DE"), storyEn: t("Geschichte EN", "Story EN"), accessDe: t("Zugang DE", "Access DE"), accessEn: t("Zugang EN", "Access EN"),
  lat: "Lat", lng: "Lng", dur: t("Zeit vor Ort", "Time on site"), prio: t("Bedeutung", "Weight"), photos: t("Fotos", "Photos"), credit: t("Foto Urheber", "Photo credit"), creditUrl: t("Quelle", "Source")
};

function load() {
  return Promise.all([
    sb.from("bat_editor_requests").select("id,user_id,message,status,created_at").order("created_at", { ascending: false }).limit(50),
    sb.from("bat_place_edits").select("id,user_id,place_id,payload,note,status,created_at,review_note,result_place_id").order("created_at", { ascending: false }).limit(80),
    sb.rpc("bat_admin_users"),
    sb.from("bat_places").select("id,data,is_new,updated_at").order("updated_at", { ascending: false })
  ]).then(function (r) {
    S.requests = r[0].data || []; S.edits = r[1].data || []; S.users = r[2].data || []; S.live = r[3].data || [];
  });
}
function user(id) { return S.users.filter(function (u) { return u.id === id; })[0] || { email: id }; }
function who(id) { var u = user(id); return (u.display_name ? u.display_name + " · " : "") + (u.email || ""); }

function mount(el) {
  root = el;
  if (!root) return;
  load().then(draw, function () { root.innerHTML = '<p class="bat2-acct__msg">' + esc(t("Adminbereich konnte nicht geladen werden.", "Admin area could not be loaded.")) + "</p>"; });
}
function count(list) { return list.filter(function (x) { return x.status === "pending"; }).length; }
function draw() {
  if (!root || !document.body.contains(root)) return;
  var tabs = [["edits", t("Vorschläge", "Submissions"), count(S.edits)], ["requests", t("Anträge", "Requests"), count(S.requests)], ["users", t("Nutzer", "Users"), 0], ["live", t("Live Änderungen", "Live changes"), 0]];
  root.innerHTML = '<h2 class="bat2-panel__h">Admin</h2><div class="bat2-chiprow bat2-admtabs">' + tabs.map(function (x) {
    return '<button type="button" class="bat2-chip' + (S.tab === x[0] ? " is-on" : "") + '" data-adm-tab="' + x[0] + '">' + esc(x[1]) + (x[2] ? ' <b class="bat2-badge">' + x[2] + "</b>" : "") + "</button>";
  }).join("") + "</div>" + (S.msg ? '<p class="bat2-acct__msg">' + esc(S.msg) + "</p>" : "") +
    ({ edits: editsHTML, requests: requestsHTML, users: usersHTML, live: liveHTML })[S.tab]();
}

function requestsHTML() {
  if (!S.requests.length) return '<p class="bat2-acct__meta">' + esc(t("Keine Anträge.", "No requests.")) + "</p>";
  return '<ul class="bat2-tours">' + S.requests.map(function (r) {
    return '<li class="bat2-tours__item"><div class="bat2-tours__txt"><strong>' + esc(who(r.user_id)) + "</strong><span>" + esc(ctx.fmtDate(r.created_at)) + "</span>" + (r.message ? '<p class="bat2-admmsg">' + esc(r.message) + "</p>" : "") + "</div>" +
      (r.status === "pending"
        ? '<div class="bat2-tours__act"><button type="button" class="bat2-btn bat2-btn--sm" data-adm="req-ok" data-id="' + r.id + '">' + esc(t("Freigeben", "Approve")) + '</button><button type="button" class="bat2-mini bat2-mini--muted" data-adm="req-no" data-id="' + r.id + '">' + esc(t("Ablehnen", "Decline")) + "</button></div>"
        : '<span class="bat2-status bat2-status--' + r.status + '">' + esc(r.status === "approved" ? t("freigegeben", "approved") : t("abgelehnt", "declined")) + "</span>") + "</li>";
  }).join("") + "</ul>";
}

function showVal(k, v) {
  if (v == null || v === "") return '<em class="bat2-admempty">' + esc(t("leer", "empty")) + "</em>";
  if (k === "labels") return esc(v.map(BAT.labelName).join(", "));
  if (k === "region") return esc(BAT.regionName(v));
  if (k === "photos") return '<span class="bat2-admphotos">' + v.map(function (s) { return BAT.imgTag(s, "", ""); }).join("") + "</span>";
  if (k === "dur") return esc(BAT.fmtMin(v));
  return esc(String(v));
}
function editsHTML() {
  var list = S.edits;
  if (!list.length) return '<p class="bat2-acct__meta">' + esc(t("Keine Vorschläge.", "No submissions.")) + "</p>";
  return '<ul class="bat2-admedits">' + list.map(function (e) {
    var p = e.place_id ? BAT.data().byId[e.place_id] : null;
    var name = (e.payload && e.payload.nameDe) || (p && BAT.nameOf(p)) || e.place_id;
    var open = S.open === e.id;
    var head = '<button type="button" class="bat2-admedits__head" data-adm="toggle" data-id="' + e.id + '"><strong>' + esc(name) + "</strong><span>" + esc(e.place_id ? t("Ergänzung", "Edit") : t("Neues Projekt", "New project")) + " · " + esc(who(e.user_id)) + " · " + esc(ctx.fmtDate(e.created_at)) + '</span><span class="bat2-status bat2-status--' + e.status + '">' + esc({ pending: t("offen", "open"), approved: t("freigegeben", "approved"), rejected: t("abgelehnt", "declined") }[e.status]) + "</span></button>";
    if (!open) return '<li class="bat2-admedits__item">' + head + "</li>";
    var rows = Object.keys(e.payload).map(function (k) {
      return '<tr><th scope="row">' + esc(LABEL[k] || k) + "</th>" + (e.place_id ? '<td class="bat2-admold">' + showVal(k, p ? p[k] : null) + "</td>" : "") + '<td class="bat2-admnew">' + showVal(k, e.payload[k]) + "</td></tr>";
    }).join("");
    return '<li class="bat2-admedits__item is-open">' + head +
      '<div class="bat2-admedits__body">' + (e.note ? '<p class="bat2-admmsg">' + esc(t("Hinweis: ", "Note: ") + e.note) + "</p>" : "") +
      '<div class="bat2-admtable"><table><thead><tr><th></th>' + (e.place_id ? "<th>" + esc(t("Bisher", "Current")) + "</th>" : "") + "<th>" + esc(t("Neu", "New")) + "</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
      (e.status === "pending"
        ? '<label class="bat2-field"><span>' + esc(t("Rückmeldung an den Redakteur (optional)", "Feedback to the editor (optional)")) + '</span><input data-adm-note="' + e.id + '" maxlength="500"></label>' +
          '<div class="bat2-form__row"><button type="button" class="bat2-btn" data-adm="edit-ok" data-id="' + e.id + '">' + esc(t("Freigeben und veröffentlichen", "Approve and publish")) + '</button><button type="button" class="bat2-mini bat2-mini--muted" data-adm="edit-no" data-id="' + e.id + '">' + esc(t("Ablehnen", "Decline")) + "</button></div>"
        : (e.review_note ? '<p class="bat2-acct__meta">' + esc(e.review_note) + "</p>" : "")) +
      "</div></li>";
  }).join("") + "</ul>";
}

function usersHTML() {
  return '<ul class="bat2-tours">' + S.users.map(function (u) {
    var me = ctx.account.session && u.id === ctx.account.session.user.id;
    return '<li class="bat2-tours__item"><div class="bat2-tours__txt"><strong>' + esc(u.display_name || u.email || u.id) + "</strong><span>" + esc(u.email || "") + " · " + esc(ctx.fmtDate(u.created_at)) + "</span></div>" +
      '<select data-adm-role="' + u.id + '"' + (me ? " disabled" : "") + ">" + [["user", t("Mitglied", "Member")], ["editor", t("Redakteur", "Editor")], ["admin", "Admin"]].map(function (o) { return '<option value="' + o[0] + '"' + (u.role === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></li>";
  }).join("") + "</ul>";
}

function liveHTML() {
  if (!S.live.length) return '<p class="bat2-acct__meta">' + esc(t("Noch keine freigegebenen Änderungen. Alles kommt aus der Datei data/berlin-arch-tour.json.", "No approved changes yet. Everything comes from data/berlin-arch-tour.json.")) + "</p>";
  return '<p class="bat2-acct__meta">' + esc(t("Diese Änderungen liegen über der Datei. Entfernen stellt den Stand der Datei wieder her, neue Projekte verschwinden.", "These changes sit on top of the data file. Removing restores the file version; new projects disappear.")) + '</p><ul class="bat2-tours">' + S.live.map(function (x) {
    var name = (x.data && x.data.nameDe) || (BAT.data().byId[x.id] && BAT.data().byId[x.id].nameDe) || x.id;
    return '<li class="bat2-tours__item"><div class="bat2-tours__txt"><strong>' + esc(name) + "</strong><span>" + esc(x.is_new ? t("neues Projekt", "new project") : Object.keys(x.data || {}).map(function (k) { return LABEL[k] || k; }).join(", ")) + " · " + esc(ctx.fmtDate(x.updated_at)) + "</span></div>" +
      '<div class="bat2-tours__act"><button type="button" class="bat2-mini" data-adm="live-open" data-id="' + esc(x.id) + '">' + esc(t("Ansehen", "View")) + '</button><button type="button" class="bat2-mini bat2-mini--muted" data-adm="live-del" data-id="' + esc(x.id) + '">' + esc(t("Entfernen", "Remove")) + "</button></div></li>";
  }).join("") + "</ul>";
}

function after(p, okMsg) {
  return p.then(function (r) {
    if (r && r.error) { S.msg = t("Fehler: ", "Error: ") + r.error.message; draw(); return; }
    S.msg = okMsg || "";
    return load().then(draw);
  });
}
function refreshPlaces() {
  return sb.from("bat_places").select("id,data").then(function (r) { if (r.data) BAT.mergeRemotePlaces(r.data); });
}

document.addEventListener("click", function (e) {
  if (!root || !document.body.contains(root)) return;
  var el = e.target.closest("[data-adm], [data-adm-tab]");
  if (!el || !root.contains(el)) return;
  if (el.hasAttribute("data-adm-tab")) { S.tab = el.getAttribute("data-adm-tab"); S.msg = ""; S.open = null; draw(); return; }
  var a = el.getAttribute("data-adm"), id = el.getAttribute("data-id");
  if (a === "toggle") { S.open = S.open === id ? null : id; draw(); return; }
  if (a === "req-ok") { after(sb.rpc("bat_decide_request", { req: id, approve: true }), t("Freigegeben. Die Person ist jetzt Redakteur.", "Approved.")).then(function () { ctx.notify("request-approved", id); }); return; }
  if (a === "req-no") { after(sb.rpc("bat_decide_request", { req: id, approve: false }), t("Abgelehnt.", "Declined.")); return; }
  if (a === "edit-ok" || a === "edit-no") {
    var ni = root.querySelector('[data-adm-note="' + id + '"]');
    var note = ni && ni.value.trim() ? ni.value.trim() : null;
    if (a === "edit-no" && !window.confirm(t("Vorschlag ablehnen?", "Decline submission?"))) return;
    after(sb.rpc("bat_review_edit", { edit: id, approve: a === "edit-ok", note: note }), a === "edit-ok" ? t("Veröffentlicht.", "Published.") : t("Abgelehnt.", "Declined."))
      .then(function () { if (a === "edit-ok") return refreshPlaces(); });
    return;
  }
  if (a === "live-open") { BAT.openModal(id); return; }
  if (a === "live-del") {
    if (!window.confirm(t("Änderung entfernen? Das lässt sich nicht rückgängig machen.", "Remove this change? This cannot be undone."))) return;
    after(sb.rpc("bat_delete_place", { pid: id }), t("Entfernt. Neu laden zeigt den Stand der Datei.", "Removed. Reload to see the file version."));
  }
});
document.addEventListener("change", function (e) {
  if (!root || !e.target.matches || !e.target.matches("[data-adm-role]")) return;
  var uid = e.target.getAttribute("data-adm-role"), role = e.target.value;
  after(sb.rpc("bat_set_role", { target: uid, new_role: role }), t("Rolle geändert.", "Role changed."));
});

return { mount: mount };
