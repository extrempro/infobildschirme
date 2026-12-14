<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { datum, datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);

  function groesse(bytes: number): string {
    if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1).replace('.', ',')} MB`;
    return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
  }
  const STATUS = {
    angefordert: 'Angefordert',
    laeuft: 'Läuft',
    ok: 'Fertig',
    fehler: 'Fehler',
    geloescht: 'Gelöscht (Aufbewahrung)',
  } as const;
  const ART = { geplant: 'täglich', hand: 'von Hand', kommando: 'Kommando' } as const;
  const keinAusserHaus = $derived(
    !data.worker?.ausserHaus || (data.letzterOk !== null && !data.letzterOk.ausserHaus),
  );
  const keine = $derived(!data.worker?.eingerichtet);
</script>

<svelte:head>
  <title>Datensicherung – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Datensicherung</h1>
  <Hilfe thema="verwaltung.datensicherung" name="Datensicherung" />
</div>
<p class="einleitung">
  Täglich um {data.einstellung.uhrzeit} Uhr sichert der Worker Datenbank und neue Dateien, verschlüsselt.
  Es bleiben die letzten {data.einstellung.aufbewahrung} Läufe (und was sie zum Zurückspielen brauchen).
</p>

{#if fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}
{#if keine}
  <div class="sg-notice sg-notice--error abstand" data-testid="keine-sicherung">
    <span>
      <strong>Achtung:</strong> Im Worker ist keine Sicherung eingerichtet (SICHERUNG_PFAD und Secret
      backup_key, siehe Betriebsanleitung). Es wird nichts gesichert.
    </span>
  </div>
{:else if keinAusserHaus}
  <div class="sg-notice sg-notice--error abstand" data-testid="ohne-ausser-haus">
    <span>
      <strong>Achtung:</strong> Keine Kopie außer Haus. Fällt der Server mit seinen Volumes aus, sind
      auch die Sicherungen weg. Richte den Object Storage ein (BACKUP_S3_*, siehe Betriebsanleitung).
    </span>
  </div>
{/if}
{#if data.letzterFehler}
  <div class="sg-notice sg-notice--error abstand">
    <span>
      <strong>Letzter Lauf fehlgeschlagen</strong> ({datumZeit(data.letzterFehler.beendet_am)}):
      {data.letzterFehler.meldung}
    </span>
  </div>
{/if}
{#if data.restoreTestFaellig}
  <div class="sg-notice sg-notice--warn abstand">
    <span>
      <strong>Restore-Test fällig:</strong> einmal im Quartal einen Lauf auf der Staging-Instanz zurückspielen
      und hier eintragen.
    </span>
  </div>
{/if}

<section class="kennzahlen" aria-label="Kennzahlen">
  <div class="karte kennzahl">
    <span class="sg-meta">Letzte Sicherung</span>
    <strong>{data.letzterOk ? datumZeit(data.letzterOk.zeit) : 'noch keine'}</strong>
  </div>
  <div class="karte kennzahl">
    <span class="sg-meta">Kopie außer Haus</span>
    <strong>{keinAusserHaus ? 'Nein' : 'Ja'}</strong>
  </div>
  <div class="karte kennzahl">
    <span class="sg-meta">Restore-Test</span>
    <strong>
      {data.einstellung.restoreTestAm ? datum(data.einstellung.restoreTestAm) : 'noch nie'}
    </strong>
  </div>
  <div class="karte kennzahl">
    <span class="sg-meta">Wurzel-CA-Schlüssel geprüft</span>
    <strong>{data.einstellung.caAblageAm ? datum(data.einstellung.caAblageAm) : 'noch nie'}</strong>
  </div>
</section>

<form method="POST" action="?/jetzt" use:enhance class="abstand">
  <button class="sg-btn sg-btn--primary" disabled={data.offen || keine}>
    <Icon fuer="Jetzt sichern" /> Jetzt sichern
  </button>
  {#if data.offen}<span class="sg-meta">Eine Sicherung ist angefordert oder läuft.</span>{/if}
</form>

<section class="karte" aria-labelledby="laeufe-titel">
  <h2 id="laeufe-titel">Läufe</h2>
  {#if data.laeufe.length === 0}
    <p class="sg-meta">Noch keine Läufe.</p>
  {:else}
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Sicherungsläufe, neueste zuerst</caption>
        <thead>
          <tr>
            <th scope="col">Lauf</th>
            <th scope="col">Zeit</th>
            <th scope="col">Art</th>
            <th scope="col">Status</th>
            <th scope="col">Größe</th>
            <th scope="col">Außer Haus</th>
          </tr>
        </thead>
        <tbody>
          {#each data.laeufe as l (l.id)}
            <tr>
              <th scope="row">
                {l.ordner ?? `#${l.nummer}`}
                {#if l.umfang}<span class="sg-meta block">
                    {l.umfang === 'voll' ? 'Vollsicherung' : 'nur neue Dateien'}
                  </span>{/if}
              </th>
              <td data-label="Zeit">{datumZeit(l.gestartet_am ?? l.erstellt_am)}</td>
              <td data-label="Art">{ART[l.art]}</td>
              <td data-label="Status">
                {#if l.status === 'fehler'}<strong>Fehler:</strong> {l.meldung}{:else}{STATUS[
                    l.status
                  ]}{/if}
                {#if l.status === 'ok' && l.meldung}<span class="sg-meta block">
                    {l.meldung}
                  </span>{/if}
              </td>
              <td data-label="Größe">
                {l.status === 'ok'
                  ? `${groesse(l.groesse)} · ${l.dateien_anzahl ?? 0} Dateien`
                  : '–'}
              </td>
              <td data-label="Außer Haus">
                {l.status === 'ok' ? (l.ausser_haus ? 'Ja' : 'Nein') : '–'}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<div class="raster">
  <section class="karte" aria-labelledby="einstellungen-titel">
    <h2 id="einstellungen-titel">Einstellungen</h2>
    <form
      method="POST"
      action="?/einstellungen"
      use:enhance={() =>
        ({ update }) =>
          update({ reset: false })}
      class="formular"
    >
      <div class="sg-field">
        <label class="sg-field__label" for="uhrzeit">Uhrzeit des täglichen Laufs</label>
        <input
          class="sg-field__input schmal"
          id="uhrzeit"
          name="uhrzeit"
          type="time"
          required
          value={data.einstellung.uhrzeit}
        />
      </div>
      <div class="sg-field">
        <label class="sg-field__label" for="aufbewahrung">Aufbewahrung (Anzahl Läufe)</label>
        <input
          class="sg-field__input schmal"
          id="aufbewahrung"
          name="aufbewahrung"
          type="number"
          min="3"
          max="365"
          required
          value={data.einstellung.aufbewahrung}
        />
      </div>
      <div>
        <button class="sg-btn sg-btn--secondary"><Icon fuer="Speichern" /> Speichern</button>
      </div>
    </form>
  </section>

  <section class="karte" aria-labelledby="pruefung-titel">
    <h2 id="pruefung-titel">Prüfungen</h2>
    <form method="POST" action="?/restore_test" use:enhance class="formular">
      <div class="sg-field">
        <label class="sg-field__label" for="restore">
          Restore-Test auf Staging durchgeführt am
        </label>
        <input
          class="sg-field__input schmal"
          id="restore"
          name="datum"
          type="date"
          required
          value={data.einstellung.restoreTestAm ?? ''}
        />
      </div>
      <div>
        <button class="sg-btn sg-btn--secondary"><Icon fuer="Eintragen" /> Eintragen</button>
      </div>
    </form>
    <form method="POST" action="?/ca_ablage" use:enhance class="formular oben">
      <div class="sg-field">
        <label class="sg-field__label" for="ca">
          Ablage des Wurzel-CA-Schlüssels (offline, Tresor) geprüft am
        </label>
        <input
          class="sg-field__input schmal"
          id="ca"
          name="datum"
          type="date"
          required
          value={data.einstellung.caAblageAm ?? ''}
        />
      </div>
      <div>
        <button class="sg-btn sg-btn--secondary"><Icon fuer="Eintragen" /> Eintragen</button>
      </div>
    </form>
  </section>
</div>

<section class="karte" aria-labelledby="zurueck-titel">
  <h2 id="zurueck-titel">Zurückspielen</h2>
  <p>
    Nur per Kommando und bei angehaltener App. Die Datenbank wird in einer Transaktion ersetzt; die
    Dateien kommen aus der Vollsicherung und den Läufen danach.
  </p>
  <pre><code
      >docker compose stop server gateway
docker compose exec worker node build-dienste/sicherung-cli.js liste
docker compose exec worker node build-dienste/sicherung-cli.js pruefen {data.letzterOk?.ordner ??
        '<lauf>'}
docker compose exec worker node build-dienste/sicherung-cli.js wiederherstellen {data.letzterOk
        ?.ordner ?? '<lauf>'}
docker compose start server gateway</code
    ></pre>
  <p class="sg-meta">
    Ausführlich in der Betriebsanleitung (deploy/README.md, „Sicherung und Wiederherstellung“).
  </p>
</section>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .kennzahlen {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .kennzahl {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
  }
  .schmal {
    max-width: 12rem;
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: var(--space-4);
  }
  .oben {
    margin-top: var(--space-4);
  }
  /* wraps instead of scrolling (no inner scroll bars) */
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    padding: var(--space-3);
    background: var(--surface-subtle);
  }
</style>
