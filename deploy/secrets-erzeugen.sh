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
