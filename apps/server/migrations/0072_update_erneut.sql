-- Up Migration

-- Update erneut versuchen (ab 0.122.0): Befehl „update_erneut“ – das Gerät vergisst den Fehler
-- oder das Zurücksetzen einer Version und versucht sie erneut.
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('selbsttest', 'neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt', 'prozesse',
                 'display_pruefen', 'update_erneut'));

-- Down Migration

DELETE FROM befehle WHERE art = 'update_erneut';
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('selbsttest', 'neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt', 'prozesse',
                 'display_pruefen'));
