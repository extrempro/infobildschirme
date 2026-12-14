import { redirect } from '@sveltejs/kit';
import { requireLogin } from '#lib/server/guard.ts';
import { inhalt } from '#lib/server/handbuch.ts';
import type { PageServerLoad } from './$types';

// /handbuch: the first topic of the person's first chapter (or of the whole handbook).
export const load: PageServerLoad = ({ locals }) => {
  const a = requireLogin(locals);
  const rollen = a.zugriff.rollen.map((r) => r.rolle);
  const k = inhalt(rollen, false)[0] ?? inhalt(rollen, true)[0];
  const erstes = k?.gruppen[0]?.themen[0]?.id;
  redirect(303, erstes ? `/handbuch/${erstes}` : '/');
};
