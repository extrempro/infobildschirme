export interface HealthResult {
  ok: boolean;
  body: { status: 'ok' | 'fehler'; datenbank: 'ok' | 'fehler' };
}

/** Health check for the container; never exposes error details. */
export async function checkHealth(
  pingDb: () => Promise<void>,
  timeoutMs = 2_000,
): Promise<HealthResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pingDb(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
    return { ok: true, body: { status: 'ok', datenbank: 'ok' } };
  } catch {
    return { ok: false, body: { status: 'fehler', datenbank: 'fehler' } };
  } finally {
    clearTimeout(timer);
  }
}
