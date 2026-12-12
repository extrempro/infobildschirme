<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { schutz } from '#lib/verlassen.svelte.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { invalidateAll, afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { onDestroy } from 'svelte';
  import {
    ART_KLASSE,
    ART_TEXT,
    MEDIEN_STATUS,
    datumText,
    dauerText,
    nameAusDatei,
  } from '#lib/inhalte-text.ts';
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

<h1>Medien</h1>
<p class="einleitung">
  Bilder und Videos für Playlists. Bilder werden quer und hoch zugeschnitten, Videos ohne Ton
  umgerechnet.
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
  <section class="karte" aria-labelledby="hochladen-titel">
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

{#if data.medien.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Medien.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Medien mit Art, Formaten, Status und Datum</caption>
      <thead>
        <tr>
          <th scope="col"><span class="vh">Vorschau</span></th>
          <th scope="col">Name</th>
          <th scope="col">Art</th>
          <th scope="col">Formate</th>
          <th scope="col">Status</th>
          {#if data.bereiche.length > 1}<th scope="col">Bereich</th>{/if}
          <th scope="col">Hochgeladen</th>
        </tr>
      </thead>
      <tbody>
        {#each data.medien as m (m.id)}
          <tr>
            <td class="bild-zelle">
              {#if m.vorschau}
                <img src={`/inhalte/medien/${m.id}/vorschau`} alt="" width="96" height="54" />
              {:else}
                <span class="platzhalter" aria-hidden="true"></span>
              {/if}
            </td>
            <th scope="row">
              <a href={`/inhalte/medien/${m.id}`}>{m.name}</a>
              <span class="sg-meta block">
                {m.kuerzel}{m.art === 'video' && m.dauer_ms ? ` · ${dauerText(m.dauer_ms)}` : ''}
              </span>
            </th>
            <td data-label="Art">
              <span class={`sg-kind ${ART_KLASSE[m.art]}`}>{ART_TEXT[m.art]}</span>
            </td>
            <td data-label="Formate">
              {[m.querformat ? 'quer' : '', m.hochformat ? 'hoch' : '']
                .filter(Boolean)
                .join(', ') || '–'}
            </td>
            <td data-label="Status">
              <span class={`sg-chip ${MEDIEN_STATUS[m.status].klasse}`}>
                {MEDIEN_STATUS[m.status].text}
              </span>
              {#if m.fehler}<span class="sg-meta block">{m.fehler}</span>{/if}
            </td>
            {#if data.bereiche.length > 1}<td data-label="Bereich">{m.bereich}</td>{/if}
            <td data-label="Hochgeladen">{datumText(m.erstellt_am)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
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
    padding: 0 5px;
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
</style>
