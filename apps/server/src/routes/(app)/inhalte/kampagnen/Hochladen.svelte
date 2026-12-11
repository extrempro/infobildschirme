<script lang="ts">
  // Upload of one file inside the campaign assistant (spec 7.5, step 2). Uses the media
  // upload; the new medium is chosen right away. A duplicate chooses the existing medium.
  import { ANNAHME, dateiFehler } from '#lib/hochladen.ts';
  import { nameAusDatei } from '#lib/inhalte-text.ts';

  let {
    id,
    label,
    bereich,
    grenzen,
    fertig,
  }: {
    id: string;
    label: string;
    bereich: string;
    grenzen: { bildMb: number; videoMb: number };
    fertig: (m: { id: string; name: string; art: 'bild' | 'video' }) => void;
  } = $props();

  let fortschritt: number | null = $state(null);
  let meldung: string | null = $state(null);
  let fehler: string | null = $state(null);

  function gewaehlt(ev: Event) {
    const eingabe = ev.currentTarget as HTMLInputElement;
    const datei = eingabe.files?.[0];
    eingabe.value = '';
    if (!datei) return;
    meldung = null;
    fehler = dateiFehler(datei, grenzen);
    if (fehler) return;
    const name = nameAusDatei(datei.name);
    const art = datei.type.startsWith('video/') ? 'video' : 'bild';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/inhalte/medien/hochladen?${new URLSearchParams({ bereich, name })}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) fortschritt = Math.round((e.loaded / e.total) * 100);
    };
    xhr.onload = () => {
      fortschritt = null;
      let antwort: { id?: string; fehler?: string; vorhanden?: { id: string; name: string } } = {};
      try {
        antwort = JSON.parse(xhr.responseText);
      } catch {
        // handled below
      }
      if (xhr.status === 201 && antwort.id) {
        meldung = `„${name}“ hochgeladen und gewählt. Es wird jetzt umgerechnet.`;
        fertig({ id: antwort.id, name, art });
      } else if (xhr.status === 409 && antwort.vorhanden) {
        meldung = `Schon vorhanden als „${antwort.vorhanden.name}“ – dieses Medium ist jetzt gewählt.`;
        fertig({ id: antwort.vorhanden.id, name: antwort.vorhanden.name, art });
      } else {
        fehler = antwort.fehler ?? 'Hochladen fehlgeschlagen. Versuche es noch einmal.';
      }
    };
    xhr.onerror = () => {
      fortschritt = null;
      fehler = 'Keine Verbindung zum Server. Versuche es noch einmal.';
    };
    fortschritt = 0;
    xhr.send(datei);
  }
</script>

<div class="hochladen">
  <input
    class="vh datei-feld"
    {id}
    type="file"
    accept={ANNAHME}
    onchange={gewaehlt}
    disabled={fortschritt !== null}
    aria-describedby={`${id}-stand`}
  />
  <label class="sg-btn sg-btn--secondary datei-knopf" for={id}>{label}</label>
  <span id={`${id}-stand`} class="stand" role="status">
    {#if fortschritt !== null}
      <progress max="100" value={fortschritt} aria-label="Fortschritt"></progress>
      {fortschritt} %
    {:else if fehler}
      <span class="fehlertext">Fehler: {fehler}</span>
    {:else if meldung}
      {meldung}
    {/if}
  </span>
</div>

<style>
  .hochladen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .datei-knopf {
    cursor: pointer;
  }
  .datei-feld:focus-visible + .datei-knopf {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
  .stand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .fehlertext {
    color: var(--danger-ink);
    font-weight: 600;
  }
  progress {
    accent-color: var(--accent);
  }
</style>
