-- Up Migration

-- Bildschirm ausmustern (Entscheidung 12/2026): das Gerät wird mit Grund „ausgemustert“ gesperrt.
ALTER TABLE zertifikat_sperren DROP CONSTRAINT zertifikat_sperren_grund_check;
ALTER TABLE zertifikat_sperren ADD CONSTRAINT zertifikat_sperren_grund_check
  CHECK (grund IN ('gesperrt', 'ersetzt', 'getauscht', 'ausgemustert'));

-- Down Migration

ALTER TABLE zertifikat_sperren DROP CONSTRAINT zertifikat_sperren_grund_check;
ALTER TABLE zertifikat_sperren ADD CONSTRAINT zertifikat_sperren_grund_check
  CHECK (grund IN ('gesperrt', 'ersetzt', 'getauscht'));
