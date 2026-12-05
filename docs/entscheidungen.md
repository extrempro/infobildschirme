# Technische Entscheidungen

Kurze Begründungen für Entscheidungen, die die Spec offen lässt. Neueste oben.

## 2026-12 – Migrationswerkzeug: node-pg-migrate mit reinen SQL-Dateien

- **Entscheidung:** `node-pg-migrate` (MIT, aktiv gepflegt), Migrationen als `.sql`-Dateien in `apps/server/migrations` mit den Abschnitten `-- Up Migration` und `-- Down Migration`.
- **Warum:**
  - RLS-Richtlinien, Trigger und Funktionen lassen sich in reinem SQL am klarsten schreiben und prüfen; kein ORM-Dialekt dazwischen.
  - Nutzt den Treiber `pg`, den Server und pg-boss ohnehin brauchen – keine zweite Datenbankbibliothek.
  - Advisory Lock: Server und Worker können gleichzeitig starten, ohne dass Migrationen doppelt laufen.
  - Alle offenen Migrationen laufen in einer Transaktion; die Reihenfolge wird geprüft.
  - Programmatisch aufrufbar (Worker beim Start, Tests je Testdatenbank).
- **Verworfen:** dbmate (eigenes Binary im Image), Drizzle/Kysely-Migrationen (TypeScript-DSL statt SQL), eigenes Skript (Sperre und Buchführung selbst bauen).

## 2026-12 – Wer migriert: der Worker beim Start

- Der Worker meldet sich als Eigentümer der Datenbank an und wendet beim Start alle offenen Migrationen an. Der Server meldet sich mit der Rolle `signage_app` an, die keine Eigentümerrechte hat und deshalb der RLS unterliegt.
- So bleibt es bei den drei Diensten `server`, `worker`, `db`. Die Hintergrundaufträge (pg-boss) kommen in Phase 4 in denselben Worker.

## 2026-12 – Datenbankrollen

| Rolle | Anmeldung | Zweck |
|---|---|---|
| `signage_owner` | ja | Eigentümer, nur Migrationen (Worker) |
| `signage_rw` | nein | Rechte der Anwendung (Lesen/Schreiben, Protokoll nur anhängen) |
| `signage_jobs` | nein | Zusätzliche Rechte für Aufträge (z. B. Protokoll bereinigen) |
| `signage_app` | ja | Anmeldung des Servers, Mitglied von `signage_rw` |

Ab Phase 4 bekommt der Worker für die Aufträge eine eigene Anmelde-Rolle mit `signage_rw` und `signage_jobs`.

## 2026-12 – Bereichskontext

- Je Anfrage `set_config('app.bereiche', '{uuid,…}', true)` und `set_config('app.voll', 'on'|'off', true)` am Anfang einer Transaktion (`withContext`). Die Werte gelten nur bis zum Ende der Transaktion.
- `app.voll` steht für die Rolle Verwaltung (IT) und gibt zusätzlich Zugriff auf Einträge ohne Bereich (z. B. Anmeldungen im Protokoll) und auf das Ändern von Rollen.

## 2026-12 – Versionen

- TypeScript 6.0 statt 7.0: `typescript-eslint` unterstützt TypeScript 7 noch nicht.
- SvelteKit 3: Konfiguration im Vite-Plugin (`vite.config.ts`), kein `svelte.config.js`; Pfad-Alias über Subpath-Imports (`#lib/*` in `package.json`), den auch Node direkt versteht (Worker).
- Node 24 führt TypeScript-Dateien direkt aus (Type Stripping); der Worker braucht deshalb keinen Build.
