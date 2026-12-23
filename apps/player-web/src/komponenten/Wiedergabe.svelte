<script lang="ts">
  import FolienUhr from './FolienUhr.svelte';
  // Plays the slides of one playlist in a loop with a soft change (400 ms). Images and
  // templates stay for their duration, videos until they end. A file that cannot be shown
  // is skipped, as is a template with nothing to show now (spec 7.4); when no slide
  // works, `onleer` asks for the fallback.
  import type { Folie, Manifest, Playlist } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { kampagnenDaten } from '../lib/kampagnen.ts';
  import { fokusDaten, heuteDaten, monatDaten, zeigbar } from '../lib/vorlagen.ts';
  import { jetzt, standbild } from '../lib/uhr.ts';
  import { medienUrl, versetzterStart } from '../lib/wiedergabe.ts';
  import Hinweis from './vorlagen/Hinweis.svelte';
  import Fokus from './vorlagen/Fokus.svelte';
  import Heute from './vorlagen/Heute.svelte';
  import Monat from './vorlagen/Monat.svelte';
  import Zabbix from './vorlagen/Zabbix.svelte';
  import ZabbixFirewalls from './vorlagen/ZabbixFirewalls.svelte';
  import ZabbixStandorte from './vorlagen/ZabbixStandorte.svelte';
  import ZabbixGruppen from './vorlagen/ZabbixGruppen.svelte';
  import ZabbixEngpaesse from './vorlagen/ZabbixEngpaesse.svelte';
  import ZabbixNetz from './vorlagen/ZabbixNetz.svelte';
  import ZabbixWlan from './vorlagen/ZabbixWlan.svelte';
  import ZabbixWan from './vorlagen/ZabbixWan.svelte';
  import ZabbixStatistik from './vorlagen/ZabbixStatistik.svelte';
  import ZabbixKarte from './vorlagen/ZabbixKarte.svelte';
  import Seite from './seite/Seite.svelte';
  import Fussleiste from './Fussleiste.svelte';
  import { folienBezug } from '../lib/fussleiste.ts';
  import { bandHinweise, mitHinweisen } from '../lib/hinweise.ts';
  import HinweisBand from './HinweisBand.svelte';

  let {
    playlist,
    manifest,
    logo = null,
    ausrichtung,
    onleer,
    onfolie,
  }: {
    playlist: Playlist;
    manifest: Manifest;
    /** URL of the logo (see logoQuelle), null without one */
    logo?: string | null;
    /** Orientation of the zone the slides play in (spec 7.3); default: the screen's. */
    ausrichtung?: 'quer' | 'hoch';
    onleer: () => void;
    /** Position of the slide now shown (from 0), for the life sign (diagnosis). */
    onfolie?: (index: number) => void;
  } = $props();

  /** Templates follow the clock (dates that have passed disappear). */
  const UHR_MS = 15_000;
  let uhr = $state(jetzt());
  const hoch = $derived((ausrichtung ?? manifest.bildschirm.ausrichtung) === 'hoch');
  const zone = $derived(manifest.bildschirm.zeitzone);
  // Notes as slides are put between the playlist's slides (spec 7.4); the component is created
  // anew when they change (key in App.svelte), so the order stays fixed while it plays.
  // svelte-ignore state_referenced_locally
  const reihe = mitHinweisen(playlist.folien, manifest.hinweise);
  const folien = reihe.folien;
  /** Bands running now; they follow the clock and a new manifest by themselves. */
  const band = $derived(bandHinweise(manifest, uhr));

  /** Next slide after `index` that can be shown now; null = none. */
  function naechsterZeigbarer(index: number, auchSelbst = false): number | null {
    const n = folien.length;
    const zeitpunkt = jetzt();
    for (let i = auchSelbst ? 0 : 1; i <= n; i++) {
      const k = (index + i) % n;
      if (zeigbar(manifest, folien[k]!, zeitpunkt)) return k;
    }
    return null;
  }
  // Offset group (spec 9.1): slides follow a cycle aligned to the clock, this screen
  // `versatz` slides further on; every change takes the position from the clock again, so
  // the screens stay apart even after a restart or a longer slide.
  // (The component is created anew for every playlist and manifest, see App.svelte.)
  const versetzt = (): boolean => manifest.bildschirm.versatz !== undefined && folien.length > 1;
  /** Small lead so a change at the end of a slot does not land in the old slot. */
  const VORLAUF_MS = 100;
  function takt(vorlauf = 0) {
    return versetzterStart(
      folien.map((f) => f.dauer_ms),
      manifest.bildschirm.versatz ?? 0,
      jetzt().getTime() + vorlauf,
    );
  }
  /** First slide that can be shown from the slot the clock gives now. */
  function ausDemTakt(vorlauf = 0): number | null {
    const n = folien.length;
    return naechsterZeigbarer((takt(vorlauf).index + n - 1) % n);
  }
  const start = versetzt() ? ausDemTakt() : naechsterZeigbarer(0, true);

  const WECHSEL_MS = 400;
  /** Extra time for a video that never reports its end. */
  const VIDEO_RESERVE_MS = 5000;

  interface Sichtbar {
    nr: number;
    index: number;
  }
  let zaehler = 0;
  let sichtbar = $state<Sichtbar[]>(start === null ? [] : [{ nr: 0, index: start }]);
  let fehler = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let aufraeumen: ReturnType<typeof setTimeout> | undefined;

  const aktuell = $derived(sichtbar[sichtbar.length - 1]);
  $effect(() => {
    // the position in the playlist; a note is no slide of it
    const i = aktuell ? reihe.herkunft[aktuell.index] : undefined;
    if (i !== undefined && i >= 0) onfolie?.(i);
  });
  const einzeln = folien.length === 1;
  // Foot strip of the playlist: stays during the change; the templates leave
  // out their own web address then.
  const fuss = $derived(playlist.fuss ?? null);
  const bezug = $derived(folienBezug(aktuell && folien[aktuell.index]));
  const ohneFuss = <T extends { fuss: string | null }>(d: T): T =>
    fuss ? { ...d, fuss: null } : d;

  /** A video slide, or a campaign showing a video (it ends by itself). */
  function istVideo(folie: Folie): boolean {
    if (folie.art === 'video') return true;
    if (folie.art !== 'kampagne') return false;
    return manifest.kampagnen?.find((k) => k.id === folie.kampagne)?.inhalt.art === 'video';
  }

  /** Start of the slide now shown (for slides that need longer, „Monatsspielplan“). */
  let seit = 0;
  /** Time until the next change, for the ring on Zabbix slides (0.133.8); null = no change. */
  let wechsel = $state<{ dauer: number; vergangen: number; nr: number } | null>(null);

  function planen() {
    clearTimeout(timer);
    seit = Date.now();
    wechsel = null;
    const folie = aktuell && folien[aktuell.index];
    if (!folie) return;
    // A single image simply stays; a single video loops by itself. A single template is
    // checked again after its duration (it may have nothing left to show).
    if (einzeln && (folie.art === 'bild' || folie.art === 'video')) return;
    if (versetzt()) {
      const rest = takt().restMs;
      timer = setTimeout(weiter, rest);
      if (!einzeln) {
        wechsel = { dauer: folie.dauer_ms, vergangen: folie.dauer_ms - rest, nr: aktuell.nr };
      }
      return;
    }
    // a single template stays: no change to count down to
    if (!einzeln) wechsel = { dauer: folie.dauer_ms, vergangen: 0, nr: aktuell.nr };
    timer = setTimeout(
      weiter,
      folie.dauer_ms + (istVideo(folie) && !standbild ? VIDEO_RESERVE_MS : 0),
    );
  }

  /** A „Monatsspielplan“ with n pages stays n times its display time. */
  function seitenGemeldet(nr: number, n: number) {
    const folie = aktuell && folien[aktuell.index];
    if (nr !== aktuell?.nr || !folie || n < 2) return;
    clearTimeout(timer);
    timer = setTimeout(weiter, Math.max(0, n * folie.dauer_ms - (Date.now() - seit)));
  }

  function weiter(ausTakt = versetzt()) {
    if (!aktuell) return;
    const index = ausTakt ? ausDemTakt(VORLAUF_MS) : naechsterZeigbarer(aktuell.index);
    if (index === null) {
      clearTimeout(timer);
      onleer();
      return;
    }
    // A single template that can still be shown simply stays; a video plays again (the only
    // other slide, a campaign, does not play now).
    const folie = folien[index]!;
    if (index === aktuell.index && !istVideo(folie)) {
      planen();
      return;
    }
    zaehler += 1;
    // Keep the previous slide below the new one until the change is over.
    sichtbar = [aktuell, { nr: zaehler, index }];
    clearTimeout(aufraeumen);
    aufraeumen = setTimeout(() => {
      sichtbar = sichtbar.slice(-1);
    }, WECHSEL_MS + 50);
    vorladen(naechsterZeigbarer(index));
    planen();
  }

  function vorladen(index: number | null) {
    const folie = index === null ? undefined : folien[index];
    if (folie?.art === 'bild') new Image().src = medienUrl(folie.datei);
    if (folie?.art === 'kampagne') {
      const k = kampagnenDaten(manifest, folie, jetzt());
      if (k?.art === 'bild') new Image().src = k.url;
    }
    if (folie?.art === 'seite') {
      for (const z of folie.zonen)
        if (z.art === 'medium' && z.medium === 'bild') new Image().src = medienUrl(z.datei);
    }
    if (folie?.art === 'vorlage' && folie.vorlage === 'zabbix' && folie.karte?.hintergrund) {
      new Image().src = medienUrl(folie.karte.hintergrund);
    }
    if (folie?.art === 'vorlage' && folie.vorlage === 'fokus') {
      const bild = fokusDaten(manifest, folie, jetzt())?.bild;
      if (bild) new Image().src = bild.url;
    }
  }

  /** Data of a template slide at the moment `uhr`; null = nothing to show. */
  function daten(folie: Folie) {
    if (folie.art !== 'vorlage') return null;
    if (folie.vorlage === 'hinweis') return { art: 'hinweis' as const, d: folie };
    if (folie.vorlage === 'zabbix') return { art: 'zabbix' as const, d: folie };
    if (folie.vorlage === 'monat') {
      return { art: 'monat' as const, d: monatDaten(manifest, folie, uhr), dauer: folie.dauer_ms };
    }
    return folie.vorlage === 'fokus'
      ? { art: 'fokus' as const, d: fokusDaten(manifest, folie, uhr) }
      : { art: 'heute' as const, d: heuteDaten(manifest, folie, uhr), dauer: folie.dauer_ms };
  }

  /** What a campaign slide shows, fixed when it starts (strip and file do not change mid-way). */
  const kampagnenStart = $derived(
    Object.fromEntries(
      sichtbar.flatMap((s) => {
        const f = folien[s.index];
        return f?.art === 'kampagne' ? [[s.nr, kampagnenDaten(manifest, f, jetzt())]] : [];
      }),
    ) as Record<number, ReturnType<typeof kampagnenDaten>>,
  );

  function geladen(nr: number) {
    if (nr === aktuell?.nr) fehler = 0;
  }

  function defekt(nr: number) {
    if (nr !== aktuell?.nr) return;
    fehler += 1;
    if (fehler >= folien.length) {
      clearTimeout(timer);
      onleer();
      return;
    }
    weiter(false);
  }

  function beendet(nr: number) {
    // Offset: the clock decides the change, not the end of a video.
    if (nr === aktuell?.nr && !einzeln && !versetzt()) weiter();
  }

  // The component is created anew for every playlist (keyed in App.svelte).
  onMount(() => {
    if (start === null) {
      onleer();
      return;
    }
    planen();
    vorladen(naechsterZeigbarer(start));
    const takt = setInterval(() => (uhr = jetzt()), UHR_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(aufraeumen);
      clearInterval(takt);
    };
  });
