import { describe, expect, it } from 'vitest';
import { agentStand, imageStand, systemVersion, type Meldung } from './stand.ts';

const m = (zustand: string | null, version: string | null = '0.136.0'): Meldung => ({
  update_version: zustand ? version : null,
  zustand,
  meldung: null,
  bytes: null,
  gesamt: null,
  seit: null,
});

describe('Stand von Image und Agent-Paket', () => {
  it('Version des Images aus seinem Namen, sonst die des Agents', () => {
    expect(systemVersion('debian-13-0.135.0', 'infobildschirme-agent/0.136.0')).toBe('0.135.0');
    expect(systemVersion('unbekannt', 'infobildschirme-agent/0.136.0')).toBe('0.136.0');
    expect(systemVersion(null, null)).toBeNull();
  });

  it('gemeldeter Stand: wartet lässt sich sofort einspielen, Fehler erneut versuchen', () => {
    expect(agentStand(m('wartet'), true, '0.135.0', '0.135.0', '0.136.0')).toMatchObject({
      zustand: 'wartet',
      jetzt: '0.136.0',
      erneut: null,
    });
    expect(agentStand(m('fehler'), true, '0.135.0', '0.135.0', '0.136.0')).toMatchObject({
      jetzt: null,
      erneut: '0.136.0',
    });
  });

  it('ohne Meldung (Agent 0.135.x) gilt ein Ziel als wartend, läuft es, als aktuell', () => {
    expect(agentStand(m(null), true, '0.135.0', '0.135.0', '0.136.0')).toMatchObject({
      update_version: '0.136.0',
      zustand: 'wartet',
      meldung: 'Noch keine Meldung vom Gerät',
      jetzt: '0.136.0',
    });
    expect(agentStand(m(null), true, '0.136.0', '0.135.0', '0.136.0').zustand).toBe('aktuell');
    // report about an older package
    expect(agentStand(m('aktuell'), true, '0.136.0', '0.135.0', '0.137.0')).toMatchObject({
      update_version: '0.137.0',
      zustand: 'wartet',
    });
    // no device or no target: nothing
    expect(agentStand(m(null), false, null, null, '0.136.0').zustand).toBeNull();
    expect(agentStand(m(null), true, '0.135.0', '0.135.0', null).zustand).toBeNull();
  });

  it('war aktuell, läuft wieder älter: zurückgesetzt', () => {
    expect(agentStand(m('aktuell'), true, '0.135.0', '0.135.0', '0.136.0')).toMatchObject({
      zustand: 'zurueckgesetzt',
      meldung: 'Läuft wieder mit Agent 0.135.0',
      jetzt: null,
      erneut: '0.136.0',
    });
  });

  it('läuft schon, meldet aber noch „einspielen“: wird geprüft', () => {
    expect(agentStand(m('einspielen'), true, '0.136.0', '0.135.0', '0.136.0')).toMatchObject({
      zustand: 'pruefung',
      jetzt: null,
      erneut: null,
    });
    expect(agentStand(m('einspielen'), true, '0.135.0', '0.135.0', '0.136.0').zustand).toBe(
      'einspielen',
    );
    expect(imageStand(m('einspielen'), true, '0.136.0', '0.136.0').zustand).toBe('pruefung');
    expect(imageStand(m('einspielen'), true, '0.135.0', '0.136.0').zustand).toBe('einspielen');
    expect(imageStand(m('aktuell'), true, '0.136.0', '0.136.0').zustand).toBe('aktuell');
  });

  it('hat das Image aufgeholt, zählt die alte Meldung nicht mehr', () => {
    expect(agentStand(m('fehler'), true, '0.136.0', '0.136.0', null).zustand).toBeNull();
    expect(agentStand(m('fehler'), true, '0.135.0', '0.135.0', null).zustand).toBe('fehler');
  });
});
