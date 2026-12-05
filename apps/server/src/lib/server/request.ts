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
    pathname === '/abmelden' ||
    pathname === '/anmelden' ||
    pathname.startsWith('/anmelden/') ||
    pathname.startsWith('/einladung/') ||
    pathname.startsWith('/api/player/') ||
    pathname.startsWith('/_app/') ||
    pathname === '/favicon.svg' ||
    pathname === '/robots.txt'
  );
}
