// Kind of device (client and server): a screen only shows contents, a terminal can also be
// operated by touch. The profile says what a terminal opens; so far only the intranet.

export const GERAETEARTEN = {
  bildschirm: { text: 'Bildschirm', beschreibung: 'zeigt nur Inhalte' },
  terminal: { text: 'Terminal', beschreibung: 'lässt sich per Touch bedienen' },
} as const;

export type Geraeteart = keyof typeof GERAETEARTEN;
export const GERAETEART_WERTE = Object.keys(GERAETEARTEN) as Geraeteart[];

export const TERMINAL_PROFILE = { intranet: 'Intranet' } as const;
export type TerminalProfil = keyof typeof TERMINAL_PROFILE;

/** What is stored for a terminal; null = an ordinary screen. */
export interface Terminal {
  profil: TerminalProfil;
  adresse: string;
}

export const TERMINAL_ADRESSE_MAX = 500;

/** „Bildschirm“ or „Terminal (Intranet)“. */
export function geraeteartText(terminal: Terminal | null): string {
  return terminal
    ? `${GERAETEARTEN.terminal.text} (${TERMINAL_PROFILE[terminal.profil]})`
    : GERAETEARTEN.bildschirm.text;
}

/**
 * Checks the address of the terminal view: https only, no credentials, no query or fragment
 * (they could carry a token, and the address is shown and logged).
 */
export function terminalAdresse(
  eingabe: string,
): { adresse: string; fehler?: never } | { adresse?: never; fehler: string } {
  const roh = eingabe.trim();
  if (!roh) return { fehler: 'Gib die Adresse der Terminalansicht ein.' };
  let url: URL;
  try {
    url = new URL(roh);
  } catch {
    return {
      fehler: 'Das ist keine gültige Adresse. Beispiel: https://intranet.example.com/terminal',
    };
  }
  if (url.protocol !== 'https:') return { fehler: 'Die Adresse muss mit https:// beginnen.' };
  if (url.username || url.password) {
    return { fehler: 'Die Adresse darf keine Zugangsdaten enthalten.' };
  }
  if (/[?#]/.test(roh)) {
    return { fehler: 'Gib die Adresse ohne den Teil ab „?“ oder „#“ ein.' };
  }
  if (url.href.length > TERMINAL_ADRESSE_MAX) return { fehler: 'Die Adresse ist zu lang.' };
  return { adresse: url.href };
}
