<script lang="ts">
  // Curve of one reading over the last hours or days (diagnosis, spec 6.4). From 0.79.0 with
  // axes in the reading's unit, shaded gaps (no heartbeat), and a value under the pointer or
  // the arrow keys. The figure has a text summary; the values per hour are in a table below.
  import { lage, stil } from '#lib/lage.ts';
  import {
    kurve,
    luecken,
    stundenWerte,
    tagesWerte,
    zeitStriche,
    type Stichprobe,
  } from '#lib/verlauf.ts';

  let {
    id,
    titel,
    einheit,
    punkte,
    von,
    bis,
    schwelle,
    schwelleText,
    bereich,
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
    /** Fixed scale, e.g. [0, 100] for percentages. */
    bereich?: [number, number];
    /** 24 hours (table per hour) or 7 days (table per day). */
    zeitraum?: '24h' | '7t';
  } = $props();
  const sieben = $derived(zeitraum === '7t');
  const kurzText = $derived(sieben ? '7 Tage' : '24 Std.');
  const langText = $derived(sieben ? 'letzte 7 Tage' : 'letzte 24 Stunden');

  const B = 300;
  const H = 80;
  const k = $derived(kurve(punkte, von, bis, { breite: B, hoehe: H, schwelle, bereich }));
  const laengsterStrich = $derived(
    k.striche.map((s) => mitEinheit(s.wert)).reduce((a, b) => (b.length > a.length ? b : a), ''),
  );
  const f = (n: number) => Math.round(n).toLocaleString('de-DE');
  const mitEinheit = (n: number) => (einheit === '%' ? `${f(n)} %` : `${f(n)} ${einheit}`);
  const zusammenfassung = $derived(
    k.letzter === null
      ? 'Keine Werte in diesem Zeitraum.'
      : `Zuletzt ${mitEinheit(k.letzter)}, niedrigster Wert ${mitEinheit(k.min!)}, höchster ${mitEinheit(k.max!)}.`,
  );
  const spanne = $derived(bis.getTime() - von.getTime());
  const zeitAchse = $derived(zeitStriche(von, bis));
  const pause = $derived(
    luecken(
      punkte.map((p) => p.zeit),
      bis,
    )
      .map((l) => ({
        links: Math.max(0, ((l.von.getTime() - von.getTime()) / spanne) * 100),
        rechts: Math.min(100, ((l.bis.getTime() - von.getTime()) / spanne) * 100),
      }))
      .filter((l) => l.rechts > l.links),
  );

  const zeitFormat = $derived(
    new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      ...(sieben ? { weekday: 'short', day: 'numeric', month: 'numeric' } : {}),
      hour: '2-digit',
      minute: '2-digit',
    }),
  );

  /** Index of the point under the pointer or chosen by arrow keys. */
  let gewaehlt = $state<number | null>(null);
  const punkt = $derived(gewaehlt === null ? null : (k.punkte[gewaehlt] ?? null));
  const punktText = $derived(
    punkt ? `${zeitFormat.format(punkt.zeit)} Uhr: ${mitEinheit(punkt.wert)}` : '',
  );

  function naechster(anteil: number): number | null {
    if (!k.punkte.length) return null;
    const x = anteil * B;
    let best = 0;
    for (let i = 1; i < k.punkte.length; i++) {
      if (Math.abs(k.punkte[i]!.x - x) < Math.abs(k.punkte[best]!.x - x)) best = i;
    }
    return best;
  }
  function zeigen(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (r.width > 0) gewaehlt = naechster((e.clientX - r.left) / r.width);
  }
  function taste(e: KeyboardEvent) {
    const n = k.punkte.length;
    if (!n) return;
    const jetzt = gewaehlt ?? n - 1;
    const ziel =
      e.key === 'ArrowLeft'
        ? Math.max(0, jetzt - 1)
        : e.key === 'ArrowRight'
          ? Math.min(n - 1, jetzt + 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : e.key === 'Escape'
                ? null
                : undefined;
    if (ziel === undefined) return;
    e.preventDefault();
    gewaehlt = ziel;
  }
  const prozent = (y: number) => (y / H) * 100;

  /** Mean and maximum per hour (per day for 7 days), newest first (table view). */
  const stunden = $derived(sieben ? tagesWerte(punkte) : stundenWerte(punkte, bis));
</script>

<figure class="verlauf" aria-labelledby={`${id}-titel`}>
  <figcaption id={`${id}-titel`}>
    <strong>{titel} · {kurzText}</strong>
    <span class="sg-meta">{zusammenfassung}</span>
  </figcaption>
  <div class="diagramm">
    <div class="y-achse sg-meta" aria-hidden="true">
      <!-- the longest label sets the width of the axis; the labels themselves are positioned
           absolutely and would otherwise run out of the card (0.133.7) -->
      <span class="mass">{laengsterStrich}</span>
      {#each k.striche as s (s.wert)}
        {#if s.y >= -0.5 && s.y <= H + 0.5}
          <span use:stil={{ top: `${prozent(s.y)}%` }}>{mitEinheit(s.wert)}</span>
        {/if}
      {/each}
    </div>
    <!-- Slider pattern: arrow keys, Home and End walk through the samples. -->
    <div
      class="flaeche"
      tabindex={k.punkte.length ? 0 : -1}
      role="slider"
      aria-label={`${titel}: Zeitpunkt`}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, k.punkte.length - 1)}
      aria-valuenow={gewaehlt ?? Math.max(0, k.punkte.length - 1)}
      aria-valuetext={punktText || 'Mit den Pfeiltasten einen Zeitpunkt wählen'}
      onpointermove={zeigen}
      onpointerleave={() => (gewaehlt = null)}
      onkeydown={taste}
      onblur={() => (gewaehlt = null)}
    >
      {#each pause as p, i (i)}
        <span class="pause" use:lage={{ links: p.links, breite: p.rechts - p.links }}></span>
      {/each}
      <svg
        viewBox={`0 0 ${B} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${titel}, ${langText}. ${zusammenfassung}`}
      >
        {#each k.striche as s (s.wert)}
          {#if s.y >= -0.5 && s.y <= H + 0.5}
            <line class="gitter" x1="0" x2={B} y1={s.y} y2={s.y} />
          {/if}
        {/each}
        {#if k.schwelleY !== null}
          <line class="schwelle" x1="0" x2={B} y1={k.schwelleY} y2={k.schwelleY} />
        {/if}
        {#each k.pfade as d, i (i)}
          <path class="linie" {d} />
        {/each}
      </svg>
      {#if punkt}
        <span class="lot" use:lage={{ links: (punkt.x / B) * 100 }}></span>
        <span
          class="punkt"
          use:stil={{ left: `${(punkt.x / B) * 100}%`, top: `${prozent(punkt.y)}%` }}
        ></span>
        <span
          class="tipp"
          class:links={punkt.x / B > 0.6}
          use:stil={{ left: `${(punkt.x / B) * 100}%` }}
        >
          {punktText}
        </span>
      {/if}
    </div>
    <div class="x-achse sg-meta" aria-hidden="true">
      {#each zeitAchse as z (z.anteil)}
        <span use:lage={{ links: z.anteil * 100 }}>{z.text}</span>
      {/each}
    </div>
  </div>
  <div class="legende sg-meta" aria-hidden="true">
    {#if schwelleText}<span class="schwelle-text">– – {schwelleText}</span>{/if}
    {#if pause.length}<span class="pause-text"><span class="muster"></span>keine Meldung</span>{/if}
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
              <td>{mitEinheit(s.mittel)}</td>
              <td>{mitEinheit(s.max)}</td>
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
  .diagramm {
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-rows: 120px auto;
    column-gap: var(--space-2);
  }
  .y-achse {
    position: relative;
    min-width: 3.5em;
  }
  .y-achse .mass {
    display: block;
    visibility: hidden;
    height: 0;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .y-achse span:not(.mass) {
    position: absolute;
    right: 0;
    transform: translateY(-50%);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .flaeche {
    position: relative;
    border-bottom: 1px solid var(--line);
    touch-action: pan-y;
  }
  .flaeche:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  svg {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .gitter {
    stroke: var(--line);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .pause {
    position: absolute;
    top: 0;
    bottom: 0;
    background: repeating-linear-gradient(135deg, var(--line) 0 4px, transparent 4px 8px);
  }
  .lot {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--ink-muted);
    pointer-events: none;
  }
  .punkt {
    position: absolute;
    width: 10px;
    height: 10px;
    margin: -5px 0 0 -5px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 2px var(--surface-card);
    pointer-events: none;
  }
  .tipp {
    position: absolute;
    top: var(--space-1);
    transform: translateX(var(--space-2));
    padding: var(--space-1) var(--space-2);
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    white-space: nowrap;
    font-size: var(--type-meta-size);
    pointer-events: none;
    z-index: 1;
  }
  .tipp.links {
    transform: translateX(calc(-100% - var(--space-2)));
  }
  .x-achse {
    grid-column: 2;
    position: relative;
    height: 2em;
  }
  .x-achse span {
    position: absolute;
    top: var(--space-2);
    transform: translateX(-50%);
    white-space: nowrap;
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
  .legende {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin-top: var(--space-1);
  }
  .schwelle-text {
    color: var(--danger-ink);
  }
  .pause-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  .muster {
    display: inline-block;
    width: 14px;
    height: 10px;
    border: 1px solid var(--line);
    background: repeating-linear-gradient(135deg, var(--line) 0 3px, transparent 3px 6px);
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
