// Stand-in for the agent's local API (agent/internal/local) in the player E2E tests:
// status, manifest, media files and the life sign, with example manifests per orientation.
import type { Manifest } from '@infobildschirme/manifest';
import type { Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Ausrichtung = 'quer' | 'hoch';

function datei(name: string, mime: 'image/webp' | 'video/mp4') {
  const inhalt = readFileSync(
    fileURLToPath(new URL(`../fixtures/player/${name}`, import.meta.url)),
  );
  return { sha256: createHash('sha256').update(inhalt).digest('hex'), inhalt, mime };
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const PLAYLIST = id(101);
export const FOLIE = { a: id(301), b: id(302), c: id(303) };

/**
 * Example manifest: playlist „Foyer“ daily 07:00–22:00, shutdown 23:00–06:00.
 * Landscape: image A (10 s), image B (5 s), video (2 s). Portrait: images A, B and C –
 * the server leaves out the video, which has no portrait version.
 */
export function beispiel(ausrichtung: Ausrichtung) {
  const a = datei(`bild-a-${ausrichtung}.webp`, 'image/webp');
  const b = datei(`bild-b-${ausrichtung}.webp`, 'image/webp');
  const c =
    ausrichtung === 'quer'
      ? datei('video-quer.mp4', 'video/mp4')
      : datei('bild-c-hoch.webp', 'image/webp');
  const dateien = [a, b, c];
  const manifest: Manifest = {
    schema: 1,
    bildschirm: {
      id: id(1),
      kuerzel: 'S-03',
      name: 'Foyer links',
      ausrichtung,
      aufloesung:
        ausrichtung === 'quer' ? { breite: 1920, hoehe: 1080 } : { breite: 1080, hoehe: 1920 },
      zeitzone: 'Europe/Berlin',
    },
    abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false },
    zeitplan: [
      {
        id: id(201),
        art: 'standard',
        modus: 'fest',
        playlist_id: PLAYLIST,
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '07:00',
        bis: '22:00',
        gueltig_ab: null,
        gueltig_bis: null,
      },
    ],
    playlists: [
      {
        id: PLAYLIST,
        name: 'Foyer',
        folien: [
          { id: FOLIE.a, art: 'bild', dauer_ms: 10_000, datei: a.sha256 },
          { id: FOLIE.b, art: 'bild', dauer_ms: 5_000, datei: b.sha256 },
          ausrichtung === 'quer'
            ? { id: FOLIE.c, art: 'video', dauer_ms: 2_000, datei: c.sha256 }
            : { id: FOLIE.c, art: 'bild', dauer_ms: 8_000, datei: c.sha256 },
        ],
      },
    ],
    dateien: dateien.map((d) => ({ sha256: d.sha256, groesse: d.inhalt.length, mime: d.mime })),
  };
  return { manifest, dateien };
}

export interface AgentZustand {
  status: {
    zustand: 'koppeln' | 'bereit' | 'neu_koppeln' | 'gesperrt';
    code?: string;
    neu_laden: number;
    identifizieren_bis?: string;
    testbild_bis?: string;
    pruefseite_bis?: string;
    manifest_version?: string;
    logo: boolean;
    /** Wide word mark instead of the round test logo. */
    logoBreit?: boolean;
    agent: string;
  };
  /** Manifest content as the agent would deliver it; null = none (404). */
  manifest: unknown;
  /** false: the agent does not answer at all (stopped, crashed). */
  erreichbar: boolean;
  /** false: media files answer 404 (deleted, damaged). */
  medien: boolean;
  lebenszeichen: string[];
  /** Last body of a life sign (state plus playlist and slide). */
  letzteMeldung?: Record<string, unknown>;
  statusAbfragen: number;
  /** Answer of /api/diagnose (info panel). */
  diagnose: Record<string, unknown>;
  /** Calls of POST /api/diagnose/pruefen. */
  pruefungen: number;
}

/** Installs the routes and returns the mutable state. */
export async function agent(
  page: Page,
  ausrichtung: Ausrichtung,
  mitManifest = true,
): Promise<AgentZustand> {
  const { manifest, dateien } = beispiel(ausrichtung);
  const z: AgentZustand = {
    status: {
      zustand: 'bereit',
      neu_laden: 0,
      manifest_version: mitManifest ? 'v1' : undefined,
      logo: false,
      agent: 'infobildschirme-agent/test',
    },
    manifest: mitManifest ? manifest : null,
    erreichbar: true,
    medien: true,
    lebenszeichen: [],
    statusAbfragen: 0,
    pruefungen: 0,
    diagnose: {
      rechnername: 'player-1f3e',
      schnittstellen: [],
      server: 'https://signage.example.com',
      gekoppelt: false,
      verbunden: false,
      uhrzeit: new Date(Date.UTC(2027, 0, 13, 9, 0)).toISOString(),
      synchronisiert: true,
      agent: 'infobildschirme-agent/test',
      image: 'infobildschirme-player/test',
      geraet: 'Hersteller A Mini-PC X',
      display: 'steuerbar per RS232',
      pruefung: {
        geprueft_um: new Date(Date.UTC(2027, 0, 13, 9, 0)).toISOString(),
        schritte: [
          {
            id: 'netz',
            name: 'Netzwerk',
            zustand: 'ok',
            text: 'enp2s0 verbunden (Kabel) · 1 Gbit/s',
          },
          { id: 'ip', name: 'IP-Adresse', zustand: 'ok', text: '10.0.0.23/24' },
          { id: 'router', name: 'Router', zustand: 'ok', text: '10.0.0.1 (enp2s0)' },
          { id: 'dns', name: 'DNS', zustand: 'ok', text: 'vpn.example.com → 203.0.113.10' },
          { id: 'uhr', name: 'Uhrzeit', zustand: 'ok', text: 'synchronisiert' },
          { id: 'vpnserver', name: 'VPN-Server', zustand: 'ok', text: 'erreichbar' },
          {
            id: 'vpnanmeldung',
            name: 'VPN-Anmeldung',
            zustand: 'fehler',
            text: 'fehlgeschlagen: Anmeldedaten ungültig oder abgelaufen (4 Versuche)',
            tun: 'Anmeldedaten und Server-Adresse im Anmeldeskript prüfen, Image neu bauen',
          },
          { id: 'vpnverbindung', name: 'VPN-Verbindung', zustand: 'offen', text: 'nicht geprüft' },
          { id: 'verwaltung', name: 'Verwaltung', zustand: 'offen', text: 'nicht geprüft' },
          { id: 'kopplung', name: 'Kopplung', zustand: 'offen', text: 'nicht geprüft' },
          { id: 'gateway', name: 'Gateway', zustand: 'offen', text: 'nicht geprüft' },
        ],
      },
      verlauf: [
        {
          zeit: new Date(Date.UTC(2027, 0, 13, 8, 58)).toISOString(),
          text: 'Prüfung: VPN-Anmeldung: fehlgeschlagen',
        },
      ],
    },
  };
  await page.route('**/api/status', (route) => {
    z.statusAbfragen += 1;
    return z.erreichbar ? route.fulfill({ json: z.status }) : route.abort('connectionrefused');
  });
  await page.route('**/api/manifest', (route) => {
    if (!z.erreichbar) return route.abort('connectionrefused');
    return z.manifest
      ? route.fulfill({ json: z.manifest })
      : route.fulfill({ status: 404, body: 'Kein Manifest' });
  });
  await page.route('**/api/diagnose/pruefen', (route) => {
    z.pruefungen += 1;
    return z.erreichbar ? route.fulfill({ json: z.diagnose }) : route.abort('connectionrefused');
  });
  await page.route('**/api/diagnose', (route) =>
    z.erreichbar ? route.fulfill({ json: z.diagnose }) : route.abort('connectionrefused'),
  );
  await page.route('**/api/lebenszeichen', (route) => {
    if (!z.erreichbar) return route.abort('connectionrefused');
    const body = route.request().postDataJSON() as { zustand: string };
    z.lebenszeichen.push(body.zustand);
    z.letzteMeldung = body;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/medien/*', (route) => {
    const sha = route.request().url().split('/').pop();
    const d = dateien.find((x) => x.sha256 === sha);
    if (!d || !z.medien) return route.fulfill({ status: 404 });
    return route.fulfill({ body: d.inhalt, contentType: d.mime });
  });
  await page.route('**/logo', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: z.status.logoBreit
        ? '<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="100" viewBox="0 0 150 10"><rect width="150" height="10"/></svg>'
        : '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
    }),
  );
  return z;
}
