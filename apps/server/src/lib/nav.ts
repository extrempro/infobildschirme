// Main navigation (spec 13): at most five main areas, second level below.
// Only pages that exist and that the person may use are listed (left out, not greyed out).

export interface NavItem {
  href: string;
  label: string;
  sub?: NavItem[];
}

export interface NavRechte {
  verwaltung: boolean;
}

export const MAX_HAUPTBEREICHE = 5;

export function buildNav(rechte: NavRechte): NavItem[] {
  const items: NavItem[] = [{ href: '/', label: 'Übersicht' }];
  // Bildschirme (phase 3), Inhalte and Zeitpläne (phase 4) follow with their pages.
  if (rechte.verwaltung) {
    items.push({
      href: '/verwaltung',
      label: 'Verwaltung',
      sub: [
        { href: '/verwaltung/benutzer', label: 'Benutzer' },
        { href: '/verwaltung/einladungen', label: 'Einladungen' },
        { href: '/verwaltung/gruppen', label: 'SSO-Gruppen' },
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

export function isCurrent(item: NavItem, pathname: string): boolean {
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
