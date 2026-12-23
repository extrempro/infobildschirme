import { describe, expect, it } from 'vitest';
import {
  ereignis,
  geraetAus,
  geraetName,
  korrekturAus,
  flotteZeile,
  steuerungAus,
  kennzahlen,
  logFilter,
  logText,
  netzAus,
  sammelZiele,
  syncStand,
  updateErneut,
  updateJetzt,
  versionNeuer,
  wiedergabeAus,
  type FlotteRoh,
} from './flotte.ts';

const now = Date.UTC(2027, 0, 13, 10, 0);

function roh(over: Partial<FlotteRoh> = {}): FlotteRoh {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    gruppe_id: '00000000-0000-4000-8000-0000000000a1',
    bereich_id: '00000000-0000-4000-8000-0000000000b1',
    aktiv: true,
    nummer: 3,
    name: 'Foyer',
    gruppe: 'Gruppe A',
    standort: 'Standort A',
    bereich: 'Öffentlich',
    letzter_heartbeat: new Date(now - 30_000),
    messwerte: {
      temperatur_c: 48.5,
      speicher_belegt_prozent: 31,
      signal_dbm: -60,
      laufzeit_s: 7200,
      manifest_version: 'a'.repeat(32),
    },
    update_ring: 1,
    version: 'infobildschirme-agent/0.16.0',
    zertifikat_gueltig_bis: new Date(now + 200 * 864e5),
    update_version: null,
    update_zustand: null,
    manifest_version: 'a'.repeat(32),
    gesperrt: false,
    ...over,
  };
}

describe('flotteZeile', () => {
  it('online ohne Hinweise mit Messwerten und aktuellem Stand', () => {
    const z = flotteZeile(roh(), now);
    expect(z).toMatchObject({
      kuerzel: 'S-03',
      status: 'online',
      statusText: 'Online',
      version: '0.16.0',
      ring: 1,
      laufzeitS: 7200,
      temperatur: 48.5,
      sync: 'aktuell',
      hinweise: [],
    });
  });

  it('sammelt Hinweise: Temperatur, Update-Fehler, Zertifikat', () => {
    const z = flotteZeile(
      roh({
        messwerte: { temperatur_c: 75 },
        update_version: '0.16.1',
        update_zustand: 'fehler',
        zertifikat_gueltig_bis: new Date(now + 3 * 864e5),
      }),
      now,
    );
    expect(z.status).toBe('warnung');
    expect(z.hinweise).toEqual([
      'Temperatur 75 °C',
      'Update 0.16.1 fehlgeschlagen',
      'Gerätezertifikat läuft bald ab',
    ]);
    expect(z.sync).toBe('unbekannt');
  });

  it('offline, nie verbunden und gesperrt sind Hinweise', () => {
    expect(
      flotteZeile(roh({ letzter_heartbeat: new Date(now - 10 * 60_000) }), now).hinweise,
    ).toContain('Keine Meldung seit mehr als 5 Minuten');
    expect(flotteZeile(roh({ letzter_heartbeat: null }), now).hinweise).toEqual([
      'Noch nie verbunden',
    ]);
    expect(flotteZeile(roh({ gesperrt: true }), now).hinweise).toContain('Gerät gesperrt');
    expect(
      flotteZeile(roh({ update_version: '0.16.1', update_zustand: 'zurueckgesetzt' }), now)
        .hinweise,
    ).toEqual(['Update 0.16.1 zurückgesetzt']);
  });
});

describe('syncStand', () => {
  it('vergleicht Manifest auf Server und Player', () => {
    expect(syncStand('a', 'a')).toBe('aktuell');
    expect(syncStand('a', 'b')).toBe('laedt');
    expect(syncStand(null, 'b')).toBe('unbekannt');
    expect(syncStand('a', undefined)).toBe('unbekannt');
  });
});

describe('kennzahlen', () => {
  it('zählt online (inkl. Warnung), Hinweise und offline', () => {
    const k = kennzahlen([
      flotteZeile(roh(), now),
      flotteZeile(roh({ messwerte: { temperatur_c: 80 } }), now),
      flotteZeile(roh({ letzter_heartbeat: null }), now),
    ]);
    expect(k).toEqual({ gesamt: 3, online: 2, mitHinweisen: 2, offline: 1, update: 0 });
  });
});

