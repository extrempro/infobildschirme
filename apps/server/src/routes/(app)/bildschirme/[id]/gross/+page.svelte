<script lang="ts">
  import Format from '#lib/components/Format.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const b = $derived(data.bildschirm);
  const breite = $derived(b.ausrichtung === 'hoch' ? 1080 : 1920);

  /** Link to this view of another screen, keeping the group filter and the view. */
  function link(id: string, ansicht = data.ansicht): string {
    const p: string[] = [];
    if (data.gruppe) p.push(`gruppe=${data.gruppe}`);
    if (ansicht === 'screenshot') p.push('ansicht=screenshot');
    return `/bildschirme/${id}/gross${p.length ? `?${p.join('&')}` : ''}`;
  }

  /** The UI renders at the screen's size; scaled to the frame via CSSOM (strict CSP). */
  function skalieren(rahmen: HTMLElement, px: number) {
    let w = px;
    const frame = () => rahmen.querySelector('iframe');
    const setzen = () => {
      const f = frame();
      if (f) f.style.transform = `scale(${rahmen.clientWidth / w})`;
    };
    const ro = new ResizeObserver(setzen);
    ro.observe(rahmen);
    setzen();
    return {
      update(neu: number) {
        w = neu;
        setzen();
      },
      destroy: () => ro.disconnect(),
    };
  }

  const zeitFmt = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  });
  const tagFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
  function ab(d: Date): string {
    const heute = tagFmt.format(new Date());
    const morgen = tagFmt.format(new Date(Date.now() + 864e5));
    const t = tagFmt.format(d);
    const wann = t === heute ? 'heute' : t === morgen ? 'morgen' : datumZeit(d).split(',')[0];
    return `${wann} ab ${zeitFmt.format(d)} Uhr`;
  }
  // Full screen of the frame (from 0.56.0): Esc or the button ends it.
  let buehne = $state<HTMLElement>();
  let vollbild = $state(false);
  let vollbildMoeglich = $state(false);
  $effect(() => {
    vollbildMoeglich = document.fullscreenEnabled;
    const f = () => (vollbild = document.fullscreenElement === buehne);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  });
  function umschalten() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void buehne?.requestFullscreen();
  }

  const folieIst = $derived(
    data.ist && data.ist.folie !== null && data.ist.folien && data.soll?.jetzt.playlistId
      ? data.ist
      : null,
  );
</script>

<svelte:head>
  <title>Großansicht {b.name} – Bildschirme – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Bildschirme', href: '/bildschirme' },
    { text: b.name, href: `/bildschirme/${b.id}` },
    { text: 'Großansicht' },
  ]}
