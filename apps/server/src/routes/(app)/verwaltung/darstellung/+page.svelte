<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const schriftFeld = $derived(form && 'schriftFeld' in form ? form.schriftFeld : null);
  const logoFeld = $derived(!!(form && 'logoFeld' in form && form.logoFeld));

  // One row for the general line and one per known section (configured ones first).
  const zeilen = $derived.by(() => {
    const liste: { sparte: string | null; links: string; rechts: string }[] = [];
    const hat = (s: string | null) =>
      liste.some((z) => (z.sparte ?? '').toLowerCase() === (s ?? '').toLowerCase());
    for (const k of data.kopf) liste.push({ ...k });
    if (!hat(null)) liste.unshift({ sparte: null, links: '', rechts: '' });
    for (const s of data.sparten) if (!hat(s)) liste.push({ sparte: s, links: '', rechts: '' });
    return liste.slice(0, data.maxKopf);
  });

  const SCHRIFT_TEXT = {
    titel: { name: 'Titelschrift', zweck: 'Titel der Produktion (Versalien)' },
    text: { name: 'Textschrift', zweck: 'Untertitel, Leitung, Besetzung, Termine, Kopf und Fuß' },
  } as const;
</script>

<svelte:head>
  <title>Darstellung – Verwaltung – Infobildschirme</title>
</svelte:head>

<h1>Darstellung</h1>
<p class="einleitung">
  Aussehen der Vorlage „Produktion im Fokus“ auf allen Bildschirmen. Änderungen erreichen die
  Bildschirme beim nächsten Abgleich (Player ab 0.28.0).
</p>

