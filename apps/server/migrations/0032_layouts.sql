-- Up Migration

-- Layouts und Zonen je Gruppe (Spec 7.3): feste Auswahl statt eigener Tabelle, je Layout
-- eine Fassung für quer und hoch (rechnet der Player). Seitenleiste: ein Inhalt; Fußleiste:
-- Uhr und Datum, nächste Vorstellung heute, Web-Adresse (mit QR-Code), Logo.
ALTER TABLE gruppen
  ADD COLUMN layout text NOT NULL DEFAULT 'vollbild'
    CHECK (layout IN ('vollbild', 'vollbild_fuss', 'seitenleiste', 'geteilt')),
  ADD COLUMN layout_seite text NOT NULL DEFAULT 'heute'
    CHECK (layout_seite IN ('heute', 'uhr', 'woche')),
  ADD COLUMN layout_fuss text[] NOT NULL DEFAULT '{uhr}'
    CHECK (layout_fuss <@ ARRAY['uhr', 'vorstellung', 'web', 'logo']::text[]);

-- Down Migration

ALTER TABLE gruppen DROP COLUMN IF EXISTS layout_fuss, DROP COLUMN IF EXISTS layout_seite,
  DROP COLUMN IF EXISTS layout;
