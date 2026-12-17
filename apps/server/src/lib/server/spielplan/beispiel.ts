// Invented example answer of the Spielplan-API for tests and the E2E data (no real data):
// same structure and quirks as the real API (category_id as number, HTML in texts,
// empty strings instead of missing values, nested roles).

export interface BeispielTermin {
  auff_nr?: string | number;
  start?: string;
  end?: string;
  duration?: number | '';
  section?: string;
  status?: string;
  status_id?: number | null;
  performance_type?: string;
  performance_type_id?: string;
  location?: string;
  show_in_display_groups?: string[];
  subtitle?: string;
  short_notice?: string;
  musical_direction?: string;
  tagline?: string;
  festivals?: { festival_id: string | number; title: string; description: string }[];
  price?: { min_price: string; max_price: string } | null;
  introductions?: { start: string; description: string }[];
}

export function beispielTermin(t: BeispielTermin = {}) {
  return {
    auff_nr: t.auff_nr ?? '1001',
    start: t.start ?? '2027-01-23 19:00:00',
    end: t.end ?? '2027-01-23 22:00:00',
    duration: t.duration ?? 180,
    subtitle: t.subtitle ?? '',
    performance_type_id: t.performance_type_id ?? '11',
    performance_type: t.performance_type ?? '',
    section: t.section ?? 'sparte A',
    supporting_program: '',
    short_notice: t.short_notice ?? '',
    production_parts: [],
    introductions: (t.introductions ?? []).map((e) => ({
      start: e.start,
      end: '',
      duration: 30,
      location: 'Foyer',
      synopsis: '',
      description: e.description,
    })),
    price: t.price === undefined ? { min_price: '10.00', max_price: '90.00' } : t.price,
    status: t.status ?? 'Tickets',
    status_id: t.status_id === undefined ? null : t.status_id,
    location: t.location ?? 'Spielstätte A',
    festivals: t.festivals ?? [],
    show_in_display_groups: t.show_in_display_groups ?? ['Anzeigegruppe 1'],
    musical_direction: t.musical_direction ?? '',
    tagline: t.tagline ?? '',
  };
}

export interface BeispielProduktion {
  title?: string;
  subtitle?: string;
  category_id?: number | string;
  category_name?: string;
  synopsis?: string;
  picture?: string;
  picture_copyright?: string;
  picture_alt?: string;
  intermission?: string;
  production_team?: unknown[];
  cast?: unknown[];
  termine?: unknown[];
}

export function beispielProduktion(p: BeispielProduktion = {}) {
  return {
    title: p.title ?? 'Produktion X',
    category: '',
    subtitle: p.subtitle ?? 'Stück in drei Akten',
    category_id: p.category_id ?? 7,
    category_name: p.category_name ?? 'Sparte A',
    intermission: p.intermission ?? '',
    synopsis: p.synopsis ?? 'Eine <i>erfundene</i> Handlung.<br>Zweite Zeile &amp; Ende.',
    picture: p.picture ?? 'https://bilder.example.com/produktion-x.jpg',
    picture_copyright: p.picture_copyright ?? '[Name]',
    picture_copyright_addition: '',
    picture_alt: p.picture_alt ?? 'Szene auf der Bühne',
    program_lines: [],
    production_staging: '',
    concert_works: [],
    production_team: p.production_team ?? [
      { 'Musikalische Leitung': ['[Name A]'] },
      { Inszenierung: ['[Name B]'] },
      { Cast: [{ Sopran: ['[Name C]'] }, { Tenor: ['[Name D]', '[Name E]'] }] },
    ],
    cast: p.cast ?? [],
    schedules: { schedule: p.termine ?? [beispielTermin()] },
  };
}

export function beispielAntwort(produktionen: unknown[] = [beispielProduktion()]) {
  return { dataset: { production: produktionen } };
}