{#if fehler && !schriftFeld && !logoFeld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form
  method="POST"
  action="?/texte"
  use:enhance={() =>
    ({ update }) =>
      update({ reset: false })}
>
  <section class="karte" aria-labelledby="farben-titel">
    <h2 id="farben-titel">Farben</h2>
    <p class="erklaerung">
      Jede Produktion bekommt zufällig eine dieser Farben – fest, damit sie auf allen Bildschirmen
      gleich aussieht. Nur Farben, die auf Weiß gut lesbar sind (Kontrast mindestens 4,5 : 1).
    </p>
    <div class="sg-field">
      <label class="sg-field__label" for="farben">Farben (eine je Zeile, #rrggbb)</label>
      <textarea
        class="sg-field__input schmal"
        id="farben"
        name="farben"
        rows="6"
        aria-describedby="farben-hinweis">{data.farben.map((f) => f.farbe).join('\n')}</textarea
      >
      <span class="sg-field__hint" id="farben-hinweis">
        Leer lassen für die Standardfarbe {data.standardFarbe}. Höchstens 8.
      </span>
    </div>
    {#if data.farben.length > 0}
      <ul class="farben" aria-label="Gespeicherte Farben">
        {#each data.farben as f (f.farbe)}
          <li>
            <!-- Fill as attribute: the CSP allows no inline styles. -->
            <svg class="muster" viewBox="0 0 1 1" aria-hidden="true">
              <rect width="1" height="1" fill={f.farbe} />
            </svg>
            {f.farbe} · Kontrast {f.kontrast} : 1
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="karte" aria-labelledby="kopf-titel">
    <h2 id="kopf-titel">Kopf je Sparte</h2>
    <p class="erklaerung">
      Oben steht das Logo zwischen zwei Wörtern. Die Zeile der Sparte einer Produktion gilt vor
      „Allgemein“; ohne Eintrag erscheint nur das Logo – dann auch breiter. Enthält dein Logo schon
      Wörter, lass die Zeilen leer. Die Sparten kommen aus dem Spielplan.
    </p>
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Wörter links und rechts vom Logo je Sparte</caption>
        <thead>
          <tr>
            <th scope="col">Sparte</th>
            <th scope="col">Links vom Logo</th>
            <th scope="col">Rechts vom Logo</th>
          </tr>
        </thead>
        <tbody>
          {#each zeilen as z, i (`${z.sparte ?? ''}-${i}`)}
            <tr>
              <th scope="row">
                {z.sparte ?? 'Allgemein'}
                <input type="hidden" name={`sparte_${i}`} value={z.sparte ?? ''} />
              </th>
              <td data-label="Links vom Logo">
                <input
                  class="sg-field__input"
                  name={`links_${i}`}
                  maxlength="60"
                  value={z.links}
                  aria-label={`Links vom Logo: ${z.sparte ?? 'Allgemein'}`}
                />
              </td>
              <td data-label="Rechts vom Logo">
                <input
                  class="sg-field__input"
                  name={`rechts_${i}`}
                  maxlength="120"
                  value={z.rechts}
                  aria-label={`Rechts vom Logo: ${z.sparte ?? 'Allgemein'}`}
                />
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  <section class="karte" aria-labelledby="fuss-titel">
    <h2 id="fuss-titel">Fuß</h2>
    <div class="sg-field">
      <label class="sg-field__label" for="fuss">Web-Adresse unten rechts (optional)</label>
      <input
        class="sg-field__input"
        id="fuss"
        name="fuss"
        maxlength="120"
        value={data.fuss ?? ''}
        placeholder="www.example.com"
      />
    </div>
    <label class="haken">
      <input type="checkbox" name="qr" value="ja" checked={data.qr} aria-describedby="qr-hinweis" />
      QR-Code neben der Web-Adresse zeigen
    </label>
    <p class="sg-meta" id="qr-hinweis">
      Auf „Produktion im Fokus“ und „Monatsspielplan“; führt auf die Web-Adresse. Braucht Player ab
      0.45.0.
    </p>
  </section>

  <section class="karte" aria-labelledby="wichtig-titel">
    <h2 id="wichtig-titel">Wichtig in der Fußleiste</h2>
    <div class="sg-field">
      <label class="sg-field__label" for="wichtig">Farbe des Bands (optional)</label>
      <input
        class="sg-field__input"
        id="wichtig"
        name="wichtig"
        maxlength="7"
        value={data.wichtig}
        placeholder={data.standardWichtig}
        aria-describedby="wichtig-hinweis"
      />
    </div>
    <p class="sg-meta" id="wichtig-hinweis">
      Hintergrund wichtiger Texte in der Fußleiste, die Schrift ist weiß (mindestens 4,5 : 1). Leer
      = Vorgabe {data.standardWichtig}. Rot bleibt dem Notfall vorbehalten. Braucht Player ab
      0.89.0.
    </p>
  </section>

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary"><Icon fuer="Speichern" /> Speichern</button>
  </div>
</form>

<section class="karte" aria-labelledby="logo-titel">
  <h2 id="logo-titel">Logo</h2>
  <p class="erklaerung">
    Erscheint im Kopf von „Produktion im Fokus“ und „Monatsspielplan“, in der Fußleiste der Layouts
    und auf dem Ersatzbild. SVG, PNG oder WebP (höchstens {data.maxLogoKb} KB), am besten mit transparentem
    Hintergrund. Ohne Logo hier zeigen die Bildschirme das Logo des Geräts (Player ab 0.51.0).
  </p>
  {#if data.logo?.bild}
    <figure class="logo-vorschau">
      <img src={data.logo.bild} alt="Aktuelles Logo" data-testid="logo-vorschau" />
    </figure>
  {:else if data.logo?.inArbeit}
    <p class="sg-meta" role="status" data-testid="logo-status">
      Wird für die Bildschirme umgerechnet … Lade die Seite in einer Minute neu.
    </p>
  {:else if data.logo?.fehler}
    <div class="sg-notice sg-notice--error" role="alert" data-testid="logo-status">
      <span>{data.logo.fehler}</span>
    </div>
  {:else}
    <p class="sg-meta" data-testid="logo-status">Kein Logo hinterlegt.</p>
  {/if}
  {#if logoFeld && fehler}
    <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
  {/if}
  <form method="POST" action="?/logo" enctype="multipart/form-data" use:enhance class="hochladen">
    <div class="sg-field">
      <label class="sg-field__label" for="datei-logo">Logodatei</label>
      <input
        class="sg-field__input"
        id="datei-logo"
        name="datei"
        type="file"
        accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
        aria-invalid={logoFeld ? 'true' : undefined}
      />
    </div>
    <div><button class="sg-btn sg-btn--secondary"><Icon fuer="Hochladen" /> Hochladen</button></div>
  </form>
  {#if data.logo}
    <Bestaetigen
      knopf="Entfernen"
      titel="Logo entfernen?"
      text="Die Bildschirme zeigen danach wieder das Logo des Geräts."
      bestaetigen="Entfernen"
      action="?/logo_entfernen"
    />
  {/if}
</section>

<section class="karte" aria-labelledby="schriften-titel">
  <h2 id="schriften-titel">Schriften</h2>
  <p class="erklaerung">
    Eigene Schriften als WOFF2 (höchstens {data.maxSchriftKb} KB). Ohne eigene Schrift gelten die Standardschriften.
    Nur Schriften hochladen, deren Lizenz die Nutzung auf Bildschirmen erlaubt.
  </p>
  {#each ['titel', 'text'] as const as art (art)}
    {@const s = data.schriften[art]}
    <div class="schrift">
      <h3>{SCHRIFT_TEXT[art].name}</h3>
      <p class="sg-meta">
        {SCHRIFT_TEXT[art].zweck} ·
        {#if s}eigene Schrift ({s.kb} KB){:else}Standardschrift{/if}
      </p>
      {#if schriftFeld === art && fehler}
        <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
      {/if}
      <form
        method="POST"
        action="?/schrift"
        enctype="multipart/form-data"
        use:enhance
        class="hochladen"
      >
        <input type="hidden" name="art" value={art} />
        <div class="sg-field">
          <label class="sg-field__label" for={`datei-${art}`}>
            Datei für {SCHRIFT_TEXT[art].name}
          </label>
          <input
            class="sg-field__input"
            id={`datei-${art}`}
            name="datei"
            type="file"
            accept=".woff2,font/woff2"
            aria-invalid={schriftFeld === art ? 'true' : undefined}
          />
        </div>
        <div>
          <button class="sg-btn sg-btn--secondary"><Icon fuer="Hochladen" /> Hochladen</button>
        </div>
      </form>
      {#if s}
        <Bestaetigen
          knopf="Entfernen"
          titel={`${SCHRIFT_TEXT[art].name} entfernen?`}
          text="Die Bildschirme nehmen danach wieder die Standardschrift."
          bestaetigen="Entfernen"
          action="?/schrift_entfernen"
        >
          <input type="hidden" name="art" value={art} />
        </Bestaetigen>
      {/if}
    </div>
  {/each}
</section>

<style>
  .haken {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
    margin-top: var(--space-3);
  }
  .abstand {
    margin-bottom: var(--space-3);
  }
  .erklaerung {
    margin: 0 0 var(--space-3);
    color: var(--ink-secondary);
  }
  .schmal {
    max-width: 16rem;
  }
  .farben {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    margin: var(--space-3) 0 0;
    padding: 0;
    list-style: none;
  }
  .farben li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .muster {
    width: var(--space-5);
    height: var(--space-5);
    border-radius: var(--radius-sm);
  }
  .knoepfe {
    margin-bottom: var(--space-5);
  }
  .schrift + .schrift {
    margin-top: var(--space-5);
    padding-top: var(--space-4);
    border-top: 1px solid var(--line);
  }
  .schrift h3 {
    margin: 0;
  }
  .logo-vorschau {
    margin: 0 0 var(--space-3);
    padding: var(--space-3);
    max-width: 20rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  .logo-vorschau img {
    display: block;
    max-width: 100%;
    max-height: 6rem;
    object-fit: contain;
  }
  .hochladen {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
    margin: var(--space-3) 0;
  }
</style>
