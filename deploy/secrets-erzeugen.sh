#!/bin/sh
# Erzeugt zufällige Passwörter für die Docker-Secrets, falls sie noch fehlen.
# Die Dateien liegen in deploy/secrets/ (steht in .gitignore) und gehören in den Passwort-Tresor.
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p secrets
for name in db_owner_password db_app_password db_gateway_password db_worker_password; do
  if [ ! -s "secrets/$name" ]; then
    openssl rand -base64 33 | tr -d '\n/+=' > "secrets/$name"
    echo "secrets/$name erzeugt"
  fi
done
# App-Schlüssel: genau 32 Byte, base64 (verschlüsselt z. B. TOTP-Geheimnisse in der Datenbank)
if [ ! -s secrets/settings_key ]; then
  openssl rand -base64 32 | tr -d '\n' > secrets/settings_key
  echo "secrets/settings_key erzeugt"
fi
# Von Hand zu füllen (leer = Funktion aus): Client-Secret des Identity Providers,
# Schlüssel der Zwischen-CA, TLS-Schlüssel des Gateways und Schlüssel der Manifest-Signatur
# (siehe README, „Koppeln einrichten“)
for name in oidc_client_secret ca_intermediate_key gateway_tls_key manifest_signatur_key; do
  [ -e "secrets/$name" ] || : > "secrets/$name"
done
mkdir -p ca
