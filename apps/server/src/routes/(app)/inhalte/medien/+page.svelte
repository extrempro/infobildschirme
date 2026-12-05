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
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  onMount(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Medium gelöscht.');
  });

  let datei: File | null = $state(null);
  let name = $state('');
  let bereich = $state('');
  let fortschritt: number | null = $state(null);
  let fehler: string | null = $state(null);
  let feld: 'datei' | 'name' | null = $state(null);
  let anfrage: XMLHttpRequest | null = null;

  $effect(() => {
    if (!bereich && data.bereiche[0]) bereich = data.bereiche[0].id;
  });

  function gewaehlt(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
    datei = f;
    if (f && !name) name = nameAusDatei(f.name);
    fehler = null;
    feld = null;
  }

  function hochladen(e: SubmitEvent) {
    e.preventDefault();
    fehler = null;
    feld = null;
    if (!datei) {
      fehler = 'Wähle eine Datei aus.';
      feld = 'datei';
      return;
    }
    if (!name.trim()) {
      fehler = 'Gib einen Namen ein.';
      feld = 'name';
      return;
    }
    // Quick check in the browser; the server checks the content itself.
    const typ = datei.type;
    const video = typ.startsWith('video/');
    if (typ && !video && !typ.startsWith('image/')) {
      fehler = 'Nur Bilder (JPEG, PNG, WebP) und Videos (MP4, MOV, WebM) sind möglich.';
      feld = 'datei';
      return;
    }
    const grenzeMb = video ? data.grenzen.videoMb : data.grenzen.bildMb;
    if (typ && datei.size > grenzeMb * 1024 * 1024) {
      fehler = `Die Datei ist größer als ${grenzeMb.toLocaleString('de-DE')} MB.`;
      feld = 'datei';
      return;
    }
    const xhr = new XMLHttpRequest();
    anfrage = xhr;
    const query = new URLSearchParams({ bereich, name: name.trim() });
    xhr.open('POST', `/inhalte/medien/hochladen?${query}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) fortschritt = Math.round((ev.loaded / ev.total) * 100);
    };
    xhr.onload = async () => {
      fortschritt = null;
      anfrage = null;
      if (xhr.status === 201) {
        datei = null;
        name = '';
        (document.getElementById('datei') as HTMLInputElement | null)?.form?.reset();
        toast.show('Hochgeladen. Die Datei wird jetzt umgerechnet.');
        await invalidateAll();
      } else {
        let meldung = 'Hochladen fehlgeschlagen. Versuche es noch einmal.';
        try {
          meldung = (JSON.parse(xhr.responseText) as { fehler?: string }).fehler ?? meldung;
        } catch {
          if (xhr.status === 413) meldung = 'Die Datei ist zu groß.';
        }
        fehler = meldung;
        feld = 'datei';
      }
    };
    xhr.onerror = () => {
      fortschritt = null;
      anfrage = null;
      fehler = 'Keine Verbindung zum Server. Versuche es noch einmal.';
    };
    fortschritt = 0;
    xhr.send(datei);
  }

  function abbrechen() {
    anfrage?.abort();
    anfrage = null;
    fortschritt = null;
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
    <form class="formular-zeile" onsubmit={hochladen} novalidate>
      <div class="sg-field" class:sg-field--error={feld === 'datei'}>
        <label class="sg-field__label" for="datei">Datei</label>
        <input
          class="sg-field__input"
          id="datei"
          type="file"
          accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
          onchange={gewaehlt}
          aria-invalid={feld === 'datei' ? 'true' : undefined}
          aria-describedby={feld === 'datei' ? 'datei-hinweis datei-fehler' : 'datei-hinweis'}
          disabled={fortschritt !== null}
        />
        <span class="sg-field__hint" id="datei-hinweis">
          JPEG, PNG oder WebP bis {data.grenzen.bildMb} MB; MP4, MOV oder WebM bis
          {data.grenzen.videoMb.toLocaleString('de-DE')} MB.
        </span>
        {#if feld === 'datei' && fehler}
          <span class="sg-field__hint" id="datei-fehler">{fehler}</span>
        {/if}
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'name'}>
        <label class="sg-field__label" for="name">Name</label>
        <input
          class="sg-field__input"
          id="name"
          maxlength="120"
          bind:value={name}
          aria-invalid={feld === 'name' ? 'true' : undefined}
          aria-describedby={feld === 'name' ? 'name-fehler' : undefined}
          disabled={fortschritt !== null}
        />
        {#if feld === 'name' && fehler}
          <span class="sg-field__hint" id="name-fehler">{fehler}</span>
        {/if}
      </div>
      {#if data.bereiche.length > 1}
        <div class="sg-field">
          <label class="sg-field__label" for="bereich">Bereich</label>
          <select class="sg-field__input" id="bereich" bind:value={bereich}>
            {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          </select>
        </div>
      {/if}
      {#if fortschritt === null}
        <button class="sg-btn sg-btn--primary">Hochladen</button>
      {:else}
        <button type="button" class="sg-btn sg-btn--secondary" onclick={abbrechen}>
          Abbrechen
        </button>
      {/if}
    </form>
    {#if fortschritt !== null}
      <div class="fortschritt">
        <label for="fortschritt">Hochladen: {fortschritt} %</label>
        <progress id="fortschritt" max="100" value={fortschritt}>{fortschritt} %</progress>
      </div>
    {/if}
    {#if fehler && !feld}
      <div class="sg-notice sg-notice--error oben" role="alert"><span>{fehler}</span></div>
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
  .fortschritt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }
  progress {
    flex: 1 1 200px;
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
