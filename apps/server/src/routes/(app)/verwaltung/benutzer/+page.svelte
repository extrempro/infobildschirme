<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { datumZeit } from '#lib/format.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>Benutzer – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <h1>Benutzer</h1>
  <a class="sg-btn sg-btn--primary" href="/verwaltung/einladungen">
    <Icon fuer="Lokales Konto einladen" /> Lokales Konto einladen
  </a>
</div>
<p class="einleitung">
  Firmenkonten erhalten ihre Rollen über <a href="/verwaltung/gruppen">SSO-Gruppen</a>, lokale
  Konten über die Einladung.
</p>

{#if data.benutzer.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>Noch keine Konten. Firmenkonten erscheinen nach der ersten Anmeldung.</span>
  </div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Alle Konten mit Rollen</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Konto</th>
          <th scope="col">Rollen</th>
          <th scope="col">Status</th>
          <th scope="col">Letzte Anmeldung</th>
        </tr>
      </thead>
      <tbody>
        {#each data.benutzer as b (b.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/verwaltung/benutzer/${b.id}`}>{b.anzeigename}</a>
              {#if b.email}<span class="sg-meta block">{b.email}</span>{/if}
            </th>
            <td data-label="Konto">{b.art === 'sso' ? 'Firmenkonto' : 'Lokal'}</td>
            <td data-label="Rollen">
              {#if b.rollen.length}
                <ul class="rollen">
                  {#each b.rollen as r (r)}<li>{r}</li>{/each}
                </ul>
              {:else}
                <span class="sg-meta">keine</span>
              {/if}
            </td>
            <td data-label="Status">{b.status}</td>
            <td data-label="Letzte Anmeldung">{datumZeit(b.letzteAnmeldung)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}
