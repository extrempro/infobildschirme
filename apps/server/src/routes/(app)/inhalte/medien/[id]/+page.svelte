<script lang="ts">
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Umzug from '#lib/components/Umzug.svelte';
  import { ART_KLASSE, ART_TEXT, MEDIEN_STATUS, datumText, dauerText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const m = $derived(data.medium);

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);

  // Focal point in percent; bound to the inputs and the preview.
  let fx = $state(50);
  let fy = $state(50);
  $effect(() => {
    fx = Math.round(m.fokus_x * 100);
    fy = Math.round(m.fokus_y * 100);
  });

  const vorschau = $derived(m.varianten.find((v) => v.art === 'vorschau'));
  const quer = $derived(m.varianten.find((v) => v.art === 'quer'));
  const hoch = $derived(m.varianten.find((v) => v.art === 'hoch'));

  /** Visible part of the image for a screen format (same rule as the worker). */
  function ausschnitt(ziel: { b: number; h: number }) {
    const q = { b: vorschau?.breite ?? 16, h: vorschau?.hoehe ?? 9 };
    const f = Math.max(ziel.b / q.b, ziel.h / q.h);
    const w = Math.min(1, ziel.b / (q.b * f));
    const h = Math.min(1, ziel.h / (q.h * f));
    const klemmen = (v: number, max: number) => Math.min(Math.max(v, 0), max);
    return {
      x: klemmen(fx / 100 - w / 2, 1 - w),
      y: klemmen(fy / 100 - h / 2, 1 - h),
      w,
      h,
    };
  }
  const rahmenQuer = $derived(ausschnitt({ b: 1920, h: 1080 }));
  const rahmenHoch = $derived(ausschnitt({ b: 1080, h: 1920 }));

  function setzen(e: MouseEvent) {
    if (e.detail === 0) return; // keyboard „click“: handled by the arrow keys
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    fx = Math.round(((e.clientX - r.left) / r.width) * 100);
    fy = Math.round(((e.clientY - r.top) / r.height) * 100);
  }

  function tasten(e: KeyboardEvent) {
    const schritt = e.shiftKey ? 10 : 5;
    const neu = {
      ArrowLeft: [-schritt, 0],
      ArrowRight: [schritt, 0],
      ArrowUp: [0, -schritt],
      ArrowDown: [0, schritt],
    }[e.key];
    if (!neu) return;
    e.preventDefault();
    fx = Math.min(100, Math.max(0, fx + neu[0]!));
    fy = Math.min(100, Math.max(0, fy + neu[1]!));
  }

  const inArbeit = $derived(m.status === 'neu' || m.status === 'in_arbeit');
  $effect(() => {
    if (!inArbeit) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void invalidateAll();
    }, 3000);
    return () => clearInterval(t);
  });
</script>

<svelte:head>
  <title>{m.name} – Medien – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Medien', href: '/inhalte/medien' },
    { text: m.name },
  ]}
/>
<div class="kopfzeile">
  <h1>{m.name}</h1>
  <span class={`sg-chip ${MEDIEN_STATUS[m.status].klasse}`}>{MEDIEN_STATUS[m.status].text}</span>
</div>
<p class="einleitung">
  {m.kuerzel} · <span class={`sg-kind ${ART_KLASSE[m.art]}`}>{ART_TEXT[m.art]}</span> · {m.bereich}
  · hochgeladen am {datumText(m.erstellt_am)}{m.dauer_ms ? ` · ${dauerText(m.dauer_ms)}` : ''}
</p>

