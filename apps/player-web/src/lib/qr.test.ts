import { encode } from 'uqr';
import { describe, expect, it } from 'vitest';
import { kurzeAdresse, qrPfad, qrZiel, RUHEZONE } from './qr.ts';

describe('qrZiel', () => {
  it('ergänzt https, lässt eine vollständige Adresse', () => {
    expect(qrZiel(' www.example.com ')).toBe('https://www.example.com');
    expect(qrZiel('example.com/spielplan')).toBe('https://example.com/spielplan');
    expect(qrZiel('http://example.com')).toBe('http://example.com');
  });
});

describe('qrPfad', () => {
  it('ein Quadrat je dunklem Modul, mit Ruhezone', () => {
    const { size, data } = encode('https://www.example.com', { border: 0, ecc: 'M' });
    const p = qrPfad('www.example.com');
    expect(p.groesse).toBe(size + 2 * RUHEZONE);
    const dunkel = data.flat().filter(Boolean).length;
    expect(p.d.match(/M/g)).toHaveLength(dunkel);
    expect(p.d.startsWith(`M${RUHEZONE},${RUHEZONE}`)).toBe(true);
  });
});

describe('kurzeAdresse', () => {
  it('lässt Schema und www. weg', () => {
    expect(kurzeAdresse('https://www.example.com/spielplan')).toBe('example.com/spielplan');
    expect(kurzeAdresse(' www.example.com ')).toBe('example.com');
    expect(kurzeAdresse('example.com')).toBe('example.com');
  });
});
