// Catalog of a Zabbix source for the „Statistik“ choice (0.114.0): hosts, or the values of one
// host. Read with the person's rights (RLS: only sources of their areas); no token involved.
import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import {
  kartenHosts,
  katalogGruppen,
  katalogHosts,
  katalogItems,
  katalogTunnel,
} from '#lib/server/datenquellen.ts';
import { mitInhaltsKontext, requireRight } from '#lib/server/guard.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
  const a = requireRight(locals, 'inhalte');
  const quelle = url.searchParams.get('quelle') ?? '';
  if (!z.uuid().safeParse(quelle).success) error(400, 'Unbekannte Datenquelle.');
  const host = url.searchParams.get('host');
  if (host !== null && host.length > 120) error(400, 'Unbekannter Host.');
  const daten = await mitInhaltsKontext(a, async (c) =>
    url.searchParams.get('art') === 'karte'
      ? { hosts: await kartenHosts(c, quelle) }
      : url.searchParams.get('art') === 'gruppen'
        ? { gruppen: await katalogGruppen(c, quelle) }
        : url.searchParams.get('art') === 'tunnel'
          ? { tunnel: await katalogTunnel(c, quelle) }
          : host === null
            ? { hosts: await katalogHosts(c, quelle) }
            : { items: await katalogItems(c, quelle, { host }) },
  );
  return json(daten, { headers: { 'Cache-Control': 'no-store' } });
};
