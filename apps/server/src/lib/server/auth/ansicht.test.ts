import { describe, expect, it } from 'vitest';
import { ANSICHT_ERLAUBT, NUR_LESEN, nurLesenAntwort } from './ansicht.ts';

describe('nurLesenAntwort', () => {
  it('Formular-Aktion: Fehler wie eine abgelehnte Aktion (devalue)', async () => {
    const r = nurLesenAntwort(
      new Request('http://x/a?/speichern', {
        method: 'POST',
        headers: { 'x-sveltekit-action': 'true' },
      }),
    );
    expect(r.status).toBe(200);
    const j = (await r.json()) as { type: string; status: number; data: string };
    expect(j.type).toBe('failure');
    expect(j.status).toBe(403);
    const [obj, text] = JSON.parse(j.data) as [{ fehler: number }, string];
    expect(obj.fehler).toBe(1);
    expect(text).toBe(NUR_LESEN);
  });
  it('sonst 403 mit Meldung', async () => {
    const r = nurLesenAntwort(new Request('http://x/api/y', { method: 'POST' }));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ fehler: NUR_LESEN });
  });
  it('erlaubt nur Beenden, Abmelden und Bereichswahl', () => {
    expect(ANSICHT_ERLAUBT).toEqual(['/ansicht/beenden', '/abmelden', '/bereich']);
  });
});