<div role="status" class:vh={!inArbeit}>
  {#if inArbeit}
    <div class="sg-notice sg-notice--info abstand">
      <span>Wird umgerechnet. Die Seite aktualisiert sich von selbst.</span>
    </div>
  {/if}
</div>
{#if m.status === 'fehler' && m.fehler}
  <div class="sg-notice sg-notice--error abstand"><span>{m.fehler}</span></div>
{/if}
{#if fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="angaben-titel">
  <h2 id="angaben-titel">{m.art === 'bild' ? 'Name und Fokuspunkt' : 'Name'}</h2>
  <form method="POST" action="?/speichern" class="formular" use:enhance={behalten} novalidate>
    <div class="sg-field" class:sg-field--error={feld === 'name'}>
      <label class="sg-field__label" for="name">Name</label>
      <input
        class="sg-field__input"
        id="name"
        name="name"
        maxlength="120"
        required
        value={m.name}
        aria-invalid={feld === 'name' ? 'true' : undefined}
        aria-describedby={feld === 'name' ? 'name-fehler' : undefined}
      />
      {#if feld === 'name'}<span class="sg-field__hint" id="name-fehler">{fehler}</span>{/if}
    </div>

    {#if m.art === 'bild' && vorschau}
      <p class="sg-meta" id="fokus-hilfe">
        Der Fokuspunkt bleibt in beiden Zuschnitten sichtbar. Klicke ins Bild oder nutze die
        Pfeiltasten (mit Umschalt in größeren Schritten).
      </p>
      <button
        type="button"
        class="fokus-flaeche"
        onclick={setzen}
        onkeydown={tasten}
        aria-label={`Fokuspunkt verschieben, derzeit ${fx} % von links und ${fy} % von oben`}
        aria-describedby="fokus-hilfe fokus-legende"
      >
        <svg viewBox={`0 0 ${vorschau.breite ?? 16} ${vorschau.hoehe ?? 9}`} aria-hidden="true">
          <image
            href={`/inhalte/medien/${m.id}/vorschau`}
            width={vorschau.breite ?? 16}
            height={vorschau.hoehe ?? 9}
          />
          <rect
            class="rahmen-quer"
            x={`${rahmenQuer.x * 100}%`}
            y={`${rahmenQuer.y * 100}%`}
            width={`${rahmenQuer.w * 100}%`}
            height={`${rahmenQuer.h * 100}%`}
          />
          <rect
            class="rahmen-hoch"
            x={`${rahmenHoch.x * 100}%`}
            y={`${rahmenHoch.y * 100}%`}
            width={`${rahmenHoch.w * 100}%`}
            height={`${rahmenHoch.h * 100}%`}
          />
          <circle class="punkt-rand" cx={`${fx}%`} cy={`${fy}%`} r="9" />
          <circle class="punkt" cx={`${fx}%`} cy={`${fy}%`} r="6" />
        </svg>
      </button>
      <p class="sg-meta" id="fokus-legende">
        Durchgezogener Rahmen: Querformat. Gestrichelter Rahmen: Hochformat.
      </p>
      <div class="formular-zeile">
        <div class="sg-field" class:sg-field--error={feld === 'fokus_x'}>
          <label class="sg-field__label" for="fokus_x">Fokus von links (%)</label>
          <input
            class="sg-field__input"
            id="fokus_x"
            name="fokus_x"
            type="number"
            min="0"
            max="100"
            step="1"
            inputmode="numeric"
            bind:value={fx}
            aria-invalid={feld === 'fokus_x' ? 'true' : undefined}
            aria-describedby={feld === 'fokus_x' ? 'fokus-fehler' : undefined}
          />
        </div>
        <div class="sg-field" class:sg-field--error={feld === 'fokus_y'}>
          <label class="sg-field__label" for="fokus_y">Fokus von oben (%)</label>
          <input
            class="sg-field__input"
            id="fokus_y"
            name="fokus_y"
            type="number"
            min="0"
            max="100"
            step="1"
            inputmode="numeric"
            bind:value={fy}
            aria-invalid={feld === 'fokus_y' ? 'true' : undefined}
            aria-describedby={feld === 'fokus_y' ? 'fokus-fehler' : undefined}
          />
        </div>
      </div>
      {#if feld === 'fokus_x' || feld === 'fokus_y'}
        <span class="sg-field__hint fehlertext" id="fokus-fehler">{fehler}</span>
      {/if}
      {#if m.original && (m.original.breite < 1920 || m.original.hoehe < 1080)}
        <div class="sg-notice sg-notice--warn">
          <span>
            Das Bild ist kleiner als ein Bildschirm ({m.original.breite} × {m.original.hoehe}
            Pixel). Es wird vergrößert und kann unscharf wirken.
          </span>
        </div>
      {/if}
    {/if}
    <div>
      <button class="sg-btn sg-btn--primary"><Icon fuer="Speichern" /> Speichern</button>
    </div>
  </form>
</section>

{#if quer || hoch}
  <section class="karte" aria-labelledby="fassungen-titel">
    <h2 id="fassungen-titel">Fassungen für Bildschirme</h2>
    <div class="fassungen">
      {#each [quer, hoch] as v, i (i)}
        {#if v}
          <figure class={v.art}>
            {#if m.art === 'video'}
              <video src={`/inhalte/medien/${m.id}/${v.art}`} controls muted preload="metadata"
              ></video>
            {:else}
              <img
                src={`/inhalte/medien/${m.id}/${v.art}`}
                alt={`${m.name}, ${v.art === 'quer' ? 'Querformat' : 'Hochformat'}`}
              />
            {/if}
            <figcaption>
              {v.art === 'quer' ? 'Querformat' : 'Hochformat'} · {v.breite} × {v.hoehe} Pixel
            </figcaption>
          </figure>
        {/if}
      {/each}
    </div>
    {#if m.art === 'video'}
      <p class="sg-meta">
        Videos laufen ohne Ton. {hoch ? 'Querformat-Bildschirme' : 'Hochformat-Bildschirme'} überspringen
        dieses Video.
      </p>
    {/if}
  </section>
{/if}

<section class="karte" aria-labelledby="verwendung-titel">
  <h2 id="verwendung-titel">Verwendet in</h2>
  {#if m.playlists.length === 0}
    <p class="sg-meta">In keiner Playlist.</p>
  {:else}
    <ul>
      {#each m.playlists as p (p.id)}<li>
          <a href={`/inhalte/playlists/${p.id}`}>{p.name}</a>
        </li>{/each}
    </ul>
  {/if}
  {#if m.playlists.length === 0}
    <Bestaetigen
      knopf="Löschen"
      titel="Medium löschen?"
      text={`„${m.name}“ wird gelöscht. Das lässt sich nicht rückgängig machen.`}
      bestaetigen="Löschen"
      action="?/loeschen"
    />
  {/if}
</section>

{#if data.umzug}
  <Umzug daten={data.umzug} name={m.name} art="das Medium" {form} />
{/if}

{#if data.umzug}
  <Umzug daten={data.umzug} name={m.name} art="das Medium" {form} />
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .fokus-flaeche {
    display: block;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    cursor: crosshair;
    max-width: 480px;
    width: 100%;
    overflow: hidden;
  }
  .fokus-flaeche svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .rahmen-quer,
  .rahmen-hoch {
    fill: none;
    stroke: var(--accent);
    stroke-width: 3;
    vector-effect: non-scaling-stroke;
  }
  .rahmen-hoch {
    stroke-dasharray: 8 6;
  }
  .punkt-rand {
    fill: var(--surface-card);
  }
  .punkt {
    fill: var(--accent);
  }
  .fehlertext {
    color: var(--danger-ink);
  }
  .fassungen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  figure {
    margin: 0;
  }
  figure.quer img,
  figure.quer video {
    width: min(100%, 384px);
  }
  figure.hoch img,
  figure.hoch video {
    width: min(100%, 162px);
  }
  figure img,
  figure video {
    display: block;
    height: auto;
    border-radius: var(--radius-md);
    background: var(--preview-ground);
  }
  figcaption {
    margin-top: var(--space-2);
    font-size: var(--type-meta-size);
    color: var(--ink-secondary);
  }
</style>
