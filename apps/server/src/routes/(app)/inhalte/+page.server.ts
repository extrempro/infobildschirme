import { redirect } from '@sveltejs/kit';
import { requireRight } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
  requireRight(locals, 'inhalte');
  redirect(307, '/inhalte/medien');
};
