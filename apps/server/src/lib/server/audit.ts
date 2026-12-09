import { isIPv4, isIPv6 } from 'node:net';

export interface Queryable {
  query: (text: string, values?: unknown[]) => Promise<unknown>;
}

export type Ergebnis = 'ok' | 'fehler' | 'abgelehnt';

export interface AuditEintrag {
  /** Who acted; id null for the IT on the command line (update-cli). */
  benutzer?: { id: string | null; anzeigename: string } | null;
  bereichId?: string | null;
  modul: string;
  aktion: string;
  objekt?: string | null;
  ergebnis: Ergebnis;
  details?: Record<string, unknown> | null;
  ip?: string | null;
}

/** Shortens an IP address for the audit log: IPv4 to /24, IPv6 to /48 (spec 12.1, 16). */
export function shortenIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  const v4 = mapped ? mapped[1]! : ip;
  if (isIPv4(v4)) {
    const parts = v4.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
  }
  if (isIPv6(ip)) {
    const [head] = ip.split('::');
    const groups = (head ?? '').split(':').filter(Boolean);
    while (groups.length < 3) groups.push('0');
    return `${groups.slice(0, 3).join(':')}::`;
  }
  return null;
}

/** Appends an entry to the audit log (the table only allows inserts). */
export async function writeAudit(db: Queryable, e: AuditEintrag): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (benutzer_id, anzeigename, bereich_id, modul, aktion, objekt, ergebnis, details, ip_gekuerzt)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      e.benutzer?.id ?? null,
      e.benutzer?.anzeigename ?? null,
      e.bereichId ?? null,
      e.modul,
      e.aktion,
      e.objekt ?? null,
      e.ergebnis,
      e.details ? JSON.stringify(e.details) : null,
      shortenIp(e.ip),
    ],
  );
}
