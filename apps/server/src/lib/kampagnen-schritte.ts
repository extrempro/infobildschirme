// Steps of the campaign assistant (spec 7.5) for the step navigation.
const SCHRITTE = [
  ['Produktion', ''],
  ['Material', '/material'],
  ['Einblendung', '/einblendung'],
  ['Wo und wie oft', '/verteilung'],
  ['Prüfen', '/pruefen'],
] as const;

export function kampagnenSchritte(id: string | null): { name: string; href: string | null }[] {
  return SCHRITTE.map(([name, pfad]) => ({
    name,
    href: id ? `/inhalte/kampagnen/${id}${pfad}` : null,
  }));
}
