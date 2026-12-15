-- Up Migration

-- Display prüfen (ab 0.105.0): Befehl „display_pruefen“ – Steuerung über RS232 (Samsung MDC)
-- und HDMI-CEC feststellen.
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('selbsttest', 'neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt', 'prozesse',
                 'display_pruefen'));

-- Down Migration

DELETE FROM befehle WHERE art = 'display_pruefen';
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('selbsttest', 'neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt', 'prozesse'));
