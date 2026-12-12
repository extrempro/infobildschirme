/** Why the agent started (agent from 0.69.0), shown in the diagnosis and its events. */
export const START_GRUND: Record<string, string> = {
  befehl: 'Neustart durch die IT',
  sauber: 'Normaler Neustart',
  unerwartet: 'Unerwarteter Neustart (Absturz oder Stromausfall)',
  erststart: 'Erster Start',
  update: 'Neustart nach Update',
  watchdog: 'Neustart durch den Watchdog (System reagierte nicht)',
};

/** Result of the image check (agent from 0.70.0). */
export const BILD_TEXT = { ok: 'In Ordnung', schwarz: 'Bild schwarz', haengt: 'Bild hängt' };
