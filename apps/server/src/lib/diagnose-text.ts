/** Why the agent started, shown in the diagnosis and its events. */
export const START_GRUND: Record<string, string> = {
  befehl: 'Neustart durch die IT',
  sauber: 'Normaler Neustart',
  unerwartet: 'Unerwarteter Neustart (Absturz oder Stromausfall)',
  erststart: 'Erster Start',
  update: 'Neustart nach Update',
  watchdog: 'Neustart durch den Watchdog (System reagierte nicht)',
};

/** Result of the image check. */
export const BILD_TEXT = {
  ok: 'In Ordnung',
  schwarz: 'Bild schwarz',
  haengt: 'Bild hängt',
  kein_foto: 'Bildschirmfoto gescheitert',
};
