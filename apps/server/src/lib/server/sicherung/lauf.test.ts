import { describe, expect, it } from 'vitest';
import { einzeilig } from './lauf.ts';

describe('einzeilig', () => {
  it('macht aus Antworten des Speichers eine Zeile ohne Steuerzeichen', () => {
    expect(einzeilig('Fehler\r\n2026-12-10 gefälscht\u0007')).toBe('Fehler 2026-12-10 gefälscht');
  });
});
