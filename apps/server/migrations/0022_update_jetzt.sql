-- Up Migration

-- Update sofort einspielen (Entscheidung 12/2026): Befehl „update_jetzt“ an den Agent.
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt'));

-- Nicht freigegebene Updates und fehlgeschlagene Prüfungen löschen (nur IT, Entscheidung 12/2026).
GRANT DELETE ON image_updates, update_pruefungen TO signage_rw;

-- Down Migration

REVOKE DELETE ON image_updates, update_pruefungen FROM signage_rw;

DELETE FROM befehle WHERE art = 'update_jetzt';
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an'));