</script>

<div class="buehne" class:mit-fuss={!!fuss} class:hoch data-testid="wiedergabe">
  {#each sichtbar as s (s.nr)}
    {@const folie = folien[s.index]}
    {#if folie}
      <div
        class="folie"
        class:neu={s.nr > 0}
        class:mit-restzeit={wechsel?.nr === s.nr}
        data-folie={folie.id}
        data-art={folie.art}
      >
        {#if folie.art === 'kampagne'}
          {@const k = kampagnenStart[s.nr]}
          {#if k?.art === 'fokus'}
            <Fokus daten={ohneFuss(k.daten)} {hoch} {logo} />
          {:else if k}
            <div class="kampagne" data-testid="kampagne" data-kampagne={folie.kampagne}>
              <div class="bildfeld">
                {#if k.art === 'video'}
                  <video
                    src={k.url}
                    muted
                    autoplay={!standbild}
                    playsinline
                    preload={standbild ? 'metadata' : 'auto'}
                    disablepictureinpicture
                    onloadeddata={() => standbild && geladen(s.nr)}
                    onplaying={() => geladen(s.nr)}
                    onended={() => beendet(s.nr)}
                    onerror={() => defekt(s.nr)}
                  ></video>
                {:else}
                  <img
                    src={k.url}
                    alt=""
                    decoding="async"
                    onload={() => geladen(s.nr)}
                    onerror={() => defekt(s.nr)}
                  />
                {/if}
              </div>
              {#if k.leiste}
                <p class="leiste" data-testid="leiste">{k.leiste}</p>
              {/if}
            </div>
          {/if}
        {:else if folie.art === 'seite'}
          <Seite {folie} {manifest} {hoch} {logo} jetzt={uhr} dauer_ms={folie.dauer_ms} />
        {:else if folie.art === 'vorlage'}
          {@const v = daten(folie)}
          {#if v?.art === 'fokus' && v.d}
            <Fokus daten={ohneFuss(v.d)} {hoch} {logo} />
          {:else if v?.art === 'monat' && v.d}
            <Monat
              daten={ohneFuss(v.d)}
              {hoch}
              {logo}
              dauer_ms={v.dauer}
              onseiten={(n) => seitenGemeldet(s.nr, n)}
            />
          {:else if v?.art === 'hinweis'}
            <Hinweis folie={v.d} {hoch} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'karte' && v.d.karte}
            <ZabbixKarte folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'standorte'}
            <ZabbixStandorte folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'gruppen'}
            <ZabbixGruppen folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'netz'}
            <ZabbixNetz folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'engpaesse'}
            <ZabbixEngpaesse folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'wlan'}
            <ZabbixWlan folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'firewalls'}
            <ZabbixFirewalls folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'wan'}
            <ZabbixWan folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix' && v.d.ansicht === 'statistik'}
            <ZabbixStatistik folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'zabbix'}
            <Zabbix folie={v.d} {hoch} zeitzone={zone} />
          {:else if v?.art === 'heute' && v.d}
            <Heute daten={v.d} {hoch} zeitzone={zone} dauer_ms={v.dauer} />
          {/if}
          {#if v?.art === 'zabbix' && wechsel && wechsel.nr === s.nr}
            <!-- time until the next slide, bottom right within the safety margin (0.133.8) -->
            {#key wechsel}
              <div class="restzeit">
                <FolienUhr dauer_ms={wechsel.dauer} vergangen_ms={wechsel.vergangen} gross />
              </div>
            {/key}
          {/if}
        {:else if folie.art === 'video'}
          <video
            src={medienUrl(folie.datei)}
            muted
            autoplay={!standbild}
            playsinline
            loop={einzeln}
            preload={standbild ? 'metadata' : 'auto'}
            disablepictureinpicture
            onloadeddata={() => standbild && geladen(s.nr)}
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
{#if band.length > 0}
  <div class="bandfeld" class:mit-fuss={!!fuss} class:hoch>
    <HinweisBand hinweise={band} {hoch} />
  </div>
{/if}
{#if fuss}
  <div class="fussfeld" class:hoch>
    <Fussleiste {fuss} {manifest} {logo} {bezug} {hoch} />
  </div>
{/if}

<style>
  .buehne,
  .folie {
    position: absolute;
    inset: 0;
  }
  /* With a foot strip the slides play above it; their scale stays the screen's. */
  .buehne.mit-fuss {
    bottom: calc(128 * var(--px));
    container-type: size;
    overflow: hidden;
    --px: calc(100vmin / 1080);
  }
  .buehne.mit-fuss.hoch {
    bottom: calc(160 * var(--px));
  }
  /* Band of notes: over the slides, right above the foot strip (or at the bottom). */
  .bandfeld {
    position: absolute;
    inset: auto 0 0;
  }
  .bandfeld.mit-fuss {
    bottom: calc(128 * var(--px));
  }
  .bandfeld.mit-fuss.hoch {
    bottom: calc(160 * var(--px));
  }
  .fussfeld {
    position: absolute;
    inset: auto 0 0;
    height: calc(128 * var(--px));
  }
  .fussfeld.hoch {
    height: calc(160 * var(--px));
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
  /* Campaign: picture above, strip below – never text on the picture (spec 7.5). */
  .kampagne {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--screen-ink);
  }
  .bildfeld {
    flex: 1;
    min-height: 0;
  }
  .kampagne img {
    object-fit: contain;
  }
  .leiste {
    flex: 0 0 auto;
    margin: 0;
    padding: calc(28 * var(--px)) calc(54 * var(--px));
    background: var(--screen-ink);
    color: var(--screen-ground);
    font-family: var(--type-screen-dates-family);
    font-size: calc(40 * var(--px));
    font-weight: var(--type-screen-dates-weight);
    line-height: var(--type-screen-dates-line);
    font-variant-numeric: tabular-nums;
    text-align: center;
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
  .mit-restzeit {
    --restzeit-platz: calc(60 * var(--px));
  }
  .restzeit {
    position: absolute;
    right: 5%;
    bottom: 5%;
    display: flex;
    pointer-events: none;
  }
</style>
