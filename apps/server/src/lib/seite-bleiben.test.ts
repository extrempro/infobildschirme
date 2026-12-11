import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ afterNavigate: vi.fn(), beforeNavigate: vi.fn() }));
const { gleicheSeite } = await import('./seite-bleiben.ts');

const z = (u: string) => ({ url: new URL(u, 'https://signage.example.com') });

describe('gleicheSeite', () => {
  it('Filter, Blättern und Reiter bleiben auf der Seite', () => {
    expect(gleicheSeite(z('/inhalte/vorlagen'), z('/inhalte/vorlagen?seite=2'), 'link')).toBe(true);
    expect(gleicheSeite(z('/bildschirme/flotte?filter=x'), z('/bildschirme/flotte'), 'form')).toBe(
      true,
    );
    expect(gleicheSeite(z('/notfall'), z('/notfall?ausgeloest=3'), 'goto')).toBe(true);
  });
  it('andere Seite, Zurück, Anker und Verlassen nicht', () => {
    expect(gleicheSeite(z('/inhalte/vorlagen'), z('/inhalte/medien'), 'link')).toBe(false);
    expect(gleicheSeite(z('/a?x=1'), z('/a?x=2'), 'popstate')).toBe(false);
    expect(gleicheSeite(z('/a'), z('/a#inhalt'), 'link')).toBe(false);
    expect(gleicheSeite(z('/a'), null, 'leave')).toBe(false);
    expect(gleicheSeite(null, z('/a'), 'enter')).toBe(false);
  });
});
