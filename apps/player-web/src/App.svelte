<script lang="ts">
  import {
    bilderPruefen,
    fehlerZaehlen,
    quittieren,
    stand as gesundheitStand,
  } from './lib/gesundheit.ts';
  // Player UI (spec 3.3): asks the agent on localhost for status and manifest and works
  // out every second what to show. When the agent does not answer, the last state
  // keeps playing.
  import { schriftenSetzen } from './lib/schriften.ts';
  import type { Manifest, Playlist } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import Identifizieren from './komponenten/Identifizieren.svelte';
  import Pruefseite from './komponenten/Pruefseite.svelte';
  import Testbild from './komponenten/Testbild.svelte';
  import Info from './komponenten/Info.svelte';
  import NeuKoppeln from './komponenten/NeuKoppeln.svelte';
  import Koppeln from './komponenten/Koppeln.svelte';
  import Notfall from './komponenten/Notfall.svelte';
  import Rueckfall from './komponenten/Rueckfall.svelte';
  import Wiedergabe from './komponenten/Wiedergabe.svelte';
  import Wegweiser from './komponenten/wegweiser/Wegweiser.svelte';
  import {
    lebenszeichen,
    manifestHolen,
    statusHolen,
    type Lebenszeichen,
    type Status,
  } from './lib/api.ts';
  import { jetzt as uhrJetzt } from './lib/uhr.ts';
  import {
    anzeigeFuer,
    logoQuelle,
    mitGaesten,
    playlistSchluessel,
    hinweisSchluessel,
  } from './lib/wiedergabe.ts';

  const STATUS_MS = 2000;
  const LEBENSZEICHEN_MS = 15_000;
  /** After a playlist without a working slide: fallback for this long, then try again. */
  const LEER_MS = 60_000;
  const ZEITZONE = 'Europe/Berlin';

  let status = $state<Status | null>(null);
  let manifest = $state<Manifest | null>(null);
  let jetzt = $state(uhrJetzt());
  let leerBis = $state(0);
  let versuch = $state(0);

  let geladeneVersion: string | undefined;
  let neuLaden: number | undefined;
  /** Agent this page came from; another one brings its own UI (agent update). */
  let agent: string | undefined;

  const anzeige = $derived(anzeigeFuer(manifest, jetzt));
  const koppeln = $derived(status?.zustand === 'koppeln');
  const logo = $derived(logoQuelle(manifest, status?.logo ?? false));
  // the own playlist with the slides of other areas sharing the screen; the
  // windows are exact to the minute, the mixed list is kept while it stays the same
  const minute = $derived(Math.floor(jetzt.getTime() / 60_000));
  let gemischt: { schluessel: string; playlist: Playlist } | null = null;
  const playlist = $derived.by(() => {
    if (anzeige.art !== 'playlist' || jetzt.getTime() < leerBis) return null;
    if (!manifest?.mitnutzung) return anzeige.playlist;
    const p = mitGaesten(
      anzeige.playlist,
      manifest,
      new Date(minute * 60_000),
      manifest.bildschirm.zeitzone ?? ZEITZONE,
    );
    const schluessel = playlistSchluessel(p);
    if (gemischt?.schluessel !== schluessel) gemischt = { schluessel, playlist: p };
    return gemischt.playlist;
  });
  const zustand: Lebenszeichen = $derived(
    koppeln
      ? 'koppeln'
      : anzeige.art === 'notfall'
        ? 'notfall'
        : anzeige.art === 'aus'
          ? 'aus'
          : anzeige.art === 'wegweiser'
            ? 'wegweiser'
            : playlist
              ? 'playlist'
              : 'rueckfall',
  );
  const testbild = $derived(
    !!status?.testbild_bis && new Date(status.testbild_bis).getTime() > jetzt.getTime(),
  );
  const pruefseite = $derived(
    !!status?.pruefseite_bis && new Date(status.pruefseite_bis).getTime() > jetzt.getTime(),
  );
  const identifizieren = $derived(
    !!status?.identifizieren_bis && new Date(status.identifizieren_bis).getTime() > jetzt.getTime(),
  );

  async function abfragen() {
    let s: Status;
    try {
      s = await statusHolen();
    } catch {
      return; // agent not reachable: keep everything as it is
    }
    status = s;
    if (neuLaden !== undefined && s.neu_laden !== neuLaden) {
      location.reload();
      return;
    }
    neuLaden = s.neu_laden;
    if (agent !== undefined && s.agent !== agent) {
      location.reload();
      return;
    }
    agent = s.agent;
    if (s.manifest_version !== geladeneVersion) {
      try {
        const m = await manifestHolen();
        // Fonts first, so the first slide does not change its type afterwards.
        await schriftenSetzen(m);
        manifest = m;
        geladeneVersion = s.manifest_version;
        leerBis = 0;
      } catch {
        // unreadable or invalid: keep the previous manifest and try again next time
      }
    }
  }

  /** Slide shown now (from 0); reported with the life sign for the diagnosis. */
  let folieIndex = $state(0);
  const stand = $derived(
    zustand === 'playlist' && playlist
      ? {
          playlist_id: playlist.id,
          playlist: playlist.name,
          folie: Math.min(folieIndex + 1, playlist.folien.length),
          folien: playlist.folien.length,
        }
      : null,
  );

  function melden() {
    bilderPruefen(document.querySelectorAll('video'));
    const g = gesundheitStand();
    void lebenszeichen(zustand, stand, g, agent)
      .then((ok) => {
        if (ok) quittieren(g);
      })
      .catch(() => undefined);
  }

  // Tell the agent at once when the state changes (display off at the shutdown time).
  let gemeldet: Lebenszeichen | undefined;
  $effect(() => {
    if (zustand !== gemeldet && status) {
      gemeldet = zustand;
      melden();
    }
  });

  onMount(() => {
    fehlerZaehlen();
    // The start screen (index.html) stays until the agent has answered once – or not:
    // then the fallback shows instead of an endless "Anzeige startet".
    void abfragen().finally(() => document.getElementById('start')?.remove());
    const uhr = setInterval(() => (jetzt = uhrJetzt()), 1000);
    const abfrage = setInterval(() => void abfragen(), STATUS_MS);
    const leben = setInterval(melden, LEBENSZEICHEN_MS);
    return () => {
      clearInterval(uhr);
      clearInterval(abfrage);
      clearInterval(leben);
    };
  });

  function leer() {
    leerBis = uhrJetzt().getTime() + LEER_MS;
    versuch += 1;
  }
