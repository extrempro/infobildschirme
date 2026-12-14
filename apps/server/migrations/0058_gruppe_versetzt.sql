-- Up Migration

-- „Versetzt abspielen“ je Gruppe: Jeder Bildschirm beginnt an einer anderen Folie, nach
-- der Uhr ausgerichtet. Die Reihenfolge der Bildschirme (Startfolie) steht an der Gruppe,
-- damit die Redaktion sie ändern kann (Recht auf die Gruppe, nicht auf die Bildschirme).
-- Bildschirme, die nicht in der Liste stehen, kommen nach ihrer Nummer ans Ende.
ALTER TABLE gruppen
  ADD COLUMN versetzt boolean NOT NULL DEFAULT false,
  ADD COLUMN reihenfolge uuid[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(reihenfolge) <= 200);

-- Down Migration

ALTER TABLE gruppen DROP COLUMN IF EXISTS reihenfolge, DROP COLUMN IF EXISTS versetzt;
