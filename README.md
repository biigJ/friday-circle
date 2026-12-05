# Friday Circle

Statische Website für **FRIDAY CIRCLE**. Das Repo ist auf die aktiven Programme reduziert:

- `gogogo` → öffentlich auf [gogogo.social](https://gogogo.social) (Landing, Anmeldung, Cycle, Quiz, Joscha als Trainer)
- `biig Interior` + WGA/Kunst → öffentlich auf [biig.works](https://biig.works) (`/kunst/index.html`)
- `Berlin Architecture Tour`, Kaufen, Kontakt, … → auf [fridaycircle.club](https://www.fridaycircle.club)

Ausgelagerte Projekte wie Balko, Holyprop und Fitness First Social Club liegen nicht mehr in diesem Repo.

## Domains & Inhalts-Architektur

| Domain | Rolle | Deploy |
|--------|--------|--------|
| [fridaycircle.club](https://www.fridaycircle.club) | **Friday Circle Hub** — Ziele, Lösungen, Service, Kaufen, Kontakt, Tour, … | Vercel **`friday-circle`** bei `git push` |
| [biig.works](https://biig.works) | **biig Interior** + **Kunst/WGA** unter `/kunst/` | Vercel **`biig-works`** bei `git push` (Build: `vercel-build-biig.sh`) |
| [gogogo.social](https://gogogo.social) | **gogogo** (Landing + Flows) | Vercel **`gogogo-social`** — `bash scripts/deploy-gogogo-social.sh` |

**Prinzip:** Alles wird hier entwickelt. fridaycircle.club **verlinkt** zu den Marken-Domains; alte FC-URLs **leiten um** (`fc-canonical-redirect.js`).

```bash
git push                              # → fridaycircle.club + biig.works (Vercel)
bash scripts/deploy-gogogo-social.sh  # → gogogo.social (Vercel via gogogo-social repo)
```

GitHub Pages für `biig.works` und `gogogo.social` ist abgeschaltet — nur noch Vercel.

## Lokal öffnen

```bash
cd friday-circle
python3 -m http.server 5173
```

Berlin Architecture Tour (`berlinarchtour.html`):

- **Daten:** `data/berlin-arch-tour.json` ist die einzige Quelle. Pro Projekt: Namen DE/EN, `meta`, `labels`, Texte DE/EN, `photos` (erstes = Kachel), `lat`/`lng`, `region`, `dur` (Minuten vor Ort), `prio` (1 bis 3, Gewicht im Tourplaner), optional `credit`/`creditUrl` für Commons-Fotos. Dazu `dining` mit `meals` (`breakfast`, `lunch`, `dinner`).
- **Logik:** `berlin-arch-tour.js` (Gesamtliste, Modal, Tourplaner mit rund 6 h netto pro Tag, Karte mit OpenStreetMap-Kacheln), Styles in `berlin-arch-tour.css`.
- **Neue Fotos:** nach `assets/berlin-arch-tour/` legen, dann `npm run optimize:images -- --dir assets/berlin-arch-tour`.
- Kein Build-Schritt mehr; der frühere Generator `scripts/build-berlin-arch-tour.mjs` ist entfernt.

```bash
node scripts/build-partial-js.mjs   # wenn site-header.html geändert wurde
```

## Vercel Deployment

Friday Circle ist ein statisches Vercel-Projekt (Framework: Other, kein Build).

**biig.works auf Vercel (geplant):** Build-Skript und Checkliste liegen bereit — [`docs/biig-works-vercel-migration.md`](docs/biig-works-vercel-migration.md), `scripts/vercel-build-biig.sh`, `vercel.biig.json`.

## Medien

- **Hero-Video:** `assets/hero.mp4`
- **gogogo auf Ziele:** `assets/gogogo.mp4`
- **Lösungen:** `assets/loesungen.MOV`
- **biig Interior:** `assets/biigJ-33-kitchen.jpeg`

## Schriften

- **Inter** (Google Fonts) — Logo, Navigation, Überschriften, UI.
- **Georgia** (System) — Fließtext in Hero, Landing-Bridge, Lösungen-Fortsetzung.
