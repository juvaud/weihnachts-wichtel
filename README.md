# 🎄 Weihnachts-Wichtel

Familien-Webapp für die Geschenkeplanung: Jede Person pflegt bis zu einem Stichtag ihre
Wunschliste. Die anderen stimmen ab, kommentieren und wählen gemeinsam Geschenke im Wert
des Budgets (Standard 120 €) aus. Die beschenkte Person sieht nie, was für sie geplant wird.

## Ablauf

1. **Wünsche eintragen** bis zum Wunschlisten-Stichtag (danach kann man noch ergänzen und ändern, aber nichts mehr löschen)
2. **Abstimmen & auswählen**: 👍/👎 pro Wunsch, Wünsche auswählen (Summe gegenüber Budget),
   Kommentare pro Wunsch und allgemein pro Person, Auswahl „beschließen“ (sperrt die Auswahl).
   Die Schenkenden können eigene Ideen ergänzen (z. B. Gutscheine), die der Beschenkte nie sieht.
3. **Einkaufen**: pro ausgewähltem Wunsch trägt sich eine Person als Käufer ein und hakt
   „gekauft“ mit dem bezahlten Betrag ab. Die eigene Einkaufsliste steht auf der Übersicht.
4. **Abrechnung** (im Admin abschaltbar): jeder Einkauf wird gleichmäßig auf alle Schenkenden
   der Person verteilt; jeder sieht, wem er was überweist. Überweisungen anderer bleiben
   verborgen, damit niemand ausrechnen kann, was für ihn ausgegeben wurde.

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

## Deployment (Docker mit Dockge, hinter Caddy)

Gebaut wird in der CI, auf dem VPS braucht es nur Docker:

```
push auf main ──► GitHub Actions: check + test ──grün──► Image ghcr.io/juvaud/weihnachts-wichtel:latest
                                                                  │
Dockge: Stack "weihnachts-wichtel" ◄──────── Update-Knopf ────────┘
Caddy:  wichteln.bit-lager.de ──► wichtel:3000 (Netzwerk caddy_net)
```

### Einrichtung

1. **Stack in Dockge:** *+ Compose*, Name `weihnachts-wichtel`, Inhalt von
   `deploy/compose.yaml` einfügen, *Deploy*. Die Datenbank liegt im Volume `wichtel-data`.
2. **Caddy:** Block aus `deploy/Caddyfile` ins Caddyfile übernehmen und Caddy neu laden.
3. `https://wichteln.bit-lager.de` öffnen und auf `/einrichtung` sofort das Admin-Konto anlegen.

**Wichtig:** `ORIGIN` in `compose.yaml` muss exakt der öffentlichen URL entsprechen, sonst lehnt
SvelteKit Formular-Absendungen ab (CSRF-Schutz).

### Im Betrieb

- **Update:** Nach einem grünen CI-Lauf in Dockge beim Stack auf *Update* klicken.
- **Logs:** in Dockge oder `docker logs -f wichtel`
- **Backup:** `docker exec wichtel node scripts/backup.js` schreibt nach `/data/backups/`
  (30 Tage). Täglich per root-Cronjob (`sudo crontab -e`):
  `0 3 * * * docker exec wichtel node scripts/backup.js`.
  Vom Server holen: `docker cp wichtel:/data/backups ./wichtel-backups`
- **Bilder** zu Wünschen liegen in `/data/bilder/` (gleiches Volume, nicht im Datenbank-Backup).
  Mitsichern: `docker cp wichtel:/data/bilder ./wichtel-bilder`
- **Rollback:** In der Compose `:latest` durch einen älteren Stand ersetzen, z. B.
  `:sha-6f3a78a` (alle Tags unter *Packages* auf GitHub), dann *Deploy*.

## Nächstes Jahr

Auf `/admin` → „Wichteln 20xx starten“. Alle beginnen mit leerer Liste, alte Jahre bleiben
in der Datenbank.
