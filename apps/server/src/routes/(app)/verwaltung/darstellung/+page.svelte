<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  // Verwaltung › Darstellung (redesign 0.90.0, after the agreed mockup): settings on the left,
  // a live preview on the right with placeholders (Fokus, page with foot strip, fallback), one
  // „Speichern“ for colours, brand line, web address and the colour „Wichtig“. Logo and fonts
  // are files and take effect at once.
  import DateiAblage from '#lib/components/DateiAblage.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import FarbWahl from '#lib/components/FarbWahl.svelte';
  import Format from '#lib/components/Format.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { farbeLesen, kontrastText, kontrastZuWeiss, MIN_KONTRAST } from '#lib/farben.ts';
  import { stil } from '#lib/lage.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { enhance } from '$app/forms';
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
  const allgemein = $derived(zeilen.findIndex((z) => z.sparte === null));

  // ---- what is typed (follows the server's values after saving) ----
  let farben = $derived(data.farben.map((f) => f.farbe));
  let wichtig = $derived(data.wichtig);
  interface Felder {
    kopf: string[];
    fuss: string;
    qr: boolean;
  }
  const ausDaten = (): Felder => ({
    kopf: zeilen.flatMap((z) => [z.links, z.rechts]),
    fuss: data.fuss ?? '',
    qr: data.qr,
  });
  let felder = $derived(ausDaten());
  function lesen(e: Event) {
    const f = new FormData(e.currentTarget as HTMLFormElement);
    felder = {
      kopf: zeilen.flatMap((_, i) => [
        String(f.get(`links_${i}`) ?? ''),
        String(f.get(`rechts_${i}`) ?? ''),
      ]),
      fuss: String(f.get('fuss') ?? ''),
      qr: f.get('qr') === 'ja',
    };
  }
  const geaendert = $derived(
    JSON.stringify([farben, wichtig.trim().toLowerCase(), felder]) !==
      JSON.stringify([data.farben.map((f) => f.farbe), data.wichtig, ausDaten()]),
  );

  // ---- colours of the productions ----
  let gewaehlt = $state(0);
  let neuOffen = $state(false);
  let neueFarbe = $state('');
  const neuGueltig = $derived.by(() => {
    const f = farbeLesen(neueFarbe);
    return f && kontrastZuWeiss(f) >= MIN_KONTRAST && !farben.includes(f) ? f : null;
  });
  function hinzufuegen() {
    if (!neuGueltig) return;
    farben = [...farben, neuGueltig];
    gewaehlt = farben.length - 1;
    neueFarbe = '';
    neuOffen = false;
  }
  function entfernen(i: number) {
    farben = farben.filter((_, k) => k !== i);
    gewaehlt = 0;
  }

  // ---- preview ----
  let format = $state<'quer' | 'hoch'>('quer');
  let ansicht = $state<'fokus' | 'fuss' | 'wichtig' | 'ersatz'>('fokus');
  const vorschauFarbe = $derived(
    farben[Math.min(gewaehlt, farben.length - 1)] ?? data.standardFarbe,
  );
  const wichtigFarbe = $derived(farbeLesen(wichtig) ?? data.standardWichtig);
  const kopfLinks = $derived(felder.kopf[allgemein * 2] ?? '');
  const kopfRechts = $derived(felder.kopf[allgemein * 2 + 1] ?? '');
  const adresse = $derived(
    felder.fuss
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, ''),
  );

  const SCHRIFT_TEXT = {
    titel: { name: 'Titelschrift', zweck: 'Titel der Produktion (Versalien)' },
    text: { name: 'Textschrift', zweck: 'Untertitel, Leitung, Termine, Kopf und Fuß' },
  } as const;
</script>

<svelte:head>
  <title>Darstellung – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Darstellung</h1>
    <Hilfe thema="verwaltung.darstellung" name="Darstellung" />
  </div>
  <div class="sg-titel-knoepfe">
    <span class="sg-meta stand" data-testid="darstellung-stand">
      {geaendert ? 'Ungespeicherte Änderungen' : 'Alles gespeichert'}
    </span>
    <button class="sg-btn sg-btn--confirm" form="darstellung">
      <Icon fuer="Speichern" />Speichern
    </button>
  </div>
</div>
<p class="einleitung">
  Gilt für alle Bildschirme: Vorlagen „Produktion im Fokus“ und „Monatsspielplan“, Fußleisten und
  das Ersatzbild. Rechts siehst du sofort, wie es aussieht – gespeichert wird erst mit „Speichern“.
  Logo und Schriften gelten gleich nach dem Hochladen.
