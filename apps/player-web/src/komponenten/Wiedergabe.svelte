<script lang="ts">
  // Plays the slides of one playlist in a loop with a soft change (400 ms). Images stay
  // for their duration, videos until they end. A file that cannot be shown is skipped;
  // when no slide works, `onleer` asks for the fallback.
  import type { Playlist } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { medienUrl, naechsterIndex } from '../lib/wiedergabe.ts';

  let { playlist, onleer }: { playlist: Playlist; onleer: () => void } = $props();

  const WECHSEL_MS = 400;
  /** Extra time for a video that never reports its end. */
  const VIDEO_RESERVE_MS = 5000;

  interface Sichtbar {
    nr: number;
    index: number;
  }
  let zaehler = 0;
  let sichtbar = $state<Sichtbar[]>([{ nr: 0, index: 0 }]);
  let fehler = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let aufraeumen: ReturnType<typeof setTimeout> | undefined;

  const aktuell = $derived(sichtbar[sichtbar.length - 1]!);
  const einzeln = $derived(playlist.folien.length === 1);

  function planen() {
    clearTimeout(timer);
    const folie = playlist.folien[aktuell.index];
    if (!folie) return;
    // A single image simply stays; a single video loops by itself.
    if (einzeln) return;
    timer = setTimeout(weiter, folie.dauer_ms + (folie.art === 'video' ? VIDEO_RESERVE_MS : 0));
  }

  function weiter() {
    const index = naechsterIndex(aktuell.index, playlist.folien.length);
    zaehler += 1;
    // Keep the previous slide below the new one until the change is over.
    sichtbar = [aktuell, { nr: zaehler, index }];
    clearTimeout(aufraeumen);
    aufraeumen = setTimeout(() => {
      sichtbar = sichtbar.slice(-1);
    }, WECHSEL_MS + 50);
    vorladen(naechsterIndex(index, playlist.folien.length));
    planen();
  }

  function vorladen(index: number) {
    const folie = playlist.folien[index];
    if (folie?.art === 'bild') new Image().src = medienUrl(folie.datei);
  }

  function geladen(nr: number) {
    if (nr === aktuell.nr) fehler = 0;
  }

  function defekt(nr: number) {
    if (nr !== aktuell.nr) return;
    fehler += 1;
    if (fehler >= playlist.folien.length) {
      clearTimeout(timer);
      onleer();
      return;
    }
    weiter();
  }

  function beendet(nr: number) {
    if (nr === aktuell.nr && !einzeln) weiter();
  }

  // The component is created anew for every playlist (keyed in App.svelte).
  onMount(() => {
    planen();
    vorladen(naechsterIndex(0, playlist.folien.length));
    return () => {
      clearTimeout(timer);
      clearTimeout(aufraeumen);
    };
  });
</script>

<div class="buehne" data-testid="wiedergabe">
  {#each sichtbar as s (s.nr)}
    {@const folie = playlist.folien[s.index]}
    {#if folie}
      <div class="folie" class:neu={s.nr > 0} data-folie={folie.id} data-art={folie.art}>
        {#if folie.art === 'video'}
          <video
            src={medienUrl(folie.datei)}
            muted
            autoplay
            playsinline
            loop={einzeln}
            preload="auto"
            disablepictureinpicture
            onplaying={() => geladen(s.nr)}
            onended={() => beendet(s.nr)}
            onerror={() => defekt(s.nr)}
          ></video>
        {:else}
          <img
            src={medienUrl(folie.datei)}
            alt=""
            decoding="async"
            onload={() => geladen(s.nr)}
            onerror={() => defekt(s.nr)}
          />
        {/if}
      </div>
    {/if}
  {/each}
</div>

<style>
  .buehne,
  .folie {
    position: absolute;
    inset: 0;
  }
  .folie {
    background: var(--screen-ink);
  }
  .folie.neu {
    animation: einblenden 400ms ease-out both;
  }
  img,
  video {
    display: block;
    width: 100%;
    height: 100%;
  }
  /* Images are cropped to the screen format by the server; videos keep their format. */
  img {
    object-fit: cover;
  }
  video {
    object-fit: contain;
  }
  @keyframes einblenden {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .folie.neu {
      animation: none;
    }
  }
</style>
