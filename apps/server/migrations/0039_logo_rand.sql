-- Up Migration

-- Logo ohne Rand (ab 0.59.0): Der Worker schneidet beim Umrechnen transparente Ränder ab. Ein
-- schon umgerechnetes Logo wird dafür einmal neu umgerechnet (Original bleibt erhalten).
UPDATE einstellungen
   SET wert = jsonb_set(wert, '{logo,datei}', 'null'), geaendert_am = now()
 WHERE schluessel = 'darstellung'
   AND wert ? 'logo'
   AND wert -> 'logo' ->> 'datei' IS NOT NULL;

-- Down Migration

-- Nichts zurückzunehmen: das neu umgerechnete Logo bleibt gültig.
SELECT 1;
