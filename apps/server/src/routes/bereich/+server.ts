import { redirect } from '@sveltejs/kit';
import { safeReturnPath, setBereichAuswahl } from '#lib/server/auth/sessions.ts';
import { getPool } from '#lib/server/db/pool.ts';
import { requireLogin } from '#lib/server/guard.ts';
import type { RequestHandler } from './$types';

/** Area switcher in the header: stores the choice in the session. */
export const POST: RequestHandler = async ({ request, locals }) => {
  const { zugriff, token } = requireLogin(locals);
  const form = await request.formData();
  const wahl = String(form.get('bereich') ?? '');
  const erlaubt = zugriff.bereiche.some((b) => b.id === wahl);
  await setBereichAuswahl(getPool(), token, erlaubt ? wahl : null);
  redirect(303, safeReturnPath(String(form.get('zurueck') ?? '/')));
};
