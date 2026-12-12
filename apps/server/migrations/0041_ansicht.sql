-- Up Migration

-- „Ansicht als …“ (ab 0.65.0, Entscheidung 12/2026): Die IT sieht die App nur lesend aus Sicht
-- eines anderen Kontos oder einer Rolle. Die Ansicht hängt an der Sitzung der IT und endet
-- spätestens nach 30 Minuten oder mit der Sitzung.
ALTER TABLE sitzungen
  ADD COLUMN ansicht_benutzer uuid REFERENCES benutzer (id) ON DELETE SET NULL,
  ADD COLUMN ansicht_rollen jsonb CHECK (ansicht_rollen IS NULL OR jsonb_typeof(ansicht_rollen) = 'array'),
  ADD COLUMN ansicht_bis timestamptz,
  ADD CONSTRAINT sitzungen_ansicht_check CHECK (
    (ansicht_benutzer IS NULL OR ansicht_rollen IS NULL)
    AND (ansicht_bis IS NOT NULL OR (ansicht_benutzer IS NULL AND ansicht_rollen IS NULL))
  );

-- Down Migration

ALTER TABLE sitzungen
  DROP CONSTRAINT sitzungen_ansicht_check,
  DROP COLUMN ansicht_bis,
  DROP COLUMN ansicht_rollen,
  DROP COLUMN ansicht_benutzer;
