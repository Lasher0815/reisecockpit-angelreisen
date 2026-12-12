# ReiseCockpit – iPhone & Web-Testversion (GitHub Pages)

Dieser Ordner enthält ausschließlich die Web-/PWA-Dateien von `ReiseCockpitPlayStore` (Rollenwahl: **Reiseleiter** & **Teilnehmer**, Supabase Cloud-Sync + Offline-First).

## Auf GitHub Pages veröffentlichen (3 Schritte)

1. Auf **github.com** ein neues **Public**-Repository anlegen (z. B. `reisecockpit-angelreisen`).
2. Alle Dateien aus diesem Ordner (`gh-pages/`) in den `main`-Branch hochladen – entweder im Browser (*Add file → Upload files*) oder per Terminal:
   ```bash
   cd /home/ralph/KI/Frontend/ReiseCockpitPlayStore/gh-pages
   git init -b main
   git add .
   git commit -m "Initial ReiseCockpit iPhone Test PWA"
   git remote add origin https://github.com/<DEIN-GITHUB-NAME>/<REPO-NAME>.git
   git push -u origin main
   ```
3. Im Repository unter **Settings → Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` → **Save**

Nach ca. 1 Minute ist die App erreichbar unter:
`https://<DEIN-GITHUB-NAME>.github.io/<REPO-NAME>/`

## Auf dem iPhone installieren & testen
1. Die URL in **Safari** (normaler Tab, nicht *Privat*) öffnen.
2. Über **Teilen (`□↑`) → „Zum Home-Bildschirm“** ablegen und über das neue App-Symbol starten.
3. Rolle wählen (*Reiseleiter* oder *Teilnehmer*) und unter **☁️ Reise-Cloud-Sync** mit E-Mail + Code anmelden.

## Spätere Updates einspielen
Nach Änderungen an `ReiseCockpitPlayStore/web/`:
```bash
./ReiseCockpitPlayStore/sync_gh_pages.sh
```
Danach `gh-pages/` erneut committen & pushen (oder auf GitHub hochladen).
