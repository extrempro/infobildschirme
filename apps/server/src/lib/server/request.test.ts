import { describe, expect, it } from 'vitest';
import { bodyPruefen, UPDATE_UPLOAD_PFAD, UPLOAD_PFAD } from './request.ts';

function anfrage(method: string, kopf: Record<string, string> = {}) {
  return new Request('http://localhost/x', { method, headers: kopf });
}

describe('bodyPruefen', () => {
  it('lässt GET und kleine Formulare durch', () => {
    expect(bodyPruefen(anfrage('GET'), '/')).toBeNull();
    expect(bodyPruefen(anfrage('POST', { 'content-length': '2048' }), '/konto')).toBeNull();
    expect(bodyPruefen(anfrage('POST'), '/abmelden')).toBeNull();
  });

  it('weist große oder ungemessene Anfragen außerhalb des Uploads ab', () => {
    expect(
      bodyPruefen(anfrage('POST', { 'content-length': String(2 * 1024 * 1024) }), '/konto')?.status,
    ).toBe(413);
    expect(bodyPruefen(anfrage('POST', { 'transfer-encoding': 'chunked' }), '/konto')?.status).toBe(
      411,
    );
  });

  it('der Upload prüft selbst', () => {
    expect(
      bodyPruefen(anfrage('POST', { 'content-length': String(500 * 1024 * 1024) }), UPLOAD_PFAD),
    ).toBeNull();
    expect(
      bodyPruefen(
        anfrage('POST', { 'content-length': String(1500 * 1024 * 1024) }),
        UPDATE_UPLOAD_PFAD,
      ),
    ).toBeNull();
  });

  it('Datei ersetzen (0.85.0) prüft selbst, nur mit UUID', () => {
    const gross = { 'content-length': String(500 * 1024 * 1024) };
    expect(
      bodyPruefen(
        anfrage('POST', gross),
        '/inhalte/medien/0f8fad5b-d9cb-469f-a165-70867728950e/ersetzen',
      ),
    ).toBeNull();
    expect(bodyPruefen(anfrage('POST', gross), '/inhalte/medien/x/ersetzen')?.status).toBe(413);
  });
});
