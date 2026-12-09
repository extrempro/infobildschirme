-- Up Migration

-- Spielplan-API (Spec 8.1, 8.2): Der Worker ruft die API alle 5 Minuten ab, wandelt die
-- Antwort über eine feste Zuordnung im Code in das eigene Datenmodell und legt sie hier ab.
-- Die Daten gelten für alle Bereiche (keine Bereichsspalte); schreiben darf nur der Worker.

CREATE TABLE spielplan_produktionen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Die API hat keine Produktions-ID: Schlüssel aus Titel, Untertitel und Kategorie (MD5, hex)
  schluessel    text NOT NULL UNIQUE CHECK (schluessel ~ '^[0-9a-f]{32}$'),
  titel         text NOT NULL CHECK (length(titel) BETWEEN 1 AND 300),
  untertitel    text CHECK (length(untertitel) <= 300),
  kategorie     text CHECK (length(kategorie) <= 120),
  sparte        text CHECK (length(sparte) <= 60),
  -- Klartext, ohne HTML
  beschreibung  text CHECK (length(beschreibung) <= 20000),
  pause         text CHECK (length(pause) <= 200),
  bild_url      text CHECK (bild_url IS NULL OR (bild_url ~ '^https?://' AND length(bild_url) <= 1000)),
  bildnachweis  text CHECK (length(bildnachweis) <= 300),
  bild_alt      text CHECK (length(bild_alt) <= 500),
  -- [{ "rolle": "Inszenierung", "namen": ["…"] }]
  leitung       jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(leitung) = 'array'),
  besetzung     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(besetzung) = 'array'),
  -- Nicht mehr in der API: bleibt für spätere Bezüge (Kampagnen), ohne Termine
  aktiv         boolean NOT NULL DEFAULT true,
  erstmals_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_am  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE spielplan_termine (
  -- Aufführungsnummer der API
  auff_nr               text PRIMARY KEY CHECK (auff_nr ~ '^[A-Za-z0-9_.-]{1,40}$'),
  produktion_id         uuid NOT NULL REFERENCES spielplan_produktionen (id) ON DELETE CASCADE,
  beginn                timestamptz NOT NULL,
  ende                  timestamptz,
  untertitel            text CHECK (length(untertitel) <= 300),
  terminart_id          text CHECK (length(terminart_id) <= 40),
  terminart             text CHECK (length(terminart) <= 120),
  sparte                text CHECK (length(sparte) <= 60),
  kartenstatus          text CHECK (length(kartenstatus) <= 300),
  kartenstatus_id       integer,
  spielstaette          text CHECK (length(spielstaette) <= 200),
  hinweis               text CHECK (length(hinweis) <= 300),
  musikalische_leitung  text CHECK (length(musikalische_leitung) <= 300),
  anzeigegruppen        text[] NOT NULL DEFAULT '{}',
  CHECK (ende IS NULL OR ende > beginn)
);
CREATE INDEX spielplan_termine_beginn_idx ON spielplan_termine (beginn);
CREATE INDEX spielplan_termine_produktion_idx ON spielplan_termine (produktion_id, beginn);

-- Abruf-Protokoll (Spec 8.1)
CREATE TABLE api_abrufe (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zeit          timestamptz NOT NULL DEFAULT now(),
  -- ok: übernommen; verworfen: Plausibilitätsprüfung, letzter guter Stand bleibt; fehler
  ergebnis      text NOT NULL CHECK (ergebnis IN ('ok', 'verworfen', 'fehler')),
  produktionen  integer CHECK (produktionen >= 0),
  termine       integer CHECK (termine >= 0),
  neu           integer CHECK (neu >= 0),
  geaendert     integer CHECK (geaendert >= 0),
  entfernt      integer CHECK (entfernt >= 0),
  -- Meldung für die Oberfläche (kein Rohtext von Ausnahmen)
  meldung       text CHECK (length(meldung) <= 300)
);
CREATE INDEX api_abrufe_zeit_idx ON api_abrufe (zeit DESC);

-- Welche Anzeigegruppen der API eine Bildschirmgruppe zeigt (Spec 8.2, Entscheidung 12/2026)
ALTER TABLE gruppen ADD COLUMN anzeigegruppen text[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(anzeigegruppen) <= 30);

-- „Jetzt abrufen“ in der Verwaltung: meldet dem Worker einen Abruf außer der Reihe.
CREATE FUNCTION spielplan_abruf_anfordern() RETURNS void
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT pg_notify('signage_spielplan', '') $$;

-- Rechte der Anwendung: nur lesen
GRANT SELECT ON spielplan_produktionen, spielplan_termine, api_abrufe TO signage_rw;
REVOKE ALL ON FUNCTION spielplan_abruf_anfordern() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION spielplan_abruf_anfordern() TO signage_rw;

-- Rechte des Workers
GRANT SELECT, INSERT, UPDATE, DELETE ON spielplan_produktionen, spielplan_termine TO signage_jobs;
GRANT SELECT, INSERT, DELETE ON api_abrufe TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS spielplan_abruf_anfordern();
ALTER TABLE gruppen DROP COLUMN IF EXISTS anzeigegruppen;
DROP TABLE IF EXISTS api_abrufe, spielplan_termine, spielplan_produktionen;
