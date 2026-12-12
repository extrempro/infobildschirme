import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
  ANSICHT_MINUTEN,
  AnsichtFehler,
  ansichtKonto,
  ansichtRolle,
} from '#lib/server/auth/ansicht.ts';
import { BEREICHS_ROLLEN, ROLLEN_NAMEN, rolleText } from '#lib/server/auth/rights.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { handelnd, mitKontext, requireRight } from '#lib/server/guard.ts';
import { clientIp } from '#lib/server/request.ts';
import { listBenutzer, listStandorte, listZuweisungen } from '#lib/server/verwaltung.ts';
import type { Actions, PageServerLoad } from './$types';

// „Ansicht als …“ (from 0.65.0): choose an account or a role; the IT then sees the app
// read-only as that account or role would.
export const load: PageServerLoad = async ({ locals, url }) => {
  const a = requireRight(locals, 'verwaltung');
  return mitKontext(a, async (c) => {
    const [benutzer, zuweisungen, standorte] = await Promise.all([
      listBenutzer(c),
      listZuweisungen(c),
      listStandorte(c),
    ]);
    const konten = benutzer
      .filter((b) => b.id !== a.sitzung.benutzer.id)
      .map((b) => {
        const z = zuweisungen.filter((x) => x.benutzer_id === b.id);
        return {
          id: b.id,
          name: b.anzeigename,
          aktiv: b.aktiv,
          it: z.some((x) => x.rolle === 'verwaltung'),
          rollen: z.map((x) => rolleText(x, a.zugriff.bereiche, standorte)),
        };
      })
      .filter((k) => !k.it && k.rollen.length > 0);
    return {
      minuten: ANSICHT_MINUTEN,
      konten,
      vorwahl: konten.some((k) => k.id === url.searchParams.get('konto'))
        ? url.searchParams.get('konto')
        : null,
      rollen: [
        ...BEREICHS_ROLLEN.map((r) => ({ wert: r, name: ROLLEN_NAMEN[r], art: 'bereich' })),
        {
          wert: 'bildschirme_pflegen',
          name: ROLLEN_NAMEN.bildschirme_pflegen,
          art: 'standort',
        },
      ],
      bereiche: a.zugriff.bereiche.map((b) => ({ id: b.id, name: b.name })),
      standorte,
    };
  });
};

const rolleSchema = z.discriminatedUnion(
  'rolle',
  [
    z.object({ rolle: z.enum(BEREICHS_ROLLEN), bereich: z.uuid('Wähle einen Bereich.') }),
    z.object({
      rolle: z.literal('bildschirme_pflegen'),
      standort: z.uuid('Wähle einen Standort.'),
    }),
  ],
  { error: 'Wähle eine Rolle.' },
);

export const actions: Actions = {
  konto: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const id = String((await event.request.formData()).get('konto') ?? '');
    if (!z.uuid().safeParse(id).success) {
      return fail(400, { form: 'konto', feld: 'konto', fehler: 'Wähle ein Konto.' });
    }
    try {
      await ansichtKonto(getPool(), a.token, id, handelnd(a), clientIp(event));
    } catch (err) {
      if (err instanceof AnsichtFehler) {
        return fail(400, { form: 'konto', feld: 'konto', fehler: err.message });
      }
      throw err;
    }
    redirect(303, '/');
  },

  rolle: async (event) => {
    const a = requireRight(event.locals, 'verwaltung');
    const p = rolleSchema.safeParse(Object.fromEntries(await event.request.formData()));
    if (!p.success) {
      const i = p.error.issues[0];
      return fail(400, {
        form: 'rolle',
        feld: String(i?.path[0] ?? 'rolle'),
        fehler: i?.message ?? 'Wähle eine Rolle.',
      });
    }
    const d = p.data;
    const rolle =
      d.rolle === 'bildschirme_pflegen'
        ? { rolle: d.rolle, bereich_id: null, standort_id: d.standort }
        : { rolle: d.rolle, bereich_id: d.bereich, standort_id: null };
    if (rolle.bereich_id && !a.zugriff.bereiche.some((b) => b.id === rolle.bereich_id)) {
      return fail(400, { form: 'rolle', feld: 'bereich', fehler: 'Wähle einen Bereich.' });
    }
    try {
      await ansichtRolle(getPool(), a.token, [rolle], handelnd(a), clientIp(event));
    } catch (err) {
      if (err instanceof AnsichtFehler) {
        return fail(400, { form: 'rolle', feld: 'rolle', fehler: err.message });
      }
      throw err;
    }
    redirect(303, '/');
  },
};
