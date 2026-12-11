<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { onDestroy, onMount } from 'svelte';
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
  } from '#lib/hochladen.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  onMount(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Medium gelöscht.');
  });

  interface Eintrag {
    id: number;
    datei: File;
    name: string;
    status: 'wartet' | 'laeuft' | 'fertig' | 'fehler' | 'doppelt';
    fortschritt: number;
    fehler: string | null;
    hinweise: string[];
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
    if (e && v.videoWidth > 0) e.hinweise = [videoHinweis(v.videoWidth, v.videoHeight)];
  }

  function freigeben(e: Eintrag) {
    if (e.vorschau) URL.revokeObjectURL(e.vorschau);
  }

  /** Size of the image as displayed (EXIF orientation applied by the browser). */
  async function bildPruefen(id: number, datei: File) {
    try {
      const bild = await createImageBitmap(datei);
      const hinweise = bildHinweise(bild.width, bild.height);
      bild.close();
      const e = liste.find((x) => x.id === id);
      if (e) e.hinweise = hinweise;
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
        <p id="ablage-text">Dateien hierher ziehen oder auswählen.</p>
        <div class="sg-field">
          <label class="sg-field__label" for="datei">Dateien auswählen</label>
          <input
            class="sg-field__input"
            id="datei"
            type="file"
            multiple
            accept={ANNAHME}
            bind:this={eingabe}
            onchange={gewaehlt}
            aria-describedby="datei-hinweis"
            disabled={laeuft}
          />
          <span class="sg-field__hint" id="datei-hinweis">
            JPEG, PNG oder WebP bis {data.grenzen.bildMb} MB; MP4, MOV oder WebM bis
            {data.grenzen.videoMb.toLocaleString('de-DE')} MB. Mehrere auf einmal möglich.
          </span>
        </div>
      </div>

      {#if liste.length > 0}
        <ul class="warteschlange" aria-label="Ausgewählte Dateien">
          {#each liste as e (e.id)}
            <li class:fehlerhaft={e.status === 'fehler'}>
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
                {/if}
              </div>
              <div class="sg-field" class:sg-field--error={e.leer}>
                <label class="sg-field__label" for={`name-${e.id}`}>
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
              <div class="info" id={`info-${e.id}`}>
                <span class="sg-meta">
                  {e.datei.type.startsWith('video/') ? 'Video' : 'Bild'} · {groesseText(
                    e.datei.size,
                  )}
                </span>
                {#if e.leer}<span class="fehlertext">Fehlt: Gib einen Namen ein.</span>{/if}
                {#if e.fehler}<span class="fehlertext">Fehler: {e.fehler}</span>{/if}
                {#if e.status === 'doppelt' && e.vorhanden}
                  <span class="fehlertext">
                    Schon vorhanden als
                    <a href={`/inhalte/medien/${e.vorhanden.id}`}>„{e.vorhanden.name}“</a>. Wird
                    nicht noch einmal hochgeladen.
                  </span>
                {/if}
                {#each e.hinweise as h, i (i)}<span class="hinweis">Hinweis: {h}</span>{/each}
              </div>
              <div class="zustand">
                {#if e.status === 'laeuft'}
                  <label class="vh" for={`fortschritt-${e.id}`}>Fortschritt {e.datei.name}</label>
                  <progress id={`fortschritt-${e.id}`} max="100" value={e.fortschritt}>
                    {e.fortschritt} %
                  </progress>
                  <span>{e.fortschritt} %</span>
                {:else if e.status === 'fertig'}
                  <span>Hochgeladen</span>
                {:else if !laeuft}
                  <button
                    type="button"
                    class="sg-btn sg-btn--secondary"
                    onclick={() => entfernen(e.id)}
                    aria-label={`„${e.datei.name}“ entfernen`}
                  >
                    Entfernen
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}

      <div class="formular-zeile unten">
        {#if data.bereiche.length > 1}
          <div class="sg-field">
            <label class="sg-field__label" for="bereich">Bereich</label>
            <select class="sg-field__input" id="bereich" bind:value={bereich} disabled={laeuft}>
              {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
            </select>
          </div>
        {/if}
        {#if laeuft}
          <button type="button" class="sg-btn sg-btn--secondary" onclick={abbrechen}>
            Abbrechen
          </button>
        {:else}
          <button class="sg-btn sg-btn--primary">
            Hochladen{offen.length > 1 ? ` (${offen.length})` : ''}
          </button>
        {/if}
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
    <table>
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
  .ablage {
    padding: var(--space-4);
    border: 2px dashed var(--line-control);
    border-radius: var(--radius-md);
  }
  .ablage.zieht {
    border-color: var(--accent);
    background: var(--surface-subtle);
  }
  .ablage p {
    margin: 0 0 var(--space-2);
  }
  .warteschlange {
    list-style: none;
    margin: var(--space-3) 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .warteschlange li {
    display: grid;
    grid-template-columns: 4.5rem minmax(12rem, 2fr) minmax(12rem, 3fr) auto;
    gap: var(--space-2) var(--space-4);
    align-items: start;
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  @media (max-width: 760px) {
    .warteschlange li {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  /* Preview of the chosen file: decorative, the name is in the label. */
  .miniatur {
    width: 4.5rem;
    aspect-ratio: 1;
    margin-top: var(--space-5);
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    overflow: hidden;
  }
  .miniatur img,
  .miniatur video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-top: var(--space-5);
    overflow-wrap: anywhere;
  }
  .fehlertext {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .zustand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding-top: var(--space-5);
  }
  .unten {
    margin-top: var(--space-3);
  }
  progress {
    width: 8rem;
    height: var(--space-2);
    accent-color: var(--accent);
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
