<script lang="ts">
  import { datum } from '#lib/format.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  function zertifikatText(z: PageData['zertifikate'][number]): string {
    if (!z.gueltigBis) {
      return 'fehlt. Der Worker konnte es nicht ausstellen – prüfe seine Meldungen und die Zwischen-CA.';
    }
    const wann = z.abgelaufen
      ? `ist am ${datum(z.gueltigBis)} abgelaufen`
      : `läuft am ${datum(z.gueltigBis)} ab`;
    if (z.vonHand) {
      return `${wann}. Bereite den Wechsel vor (Betriebsanleitung, „Zwischen-CA wechseln“).`;
    }
    const fehler = z.fehler ? ' – die letzte Erneuerung ist fehlgeschlagen' : '';
    return `${wann} und wurde nicht automatisch erneuert${fehler}. Prüfe die Meldungen des Workers.`;
  }
</script>

<svelte:head>
  <title>Übersicht – Infobildschirme</title>
</svelte:head>

<h1>Übersicht</h1>
<p class="einleitung">Hallo {data.benutzer.anzeigename}.</p>
{#if data.zertifikate.length > 0}
  <section class="sg-notice sg-notice--warn zertifikate" aria-labelledby="zertifikate-titel">
    <div>
      <h2 id="zertifikate-titel">Zertifikate prüfen</h2>
      <ul>
        {#each data.zertifikate as z (z.art)}
          <li>
            <strong>{z.name}</strong>
            {zertifikatText(z)}
          </li>
        {/each}
      </ul>
    </div>
  </section>
{/if}
{#if data.geraete.length > 0}
  <section class="sg-notice sg-notice--warn zertifikate" aria-labelledby="geraete-titel">
    <div>
      <h2 id="geraete-titel">Braucht Aufmerksamkeit</h2>
      <ul>
        {#each data.geraete as g (g.id)}
          <li>
            <a href={`/bildschirme/${g.id}`}>{g.name}</a>:
            {#if g.grund === 'kopplung'}Kopplung nötig – das Gerät fragt neu an.
            {:else if g.grund === 'abgelaufen'}Gerätezertifikat abgelaufen – neu koppeln.
            {:else}Gerätezertifikat läuft am {datum(g.gueltigBis)} ab und ist nicht erneuert.{/if}
          </li>
        {/each}
      </ul>
    </div>
  </section>
{/if}
{#if data.spielplan}
  <section class="sg-notice sg-notice--warn zertifikate" aria-labelledby="spielplan-titel">
    <div>
      <h2 id="spielplan-titel">Spielplan-API prüfen</h2>
      <p>{data.spielplan} <a href="/verwaltung/datenquelle">Zur Datenquelle</a></p>
    </div>
  </section>
{/if}
<section class="notice" aria-labelledby="leer-titel">
  <h2 id="leer-titel">Noch keine Bildschirme</h2>
  <p>Sobald Bildschirme gekoppelt sind, siehst du hier ihren Zustand.</p>
</section>

<style>
  .zertifikate {
    margin-bottom: var(--space-5);
  }
  .zertifikate ul {
    margin: 0;
    padding-left: var(--space-5);
  }
  .zertifikate li {
    color: inherit;
  }
  .notice {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    padding: var(--space-5);
  }
  h2 {
    margin: 0 0 var(--space-2);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  p {
    margin: 0;
    color: var(--ink-secondary);
  }
</style>
