import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { withContext } from './db/context.ts';
import { getPool } from './db/pool.ts';
import {
  darf,
  inhaltsKontext,
  schaltKontext,
  hinweisKontext,
  type Recht,
  type Zugriff,
} from './auth/rights.ts';
import type { Sitzung } from './auth/sessions.ts';

export interface Angemeldet {
  sitzung: Sitzung;
  zugriff: Zugriff;
  token: string;
}

/** Every load and every action checks rights itself; layouts do not protect actions. */
export function requireLogin(locals: App.Locals): Angemeldet {
  if (!locals.sitzung || !locals.zugriff || !locals.sitzungsToken) {
    error(401, 'Bitte melde dich an.');
  }
  return { sitzung: locals.sitzung, zugriff: locals.zugriff, token: locals.sitzungsToken };
}

export function requireRight(locals: App.Locals, recht: Recht): Angemeldet {
  const a = requireLogin(locals);
  if (!darf(a.zugriff, recht)) error(403, 'Dafür fehlt dir die Berechtigung.');
  return a;
}

export function handelnd(a: Angemeldet) {
  return { id: a.sitzung.benutzer.id, anzeigename: a.sitzung.benutzer.anzeigename };
}

/** Runs database work with the area context of the request (Row Level Security). */
export function mitKontext<T>(a: Angemeldet, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  return withContext(getPool(), a.zugriff.kontext, fn);
}

/**
 * Database work for switching wayfinding views (from 0.74.0): the editor's areas and those of
 * „Wegweiser schalten“ (read and switch only, RLS).
 */
export function mitSchaltKontext<T>(
  a: Angemeldet,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withContext(getPool(), schaltKontext(a.zugriff), fn);
}

/**
 * Database work on notes (from 0.76.0): the editor's areas and those of „Hinweise schreiben“
 * (released playlists and notes only, RLS).
 */
export function mitHinweisKontext<T>(
  a: Angemeldet,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withContext(getPool(), hinweisKontext(a.zugriff), fn);
}

/** Database work on contents: only the areas the person edits (inhaltsBereiche). */
export function mitInhaltsKontext<T>(
  a: Angemeldet,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withContext(getPool(), inhaltsKontext(a.zugriff), fn);
}
