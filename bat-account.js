/* Berlin Architecture Tour: Konto, gespeicherte Touren, Redakteursantrag.
   Redaktions- und Adminfunktionen werden erst nach Rollenprüfung vom Server geladen (/api/bat-module). */
(function () {
  "use strict";
  var SB_URL = "https://eoyktusefikssktttjyb.supabase.co";
  var SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVveWt0dXNlZmlrc3NrdHR0anliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY3ODkxODcsImV4cCI6MjA2MjM2NTE4N30.-YSGCxehc8OlCBn0W2aGfJB06B-JIfJTkRYPAbStSmc";

  // Freigegebene Änderungen und neue Projekte, ohne Login lesbar
  window.BAT2_REMOTE_PLACES = fetch(SB_URL + "/rest/v1/bat_places?select=id,data", { headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; });

  var sb = null;
  try {
    if (window.supabase && window.supabase.createClient) {
      sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" } });
    }
  } catch (e) { sb = null; }

  var A = { session: null, profile: null, tours: [], request: null, sent: null, busy: false, msg: "", loadedTour: null, modules: {}, saveOpen: false };
  A.sb = sb;
  window.BAT2_ACCOUNT = A;

  function B() { return window.BAT2; }
  function t(de, en) { return B() ? B().t(de, en) : de; }
  function esc(s) { return B() ? B().esc(s) : String(s == null ? "" : s); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } }

  function fmtDate(iso) {
    try { return new Date(iso).toLocaleDateString(B().lang() === "en" ? "en-GB" : "de-DE", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; }
  }
  function tourInfo(hash) {
    var p = new URLSearchParams(hash || "");
    var plan = p.get("plan");
    var days = plan ? plan.split("~").length : +p.get("d") || 3;
    var stops = plan ? plan.split(/[~.]/).filter(Boolean).length : null;
    var mode = p.get("m") === "region" ? t("nach Region", "by area") : t("nach Thema", "by theme");
    return days + " " + (days === 1 ? t("Tag", "day") : t("Tage", "days")) + (stops ? " · " + stops + " " + t("Orte", "places") : "") + " · " + mode;
  }

  /* ---------- data ---------- */
  function loadProfile() {
    if (!sb || !A.session) { A.profile = null; A.tours = []; A.request = null; return Promise.resolve(); }
    var uid = A.session.user.id;
    return Promise.all([
      sb.from("bat_profiles").select("id,email,display_name,role,created_at").eq("id", uid).maybeSingle(),
      sb.from("bat_tours").select("id,title,state,created_at,updated_at").order("updated_at", { ascending: false }),
      sb.from("bat_editor_requests").select("id,status,created_at,message").eq("user_id", uid).order("created_at", { ascending: false }).limit(1)
    ]).then(function (r) {
      A.profile = r[0].data || { id: uid, email: A.session.user.email, role: "user" };
      A.tours = r[1].data || [];
      A.request = (r[2].data || [])[0] || null;
    });
  }
  function notify(type, id) {
    if (!sb) return Promise.resolve();
    return sb.functions.invoke("bat-notify", { body: { type: type, id: id } }).catch(function () {});
  }

  /* ---------- module loader (editor / admin code only for authorised users) ---------- */
  function loadModule(name) {
    if (A.modules[name]) return Promise.resolve(A.modules[name]);
    return fetch("/api/bat-module?m=" + name + "&v=" + (window.BAT2_VERSION || ""), { headers: { Authorization: "Bearer " + A.session.access_token }, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("module " + r.status); return r.text(); })
      .then(function (code) {
        var factory = new Function("ctx", code);
        A.modules[name] = factory(ctx());
        return A.modules[name];
      });
  }
  function ctx() {
    return { sb: sb, account: A, BAT2: B(), t: t, esc: esc, notify: notify, render: render, fmtDate: fmtDate };
  }

  /* ---------- rendering ---------- */
  function setTabLabel() {
    var el = $("#bat2-acct-label");
    if (!el) return;
    if (A.session) {
      var n = (A.profile && A.profile.display_name) || (A.session.user.email || "").split("@")[0];
      el.innerHTML = '<span class="bat2-acct-dot" aria-hidden="true">' + esc((n || "?").charAt(0).toUpperCase()) + "</span>" + '<span class="bat2-acct-name">' + esc(t("Profil", "Profile")) + "</span>";
    } else {
      el.innerHTML = esc(t("Anmelden", "Sign in"));
    }
  }

  function render() {
    setTabLabel();
    var root = $("#bat2-acct");
    if (!root) return;
    if (!sb) { root.innerHTML = '<p class="bat2-empty">' + esc(t("Anmeldung ist gerade nicht erreichbar.", "Sign in is not available right now.")) + "</p>"; return; }
    if (!A.session) { root.innerHTML = loginHTML(); return; }
    var p = A.profile || {};
    var roleName = { user: t("Mitglied", "Member"), editor: t("Redakteur", "Editor"), admin: "Admin" }[p.role] || "";
    var html = '<div class="bat2-acct__grid">' +
      '<section class="bat2-panel"><h2 class="bat2-panel__h">' + esc(t("Profil", "Profile")) + "</h2>" +
      '<form class="bat2-form" data-acct-form="name"><label class="bat2-field"><span>' + esc(t("Name", "Name")) + '</span><input name="name" maxlength="80" value="' + esc(p.display_name || "") + '" placeholder="' + esc(t("Wie sollen wir dich nennen?", "What should we call you?")) + '"></label>' +
      '<div class="bat2-form__row"><button class="bat2-btn" type="submit">' + esc(t("Speichern", "Save")) + "</button></div></form>" +
      '<p class="bat2-acct__meta">' + esc(A.session.user.email || "") + ' · <span class="bat2-role bat2-role--' + esc(p.role || "user") + '">' + esc(roleName) + "</span></p>" +
      '<button type="button" class="bat2-linkbtn" data-acct="logout">' + esc(t("Abmelden", "Sign out")) + "</button>" +
      (A.msg ? '<p class="bat2-acct__msg">' + esc(A.msg) + "</p>" : "") +
      "</section>" +
      '<section class="bat2-panel"><h2 class="bat2-panel__h">' + esc(t("Gespeicherte Touren", "Saved tours")) + "</h2>" + toursHTML() + "</section>" +
      '<section class="bat2-panel">' + editorEntryHTML(p) + "</section>" +
      (p.role === "admin" ? '<section class="bat2-panel bat2-panel--wide" id="bat2-acct-admin"><p class="bat2-acct__meta">' + esc(t("Adminbereich wird geladen …", "Loading admin area …")) + "</p></section>" : "") +
      "</div>";
    root.innerHTML = html;
    if (p.role === "editor" || p.role === "admin") {
      loadModule("editor").then(function (m) { m && m.mount && m.mount($("#bat2-acct-editor")); }).catch(function () {
        var el = $("#bat2-acct-editor"); if (el) el.innerHTML = '<p class="bat2-acct__meta">' + esc(t("Redaktion konnte nicht geladen werden.", "Editor tools could not be loaded.")) + "</p>";
      });
    }
    if (p.role === "admin") {
      loadModule("admin").then(function (m) { m && m.mount && m.mount($("#bat2-acct-admin")); }).catch(function () {
        var el = $("#bat2-acct-admin"); if (el) el.innerHTML = '<p class="bat2-acct__meta">' + esc(t("Adminbereich konnte nicht geladen werden.", "Admin area could not be loaded.")) + "</p>";
      });
    }
  }

  function loginHTML() {
    if (A.sent) {
      return '<section class="bat2-panel bat2-panel--narrow"><h2 class="bat2-panel__h">' + esc(t("Schau in dein Postfach", "Check your inbox")) + "</h2>" +
        "<p>" + esc(t("Wir haben einen Anmeldelink an " + A.sent + " geschickt. Öffne ihn auf diesem Gerät, dann bist du angemeldet.", "We sent a sign-in link to " + A.sent + ". Open it on this device to sign in.")) + "</p>" +
        '<button type="button" class="bat2-linkbtn" data-acct="again">' + esc(t("Andere Adresse verwenden", "Use another address")) + "</button></section>";
    }
    var pending = ss("bat2-pending-tour");
    return '<section class="bat2-panel bat2-panel--narrow"><h2 class="bat2-panel__h">' + esc(t("Anmelden", "Sign in")) + "</h2>" +
      "<p>" + esc(pending ? t("Melde dich an, dann wird deine Tour gespeichert.", "Sign in and your tour will be saved.") : t("Mit einem Konto speicherst du deine Touren und kannst sie auf jedem Gerät öffnen. Redakteure ergänzen Projekte und Texte.", "With an account you save your tours and open them on any device. Editors add projects and texts.")) + "</p>" +
      '<form class="bat2-form" data-acct-form="login"><label class="bat2-field"><span>' + esc(t("E-Mail", "Email")) + '</span><input type="email" name="email" required autocomplete="email" placeholder="name@beispiel.de"></label>' +
      '<div class="bat2-form__row"><button class="bat2-btn" type="submit"' + (A.busy ? " disabled" : "") + ">" + esc(t("Anmeldelink senden", "Send sign-in link")) + "</button></div>" +
      '<p class="bat2-acct__meta">' + esc(t("Kein Passwort nötig. Du bekommst einen Link per E-Mail.", "No password needed. You get a link by email.")) + "</p>" +
      (A.msg ? '<p class="bat2-acct__msg">' + esc(A.msg) + "</p>" : "") + "</form></section>";
  }

  function toursHTML() {
    if (!A.tours.length) return '<p class="bat2-acct__meta">' + esc(t("Noch keine Tour gespeichert. Stell unter „Tour bauen“ eine Tour zusammen und tippe auf „Tour speichern“.", "No saved tours yet. Build one under “Build a tour” and tap “Save tour”.")) + "</p>";
    return '<ul class="bat2-tours">' + A.tours.map(function (x) {
      return '<li class="bat2-tours__item"><div class="bat2-tours__txt"><strong>' + esc(x.title) + "</strong><span>" + esc(tourInfo(x.state)) + " · " + esc(fmtDate(x.updated_at)) + "</span></div>" +
        '<div class="bat2-tours__act"><button type="button" class="bat2-btn bat2-btn--sm" data-acct="open" data-id="' + esc(x.id) + '">' + esc(t("Öffnen", "Open")) + "</button>" +
        '<button type="button" class="bat2-mini" data-acct="copy" data-id="' + esc(x.id) + '">' + esc(t("Link", "Link")) + "</button>" +
        '<button type="button" class="bat2-mini" data-acct="rename" data-id="' + esc(x.id) + '">' + esc(t("Umbenennen", "Rename")) + "</button>" +
        '<button type="button" class="bat2-mini bat2-mini--muted" data-acct="delete" data-id="' + esc(x.id) + '">' + esc(t("Löschen", "Delete")) + "</button></div></li>";
    }).join("") + "</ul>";
  }

  function editorEntryHTML(p) {
    var h = '<h2 class="bat2-panel__h">' + esc(t("Redaktion", "Editing")) + "</h2>";
    if (p.role === "editor" || p.role === "admin") return h + '<div id="bat2-acct-editor"><p class="bat2-acct__meta">' + esc(t("Wird geladen …", "Loading …")) + "</p></div>";
    var r = A.request;
    if (r && r.status === "pending") return h + "<p>" + esc(t("Dein Antrag vom " + fmtDate(r.created_at) + " wird geprüft. Du bekommst Bescheid, sobald er freigegeben ist.", "Your request from " + fmtDate(r.created_at) + " is being reviewed.")) + "</p>";
    return h + "<p>" + esc(t("Als Redakteur legst du neue Projekte an und ergänzt Texte. Jede Änderung wird vor der Veröffentlichung geprüft.", "As an editor you add new projects and extend texts. Every change is reviewed before it goes live.")) + "</p>" +
      (r && r.status === "rejected" ? '<p class="bat2-acct__meta">' + esc(t("Dein letzter Antrag wurde nicht freigegeben. Du kannst einen neuen stellen.", "Your last request was not approved. You can send a new one.")) + "</p>" : "") +
      '<form class="bat2-form" data-acct-form="request"><label class="bat2-field"><span>' + esc(t("Kurz zu dir und was du beitragen willst", "A few words about you and what you want to add")) + '</span><textarea name="message" rows="4" maxlength="2000" required></textarea></label>' +
      '<div class="bat2-form__row"><button class="bat2-btn" type="submit">' + esc(t("Redakteursstatus beantragen", "Request editor status")) + "</button></div></form>";
  }

  /* ---------- save tour ---------- */
  function saveFormHTML() {
    var lt = A.loadedTour;
    var def = lt ? lt.title : t("Berlin Tour ", "Berlin tour ") + new Date().toLocaleDateString(B().lang() === "en" ? "en-GB" : "de-DE");
    return '<form class="bat2-saveform" data-acct-form="save"><label class="bat2-field"><span>' + esc(t("Name der Tour", "Tour name")) + '</span><input name="title" maxlength="120" required value="' + esc(def) + '"></label>' +
      '<div class="bat2-form__row">' + (lt ? '<button class="bat2-btn" type="submit" name="mode" value="update">' + esc(t("Aktualisieren", "Update")) + '</button><button class="bat2-btn bat2-btn--ghost" type="submit" name="mode" value="new">' + esc(t("Als neue Tour", "Save as new")) + "</button>" : '<button class="bat2-btn" type="submit" name="mode" value="new">' + esc(t("Speichern", "Save")) + "</button>") +
      '<button type="button" class="bat2-linkbtn" data-acct="save-cancel">' + esc(t("Abbrechen", "Cancel")) + "</button></div></form>";
  }
  function toggleSaveForm(open) {
    var old = $(".bat2-saveform");
    if (old) old.remove();
    var st = $(".bat2-saveok"); if (st) st.remove();
    if (!open) return;
    var actions = $("#bat2-save-tour").closest(".bat2-actions");
    actions.insertAdjacentHTML("afterend", saveFormHTML());
    var inp = $(".bat2-saveform input"); if (inp) { inp.focus(); inp.select(); }
  }
  function saveTour(title, mode, hash) {
    hash = hash || B().currentHash();
    var q = mode === "update" && A.loadedTour
      ? sb.from("bat_tours").update({ title: title, state: hash }).eq("id", A.loadedTour.id).select().single()
      : sb.from("bat_tours").insert({ title: title, state: hash }).select().single();
    return q.then(function (r) {
      if (r.error) throw r.error;
      A.loadedTour = { id: r.data.id, title: r.data.title };
      return loadProfile();
    });
  }
  function flashSaved(text) {
    toggleSaveForm(false);
    var btn = $("#bat2-save-tour"); if (!btn) return;
    btn.closest(".bat2-actions").insertAdjacentHTML("afterend", '<p class="bat2-saveok">✓ ' + esc(text) + ' <button type="button" class="bat2-linkbtn" data-view="konto">' + esc(t("Meine Touren", "My tours")) + "</button></p>");
    setTimeout(function () { var s = $(".bat2-saveok"); if (s) s.remove(); }, 6000);
  }

  /* ---------- events ---------- */
  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("[data-acct], #bat2-save-tour");
    if (!el) return;
    if (el.id === "bat2-save-tour") {
      e.preventDefault();
      if (!sb) return;
      if (!A.session) {
        ss("bat2-pending-tour", B().currentHash());
        A.msg = "";
        B().setView("konto");
        render();
        return;
      }
      toggleSaveForm(!$(".bat2-saveform"));
      return;
    }
    var a = el.getAttribute("data-acct"), id = el.getAttribute("data-id");
    var tour = A.tours.filter(function (x) { return x.id === id; })[0];
    if (a === "save-cancel") { toggleSaveForm(false); return; }
    if (a === "logout") { sb.auth.signOut().then(function () { A.loadedTour = null; A.modules = {}; render(); }); return; }
    if (a === "again") { A.sent = null; render(); return; }
    if (a === "open" && tour) { A.loadedTour = { id: tour.id, title: tour.title }; B().applyHash(tour.state); return; }
    if (a === "copy" && tour) {
      var url = location.origin + location.pathname + "#" + tour.state;
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { el.textContent = t("Kopiert", "Copied"); });
      else window.prompt("Link", url);
      return;
    }
    if (a === "rename" && tour) {
      var nt = window.prompt(t("Neuer Name", "New name"), tour.title);
      if (nt && nt.trim()) sb.from("bat_tours").update({ title: nt.trim().slice(0, 120) }).eq("id", tour.id).then(function () { return loadProfile(); }).then(render);
      return;
    }
    if (a === "delete" && tour) {
      if (!window.confirm(t("Tour „" + tour.title + "“ löschen?", "Delete tour “" + tour.title + "”?"))) return;
      sb.from("bat_tours").delete().eq("id", tour.id).then(function () { if (A.loadedTour && A.loadedTour.id === tour.id) A.loadedTour = null; return loadProfile(); }).then(render);
      return;
    }
  });

  document.addEventListener("submit", function (e) {
    var f = e.target.closest && e.target.closest("[data-acct-form]");
    if (!f) return;
    e.preventDefault();
    var kind = f.getAttribute("data-acct-form");
    var btn = f.querySelector("button[type=submit]");
    if (btn) btn.disabled = true;
    if (kind === "login") {
      var email = f.email.value.trim();
      A.busy = true; A.msg = "";
      sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } }).then(function (r) {
        A.busy = false;
        if (r.error) { A.msg = /rate|seconds/i.test(r.error.message) ? t("Bitte warte kurz und versuche es dann noch einmal.", "Please wait a moment and try again.") : t("Das hat nicht geklappt: ", "That did not work: ") + r.error.message; }
        else A.sent = email;
        render();
      });
      return;
    }
    if (kind === "name") {
      sb.from("bat_profiles").update({ display_name: f.name.value.trim().slice(0, 80) || null }).eq("id", A.session.user.id).then(function (r) {
        A.msg = r.error ? t("Speichern fehlgeschlagen.", "Saving failed.") : t("Gespeichert.", "Saved.");
        return loadProfile();
      }).then(render);
      return;
    }
    if (kind === "request") {
      sb.from("bat_editor_requests").insert({ message: f.message.value.trim() }).select().single().then(function (r) {
        if (r.error) { A.msg = t("Antrag konnte nicht gesendet werden.", "Request could not be sent."); render(); return; }
        notify("request", r.data.id);
        return loadProfile().then(render);
      });
      return;
    }
    if (kind === "save") {
      var mode = (e.submitter && e.submitter.value) || "new";
      var title = f.title.value.trim();
      saveTour(title, mode).then(function () { flashSaved(t("Gespeichert", "Saved")); }, function () { if (btn) btn.disabled = false; window.alert(t("Speichern fehlgeschlagen.", "Saving failed.")); });
    }
  });

  document.addEventListener("bat2-view", function (e) { if (e.detail && e.detail.view === "konto") render(); });
  document.addEventListener("fc-lang-change", function () { setTimeout(render, 0); });

  function onSession(session) {
    var wasIn = !!A.session;
    A.session = session || null;
    if (!A.session) { A.profile = null; A.tours = []; A.request = null; A.msg = ""; render(); return; }
    if (!wasIn) A.msg = "";
    loadProfile().then(function () {
      var pending = ss("bat2-pending-tour");
      if (pending && B()) {
        ss("bat2-pending-tour", null);
        return saveTour(t("Meine Berlin Tour", "My Berlin tour"), "new", pending).then(function () { A.msg = t("Deine Tour ist gespeichert.", "Your tour is saved."); });
      }
    }).then(function () {
      if (!wasIn && /access_token|type=magiclink/.test(window.BAT2_AUTH_HASH || "") && B()) B().setView("konto");
      render();
    });
  }

  window.BAT2_AUTH_HASH = location.hash;
  if (sb) {
    sb.auth.onAuthStateChange(function (event, session) {
      if (event === "TOKEN_REFRESHED") { A.session = session; return; }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") {
        var go = function () { onSession(session); };
        if (B() && B().isReady) go(); else document.addEventListener("bat2-ready", go, { once: true });
      }
    });
  }
  document.addEventListener("bat2-ready", function () { setTabLabel(); if (B().state.view === "konto") render(); });
})();
