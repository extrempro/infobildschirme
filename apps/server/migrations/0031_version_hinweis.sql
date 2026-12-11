-- Up Migration

-- Was ein älterer Player gegenüber einem aktuellen auslässt (Spec 6.6): Folien, Zeitplan-
-- Einträge, ab welcher Version alles läuft. Der Worker schreibt es beim Bauen der Manifeste;
-- Flotte, Diagnose und Playlist-Seite zeigen es als Hinweis.
ALTER TABLE manifeste ADD COLUMN version_hinweis jsonb
  CHECK (version_hinweis IS NULL OR jsonb_typeof(version_hinweis) = 'object');

-- Down Migration

ALTER TABLE manifeste DROP COLUMN IF EXISTS version_hinweis;
