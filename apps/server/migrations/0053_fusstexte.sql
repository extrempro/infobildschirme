-- Up Migration

-- Texte in der Fußleiste (ab 0.89.0): bis zu drei Texte mit Symbol, „wichtig“ mit Enddatum,
-- Wechsel nach der Uhr; Aufteilung „drei Plätze“ oder „ganze Leiste“; Lauftext nur, wenn
-- die Fußleiste ihn erlaubt (für Innenräume). Inhalt der Texte im Programm geprüft.
ALTER TABLE fussleisten
  ADD COLUMN aufteilung text NOT NULL DEFAULT 'plaetze' CHECK (aufteilung IN ('plaetze', 'ganz')),
  ADD COLUMN texte jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(texte) = 'array' AND jsonb_array_length(texte) <= 3),
  ADD COLUMN takt_s integer NOT NULL DEFAULT 10 CHECK (takt_s IN (8, 10, 15, 20)),
  ADD COLUMN lauftext boolean NOT NULL DEFAULT false;

-- Down Migration

ALTER TABLE fussleisten
  DROP COLUMN IF EXISTS lauftext,
  DROP COLUMN IF EXISTS takt_s,
  DROP COLUMN IF EXISTS texte,
  DROP COLUMN IF EXISTS aufteilung;
UPDATE fussleisten SET plaetze = (
  SELECT jsonb_agg(CASE WHEN x = '"text"'::jsonb THEN '"leer"'::jsonb ELSE x END ORDER BY i)
    FROM jsonb_array_elements(plaetze) WITH ORDINALITY AS e (x, i)
);
