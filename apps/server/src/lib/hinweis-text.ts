// Times and places of notes in plain words (spec 7.4): „heute 18:04“, „bis morgen 24 Uhr“,
// „Foyer, Treppenhaus · 5 Bildschirme“. Always Europe/Berlin; the clock comes from outside.

const ZONE = 'Europe/Berlin';
const teileFmt = new Intl.DateTimeFormat('de-DE', {
  timeZone: ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

function teile(d: Date) {
  const t: Record<string, string> = {};
  for (const p of teileFmt.formatToParts(d)) t[p.type] = p.value;
  return {
    tag: Number(t.day),
    monat: Number(t.month),
    jahr: Number(t.year),
    zeit: `${Number(t.hour)}:${t.minute}`,
    mitternacht: t.hour === '00' && t.minute === '00',
    wochentag: (t.weekday ?? '').replace('.', ''),
  };
}

const tagNr = (x: { jahr: number; monat: number; tag: number }) =>
  Date.UTC(x.jahr, x.monat - 1, x.tag) / 86_400_000;

/** Day in words relative to `jetzt`: heute, morgen, gestern, „Mo 21.12.“ (year if another). */
function tagText(d: Date, jetzt: Date): string {
  const a = teile(d);
  const h = teile(jetzt);
  const diff = tagNr(a) - tagNr(h);
  if (diff === 0) return 'heute';
  if (diff === 1) return 'morgen';
  if (diff === -1) return 'gestern';
  return `${a.wochentag} ${a.tag}.${a.monat}.${a.jahr === h.jahr ? '' : a.jahr}`;
}

/** A moment: „heute 18:04“, „Mo 21.12. 9:00“. */
export function wann(iso: string | Date, jetzt = new Date()): string {
  const d = new Date(iso);
  return `${tagText(d, jetzt)} ${teile(d).zeit}`;
}

/** The end of a note: midnight is the end of the day before („bis heute 24 Uhr“). */
export function bisText(iso: string | Date, jetzt = new Date()): string {
  const d = new Date(iso);
  if (teile(d).mitternacht) {
    return `bis ${tagText(new Date(d.getTime() - 1), jetzt)} 24 Uhr`;
  }
  return `bis ${wann(d, jetzt)}`;
}

/** End of an ended note: „endete heute 18:04“. */
export function endeteText(iso: string | Date, jetzt = new Date()): string {
  const d = new Date(iso);
  if (teile(d).mitternacht) return `endete ${tagText(new Date(d.getTime() - 1), jetzt)} 24 Uhr`;
  return `endete ${wann(d, jetzt)}`;
}

export function bildschirmeText(n: number): string {
  return n === 1 ? '1 Bildschirm' : `${n.toLocaleString('de-DE')} Bildschirme`;
}

/** Places and screens: „Foyer, Treppenhaus · 5 Bildschirme“. */
export function ortText(orte: readonly string[], bildschirme: number): string {
  return `${orte.join(', ') || 'kein Ort'} · ${bildschirmeText(bildschirme)}`;
}
