<script lang="ts">
  // Side zone (spec 7.3): today's performances, the week or clock and date. Only text, no
  // motion; what does not fit is left out (as many as fit, then „+ N“).
  import type { Manifest, SeiteInhalt } from '@infobildschirme/manifest';
  import { datumLang, uhrzeit } from '../../lib/wiedergabe.ts';
  import { heuteListe, wocheListe } from '../../lib/zonen.ts';

  let { manifest, inhalt, jetzt }: { manifest: Manifest; inhalt: SeiteInhalt; jetzt: Date } =
    $props();

  const zone = $derived(manifest.bildschirm.zeitzone);
  // The lists follow the minute, not the second.
  const minute = $derived(Math.floor(jetzt.getTime() / 60_000));
  const heute = $derived.by(() => (void minute, heuteListe(manifest, new Date(minute * 60_000))));
  const woche = $derived.by(() => (void minute, wocheListe(manifest, new Date(minute * 60_000))));
  /** At most this many performances, so nothing is cut (zone of the design rules). */
  const HOECHSTENS = 6;
  const wocheKurz = $derived.by(() => {
    let rest = HOECHSTENS;
    return woche
      .map((t) => {
        const termine = t.termine.slice(0, Math.max(rest, 0));
        rest -= termine.length;
        return { ...t, termine };
      })
      .filter((t) => t.termine.length > 0);
  });
  const wocheMehr = $derived(
    woche.reduce((s, t) => s + t.termine.length, 0) -
      wocheKurz.reduce((s, t) => s + t.termine.length, 0),
  );
</script>

<aside class="seite" data-testid="zone-seite" data-inhalt={inhalt}>
  {#if inhalt === 'uhr'}
    <div class="uhr-block">
      <p class="uhr"><time datetime={jetzt.toISOString()}>{uhrzeit(jetzt, zone)}</time></p>
      <p class="datum">{datumLang(jetzt, zone)}</p>
    </div>
  {:else if inhalt === 'heute'}
    <h2 class="titel">Heute im Spielplan</h2>
    {#if heute.length === 0}
      <p class="leer">Heute keine weiteren Vorstellungen.</p>
    {:else}
      <ul>
        {#each heute.slice(0, HOECHSTENS) as t (t.id)}
          <li>
            <span class="zeit">{t.uhrzeit}</span>
            <span class="name">{t.titel}</span>
            {#if t.ort}<span class="ort">{t.ort}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if heute.length > HOECHSTENS}<p class="mehr">+&#8239;{heute.length - HOECHSTENS}</p>{/if}
    {/if}
  {:else}
    <h2 class="titel">Die nächsten Tage</h2>
    {#if wocheKurz.length === 0}
      <p class="leer">In den nächsten sieben Tagen keine Vorstellungen.</p>
    {:else}
      {#each wocheKurz as t (t.tag)}
        <h3 class="tag">{t.tag}</h3>
        <ul>
          {#each t.termine as x (x.id)}
            <li>
              <span class="zeit">{x.uhrzeit}</span>
              <span class="name">{x.titel}</span>
            </li>
          {/each}
        </ul>
      {/each}
      {#if wocheMehr > 0}<p class="mehr">+&#8239;{wocheMehr}</p>{/if}
    {/if}
  {/if}
</aside>

<style>
  .seite {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: calc(16 * var(--px));
    padding: calc(48 * var(--px)) calc(48 * var(--px));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    border-left: calc(4 * var(--px)) solid var(--screen-accent);
    font-size: calc(32 * var(--px));
    line-height: 1.25;
  }
  h2,
  h3,
  p,
  ul {
    margin: 0;
  }
  ul {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: calc(14 * var(--px));
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(44 * var(--px));
    color: var(--screen-accent);
    text-transform: uppercase;
  }
  .tag {
    margin-top: calc(10 * var(--px));
    font-size: calc(32 * var(--px));
    font-weight: 700;
  }
  li {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: calc(18 * var(--px));
  }
  .zeit {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .ort {
    grid-column: 2;
    font-size: calc(30 * var(--px));
  }
  .leer,
  .mehr {
    font-size: calc(30 * var(--px));
  }
  .uhr-block {
    margin: auto 0;
    text-align: center;
  }
  .uhr {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(120 * var(--px));
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .datum {
    margin-top: calc(16 * var(--px));
    font-size: calc(36 * var(--px));
  }
</style>
