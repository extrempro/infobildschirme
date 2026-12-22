import { expect, type Page } from '@playwright/test';

/**
 * Layout checks that axe does not cover (0.133.7). Run with every a11y check, so every screen
 * in every profile is covered:
 *
 * - Nothing runs out of a framed element (card, notice, field …) – e.g. axis labels of a chart.
 * - No text wraps letter by letter (a column squeezed to one character).
 * - No text is cut off by its own box without an ellipsis.
 * - Framed elements do not touch: at least 4 px (space-1) between two frames side by side.
 *   Groups that belong together on purpose (field with button, segmented control) carry
 *   `data-verbunden` and are left out.
 *
 * Elements that are hidden on purpose (`.vh`, invisible, zero size, fixed like toasts) do not count.
 */
export async function expectNoLayoutProblems(page: Page): Promise<void> {
  const probleme = await page.evaluate(() => {
    const TOLERANZ = 1;
    const MIN_ABSTAND = 4;
    const out: string[] = [];
    const name = (e: Element): string => {
      const id = e.id ? `#${e.id}` : '';
      const kl = [...e.classList]
        .filter((c) => !c.startsWith('s-'))
        .slice(0, 3)
        .map((c) => `.${c}`)
        .join('');
      const text = (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      return `${e.tagName.toLowerCase()}${id}${kl}${text ? ` „${text}“` : ''}`;
    };
    const sichtbar = (e: Element): boolean => {
      if (e.closest('.vh, [hidden], dialog:not([open]), template')) return false;
      // content of a closed <details> has a box in Chrome, but is not shown
      const zu = e.closest('details:not([open])');
      if (zu && !e.closest('summary')) return false;
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0)
        return false;
      // screen-reader-only text is clipped to 1 px on purpose
      const r = e.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    };
    const fixiert = (e: Element): boolean => {
      for (let x: Element | null = e; x; x = x.parentElement) {
        const p = getComputedStyle(x).position;
        if (p === 'fixed' || p === 'sticky') return true;
      }
      return false;
    };
    const hatRahmen = (e: Element): boolean => {
      const s = getComputedStyle(e);
      return (['Top', 'Right', 'Bottom', 'Left'] as const).every((seite) => {
        const breite = parseFloat(s.getPropertyValue(`border-${seite.toLowerCase()}-width`));
        const stil = s.getPropertyValue(`border-${seite.toLowerCase()}-style`);
        const farbe = s.getPropertyValue(`border-${seite.toLowerCase()}-color`);
        return (
          breite > 0 &&
          stil !== 'none' &&
          stil !== 'hidden' &&
          !/rgba\(.*,\s*0\)$/.test(farbe) &&
          farbe !== 'transparent'
        );
      });
    };
    // clipping ancestors between the element and the frame: what they cut off is not visible
    const abgeschnittenDurch = (e: Element, bis: Element): boolean => {
      for (let x = e.parentElement; x && x !== bis; x = x.parentElement) {
        const s = getComputedStyle(x);
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') return true;
      }
      return false;
    };

    const alle = [...document.querySelectorAll('body *')].filter(
      (e) => !(e instanceof SVGElement && !(e instanceof SVGSVGElement)) && sichtbar(e),
    );
    const rahmen = alle.filter(
      (e) => hatRahmen(e) && !['TD', 'TH', 'TR', 'TABLE', 'HR'].includes(e.tagName) && !fixiert(e),
    );

    // 1. nothing runs out of a framed element
    for (const r of rahmen) {
      const s = getComputedStyle(r);
      if (s.overflowX !== 'visible' && s.overflowY !== 'visible') continue; // clips itself
      const box = r.getBoundingClientRect();
      for (const k of r.querySelectorAll('*')) {
        if (!sichtbar(k) || fixiert(k) || abgeschnittenDurch(k, r)) continue;
        if (k.closest('[role="tooltip"], .tipp')) continue;
        const b = k.getBoundingClientRect();
        const raus =
          b.left < box.left - TOLERANZ ||
          b.right > box.right + TOLERANZ ||
          b.top < box.top - TOLERANZ ||
          b.bottom > box.bottom + TOLERANZ;
        if (raus) {
          out.push(
            `ragt aus dem Rahmen: ${name(k)} (${Math.round(b.left)}–${Math.round(b.right)} × ${Math.round(b.top)}–${Math.round(b.bottom)}) aus ${name(r)} (${Math.round(box.left)}–${Math.round(box.right)} × ${Math.round(box.top)}–${Math.round(box.bottom)})`,
          );
          break; // one finding per frame is enough
        }
      }
    }

    // 2. text letter by letter, 3. text cut off by its own box
    for (const e of alle) {
      if (e.matches('input, textarea, select, option, svg, svg *, canvas, img, video, iframe'))
        continue;
      const eigenerText = [...e.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .trim();
      if (!eigenerText) continue;
      const s = getComputedStyle(e);
      const schrift = parseFloat(s.fontSize) || 16;
      const r = e.getBoundingClientRect();
      if (
        eigenerText.replace(/\s/g, '').length >= 8 &&
        r.width < schrift * 1.6 &&
        r.height > schrift * 5 &&
        s.writingMode.startsWith('horizontal')
      ) {
        out.push(
          `Text bricht Buchstabe für Buchstabe um: ${name(e)} (${Math.round(r.width)} px breit)`,
        );
      }
      if (
        s.display !== 'inline' &&
        s.overflowX !== 'visible' &&
        s.textOverflow !== 'ellipsis' &&
        e.scrollWidth > e.clientWidth + TOLERANZ &&
        s.overflowX !== 'auto' &&
        s.overflowX !== 'scroll'
      ) {
        out.push(`Text abgeschnitten: ${name(e)} (${e.scrollWidth} statt ${e.clientWidth} px)`);
      }
    }

    // 4. frames side by side keep a gap
    const freie = rahmen.filter((e) => !e.closest('[data-verbunden]'));
    for (let i = 0; i < freie.length; i++) {
      const a = freie[i]!;
      const ra = a.getBoundingClientRect();
      for (let j = i + 1; j < freie.length; j++) {
        const b = freie[j]!;
        if (a.contains(b) || b.contains(a)) continue;
        const rb = b.getBoundingClientRect();
        const dx = Math.max(rb.left - ra.right, ra.left - rb.right);
        const dy = Math.max(rb.top - ra.bottom, ra.top - rb.bottom);
        // side by side (overlap on the other axis) or overlapping
        const nebeneinander = dy < 0 && dx < MIN_ABSTAND;
        const untereinander = dx < 0 && dy < MIN_ABSTAND;
        if (nebeneinander || untereinander) {
          const abstand = Math.round(nebeneinander ? dx : dy);
          out.push(`Rahmen kleben aneinander (${abstand} px): ${name(a)} und ${name(b)}`);
        }
      }
    }
    return [...new Set(out)];
  });
  expect(probleme, `Layout auf ${page.url()}`).toEqual([]);
}
