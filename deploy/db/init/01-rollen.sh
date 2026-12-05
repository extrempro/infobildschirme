#!/bin/sh
# Läuft einmal beim ersten Start des Datenbank-Containers (als Eigentümer der Datenbank).
# Legt die Anmelde-Rollen der Anwendung und des Gateways an. Tabellen und Rechte setzt die Migration (Worker).
set -eu

app_password="$(cat "${APP_DB_PASSWORD_FILE:?APP_DB_PASSWORD_FILE fehlt}")"
gateway_password="$(cat "${GATEWAY_DB_PASSWORD_FILE:?GATEWAY_DB_PASSWORD_FILE fehlt}")"
worker_password="$(cat "${WORKER_DB_PASSWORD_FILE:?WORKER_DB_PASSWORD_FILE fehlt}")"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$app_password" -v gateway_password="$gateway_password" \
  -v worker_password="$worker_password" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_rw') THEN
    CREATE ROLE signage_rw NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_jobs') THEN
    CREATE ROLE signage_jobs NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_gateway') THEN
    CREATE ROLE signage_gateway NOLOGIN;
  END IF;
END
$$;
SELECT format('CREATE ROLE signage_app LOGIN PASSWORD %L', :'app_password')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_app') \gexec
GRANT signage_rw TO signage_app;
SELECT format('GRANT CONNECT ON DATABASE %I TO signage_app', current_database()) \gexec
-- Gateway: nur die Funktionen gateway_* (Rechte setzt die Migration)
SELECT format('CREATE ROLE signage_gw LOGIN PASSWORD %L', :'gateway_password')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_gw') \gexec
GRANT signage_gateway TO signage_gw;
SELECT format('GRANT CONNECT ON DATABASE %I TO signage_gw', current_database()) \gexec
-- Worker: Hintergrundaufträge mit der Rolle signage_jobs (Rechte setzt die Migration)
SELECT format('CREATE ROLE signage_wk LOGIN PASSWORD %L', :'worker_password')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_wk') \gexec
GRANT signage_jobs TO signage_wk;
SELECT format('GRANT CONNECT ON DATABASE %I TO signage_wk', current_database()) \gexec
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
SQL
