import { describe, expect, it } from 'vitest';
import { applySecurityHeaders } from './headers.ts';

describe('applySecurityHeaders', () => {
  it('setzt nosniff und die übrigen Sicherheits-Header', () => {
    const h = new Headers();
    applySecurityHeaders(h);
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('x-frame-options')).toBe('DENY');
    expect(h.get('referrer-policy')).toBe('same-origin');
    expect(h.get('permissions-policy')).toContain('camera=()');
  });

  it('überschreibt keine bereits gesetzten Header', () => {
    const h = new Headers({ 'referrer-policy': 'no-referrer' });
    applySecurityHeaders(h);
    expect(h.get('referrer-policy')).toBe('no-referrer');
  });
});
