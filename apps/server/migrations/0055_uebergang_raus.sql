-- Up Migration

-- Übergangsmarken früherer Umstellungen entfernen (0.92.0): „Bitte prüfen“ für Spielstätten,
-- die beim Umstieg von Anzeigegruppen übernommen wurden (0045), und für die Fußleiste, die
-- beim Umstieg auf Fußleisten je Playlist übernommen wurde (0052). In der Produktion war
-- keine Marke mehr offen.
UPDATE folien SET einstellungen = einstellungen - 'pruefen'
 WHERE art = 'vorlage' AND einstellungen ? 'pruefen';
ALTER TABLE playlists DROP COLUMN IF EXISTS fussleiste_pruefen;

-- Down Migration

ALTER TABLE playlists ADD COLUMN IF NOT EXISTS fussleiste_pruefen boolean NOT NULL DEFAULT false;
