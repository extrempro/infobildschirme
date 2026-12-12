-- Up Migration

-- Abschaltzeit am Wegweiser (ab 0.58.0, Entscheidung 12/2026): wie die Gruppe (Vorgabe), eine
-- eigene Zeit oder keine (immer an). Gilt für alle Bildschirme, die den Wegweiser zeigen.
ALTER TABLE wegweiser
  ADD COLUMN abschalt_modus text NOT NULL DEFAULT 'gruppe'
    CHECK (abschalt_modus IN ('gruppe', 'eigen', 'keine')),
  ADD COLUMN abschalt_von time,
  ADD COLUMN abschalt_bis time,
  ADD COLUMN abschalt_wochenende boolean NOT NULL DEFAULT false,
  ADD COLUMN abschalt_verlaengern boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT wegweiser_abschalt_check CHECK (
    (abschalt_modus = 'eigen') = (abschalt_von IS NOT NULL AND abschalt_bis IS NOT NULL)
    AND (abschalt_modus = 'eigen' OR (abschalt_von IS NULL AND abschalt_bis IS NULL))
    AND (abschalt_von IS NULL OR abschalt_von <> abschalt_bis)
  );

-- Down Migration

ALTER TABLE wegweiser
  DROP CONSTRAINT wegweiser_abschalt_check,
  DROP COLUMN abschalt_verlaengern,
  DROP COLUMN abschalt_wochenende,
  DROP COLUMN abschalt_bis,
  DROP COLUMN abschalt_von,
  DROP COLUMN abschalt_modus;
