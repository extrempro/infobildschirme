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
# Passphrase der Datensicherung (GnuPG, AES-256): ohne sie lassen sich Sicherungen nicht
# zurückspielen – getrennt vom Server im Passwort-Tresor aufbewahren.
if [ ! -s secrets/backup_key ]; then
  openssl rand -base64 48 | tr -d '\n' > secrets/backup_key
  echo "secrets/backup_key erzeugt"
fi
# App-Schlüssel: genau 32 Byte, base64 (verschlüsselt z. B. TOTP-Geheimnisse in der Datenbank)
if [ ! -s secrets/settings_key ]; then
  openssl rand -base64 32 | tr -d '\n' > secrets/settings_key
  echo "secrets/settings_key erzeugt"
fi
# Von Hand zu füllen (leer = Funktion aus): Client-Secret des Identity Providers und
# Schlüssel der Zwischen-CA (siehe README, „Eigene CA und Zertifikate“). Gateway- und
# Manifest-Zertifikat erzeugt der Worker selbst.
# bau_token: Bau aus der Verwaltung (siehe README, „Bau-Dienst“).
for name in oidc_client_secret ca_intermediate_key backup_s3_access_key backup_s3_secret_key bau_token; do
  [ -e "secrets/$name" ] || : > "secrets/$name"
done
# Tokens weiterer Datenquellen (z. B. Zabbix): eine Datei je Token, Name wie in der Verwaltung
mkdir -p secrets/datenquellen
mkdir -p ca