describe('ereignis', () => {
  const basis = {
    zeit: new Date(now),
    anzeigename: '[Name IT]',
    modul: 'bildschirme',
    ergebnis: 'ok' as const,
  };

  it('Befehle mit Art und Ergebnis', () => {
    expect(
      ereignis({ ...basis, aktion: 'befehl_gesendet', details: { art: 'identifizieren' } }),
    ).toMatchObject({ art: 'Befehl', text: '„Identifizieren“ gesendet', wer: '[Name IT]' });
    expect(
      ereignis({
        ...basis,
        anzeigename: null,
        ergebnis: 'fehler',
        aktion: 'befehl_ergebnis',
        details: { art: 'neu_starten', status: 'nicht_zugestellt' },
      }),
    ).toMatchObject({ text: '„Player neu starten“ nicht zugestellt', fehler: true, wer: null });
  });

  it('Update-Ring und Unbekanntes', () => {
    expect(
      ereignis({
        ...basis,
        modul: 'updates',
        aktion: 'ring_gesetzt',
        details: { vorher: 2, nachher: 0 },
      }),
    ).toMatchObject({ art: 'Update', text: 'Update-Ring von 2 auf 0 gesetzt' });
    expect(ereignis({ ...basis, aktion: 'etwas_neues', details: null })).toMatchObject({
      art: 'Protokoll',
      text: 'etwas neues',
    });
  });
});

describe('Netz und Wiedergabe aus dem Heartbeat', () => {
  it('liest das Netz, VPN-Probleme werden zum Hinweis', () => {
    const m = {
      latenz_ms: 23,
      netz: {
        art: 'kabel',
        schnittstelle: 'enp2s0',
        adresse: '10.0.0.23/24',
        router: '10.0.0.1',
        geschwindigkeit: '1 Gbit/s',
        vpn: 'getrennt',
      },
    };
    expect(netzAus(m)).toMatchObject({
      art: 'Kabel',
      adresse: '10.0.0.23/24',
      vpn: 'nicht verbunden',
      vpnFehler: true,
    });
    const z = flotteZeile(roh({ messwerte: m }), now);
    expect(z).toMatchObject({ latenzMs: 23, verbindung: 'Kabel' });
    expect(z.hinweise).toEqual(['VPN nicht verbunden']);
  });

  it('ohne Netz und Wiedergabe in den Messwerten', () => {
    expect(netzAus({})).toMatchObject({ art: null, vpn: null, vpnFehler: false });
    expect(netzAus(null).adresse).toBeNull();
    expect(wiedergabeAus({ wiedergabe: 'x' })).toEqual({
      zustand: null,
      playlist: null,
      folie: null,
      folien: null,
      folieSeit: null,
    });
  });

  it('liest die Wiedergabe', () => {
    expect(
      wiedergabeAus({
        wiedergabe: { zustand: 'playlist', playlist: 'Foyer', folie: 2, folien: 5 },
      }),
    ).toEqual({
      zustand: 'spielt eine Playlist',
      playlist: 'Foyer',
      folie: 2,
      folien: 5,
      folieSeit: null,
    });
  });
});

describe('Logs', () => {
  const zeilen = [
    { t: '2027-01-13T09:00:00Z', p: 6, q: 'infobildschirme-agent.service', m: 'verbunden' },
    { t: '2027-01-13T09:00:01Z', p: 4, q: 'kernel', m: 'firmware: failed to load' },
    { t: '2027-01-13T09:00:02Z', p: 3, q: 'iwd', m: 'Fehler' },
  ];
  it('filtert nach Warnungen und Fehlern', () => {
    expect(logFilter(zeilen, 'alle')).toHaveLength(3);
    expect(logFilter(zeilen, 'warnungen').map((z) => z.q)).toEqual(['kernel', 'iwd']);
    expect(logFilter(zeilen, 'fehler').map((z) => z.q)).toEqual(['iwd']);
  });
  it('schreibt Text mit deutscher Zeit und Stufe', () => {
    expect(logText(zeilen).split('\n')[1]).toBe(
      '13.01.2027, 10:00:01  Warnung   kernel  firmware: failed to load',
    );
  });
});

