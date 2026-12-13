-- Up Migration

-- Bau aus der Verwaltung (ab 0.84.0, Spec 6.6): Die IT stößt den Bau von Update-Paket und
-- Installations-Stick an; der Bau-Dienst (eigener Container) holt sich den Auftrag mit einem
-- Token, meldet Protokollzeilen und das Ergebnis. Höchstens ein offener Auftrag zugleich.
CREATE TABLE bau_auftraege (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version            text NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  mit_update         boolean NOT NULL,
  mit_installer      boolean NOT NULL,
  status             text NOT NULL DEFAULT 'wartet'
                       CHECK (status IN ('wartet', 'laeuft', 'fertig', 'fehler')),
  meldung            text CHECK (length(meldung) <= 300),
  -- die letzten Zeilen des Baus (höchstens 200 kB, ältere fallen vorne weg)
  log                text NOT NULL DEFAULT '',
  erstellt_von       uuid,
  erstellt_von_name  text NOT NULL,
  erstellt_am        timestamptz NOT NULL DEFAULT now(),
  gestartet_am       timestamptz,
  beendet_am         timestamptz,
  update_pruefung    uuid REFERENCES update_pruefungen (id) ON DELETE SET NULL,
  -- Installations-Stick: Datei in der Bau-Ablage, nach 24 Stunden gelöscht
  installer_datei    text CHECK (installer_datei ~ '^infobildschirme-installer_[0-9]+\.[0-9]+\.[0-9]+\.raw$'),
  installer_groesse  bigint,
  installer_bis      timestamptz,
  CHECK (mit_update OR mit_installer)
);
CREATE UNIQUE INDEX bau_auftraege_ein_offener ON bau_auftraege ((true))
  WHERE status IN ('wartet', 'laeuft');
CREATE INDEX bau_auftraege_zeit_idx ON bau_auftraege (erstellt_am DESC);

-- Anwendung: anlegen, Bau-Dienst (über die Anwendung mit Token) holen und beenden.
GRANT SELECT, INSERT, UPDATE ON bau_auftraege TO signage_rw;
-- Worker: abgelaufene Sticks löschen, hängende Aufträge beenden.
GRANT SELECT, UPDATE (status, meldung, beendet_am, installer_datei, installer_bis)
  ON bau_auftraege TO signage_jobs;

-- Down Migration

DROP TABLE IF EXISTS bau_auftraege;
