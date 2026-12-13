<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  // Page editor (from 0.55.0): name, grid and zones on the left; on the right a large live
  // preview of the draft (landscape or portrait) that follows while you work. A click on a
  // zone in the preview opens its fields. Used for new pages and for saved ones.
  import { enhance } from '$app/forms';
  import LiveVorschau from '#lib/components/LiveVorschau.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import RasterBild from '#lib/components/RasterBild.svelte';
  import Format from '#lib/components/Format.svelte';
  import AusrichtungWahl from '#lib/components/AusrichtungWahl.svelte';
  import { QUER_OPTIONEN, SENKRECHT_OPTIONEN, VERTEILUNG_OPTIONEN } from '#lib/ausrichtung.ts';
  import { flaeche, type Flaeche } from '#lib/lage.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { onMount, tick, untrack, type Snippet } from 'svelte';

  interface Auswahl {
    id: string;
    name: string;
  }
  interface Daten {
    medien: (Auswahl & { bereich_id: string })[];
    produktionen: Auswahl[];
    spielstaetten: string[];
    sparten: string[];
    raster: { wert: string; text: string }[];
    rasterZonen: Record<string, readonly string[]>;
    rasterLagen: Record<string, Record<'quer' | 'hoch', Flaeche[]>>;
    zonenText: Record<string, string>;
    bausteine: { wert: string; text: string }[];
    vorschau: boolean;
  }
  interface Start {
    name: string;
    raster: string;
    dauer_s: string;
    zonen: Record<string, unknown>[];
  }

  let {
    daten,
    start,
    action,
    knopf,
    abbrechen,
    bereich: bereichStart,
    bereiche = [],
    feld = null,
    fehler = null,
    gespeichert = null,
    info,
    seitlich,
  }: {
    daten: Daten;
    start: Start;
    /** Form action, e.g. `?/speichern`. */
    action: string;
    /** Label of the main button. */
    knopf: string;
    /** Where „Abbrechen“/„Verwerfen“ leads. */
    abbrechen: { href: string; text: string };
    bereich: string;
    /** Choice of the area (new pages, more than one area). */
    bereiche?: Auswahl[];
    feld?: string | null;
    fehler?: string | null;
    /** Toast after a successful save. */
    gespeichert?: string | null;
    info?: Snippet;
    seitlich?: Snippet;
  } = $props();

  interface ZoneForm {
    art: 'medium' | 'text' | 'baustein' | 'fuss';
    medium: string;
    oberzeile: string;
    titel: string;
    text: string;
    hinweis: string;
    ausrichtung: string;
    senkrecht: string;
    baustein: string;
    produktion: string;
    spielstaette: string;
    sparte: string;
    kartenstatus: boolean;
    leer: string;
    woche: string;
    vorstellung: boolean;
    uhr: boolean;
    adresse: boolean;
    logo: boolean;
    verteilung: string;
  }
  const LEER: ZoneForm = {
    art: 'text',
    medium: '',
    oberzeile: '',
    titel: '',
    text: '',
    hinweis: '',
    ausrichtung: 'links',
    senkrecht: 'mitte',
    baustein: 'produktion',
    produktion: '',
    spielstaette: '',
    sparte: '',
    kartenstatus: true,
    leer: 'hinweis',
    woche: 'diese',
    vorstellung: false,
    uhr: true,
    adresse: false,
    logo: true,
    verteilung: 'verteilt',
  };
  const wort = (x: unknown) => (typeof x === 'string' ? x : '');
  function alsForm(z: Record<string, unknown> | undefined): ZoneForm {
    if (!z) return { ...LEER };
    const art =
      (['medium', 'text', 'baustein', 'fuss'] as const).find((a) => a === z.art) ?? 'text';
    return {
      ...LEER,
      art,
      medium: wort(z.medium),
      oberzeile: wort(z.oberzeile),
      titel: wort(z.titel),
      text: wort(z.text),
      hinweis: wort(z.hinweis),
      ausrichtung: wort(z.ausrichtung) || 'links',
      senkrecht: wort(z.senkrecht) || 'mitte',
      // stored strips without it stay as before (left); new ones are spread out
      verteilung: wort(z.verteilung) || (art === 'fuss' ? 'links' : 'verteilt'),
      baustein: wort(z.baustein) || 'produktion',
      produktion: wort(z.produktion),
      spielstaette: wort(z.spielstaette),
      sparte: wort(z.sparte),
      kartenstatus: z.kartenstatus !== false,
      leer: z.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
      woche: z.woche === 'naechste' ? 'naechste' : 'diese',
      vorstellung: z.vorstellung === true,
      uhr: art === 'fuss' ? z.uhr === true : true,
      adresse: z.adresse === true,
      logo: art === 'fuss' ? z.logo === true : true,
    };
  }

  const anfang = untrack(() => start);
  let name = $state(anfang.name);
  let dauer = $state(anfang.dauer_s);
  let raster = $state(anfang.raster);
  let bereich = $state(untrack(() => bereichStart));
  let zonen = $state<ZoneForm[]>(anfang.zonen.map((z) => alsForm(z)));
  const ids = $derived(daten.rasterZonen[raster] ?? ['haupt']);
  // Changing the grid keeps the contents of the zones by position; the foot gets its own.
  $effect(() => {
    const neu = ids.map((id, i) => {
      const alt = untrack(() => zonen[i]);
      if (id === 'fuss') return alt?.art === 'fuss' ? alt : { ...LEER, art: 'fuss' as const };
      return alt && alt.art !== 'fuss' ? alt : { ...LEER };
    });
    untrack(() => {
      if (neu.length !== zonen.length || neu.some((z, i) => z !== zonen[i])) zonen = neu;
      if (offen >= neu.length) offen = 0;
    });
  });

  // The zone with an error opens; else the first.
  const fehlerZone = untrack(() => (feld?.startsWith('zone') ? Number(feld.slice(4)) : Number.NaN));
  let offen = $state(Number.isInteger(fehlerZone) ? fehlerZone : 0);

  const stand = $derived(JSON.stringify({ name, dauer, raster, bereich, zonen }));
  let ausgang = $state(untrack(() => stand));
  const geaendert = $derived(stand !== ausgang);
  $effect(() => {
    if (gespeichert) {
      toast.show(gespeichert);
      untrack(() => (ausgang = stand));
    }
  });

  const medien = $derived(daten.medien.filter((m) => m.bereich_id === bereich));
  // The foot leaves out the next performance when another zone shows it (from 0.86.0).
  const doppelt = $derived.by(() => {
    const b = zonen.filter((z) => z.art === 'baustein').map((z) => z.baustein);
    const liste = b.find((x) => x === 'heute' || x === 'woche');
    if (liste) return `steht schon in „${bausteinText(liste)}“ und wird hier weggelassen`;
    if (b.some((x) => x === 'produktion' || x === 'premiere' || x === 'termine'))
      return 'wird weggelassen, wenn sie zur Produktion einer anderen Zone gehört';
    return null;
  });
  const produktionName = (id: string) => daten.produktionen.find((p) => p.id === id)?.name;
  const bausteinText = (b: string) => daten.bausteine.find((x) => x.wert === b)?.text ?? b;
  function zusammenfassung(z: ZoneForm): string {
    switch (z.art) {
      case 'medium':
        return medien.find((m) => m.id === z.medium)?.name ?? 'Kein Medium gewählt';
      case 'text':
        return z.titel.trim() ? `Text: ${z.titel.trim()}` : 'Text ohne Titel';
      case 'fuss': {
        const teile = [
          z.vorstellung && 'Nächste Vorstellung',
          z.uhr && 'Uhr',
          z.adresse && 'Adresse',
          z.logo && 'Logo',
        ].filter(Boolean);
        return teile.length ? teile.join(', ') : 'Nichts gewählt';
      }
      default: {
        const zusatz =
          z.baustein === 'produktion' || (z.baustein === 'termine' && z.produktion)
            ? produktionName(z.produktion)
            : z.baustein === 'woche'
              ? z.woche === 'naechste'
                ? 'nächste Woche'
                : 'diese Woche'
              : z.spielstaette || null;
        return [bausteinText(z.baustein), zusatz].filter(Boolean).join(' · ');
      }
    }
  }

  // Live preview of the draft: the form goes to the server half a second after a change;
  // what is incomplete keeps the last complete state in the preview.
  let formEl = $state<HTMLFormElement>();
  const entwurf = crypto.randomUUID();
  let ausrichtung = $state<'quer' | 'hoch'>('quer');
  let vorschauDa = $state(false);
  let vorschau = $state<
    | { art: 'warte' }
    | { art: 'live'; offen: string | null }
    | { art: 'alt'; text: string }
    | { art: 'aus' }
  >({ art: 'warte' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let laufend: AbortController | undefined;

  function meldung(feldName: string | undefined, text: string | undefined): string {
    const i = feldName?.startsWith('zone') ? Number(feldName.slice(4)) : Number.NaN;
    const wo = Number.isInteger(i)
      ? `In Zone ${i + 1} · ${daten.zonenText[ids[i] ?? ''] ?? ''}: `
      : '';
    return `${wo}${text ?? 'Eingabe prüfen.'}`;
  }

  async function senden() {
    if (!formEl || !daten.vorschau) return;
    laufend?.abort();
    const ac = new AbortController();
    laufend = ac;
    const fd = new FormData(formEl);
    fd.set('entwurf', entwurf);
    try {
      const r = await fetch('/inhalte/seiten/entwurf', {
        method: 'POST',
        body: fd,
        signal: ac.signal,
      });
      if (!r.ok) {
        vorschau = { art: 'aus' };
        return;
      }
      const a = (await r.json()) as {
        ok: boolean;
        feld?: string;
        fehler?: string;
        offen?: { feld: string; fehler: string } | null;
      };
      if (a.ok) {
        vorschau = { art: 'live', offen: a.offen ? meldung(a.offen.feld, a.offen.fehler) : null };
        vorschauDa = true;
      } else {
        vorschau = { art: 'alt', text: meldung(a.feld, a.fehler) };
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') vorschau = { art: 'aus' };
    }
  }
  $effect(() => {
    void stand;
    clearTimeout(timer);
    timer = setTimeout(() => void senden(), 500);
  });
  onMount(() => () => {
    clearTimeout(timer);
    laufend?.abort();
  });

  // Zone fields on the preview only where each is at least 24 px high (WCAG 2.5.8); on small
  // screens the zone headings in the form do the same.
  let buehnenBreite = $state(0);
  const lagen = $derived(
    buehnenBreite >= 400 ? (daten.rasterLagen[raster]?.[ausrichtung] ?? []) : [],
  );

  async function zoneOeffnen(i: number) {
    offen = i;
    await tick();
    const el = document.getElementById(`zone-${i}`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  }
</script>

<div class="editor">
  <section class="karte formular" aria-labelledby="inhalt-titel">
    <h2 id="inhalt-titel" class="vh">Inhalt der Seite</h2>
    {#if fehler && !feld?.startsWith('zone') && feld !== 'name' && feld !== 'dauer_s'}
      <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
    {/if}
    <form
      method="POST"
      {action}
      bind:this={formEl}
      use:enhance={() =>
        async ({ update }) =>
          update({ reset: false })}
      novalidate
      class="spalte"
    >
      <div class="sg-field" class:sg-field--error={feld === 'name'}>
        <label class="sg-field__label" for="name">Name</label>
        <input
          class="sg-field__input"
          id="name"
          name="name"
          maxlength="80"
          bind:value={name}
          aria-invalid={feld === 'name' ? 'true' : undefined}
          aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
        />
        {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">{fehler}</span>{/if}
      </div>

      {#if bereiche.length > 1}
        <div class="sg-field">
          <label class="sg-field__label" for="bereich">Bereich</label>
          <select class="sg-field__input" id="bereich" name="bereich" bind:value={bereich}>
            {#each bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          </select>
        </div>
      {:else}
        <input type="hidden" name="bereich" value={bereich} />
      {/if}

      <fieldset class="raster-wahl">
        <legend class="sg-field__label">Raster</legend>
        {#each daten.raster as r (r.wert)}
          <label class="karte-wahl">
            <input type="radio" name="raster" value={r.wert} bind:group={raster} />
            <span class="bild"><RasterBild raster={r.wert} /></span>
            <span>{r.text}</span>
          </label>
        {/each}
      </fieldset>

      <h2>Zonen</h2>
      {#each zonen as z, i (i)}
        {@const id = ids[i] ?? 'haupt'}
        {@const zfehler = feld === `zone${i}` ? fehler : null}
        <div
          class="zone"
          class:zone--offen={offen === i}
          class:zone--fehler={!!zfehler}
          id={`zone-${i}`}
          data-testid={`zone-${id}`}
        >
          <h3 class="zone__kopf">
            <button
              type="button"
              aria-expanded={offen === i}
              aria-controls={`zone-felder-${i}`}
              onclick={() => (offen = offen === i ? -1 : i)}
            >
              <span class="nr" aria-hidden="true">{i + 1}</span>
              <span class="titel">{daten.zonenText[id]}</span>
              <span class="sg-meta zusammen">{zusammenfassung(z)}</span>
            </button>
          </h3>
          {#if zfehler}
            <p class="zfehler" id={`fehler-zone${i}`} role="alert">{zfehler}</p>
          {/if}
          <!-- hidden, not removed: closed zones still send their fields -->
          <fieldset class="felder" id={`zone-felder-${i}`} hidden={offen !== i}>
            <legend class="vh">{daten.zonenText[id]}</legend>
            {#if id === 'fuss'}
              <input type="hidden" name={`z${i}_art`} value="fuss" />
              <div class="haken-reihe" role="group" aria-label="Inhalte der Fußleiste">
                <label class="haken">
                  <input
                    type="checkbox"
                    name={`z${i}_vorstellung`}
                    value="ja"
                    bind:checked={z.vorstellung}
                  />
                  Nächste Vorstellung
                </label>
                <label class="haken">
                  <input type="checkbox" name={`z${i}_uhr`} value="ja" bind:checked={z.uhr} /> Uhr und
                  Datum
                </label>
                <label class="haken">
                  <input
                    type="checkbox"
                    name={`z${i}_adresse`}
                    value="ja"
                    bind:checked={z.adresse}
                  />
                  Adresse mit QR-Code
                </label>
                <label class="haken">
                  <input type="checkbox" name={`z${i}_logo`} value="ja" bind:checked={z.logo} />
                  Logo
                </label>
              </div>
              {#if z.vorstellung && doppelt}
                <p class="sg-meta" id={`fuss-doppelt${i}`}>
                  Die nächste Vorstellung {doppelt}.
                </p>
              {/if}
              <AusrichtungWahl
                name={`z${i}_verteilung`}
                legende="Anordnung"
                optionen={VERTEILUNG_OPTIONEN}
                bind:wert={z.verteilung}
                hinweis="„Verteilt“ setzt Logo, Uhr und Adresse an den linken Rand, in die Mitte und an den rechten Rand."
              />
            {:else}
              <div
                class="haken-reihe"
                role="radiogroup"
                aria-label={`Inhalt: ${daten.zonenText[id]}`}
              >
                <label class="haken">
                  <input type="radio" name={`z${i}_art`} value="medium" bind:group={z.art} /> Medium
                </label>
                <label class="haken">
                  <input type="radio" name={`z${i}_art`} value="text" bind:group={z.art} /> Text
                </label>
                <label class="haken">
                  <input type="radio" name={`z${i}_art`} value="baustein" bind:group={z.art} /> Baustein
                </label>
              </div>
              {#if z.art === 'medium'}
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_medium`}>Medium</label>
                  <select
                    class="sg-field__input"
                    id={`z${i}_medium`}
                    name={`z${i}_medium`}
                    bind:value={z.medium}
                  >
                    <option value="">Bitte wählen</option>
                    {#each medien as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
                  </select>
                  {#if medien.length === 0}
                    <span class="sg-field__hint">
                      In diesem Bereich gibt es noch keine fertigen Medien.
                      <a href="/inhalte/medien">Medien hochladen</a>
                    </span>
                  {/if}
                </div>
              {:else if z.art === 'text'}
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_oberzeile`}>
                    Oberzeile (optional)
                  </label>
                  <input
                    class="sg-field__input"
                    id={`z${i}_oberzeile`}
                    name={`z${i}_oberzeile`}
                    maxlength="60"
                    bind:value={z.oberzeile}
                  />
                </div>
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_titel`}>Titel</label>
                  <input
                    class="sg-field__input"
                    id={`z${i}_titel`}
                    name={`z${i}_titel`}
                    maxlength="120"
                    bind:value={z.titel}
                    aria-describedby={`hilfe-titel${i}`}
                  />
                  <span class="sg-field__hint" id={`hilfe-titel${i}`}>
                    Lange Titel werden kleiner, nie abgeschnitten.
                  </span>
                </div>
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_text`}>Text (optional)</label>
                  <textarea
                    class="sg-field__input"
                    id={`z${i}_text`}
                    name={`z${i}_text`}
                    maxlength="400"
                    rows="3"
                    bind:value={z.text}
                    aria-describedby={`zeichen${i}`}></textarea>
                  <span class="sg-field__hint" id={`zeichen${i}`}>
                    {z.text.length} von 400 Zeichen
                  </span>
                </div>
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_hinweis`}>
                    Hinweiszeile (optional)
                  </label>
                  <input
                    class="sg-field__input"
                    id={`z${i}_hinweis`}
                    name={`z${i}_hinweis`}
                    maxlength="120"
                    bind:value={z.hinweis}
                  />
                </div>
                <div class="zwei">
                  <AusrichtungWahl
                    name={`z${i}_ausrichtung`}
                    legende="Ausrichtung"
                    optionen={QUER_OPTIONEN}
                    bind:wert={z.ausrichtung}
                  />
                  <AusrichtungWahl
                    name={`z${i}_senkrecht`}
                    legende="Senkrecht"
                    optionen={SENKRECHT_OPTIONEN}
                    bind:wert={z.senkrecht}
                  />
                </div>
              {:else}
                <div class="zwei">
                  <div class="sg-field">
                    <label class="sg-field__label" for={`z${i}_baustein`}>Baustein</label>
                    <select
                      class="sg-field__input"
                      id={`z${i}_baustein`}
                      name={`z${i}_baustein`}
                      bind:value={z.baustein}
                    >
                      {#each daten.bausteine as b (b.wert)}<option value={b.wert}>
                          {b.text}
                        </option>{/each}
                    </select>
                  </div>
                  {#if z.baustein === 'produktion' || z.baustein === 'termine'}
                    <div class="sg-field">
                      <label class="sg-field__label" for={`z${i}_produktion`}>
                        Produktion{z.baustein === 'termine' ? ' (optional)' : ''}
                      </label>
                      <select
                        class="sg-field__input"
                        id={`z${i}_produktion`}
                        name={`z${i}_produktion`}
                        bind:value={z.produktion}
                        aria-invalid={zfehler && z.baustein === 'produktion' && !z.produktion
                          ? 'true'
                          : undefined}
                        aria-describedby={zfehler ? `fehler-zone${i}` : undefined}
                      >
                        <option value="">
                          {z.baustein === 'termine' ? 'Alle' : 'Bitte wählen'}
                        </option>
                        {#each daten.produktionen as p (p.id)}<option value={p.id}>
                            {p.name}
                          </option>{/each}
                      </select>
                    </div>
                  {/if}
                  {#if z.baustein === 'termine' || z.baustein === 'heute'}
                    <div class="sg-field">
                      <label class="sg-field__label" for={`z${i}_spielstaette`}>Spielstätte</label>
                      <select
                        class="sg-field__input"
                        id={`z${i}_spielstaette`}
                        name={`z${i}_spielstaette`}
                        bind:value={z.spielstaette}
                      >
                        <option value="">Alle</option>
                        {#each daten.spielstaetten as s (s)}<option value={s}>{s}</option>{/each}
                      </select>
                    </div>
                  {/if}
                  {#if z.baustein === 'termine' || z.baustein === 'premiere'}
                    <div class="sg-field">
                      <label class="sg-field__label" for={`z${i}_sparte`}>Sparte</label>
                      <select
                        class="sg-field__input"
                        id={`z${i}_sparte`}
                        name={`z${i}_sparte`}
                        bind:value={z.sparte}
                      >
                        <option value="">Alle</option>
                        {#each daten.sparten as s (s)}<option value={s}>{s}</option>{/each}
                      </select>
                    </div>
                  {/if}
                  {#if z.baustein === 'woche'}
                    <div class="sg-field">
                      <label class="sg-field__label" for={`z${i}_woche`}>Woche</label>
                      <select
                        class="sg-field__input"
                        id={`z${i}_woche`}
                        name={`z${i}_woche`}
                        bind:value={z.woche}
                      >
                        <option value="diese">Diese Woche (ab heute)</option>
                        <option value="naechste">Nächste Woche</option>
                      </select>
                    </div>
                  {/if}
                </div>
                {#if z.baustein === 'termine'}
                  <label class="haken">
                    <input
                      type="checkbox"
                      name={`z${i}_kartenstatus`}
                      value="ja"
                      bind:checked={z.kartenstatus}
                    />
                    Kartenstatus zeigen („Restkarten“, „ausverkauft“)
                  </label>
                {/if}
                {#if z.baustein === 'heute'}
                  <fieldset class="haken-reihe innen">
                    <legend class="sg-field__label">Heute nichts mehr</legend>
                    <label class="haken">
                      <input type="radio" name={`z${i}_leer`} value="hinweis" bind:group={z.leer} />
                      Hinweis zeigen
                    </label>
                    <label class="haken">
                      <input
                        type="radio"
                        name={`z${i}_leer`}
                        value="ueberspringen"
                        bind:group={z.leer}
                      /> Seite überspringen
                    </label>
                  </fieldset>
                {/if}
                {#if z.baustein === 'premiere'}
                  <p class="sg-meta">
                    Zeigt automatisch die nächste Premiere und zählt die Tage bis dahin.
                  </p>
                {/if}
              {/if}
            {/if}
          </fieldset>
        </div>
      {/each}

      <div class="sg-field dauer" class:sg-field--error={feld === 'dauer_s'}>
        <label class="sg-field__label" for="dauer_s">Dauer in Sekunden</label>
        <input
          class="sg-field__input"
          id="dauer_s"
          name="dauer_s"
          type="number"
          min="3"
          max="600"
          bind:value={dauer}
          aria-invalid={feld === 'dauer_s' ? 'true' : undefined}
          aria-describedby={feld === 'dauer_s' ? 'fehler-dauer' : 'hilfe-dauer'}
        />
        {#if feld === 'dauer_s'}<span class="sg-field__hint" id="fehler-dauer">
            {fehler}
          </span>{:else}
          <span class="sg-field__hint" id="hilfe-dauer">
            Mit einem Video in einer Zone: so lang wie das Video.
          </span>{/if}
      </div>

      {@render info?.()}
      <div class="aktionen">
        <span class="sg-meta" data-testid="editor-stand">
          {geaendert ? 'Ungespeicherte Änderungen' : 'Alles gespeichert'}
        </span>
        <div class="knoepfe">
          <a data-verwerfen class="sg-btn sg-btn--secondary" href={abbrechen.href}>
            <Icon fuer={abbrechen.text} />{abbrechen.text}
          </a>
          <button class="sg-btn sg-btn--primary"><Icon fuer={knopf} /> {knopf}</button>
        </div>
      </div>
    </form>
  </section>

  <div class="seitlich">
    <section class="karte vorschau" aria-labelledby="vorschau-titel">
      <div class="vorschau__kopf">
        <h2 id="vorschau-titel">Vorschau</h2>
        <fieldset class="seg">
          <legend class="vh">Ausrichtung der Vorschau</legend>
          <label>
            <input type="radio" value="quer" bind:group={ausrichtung} /><Format
              art="quer"
              variante="wort"
            />
          </label>
          <label>
            <input type="radio" value="hoch" bind:group={ausrichtung} /><Format
              art="hoch"
              variante="wort"
            />
          </label>
        </fieldset>
        <span class="stand sg-meta" data-testid="vorschau-stand">
          {#if vorschau.art === 'live'}
            <span class="punkt punkt--ok" aria-hidden="true"></span>Live · zeigt deinen Entwurf
          {:else if vorschau.art === 'alt' && vorschauDa}
            <span class="punkt punkt--warn" aria-hidden="true"></span>Letzter vollständiger Stand
          {:else if vorschau.art === 'aus'}
            <span class="punkt punkt--warn" aria-hidden="true"></span>Gerade nicht erreichbar
          {/if}
        </span>
      </div>
      {#if !daten.vorschau}
        <p class="sg-meta">Die Vorschau ist auf diesem Server nicht eingerichtet.</p>
      {:else if !vorschauDa}
        <div class={`leer leer--${ausrichtung}`}>
          <p>
            {vorschau.art === 'alt'
              ? vorschau.text
              : 'Fülle die Zonen – dann erscheint hier die Vorschau.'}
          </p>
        </div>
      {:else}
        <div class={`buehne buehne--${ausrichtung}`} bind:clientWidth={buehnenBreite}>
          <Geraet>
            <LiveVorschau
              id={entwurf}
              {ausrichtung}
              name={ausrichtung === 'quer' ? 'Entwurf, quer' : 'Entwurf, hoch'}
              quelle="entwurf"
            />
          </Geraet>
          {#each lagen as l, i (`${raster}-${ausrichtung}-${i}`)}
            <button
              type="button"
              class="zonenfeld"
              class:zonenfeld--offen={offen === i}
              use:flaeche={l}
              onclick={() => void zoneOeffnen(i)}
              aria-label={`Zone ${i + 1}: ${daten.zonenText[ids[i] ?? ''] ?? ''} bearbeiten`}
            >
              {#if offen === i}<span class="marke" aria-hidden="true">
                  {daten.zonenText[ids[i] ?? '']}
                </span>{/if}
            </button>
          {/each}
        </div>
        {#if vorschau.art === 'alt'}
          <div class="sg-notice sg-notice--warn hinweis" role="status">
            <span>Die Vorschau zeigt den letzten vollständigen Stand. {vorschau.text}</span>
          </div>
        {:else if vorschau.art === 'live' && vorschau.offen}
          <div class="sg-notice sg-notice--info hinweis" role="status">
            <span>Noch offen – {vorschau.offen}</span>
          </div>
        {:else}
          <p class="sg-meta hinweis">
            {lagen.length > 0 ? 'Klicke eine Zone an, um sie zu bearbeiten.' : ''}{ausrichtung ===
            'hoch'
              ? ' Im Hochformat stehen die Zonen untereinander.'
              : ''}
          </p>
        {/if}
      {/if}
    </section>
    {@render seitlich?.()}
  </div>
</div>

<style>
  .editor {
    display: grid;
    gap: var(--space-4);
    align-items: start;
  }
  .seitlich {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    order: -1;
  }
  @media (min-width: 70rem) {
    .editor {
      grid-template-columns: minmax(0, 34rem) minmax(0, 1fr);
    }
    .seitlich {
      order: 0;
      position: sticky;
      top: var(--space-4);
    }
  }
  .karte {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    padding: var(--space-5);
    min-width: 0;
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  .spalte {
    display: grid;
    gap: var(--space-3);
  }
  .formular > .sg-notice {
    margin-bottom: var(--space-3);
  }
  .raster-wahl {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .raster-wahl legend {
    margin-bottom: var(--space-2);
  }
  .karte-wahl {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    padding: var(--space-1) var(--space-3) var(--space-1) var(--space-1);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-md);
    font-weight: 600;
    font-size: var(--type-meta-size);
    cursor: pointer;
  }
  .karte-wahl .bild {
    width: 3.25rem;
  }
  .karte-wahl:has(input:checked) {
    border-color: var(--accent);
    background: var(--surface-selected);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .karte-wahl input,
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  /* the whole card is the radio button */
  .karte-wahl,
  .seg label {
    position: relative;
  }
  .karte-wahl input,
  .seg input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .karte-wahl:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .zone {
    border: 1px solid var(--line-control);
    border-radius: var(--radius-lg);
  }
  .zone--offen {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .zone--fehler {
    border-color: var(--danger);
  }
  .zone__kopf {
    margin: 0;
    font: inherit;
  }
  .zone__kopf button {
    all: unset;
    box-sizing: border-box;
    width: 100%;
    min-height: var(--size-touch);
    padding: var(--space-3) var(--space-4);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    cursor: pointer;
    border-radius: var(--radius-lg);
  }
  .zone__kopf button:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .nr {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 50%;
    background: var(--surface-subtle);
    font-size: var(--type-meta-size);
    font-weight: 700;
  }
  .zone--offen .nr {
    background: var(--accent);
    color: var(--ink-inverse);
  }
  .titel {
    font-weight: 700;
  }
  .zusammen {
    margin-left: auto;
    text-align: right;
  }
  .zfehler {
    margin: 0 var(--space-4) var(--space-2);
    color: var(--danger-ink);
    font-weight: 600;
  }
  .felder {
    border: 0;
    margin: 0;
    padding: 0 var(--space-4) var(--space-4);
    display: grid;
    gap: var(--space-3);
  }
  .felder[hidden] {
    display: none;
  }
  .zwei {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-3);
  }
  .haken-reihe {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
  }
  .haken-reihe.innen {
    border: 0;
    margin: 0;
    padding: 0;
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .dauer {
    max-width: 14rem;
  }
  .aktionen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    justify-content: space-between;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .vorschau__kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-3);
  }
  .vorschau__kopf h2 {
    margin: 0;
  }
  .seg {
    border: 1px solid var(--line-control);
    border-radius: 999px;
    margin: 0;
    padding: 0;
    display: inline-flex;
    overflow: hidden;
  }
  .seg label {
    display: flex;
    align-items: center;
    min-height: var(--size-touch);
    padding: 0 var(--space-4);
    font-weight: 600;
    cursor: pointer;
  }
  .seg label:has(input:checked) {
    background: var(--ink);
    color: var(--surface-card);
  }
  .seg label:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: -3px;
  }
  .stand {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .punkt {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
  }
  .punkt--ok {
    background: var(--success);
  }
  .punkt--warn {
    background: var(--warning);
  }
  .buehne,
  .leer {
    position: relative;
    margin: var(--space-2) auto;
  }
  .buehne--hoch,
  .leer--hoch {
    /* portrait: as tall as the window allows */
    width: min(100%, calc((100vh - 14rem) * 9 / 16));
  }
  .leer {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 16 / 9;
    border: 2px dashed var(--line-control);
    border-radius: var(--radius-md);
    padding: var(--space-4);
    text-align: center;
  }
  .leer--hoch {
    aspect-ratio: 9 / 16;
  }
  .zonenfeld {
    all: unset;
    position: absolute;
    box-sizing: border-box;
    cursor: pointer;
    border-radius: 2px;
  }
  .zonenfeld:hover {
    outline: 2px dashed var(--surface-card);
    outline-offset: -6px;
  }
  .zonenfeld--offen {
    outline: 3px solid var(--accent);
    outline-offset: -3px;
  }
  .zonenfeld:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: -3px;
    box-shadow: inset 0 0 0 6px var(--surface-card);
  }
  .marke {
    position: absolute;
    top: var(--space-2);
    left: var(--space-2);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--type-meta-size);
    font-weight: 600;
    padding: 2px var(--space-2);
    border-radius: 999px;
  }
  .hinweis {
    margin: var(--space-3) 0 0;
  }
</style>
