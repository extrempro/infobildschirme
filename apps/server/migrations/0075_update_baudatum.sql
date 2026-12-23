-- Up Migration

-- Baudatum je Image (ab 0.139.0) aus inhalt.json im Paket, für Verwaltung › Updates: Kernel und
-- Bootloader kommen nur mit einem Image, ein altes Baudatum heißt also alter Kernel.
-- NULL = Agent-Paket oder vor 0.139.0 gebaut.
ALTER TABLE image_updates ADD COLUMN gebaut_am timestamptz;

-- Down Migration

ALTER TABLE image_updates DROP COLUMN gebaut_am;
