<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { datum } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  afterNavigate(() => {
    const p = page.url.searchParams;
    if (p.has('geloescht')) toast.show('Entwurf gelöscht.');
    if (p.has('beendet')) toast.show('Kampagne beendet.');
  });

  const STATUS = { entwurf: 'Entwurf', veroeffentlicht: 'Veröffentlicht', beendet: 'Beendet' };
  const GRUND: Record<string, string> = {
    vorstellung: 'nach der letzten Vorstellung',
    rechte: 'Rechte abgelaufen',
    ende: 'Ende erreicht',
    hand: 'von Hand',
    produktion: 'Produktion nicht mehr im Spielplan',
  };
  const tag = (d: string) => datum(`${d}T12:00:00Z`);
</script>

<svelte:head>
  <title>Kampagnen – Inhalte – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Kampagnen</h1>
    <Hilfe thema="kampagnen.uebersicht" name="Kampagnen" />
  </div>
  {#if data.darfAnlegen}
    <div class="sg-titel-knoepfe">
      <a class="sg-btn sg-btn--primary" href="/inhalte/kampagnen/neu">
        <Icon fuer="Kampagne anlegen" />Kampagne anlegen
      </a>
    </div>
  {/if}
</div>
<p class="einleitung">
  Trailer oder Plakat einer Produktion. Eine Kampagne belegt Plätze in den Standard-Playlists der
  gewählten Gruppen und endet von selbst – bei der letzten Vorstellung oder am Rechte-Ende.
</p>

{#if data.kampagnen.length === 0}
  <Leer
    text={data.darfAnlegen
      ? 'Noch keine Kampagnen. Lege die erste mit „Kampagne anlegen“ an.'
      : 'Noch keine Kampagnen.'}
  />
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Kampagnen mit Zeitraum, Fassungen, Rechten und Stand</caption>
      <thead>
        <tr>
          <th scope="col">Produktion</th>
          <th scope="col">Zeitraum</th>
          <th scope="col">Fassungen</th>
          <th scope="col">Rechte bis</th>
          <th scope="col">Stand</th>
        </tr>
      </thead>
      <tbody>
        {#each data.kampagnen as k (k.id)}
          <tr>
            <th scope="row">
              <a
                class="sg-link--objekt"
                href={`/inhalte/kampagnen/${k.id}${k.status === 'entwurf' ? '' : '/pruefen'}`}
              >
                {k.produktion}
              </a>
              <span class="sg-meta block">{k.kuerzel}</span>
            </th>
            <td data-label="Zeitraum">
              {tag(k.start)} –
              {#if k.bis}{tag(k.bis)}{:else}offen{/if}
              {#if !k.ende && k.status !== 'beendet'}<span class="sg-meta block">
                  bis zur letzten Vorstellung
                </span>{/if}
            </td>
            <td data-label="Fassungen">
              {k.material ? 'Querformat' : 'Querformat fehlt'}
              <span class="sg-meta block">Hochformat: {k.hochformat}</span>
            </td>
            <td data-label="Rechte bis">{k.rechte_bis ? tag(k.rechte_bis) : 'fehlt'}</td>
            <td data-label="Stand">
              <span
                class={`sg-chip ${k.status === 'veroeffentlicht' ? 'sg-chip--ok' : k.status === 'entwurf' ? 'sg-chip--idle' : 'sg-chip--off'}`}
              >
                {STATUS[k.status]}
              </span>
              {#if k.verteilt}
                <span class="sg-meta block">
                  bereit auf {k.verteilt.bereit} von {k.verteilt.gesamt}
                  {k.verteilt.gesamt === 1 ? 'Bildschirm' : 'Bildschirmen'}
                </span>
              {/if}
              {#if k.status === 'beendet' && k.beendet_grund}
                <span class="sg-meta block">{GRUND[k.beendet_grund] ?? ''}</span>
              {/if}
              {#if k.fehler > 0}
                <span class="fehlt block">
                  {k.fehler === 1 ? '1 Angabe fehlt' : `${k.fehler} Angaben fehlen`}
                </span>
              {:else if k.warnungen > 0}
                <span class="sg-meta block">
                  {k.warnungen === 1 ? '1 Hinweis' : `${k.warnungen} Hinweise`}
                </span>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .fehlt {
    color: var(--danger-ink);
    font-weight: 600;
  }
</style>
