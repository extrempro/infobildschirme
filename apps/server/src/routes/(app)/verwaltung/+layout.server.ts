import { requireRight } from '#lib/server/guard.ts';
import type { LayoutServerLoad } from './$types';

// Navigation and data of all admin pages only with the role Verwaltung (IT).
// Actions check the right themselves (layouts do not protect actions).
export const load: LayoutServerLoad = ({ locals }) => {
  requireRight(locals, 'verwaltung');
  return {};
};
