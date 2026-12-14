<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Wegweiser gelöscht.');
  });
</script>

<svelte:head>
  <title>Wegweiser – Inhalte – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Wegweiser</h1>
  <Hilfe thema="wegweiser.aufbauen" name="Wegweiser" />
</div>
<p class="einleitung">
  Ein Wegweiser zeigt Ebenen mit Symbolen links, in der Mitte und rechts – dauerhaft, ohne
  Folienwechsel. Symbole schaltest du von Hand, nach Zeitplan oder für einzelne Bildschirme.
</p>

{#if data.darfAnlegen}
  <p class="abstand">
    <a class="sg-btn sg-btn--primary" href="/inhalte/wegweiser/neu">
      <Icon fuer="Wegweiser anlegen" /> Wegweiser anlegen
    </a>
  </p>
{/if}

{#if data.wegweiser.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Wegweiser.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Wegweiser mit Aufbau, Schaltung und Bildschirmen</caption>
      <thead>
        <tr>
          <th scope="col">Wegweiser</th>
          <th scope="col">Aufbau</th>
          <th scope="col">Schaltung</th>
          <th scope="col">Bildschirme</th>
          {#if data.mehrereBereiche}<th scope="col">Bereich</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each data.wegweiser as w (w.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/inhalte/wegweiser/${w.id}`}>{w.name}</a>
              <span class="sg-meta block">{w.kuerzel}</span>
            </th>
            <td data-label="Aufbau">
              {w.ebenen}
              {w.ebenen === 1 ? 'Ebene' : 'Ebenen'} · {w.symbole} Symbole
            </td>
            <td data-label="Schaltung">
              {#if w.aus > 0}<span class="sg-chip sg-chip--warn">{w.aus} aus</span>{/if}
              {#if w.plan > 0}<span class="sg-chip sg-chip--idle">{w.plan} nach Zeitplan</span>{/if}
              {#if w.aus === 0 && w.plan === 0}<span class="sg-chip sg-chip--ok">Alle an</span>{/if}
              {#if w.abweichungen > 0}
                <span class="sg-meta block">
                  Abweichungen auf {w.abweichungen}
                  {w.abweichungen === 1 ? 'Bildschirm' : 'Bildschirmen'}
                </span>
              {/if}
            </td>
            <td data-label="Bildschirme">
              {#if w.bildschirme.length === 0}
                <span class="sg-chip sg-chip--idle">Nicht verwendet</span>
              {:else}{w.bildschirme.join(', ')}{/if}
            </td>
            {#if data.mehrereBereiche}<td data-label="Bereich">{w.bereich}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .einleitung {
    margin: 0 0 var(--space-4);
    color: var(--ink-secondary);
  }
  .abstand {
    margin: 0 0 var(--space-4);
  }
  .block {
    display: block;
  }
</style>