describe('Display und Sammelaktion', () => {
  it('Display aus durch die IT ist ein Hinweis', () => {
    const z = flotteZeile(roh({ messwerte: { display: { steuerbar: true, aus: true } } }), now);
    expect(z.display).toEqual({
      steuerbar: true,
      aus: true,
      steuerung: null,
      eingangSoll: null,
      korrektur: null,
    });
    expect(z.hinweise).toEqual(['Display von der IT ausgeschaltet']);
    expect(flotteZeile(roh(), now).display).toEqual({
      steuerbar: false,
      aus: false,
      steuerung: null,
      eingangSoll: null,
      korrektur: null,
    });
  });

  it('Eingang und letzte Korrektur (0.110.0)', () => {
    const z = flotteZeile(
      roh({
        display_eingang: 'HDMI 1',
        messwerte: {
          display: {
            steuerbar: true,
            aus: false,
            korrektur: {
              zeit: '2026-12-15T09:00:00Z',
              art: 'eingang',
              eingang: 'HDMI 1',
              vorher: 'HDMI 2',
            },
          },
        },
      }),
      now,
    );
    expect(z.display).toMatchObject({
      eingangSoll: 'HDMI 1',
      korrektur: { art: 'eingang', eingang: 'HDMI 1', vorher: 'HDMI 2' },
    });
    expect(korrekturAus({ zeit: 'x', art: 'weg' })).toBeNull();
    expect(
      ereignis({
        zeit: new Date(),
        anzeigename: null,
        modul: 'bildschirme',
        aktion: 'display_eingang_gelernt',
        ergebnis: 'ok',
        details: { eingang: 'HDMI 1' },
      }).text,
    ).toBe('Eingang HDMI 1 übernommen');
  });

  it('wählt nur Player mit aktivem Gerät: alle, mit Hinweisen, Gruppe', () => {
    const a = flotteZeile(roh(), now);
    const b = flotteZeile(
      roh({ id: 'b', gruppe_id: '00000000-0000-4000-8000-0000000000a2', letzter_heartbeat: null }),
      now,
    );
    const ohne = flotteZeile(roh({ id: 'c', aktiv: false }), now);
    expect(sammelZiele([a, b, ohne], 'alle').map((z) => z.id)).toEqual([a.id, 'b']);
    expect(sammelZiele([a, b, ohne], 'hinweise').map((z) => z.id)).toEqual(['b']);
    expect(
      sammelZiele([a, b, ohne], 'gruppe:00000000-0000-4000-8000-0000000000a1').map((z) => z.id),
    ).toEqual([a.id]);
    expect(sammelZiele([a, b], 'gruppe:x')).toEqual([]);
    expect(sammelZiele([a, b], 'unsinn')).toEqual([]);
  });

  it('Update jetzt: nur neuere, wartende Version', () => {
    expect(versionNeuer('0.26.1', '0.26.0')).toBe(true);
    expect(versionNeuer('1.0.0', '0.99.9')).toBe(true);
    expect(versionNeuer('0.26.0', '0.26.0')).toBe(false);
    expect(versionNeuer('dev', '0.26.0')).toBe(false);
    expect(updateJetzt(true, '0.26.0', '0.27.0', 'wartet')).toBe('0.27.0');
    expect(updateJetzt(true, '0.26.0', '0.27.0', 'bereit')).toBe('0.27.0');
    expect(updateJetzt(true, '0.26.0', '0.27.0', 'laedt')).toBeNull();
    expect(updateJetzt(true, '0.26.0', '0.27.0', 'fehler')).toBeNull();
    expect(updateJetzt(true, '0.26.0', '0.26.0', 'wartet')).toBeNull();
    expect(updateJetzt(false, '0.26.0', '0.27.0', 'wartet')).toBeNull();
    // erneut: only after an error or a rollback, and only agents from 0.122.0 know the command
    expect(updateErneut(true, '0.122.0', '0.123.0', 'fehler')).toBe('0.123.0');
    expect(updateErneut(true, '0.122.0', '0.123.0', 'zurueckgesetzt')).toBe('0.123.0');
    expect(updateErneut(true, '0.122.0', '0.123.0', 'wartet')).toBeNull();
    expect(updateErneut(true, '0.121.0', '0.123.0', 'fehler')).toBeNull();
    expect(updateErneut(true, '0.123.0', '0.123.0', 'fehler')).toBeNull();
    expect(updateErneut(false, '0.122.0', '0.123.0', 'fehler')).toBeNull();

    const mit = flotteZeile(
      roh({
        version: 'infobildschirme-agent/0.26.0',
        update_version: '0.27.0',
        update_zustand: 'wartet',
      } as never),
      now,
    );
    const ohne = flotteZeile(roh({ id: 'b' }), now);
    expect(mit.updateJetzt).toBe('0.27.0');
    expect(sammelZiele([mit, ohne], 'alle', 'update_jetzt').map((z) => z.id)).toEqual([mit.id]);
    expect(sammelZiele([mit, ohne], 'alle', 'neu_laden')).toHaveLength(2);
  });
});

