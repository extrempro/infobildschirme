-- Up Migration

-- Diagnose (Spec 6.3, Schritt 4): Testbild und Display aus/an per HDMI-CEC.
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an'));

-- Down Migration

DELETE FROM befehle WHERE art IN ('testbild', 'display_aus', 'display_an');
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs'));
