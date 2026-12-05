#!/bin/sh
# Läuft einmal beim ersten Start des Datenbank-Containers (als Eigentümer der Datenbank).
# Legt die Anmelde-Rolle der Anwendung an. Tabellen und Rechte setzt die Migration (Worker).
set -eu

app_password="$(cat "${APP_DB_PASSWORD_FILE:?APP_DB_PASSWORD_FILE fehlt}")"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$app_password" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_rw') THEN
    CREATE ROLE signage_rw NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_jobs') THEN
    CREATE ROLE signage_jobs NOLOGIN;
  END IF;
END
$$;
SELECT format('CREATE ROLE signage_app LOGIN PASSWORD %L', :'app_password')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_app') \gexec
GRANT signage_rw TO signage_app;
SELECT format('GRANT CONNECT ON DATABASE %I TO signage_app', current_database()) \gexec
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
SQL