describe('Uhr, HDMI und Start', () => {
  const mit = (m: Record<string, unknown>) =>
    flotteZeile(roh({ messwerte: { ...roh().messwerte, ...m } }), now);
  it('Hinweis erst ab 30 s Abweichung', () => {
    expect(mit({ uhr_abweichung_s: 12 }).hinweise).not.toContain('Uhr weicht um 12 s ab');
    expect(mit({ uhr_abweichung_s: -95.4 }).hinweise).toContain('Uhr weicht um 95 s ab');
  });
  it('kein HDMI-Signal nur, wenn das Display nicht von der IT aus ist', () => {
    expect(mit({ hdmi: { verbunden: false } }).hinweise).toContain(
      'Display aus oder nicht angeschlossen',
    );
    expect(
      mit({ hdmi: { verbunden: false }, display: { steuerbar: true, aus: true } }).hinweise,
    ).not.toContain('Display aus oder nicht angeschlossen');
  });
  it('liest HDMI und Start', () => {
    const z = mit({
      hdmi: { verbunden: true, modell: 'Modell A', modus: '1920x1080' },
      start: { grund: 'befehl', zeit: '2026-12-12T08:00:00Z' },
    });
    expect(z.hdmi).toEqual({ verbunden: true, modell: 'Modell A', modus: '1920x1080' });
    expect(z.start?.grund).toBe('befehl');
    expect(mit({ start: { grund: 'befehl', zeit: 'kaputt' } }).start).toBeNull();
  });
  it('Ereignis „neu_gestartet“ mit Grund', () => {
    const e = ereignis({
      zeit: new Date(now),
      anzeigename: null,
      modul: 'bildschirme',
      aktion: 'neu_gestartet',
      ergebnis: 'fehler',
      details: { grund: 'unerwartet' },
    });
    expect(e).toMatchObject({ art: 'Gerät', fehler: true });
    expect(e.text).toContain('Unerwarteter Neustart');
  });
});

describe('Gesundheit und Erreichbarkeit', () => {
  const mit = (m: Record<string, unknown>, over: Partial<FlotteRoh> = {}) =>
    flotteZeile(roh({ messwerte: { ...roh().messwerte, ...m }, ...over }), now);
  it('Bildprüfung als Hinweis', () => {
    const g = (zustand: string) => ({
      gesundheit: {
        ui_neustarts: 1,
        ui_fehler: 0,
        bilder_verworfen: 4,
        bild: { zustand, geprueft: '2026-12-12T08:00:00Z' },
      },
    });
    expect(mit(g('schwarz')).hinweise).toContain('Bild schwarz');
    expect(mit(g('haengt')).hinweise).toContain('Bild hängt');
    expect(mit(g('kein_foto')).hinweise).toContain('Bildschirmfoto gescheitert');
    const ok = mit(g('ok'));
    expect(ok.hinweise).not.toContain('Bild schwarz');
    expect(ok.gesundheit).toMatchObject({ uiNeustarts: 1, bilderVerworfen: 4 });
  });
  it('Erreichbarkeit: Hinweis unter 95 % erst nach einem Tag', () => {
    const z = mit({}, { gesamt_s: 7 * 86_400, ausfall_s: 7 * 86_400 * 0.1 });
    expect(z.verfuegbarkeit7).toBeCloseTo(0.9);
    expect(z.hinweise).toContain('Nur 90,0 % erreichbar in 7 Tagen');
    expect(mit({}, { gesamt_s: 7200, ausfall_s: 3600 }).hinweise.join()).not.toMatch(/erreichbar/);
    expect(mit({}, { gesamt_s: 1800, ausfall_s: 0 }).verfuegbarkeit7).toBeNull();
  });
  it('Ereignisse der Oberfläche und der Bildprüfung', () => {
    const e = (aktion: string, details: Record<string, unknown>) =>
      ereignis({
        zeit: new Date(now),
        anzeigename: null,
        modul: 'bildschirme',
        aktion,
        ergebnis: 'fehler',
        details,
      });
    expect(e('oberflaeche_neu_gestartet', { anzahl: 2 }).text).toContain('(2×)');
    expect(e('bild_geprueft', { zustand: 'schwarz' }).text).toBe('Bild schwarz erkannt');
    expect(e('bild_geprueft', { zustand: 'kein_foto' }).text).toContain('gescheitert');
    expect(e('neu_gestartet', { grund: 'watchdog' }).text).toContain('Watchdog');
  });
});

