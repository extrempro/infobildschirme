-- Up Migration

-- bildschirme.ring war seit 0003 vorgesehen, wurde aber nie benutzt; der Update-Ring steht seit
-- 0011 in update_ring. Zwei Spalten mit derselben Bedeutung führen zu Fehlern beim Lesen.
ALTER TABLE bildschirme DROP COLUMN ring;

-- Down Migration

ALTER TABLE bildschirme ADD COLUMN ring smallint NOT NULL DEFAULT 2 CHECK (ring BETWEEN 0 AND 2);
