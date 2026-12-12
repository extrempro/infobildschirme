<script lang="ts">
  // Curve of one reading over the last hours (diagnosis, spec 6.4). Gaps (no heartbeat) break
  // the line. The figure has a text summary; the values per hour are in a table below.
  import { kurve, stundenWerte, tagesWerte, type Stichprobe } from '#lib/verlauf.ts';

  let {
    id,
    titel,
    einheit,
    punkte,
    von,
    bis,
    schwelle,
    schwelleText,
    zeitraum = '24h',
  }: {
    id: string;
    titel: string;
    einheit: string;
    punkte: Stichprobe[];
    von: Date;
    bis: Date;
    schwelle?: number;
    schwelleText?: string;
    /** 24 hours (table per hour) or 7 days (table per day), from 0.70.0. */
    zeitraum?: '24h' | '7t';
  } = $props();
  const sieben = $derived(zeitraum === '7t');
  const kurzText = $derived(sieben ? '7 Tage' : '24 Std.');
  const langText = $derived(sieben ? 'letzte 7 Tage' : 'letzte 24 Stunden');

  const B = 300;
  const H = 80;
  const k = $derived(kurve(punkte, von, bis, { breite: B, hoehe: H, schwelle }));
  const f = (n: number) => Math.round(n).toLocaleString('de-DE');
  const zusammenfassung = $derived(
    k.letzter === null
      ? 'Keine Werte in diesem Zeitraum.'
      : `Zuletzt ${f(k.letzter)} ${einheit}, niedrigster Wert ${f(k.min!)} ${einheit}, höchster ${f(k.max!)} ${einheit}.`,
  );

  /** Mean and maximum per hour (per day for 7 days), newest first (table view). */
  const stunden = $derived(sieben ? tagesWerte(punkte) : stundenWerte(punkte, bis));
</script>

<figure class="verlauf" aria-labelledby={`${id}-titel`}>
  <figcaption id={`${id}-titel`}>
    <strong>{titel} · {kurzText}</strong>
    <span class="sg-meta">{zusammenfassung}</span>
  </figcaption>
  <svg
    viewBox={`0 0 ${B} ${H}`}
    preserveAspectRatio="none"
    role="img"
    aria-label={`${titel}, ${langText}. ${zusammenfassung}`}
  >
    {#if k.schwelleY !== null}
      <line class="schwelle" x1="0" x2={B} y1={k.schwelleY} y2={k.schwelleY} />
    {/if}
    {#each k.pfade as d, i (i)}
      <path class="linie" {d} />
    {/each}
  </svg>
  <div class="achse sg-meta" aria-hidden="true">
    <span>vor {kurzText}</span>
    {#if schwelleText}<span class="schwelle-text">– – {schwelleText}</span>{/if}
    <span>jetzt</span>
  </div>
  {#if stunden.length}
    <details>
      <summary>Werte je {sieben ? 'Tag' : 'Stunde'}</summary>
      <table>
        <caption class="vh">{titel}: Mittel und Höchstwert je {sieben ? 'Tag' : 'Stunde'}</caption>
        <thead>
          <tr>
            <th scope="col">{sieben ? 'Tag' : 'Stunde ab'}</th>
            <th scope="col">Mittel</th>
            <th scope="col">Höchstwert</th>
          </tr>
        </thead>
        <tbody>
          {#each stunden as s (s.stunde)}
            <tr>
              <th scope="row">{s.ab}</th>
              <td>{f(s.mittel)} {einheit}</td>
              <td>{f(s.max)} {einheit}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </details>
  {/if}
</figure>

<style>
  .verlauf {
    margin: var(--space-4) 0 0;
    padding: var(--space-3) var(--space-4);
    background: var(--surface-subtle);
    border-radius: var(--radius-md);
  }
  figcaption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
    margin-bottom: var(--space-2);
  }
  svg {
    display: block;
    width: 100%;
    height: 90px;
    overflow: visible;
  }
  .linie {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
  .schwelle {
    stroke: var(--danger);
    stroke-width: 1;
    stroke-dasharray: 4 3;
    vector-effect: non-scaling-stroke;
  }
  .achse {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    margin-top: var(--space-1);
  }
  .schwelle-text {
    color: var(--danger-ink);
  }
  details {
    margin-top: var(--space-2);
  }
  summary {
    min-height: var(--size-touch);
    display: flex;
    align-items: center;
    cursor: pointer;
    color: var(--accent);
    font-weight: 600;
  }
</style>