</p>

{#if fehler && !schriftFeld && !logoFeld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<div class="zweispaltig">
  <div class="links">
    <section class="karte" aria-labelledby="logo-titel">
      <h2 id="logo-titel">Logo</h2>
      <p class="erklaerung">
        SVG, PNG oder WebP bis {data.maxLogoKb} KB, am besten mit transparentem Hintergrund. Ohne Logo
        zeigen die Bildschirme das Logo des Geräts.
      </p>
      <div class="logo-zeile">
        <div class="logo-flaeche">
          {#if data.logo?.bild}
            <img src={data.logo.bild} alt="Aktuelles Logo" data-testid="logo-vorschau" />
          {:else}
            <span class="sg-meta" data-testid="logo-status">
              {#if data.logo?.inArbeit}
                Wird umgerechnet … Lade die Seite in einer Minute neu.
              {:else if data.logo?.fehler}
                Nicht lesbar
              {:else}
                Kein Logo
              {/if}
            </span>
          {/if}
        </div>
        <div class="logo-aktionen">
          {#if data.logo?.fehler}
            <div class="sg-notice sg-notice--error" role="alert">
              <span>{data.logo.fehler}</span>
            </div>
          {/if}
          {#if logoFeld && fehler}
            <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
          {/if}
          <form
            method="POST"
            action="?/logo"
            enctype="multipart/form-data"
            use:enhance
            class="hochladen"
            data-ohne-schutz
          >
            <DateiAblage
              id="datei-logo"
              accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
              titel={data.logo ? 'Neues Logo hierher ziehen' : 'Logo hierher ziehen'}
              knopf={data.logo ? 'Logo ersetzen' : 'Logo auswählen'}
              ungueltig={logoFeld}
              beschriftung="Logodatei"
            />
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
        </div>
      </div>
    </section>

    <form
      id="darstellung"
      method="POST"
      action="?/texte"
      class="einstellungen"
      oninput={lesen}
      onchange={lesen}
      use:enhance={() =>
        ({ update }) =>
          update({ reset: false })}
    >
      <input type="hidden" name="farben" value={farben.join('\n')} />
      <input type="hidden" name="wichtig" value={wichtig} />

      <section class="karte" aria-labelledby="farben-titel">
        <h2 id="farben-titel">Farben der Produktionen</h2>
        <p class="erklaerung">
          Jede Produktion bekommt fest eine dieser Farben. Bis zu 8; nur Farben, die auf Weiß lesbar
          sind (mindestens 4,5 : 1). Ein Klick auf eine Farbe zeigt sie in der Vorschau. Ohne eigene
          Farben gilt {data.standardFarbe}.
        </p>
        <ul class="kacheln" aria-label="Farben">
          {#each farben as f, i (f)}
            <li class="kachel" class:kachel--an={i === gewaehlt} data-testid="farbe">
              <button
                type="button"
                class="muster"
                use:stil={{ background: f }}
                aria-pressed={i === gewaehlt}
                aria-label={`Farbe ${f} in der Vorschau zeigen`}
              ></button>
              <div class="kachel-zeile">
                <span class="hex">{f}</span>
                <button
                  type="button"
                  class="sg-btn sg-btn--ghost sg-btn--symbol"
                  aria-label={`Farbe ${f} entfernen`}
                  data-tip="Entfernen"
                  onclick={() => entfernen(i)}
                >
                  <Icon name="x" />
                </button>
              </div>
              <span class="kontrast">
                <Icon name="check" groesse={14} />{kontrastText(kontrastZuWeiss(f))}
              </span>
            </li>
          {/each}
          {#if farben.length < 8 && !neuOffen}
            <li class="kachel kachel--neu">
              <button
                type="button"
                class="sg-btn sg-btn--ghost"
                onclick={() => {
                  neuOffen = true;
                }}
              >
                <Icon fuer="Hinzufügen" />Farbe hinzufügen
              </button>
            </li>
          {/if}
        </ul>
        {#if neuOffen}
          <div class="neu" data-testid="farbe-neu">
            <FarbWahl id="neue-farbe" label="Neue Farbe" bind:text={neueFarbe} vorgabe="#2f5bd3" />
            <div class="knoepfe">
              <button
                type="button"
                class="sg-btn sg-btn--secondary"
                disabled={!neuGueltig}
                onclick={hinzufuegen}
              >
                <Icon fuer="Hinzufügen" />Hinzufügen
              </button>
              <button
                type="button"
                class="sg-btn sg-btn--ghost"
                onclick={() => {
                  neuOffen = false;
                  neueFarbe = '';
                }}
              >
                <Icon fuer="Abbrechen" />Abbrechen
              </button>
            </div>
          </div>
        {/if}
      </section>

      <section class="karte" aria-labelledby="kopf-titel">
        <h2 id="kopf-titel">Kopfzeile je Sparte</h2>
        <p class="erklaerung">
          Wörter links und rechts vom Logo. Leer = nur das Logo, dann breiter. Die Sparte einer
          Produktion gilt vor „Allgemein“; die Sparten kommen aus dem Spielplan.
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
        <h2 id="fuss-titel">Web-Adresse</h2>
        <p class="erklaerung">
          Unten rechts auf „Produktion im Fokus“ und „Monatsspielplan“ und in Fußleisten mit dem
          Platz „Web-Adresse“.
        </p>
        <div class="adresse">
          <div class="sg-field">
            <label class="sg-field__label" for="fuss">Adresse (optional)</label>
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
            <input type="checkbox" name="qr" value="ja" checked={data.qr} />
            QR-Code daneben
          </label>
        </div>
      </section>

      <section class="karte" aria-labelledby="wichtig-titel">
        <h2 id="wichtig-titel">Wichtig in der Fußleiste</h2>
        <p class="erklaerung">
          Hintergrund wichtiger Texte in der Fußleiste; die Schrift darauf ist weiß. Rot bleibt dem
          Notfall vorbehalten.
        </p>
        <FarbWahl
          id="wichtig"
          label="Farbe des Bands (optional)"
          bind:text={wichtig}
          leerErlaubt
          vorgabe={data.standardWichtig}
          wofuer="mit weißer Schrift"
        />
      </section>
    </form>

    <section class="karte" aria-labelledby="schriften-titel">
      <h2 id="schriften-titel">Schriften</h2>
      <p class="erklaerung">
        WOFF2 bis {data.maxSchriftKb} KB; nur Schriften, deren Lizenz die Nutzung auf Bildschirmen erlaubt.
        Ohne eigene Schrift gelten die Standardschriften.
      </p>
      <div class="schriften">
        {#each ['titel', 'text'] as const as art (art)}
          {@const s = data.schriften[art]}
          <div class="schrift" data-testid={`schrift-${art}`}>
            <h3>{SCHRIFT_TEXT[art].name}</h3>
            <p class={`probe probe--${art}`} aria-hidden="true">AaBb 123</p>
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
              data-ohne-schutz
            >
              <input type="hidden" name="art" value={art} />
              <DateiAblage
                id={`datei-${art}`}
                accept=".woff2,font/woff2"
                titel={`${SCHRIFT_TEXT[art].name} hierher ziehen`}
                knopf={s ? 'Schrift ersetzen' : 'Schrift auswählen'}
                ungueltig={schriftFeld === art}
                beschriftung={`Datei für ${SCHRIFT_TEXT[art].name}`}
              />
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
      </div>
    </section>
  </div>

  <aside class="karte vorschau" aria-labelledby="vorschau-titel">
    <div class="vorschau-kopf">
      <h2 id="vorschau-titel">Vorschau</h2>
      <fieldset class="seg">
        <legend class="vh">Format der Vorschau</legend>
        <label>
          <input type="radio" value="quer" bind:group={format} /><Format
            art="quer"
            variante="wort"
          />
        </label>
        <label>
          <input type="radio" value="hoch" bind:group={format} /><Format
            art="hoch"
            variante="wort"
          />
        </label>
      </fieldset>
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="ansicht">Zeigen als</label>
      <select class="sg-field__input" id="ansicht" bind:value={ansicht}>
        <option value="fokus">Produktion im Fokus</option>
        <option value="fuss">Folie mit Fußleiste</option>
        <option value="wichtig">Fußleiste mit wichtigem Text</option>
        <option value="ersatz">Ersatzbild</option>
      </select>
    </div>

    <div
      class={`geraet geraet--${format}`}
      data-testid="darstellung-vorschau"
      data-ansicht={ansicht}
    >
      <div class="schirm">
        {#if ansicht === 'ersatz'}
          <div class="ersatz">
            {#if data.logo?.bild}<img class="logo-klein" src={data.logo.bild} alt="" />{:else}<span
                class="logo-platz"
              >
                [Logo]
              </span>{/if}
            <span class="ersatz-uhr">19:42</span>
            <span class="ersatz-datum">Sonntag, 13. Dezember</span>
          </div>
        {:else if ansicht === 'fokus'}
          <div class="fokus-kopf">
            {#if kopfLinks}<span>{kopfLinks}</span>{/if}
            {#if data.logo?.bild}<img class="logo-klein" src={data.logo.bild} alt="" />{:else}<span
                class="logo-platz"
              >
                [Logo]
              </span>{/if}
            {#if kopfRechts}<span>{kopfRechts}</span>{/if}
          </div>
          <div class="fokus-inhalt">
            <div class="fokus-bild" aria-hidden="true"></div>
            <div class="fokus-text">
              <span
                class="fokus-titel"
                use:stil={{ color: vorschauFarbe }}
                data-testid="vorschau-titel"
              >
                Produktion X
              </span>
              <span class="fokus-unter">Stück in drei Akten</span>
              <span class="fokus-leitung">Musikalische Leitung [Name]</span>
              <span class="fokus-termine">
                <strong use:stil={{ color: vorschauFarbe }}>Fr 18.12.</strong> 19:30 ·
                <strong use:stil={{ color: vorschauFarbe }}>So 20.12.</strong> 18:00
              </span>
            </div>
          </div>
          {#if adresse}
            <div class="fokus-fuss">
              <span>{adresse}</span>
              {#if felder.qr}<span class="qr" aria-hidden="true"></span>{/if}
            </div>
          {/if}
        {:else}
          <div class="folie" aria-hidden="true">Folie</div>
          {#if ansicht === 'wichtig'}
            <div
              class="leiste leiste--wichtig"
              use:stil={{ background: wichtigFarbe }}
              data-testid="vorschau-wichtig"
            >
              <span class="band-text">◉ Einlass heute über den Seiteneingang</span>
              <span class="leiste-uhr">19:42</span>
            </div>
          {:else}
            <div class="leiste" use:stil={{ 'border-top-color': vorschauFarbe }}>
              {#if data.logo?.bild}<img
                  class="logo-klein"
                  src={data.logo.bild}
                  alt=""
                />{:else}<span class="logo-platz">[Logo]</span>{/if}
              <span>
                <strong>Heute 19:30</strong>
                <span use:stil={{ color: vorschauFarbe }}>Produktion X</span>
              </span>
              <span class="leiste-uhr">19:42</span>
            </div>
          {/if}
        {/if}
      </div>
    </div>
    <p class="sg-meta">
      Beispiel mit Platzhaltern in den Standardschriften. Farbe: {ansicht === 'wichtig'
        ? wichtigFarbe
        : vorschauFarbe}.
    </p>
  </aside>
</div>

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .kopfzeile h1 {
    margin: 0;
  }
  .stand {
    align-self: center;
  }
  .einleitung {
    margin: var(--space-2) 0 var(--space-4);
    color: var(--ink-secondary);
    max-width: 48rem;
  }
  .abstand {
    margin-bottom: var(--space-3);
  }
  .zweispaltig {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 26rem);
    gap: var(--space-4);
    align-items: start;
  }
  .links,
  .einstellungen {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }
  .karte h2 {
    margin-top: 0;
  }
  .erklaerung {
    margin: 0 0 var(--space-3);
    color: var(--ink-secondary);
  }
  .einstellungen table {
    width: 100%;
    table-layout: fixed;
  }
  .einstellungen th[scope='col']:first-child {
    width: 7rem;
  }
  .einstellungen td .sg-field__input {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  .logo-zeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  .logo-flaeche {
    width: 14rem;
    height: 6rem;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--line-control);
    border-radius: var(--radius-sm);
    background: repeating-conic-gradient(var(--surface-subtle) 0 25%, var(--surface-card) 0 50%) 0
      0 / 16px 16px;
  }
  .logo-flaeche img {
    max-width: 90%;
    max-height: 80%;
    object-fit: contain;
  }
  .logo-aktionen {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    min-width: 0;
    flex: 1 1 16rem;
  }
  .hochladen {
    align-self: stretch;
  }
  .kacheln {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: var(--space-3);
  }
  .kachel {
    padding: var(--space-2);
    border-radius: var(--radius-md);
    box-shadow: 0 0 0 1px var(--line);
  }
  .kachel--an {
    box-shadow: 0 0 0 3px var(--accent);
  }
  .kachel--neu {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 7rem;
    box-shadow: none;
    border: 2px dashed var(--line-control);
  }
  /* The dashed tile is the frame; the button inside fills it without one of its own. */
  .kachel--neu .sg-btn {
    width: 100%;
    min-height: 7rem;
    justify-content: center;
    background: transparent;
    border-color: transparent;
    color: var(--accent);
  }
  .muster {
    display: block;
    width: 100%;
    height: 3rem;
    border: 0;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .kachel-zeile {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-1);
  }
  .hex {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .kontrast {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--type-meta-size);
    font-weight: 600;
    color: var(--success);
  }
  .neu {
    margin-top: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .adresse {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3) var(--space-4);
  }
  .adresse .sg-field {
    flex: 1 1 16rem;
  }
  .haken {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .schriften {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-3);
  }
  .schrift {
    padding: var(--space-3);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .schrift h3,
  .probe {
    margin: 0;
  }
  .probe {
    font-size: 1.75rem;
    line-height: 1.2;
  }
  .probe--titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
  }
  .probe--text {
    font-family: var(--type-screen-body-family);
  }

  /* preview */
  .vorschau {
    position: sticky;
    top: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .vorschau-kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .vorschau-kopf h2 {
    margin: 0;
  }
  .seg {
    display: inline-flex;
    gap: var(--space-1);
    margin: 0;
    padding: var(--space-1);
    border: 0;
    border-radius: 999px;
    background: var(--surface-subtle);
  }
  .seg label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: 36px;
    padding: 0 var(--space-3);
    border-radius: 999px;
    cursor: pointer;
  }
  .seg input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .seg label:has(input:checked) {
    background: var(--surface-card);
    font-weight: 600;
    box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
  }
  .seg label:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .geraet {
    align-self: center;
    padding: var(--space-2);
    border-radius: 14px;
    background: var(--screen-ink);
    width: 100%;
    max-width: 28rem;
    box-sizing: border-box;
  }
  .geraet--hoch {
    max-width: 13rem;
  }
  .schirm {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 4px;
    background: var(--screen-ground);
    color: var(--screen-ink);
    aspect-ratio: 16 / 9;
    font-family: var(--type-screen-body-family);
    container-type: inline-size;
  }
  .geraet--hoch .schirm {
    aspect-ratio: 9 / 16;
  }
  .logo-klein {
    max-height: 1.2rem;
    max-width: 30%;
    object-fit: contain;
  }
  .logo-platz {
    font-family: var(--type-screen-title-family);
    font-weight: 700;
    font-size: 0.7rem;
    letter-spacing: 0.08em;
  }
  .ersatz {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
  }
  .ersatz-uhr {
    font-family: var(--type-screen-title-family);
    font-weight: 700;
    font-size: 1.8rem;
  }
  .ersatz-datum {
    font-size: 0.75rem;
  }
  .fokus-kopf {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border-bottom: 1px solid var(--line);
    font-size: 0.55rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .fokus-inhalt {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .geraet--hoch .fokus-inhalt {
    flex-direction: column;
  }
  .fokus-bild {
    flex: none;
    width: 52%;
    background: linear-gradient(135deg, var(--line-soft), var(--line-field));
  }
  .geraet--hoch .fokus-bild {
    width: auto;
    height: 45%;
  }
  .fokus-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2);
    min-width: 0;
  }
  .fokus-titel {
    font-family: var(--type-screen-title-family);
    font-weight: 700;
    font-size: 1.1rem;
    line-height: 1.1;
    text-transform: uppercase;
  }
  .fokus-unter {
    font-size: 0.65rem;
  }
  .fokus-leitung {
    font-size: 0.55rem;
    color: var(--ink-secondary);
  }
  .fokus-termine {
    margin-top: var(--space-1);
    font-size: 0.6rem;
  }
  .fokus-fuss {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-1);
    padding: 2px var(--space-2);
    font-size: 0.55rem;
  }
  .qr {
    width: 1rem;
    height: 1rem;
    background: repeating-linear-gradient(90deg, var(--screen-ink) 0 2px, transparent 2px 4px);
  }
  .folie {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--surface-subtle);
    color: var(--ink-secondary);
    font-size: 0.7rem;
  }
  .leiste {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border-top: 2px solid var(--screen-accent);
    font-size: 0.6rem;
  }
  .leiste--wichtig {
    border-top: 0;
    color: var(--screen-ground);
    font-weight: 700;
  }
  .band-text {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .leiste-uhr {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 1100px) {
    .zweispaltig {
      grid-template-columns: minmax(0, 1fr);
    }
    .vorschau {
      position: static;
      order: -1;
    }
  }
</style>
