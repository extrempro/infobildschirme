## Was und warum

<!-- Kurz beschreiben, was sich ändert und warum. Bezug zur Spec (Abschnitt) nennen. -->

## Prüfliste

- [ ] **Tests:** Unit-Tests für neue Funktionen; E2E für neue oder geänderte Screens (drei Profile, axe-core); `pnpm test`, `pnpm check`, `pnpm lint` grün
- [ ] **Barrierefreiheit:** WCAG 2.2 AA geprüft, Eintrag in `docs/a11y-wcag22.md` aktualisiert
- [ ] **Gebrauchstauglichkeit:** bei größeren Features ISO 9241-110 geprüft (`docs/usability-iso9241.md`)
- [ ] **Sicherheit:** Rechte serverseitig, RLS-Test für neue Tabellen mit `bereich_id`, `docs/security/asvs-l2.md` aktualisiert
- [ ] **Doku:** Spec, Datenschutz und `deploy/README.md` geprüft
- [ ] **Handbuch:** geprüft, ob das Handbuch angepasst werden muss
- [ ] **Vertraulichkeit:** keine echten Namen, Domains, IPs, Zugangsdaten oder Mengen
- [ ] **Version/CHANGELOG:** angepasst, falls die App betroffen ist
