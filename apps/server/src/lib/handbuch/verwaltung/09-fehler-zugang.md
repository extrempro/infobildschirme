---
id: fehler.zugang
titel: Anmeldung und Rechte
kurz: Jemand kommt nicht hinein oder sieht etwas nicht – SSO-Gruppen, Rollen, Bereiche und „Ansicht als“.
gruppe: Fehlersuche
---
## Anmeldung klappt nicht
- **Firmenkonto ohne passende SSO-Gruppe:** Die Anmeldung wird abgelehnt. Die Person in eine Gruppe aufnehmen, die unter [SSO-Gruppen](/verwaltung/gruppen) eingetragen ist.
- **Gruppe eingetragen, trotzdem keine Rolle:** Die Kennung der Gruppe stimmt nicht oder der Identity Provider schickt die Gruppe nicht im Token mit.
- **Lokales Konto:** Passwort oder zweiter Faktor verloren → auf der Seite des Kontos „Zugang zurücksetzen“ und den neuen Link weitergeben.
- **Einladung abgelaufen:** Links gelten 7 Tage und nur einmal. Neue Einladung.
- Zu viele Versuche sperren eine Weile (Ratenbegrenzung); kurz warten.

## Jemand sieht etwas nicht
- Rollen gelten **je Bereich** (bzw. „Bildschirme pflegen“ je Standort). Wer Redaktion in „Öffentlich“ ist, sieht „Intern“ nicht.
- Knöpfe ohne Recht werden ausgeblendet, nicht ausgegraut.
- Eine Funktion ist im Bereich nicht eingeschaltet – dann fehlt der Menüpunkt für alle.
- Mit [Ansicht als …](thema:verwaltung.ansicht) siehst du die App genau so wie die Person.

## Zugang entziehen
- Firmenkonto: beim Identity Provider aus der Gruppe nehmen. Wirkt bei der nächsten Anmeldung; Löschen in der App allein reicht nicht, das Konto entsteht sonst neu.
- Lokales Konto: in der App löschen.
- Rollenänderungen wirken sofort, auch in laufenden Sitzungen.
