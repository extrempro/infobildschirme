-- Up Migration

-- Geräteart (Touch-Terminals, Teil Verwaltung): Ein Bildschirm zeigt nur Inhalte, ein Terminal
-- lässt sich zusätzlich bedienen. Das Profil sagt, was es öffnet; bisher gibt es nur „intranet“
-- mit der Adresse seiner Terminalansicht. Profil und Adresse gehören immer zu einem Terminal.
-- Nicht im Manifest, solange der Player es nicht kennt (ältere lehnen unbekannte Felder ab),
-- deshalb bleibt der Trigger bildschirme_geaendert unverändert.
ALTER TABLE bildschirme
  ADD COLUMN geraeteart text NOT NULL DEFAULT 'bildschirm'
    CHECK (geraeteart IN ('bildschirm', 'terminal')),
  ADD COLUMN terminal_profil text CHECK (terminal_profil IN ('intranet')),
  ADD COLUMN terminal_adresse text
    CHECK (terminal_adresse ~ '^https://' AND length(terminal_adresse) <= 500);
ALTER TABLE bildschirme ADD CONSTRAINT bildschirme_terminal_check
  CHECK ((geraeteart = 'terminal') = (terminal_profil IS NOT NULL)
     AND (geraeteart = 'terminal') = (terminal_adresse IS NOT NULL));

-- Down Migration

ALTER TABLE bildschirme DROP CONSTRAINT IF EXISTS bildschirme_terminal_check;
ALTER TABLE bildschirme
  DROP COLUMN terminal_adresse,
  DROP COLUMN terminal_profil,
  DROP COLUMN geraeteart;
