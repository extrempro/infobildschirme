// Entry point of the gateway container (Node type stripping, no build step).
import pg from 'pg';
import { databaseUrl, readSetting, requireSetting } from './lib/server/config.ts';
import { startGateway } from './lib/server/gateway/server.ts';
import { medienPfad } from './lib/server/medien/ablage.ts';

async function main(): Promise<void> {
  const connectionString = databaseUrl('GATEWAY_DATABASE');
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    application_name: 'infobildschirme-gateway',
  });
  pool.on('error', (err) => console.error('Gateway: Datenbankverbindung fehlerhaft:', err.message));
  const gateway = await startGateway({
    tls: {
      key: requireSetting('GATEWAY_TLS_KEY'),
      cert: requireSetting('GATEWAY_TLS_CERT') + requireSetting('CA_INTERMEDIATE_CERT'),
      ca: [requireSetting('CA_INTERMEDIATE_CERT'), requireSetting('CA_ROOT_CERT')],
    },
    pool,
    listen: { connectionString, application_name: 'infobildschirme-gateway-listen' },
    port: Number(readSetting('GATEWAY_PORT') ?? 8443),
    host: readSetting('GATEWAY_HOST_BIND') ?? '0.0.0.0',
    medienRoot: medienPfad(),
  });
  const stop = async () => {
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
