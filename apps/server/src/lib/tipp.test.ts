import { describe, expect, it } from 'vitest';
import { tippSchliessbar } from './tipp.ts';

class FakeDoc extends EventTarget {
  documentElement = { dataset: {} as Record<string, string> };
}
const taste = (key: string) => Object.assign(new Event('keydown'), { key });

describe('tippSchliessbar', () => {
  it('Esc blendet Tooltips aus, Maus oder Fokus wieder ein', () => {
    const d = new FakeDoc();
    const ende = tippSchliessbar(d as unknown as Document);
    d.dispatchEvent(taste('a'));
    expect('tippAus' in d.documentElement.dataset).toBe(false);
    d.dispatchEvent(taste('Escape'));
    expect('tippAus' in d.documentElement.dataset).toBe(true);
    d.dispatchEvent(new Event('focusin'));
    expect('tippAus' in d.documentElement.dataset).toBe(false);
    d.dispatchEvent(taste('Escape'));
    d.dispatchEvent(new Event('pointermove'));
    expect('tippAus' in d.documentElement.dataset).toBe(false);
    ende();
    d.dispatchEvent(taste('Escape'));
    expect('tippAus' in d.documentElement.dataset).toBe(false);
  });
});
