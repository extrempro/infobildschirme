<script lang="ts">
  // Reachability of a player as a strip of slots (diagnosis, from 0.70.0): the height of each
  // bar is the share with heartbeats. The numbers are in the caption and the table below, the
  // bars are decoration (never the only carrier of the information).
  import { prozentText } from '#lib/prozent.ts';
  import type { Erreichbar } from '#lib/verlauf.ts';

  let {
    streifen,
    tage7,
    stunden24,
    zeitraum,
  }: {
    streifen: Erreichbar[];
    tage7: number | null;
    stunden24: number | null;
    zeitraum: '24h' | '7t';
  } = $props();

  const fmt = new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  });
  const p = (a: number | null) => (a === null ? '–' : prozentText(a));
  const zusammenfassung = $derived(
    `${p(tage7)} in 7 Tagen, ${p(stunden24)} in 24 Stunden erreichbar.`,
  );
  const ausfaelle = $derived(streifen.filter((s) => s.anteil !== null && s.anteil < 1));
</script>

<figure class="erreichbar" aria-labelledby="erreichbar-titel">
  <figcaption id="erreichbar-titel">
    <strong>Erreichbar · {zeitraum === '7t' ? '7 Tage' : '24 Std.'}</strong>
    <span class="sg-meta">{zusammenfassung}</span>
  </figcaption>
  <!-- SVG attributes instead of inline styles (strict CSP) -->
  <svg
    class="streifen"
    viewBox={`0 0 ${streifen.length * 10} 32`}
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {#each streifen as s, i (s.ab.getTime())}
      {@const h = s.anteil === null ? 2 : Math.max(2, s.anteil * 32)}
      <rect
        class="slot"
        class:leer={s.anteil === null}
        class:luecke={s.anteil !== null && s.anteil < 1}
        x={i * 10 + 1}
        y={32 - h}
        width="8"
        height={h}
        rx="1"
      />
    {/each}
  </svg>
  <div class="achse sg-meta" aria-hidden="true">
    <span>vor {zeitraum === '7t' ? '7 Tagen' : '24 Std.'}</span>
    <span>jetzt</span>
  </div>
  {#if ausfaelle.length}
    <details>
      <summary>Zeiten mit Ausfall ({ausfaelle.length})</summary>
      <table>
        <caption class="vh">Zeiträume mit weniger als 100 % Erreichbarkeit</caption>
        <thead>
          <tr>
            <th scope="col">{zeitraum === '7t' ? '6 Std. ab' : 'Stunde ab'}</th>
            <th scope="col">Erreichbar</th>
          </tr>
        </thead>
        <tbody>
          {#each [...ausfaelle].reverse() as s (s.ab.getTime())}
            <tr>
              <th scope="row">{fmt.format(s.ab)}</th>
              <td>{p(s.anteil)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </details>
  {/if}
</figure>

<style>
  .erreichbar {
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
  .streifen {
    display: block;
    width: 100%;
    height: 32px;
  }
  .slot {
    fill: var(--success);
  }
  .slot.luecke {
    fill: var(--danger);
  }
  .slot.leer {
    fill: var(--line);
  }
  .achse {
    display: flex;
    justify-content: space-between;
    margin-top: var(--space-1);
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
  }
  table {
    border-collapse: collapse;
  }
  th,
  td {
    padding: var(--space-1) var(--space-3) var(--space-1) 0;
    text-align: left;
  }
</style>