describe('Netz, Hardware und Sync', () => {
  const mit = (m: Record<string, unknown>, over: Partial<FlotteRoh> = {}) =>
    flotteZeile(roh({ messwerte: { ...roh().messwerte, ...m }, ...over }), now);
  it('Hinweise ab den Grenzen', () => {
    const z = mit({
      verlust_prozent: 12.5,
      verbindung: { abbrueche_24h: 40, abbrueche_2h: 13, dns_ok: false },
      hardware: {
        io_fehler: 2,
        dateisystem_fehler: 1,
        wurzel_schreibgeschuetzt: false,
        daten: { verschluesselt: false, grund: 'vor-0.123' },
        ssd: { gesund: false, verschleiss_prozent: 85, medienfehler: 3 },
      },
      sync: { offen_dateien: 0, offen_bytes: 0, pruefsummenfehler: 1 },
    });
    expect(z.hinweise).toEqual(
      expect.arrayContaining([
        'Paketverlust 12,5 %',
        '13 Verbindungsabbrüche in 2 Std.',
        'Namensauflösung (DNS) fehlgeschlagen',
        'SSD meldet Fehler (SMART)',
        'SSD zu 85 % verschlissen',
        'SSD: 3 Medienfehler',
        '2 Lese-/Schreibfehler am Datenträger',
        'Dateisystem meldet Fehler',
        'System nicht schreibgeschützt',
        'Daten nicht verschlüsselt',
        '1 Datei mit falscher Prüfsumme verworfen',
      ]),
    );
  });
  it('unter den Grenzen keine Hinweise', () => {
    const z = mit({
      verlust_prozent: 2.5,
      verbindung: {
        abbrueche_24h: 30,
        abbrueche_2h: 12,
        dns_ok: true,
        dns_ms: 8,
        wlan_kanal: 36,
        wlan_mhz: 5180,
      },
      hardware: {
        io_fehler: 0,
        wurzel_schreibgeschuetzt: true,
        daten: { verschluesselt: true },
        ssd: { gesund: true, verschleiss_prozent: 10 },
      },
      sync: { offen_dateien: 0, offen_bytes: 0, pruefsummenfehler: 0 },
    });
    expect(z.hinweise.join()).not.toMatch(
      /Paketverlust|Abbrüche|DNS|SSD|Datenträger|Prüfsumme|verschlüsselt/,
    );
    expect(z.hardware?.daten).toEqual({ verschluesselt: true, grund: '' });
    expect(z.netzStand).toMatchObject({ wlanKanal: 36, dnsMs: 8 });
  });
  it('ältere Agents (ohne abbrueche_2h) warnen nicht, ihre Zählung ist unzuverlässig', () => {
    const z = mit({ verbindung: { abbrueche_24h: 300 } });
    expect(z.hinweise.join()).not.toMatch(/Abbrüche/);
    expect(z.netzStand).toMatchObject({ abbrueche24h: 300, abbrueche2h: null });
  });
  it('Agent nennt, warum der neue Stand nicht übernommen wird (0.119.1)', () => {
    const z = mit({
      manifest_version: 'b'.repeat(32),
      sync: {
        offen_dateien: 0,
        offen_bytes: 0,
        pruefsummenfehler: 0,
        problem: 'Neuer Stand abgelehnt: Manifest: Vorlagen-Folie ohne Spielplan',
      },
    });
    expect(z.syncStand?.problem).toBe(
      'Neuer Stand abgelehnt: Manifest: Vorlagen-Folie ohne Spielplan',
    );
    expect(z.hinweise).toContain(
      'Neuer Inhaltsstand nicht übernommen: Neuer Stand abgelehnt: Manifest: Vorlagen-Folie ohne Spielplan',
    );
  });
  it('wartender Inhaltsstand über 24 Std.', () => {
    const z = mit(
      { manifest_version: 'b'.repeat(32) },
      { manifest_seit: new Date(now - 30 * 3600_000) },
    );
    expect(z.neuerStandSeit).not.toBeNull();
    expect(z.hinweise).toContain('Neuer Inhaltsstand seit über 24 Std. nicht übernommen');
  });
  it('Ereignisse', () => {
    const e = (aktion: string, details: Record<string, unknown>) =>
      ereignis({
        zeit: new Date(now),
        anzeigename: null,
        modul: 'bildschirme',
        aktion,
        ergebnis: 'fehler',
        details,
      });
    expect(e('gedrosselt', {}).text).toBe('CPU wegen Hitze gedrosselt');
    expect(e('pruefsumme_falsch', { datei: 'abcdef012345' }).text).toContain('abcdef012345');
    expect(e('hohe_last', { prozesse: 'Chromium ×3: 900 MB, 80 %' }).text).toBe(
      'Hohe Last über 5 Minuten – Chromium ×3: 900 MB, 80 %',
    );
    const konsole = (zeit: string) => e('konsole_angemeldet', { zeit });
    expect(konsole(new Date(now - 60_000).toISOString())).toMatchObject({
      art: 'Wartung',
      text: 'An der Notfall-Konsole angemeldet',
    });
    // logged in without network, reported two hours later
    expect(konsole('2027-01-13T08:15:00Z').text).toBe(
      'An der Notfall-Konsole angemeldet (am 13.1.2027, 09:15 Uhr)',
    );
    expect(konsole('kaputt').text).toBe('An der Notfall-Konsole angemeldet');
  });
});

