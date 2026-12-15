# shellcheck shell=sh
# Notfall-Konsole (Strg+Alt+F9): Nach der Anmeldung als root startet das Wartungsmenü statt
# einer Shell. Nur auf tty9 – der Rettungsmodus und SSH bleiben eine normale Shell. Aus dem
# Menü geöffnete Shells tragen INFOBILDSCHIRME_WARTUNG und starten das Menü nicht noch einmal.
if [ "$(id -u)" = 0 ] && [ -z "${INFOBILDSCHIRME_WARTUNG:-}" ] && [ "$(tty 2>/dev/null)" = /dev/tty9 ]; then
  exec /usr/local/sbin/infobildschirme-wartung
fi
