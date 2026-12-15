// Handbook topics (spec 18): small Markdown files with a head. Only a safe subset is
// understood – no HTML is ever passed through; the result is rendered by Svelte components.

export type Inline =
  | { art: 'text'; text: string }
  | { art: 'fett'; text: string }
  /** `…`: keys, commands, paths – shown in a monospace font. */
  | { art: 'code'; text: string }
  | { art: 'link'; text: string; href: string };

export type Block =
  | { art: 'absatz'; inhalt: Inline[] }
  | { art: 'titel'; inhalt: Inline[] }
  | { art: 'schritte'; punkte: Inline[][] }
  | { art: 'liste'; punkte: Inline[][] }
  | { art: 'gut'; inhalt: Inline[] };

export interface Thema {
  /** Stable key used by the „i“ buttons, e.g. `zeitplan.abschaltzeit`. */
  id: string;
  titel: string;
  /** One sentence for the search hits and the top of the side panel. */
  kurz: string;
  /** Role (chapter) the topic belongs to. */
  rolle: string;
  /** Optional group inside the chapter, e.g. „Zeitpläne“. */
  gruppe: string | null;
  /** Page the topic is about: address and button text. */
  seite: { href: string; text: string } | null;
  bloecke: Block[];
  /** Plain text for the search. */
  volltext: string;
}

export const ID_MUSTER = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/;

export class HandbuchFehler extends Error {}

/** Links: own pages (`/…`) or other topics (`thema:<id>` → `/handbuch/<id>`). */
function ziel(href: string): string | null {
  if (href.startsWith('thema:')) {
    const id = href.slice(6);
    return ID_MUSTER.test(id) ? `/handbuch/${id}` : null;
  }
  return /^\/[a-z0-9/_?=&.-]*$/i.test(href) && !href.startsWith('//') ? href : null;
}

export function zeile(text: string): Inline[] {
  const teile: Inline[] = [];
  const muster = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let rest = 0;
  for (let m = muster.exec(text); m; m = muster.exec(text)) {
    if (m.index > rest) teile.push({ art: 'text', text: text.slice(rest, m.index) });
    if (m[1] !== undefined) teile.push({ art: 'code', text: m[1] });
    else if (m[2] !== undefined) teile.push({ art: 'fett', text: m[2] });
    else {
      const href = ziel(m[4]!);
      if (!href) throw new HandbuchFehler(`Link nicht erlaubt: ${m[4]}`);
      teile.push({ art: 'link', text: m[3]!, href });
    }
    rest = m.index + m[0].length;
  }
  if (rest < text.length) teile.push({ art: 'text', text: text.slice(rest) });
  return teile;
}

/** Body text → blocks: `## Titel`, `1.` steps, `-` lists, `>` „Gut zu wissen“, paragraphs. */
export function bloecke(text: string): Block[] {
  const ergebnis: Block[] = [];
  let absatz: string[] = [];
  const absatzEnde = () => {
    if (absatz.length) ergebnis.push({ art: 'absatz', inhalt: zeile(absatz.join(' ')) });
    absatz = [];
  };
  for (const roh of text.split('\n')) {
    const z = roh.trim();
    if (!z) {
      absatzEnde();
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = z.match(/^##\s+(.+)$/))) {
      absatzEnde();
      ergebnis.push({ art: 'titel', inhalt: zeile(m[1]!) });
    } else if ((m = z.match(/^\d+\.\s+(.+)$/)) || (m = z.match(/^-\s+(.+)$/))) {
      absatzEnde();
      const art = /^\d/.test(z) ? 'schritte' : 'liste';
      const letzter = ergebnis[ergebnis.length - 1];
      if (letzter && letzter.art === art) letzter.punkte.push(zeile(m[1]!));
      else ergebnis.push({ art, punkte: [zeile(m[1]!)] });
    } else if ((m = z.match(/^>\s*(.+)$/))) {
      absatzEnde();
      ergebnis.push({ art: 'gut', inhalt: zeile(m[1]!) });
    } else if (z.startsWith('#') || z.startsWith('<') || z.startsWith('|')) {
      // no tables: the handbook shows lists (a table would come out as text full of „|“)
      throw new HandbuchFehler(`Nicht erlaubt: ${z}`);
    } else {
      absatz.push(z);
    }
  }
  absatzEnde();
  return ergebnis;
}

function klartext(b: Block[]): string {
  const t = (i: Inline[]) => i.map((x) => x.text).join('');
  return b.map((x) => ('punkte' in x ? x.punkte.map(t).join(' ') : t(x.inhalt))).join(' ');
}

/** One file: head between `---` lines (key: value), then the body. */
export function thema(datei: string, rolle: string): Thema {
  const m = datei.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new HandbuchFehler('Kopf fehlt');
  const kopf = Object.fromEntries(
    m[1]!.split('\n').map((z) => {
      const i = z.indexOf(':');
      if (i < 1) throw new HandbuchFehler(`Kopfzeile ungültig: ${z}`);
      return [z.slice(0, i).trim(), z.slice(i + 1).trim()];
    }),
  ) as Record<string, string>;
  const id = kopf.id ?? '';
  if (!ID_MUSTER.test(id)) throw new HandbuchFehler(`Kennung ungültig: ${id}`);
  if (!kopf.titel || !kopf.kurz) throw new HandbuchFehler(`${id}: Titel oder Kurz fehlt`);
  let seite: Thema['seite'] = null;
  if (kopf.seite) {
    const [href, text] = kopf.seite.split('|').map((s) => s.trim());
    const z = href ? ziel(href) : null;
    if (!z || !text) throw new HandbuchFehler(`${id}: Seite ungültig`);
    seite = { href: z, text };
  }
  const b = bloecke(m[2]!);
  return {
    id,
    titel: kopf.titel,
    kurz: kopf.kurz,
    rolle,
    gruppe: kopf.gruppe || null,
    seite,
    bloecke: b,
    volltext: `${kopf.titel} ${kopf.kurz} ${klartext(b)}`,
  };
}

/** Finds topics by all words of the query (case and umlauts as typed). */
export function suchen<T extends Pick<Thema, 'volltext'>>(
  themen: readonly T[],
  frage: string,
): T[] {
  const woerter = frage.toLowerCase().split(/\s+/).filter(Boolean);
  if (woerter.length === 0) return [];
  return themen.filter((t) => {
    const v = t.volltext.toLowerCase();
    return woerter.every((w) => v.includes(w));
  });
}