describe('Display-Steuerung aus dem Heartbeat (0.105.0)', () => {
  it('liest das Ergebnis, Unbekanntes zählt als nicht gemeldet', () => {
    expect(
      steuerungAus({
        art: 'mdc',
        modell: 'QM43C',
        an: true,
        eingang: 'HDMI 1',
        geprueft: '2026-12-15T09:00:00Z',
      }),
    ).toEqual({
      art: 'mdc',
      modell: 'QM43C',
      an: true,
      eingang: 'HDMI 1',
      temperaturC: null,
      geprueft: '2026-12-15T09:00:00Z',
    });
    expect(steuerungAus({ art: 'lan', geprueft: 'x' })).toBeNull();
    expect(steuerungAus(null)).toBeNull();
  });
});

describe('Geräteangaben (0.107.0)', () => {
  it('liest die Angaben und bildet den Namen', () => {
    const g = geraetAus({
      hersteller: 'Hersteller A',
      modell: 'Mini-PC X',
      bios: '1.07',
      ram_mb: 8000,
    });
    expect(g).toMatchObject({
      hersteller: 'Hersteller A',
      modell: 'Mini-PC X',
      bios: '1.07',
      ramMb: 8000,
      cpu: null,
    });
    expect(geraetName(g)).toBe('Hersteller A Mini-PC X');
    expect(geraetName(geraetAus({ hersteller: 'Hersteller A', modell: 'Hersteller A Box' }))).toBe(
      'Hersteller A Box',
    );
    expect(geraetName(geraetAus({ modell: 'Box' }))).toBe('Box');
    expect(geraetAus({})).toBeNull();
    expect(geraetAus(null)).toBeNull();
    expect(geraetName(geraetAus({ cpu: 'CPU' }))).toBeNull();
  });
  it('Protokoll: anderes Gerät oder neues BIOS', () => {
    const basis = {
      zeit: new Date(),
      anzeigename: null,
      modul: 'bildschirme',
      aktion: 'geraet_geaendert',
      ergebnis: 'ok' as const,
    };
    expect(
      ereignis({
        ...basis,
        details: { modell: 'A X', modell_vorher: 'B Y', bios: '2', bios_vorher: '1' },
      }).text,
    ).toBe('Anderes Gerät: A X (vorher B Y)');
    expect(
      ereignis({
        ...basis,
        details: { modell: 'A X', modell_vorher: 'A X', bios: '2', bios_vorher: '1' },
      }).text,
    ).toBe('BIOS 2 (vorher 1)');
  });
});
