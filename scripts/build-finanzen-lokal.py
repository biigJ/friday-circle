#!/usr/bin/env python3
"""Erzeugt die neutrale, rein lokale Finanzen App (apps/finanzen-lokal/index.html)
aus Joschas App (apps/finanzen/index.html).

- keine Datenbank, kein Login: Daten nur im Browser des Geräts (localStorage)
- Content Security Policy verbietet jeden Datenversand (connect-src 'none')
- neutrale Kategorien und Regeln, keine persönlichen Begriffe
- PDF-Bibliotheken eingebettet, nichts wird von fremden Servern geladen
Aufruf: python3 scripts/build-finanzen-lokal.py <jspdf.umd.min.js> <jspdf.plugin.autotable.min.js>
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "apps/finanzen/index.html").read_text(encoding="utf-8")
jspdf = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
autotable = pathlib.Path(sys.argv[2]).read_text(encoding="utf-8")
s = src

def rep(old, new, count=1):
    global s
    if old not in s:
        raise SystemExit("Nicht gefunden: " + old[:80])
    s = s.replace(old, new, count)

def rep_re(pattern, new):
    global s
    s2, n = re.subn(pattern, lambda m: new, s, count=1, flags=re.S)
    if not n:
        raise SystemExit("Muster nicht gefunden: " + pattern[:80])
    s = s2

# ---- Kopf: CSP, kein Supabase, neutrales Icon ----
CSP = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
       "img-src 'self' data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; manifest-src 'self'")
rep('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="' + CSP + '">')
rep_re(r'<script src="https://cdn\.jsdelivr\.net/npm/@supabase/[^"]+"></script>\n?', "")
rep_re(r'<link rel="apple-touch-icon"[^>]*>', '<link rel="apple-touch-icon" href="icon.png">')

# ---- neutrale Kategorien und Regeln ----
RULES = [
  {"c": "Einkommen", "re": "gehalt|lohn|bezüge|honorar|rente|kindergeld|elterngeld|erstattung"},
  {"c": "Lebensmittel", "re": "rewe|edeka|aldi|lidl|netto|penny|kaufland|denns|bio company|alnatura|basic|real,|norma|getränke|getraenke|markt|knuspr|flink|picnic|bäckerei|baeckerei|backwerk|kamps"},
  {"c": "Drogerie & Pflege", "re": "rossmann|dm-drogerie|dm drogerie|müller|mueller|douglas|friseur|kosmetik"},
  {"c": "Restaurant & Café", "re": "restaurant|café|cafe|coffee|kaffee|bistro|pizza|burger|sushi|imbiss|bar |lieferando|wolt|uber eats|starbucks|mcdonald"},
  {"c": "Transport", "re": "bvg|db vertrieb|deutsche bahn|db fernverkehr|bahn|bolt|uber|free now|tier|voi|lime|dott|miles|share now|sixt|tankstelle|aral|shell|esso|total|jet |flixbus|lufthansa|ryanair|easyjet|parken"},
  {"c": "Wohnen", "re": "miete|nebenkosten|hausverwaltung|vattenfall|stadtwerke|gasag|eon|e.on|strom|ikea|hornbach|obi|bauhaus|toom|möbel|moebel"},
  {"c": "Telefon & Internet", "re": "telekom|vodafone|o2 |telefonica|1&1|congstar|fraenk|aldi talk|internet"},
  {"c": "Versicherungen", "re": "versicherung|allianz|huk|ergo|axa|devk|r\\+v|techniker krankenkasse|aok|barmer|dak|krankenkasse|haftpflicht"},
  {"c": "Gesundheit", "re": "apotheke|arzt|ärzt|praxis|zahnarzt|physio|optik|fielmann|labor"},
  {"c": "Online & Abos", "re": "amazon|amzn|netflix|spotify|apple|google|disney|audible|youtube|dazn|icloud|microsoft|adobe|chatgpt|openai"},
  {"c": "Kleidung", "re": "zalando|h&m|zara|uniqlo|cos |about you|primark|c&a|deichmann|snipes|vinted"},
  {"c": "Freizeit", "re": "kino|cinema|cineplex|theater|museum|konzert|eventim|ticket|fitness|urban sports|yoga|schwimmbad|bäder|baeder|buch|thalia|hugendubel"},
  {"c": "Bargeld", "re": "geldautomat|auszahlung|bargeld|ga nr|cash"},
  {"c": "Sparen & Finanzen", "re": "sparplan|depot|trade republic|scalable|comdirect|sparkonto|tagesgeld|zinsen|kontoführung|entgelt|finanzamt|steuer"},
]
for r in RULES: r["f"] = "t"
ORDER = ["Einkommen", "Wohnen", "Lebensmittel", "Drogerie & Pflege", "Restaurant & Café", "Transport",
         "Telefon & Internet", "Versicherungen", "Gesundheit", "Online & Abos", "Kleidung", "Freizeit",
         "Bargeld", "Sparen & Finanzen", "Geschenke", "Urlaub", "Sonstiges"]
EMO = {"Einkommen": "💼", "Wohnen": "🏠", "Lebensmittel": "🥦", "Drogerie & Pflege": "🧴", "Restaurant & Café": "🍽️",
       "Transport": "🚲", "Telefon & Internet": "📱", "Versicherungen": "🛡️", "Gesundheit": "🩺", "Online & Abos": "💻",
       "Kleidung": "👕", "Freizeit": "🎉", "Bargeld": "💶", "Sparen & Finanzen": "🏦", "Geschenke": "🎁", "Urlaub": "✈️",
       "Sonstiges": "📦", "Ohne Kategorie": "❓", "Aufgeteilt": "✂️"}
js = lambda o: json.dumps(o, ensure_ascii=False).replace("<", "\\u003c")
rep_re(r'const DEFAULT_RULES = \[.*?\];\n', "const DEFAULT_RULES = " + js(RULES) + ";\n")
rep_re(r'const CAT_ORDER = \[.*?\];\n', "const CAT_ORDER = " + js(ORDER) + ";\n")
rep_re(r'const EMO = \{.*?\};\n', "const EMO = " + js(EMO) + ";\n")
rep_re(r'const SHOW = \{.*?\};\n', "const SHOW = {};\n")
s = s.replace("Standardregeln aus dem Sheet", "Standardregeln")
s = s.replace('placeholder="z.B. Johan, halbieren"', 'placeholder="z.B. Geschenk, halbieren"')

# ---- Speicher: lokal statt Supabase ----
LOCAL = r'''/* ---------- Speicher: nur dieses Gerät (localStorage) ---------- */
const LKEY = "finanzen-lokal-v1";
function readLocal(){ try { return JSON.parse(localStorage.getItem(LKEY)||"{}"); } catch { return {}; } }
function persist(){
  try { const o=readLocal(); localStorage.setItem(LKEY, JSON.stringify({v:1, months:S.months, own:S.own, backup:o.backup||0, saved:Date.now()})); S.err=null; }
  catch(e){ S.err="Speichern auf diesem Gerät fehlgeschlagen"; toast("Speichern fehlgeschlagen. Bitte jetzt eine Sicherung erstellen.", 8000); }
}
async function load(){ const o=readLocal(); S.months=o.months||{}; S.own=Array.isArray(o.own)?o.own:[]; compile(); S.ready=true; pickDefaults(); render(); }
async function initStore(){
  S.user={email:"lokal"};
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch {}
  await load();
}
async function saveMonth(ym){
  const arr=(S.months[ym]||[]).slice().sort((a,b)=>b.d.localeCompare(a.d));
  S.months[ym]=arr; persist();
}
async function saveOwn(){ compile(); persist(); }
function vLogin(){ return ""; }
function vNewPw(){ return ""; }
'''
rep_re(r'/\* ---------- Speicher: Supabase.*?(?=/\* ---------- CSV ---------- \*/)', LOCAL + "\n")

# ---- Kopfleiste: Abmelden -> Sicherung ----
BAK = ('<button id="bBak" title="Sicherung speichern oder laden"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" '
       'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
       '<path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M8 4v5h7V4"/><rect x="8" y="13" width="8" height="5" rx="1"/>'
       '</svg><span>Sicherung</span></button>')
rep_re(r'<button id="bOut".*?</button>', BAK)
rep_re(r'\$\("#bOut"\)\.addEventListener\([^\n]*\n', "")

# ---- Dialog Sicherung + Willkommen/Datenschutz ----
DLG = '''<dialog id="dlgBak">
  <form method="dialog">
    <b>Sicherung</b>
    <p class="sm mut" style="margin:6px 0 12px" id="bakInfo"></p>
    <div style="display:grid;gap:8px">
      <button type="button" class="pri" data-b="save">Sicherung als Datei speichern</button>
      <label class="btn" for="bakFile" style="text-align:center">Sicherung laden …</label>
      <input id="bakFile" type="file" accept=".json,application/json" hidden>
    </div>
    <p class="sm mut" style="margin:12px 0 0">Die Sicherung ist eine Datei mit allen Umsätzen, Notizen und Begriffen. Leg sie zum Beispiel in iCloud Drive ab. So ziehst du auch vom iPhone auf den Mac um.</p>
    <div class="row" style="margin-top:14px"><button type="button" data-b="wipe" style="color:var(--neg)">Alle Daten löschen</button><span class="sp"></span><button value="cancel">Schließen</button></div>
  </form>
</dialog>

<div id="rot">'''
rep('<div id="rot">', DLG)

INFO = r'''
function vInfo(){
  const own = location.protocol==="file:";
  return `<div class="card">
    <b>Deine Daten bleiben auf diesem Gerät</b>
    <ul class="hl sm" style="margin-top:6px">
      <li>Keine Anmeldung, kein Konto, keine Datenbank im Internet.</li>
      <li>Alles liegt nur im Browser dieses Geräts. Niemand sonst kann es lesen, auch nicht, wer diese Seite gebaut hat.</li>
      <li>Die Seite darf technisch gar keine Daten versenden: Eine Sicherheitsregel im Quelltext (<code>connect-src 'none'</code>) verbietet es dem Browser.</li>
      <li>Selbst prüfen: Flugmodus an, die App funktioniert trotzdem komplett.</li>
    </ul>
  </div>
  <div class="card">
    <b>So geht's los</b>
    <ol class="hl sm" style="margin-top:6px;padding-left:18px">
      <li>Im Online-Banking die Umsätze als CSV-Datei exportieren.</li>
      <li>Oben auf <b>Import</b> tippen und die Datei wählen. Doppelte Umsätze werden erkannt.</li>
      <li>Umsätze ohne Kategorie antippen und eine wählen. Die App merkt sich den Händler für die Zukunft.</li>
      <li>Ab und zu über <b>Sicherung</b> eine Datei speichern.</li>
    </ol>
  </div>
  <div class="card">
    <b>Installieren</b>
    <p class="sm" style="margin:6px 0 4px"><b>iPhone:</b> Diese Seite in Safari öffnen → Teilen-Symbol → „Zum Home-Bildschirm“. Danach immer über das Symbol öffnen, dann bleiben die Daten dauerhaft gespeichert.</p>
    <p class="sm" style="margin:4px 0"><b>Mac / PC:</b> Seite als Lesezeichen speichern${own?"":` oder <a href="./" download="Finanzen.html">als Datei herunterladen</a>. Die Datei läuft per Doppelklick ganz ohne Internet. Daten aus der Web-Version und der Datei sind getrennt, umziehen geht über die Sicherung.`}</p>
    <p class="sm mut" style="margin:8px 0 0">Wichtig: Wer im Browser „Websitedaten löschen“ wählt, löscht auch die Umsätze. Deshalb regelmäßig sichern.</p>
  </div>`;
}
'''
rep("function render(){", INFO + "function render(){")
rep_re(r'if \(!monthKeys\(\)\.length && S\.view!=="rules"\)\{ main\.innerHTML=pre\+`.*?`; return; \}',
       'if (!monthKeys().length && S.view!=="rules"){ main.innerHTML=pre+`<div class="card empty" style="padding:18px">Noch keine Umsätze. Oben auf <b>Import</b> tippen.</div>`+vInfo(); return; }')
# Erinnerung an Sicherung
rep('let pre = S.err ?', 'let pre = (()=>{ const o=readLocal(); const days=(Date.now()-(o.backup||0))/864e5; return allTx().length && days>30 ? `<div class="note row"><span class="sp">${o.backup?`Letzte Sicherung vor ${Math.floor(days)} Tagen.`:"Noch keine Sicherung gespeichert."}</span><button data-act="bak">Sichern</button></div>` : ""; })() + (S.err ?')
rep('Seite später neu öffnen.</div>` : "";', 'Seite später neu öffnen.</div>` : "");')

# Regeln: Konto-Zeile -> Info + Datenschutz
rep_re(r'\n  <div class="card row sm" style="flex-wrap:wrap"><span class="mut sp">Angemeldet als.*?</div>`;', '` + vInfo();')

# Sicherung: Logik
BAKJS = r'''
/* ---------- Sicherung ---------- */
function bakInfo(){ const o=readLocal(); $("#bakInfo").textContent = `${allTx().length.toLocaleString("de-DE")} Umsätze auf diesem Gerät. ` + (o.backup ? `Letzte Sicherung: ${new Date(o.backup).toLocaleDateString("de-DE")}.` : "Noch keine Sicherung gespeichert."); }
function openBak(){ bakInfo(); $("#dlgBak").showModal(); }
$("#bBak").addEventListener("click", openBak);
$("#main").addEventListener("click", e=>{ if (e.target.closest('[data-act="bak"]')) openBak(); });
$("#dlgBak").addEventListener("click", async e=>{
  const b=e.target.closest("[data-b]"); if(!b) return;
  if (b.dataset.b==="save"){
    const blob=new Blob([JSON.stringify({app:"finanzen-lokal", v:1, exported:new Date().toISOString(), months:S.months, own:S.own})], {type:"application/json"});
    await deliver(blob, `Finanzen-Sicherung-${stamp()}.json`);
    const o=readLocal(); o.backup=Date.now(); try{ localStorage.setItem(LKEY, JSON.stringify(o)); }catch{}
    bakInfo(); toast("Sicherung gespeichert"); render();
  }
  if (b.dataset.b==="wipe"){
    $("#dlgBak").close();
    if (!(await ask("Wirklich alle Umsätze, Notizen und Begriffe auf diesem Gerät löschen? Das lässt sich nur mit einer Sicherung rückgängig machen."))) return;
    try{ localStorage.removeItem(LKEY); }catch{} S.months={}; S.own=[]; compile(); render(); toast("Alle Daten gelöscht");
  }
});
$("#bakFile").addEventListener("change", async e=>{
  const f=e.target.files[0]; e.target.value=""; if(!f) return;
  let j; try { j=JSON.parse(await f.text()); } catch { toast("Das ist keine gültige Sicherungsdatei", 5000); return; }
  if (!j || typeof j.months!=="object"){ toast("Das ist keine gültige Sicherungsdatei", 5000); return; }
  const n=Object.values(j.months).flat().length;
  $("#dlgBak").close();
  if (!(await ask(`Sicherung mit ${n.toLocaleString("de-DE")} Umsätzen laden? Die Daten auf diesem Gerät werden dabei ersetzt.`))) return;
  S.months=j.months; S.own=Array.isArray(j.own)?j.own:[]; compile(); persist(); pickDefaults(); render(); toast("Sicherung geladen");
});
'''
rep("\n/* ---------- Export ---------- */", BAKJS + "\n/* ---------- Export ---------- */")

# ---- PDF-Bibliotheken einbetten (kein Nachladen) ----
rep_re(r'if \(!window\.jspdf\)\{ await loadScript\([^\n]*\n', 'if (!window.jspdf || !window.jspdf.jsPDF) throw new Error("PDF-Modul fehlt");\n')
libs = "<script>" + jspdf.replace("</script", "<\\/script") + "</script>\n<script>" + autotable.replace("</script", "<\\/script") + "</script>\n"
idx = s.rindex('<script>\n"use strict";')
s = s[:idx] + libs + s[idx:]

# ---- Reste der Online-Version entfernen ----
s = s.replace("Finanzen-${stamp()}-", "Finanzen-${stamp()}-")
for bad in ["supabase.co", "SB_KEY", "createClient", "Grope", "Johan", "biig.works", "Dieffe"]:
    if bad in s.split('<script>\n"use strict";')[-1]:
        raise SystemExit("Persönlicher/Online-Rest gefunden: " + bad)

out = ROOT / "apps/finanzen-lokal/index.html"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(s, encoding="utf-8")
print("geschrieben:", out, len(s)//1024, "KB")
