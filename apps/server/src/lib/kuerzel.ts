// Short codes from names (Verwaltung › Bereiche and Standorte): „Standort Ü-Nord“ →
// „standort-ue-nord“. Only a suggestion; the server checks the code with its schema.

/** Lowercase, umlauts written out, other characters as hyphen, at most 32 characters. */
export function kuerzelAusName(name: string, mitBuchstabeAmAnfang = false): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(mitBuchstabeAmAnfang ? /^[^a-z]+/ : /^-+/, '')
    .slice(0, 32)
    .replace(/-+$/, '');
}
