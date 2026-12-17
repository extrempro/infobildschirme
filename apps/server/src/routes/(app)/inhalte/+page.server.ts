import { redirect } from '@sveltejs/kit';
import { requireRight } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
  requireRight(locals, 'inhalte');
  // the main task first (0.128.0): playlists, not media
  redirect(307, '/inhalte/playlists');
};
