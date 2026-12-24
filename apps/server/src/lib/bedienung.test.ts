import { describe, expect, it } from 'vitest';
import { geraeteartText, terminalAdresse } from './bedienung.ts';

describe('Bedienung', () => {
  it('nennt Geräteart und Profil', () => {
    expect(geraeteartText(null)).toBe('Bildschirm');
    expect(geraeteartText({ profil: 'intranet', adresse: 'https://intranet.example.com/' })).toBe(
      'Terminal (Intranet)',
    );
  });

  it('nimmt https-Adressen an und vereinheitlicht sie', () => {
    expect(terminalAdresse('  https://Intranet.example.com/terminal ')).toEqual({
      adresse: 'https://intranet.example.com/terminal',
    });
    expect(terminalAdresse('https://intranet.example.com:8443/terminal')).toEqual({
      adresse: 'https://intranet.example.com:8443/terminal',
    });
  });

  it.each([
    ['', /Gib die Adresse/],
    ['intranet', /keine gültige Adresse/],
    ['https://', /keine gültige Adresse/],
    ['http://intranet.example.com/terminal', /https:\/\//],
    ['javascript:alert(1)', /https:\/\//],
    ['file:///etc/passwd', /https:\/\//],
    ['https://name:geheim@intranet.example.com/', /Zugangsdaten/],
    ['https://intranet.example.com/terminal?token=x', /ohne den Teil/],
    ['https://intranet.example.com/terminal#x', /ohne den Teil/],
    [`https://intranet.example.com/${'x'.repeat(500)}`, /zu lang/],
  ])('lehnt „%s“ ab', (eingabe, fehler) => {
    expect(terminalAdresse(eingabe).fehler).toMatch(fehler);
  });
});
