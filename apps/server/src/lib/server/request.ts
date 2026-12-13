import type { RequestEvent } from '@sveltejs/kit';

/** Client address as seen by the adapter (behind the reverse proxy: ADDRESS_HEADER/XFF_DEPTH). */
export function clientIp(event: Pick<RequestEvent, 'getClientAddress'>): string | null {
  try {
    return event.getClientAddress();
  } catch {
    return null;
  }
}

/** Paths reachable without login. */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/healthz' ||
    pathname === '/metrics' ||
    pathname === '/abmelden' ||
    pathname === '/anmelden' ||
    pathname.startsWith('/anmelden/') ||
    pathname.startsWith('/einladung/') ||
    pathname.startsWith('/api/player/') ||
    // build service (from 0.84.0): own bearer token, checked in the route
    pathname.startsWith('/api/bau/') ||
    pathname.startsWith('/_app/') ||
    pathname === '/favicon.svg' ||
    pathname === '/robots.txt'
  );
}

/** Uploads stream to disk with their own limits; every other request body stays small. */
export const UPLOAD_PFAD = '/inhalte/medien/hochladen';
/** Image update packages (Verwaltung › Updates), streamed like media uploads. */
export const UPDATE_UPLOAD_PFAD = '/verwaltung/updates/hochladen';
/** Replacing the file of a medium (from 0.85.0): /inhalte/medien/<uuid>/ersetzen. */
const ERSETZEN_PFAD = /^\/inhalte\/medien\/[0-9a-f-]{36}\/ersetzen$/;
const FORM_MAX_BYTES = 1024 * 1024;

/** 413/411 for oversized or unsized bodies outside the upload (BODY_SIZE_LIMIT is raised for uploads). */
export function bodyPruefen(request: Request, path: string): Response | null {
  if (
    ['GET', 'HEAD', 'OPTIONS'].includes(request.method) ||
    path === UPLOAD_PFAD ||
    path === UPDATE_UPLOAD_PFAD ||
    ERSETZEN_PFAD.test(path)
  )
    return null;
  const laenge = request.headers.get('content-length');
  if (laenge === null) {
    return request.headers.has('transfer-encoding')
      ? new Response('Länge der Anfrage fehlt', { status: 411 })
      : null;
  }
  const n = Number(laenge);
  return !Number.isFinite(n) || n > FORM_MAX_BYTES
    ? new Response('Anfrage zu groß', { status: 413 })
    : null;
}
