-- Up Migration

-- Datensicherung (Spec 12.2): Läufe des Workers. Der Worker schreibt als Eigentümer (er braucht
-- pg_dump ohnehin); die Anwendung liest und fordert „Jetzt sichern“ an (nur IT).
CREATE TABLE sicherungen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  art           text NOT NULL CHECK (art IN ('geplant', 'hand', 'kommando')),
  status        text NOT NULL DEFAULT 'angefordert'
                  CHECK (status IN ('angefordert', 'laeuft', 'ok', 'fehler', 'geloescht')),
  -- voll: alle Dateien; inkrementell: nur neue seit dem letzten Lauf
  umfang        text CHECK (umfang IN ('voll', 'inkrementell')),
  ordner        text UNIQUE CHECK (ordner ~ '^[0-9]{8}-[0-9]{6}-[0-9]+$'),
  angefordert_von uuid,
  gestartet_am  timestamptz,
  beendet_am    timestamptz,
  groesse_db    bigint CHECK (groesse_db >= 0),
  dateien_anzahl integer CHECK (dateien_anzahl >= 0),
  groesse_dateien bigint CHECK (groesse_dateien >= 0),
  ausser_haus   boolean NOT NULL DEFAULT false,
  meldung       text CHECK (length(meldung) <= 300),
  erstellt_am   timestamptz NOT NULL DEFAULT now()
);
-- Höchstens eine offene Anforderung und ein laufender Lauf.
CREATE UNIQUE INDEX sicherungen_offen_idx ON sicherungen ((true))
  WHERE status IN ('angefordert', 'laeuft');

-- Welche Datei in welchem Lauf gesichert ist (für inkrementelle Läufe).
CREATE TABLE sicherung_dateien (
  sha256   text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  lauf_id  uuid NOT NULL REFERENCES sicherungen (id) ON DELETE CASCADE
);
CREATE INDEX sicherung_dateien_lauf_idx ON sicherung_dateien (lauf_id);

ALTER TABLE sicherungen ENABLE ROW LEVEL SECURITY;
CREATE POLICY sicherungen_it ON sicherungen FOR SELECT TO signage_rw USING (app_voll());
CREATE POLICY sicherungen_anfordern ON sicherungen FOR INSERT TO signage_rw
  WITH CHECK (app_voll() AND status = 'angefordert' AND art = 'hand');
GRANT SELECT ON sicherungen TO signage_rw;
GRANT INSERT (art, status, angefordert_von) ON sicherungen TO signage_rw;

-- Down Migration

DROP TABLE IF EXISTS sicherung_dateien;
DROP TABLE IF EXISTS sicherungen;
DELETE FROM einstellungen WHERE schluessel = 'sicherung';
