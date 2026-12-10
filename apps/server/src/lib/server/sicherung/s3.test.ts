import { describe, expect, it } from 'vitest';
import { signieren } from './s3.ts';

describe('S3 Signatur V4', () => {
  it('stimmt mit dem Beispiel aus der AWS-Dokumentation überein (GET mit Range)', () => {
    const h = signieren({
      methode: 'GET',
      pfad: '/test.txt',
      headers: { host: 'examplebucket.s3.amazonaws.com', range: 'bytes=0-9' },
      payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      region: 'us-east-1',
      zugriff: 'AKIAIOSFODNN7EXAMPLE',
      geheim: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      zeit: new Date('2013-05-24T00:00:00Z'),
    });
    expect(h.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    expect(h['x-amz-date']).toBe('20130524T000000Z');
  });
});