</script>

{#if koppeln}
  <Koppeln code={status?.code} />
{:else if anzeige.art === 'notfall'}
  <!-- Emergency (spec 10): above everything, no change, no logo. -->
  <Notfall text={anzeige.text} />
{:else if anzeige.art === 'aus'}
  <!-- Shutdown time: nothing; the agent switches the display off. -->
  <div class="aus" data-testid="aus"></div>
{:else if anzeige.art === 'wegweiser'}
  <Wegweiser
    wegweiser={anzeige.wegweiser}
    {jetzt}
    zeitzone={manifest?.bildschirm.zeitzone ?? ZEITZONE}
    logo={manifest?.darstellung?.logo ? logo : null}
  />
{:else if playlist}
  {#key `${playlistSchluessel(playlist)}#${hinweisSchluessel(manifest)}#${versuch}`}
    <Wiedergabe
      {playlist}
      manifest={manifest!}
      {logo}
      ausrichtung={manifest!.bildschirm.ausrichtung}
      onleer={leer}
      onfolie={(i) => (folieIndex = i)}
    />
  {/key}
{:else}
  <Rueckfall {jetzt} zeitzone={manifest?.bildschirm.zeitzone ?? ZEITZONE} {logo} />
{/if}

{#if status?.zustand === 'neu_koppeln' && status.code}
  <NeuKoppeln code={status.code} />
{/if}

{#if identifizieren}
  <Identifizieren
    kuerzel={manifest?.bildschirm.kuerzel ?? null}
    name={manifest?.bildschirm.name ?? null}
  />
{/if}

{#if testbild}
  <Testbild
    kuerzel={manifest?.bildschirm.kuerzel ?? null}
    name={manifest?.bildschirm.name ?? null}
  />
{/if}

{#if pruefseite}
  <Pruefseite />
{/if}

<!-- Strg+Alt+I: device info for the IT on site, above everything. -->
<Info />

<style>
  .aus {
    position: absolute;
    inset: 0;
    background: var(--screen-ink);
  }
</style>
