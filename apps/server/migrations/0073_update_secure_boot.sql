-- Up Migration

-- Secure-Boot-Zertifikat je Update (ab 0.126.0): Name, Ablaufdatum und Fingerabdruck aus
-- secure-boot.pem im Paket, für Verwaltung › Updates. NULL = Paket ohne Zertifikat (unsigniert
-- oder vor 0.126.0 gebaut).
ALTER TABLE image_updates ADD COLUMN secure_boot jsonb
  CHECK (secure_boot IS NULL OR jsonb_typeof(secure_boot) = 'object');

-- Down Migration

ALTER TABLE image_updates DROP COLUMN secure_boot;
