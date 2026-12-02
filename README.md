# 🎄 Weihnachts-Wichtel

Familien-Webapp für die Geschenkeplanung: Jede Person pflegt bis zu einem Stichtag ihre
Wunschliste. Die anderen stimmen ab, kommentieren und wählen gemeinsam Geschenke im Wert
des Budgets (Standard 120 €) aus. Die beschenkte Person sieht nie, was für sie geplant wird.

## Ablauf

1. **Wünsche eintragen** bis zum Wunschlisten-Stichtag (danach ist die eigene Liste gesperrt)
2. **Abstimmen & auswählen**: 👍 pro Wunsch, Wünsche auswählen (Summe gegenüber Budget),
   Kommentare pro Wunsch und allgemein pro Person, Auswahl „beschließen“ (sperrt die Auswahl)
3. **Einkaufen**: pro ausgewähltem Wunsch trägt sich eine Person als Käufer ein und hakt
   „gekauft“ ab. Die eigene Einkaufsliste steht auf der Übersicht.

Alle Schenkenden dürfen auswählen und beschließen. Der Beschluss lässt sich wieder aufheben.

## Entwicklung

```sh
npm install
npm run dev        # http://localhost:5173
npm run check      # Typecheck
npm test           # Build + Ende-zu-Ende-Smoke-Test (inkl. Spoiler-Schutz)
```

Beim ersten Aufruf leitet die App auf `/einrichtung` um, dort legst du das Admin-Konto an.
Weitere Personen lädst du auf `/admin` ein: Die App erzeugt einen Einladungslink (14 Tage
gültig), den du per WhatsApp oder Mail weitergibst. Dieselbe Funktion dient als
Passwort-Reset.

Die Datenbank liegt standardmäßig in `data/wichtel.db` (über `DATABASE_PATH` änderbar).

## Deployment (Docker, z. B. mit Dockge, hinter Caddy)

Gebaut wird in der CI, auf dem VPS braucht es nur Docker:

```
push auf main ──► GitHub Actions: check + test ──grün──► Image ghcr.io/juvaud/weihnachts-wichtel:latest
                                                                  │
VPS: update.sh per Cron (alle 5 min) ◄── docker compose pull ─────┘
     └─ nur bei neuem Image: Backup der Datenbank, Container neu erstellen
```

GitHub braucht keinen Zugang zum VPS, und der VPS braucht keine Zugangsdaten für die Registry
(das Image ist öffentlich).

### Einmalige Einrichtung

1. **Image öffentlich?** Das Paket übernimmt normalerweise die Sichtbarkeit des öffentlichen
   Repos. Falls `docker pull ghcr.io/juvaud/weihnachts-wichtel` auf dem VPS „denied“ meldet: auf
   GitHub unter *Packages → weihnachts-wichtel → Package settings → Change visibility → Public*.

2. **Stack anlegen** (Dockge verwaltet Stacks unter `/opt/stacks/`):
   ```sh
   sudo mkdir -p /opt/stacks/weihnachts-wichtel/data
   cd /opt/stacks/weihnachts-wichtel
   sudo chown 1000:1000 data      # die App läuft im Container als uid 1000
   sudo curl -fsSLo compose.yaml https://raw.githubusercontent.com/juvaud/weihnachts-wichtel/main/deploy/compose.yaml
   sudo curl -fsSLo update.sh https://raw.githubusercontent.com/juvaud/weihnachts-wichtel/main/deploy/update.sh
   sudo chmod +x update.sh
   sudo ./update.sh               # zieht das Image und startet den Container
   ```
   Danach erscheint der Stack in Dockge, `docker ps` zeigt `wichtel` nach einigen Sekunden als
   `healthy`.

3. **Caddy** (Block aus `deploy/Caddyfile`):
   - Caddy direkt auf dem Host: `reverse_proxy 127.0.0.1:3000`, so wie in `compose.yaml` vorgesehen.
   - Caddy als Container: In `compose.yaml` `ports` entfernen, das Netzwerk von Caddy eintragen
     (Kommentar in der Datei) und `reverse_proxy wichtel:3000` verwenden.

4. **Automatische Updates (optional):** Dockge aktualisiert nicht von selbst. Ohne Automatik
   klickst du nach einem Push in Dockge auf *Update*. Automatisch geht es mit `deploy/update.sh`:
   Es liegt nach Schritt 2 schon neben der `compose.yaml`, du trägst es nur als root-Cronjob ein (`sudo crontab -e`). Es prüft alle 5 Minuten auf ein neues
   Image und macht vor jedem Update ein Backup:
   ```
   */5 * * * * /opt/stacks/weihnachts-wichtel/update.sh >> /var/log/wichtel-update.log 2>&1
   0 3 * * *   docker exec wichtel node scripts/backup.js >> /var/log/wichtel-update.log 2>&1
   ```

**Wichtig:** `ORIGIN` in `compose.yaml` muss exakt der öffentlichen URL entsprechen, sonst lehnt
SvelteKit Formular-Absendungen ab (CSRF-Schutz).

### Im Betrieb

- **Logs:** `docker logs -f wichtel` und `/var/log/wichtel-update.log`
- **Backups:** `/opt/stacks/weihnachts-wichtel/data/backups/` (30 Tage, plus eins vor jedem
  Update durch `update.sh`). Am besten zusätzlich regelmäßig vom Server wegkopieren.
- **Rollback:** In `compose.yaml` (z. B. in Dockge) `:latest` durch einen älteren Stand ersetzen,
  etwa `:sha-ff2742a` (alle Tags stehen unter *Packages* auf GitHub), dann *Update* in Dockge. Solange
  dort kein `latest` steht, bleibt diese Version aktiv.
- **Änderungen an `compose.yaml` oder `update.sh` im Repo** werden nicht automatisch übernommen,
  die Dateien auf dem VPS bei Bedarf neu herunterladen.

## Nächstes Jahr

Auf `/admin` → „Wichteln 20xx starten“. Alle beginnen mit leerer Liste, alte Jahre bleiben
in der Datenbank.
