<script lang="ts">
  // Template „Heute im Spielplan“ (spec 7.4, design rules „Bildschirm“ / ScreenList): head
  // with title and clock over a 3-px line, one row per performance in 40 px. More rows than
  // fit: pages („Seite 1 von 2“) share the display time of the slide, never scrolling.
  import { onMount } from 'svelte';
  import { seiten, type HeuteDaten } from '../../lib/vorlagen.ts';
  import { jetzt as uhrJetzt } from '../../lib/uhr.ts';
  import { uhrzeit } from '../../lib/wiedergabe.ts';

  let {
    daten,
    hoch,
    zeitzone,
    dauer_ms,
  }: { daten: HeuteDaten; hoch: boolean; zeitzone: string; dauer_ms: number } = $props();

  let jetzt = $state(uhrJetzt());

  /** Rows per page at 1920 × 1080 and 1080 × 1920. */
  const JE_SEITE = { quer: 8, hoch: 16 };

  const liste = $derived(seiten(daten.zeilen, hoch ? JE_SEITE.hoch : JE_SEITE.quer));
  let seite = $state(0);
  const aktuell = $derived(liste[Math.min(seite, liste.length - 1)] ?? []);

  onMount(() => {
    const uhr = setInterval(() => (jetzt = uhrJetzt()), 1000);
    const n = liste.length;
    const takt =
      n > 1
        ? setInterval(() => (seite = (seite + 1) % liste.length), Math.floor(dauer_ms / n))
        : undefined;
    return () => {
      clearInterval(uhr);
      clearInterval(takt);
    };
  });
</script>

<div class="heute" class:hoch data-testid="vorlage-heute">
  <div class="kopf">
    <h1 class="titel">Heute im Spielplan · {daten.datum}</h1>
    <p class="uhr"><time datetime={jetzt.toISOString()}>{uhrzeit(jetzt, zeitzone)}</time></p>
  </div>
  {#if daten.zeilen.length === 0}
    <p class="leer" data-testid="heute-leer">Heute keine weiteren Vorstellungen.</p>
  {:else}
    <table class="liste">
      <caption class="unsichtbar">Vorstellungen heute</caption>
      <tbody>
        {#each aktuell as z (z.id)}
          <tr>
            <td class="zeit">{z.uhrzeit}</td>
            <td class="werk">
              <span class="name">{z.titel}</span>
              {#if z.untertitel}<span class="zusatz"> · {z.untertitel}</span>{/if}
            </td>
            {#if z.spielstaette !== null || daten.zeilen.some((x) => x.spielstaette)}
              <td class="ort">{z.spielstaette ?? ''}</td>
            {/if}
            <td class="hinweis">{z.hinweis ?? ''}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  {#if liste.length > 1}
    <p class="fuss" data-testid="heute-seite">Seite {seite + 1} von {liste.length}</p>
  {/if}
</div>

<style>
  .heute {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    padding: 5cqh 5cqw;
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  p,
  h1 {
    margin: 0;
  }
  .kopf {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: calc(32 * var(--px));
    padding-bottom: calc(20 * var(--px));
    border-bottom: calc(3 * var(--px)) solid var(--screen-ink);
  }
  .titel {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(56 * var(--px));
    line-height: var(--type-screen-subtitle-line);
    color: var(--screen-accent);
  }
  .uhr {
    font-family: var(--type-screen-dates-family);
    font-size: calc(40 * var(--px));
    font-variant-numeric: tabular-nums;
  }
  .liste {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--type-screen-dates-family);
    font-size: calc(40 * var(--px));
    line-height: var(--type-screen-dates-line);
    font-variant-numeric: tabular-nums;
  }
  .liste td {
    padding: calc(14 * var(--px)) calc(24 * var(--px)) calc(14 * var(--px)) 0;
    border-bottom: calc(2 * var(--px)) solid var(--line-control);
    vertical-align: baseline;
  }
  .zeit {
    white-space: nowrap;
    font-weight: 600;
  }
  .werk {
    width: 100%;
  }
  .zusatz,
  .ort {
    color: var(--ink-secondary);
  }
  .ort {
    white-space: nowrap;
  }
  .hinweis {
    padding-right: 0;
    white-space: nowrap;
    font-size: calc(30 * var(--px));
    color: var(--screen-accent);
    text-align: right;
  }
  .hoch .ort,
  .hoch .hinweis {
    white-space: normal;
  }
  .leer {
    margin-top: calc(48 * var(--px));
    font-family: var(--type-screen-body-family);
    font-size: calc(40 * var(--px));
  }
  .fuss {
    margin-top: auto;
    text-align: right;
    font-family: var(--type-screen-note-family);
    font-size: calc(30 * var(--px));
    color: var(--ink-secondary);
  }
  .unsichtbar {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
