// Main navigation (spec 13): at most five main areas, second level below.
// Only pages that exist and that the person may use are listed (left out, not greyed out).

export interface NavItem {
  href: string;
  label: string;
  sub?: NavItem[];
}

export interface NavRechte {
  verwaltung: boolean;
  bildschirme: boolean;
  inhalte: boolean;
  /** Content rights in area „Öffentlich“ (campaigns, spec 7.5); default: with `inhalte`. */
  kampagnen?: boolean;
}

export const MAX_HAUPTBEREICHE = 5;

export function buildNav(rechte: NavRechte): NavItem[] {
  const items: NavItem[] = [{ href: '/', label: 'Übersicht' }];
  if (rechte.bildschirme) {
    const sub: NavItem[] = [{ href: '/bildschirme', label: 'Liste' }];
    if (rechte.verwaltung) {
      sub.push({ href: '/bildschirme/gruppen', label: 'Gruppen' });
      sub.push({ href: '/bildschirme/koppeln', label: 'Koppeln' });
      sub.push({ href: '/bildschirme/flotte', label: 'Flotte' });
      sub.push({ href: '/bildschirme/layouts', label: 'Layouts' });
    }
    items.push({ href: '/bildschirme', label: 'Bildschirme', sub });
  }
  if (rechte.inhalte) {
    items.push({
      href: '/inhalte',
      label: 'Inhalte',
      sub: [
        { href: '/inhalte/medien', label: 'Medien' },
        { href: '/inhalte/playlists', label: 'Playlists' },
        { href: '/inhalte/vorlagen', label: 'Vorlagen' },
        ...(rechte.kampagnen === false ? [] : [{ href: '/inhalte/kampagnen', label: 'Kampagnen' }]),
      ],
    });
    items.push({ href: '/zeitplaene', label: 'Zeitpläne' });
  }
  if (rechte.verwaltung) {
    items.push({
      href: '/verwaltung',
      label: 'Verwaltung',
      sub: [
        { href: '/verwaltung/benutzer', label: 'Benutzer' },
        { href: '/verwaltung/einladungen', label: 'Einladungen' },
        { href: '/verwaltung/gruppen', label: 'SSO-Gruppen' },
        { href: '/verwaltung/standorte', label: 'Standorte' },
        { href: '/verwaltung/datenquelle', label: 'Datenquelle' },
        { href: '/verwaltung/updates', label: 'Updates' },
        { href: '/verwaltung/notfall-texte', label: 'Notfall-Texte' },
        { href: '/verwaltung/darstellung', label: 'Darstellung' },
        { href: '/verwaltung/datensicherung', label: 'Datensicherung' },
        { href: '/verwaltung/protokoll', label: 'Protokoll' },
      ],
    });
  }
  return items.slice(0, MAX_HAUPTBEREICHE);
}

/** Active main item for a path: exact match for „/“, otherwise prefix. */
export function activeItem(items: readonly NavItem[], pathname: string): NavItem | undefined {
  return items.find((i) =>
    i.href === '/' ? pathname === '/' : pathname === i.href || pathname.startsWith(`${i.href}/`),
  );
}

/**
 * Current sub item: the longest matching href wins, so „Liste“ (/bildschirme) is not
 * marked on /bildschirme/gruppen; detail pages /bildschirme/<id> belong to „Liste“.
 */
export function currentSub(items: readonly NavItem[], pathname: string): NavItem | undefined {
  const passend = items.filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  return passend.sort((a, b) => b.href.length - a.href.length)[0];
}

export function isCurrent(item: NavItem, pathname: string): boolean {
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
