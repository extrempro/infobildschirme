import { describe, expect, it } from 'vitest';
import { FORMAT_NAME, FORMAT_WORT, formatAus } from './bildformat.ts';

describe('bildformat', () => {
  it('Format aus den Fassungen eines Mediums', () => {
    expect(formatAus(true, true)).toBe('beides');
    expect(formatAus(true, false)).toBe('quer');
    expect(formatAus(false, true)).toBe('hoch');
    expect(formatAus(false, false)).toBeNull();
  });
  it('kurze Wörter und volle Namen', () => {
    expect(FORMAT_WORT.hoch).toBe('Hoch');
    expect(FORMAT_NAME.beides).toBe('Quer- und Hochformat');
  });
});
