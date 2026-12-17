// Main navigation (spec 13): at most five main areas, second level below.
// Only pages that exist and that the person may use are listed (left out, not greyed out).

import type { IconName } from '#lib/icons.ts';

export interface NavItem {
  href: string;
  label: string;
  sub?: NavItem[];
  /** Heading of the sub item in a side bar (Verwaltung, Inhalte); '' = side bar, no heading. */
  gruppe?: string;
}

export interface NavRechte {
  verwaltung: boolean;
  bildschirme: boolean;
  inhalte: boolean;
  /** Content rights in an area with the function; default: with `inhalte`. */
  kampagnen?: boolean;
  seiten?: boolean;
  wegweiser?: boolean;
  /** Only narrow roles: their items, nothing else. */
  schmal?: { wegweiser: boolean; hinweise: boolean } | null;
  /** Notes in the contents menu. */
  hinweise?: boolean;
}

export const MAX_HAUPTBEREICHE = 5;

export function buildNav(rechte: NavRechte): NavItem[] {
  if (rechte.schmal) {
    return [
      ...(rechte.schmal.hinweise ? [{ href: '/inhalte/hinweise', label: 'Hinweise' }] : []),
      ...(rechte.schmal.wegweiser ? [{ href: '/inhalte/wegweiser', label: 'Wegweiser' }] : []),
    ];
  }
  const items: NavItem[] = [{ href: '/', label: 'Übersicht' }];
  if (rechte.bildschirme) {
    const sub: NavItem[] = [{ href: '/bildschirme', label: 'Liste' }];
    if (rechte.verwaltung) {
      // side bar like Inhalte and Verwaltung (0.130.0); one group without heading
      sub[0]!.gruppe = '';
      sub.push({ href: '/bildschirme/gruppen', label: 'Bildschirmgruppen', gruppe: '' });
      sub.push({ href: '/bildschirme/flotte', label: 'Flotte', gruppe: '' });
    }
    items.push({ href: '/bildschirme', label: 'Bildschirme', sub });
  }
  if (rechte.inhalte) {
    items.push({
      href: '/inhalte',
      label: 'Inhalte',
      // grouped side bar like Verwaltung (more than 6 items, 0.128.0): what runs when, what it
      // is made of, what stays
      sub: [
        { href: '/inhalte/playlists', label: 'Playlists', gruppe: 'Planen' },
        ...(rechte.kampagnen === false
          ? []
          : [{ href: '/inhalte/kampagnen', label: 'Kampagnen', gruppe: 'Planen' }]),
        ...(rechte.hinweise === false
          ? []
          : [{ href: '/inhalte/hinweise', label: 'Hinweise', gruppe: 'Planen' }]),
        { href: '/inhalte/medien', label: 'Medien', gruppe: 'Bausteine' },
        ...(rechte.seiten === false
          ? []
          : [{ href: '/inhalte/seiten', label: 'Seiten', gruppe: 'Bausteine' }]),
        { href: '/inhalte/fussleisten', label: 'Fußleisten', gruppe: 'Bausteine' },
        { href: '/inhalte/vorlagen', label: 'Vorlagen', gruppe: 'Bausteine' },
        ...(rechte.wegweiser === false
          ? []
          : [{ href: '/inhalte/wegweiser', label: 'Wegweiser', gruppe: 'Dauerhaft' }]),
      ],
    });
    items.push({ href: '/zeitplaene', label: 'Zeitpläne' });
  }
  if (rechte.verwaltung) {
    items.push({
      href: '/verwaltung',
      label: 'Verwaltung',
      sub: [
        { href: '/verwaltung/benutzer', label: 'Benutzer', gruppe: 'Zugang' },
        { href: '/verwaltung/ansicht', label: 'Ansicht als …', gruppe: 'Zugang' },
        { href: '/verwaltung/einladungen', label: 'Einladungen', gruppe: 'Zugang' },
        { href: '/verwaltung/bereiche', label: 'Bereiche', gruppe: 'Zugang' },
        { href: '/verwaltung/gruppen', label: 'SSO-Gruppen', gruppe: 'Zugang' },
        { href: '/verwaltung/standorte', label: 'Standorte', gruppe: 'Haus' },
        { href: '/verwaltung/darstellung', label: 'Darstellung', gruppe: 'Haus' },
        { href: '/verwaltung/notfall-texte', label: 'Notfall-Texte', gruppe: 'Haus' },
        { href: '/verwaltung/datenquellen', label: 'Datenquellen', gruppe: 'Technik' },
        { href: '/verwaltung/updates', label: 'Updates', gruppe: 'Technik' },
        { href: '/verwaltung/datensicherung', label: 'Datensicherung', gruppe: 'Technik' },
        { href: '/verwaltung/protokoll', label: 'Protokoll', gruppe: 'Technik' },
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

/** Sub items by their group heading, in order (empty if the items have no groups). */
export function gruppiert(items: readonly NavItem[]): { titel: string; items: NavItem[] }[] {
  const g: { titel: string; items: NavItem[] }[] = [];
  for (const i of items) {
    if (i.gruppe === undefined) return [];
    const letzte = g.at(-1);
    if (letzte?.titel === i.gruppe) letzte.items.push(i);
    else g.push({ titel: i.gruppe, items: [i] });
  }
  return g;
}

/** Icon per menu item: same meaning, same icon everywhere. */
const NAV_ICON: Record<string, IconName> = {
  '/': 'home',
  '/bildschirme': 'monitor',
  '/bildschirme/gruppen': 'grid',
  '/bildschirme/flotte': 'server',
  '/inhalte': 'layers',
  '/inhalte/medien': 'image',
  '/inhalte/seiten': 'layout',
  '/inhalte/wegweiser': 'signpost',
  '/inhalte/playlists': 'list',
  '/inhalte/fussleisten': 'fussleiste',
  '/inhalte/hinweise': 'note',
  '/inhalte/vorlagen': 'template',
  '/inhalte/kampagnen': 'megaphone',
  '/zeitplaene': 'calendar',
  '/verwaltung': 'settings',
  '/verwaltung/benutzer': 'users',
  '/verwaltung/ansicht': 'eye',
  '/verwaltung/einladungen': 'mail',
  '/verwaltung/bereiche': 'layers',
  '/verwaltung/gruppen': 'key',
  '/verwaltung/standorte': 'mappin',
  '/verwaltung/darstellung': 'palette',
  '/verwaltung/notfall-texte': 'alert',
  '/verwaltung/datenquellen': 'database',
  '/verwaltung/updates': 'download',
  '/verwaltung/datensicherung': 'shield',
  '/verwaltung/protokoll': 'history',
};

export function navIcon(href: string): IconName {
  return NAV_ICON[href] ?? 'arrowright';
}
