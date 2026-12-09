-- Up Migration

-- Verwaltung › Updates (Spec 6.6, Schritt 5): Hochladen über die Verwaltung. Die Anwendung
-- legt das Paket (tar) im Eingang des Medienspeichers ab und trägt eine Prüfung ein; der
-- Worker prüft, signiert und legt das Update an.
CREATE TABLE update_pruefungen (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Datei im Eingang des Medienspeichers
  datei              text NOT NULL UNIQUE CHECK (datei ~ '^[0-9a-f-]{36}\.part$'),
  dateiname          text NOT NULL CHECK (length(dateiname) BETWEEN 1 AND 200),
  groesse            bigint NOT NULL CHECK (groesse > 0),
  -- SHA-256 des hochgeladenen Pakets, zum Abgleich mit dem Bau
  sha256             text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  status             text NOT NULL DEFAULT 'pruefen' CHECK (status IN ('pruefen', 'ok', 'fehler')),
  meldung            text CHECK (length(meldung) <= 300),
  version            text CHECK (version ~ '^[A-Za-z0-9._][A-Za-z0-9._-]{0,12}$'),
  erstellt_von       uuid,
  erstellt_von_name  text,
  erstellt_am        timestamptz NOT NULL DEFAULT now(),
  geprueft_am        timestamptz
);
CREATE INDEX update_pruefungen_offen_idx ON update_pruefungen (erstellt_am) WHERE status = 'pruefen';

-- Neue Prüfung an den Worker melden.
CREATE FUNCTION update_pruefung_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('signage_updates', NEW.id::text);
  RETURN NULL;
END
$$;
CREATE TRIGGER update_pruefung_neu AFTER INSERT ON update_pruefungen
  FOR EACH ROW EXECUTE FUNCTION update_pruefung_melden();

-- Anwendung (nur Recht Verwaltung, geprüft im Server): Prüfung eintragen, freigeben.
GRANT SELECT, INSERT ON update_pruefungen TO signage_rw;
GRANT UPDATE (ring, freigegeben_am) ON image_updates TO signage_rw;
-- Worker: prüfen und Update anlegen.
GRANT SELECT, UPDATE (status, meldung, version, geprueft_am) ON update_pruefungen TO signage_jobs;
GRANT INSERT ON image_updates TO signage_jobs;

-- Down Migration

DROP TRIGGER IF EXISTS update_pruefung_neu ON update_pruefungen;
DROP FUNCTION IF EXISTS update_pruefung_melden();
DROP TABLE IF EXISTS update_pruefungen;
REVOKE UPDATE (ring, freigegeben_am) ON image_updates FROM signage_rw;
REVOKE INSERT ON image_updates FROM signage_jobs;
