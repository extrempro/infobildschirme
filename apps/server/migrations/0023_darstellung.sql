-- Up Migration

-- Darstellung der Vorlagen (Entscheidung 12/2026): eigene Schriften (WOFF2) als Dateien,
-- Einstellungen unter „darstellung“; eine Änderung baut alle Manifeste neu.
ALTER TABLE dateien DROP CONSTRAINT dateien_mime_check;
ALTER TABLE dateien ADD CONSTRAINT dateien_mime_check
  CHECK (mime ~ '^(image|video)/[a-z0-9.+-]{1,40}$' OR mime = 'font/woff2');

CREATE TRIGGER darstellung_geaendert AFTER INSERT OR UPDATE ON einstellungen
  FOR EACH ROW WHEN (NEW.schluessel = 'darstellung') EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TRIGGER IF EXISTS darstellung_geaendert ON einstellungen;
DELETE FROM einstellungen WHERE schluessel = 'darstellung';
DELETE FROM dateien WHERE mime = 'font/woff2';
ALTER TABLE dateien DROP CONSTRAINT dateien_mime_check;
ALTER TABLE dateien ADD CONSTRAINT dateien_mime_check
  CHECK (mime ~ '^(image|video)/[a-z0-9.+-]{1,40}$');
