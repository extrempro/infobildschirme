#!/bin/sh
# Erzeugt zufällige Passwörter für die Docker-Secrets, falls sie noch fehlen.
# Die Dateien liegen in deploy/secrets/ (steht in .gitignore) und gehören in den Passwort-Tresor.
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p secrets
for name in db_owner_password db_app_password; do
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
# Client-Secret des Identity Providers: von Hand eintragen, wenn SSO genutzt wird
[ -e secrets/oidc_client_secret ] || : > secrets/oidc_client_secret