/>
<!-- One title row (from 0.82.0): name, format and all switches, so the preview gets the height. -->
<div class="kopfzeile">
  <h1>Großansicht: {b.name}</h1>
  <span class="sg-meta">
    {b.kuerzel}
    <Format art={b.ausrichtung === 'hoch' ? 'hoch' : 'quer'} />
  </span>
  <StatusChip status={b.status} text={b.statusText} />
  <div class="sg-titel-knoepfe">
    {#if data.it}
      <nav class="umschalter" aria-label="Ansicht">
        <a
          class="sg-pill"
          href={link(b.id, 'vorschau')}
          aria-current={data.ansicht === 'vorschau' ? 'page' : undefined}
        >
          Vorschau
        </a>
        <a
          class="sg-pill"
          href={link(b.id, 'screenshot')}
          aria-current={data.ansicht === 'screenshot' ? 'page' : undefined}
        >
          Screenshot
        </a>
      </nav>
    {/if}
    {#if data.ansicht === 'vorschau' && data.vorschau && vollbildMoeglich}
      <button type="button" class="sg-btn sg-btn--secondary" onclick={umschalten}>
        <Icon fuer="Vollbild" />Vollbild
      </button>
    {/if}
    <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${b.id}`}>
      <Icon fuer="Bildschirm öffnen" />Bildschirm öffnen
    </a>
  </div>
</div>

{#if fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<div class="grossansicht">
  <section class="buehne" aria-labelledby="buehne-titel">
    <h2 id="buehne-titel" class="vh">
      {data.ansicht === 'vorschau' ? 'Vorschau (Soll)' : 'Screenshot (Ist)'}
    </h2>
    {#if data.ansicht === 'vorschau'}
      {#if data.vorschau}
        <div class="vollbild" bind:this={buehne} data-testid="vollbild-flaeche">
          <div class={`kasten kasten--${b.ausrichtung}`}>
            <Geraet gross meldet={b.status === 'online' || b.status === 'warnung'}>
              <div class={`rahmen rahmen--${b.ausrichtung}`} use:skalieren={breite}>
                <iframe
                  title={`Vorschau von ${b.name}: die Player-Oberfläche mit dem aktuellen Manifest`}
                  src={`/vorschau/bildschirm/${b.id}/${b.ausrichtung}/index.html`}
                  tabindex="-1"
                  class={`frame--${b.ausrichtung}`}
                ></iframe>
              </div>
            </Geraet>
          </div>
          {#if vollbild}
            <button
              type="button"
              class="sg-btn sg-btn--secondary vollbild__ende"
              onclick={umschalten}
            >
              <Icon fuer="Vollbild beenden" />Vollbild beenden
            </button>
          {/if}
        </div>
        <p class="sg-meta">
          Soll: die echte Player-Oberfläche mit dem Manifest dieses Bildschirms, ohne Ton. Sie
          wechselt mit jedem neuen Manifest.{#if vollbildMoeglich}
            Esc beendet das Vollbild.{/if}
        </p>
      {:else}
        <div class="sg-notice sg-notice--info">
          <span>Keine Vorschau: Für diesen Bildschirm gibt es noch kein Manifest.</span>
        </div>
      {/if}
    {:else}
      {#if data.screenshot}
        <div class={`kasten kasten--${b.ausrichtung} ist`}>
          <Geraet gross meldet={b.status === 'online' || b.status === 'warnung'}>
            <img
              class={`rahmen rahmen--${b.ausrichtung} bild`}
              src={`/bildschirme/${b.id}/diagnose/screenshot/${data.screenshot.id}`}
              alt={`Screenshot von ${b.name}, ${datumZeit(data.screenshot.zeit)}`}
            />
          </Geraet>
        </div>
        <p class="sg-meta">Ist: aufgenommen {datumZeit(data.screenshot.zeit)}</p>
      {:else}
        <div class="sg-notice sg-notice--info"><span>Noch kein Screenshot.</span></div>
      {/if}
      {#if data.darfScreenshot}
        <form method="POST" action="?/screenshot" use:enhance>
          <button class="sg-btn sg-btn--secondary">
            <Icon fuer="Neuen Screenshot anfordern" /> Neuen Screenshot anfordern
          </button>
        </form>
      {/if}
    {/if}
  </section>

  <aside class="seitenleiste" aria-label="Was läuft">
    <section aria-labelledby="jetzt-titel">
      <h2 id="jetzt-titel">Läuft jetzt</h2>
      {#if data.soll}
        <dl>
          <dt>Ebene</dt>
          <dd>{data.soll.jetzt.ebene}</dd>
          <dt>Inhalt</dt>
          <dd>{data.soll.jetzt.text}</dd>
          {#if folieIst}
            <dt>Folie</dt>
            <dd>{folieIst.folie} von {folieIst.folien} (gemeldet vom Player)</dd>
          {:else if data.soll.jetzt.folien}
            <dt>Folien</dt>
            <dd>{data.soll.jetzt.folien}</dd>
          {/if}
        </dl>
      {:else}
        <p class="sg-meta">Unbekannt – noch kein Manifest.</p>
      {/if}
      {#if data.ist?.zustand}
        <p class="sg-meta">Player meldet: {data.ist.zustand}</p>
      {/if}
    </section>

    <section aria-labelledby="naechstes-titel">
      <h2 id="naechstes-titel">Als Nächstes</h2>
      {#if data.soll?.naechstes}
        <p>
          <strong>{ab(data.soll.naechstes.ab)}:</strong>
          {data.soll.naechstes.anzeige.text}
          <span class="sg-meta block">{data.soll.naechstes.anzeige.ebene}</span>
        </p>
      {:else if data.soll?.jetzt.ebene === 'Notfall'}
        <p>Bleibt, bis jemand den Notfall beendet.</p>
      {:else}
        <p>Heute und morgen keine Änderung.</p>
      {/if}
    </section>

    <section aria-labelledby="hinweise-titel">
      <h2 id="hinweise-titel">Hinweise</h2>
      {#if data.hinweise.length}
        <ul class="hinweise">
          {#each data.hinweise as h, i (i)}<li>{h}</li>{/each}
        </ul>
      {:else}
        <p>Keine.</p>
      {/if}
      {#if data.bildschirm.letzteMeldung}
        <p class="sg-meta">Letzte Meldung {datumZeit(data.bildschirm.letzteMeldung)}</p>
      {/if}
    </section>

    {#if data.vorher || data.nachher}
      <nav class="blaettern" aria-label="Andere Bildschirme">
        {#if data.position}<p class="sg-meta">
            Bildschirm {data.position.nr} von {data.position.von}
          </p>{/if}
        {#if data.vorher}<a class="sg-btn sg-btn--secondary" href={link(data.vorher.id)}>
            <Icon fuer="Voriger:" />Voriger: {data.vorher.name}
          </a>{/if}
        {#if data.nachher}<a class="sg-btn sg-btn--secondary" href={link(data.nachher.id)}>
            <Icon fuer="Nächster:" />Nächster: {data.nachher.name}
          </a>{/if}
      </nav>
    {/if}
  </aside>
</div>

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-4);
  }
  .kopfzeile h1 {
    margin: 0;
  }
  .abstand {
    margin-bottom: var(--space-3);
  }
  .umschalter {
    display: flex;
    gap: var(--space-2);
  }
  .umschalter a {
    text-decoration: none;
  }
  .umschalter a[aria-current='page'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .grossansicht {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(13rem, 15rem);
    gap: var(--space-5);
    align-items: start;
  }
  @media (max-width: 900px) {
    .grossansicht {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  /* The frame keeps the screen's format and fits into the window height. */
  .rahmen {
    position: relative;
    display: block;
    overflow: hidden;
    background: var(--preview-ground);
    border-radius: var(--radius-md);
    width: 100%;
  }
  .vollbild {
    padding: var(--space-3) 0 var(--space-5);
  }
  .vollbild:fullscreen :global(.geraet) {
    box-shadow: none;
  }
  .vollbild:fullscreen :global(.licht) {
    display: none;
  }
  .rahmen--quer {
    aspect-ratio: 16 / 9;
  }
  .rahmen--hoch {
    aspect-ratio: 9 / 16;
  }
  /* Box of the display frame (from 0.80.0): carries the width, the frame fills it. */
  .kasten {
    margin: 0 auto;
  }
  .kasten--quer {
    width: min(100%, max(16rem, calc((100vh - 15rem) * 16 / 9)));
  }
  .kasten--hoch {
    width: min(100%, max(12rem, calc((100vh - 15rem) * 9 / 16)));
  }
  .vollbild:fullscreen {
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--preview-ground);
  }
  .vollbild:fullscreen .rahmen {
    margin: 0;
    border-radius: 0;
  }
  .vollbild:fullscreen .kasten--quer {
    width: min(100vw, 100vh * 16 / 9);
  }
  .vollbild:fullscreen .kasten--hoch {
    width: min(100vw, 100vh * 9 / 16);
  }
  .vollbild__ende {
    position: fixed;
    top: var(--space-4);
    right: var(--space-4);
    opacity: 0.85;
  }
  .bild {
    height: auto;
    object-fit: contain;
  }
  .ist {
    padding: var(--space-3) 0 var(--space-4);
  }
  .rahmen iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
  }
  .frame--quer {
    width: 1920px;
    height: 1080px;
  }
  .frame--hoch {
    width: 1080px;
    height: 1920px;
  }
  .seitenleiste {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .seitenleiste h2 {
    font-size: var(--type-label-size);
    margin: 0 0 var(--space-2);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-1) var(--space-3);
    margin: 0;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .hinweise {
    margin: 0;
    padding-left: var(--space-4);
  }
  .blaettern {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .blaettern p {
    margin: 0;
  }
</style>
