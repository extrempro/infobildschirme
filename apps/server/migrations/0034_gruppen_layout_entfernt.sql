-- Up Migration

-- Layouts und Zonen je Gruppe entfallen (Entscheidung 12/2026): Zonen gehören künftig zur
-- Folienart „Seite“. Alle Gruppen spielen im Vollbild.
ALTER TABLE gruppen DROP COLUMN IF EXISTS layout_fuss, DROP COLUMN IF EXISTS layout_seite,
  DROP COLUMN IF EXISTS layout;

-- Down Migration

ALTER TABLE gruppen
  ADD COLUMN layout text NOT NULL DEFAULT 'vollbild'
    CHECK (layout IN ('vollbild', 'vollbild_fuss', 'seitenleiste', 'geteilt')),
  ADD COLUMN layout_seite text NOT NULL DEFAULT 'heute'
    CHECK (layout_seite IN ('heute', 'uhr', 'woche')),
  ADD COLUMN layout_fuss text[] NOT NULL DEFAULT '{uhr}'
    CHECK (layout_fuss <@ ARRAY['uhr', 'vorstellung', 'web', 'logo']::text[]);
