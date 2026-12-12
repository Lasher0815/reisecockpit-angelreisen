# ReiseCockpit Angelreisen – Teilnehmer-Web-App (iPhone & Browser)

Dieser Ordner enthält ausschließlich die kostenlose **Teilnehmer-Web-App** (PWA für iPhone/Safari & Browser) sowie die Google-Play-Pflichtseiten (`legal.html`, `delete-account.html`).

> **Hinweis:** Das **Reiseleiter-Cockpit** ist bewusst **nicht** Teil dieser GitHub-Pages-Veröffentlichung, sondern exklusiv in der Android-App im Google Play Store enthalten.

## Live-URLs (GitHub Pages)
- **Teilnehmer-App:** `https://lasher0815.github.io/reisecockpit-angelreisen/`
- **Datenschutz & Impressum:** `https://lasher0815.github.io/reisecockpit-angelreisen/legal.html`
- **Konto & Cloud-Daten löschen:** `https://lasher0815.github.io/reisecockpit-angelreisen/delete-account.html`

## Auf dem iPhone als App nutzen
1. Die URL in **Safari** (normaler Tab, nicht *Privat*) öffnen.
2. Über **Teilen (`□↑`) → „Zum Home-Bildschirm“** speichern.
3. Im Tab **Profil → ☁️ Reise-Cloud-Sync** mit E-Mail + Einladungscode vom Reiseleiter beitreten.

## Updates auf GitHub hochladen
1. Nach Änderungen an `ReiseCockpitPlayStore/web/`:
   ```bash
   ./ReiseCockpitPlayStore/sync_gh_pages.sh
   ```
2. Inhalt von `gh-pages/` in das Repository `Lasher0815/reisecockpit-angelreisen` hochladen.
3. **Wichtig (einmalig nach Umstellung auf Teilnehmer-only):** Falls noch alte Dateien `cockpit.html` und `cockpit_cloud_ui.js` (sowie `icons/cockpit-*`) auf GitHub liegen, diese im Repository löschen.
