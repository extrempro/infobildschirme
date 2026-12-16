<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { untrack } from 'svelte';
  import Format from '#lib/components/Format.svelte';
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Umzug from '#lib/components/Umzug.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import Pruefsumme from '#lib/components/Pruefsumme.svelte';
  import { schutz } from '#lib/verlassen.svelte.ts';
  import { groesseText } from '#lib/hochladen.ts';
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

  // Preview: one format at a time in a display frame, or the focal point.
  type Ansicht = 'quer' | 'hoch' | 'fokus';
  const ansichten = $derived([
    ...(quer ? [['quer', 'Quer'] as const] : []),
    ...(hoch ? [['hoch', 'Hoch'] as const] : []),
    ...(m.art === 'bild' && vorschau ? [['fokus', 'Fokuspunkt'] as const] : []),
  ] as (readonly [Ansicht, string])[]);
  let ansichtWahl = $state<Ansicht | null>(null);
  const ansicht = $derived(
    ansichtWahl && ansichten.some(([w]) => w === ansichtWahl)
      ? ansichtWahl
      : (ansichten[0]?.[0] ?? null),
  );
  const fassung = $derived(ansicht === 'quer' ? quer : ansicht === 'hoch' ? hoch : null);
  const schnitt = $derived(
    fassung && data.zuschnitt ? data.zuschnitt[fassung.art as 'quer' | 'hoch'] : null,
  );
  const VERWENDUNG_ART = {
    playlist: { text: 'Playlist', pfad: '/inhalte/playlists' },
    seite: { text: 'Seite', pfad: '/inhalte/seiten' },
    kampagne: { text: 'Kampagne', pfad: '/inhalte/kampagnen' },
  } as const;
  const MIME_TEXT: Record<string, string> = {
    'image/jpeg': 'JPEG',
    'image/png': 'PNG',
    'image/webp': 'WebP',
    'video/mp4': 'MP4',
    'video/quicktime': 'MOV',
    'video/webm': 'WebM',
  };
  const VARIANTE_TEXT = { quer: 'Querformat', hoch: 'Hochformat', vorschau: 'Vorschau' } as const;
  const px = (b: number | null, h: number | null) => (b && h ? `${b} × ${h}` : null);
  const originalText = $derived(
    [
      MIME_TEXT[data.datei.mime] ?? data.datei.mime,
      px(data.datei.breite, data.datei.hoehe) && `${px(data.datei.breite, data.datei.hoehe)} Pixel`,
      groesseText(data.datei.groesse),
    ]
      .filter(Boolean)
      .join(' · '),
  );
  const fassungText = (v: (typeof data.datei.varianten)[number]) =>
    [`${VARIANTE_TEXT[v.art]} ${px(v.breite, v.hoehe) ?? ''}`.trim(), groesseText(v.groesse)].join(
      ' · ',
    );

  // Fields of „Angaben“: kept while the page refreshes itself during conversion, reset only
  // when the stored values change (after saving or from elsewhere).
  const gespeichert = $derived({
    name: m.name,
    nachweis: m.nachweis ?? '',
    nutzbar_bis: m.nutzbar_bis ?? '',
  });
  const gespeichertSchluessel = $derived(JSON.stringify(gespeichert));
  // A field takes a new stored value only while it still shows the previous one: what you
  // typed meanwhile (e.g. while a save or the self-refresh is on its way) stays.
  type Angaben = typeof gespeichert;
  let angaben = $state<Angaben>(untrack(() => ({ ...gespeichert })));
  let vorher = untrack(() => ({ ...gespeichert }));
  $effect.pre(() => {
    const neu = JSON.parse(gespeichertSchluessel) as Angaben;
    untrack(() => {
      for (const k of Object.keys(neu) as (keyof Angaben)[]) {
        if (angaben[k] === vorher[k]) angaben[k] = neu[k];
      }
      vorher = neu;
    });
  });

  // Replace the file: raw upload with progress, then the worker converts.
  let ersetzenFeld: HTMLInputElement | undefined = $state();
  let ersetztGerade = $state<number | null>(null);
  let ersetzenFehler = $state<string | null>(null);
  $effect(() =>
    schutz.hinzufuegen(() =>
      ersetztGerade !== null
        ? 'Die neue Datei wird noch hochgeladen. Beim Verlassen bricht das ab.'
        : null,
    ),
  );
  function ersetzen() {
    const datei = ersetzenFeld?.files?.[0];
    if (!datei) return;
    ersetzenFehler = null;
    ersetztGerade = 0;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/inhalte/medien/${m.id}/ersetzen`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) ersetztGerade = Math.round((e.loaded / e.total) * 100);
    };
    xhr.onload = async () => {
      ersetztGerade = null;
      if (ersetzenFeld) ersetzenFeld.value = '';
      if (xhr.status === 200) {
        toast.show('Datei ersetzt. Sie wird jetzt umgerechnet.');
        await invalidateAll();
      } else {
        let meldung = 'Ersetzen fehlgeschlagen. Versuche es noch einmal.';
        try {
          meldung = (JSON.parse(xhr.responseText) as { fehler?: string }).fehler ?? meldung;
        } catch {
          // keep the general message
        }
        ersetzenFehler = meldung;
      }
    };
    xhr.onerror = () => {
      ersetztGerade = null;
      ersetzenFehler = 'Keine Verbindung zum Server. Versuche es noch einmal.';
    };
    xhr.send(datei);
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
  <div class="mit-hilfe">
    <h1>{m.name}</h1>
    <Hilfe thema="medien.hochladen" name="Medium" />
  </div>
  <span class={`sg-kind ${ART_KLASSE[m.art]}`}>{ART_TEXT[m.art]}</span>
  <span class={`sg-chip ${MEDIEN_STATUS[m.status].klasse}`}>{MEDIEN_STATUS[m.status].text}</span>
  <div class="sg-titel-knoepfe">
    <a
      class="sg-btn sg-btn--secondary"
      href={`/inhalte/medien/${m.id}/original`}
      download
      data-sveltekit-reload
    >
      <Icon fuer="Herunterladen" />Original herunterladen
    </a>
    <input
      class="vh"
      type="file"
      id="ersetzen-datei"
      aria-label="Neue Datei wählen"
      accept={m.art === 'bild'
        ? 'image/jpeg,image/png,image/webp'
        : 'video/mp4,video/quicktime,video/webm'}
      bind:this={ersetzenFeld}
      onchange={ersetzen}
      tabindex="-1"
    />
    <button
      type="button"
      class="sg-btn sg-btn--secondary"
      onclick={() => ersetzenFeld?.click()}
      disabled={ersetztGerade !== null}
    >
      <Icon fuer="Datei ersetzen" />Datei ersetzen …
    </button>
  </div>
</div>
<p class="einleitung">
  {m.kuerzel} · {m.bereich} · hochgeladen am {datumText(m.erstellt_am)}{data.datei.erstellt_von
    ? ` von ${data.datei.erstellt_von}`
    : ''}{m.dauer_ms ? ` · ${dauerText(m.dauer_ms)}` : ''}
</p>

<div role="status" class:vh={!inArbeit && ersetztGerade === null}>
  {#if ersetztGerade !== null}
    <div class="sg-notice sg-notice--info abstand">
      <span>Neue Datei wird hochgeladen … {ersetztGerade} %</span>
    </div>
  {:else if inArbeit}
    <div class="sg-notice sg-notice--info abstand">
      <span>Wird umgerechnet. Die Seite aktualisiert sich von selbst.</span>
    </div>
  {/if}
</div>
{#if m.status === 'fehler' && m.fehler}
  <div class="sg-notice sg-notice--error abstand"><span>{m.fehler}</span></div>
{/if}
{#if (fehler && !feld) || ersetzenFehler}
  <div class="sg-notice sg-notice--error abstand" role="alert">
    <span>{ersetzenFehler ?? fehler}</span>
  </div>
{/if}

<div class="raster">
  <div class="spalte">
    <section class="karte" aria-labelledby="vorschau-titel">
      <div class="karten-kopf">
        <h2 id="vorschau-titel">So erscheint es auf den Bildschirmen</h2>
        {#if ansichten.length > 1}
          <div class="seg" role="group" aria-label="Ansicht">
            {#each ansichten as [wert, text] (wert)}
              <button
                type="button"
                aria-pressed={ansicht === wert}
                onclick={() => (ansichtWahl = wert)}
              >
                {#if wert === 'fokus'}<Icon name="target" />{text}{:else}<Format
                    art={wert as 'quer' | 'hoch'}
                    variante="wort"
                  />{/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
      {#if ansicht === 'fokus' && m.art === 'bild' && vorschau}
        <form method="POST" action="?/speichern" class="formular" use:enhance={behalten} novalidate>
          <input type="hidden" name="name" value={m.name} />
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
              <svg
                viewBox={`0 0 ${vorschau.breite ?? 16} ${vorschau.hoehe ?? 9}`}
                aria-hidden="true"
              >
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
          {/if}
          <div>
            <button class="sg-btn sg-btn--primary">
              <Icon fuer="Speichern" />Fokuspunkt speichern
            </button>
          </div>
        </form>
      {:else if fassung}
        <div class={`buehne buehne--${fassung.art}`}>
          <Geraet gross>
            {#if m.art === 'video'}
              <video
                src={`/inhalte/medien/${m.id}/${fassung.art}`}
                controls
                muted
                preload="metadata"
                class="fassung"
              ></video>
            {:else}
              <img
                class="fassung"
                src={`/inhalte/medien/${m.id}/${fassung.art}`}
                alt={`${m.name}, ${fassung.art === 'quer' ? 'Querformat' : 'Hochformat'}`}
              />
            {/if}
          </Geraet>
        </div>
        <p class="sg-meta mitte">
          {fassung.art === 'quer' ? 'Querformat' : 'Hochformat'} · {fassung.breite} × {fassung.hoehe}
          Pixel{#if schnitt && schnitt.anteil > 0.005}
            · {schnitt.seiten} fallen zusammen {Math.round(schnitt.anteil * 100)} % weg{/if}
        </p>
        {#if m.art === 'video'}
          <p class="sg-meta mitte">
            Videos laufen ohne Ton. {fassung.art === 'hoch'
              ? 'Querformat-Bildschirme'
              : 'Hochformat-Bildschirme'} überspringen dieses Video.
          </p>
        {/if}
      {:else}
        <p class="sg-meta">Noch keine Fassungen – die Datei wird umgerechnet.</p>
      {/if}
    </section>

    <section class="karte" aria-labelledby="verwendung-titel">
      <h2 id="verwendung-titel">
        Verwendet in <span class="sg-pill__count">{data.verwendung.length}</span>
      </h2>
      {#if data.verwendung.length === 0}
        <p class="sg-meta">Nirgends verwendet.</p>
      {:else}
        <ul class="verwendung">
          {#each data.verwendung as v (`${v.art}-${v.id}`)}
            <li>
              <span class="art-chip">{VERWENDUNG_ART[v.art].text}</span>
              <a class="sg-link--objekt" href={`${VERWENDUNG_ART[v.art].pfad}/${v.id}`}>{v.name}</a>
              <span class="sg-meta">{v.stelle}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>

  <div class="spalte">
    <section class="karte" aria-labelledby="angaben-titel">
      <h2 id="angaben-titel">Angaben</h2>
      <form method="POST" action="?/angaben" class="formular" use:enhance={behalten} novalidate>
        <div class="sg-field" class:sg-field--error={feld === 'name'}>
          <label class="sg-field__label" for="name">Name</label>
          <input
            class="sg-field__input"
            id="name"
            name="name"
            maxlength="120"
            required
            bind:value={angaben.name}
            aria-invalid={feld === 'name' ? 'true' : undefined}
            aria-describedby={feld === 'name' ? 'name-fehler' : undefined}
          />
          {#if feld === 'name'}<span class="sg-field__hint" id="name-fehler">{fehler}</span>{/if}
        </div>
        <div class="sg-field" class:sg-field--error={feld === 'nachweis'}>
          <label class="sg-field__label" for="nachweis">
            Bildnachweis <span class="optional">optional</span>
          </label>
          <input
            class="sg-field__input"
            id="nachweis"
            name="nachweis"
            maxlength="200"
            bind:value={angaben.nachweis}
            placeholder="z. B. Foto: [Name]"
            aria-invalid={feld === 'nachweis' ? 'true' : undefined}
            aria-describedby={feld === 'nachweis' ? 'nachweis-fehler' : undefined}
          />
          {#if feld === 'nachweis'}<span class="sg-field__hint" id="nachweis-fehler">
              {fehler}
            </span>{/if}
        </div>
        <div class="sg-field" class:sg-field--error={feld === 'nutzbar_bis'}>
          <label class="sg-field__label" for="nutzbar_bis">
            Nutzbar bis <span class="optional">optional</span>
          </label>
          <input
            class="sg-field__input"
            id="nutzbar_bis"
            name="nutzbar_bis"
            type="date"
            bind:value={angaben.nutzbar_bis}
            aria-invalid={feld === 'nutzbar_bis' ? 'true' : undefined}
            aria-describedby="nutzbar-hilfe{feld === 'nutzbar_bis' ? ' nutzbar-fehler' : ''}"
          />
          <span class="sg-meta" id="nutzbar-hilfe">
            Danach zeigen die Bildschirme das Medium nicht mehr; 14 Tage vorher steht hier ein
            Hinweis.
          </span>
          {#if feld === 'nutzbar_bis'}<span class="sg-field__hint" id="nutzbar-fehler">
              {fehler}
            </span>{/if}
        </div>
        <div>
          <button class="sg-btn sg-btn--primary"><Icon fuer="Speichern" />Speichern</button>
        </div>
      </form>
    </section>

    <section class="karte" aria-labelledby="datei-titel">
      <h2 id="datei-titel">Datei</h2>
      <dl class="fakten">
        <dt>Original</dt>
        <dd>
          {originalText}
        </dd>
        {#if data.datei.varianten.length}
          <dt>Fassungen</dt>
          <dd>
            {#each data.datei.varianten as v (v.art)}
              <span class="block">
                {fassungText(v)}
              </span>
            {/each}
          </dd>
        {/if}
        <dt>Prüfsumme</dt>
        <dd><Pruefsumme wert={data.datei.sha256} /></dd>
        <dt>Hochgeladen</dt>
        <dd>
          {datumText(m.erstellt_am)}{data.datei.erstellt_von ? ` · ${data.datei.erstellt_von}` : ''}
        </dd>
      </dl>
    </section>

    {#if data.hinweise.length}
      <section class="karte hinweise" aria-labelledby="hinweise-titel">
        <h2 id="hinweise-titel">Hinweise</h2>
        <ul>
          {#each data.hinweise as h (h)}<li>{h}</li>{/each}
        </ul>
      </section>
    {/if}

    <section class="karte" aria-labelledby="loeschen-titel">
      <h2 id="loeschen-titel">Löschen</h2>
      {#if data.verwendung.length === 0}
        <Bestaetigen
          knopf="Löschen"
          titel="Medium löschen?"
          text={`„${m.name}“ wird gelöscht. Das lässt sich nicht rückgängig machen.`}
          bestaetigen="Löschen"
          action="?/loeschen"
        />
      {:else}
        <p class="sg-meta">
          Geht erst, wenn das Medium nirgends mehr verwendet wird ({data.verwendung.length}
          {data.verwendung.length === 1 ? 'Verwendung' : 'Verwendungen'}).
        </p>
      {/if}
    </section>

    {#if data.umzug}
      <Umzug daten={data.umzug} name={m.name} art="das Medium" {form} />
    {/if}
  </div>
</div>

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
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .kopfzeile h1 {
    margin: 0;
  }
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(18rem, 24rem);
    gap: var(--space-4);
    align-items: start;
  }
  @media (max-width: 960px) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .spalte {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .spalte > :global(.karte) {
    margin-bottom: 0;
  }
  .karten-kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .karten-kopf h2 {
    margin: 0;
  }
  .seg {
    display: inline-flex;
    gap: var(--space-1);
    padding: var(--space-1);
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
  }
  .seg button {
    min-height: var(--size-touch);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--ink-secondary);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
  }
  .seg button[aria-pressed='true'] {
    background: var(--surface-card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: var(--shadow-float);
  }
  .buehne {
    margin: var(--space-3) auto var(--space-4);
  }
  .buehne--quer {
    width: min(100% - 2 * var(--space-3), 640px);
  }
  .buehne--hoch {
    width: min(100% - 2 * var(--space-3), 260px);
  }
  .fassung {
    display: block;
    width: 100%;
    height: auto;
    background: var(--preview-ground);
  }
  .mitte {
    text-align: center;
  }
  .verwendung {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .verwendung li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
  }
  .art-chip {
    padding: 2px var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
    font-size: var(--type-chip-size);
    font-weight: 600;
  }
  .optional {
    font-weight: 400;
    color: var(--ink-muted);
  }
  .fakten {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-2) var(--space-3);
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .fakten dt {
    color: var(--ink-muted);
  }
  .fakten dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .hinweise {
    background: var(--warning-soft);
    color: var(--warning);
  }
  .hinweise ul {
    margin: 0;
    padding-left: var(--space-4);
  }
</style>
