<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import { onDestroy } from 'svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  type Chip = 'online' | 'warnung' | 'offline' | 'nie_verbunden';
  const PRUEFUNG: Record<string, { status: Chip; text: string }> = {
    pruefen: { status: 'nie_verbunden', text: 'Wird geprüft' },
    ok: { status: 'online', text: 'Geprüft' },
    fehler: { status: 'offline', text: 'Fehler' },
  };
  const STAND: Record<string, { status: Chip; text: string }> = {
    wartet: { status: 'nie_verbunden', text: 'Wartet' },
    laedt: { status: 'nie_verbunden', text: 'Lädt' },
    bereit: { status: 'nie_verbunden', text: 'Bereit' },
    einspielen: { status: 'warnung', text: 'Spielt ein' },
    aktuell: { status: 'online', text: 'Aktuell' },
    fehler: { status: 'offline', text: 'Fehler' },
    zurueckgesetzt: { status: 'offline', text: 'Zurückgesetzt' },
  };
  const RING: Record<number, string> = {
    0: 'Ring 0 (Staging)',
    1: 'Ring 1 (Pilot)',
    2: 'Ring 2 (alle)',
  };
  const zahl = new Intl.NumberFormat('de-DE');
  const mb = (bytes: string | number) => `${zahl.format(Math.round(Number(bytes) / 1048576))} MB`;

  // Upload (raw body, like media); the worker checks afterwards.
  let datei: File | null = $state(null);
  let fortschritt: number | null = $state(null);
  let fehler: string | null = $state(null);
  let anfrage: XMLHttpRequest | null = null;

  function gewaehlt(e: Event) {
    datei = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
    fehler = null;
  }

  function hochladen(e: SubmitEvent) {
    e.preventDefault();
    fehler = null;
    if (!datei) {
      fehler = 'Wähle das Paket aus dem Bau aus.';
      return;
    }
    if (!datei.name.toLowerCase().endsWith('.tar')) {
      fehler = 'Das Paket heißt infobildschirme-update_<Version>.tar.';
      return;
    }
    if (datei.size > data.grenzeMb * 1048576) {
      fehler = `Das Paket ist größer als ${zahl.format(data.grenzeMb)} MB.`;
      return;
    }
    const xhr = new XMLHttpRequest();
    anfrage = xhr;
    xhr.open('POST', `/verwaltung/updates/hochladen?${new URLSearchParams({ name: datei.name })}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) fortschritt = Math.round((ev.loaded / ev.total) * 100);
    };
    xhr.onload = async () => {
      fortschritt = null;
      anfrage = null;
      if (xhr.status === 202) {
        datei = null;
        (document.getElementById('paket') as HTMLInputElement | null)?.form?.reset();
        toast.show('Hochgeladen. Das Paket wird jetzt geprüft.');
        await invalidateAll();
      } else {
        let meldung = 'Hochladen fehlgeschlagen. Versuche es noch einmal.';
        try {
          meldung = (JSON.parse(xhr.responseText) as { fehler?: string }).fehler ?? meldung;
        } catch {
          if (xhr.status === 413) meldung = 'Das Paket ist zu groß.';
        }
        fehler = meldung;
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
  onDestroy(() => anfrage?.abort());

  // While packages are being checked or players are busy, refresh every few seconds.
  const inArbeit = $derived(
    data.pruefungen.some((p) => p.status === 'pruefen') ||
      data.bildschirme.some((b) => b.zustand === 'laedt' || b.zustand === 'einspielen'),
  );
  let takt: ReturnType<typeof setInterval> | undefined;
  $effect(() => {
    clearInterval(takt);
    if (inArbeit) {
      takt = setInterval(() => {
        if (document.visibilityState === 'visible') void invalidateAll();
      }, 5000);
    }
    return () => clearInterval(takt);
  });

  function standText(s: Record<string, number>): string {
    const teile = Object.entries(s).map(([z, n]) => `${STAND[z]?.text ?? z}: ${n}`);
    return teile.length ? teile.join(', ') : '–';
  }
</script>

<svelte:head>
  <title>Updates – Verwaltung – Infobildschirme</title>
</svelte:head>

<h1>Updates</h1>
<p class="einleitung">
  Neue Player-Images: Paket hochladen, erst für Ring 0 (Staging) freigeben, dann für Ring 1 (Pilot)
  und Ring 2 (alle). Die Player laden und spielen nachts ein; startet eine Version nicht, gehen sie
  von selbst auf die vorige zurück.
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="hochladen-titel">
  <h2 id="hochladen-titel">Hochladen</h2>
  {#if !data.eingerichtet}
    <div class="sg-notice sg-notice--warn">
      <span>Die Medienablage ist nicht eingerichtet (<code>MEDIEN_PFAD</code>).</span>
    </div>
  {:else}
    <form class="formular-zeile" onsubmit={hochladen} novalidate>
      <div class="sg-field" class:sg-field--error={!!fehler}>
        <label class="sg-field__label" for="paket">Paket</label>
        <input
          class="sg-field__input"
          id="paket"
          type="file"
          accept=".tar,application/x-tar"
          onchange={gewaehlt}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={fehler ? 'paket-hinweis paket-fehler' : 'paket-hinweis'}
          disabled={fortschritt !== null}
        />
        <span class="sg-field__hint" id="paket-hinweis">
          <code>infobildschirme-update_&lt;Version&gt;.tar</code> aus
          <code>build.sh --update</code>, bis {zahl.format(data.grenzeMb)} MB.
        </span>
        {#if fehler}<span class="sg-field__hint" id="paket-fehler">{fehler}</span>{/if}
      </div>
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
  {/if}

  {#if data.pruefungen.length > 0}
    <h3>Zuletzt hochgeladen</h3>
    <p class="hinweis">Die Prüfsumme mit der Ausgabe des Baus vergleichen.</p>
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Hochgeladene Pakete mit Prüfsumme und Ergebnis der Prüfung</caption>
        <thead>
          <tr>
            <th scope="col">Paket</th>
            <th scope="col">Prüfsumme (SHA-256)</th>
            <th scope="col">Prüfung</th>
            <th scope="col">Hochgeladen</th>
          </tr>
        </thead>
        <tbody>
          {#each data.pruefungen as p (p.id)}
            <tr>
              <th scope="row">
                {p.dateiname}
                <span class="sg-meta block">{mb(p.groesse)}</span>
              </th>
              <td data-label="Prüfsumme"><code class="umbruch">{p.sha256}</code></td>
              <td data-label="Prüfung">
                <StatusChip status={PRUEFUNG[p.status]!.status} text={PRUEFUNG[p.status]!.text} />
                {#if p.version}<span class="sg-meta block">Version {p.version}</span>{/if}
                {#if p.meldung}<span class="sg-meta block">{p.meldung}</span>{/if}
              </td>
              <td data-label="Hochgeladen">
                {datumZeit(p.erstellt_am)}
                {#if p.erstellt_von_name}<span class="sg-meta block">
                    {p.erstellt_von_name}
                  </span>{/if}
                {#if p.status === 'fehler'}
                  <Bestaetigen
                    knopf="Löschen"
                    titel="Eintrag löschen?"
                    text={`Die fehlgeschlagene Prüfung von „${p.dateiname}“ verschwindet aus der Liste; im Protokoll bleibt sie.`}
                    bestaetigen="Löschen"
                    action="?/pruefung_loeschen"
                  >
                    <input type="hidden" name="pruefung" value={p.id} />
                  </Bestaetigen>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<div class="vh" role="status">{inArbeit ? 'Updates werden geprüft oder eingespielt.' : ''}</div>

<section class="karte" aria-labelledby="updates-titel">
  <h2 id="updates-titel">Versionen und Freigabe</h2>
  {#if data.updates.length === 0}
    <div class="sg-notice sg-notice--info"><span>Noch keine Updates.</span></div>
  {:else}
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Updates mit Freigabe und Stand der Bildschirme</caption>
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">Freigabe</th>
            <th scope="col">Bildschirme</th>
            <th scope="col"><span class="vh">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {#each data.updates as u (u.version)}
            <tr>
              <th scope="row">
                {u.version}
                <span class="sg-meta block">hochgeladen {datumZeit(u.erstellt_am)}</span>
              </th>
              <td data-label="Freigabe">
                {u.ring === null ? 'nicht freigegeben' : `bis ${RING[u.ring]}`}
                {#if u.freigegeben_am}<span class="sg-meta block">
                    seit {datumZeit(u.freigegeben_am)}
                  </span>{/if}
              </td>
              <td data-label="Bildschirme">{standText(u.staende)}</td>
              <td>
                {#if u.loeschbar}
                  <Bestaetigen
                    knopf="Löschen"
                    titel={`Update ${u.version} löschen?`}
                    text="Das Update und seine Dateien werden gelöscht. Es ist nicht freigegeben und läuft auf keinem Bildschirm. Das lässt sich nicht rückgängig machen; zum Wiederherstellen das Paket neu hochladen."
                    bestaetigen="Löschen"
                    action="?/loeschen"
                  >
                    <input type="hidden" name="version" value={u.version} />
                  </Bestaetigen>
                {/if}
                <Bestaetigen
                  knopf="Freigabe ändern"
                  titel={`Freigabe von ${u.version} ändern?`}
                  text={Object.values(u.warnungen).length > 0
                    ? `Achtung: ${Object.entries(u.warnungen)
                        .map(([r, w]) => `Für Ring ${r}: ${w}`)
                        .join(' ')}`
                    : 'Die Player der gewählten Ringe laden das Update und spielen es im Nacht-Fenster ein.'}
                  bestaetigen="Speichern"
                  action="?/freigeben"
                >
                  <input type="hidden" name="version" value={u.version} />
                  <div class="sg-field dialog-feld">
                    <label class="sg-field__label" for={`ring-${u.version}`}>Freigeben für</label>
                    <select class="sg-field__input" id={`ring-${u.version}`} name="ring">
                      {#each [0, 1, 2] as r (r)}
                        <option value={String(r)} selected={u.ring === r}>bis {RING[r]}</option>
                      {/each}
                      <option value="zurueck" selected={u.ring === null}>nicht freigeben</option>
                    </select>
                  </div>
                </Bestaetigen>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<section class="karte" aria-labelledby="bildschirme-titel">
  <h2 id="bildschirme-titel">Stand je Bildschirm</h2>
  {#if data.bildschirme.length === 0}
    <div class="sg-notice sg-notice--info"><span>Noch keine Bildschirme.</span></div>
  {:else}
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Bildschirme mit Ring, laufender Version, Ziel und Stand</caption>
        <thead>
          <tr>
            <th scope="col">Bildschirm</th>
            <th scope="col">Ring</th>
            <th scope="col">Läuft</th>
            <th scope="col">Ziel</th>
            <th scope="col">Stand</th>
          </tr>
        </thead>
        <tbody>
          {#each data.bildschirme as b (b.id)}
            <tr>
              <th scope="row">
                <a href={`/bildschirme/${b.id}`}>{b.name}</a>
                <span class="sg-meta block">{b.kuerzel}</span>
              </th>
              <td data-label="Ring">
                <form method="POST" action="?/ring" use:enhance class="ring-form">
                  <input type="hidden" name="bildschirm" value={b.id} />
                  <label class="vh" for={`bring-${b.id}`}>Ring von {b.name}</label>
                  <select class="sg-field__input" id={`bring-${b.id}`} name="ring">
                    {#each [0, 1, 2] as r (r)}
                      <option value={String(r)} selected={b.ring === r}>{RING[r]}</option>
                    {/each}
                  </select>
                  <button class="sg-btn sg-btn--secondary">Speichern</button>
                </form>
              </td>
              <td data-label="Läuft">{b.player_version ?? '–'}</td>
              <td data-label="Ziel">{b.ziel ?? '–'}</td>
              <td data-label="Stand">
                {#if b.zustand && b.update_version}
                  <StatusChip
                    status={STAND[b.zustand]?.status ?? 'nie_verbunden'}
                    text={`${STAND[b.zustand]?.text ?? b.zustand} (${b.update_version})`}
                  />
                  {#if b.meldung}<span class="sg-meta block">{b.meldung}</span>{/if}
                {:else}–{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  .abstand {
    margin-bottom: var(--space-4);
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
  h3 {
    margin: var(--space-5) 0 var(--space-1);
  }
  .hinweis {
    margin: 0 0 var(--space-3);
    color: var(--ink-secondary);
  }
  .umbruch {
    overflow-wrap: anywhere;
  }
  .ring-form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .dialog-feld {
    margin-bottom: var(--space-4);
  }
</style>
