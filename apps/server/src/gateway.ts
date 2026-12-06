// Entry point of the gateway container (Node type stripping, no build step).
import pg from 'pg';
import { databaseUrl, readSetting, requireSetting } from './lib/server/config.ts';
import { startGateway } from './lib/server/gateway/server.ts';
import { gatewayTlsAbwarten, gatewayTlsLesen } from './lib/server/gateway/zertifikat.ts';
import { medienPfad } from './lib/server/medien/ablage.ts';

/** How often the gateway looks for a renewed certificate. */
const PRUEFEN_MS = Number(readSetting('GATEWAY_ZERTIFIKAT_PRUEFEN_S') ?? 300) * 1000;

async function main(): Promise<void> {
  const connectionString = databaseUrl('GATEWAY_DATABASE');
  const pfad = requireSetting('ZERTIFIKATE_PFAD');
  const zwischen = requireSetting('CA_INTERMEDIATE_CERT');
  const wurzel = requireSetting('CA_ROOT_CERT');
  const lesen = () => gatewayTlsLesen(pfad, zwischen, wurzel);
  let aktuell = await gatewayTlsAbwarten(lesen);

  const pool = new pg.Pool({
    connectionString,
    max: 10,
    application_name: 'infobildschirme-gateway',
  });
  pool.on('error', (err) => console.error('Gateway: Datenbankverbindung fehlerhaft:', err.message));
  const gateway = await startGateway({
    tls: aktuell.tls,
    pool,
    listen: { connectionString, application_name: 'infobildschirme-gateway-listen' },
    port: Number(readSetting('GATEWAY_PORT') ?? 8443),
    host: readSetting('GATEWAY_HOST_BIND') ?? '0.0.0.0',
    medienRoot: medienPfad(),
  });

  const pruefen = setInterval(() => {
    void lesen()
      .then((neu) => {
        if (!neu || neu.fingerabdruck === aktuell.fingerabdruck) return;
        gateway.tlsNeuLaden(neu.tls);
        aktuell = neu;
        console.log('Gateway: neues Zertifikat übernommen');
      })
      .catch((err: unknown) =>
        console.error(
          'Gateway: Zertifikat nicht geprüft:',
          err instanceof Error ? err.message : err,
        ),
      );
  }, PRUEFEN_MS);

  const stop = async () => {
    clearInterval(pruefen);
    await gateway.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
}

main().catch((err: unknown) => {
  console.error('Gateway konnte nicht starten:', err instanceof Error ? err.message : err);
  process.exit(1);
});
