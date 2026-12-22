<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import { formatAus } from '#lib/bildformat.ts';
  import Icon from '#lib/components/Icon.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { schutz } from '#lib/verlassen.svelte.ts';
  import { kartenLinks, zeilenLinks } from '#lib/zeilen.ts';
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { invalidateAll, afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { onDestroy } from 'svelte';
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import { ART_KLASSE, ART_TEXT, datumText, dauerText, nameAusDatei } from '#lib/inhalte-text.ts';
  import {
    ANNAHME,
    VIDEO_HINWEIS,
    bildHinweise,
    dateiFehler,
    groesseText,
    PRUEFSUMME_MAX,
    pruefsumme,
    videoHinweis,
    formatVon,
    type Hinweis,
  } from '#lib/hochladen.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  // Overview: search, filters, sorting and paging live in the address.
  const FILTER = [
    ['alle', 'Alle'],
    ['bilder', 'Bilder'],
    ['videos', 'Videos'],
    ['unbenutzt', 'Unbenutzt'],
    ['pruefen', 'In Arbeit / Fehler'],
  ] as const;
  const SORTIERUNG = [
    ['neu', 'Neueste zuerst'],
    ['name', 'Name A–Z'],
    ['groesse', 'Größte zuerst'],
    ['verwendet', 'Meist verwendet'],
  ] as const;
  const ANSICHTEN = [
    ['raster', 'Raster'],
    ['liste', 'Liste'],
  ] as const;
  // open while nothing is there yet or files are chosen (behind a button)
  let hochladenOffen = $state(false);
  $effect(() => {
    if (data.gesamt === 0 || liste.length > 0) hochladenOffen = true;
  });
  const zahl = (n: number) => n.toLocaleString('de-DE');
  function link(neu: Record<string, string | null>): string {
    const p = new SvelteURLSearchParams(page.url.searchParams.toString());
    for (const [k, v] of Object.entries(neu)) {
      if (v === null || v === '') p.delete(k);
      else p.set(k, v);
    }
    const q = p.toString();
    return q ? `?${q}` : page.url.pathname;
  }
  let suchTakt: ReturnType<typeof setTimeout> | undefined;
  function suchen(e: Event) {
    const wert = (e.currentTarget as HTMLInputElement).value;
    clearTimeout(suchTakt);
    suchTakt = setTimeout(() => {
      void goto(link({ q: wert, anzahl: null }), { reset: false, replace: true });
    }, 300);
  }
  function sortieren(e: Event) {
    void goto(link({ sort: (e.currentTarget as HTMLSelectElement).value }), { reset: false });
  }
  let auswahl = $state<string[]>([]);
  const umschalten = (id: string) => {
    auswahl = auswahl.includes(id) ? auswahl.filter((x) => x !== id) : [...auswahl, id];
  };
  const unbenutztGewaehlt = $derived(
    data.medien.filter((m) => auswahl.includes(m.id) && m.verwendet === 0).length,
  );
  function sammelErgebnis(result: { type: string; data?: Record<string, unknown> }) {
    if (result.type === 'success') {
      const d = result.data as { toast?: string; bleiben?: string[] } | undefined;
      if (d?.toast) toast.show(d.toast);
      auswahl = d?.bleiben ?? [];
    } else if (result.type === 'failure') {
      const d = result.data as { fehler?: string } | undefined;
      if (d?.fehler) toast.show(d.fehler);
    }
  }
  const sammelFertig =
    () =>
    async ({
      result,
      update,
    }: {
      result: { type: string; data?: Record<string, unknown> };
      update: () => Promise<void>;
    }) => {
      sammelErgebnis(result);
      await update();
    };
  function nutzung(m: PageData['medien'][number]): { text: string; ton: string } {
    if (m.status === 'fehler') return { text: 'Fehler beim Umrechnen', ton: 'fehler' };
    if (m.status === 'neu' || m.status === 'in_arbeit')
      return { text: 'Wird umgerechnet …', ton: 'arbeit' };
    if (m.nutzbar_bis && m.nutzbar_bis < heute)
      return { text: 'Nutzbar-Datum vorbei', ton: 'fehler' };
    if (m.verwendet === 0) return { text: 'Unbenutzt', ton: 'leer' };
    return {
      text: `${m.verwendet} ${m.verwendet === 1 ? 'Verwendung' : 'Verwendungen'}`,
      ton: 'gut',
    };
  }
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const pixelText = (m: PageData['medien'][number]) =>
    m.breite && m.hoehe ? `${m.breite} × ${m.hoehe}` : '';

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Medium gelöscht.');
  });

  interface Eintrag {
    id: number;
    datei: File;
    name: string;
    status: 'wartet' | 'laeuft' | 'fertig' | 'fehler' | 'doppelt';
    fortschritt: number;
    fehler: string | null;
    hinweise: Hinweis[];
    format: 'quer' | 'hoch' | null;
    leer: boolean;
    /** Object URL for the preview; released on removal. */
    vorschau: string | null;
    sha: string | null;
    /** Medium of the area with the same file. */
    vorhanden: { id: string; name: string } | null;
  }

  let liste: Eintrag[] = $state([]);
  let bereich = $state('');
  let zieht = $state(false);
  let laeuft = $state(false);
  let fehlerAllgemein: string | null = $state(null);
  let anfrage: XMLHttpRequest | null = null;
  let naechsteId = 1;
  let eingabe: HTMLInputElement | undefined = $state();

  $effect(() => {
    if (!bereich && data.bereiche[0]) bereich = data.bereiche[0].id;
  });

  const offen = $derived(liste.filter((e) => e.status === 'wartet'));
  // Leaving asks while files are chosen or uploading (0.56.0).
  $effect(() =>
    schutz.hinzufuegen(() => {
      const fertig = liste.filter((e) => e.status === 'fertig').length;
      if (laeuft)
        return `Upload läuft noch (${fertig} von ${liste.length}). Beim Verlassen bricht er ab.`;
      return offen.length > 0
        ? `${offen.length === 1 ? '1 Datei ist' : `${offen.length} Dateien sind`} ausgewählt, aber noch nicht hochgeladen.`
        : null;
    }),
  );
  const doppelte = $derived(liste.filter((e) => e.status === 'doppelt').length);
  const fehlerhafte = $derived(liste.filter((e) => e.status === 'fehler').length);
  const knopf = $derived(offen.length > 1 ? `${offen.length} Dateien hochladen` : 'Hochladen');

  async function hinzufuegen(dateien: Iterable<File>) {
    fehlerAllgemein = null;
    for (const datei of dateien) {
      const e: Eintrag = {
        id: naechsteId++,
        datei,
        name: nameAusDatei(datei.name),
        status: 'wartet',
        fortschritt: 0,
        fehler: dateiFehler(datei, data.grenzen),
        hinweise: datei.type.startsWith('video/') ? [VIDEO_HINWEIS] : [],
        format: null,
        leer: false,
        vorschau: null,
        sha: null,
        vorhanden: null,
      };
      if (e.fehler) e.status = 'fehler';
      else e.vorschau = URL.createObjectURL(datei);
      liste.push(e);
      if (e.fehler) continue;
      if (datei.type.startsWith('image/')) void bildPruefen(e.id, datei);
      if (datei.size <= PRUEFSUMME_MAX) void doppeltPruefen(e.id, datei);
    }
    if (eingabe) eingabe.value = '';
  }

  /** Already a medium of the area? Hash in the browser, ask the server (spec 7.1). */
  async function doppeltPruefen(id: number, datei?: File) {
    const e = liste.find((x) => x.id === id);
    if (!e || !bereich) return;
    try {
      if (!e.sha && datei) e.sha = await pruefsumme(await datei.arrayBuffer());
      if (!e.sha) return;
      const q = new URLSearchParams({ bereich, sha256: e.sha });
      const r = await fetch(`/inhalte/medien/vorhanden?${q}`);
      if (!r.ok) return;
      const { vorhanden } = (await r.json()) as { vorhanden: Eintrag['vorhanden'] };
      const jetzt = liste.find((x) => x.id === id);
      if (!jetzt || (jetzt.status !== 'wartet' && jetzt.status !== 'doppelt')) return;
      jetzt.vorhanden = vorhanden;
      jetzt.status = vorhanden ? 'doppelt' : 'wartet';
    } catch {
      // the server checks again when uploading
    }
  }

  // Another area: duplicates are per area, check again.
  let letzterBereich = '';
  $effect(() => {
    if (bereich === letzterBereich) return;
    const vorher = letzterBereich;
    letzterBereich = bereich;
    if (!vorher) return;
    for (const e of liste) {
      if (e.sha && (e.status === 'wartet' || e.status === 'doppelt')) void doppeltPruefen(e.id);
    }
  });

  /** First frame shows the video; its size tells the format. */
  function videoGeladen(id: number, ev: Event) {
    const v = ev.currentTarget as HTMLVideoElement;
    const e = liste.find((x) => x.id === id);
    if (e && v.videoWidth > 0) {
      e.hinweise = [videoHinweis(v.videoWidth, v.videoHeight)];
      e.format = formatVon(v.videoWidth, v.videoHeight);
    }
  }

  function freigeben(e: Eintrag) {
    if (e.vorschau) URL.revokeObjectURL(e.vorschau);
  }

  /** Size of the image as displayed (EXIF orientation applied by the browser). */
  async function bildPruefen(id: number, datei: File) {
    try {
      const bild = await createImageBitmap(datei);
      const hinweise = bildHinweise(bild.width, bild.height);
      const format = formatVon(bild.width, bild.height);
      bild.close();
      const e = liste.find((x) => x.id === id);
      if (e) {
        e.hinweise = hinweise;
        e.format = format;
      }
    } catch {
      // not readable here; the server says what is wrong
    }
  }

  function entfernen(id: number) {
    const e = liste.find((x) => x.id === id);
    if (e) freigeben(e);
    liste = liste.filter((x) => x.id !== id);
  }

  function gewaehlt(ev: Event) {
    const f = (ev.currentTarget as HTMLInputElement).files;
    if (f) void hinzufuegen([...f]);
  }

  function fallen(ev: DragEvent) {
    ev.preventDefault();
    zieht = false;
    if (laeuft) return;
    const f = ev.dataTransfer?.files;
    if (f && f.length > 0) void hinzufuegen([...f]);
  }

  function senden(e: Eintrag): Promise<void> {
    return new Promise((fertig) => {
      const xhr = new XMLHttpRequest();
      anfrage = xhr;
      const query = new URLSearchParams({ bereich, name: e.name.trim() });
      xhr.open('POST', `/inhalte/medien/hochladen?${query}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) e.fortschritt = Math.round((ev.loaded / ev.total) * 100);
      };
      xhr.onload = () => {
        if (xhr.status === 201) {
          e.status = 'fertig';
        } else if (xhr.status === 409) {
          try {
            e.vorhanden = (
              JSON.parse(xhr.responseText) as { vorhanden: Eintrag['vorhanden'] }
            ).vorhanden;
          } catch {
            e.vorhanden = null;
          }
          e.status = e.vorhanden ? 'doppelt' : 'fehler';
          if (!e.vorhanden) e.fehler = 'Diese Datei gibt es in diesem Bereich schon.';
        } else {
          let meldung = 'Hochladen fehlgeschlagen. Versuche es noch einmal.';
          try {
            meldung = (JSON.parse(xhr.responseText) as { fehler?: string }).fehler ?? meldung;
          } catch {
            if (xhr.status === 413) meldung = 'Die Datei ist zu groß.';
          }
          e.status = 'fehler';
          e.fehler = meldung;
        }
        fertig();
      };
      xhr.onerror = () => {
        e.status = 'fehler';
        e.fehler = 'Keine Verbindung zum Server. Versuche es noch einmal.';
        fertig();
      };
      xhr.onabort = () => {
        e.status = 'wartet';
        e.fortschritt = 0;
        fertig();
      };
      e.status = 'laeuft';
      e.fortschritt = 0;
      xhr.send(e.datei);
    });
  }

  async function hochladen(ev: SubmitEvent) {
    ev.preventDefault();
    fehlerAllgemein = null;
    if (offen.length === 0) {
      fehlerAllgemein = 'Wähle mindestens eine Datei aus.';
      eingabe?.focus();
      return;
    }
    for (const e of offen) e.leer = !e.name.trim();
    const ohneName = offen.find((e) => e.leer);
    if (ohneName) {
      document.getElementById(`name-${ohneName.id}`)?.focus();
      return;
    }
    laeuft = true;
    let gut = 0;
    for (const e of liste.filter((x) => x.status === 'wartet')) {
      if (!laeuft) break;
      await senden(e);
      if (e.status === 'fertig') gut += 1;
    }
    laeuft = false;
    anfrage = null;
    for (const e of liste) if (e.status === 'fertig') freigeben(e);
    liste = liste.filter((e) => e.status !== 'fertig');
    if (gut > 0) {
      toast.show(
        gut === 1
          ? 'Hochgeladen. Die Datei wird jetzt umgerechnet.'
          : `${gut} Dateien hochgeladen. Sie werden jetzt umgerechnet.`,
      );
      await invalidateAll();
    }
  }

  function abbrechen() {
    laeuft = false;
    anfrage?.abort();
  }

  // Leaving the page would cancel the upload: ask first.
  function verlassen(ev: BeforeUnloadEvent) {
    if (laeuft) ev.preventDefault();
  }

  // While media are being converted, refresh the list every few seconds.
  const inArbeit = $derived(
    data.medien.some((m) => m.status === 'neu' || m.status === 'in_arbeit'),
  );
  let takt: ReturnType<typeof setInterval> | undefined;
  $effect(() => {
    clearInterval(takt);
    if (inArbeit) {
      takt = setInterval(() => {
        if (document.visibilityState === 'visible') void invalidateAll();
      }, 3000);
    }
    return () => clearInterval(takt);
  });
  onDestroy(() => anfrage?.abort());
</script>

<svelte:window onbeforeunload={verlassen} />

<svelte:head>
  <title>Medien – Inhalte – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Medien</h1>
    <Hilfe thema="medien.hochladen" name="Medien" />
  </div>
  <span class="sg-meta">
    {data.gesamt === 1 ? '1 Medium' : `${zahl(data.gesamt)} Medien`} · {groesseText(data.bytes)}
  </span>
  {#if data.bereiche.length > 0 && data.eingerichtet}
    <div class="sg-titel-knoepfe">
      <button
        type="button"
        class="sg-btn sg-btn--primary"
        aria-expanded={hochladenOffen}
        aria-controls="hochladen"
        onclick={() => (hochladenOffen = !hochladenOffen)}
      >
        <Icon fuer="Hochladen" />Dateien hochladen
      </button>
    </div>
  {/if}
</div>
<p class="einleitung">
  Bilder und Videos für Playlists, Seiten und Kampagnen. Bilder werden quer und hoch zugeschnitten,
  Videos ohne Ton umgerechnet.
</p>

{#if data.bereiche.length === 0}
  <div class="sg-notice sg-notice--info abstand">
    <span>Im gewählten Bereich darfst du keine Inhalte bearbeiten.</span>
  </div>
{:else if !data.eingerichtet}
  <div class="sg-notice sg-notice--warn abstand">
    <span>Die Medienablage ist noch nicht eingerichtet. Wende dich an die IT.</span>
  </div>
{:else}
  <section class="karte" id="hochladen" aria-labelledby="hochladen-titel" hidden={!hochladenOffen}>
    <h2 id="hochladen-titel">Hochladen</h2>
    <form onsubmit={hochladen} novalidate>
      <div
        class="ablage"
        class:zieht
        role="group"
        aria-labelledby="ablage-text"
        ondragenter={(ev) => {
          ev.preventDefault();
          if (!laeuft) zieht = true;
        }}
        ondragover={(ev) => ev.preventDefault()}
        ondragleave={(ev) => {
          if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node | null))
            zieht = false;
        }}
        ondrop={fallen}
      >
        <svg class="ablage-symbol" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5" />
          <path d="M12 12v9M9 15l3-3 3 3" />
        </svg>
        <p class="ablage-titel" id="ablage-text">Dateien hierher ziehen</p>
        <p class="sg-meta" id="datei-hinweis">
          JPEG, PNG oder WebP bis {data.grenzen.bildMb} MB, MP4, MOV oder WebM bis
          {data.grenzen.videoMb.toLocaleString('de-DE')} MB – mehrere auf einmal
        </p>
        <input
          class="vh datei-feld"
          id="datei"
          type="file"
          multiple
          accept={ANNAHME}
          bind:this={eingabe}
          onchange={gewaehlt}
          aria-describedby="datei-hinweis"
          disabled={laeuft}
        />
        <label class="sg-btn sg-btn--secondary datei-knopf" for="datei">Dateien auswählen</label>
      </div>

      {#if liste.length > 0}
        <ul class="warteschlange" aria-label="Ausgewählte Dateien">
          {#each liste as e (e.id)}
            <li class:fehlerhaft={e.status === 'fehler'} class:doppelt={e.status === 'doppelt'}>
              <div class="miniatur" aria-hidden="true">
                {#if e.vorschau && e.datei.type.startsWith('video/')}
                  <video
                    src={e.vorschau}
                    muted
                    preload="metadata"
                    onloadedmetadata={(ev) => videoGeladen(e.id, ev)}
                  ></video>
                {:else if e.vorschau}
                  <img src={e.vorschau} alt="" />
                {:else}
                  <span class="miniatur-zeichen">!</span>
                {/if}
                {#if e.format}<span class="format">{e.format}</span>{/if}
              </div>
              <div class="hauptteil">
                {#if e.status === 'wartet' || e.status === 'laeuft' || e.status === 'fertig'}
                  <div class="sg-field" class:sg-field--error={e.leer}>
                    <label class="sg-field__label name-label" for={`name-${e.id}`}>
                      Name für „{e.datei.name}“
                    </label>
                    <input
                      class="sg-field__input"
                      id={`name-${e.id}`}
                      maxlength="120"
                      bind:value={e.name}
                      oninput={() => (e.leer = false)}
                      aria-invalid={e.leer ? 'true' : undefined}
                      aria-describedby={`info-${e.id}`}
                      disabled={e.status !== 'wartet' || laeuft}
                    />
                  </div>
                {:else}
                  <p class="dateiname">{e.datei.name}</p>
                {/if}
                {#if e.status === 'laeuft'}
                  <div class="fortschritt">
                    <label class="vh" for={`fortschritt-${e.id}`}>Fortschritt {e.datei.name}</label>
                    <progress id={`fortschritt-${e.id}`} max="100" value={e.fortschritt}>
                      {e.fortschritt} %
                    </progress>
                    <span class="sg-meta">{e.fortschritt} %</span>
                  </div>
                {/if}
                <div class="info" id={`info-${e.id}`}>
                  <span class="sg-meta">
                    {e.datei.type.startsWith('video/') ? 'Video' : 'Bild'} · {groesseText(
                      e.datei.size,
                    )}
                  </span>
                  {#each e.hinweise as h, i (i)}
                    <span class="marke marke--hinweis" title={h.text}>
                      <span aria-hidden="true">{h.kurz}</span><span class="vh">
                        Hinweis: {h.text}
                      </span>
                    </span>
                  {/each}
                  {#if e.status === 'fertig'}<span class="marke marke--gut">Hochgeladen</span>{/if}
                </div>
                {#if e.leer}<p class="fehlertext">Fehlt: Gib einen Namen ein.</p>{/if}
                {#if e.fehler}<p class="fehlertext">Fehler: {e.fehler}</p>{/if}
                {#if e.status === 'doppelt' && e.vorhanden}
                  <p class="doppelt-text">
                    Schon vorhanden als
                    <a href={`/inhalte/medien/${e.vorhanden.id}`}>„{e.vorhanden.name}“</a>. Wird
                    nicht noch einmal hochgeladen.
                  </p>
                {/if}
              </div>
              <div class="aktion">
                {#if e.status !== 'laeuft' && e.status !== 'fertig' && !laeuft}
                  <button
                    type="button"
                    class="symbol-knopf"
                    onclick={() => entfernen(e.id)}
                    aria-label={`„${e.datei.name}“ entfernen`}
                    title="Entfernen"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}

      <div class="fusszeile">
        {#if data.bereiche.length > 1}
          <div class="sg-field bereich">
            <label class="sg-field__label" for="bereich">Bereich</label>
            <select class="sg-field__input" id="bereich" bind:value={bereich} disabled={laeuft}>
              {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
            </select>
          </div>
        {/if}
        <div class="absenden">
          {#if liste.length > 0}
            <p class="sg-meta">
              {offen.length} bereit{#if doppelte}
                · {doppelte} schon vorhanden{/if}{#if fehlerhafte}
                · {fehlerhafte} mit Fehler{/if}
            </p>
          {/if}
          {#if laeuft}
            <button type="button" class="sg-btn sg-btn--secondary" onclick={abbrechen}>
              <Icon fuer="Abbrechen" />Abbrechen
            </button>
          {:else}
            <button class="sg-btn sg-btn--primary"><Icon fuer={knopf} /> {knopf}</button>
          {/if}
        </div>
      </div>
    </form>
    <div role="status" class="vh">
      {laeuft ? `Lädt hoch: ${liste.find((x) => x.status === 'laeuft')?.datei.name ?? ''}` : ''}
    </div>
    {#if fehlerAllgemein}
      <div class="sg-notice sg-notice--error oben" role="alert"><span>{fehlerAllgemein}</span></div>
    {/if}
  </section>
{/if}

<div class="vh" role="status">{inArbeit ? 'Medien werden umgerechnet.' : ''}</div>

<section class="karte leiste" aria-label="Suchen und filtern">
  <form method="GET" class="suche" data-sveltekit-keepfocus data-ohne-schutz>
    <label class="vh" for="medien-suche">Name oder Kürzel suchen</label>
    <input
      class="sg-field__input"
      id="medien-suche"
      type="search"
      name="q"
      placeholder="Name oder Kürzel suchen"
      value={data.suche.q}
      oninput={suchen}
    />
    {#each [['filter', data.suche.filter], ['sort', data.suche.sort], ['ansicht', data.suche.ansicht]] as [k, v] (k)}
      <input type="hidden" name={k} value={v} />
    {/each}
    <button class="sg-btn sg-btn--secondary vh-schmal"><Icon fuer="Suchen" />Suchen</button>
  </form>
  <nav class="filter" aria-label="Medien filtern">
    {#each FILTER as [wert, text] (wert)}
      <a
        class="sg-pill"
        href={link({ filter: wert, anzahl: null })}
        aria-current={data.suche.filter === wert ? 'page' : undefined}
        data-sveltekit-noscroll
      >
        {text} <span class="sg-pill__count">{zahl(data.anzahl[wert])}</span>
      </a>
    {/each}
  </nav>
  <div class="sg-field sortierung">
    <label class="sg-field__label" for="medien-sort">Sortieren</label>
    <select class="sg-field__input" id="medien-sort" value={data.suche.sort} onchange={sortieren}>
      {#each SORTIERUNG as [wert, text] (wert)}<option value={wert}>{text}</option>{/each}
    </select>
  </div>
  <nav class="ansicht" aria-label="Ansicht">
    {#each ANSICHTEN as [wert, text] (wert)}
      <a
        class="sg-pill"
        href={link({ ansicht: wert })}
        aria-current={data.suche.ansicht === wert ? 'page' : undefined}
        data-sveltekit-noscroll
      >
        <Icon name={wert === 'raster' ? 'grid' : 'list'} />{text}
      </a>
    {/each}
  </nav>
</section>

{#if auswahl.length > 0}
  <div class="sammel" role="group" aria-label="Sammelaktion">
    <strong>{auswahl.length} ausgewählt</strong>
    <Bestaetigen
      knopf={`${unbenutztGewaehlt} löschen`}
      titel={unbenutztGewaehlt === 1 ? '1 Medium löschen?' : `${unbenutztGewaehlt} Medien löschen?`}
      text={`Gelöscht werden nur Medien, die nirgends verwendet werden${
        auswahl.length > unbenutztGewaehlt
          ? ` – ${auswahl.length - unbenutztGewaehlt} der Auswahl bleiben`
          : ''
      }. Das lässt sich nicht rückgängig machen.`}
      bestaetigen="Löschen"
      action="?/loeschen"
      gesperrt={unbenutztGewaehlt === 0}
      fertig={sammelErgebnis}
    >
      {#each auswahl as id (id)}<input type="hidden" name="medium" value={id} />{/each}
    </Bestaetigen>
    {#if data.zielBereiche.length > 1}
      <form
        method="POST"
        action="?/bereich"
        class="bereich-form"
        use:enhance={sammelFertig}
        data-ohne-schutz
      >
        {#each auswahl as id (id)}<input type="hidden" name="medium" value={id} />{/each}
        <label class="vh" for="sammel-ziel">Zielbereich</label>
        <select class="sg-field__input" id="sammel-ziel" name="ziel">
          {#each data.zielBereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
        </select>
        <button class="sg-btn sg-btn--secondary" name="wie" value="kopieren">
          <Icon fuer="Kopieren" />Kopieren
        </button>
        <button class="sg-btn sg-btn--secondary" name="wie" value="verschieben">
          <Icon fuer="Verschieben" />Verschieben
        </button>
      </form>
    {/if}
    <button type="button" class="sg-btn sg-btn--ghost" onclick={() => (auswahl = [])}>
      <Icon fuer="Auswahl aufheben" />Auswahl aufheben
    </button>
    <span class="sg-meta sammel-hinweis">
      Gelöscht werden nur Medien, die nirgends verwendet werden.
    </span>
  </div>
{/if}

<p class="sg-meta treffer" role="status">
  {zahl(data.treffer)} von {zahl(data.gesamt)} Medien{data.suche.q ? ` für „${data.suche.q}“` : ''}
</p>

{#if data.medien.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {data.gesamt === 0
        ? 'Noch keine Medien.'
        : 'Keine Medien für diese Auswahl. Ändere Suche oder Filter.'}
    </span>
  </div>
{:else if data.suche.ansicht === 'raster'}
  <ul class="raster" aria-label="Medien" use:kartenLinks>
    {#each data.medien as m (m.id)}
      {@const n = nutzung(m)}
      <li class="kachel" class:gewaehlt={auswahl.includes(m.id)} data-karte>
        <div class="bild">
          {#if m.vorschau}
            <img src={`/inhalte/medien/${m.id}/vorschau`} alt="" loading="lazy" />
          {:else}
            <span class="platzhalter" aria-hidden="true"></span>
          {/if}
          <span class={`sg-kind ${ART_KLASSE[m.art]} art`}>{ART_TEXT[m.art]}</span>
          {#if m.dauer_ms}<span class="dauer">{dauerText(m.dauer_ms)}</span>{/if}
          <label class="haken">
            <input
              type="checkbox"
              checked={auswahl.includes(m.id)}
              onchange={() => umschalten(m.id)}
              aria-label={`${m.name} auswählen`}
            />
          </label>
        </div>
        <a class="name sg-link--objekt" href={`/inhalte/medien/${m.id}`} data-karten-link>
          {m.name}
        </a>
        <span class="sg-meta">
          {m.kuerzel} · {groesseText(m.groesse)}{data.bereiche.length > 1 ? ` · ${m.bereich}` : ''}
        </span>
        <span class={`nutzung nutzung--${n.ton}`}>{n.text}</span>
      </li>
    {/each}
  </ul>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Medien mit Format, Größe, Verwendung und Datum</caption>
      <thead>
        <tr>
          <th scope="col"><span class="vh">Auswahl</span></th>
          <th scope="col">Medium</th>
          <th scope="col">Format und Größe</th>
          <th scope="col">Verwendet</th>
          <th scope="col">Hochgeladen</th>
        </tr>
      </thead>
      <tbody>
        {#each data.medien as m (m.id)}
          {@const n = nutzung(m)}
          <tr>
            <td>
              <input
                type="checkbox"
                checked={auswahl.includes(m.id)}
                onchange={() => umschalten(m.id)}
                aria-label={`${m.name} auswählen`}
              />
            </td>
            <th scope="row">
              <span class="zeile-medium">
                {#if m.vorschau}
                  <img
                    src={`/inhalte/medien/${m.id}/vorschau`}
                    alt=""
                    width="64"
                    height="36"
                    loading="lazy"
                  />
                {:else}
                  <span class="platzhalter klein" aria-hidden="true"></span>
                {/if}
                <span>
                  <a class="sg-link--objekt" href={`/inhalte/medien/${m.id}`}>{m.name}</a>
                  <span class="sg-meta block">
                    {m.kuerzel} ·
                    <span class={`sg-kind ${ART_KLASSE[m.art]}`}>{ART_TEXT[m.art]}</span>
                    {#if data.bereiche.length > 1}· {m.bereich}{/if}
                  </span>
                </span>
              </span>
            </th>
            <td>
              {#if formatAus(m.querformat, m.hochformat)}
                <Format art={formatAus(m.querformat, m.hochformat)!} />
              {/if}
              {pixelText(m) || (formatAus(m.querformat, m.hochformat) ? '' : '–')}
              <span class="sg-meta block">
                {groesseText(m.groesse)}{m.dauer_ms ? ` · ${dauerText(m.dauer_ms)}` : ''}
              </span>
            </td>
            <td><span class={`nutzung nutzung--${n.ton}`}>{n.text}</span></td>
            <td>
              {datumText(m.erstellt_am)}
              {#if m.erstellt_von}<span class="sg-meta block">{m.erstellt_von}</span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

{#if data.medien.length < data.treffer}
  <div class="mehr">
    <a
      class="sg-btn sg-btn--secondary"
      href={link({ anzahl: String(data.suche.anzahl + data.schritt) })}
      data-sveltekit-noscroll
    >
      <Icon fuer="Weitere anzeigen" />Weitere {Math.min(
        data.schritt,
        data.treffer - data.medien.length,
      )} anzeigen
    </a>
  </div>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .oben {
    margin-top: var(--space-3);
  }
  /* Drop zone: the real file field stays (visually hidden, focusable); its label is the button. */
  .ablage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-5) var(--space-4);
    text-align: center;
    border: 2px dashed var(--line-control);
    border-radius: var(--radius-lg);
    background: var(--surface-subtle);
  }
  .ablage.zieht {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .ablage p {
    margin: 0;
  }
  .ablage-symbol {
    width: 2rem;
    height: 2rem;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ablage-titel {
    font-weight: 600;
  }
  .datei-knopf {
    margin-top: var(--space-2);
    cursor: pointer;
  }
  .datei-feld:focus-visible + .datei-knopf {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
  .datei-feld:disabled + .datei-knopf {
    cursor: not-allowed;
  }
  .warteschlange {
    list-style: none;
    margin: var(--space-4) 0 0;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }
  .warteschlange li {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr) auto;
    gap: var(--space-3);
    align-items: start;
    padding: var(--space-3);
  }
  .warteschlange li + li {
    border-top: 1px solid var(--line);
  }
  .warteschlange li.fehlerhaft {
    background: var(--danger-soft);
  }
  .miniatur {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 4.5rem;
    aspect-ratio: 1;
    border-radius: var(--radius-md);
    background: var(--kind-image-soft);
    overflow: hidden;
  }
  .miniatur img,
  .miniatur video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .miniatur-zeichen {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .format {
    position: absolute;
    right: 3px;
    bottom: 3px;
    padding: 0 var(--space-1);
    border-radius: var(--radius-sm);
    background: var(--surface-card);
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  .hauptteil {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }
  .hauptteil p {
    margin: 0;
  }
  .hauptteil .sg-field {
    max-width: 28rem;
  }
  .name-label {
    color: var(--ink-secondary);
    font-weight: 400;
    overflow-wrap: anywhere;
  }
  .dateiname {
    padding-top: var(--space-1);
    overflow-wrap: anywhere;
  }
  .info {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
  }
  .marke {
    display: inline-flex;
    padding: 1px var(--space-2);
    border-radius: var(--radius-pill);
    font-size: var(--type-meta-size);
  }
  .marke--hinweis {
    background: var(--warning-soft);
    color: var(--ink);
  }
  .marke--gut {
    background: var(--success-soft);
    color: var(--ink);
  }
  .fehlertext {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .doppelt-text {
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--accent-soft);
  }
  .fortschritt {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    max-width: 28rem;
  }
  progress {
    flex: 1;
    accent-color: var(--accent);
  }
  .aktion {
    min-width: var(--size-touch);
  }
  .symbol-knopf {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--size-touch);
    height: var(--size-touch);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--ink-secondary);
    cursor: pointer;
  }
  .symbol-knopf:hover {
    background: var(--surface-subtle);
    color: var(--ink);
  }
  .symbol-knopf svg {
    width: 1.25rem;
    height: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .fusszeile {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }
  .absenden {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-left: auto;
  }
  .absenden p {
    margin: 0;
  }
  .bild-zelle {
    width: 112px;
  }
  img,
  .platzhalter {
    display: block;
    width: 96px;
    height: 54px;
    object-fit: cover;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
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
  .leiste {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .suche {
    flex: 1 1 16rem;
    display: flex;
    gap: var(--space-2);
    /* never wider than the card on narrow screens (0.133.7) */
    min-width: 0;
    max-width: 100%;
  }
  .suche input[type='search'] {
    flex: 1;
    min-width: 0;
  }
  /* The search runs while typing; the button is for keyboard users without script. */
  .vh-schmal {
    flex: none;
  }
  .filter,
  .ansicht {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .filter a,
  .ansicht a {
    text-decoration: none;
  }
  .filter a[aria-current='page'],
  .ansicht a[aria-current='page'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .sortierung {
    margin: 0;
  }
  .sammel {
    position: sticky;
    top: var(--space-2);
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin: var(--space-3) 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-lg);
    background: var(--surface-selected);
    border: 1px solid var(--accent-soft);
  }
  .bereich-form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .bereich-form select {
    width: auto;
  }
  .sammel-hinweis {
    flex-basis: 100%;
  }
  .treffer {
    margin: var(--space-3) 0;
  }
  .raster {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
    gap: var(--space-3);
  }
  .kachel {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2);
    border-radius: var(--radius-lg);
    background: var(--surface-card);
    border: 1px solid var(--line);
  }
  .kachel.gewaehlt {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent);
  }
  .kachel .bild {
    position: relative;
    aspect-ratio: 16 / 10;
    margin-bottom: var(--space-1);
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--preview-ground);
  }
  .kachel .bild img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .kachel .platzhalter {
    display: block;
    width: 100%;
    height: 100%;
  }
  .kachel .art {
    position: absolute;
    left: var(--space-2);
    top: var(--space-2);
  }
  .kachel .dauer {
    position: absolute;
    right: var(--space-2);
    bottom: var(--space-2);
    padding: 0 var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--ink);
    color: var(--ink-inverse);
    font-size: var(--type-meta-size);
    font-variant-numeric: tabular-nums;
  }
  .haken {
    position: absolute;
    right: var(--space-1);
    top: var(--space-1);
    display: grid;
    place-items: center;
    width: var(--size-touch);
    height: var(--size-touch);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    cursor: pointer;
  }
  .haken input {
    width: 20px;
    height: 20px;
    margin: 0;
  }
  .kachel .name {
    font-weight: 600;
    color: var(--ink);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nutzung {
    font-size: var(--type-meta-size);
    font-weight: 600;
  }
  .nutzung--gut {
    color: var(--success);
  }
  .nutzung--leer {
    color: var(--ink-muted);
  }
  .nutzung--arbeit {
    color: var(--warning);
  }
  .nutzung--fehler {
    color: var(--danger-ink);
  }
  .zeile-medium {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 400;
  }
  .zeile-medium img,
  .platzhalter.klein {
    flex: none;
    width: 64px;
    height: 36px;
    object-fit: cover;
    border-radius: var(--radius-sm);
    background: var(--preview-ground);
  }
  .mehr {
    display: flex;
    justify-content: center;
    margin-top: var(--space-4);
  }
</style>
