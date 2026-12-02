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

## Deployment (VPS mit Caddy)

Deployt wird automatisch, ohne dass GitHub Zugriff auf den VPS braucht:

```
push auf main ──► GitHub Actions: check + test ──grün──► Branch `production`
                                                            │
VPS: wichtel-deploy.timer (alle 2 min) ◄── git fetch ───────┘
     └─ baut in releases/<commit>/, Backup, Symlink `current` umstellen, Neustart
```

Schlägt der Build auf dem VPS fehl, läuft die bisherige Version einfach weiter.

### Einmalige Einrichtung

Voraussetzungen: Node.js 22+ unter `/usr/bin/node` (Distributionspaket oder NodeSource, kein
nvm), git, Caddy. Der erste Push auf `main` muss durch die CI
gelaufen sein, damit der Branch `production` existiert.

```sh
# 1. Benutzer und Verzeichnisse
sudo useradd --system --home-dir /opt/weihnachts-wichtel --shell /usr/sbin/nologin wichtel
sudo mkdir -p /opt/weihnachts-wichtel/releases /var/lib/wichtel
sudo chown -R wichtel: /opt/weihnachts-wichtel /var/lib/wichtel

# 2. Repo holen (öffentlich, daher ohne Schlüssel) und erste Version bauen
sudo -u wichtel git clone --bare https://github.com/<user>/weihnachts-wichtel.git /opt/weihnachts-wichtel/repo
sudo -u wichtel git -C /opt/weihnachts-wichtel/repo show production:deploy/deploy.sh > /tmp/deploy.sh
sudo -u wichtel env RESTART=true bash /tmp/deploy.sh

# 3. Neustart-Recht für das Deploy-Skript (nur dieser eine Befehl)
cd /opt/weihnachts-wichtel/current
sudo install -m 440 deploy/sudoers-wichtel /etc/sudoers.d/wichtel && sudo visudo -c

# 4. Domain in deploy/wichtel.service (ORIGIN) eintragen, dann Dienste installieren
sudo cp deploy/wichtel.service deploy/wichtel-deploy.service deploy/wichtel-deploy.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now wichtel wichtel-deploy.timer

# 5. Tägliches Backup
echo '0 3 * * * /opt/weihnachts-wichtel/current/deploy/backup.sh' | sudo crontab -u wichtel -
```

Den Inhalt von `deploy/Caddyfile` (mit deiner Domain) in die Caddy-Konfiguration übernehmen
und `sudo systemctl reload caddy`. Caddy kümmert sich um HTTPS.

**Wichtig:** `ORIGIN` muss exakt der öffentlichen URL entsprechen, sonst lehnt SvelteKit
Formular-Absendungen ab (CSRF-Schutz).

Die angepasste `wichtel.service` liegt nur in `/etc/systemd/system/`. Änderungen an der Datei
im Repo musst du von Hand übernehmen. Das gilt auch für die beiden `wichtel-deploy.*`-Dateien.

### Im Betrieb

```sh
journalctl -u wichtel-deploy -f      # Deploy-Log
journalctl -u wichtel -f             # App-Log
sudo -u wichtel /opt/weihnachts-wichtel/current/deploy/deploy.sh --force   # Deploy erzwingen
```

**Rollback:** Die letzten 3 Versionen liegen in `/opt/weihnachts-wichtel/releases/`.
```sh
sudo -u wichtel ln -sfn /opt/weihnachts-wichtel/releases/<commit> /opt/weihnachts-wichtel/current
sudo systemctl restart wichtel
```
Diese Version bleibt aktiv, bis ein neuer Commit auf `production` landet. Ein fehlgeschlagener Build wird
nicht automatisch wiederholt (Marker `releases/<commit>.failed`), sondern erst beim nächsten
Commit oder mit `--force`.

Backups liegen in `/var/lib/wichtel/backups/` (30 Tage, plus eins vor jedem Deploy). Am besten
zusätzlich regelmäßig vom Server wegkopieren.

## Nächstes Jahr

Auf `/admin` → „Wichteln 20xx starten“. Alle beginnen mit leerer Liste, alte Jahre bleiben
in der Datenbank.
