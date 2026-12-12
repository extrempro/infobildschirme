import { error, fail, redirect } from '@sveltejs/kit';
import { bereicheMit, inhaltsBereiche } from '#lib/server/auth/rights.ts';
import { handelnd, mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import { InhaltFehler } from '#lib/server/inhalte.ts';
import { clientIp } from '#lib/server/request.ts';
import { createWegweiser } from '#lib/server/wegweiser.ts';
import type { Actions, PageServerLoad } from './$types';

// New wayfinding view: name and area; the levels follow in „Aufbau bearbeiten“.
export const load: PageServerLoad = ({ locals }) => {
  const a = requireRight(locals, 'inhalte');
  const ids = bereicheMit(a.zugriff, 'wegweiser');
  const bereiche = a.zugriff.bereiche
    .filter((b) => ids.includes(b.id))
    .map((b) => ({ id: b.id, name: b.name }));
  if (bereiche.length === 0) error(403, 'In keinem Bereich darfst du Wegweiser anlegen.');
  return { bereiche };
};

export const actions: Actions = {
  default: async (event) => {
    const a = requireRight(event.locals, 'inhalte');
    const form = await event.request.formData();
    const name = String(form.get('name') ?? '');
    const bereich = String(form.get('bereich') ?? '');
    if (!inhaltsBereiche(a.zugriff).includes(bereich)) {
      return fail(403, { name, fehler: 'In diesem Bereich darfst du nichts anlegen.' });
    }
    let id: string;
    try {
      ({ id } = await mitInhaltsKontext(a, (c) =>
        createWegweiser(c, bereich, name, handelnd(a), clientIp(event)),
      ));
    } catch (err) {
      if (err instanceof InhaltFehler) return fail(400, { name, fehler: err.message });
      throw err;
    }
    redirect(303, `/inhalte/wegweiser/${id}/bearbeiten?neu=1`);
  },
};
