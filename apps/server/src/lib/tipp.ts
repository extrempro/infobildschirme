// Tooltips of icon-only buttons can be dismissed with Esc without moving mouse or focus
// (WCAG 1.4.13); they come back with the next mouse move or focus change.
export function tippSchliessbar(doc: Document = document): () => void {
  const root = doc.documentElement;
  const aus = (e: KeyboardEvent) => {
    if (e.key === 'Escape') root.dataset.tippAus = '';
  };
  const an = () => {
    delete root.dataset.tippAus;
  };
  doc.addEventListener('keydown', aus);
  doc.addEventListener('pointermove', an);
  doc.addEventListener('focusin', an);
  return () => {
    doc.removeEventListener('keydown', aus);
    doc.removeEventListener('pointermove', an);
    doc.removeEventListener('focusin', an);
  };
}
