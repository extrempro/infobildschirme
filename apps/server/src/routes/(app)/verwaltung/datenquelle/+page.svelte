<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { behalten } from '#lib/behalten.ts';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  const ERGEBNIS = {
    ok: { status: 'online', text: 'OK' },
    verworfen: { status: 'warnung', text: 'Verworfen' },
    fehler: { status: 'offline', text: 'Fehler' },
  } as const;

  const zahl = new Intl.NumberFormat('de-DE');
  const z = (n: number | null | undefined) =>
    n === null || n === undefined ? '–' : zahl.format(n);
  const v = $derived(data.vorschau);
  const adresseFehler = $derived(
    form && 'feld' in form && form.feld === 'adresse' ? form.fehler : null,
  );
  const einlassFehler = $derived(
    form && 'feld' in form && form.feld === 'einlass' && 'bereich' in form
      ? { bereich: String(form.bereich), fehler: String(form.fehler), wert: String(form.wert) }
      : null,
  );
  const adresseWert = $derived(
    form && 'wert' in form && typeof form.wert === 'string'
      ? form.wert
      : data.adresse.art === 'eintrag'
        ? (data.adresse.url ?? '')
        : '',
  );
</script>

<svelte:head>
  <title>Datenquelle – Verwaltung – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Datenquellen', href: '/verwaltung/datenquellen' },
    { text: 'Spielplan' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Datenquelle Spielplan</h1>
  <Hilfe thema="verwaltung.datenquelle" name="Datenquelle" />
</div>
<p class="einleitung">
  Der Worker ruft die Spielplan-API alle 5 Minuten ab. Fällt sie aus oder liefert sie unplausible
  Daten, laufen die zuletzt bekannten weiter.
</p>

<section class="karte" aria-labelledby="einstellungen-titel">
  <h2 id="einstellungen-titel">Einstellungen</h2>
  <form method="POST" action="?/adresse" use:enhance novalidate class="formular-zeile">
    <div class="sg-field breit" class:sg-field--error={!!adresseFehler}>
      <label class="sg-field__label" for="adresse">Adresse der Spielplan-API</label>
      <input
        class="sg-field__input"
        id="adresse"
        name="adresse"
        type="url"
        inputmode="url"
        maxlength="1000"
        autocomplete="off"
        spellcheck="false"
        value={adresseWert}
        aria-invalid={adresseFehler ? 'true' : undefined}
        aria-describedby={adresseFehler ? 'fehler-adresse' : 'hilfe-adresse'}
      />
      {#if adresseFehler}<span class="sg-field__hint" id="fehler-adresse">{adresseFehler}</span>
      {:else}<span class="sg-field__hint" id="hilfe-adresse">
          {#if data.adresse.art === 'konfiguration'}Nicht eingetragen: Der Worker nutzt
            <code>SPIELPLAN_URL</code> aus seiner Konfiguration, falls gesetzt.{:else if !data.adresse.url}Abruf
            abgeschaltet.{:else}Leer lassen und speichern schaltet den Abruf ab.{/if}
        </span>{/if}
    </div>
    <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" /> Speichern</button>
  </form>
</section>

<section class="karte" aria-labelledby="einlass-titel">
  <h2 id="einlass-titel">Einlass</h2>
  <p class="sg-meta">
    Die API nennt keinen Einlass. So viele Minuten vor Beginn starten Einträge „Aus dem Spielplan“
    und die verlängerte Abschaltzeit. Ohne Ende in der API gilt eine Vorstellung 3 Stunden.
  </p>
  {#each data.einlass as b (b.id)}
    {@const fehler = einlassFehler?.bereich === b.id ? einlassFehler : null}
    <form method="POST" action="?/einlass" use:enhance novalidate class="formular-zeile">
      <input type="hidden" name="bereich" value={b.id} />
      <div class="sg-field" class:sg-field--error={!!fehler}>
        <label class="sg-field__label" for={`einlass-${b.id}`}>{b.name}: Minuten vor Beginn</label>
        <input
          class="sg-field__input"
          id={`einlass-${b.id}`}
          name="minuten"
          type="number"
          inputmode="numeric"
          min="0"
          max="240"
          step="1"
          required
          value={fehler ? fehler.wert : b.minuten}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={fehler ? `einlass-fehler-${b.id}` : undefined}
        />
        {#if fehler}<span class="sg-field__hint" id={`einlass-fehler-${b.id}`}>
            {fehler.fehler}
          </span>{/if}
      </div>
      <button class="sg-btn sg-btn--secondary">
        <Icon fuer="Einlass speichern" /> Einlass speichern
      </button>
    </form>
  {/each}
</section>

<section class="karte" aria-labelledby="stand-titel">
  <h2 id="stand-titel">Stand</h2>
  {#if data.stand.letzterAbruf}
    <dl class="daten">
      <dt>Letzter Abruf</dt>
      <dd>
        {datumZeit(data.stand.letzterAbruf.zeit)}
        <StatusChip
          status={ERGEBNIS[data.stand.letzterAbruf.ergebnis].status}
          text={ERGEBNIS[data.stand.letzterAbruf.ergebnis].text}
        />
        {#if data.stand.letzterAbruf.meldung}<span class="meldung">
            {data.stand.letzterAbruf.meldung}
          </span>{/if}
      </dd>
      <dt>Letzter erfolgreicher Abruf</dt>
      <dd>{datumZeit(data.stand.letzterGuter)}</dd>
      <dt>Produktionen</dt>
      <dd>{z(data.stand.produktionen)}</dd>
      <dt>Kommende Termine</dt>
      <dd>{z(data.stand.kommendeTermine)}</dd>
    </dl>
  {:else}
    <div class="sg-notice sg-notice--info">
      <span>
        Noch kein Abruf. Der Worker braucht die Adresse der API in <code>SPIELPLAN_URL</code>.
      </span>
    </div>
  {/if}
  <form method="POST" action="?/abrufen" use:enhance class="aktion">
    <button class="sg-btn sg-btn--secondary"><Icon fuer="Jetzt abrufen" /> Jetzt abrufen</button>
  </form>
</section>

<section aria-labelledby="abdeckung-titel">
  <h2 id="abdeckung-titel">Abdeckung je Feld</h2>
  <p class="hinweis">
    Produktionen mit kommenden Terminen und kommende Termine. Die Zuordnung der API-Felder ist fest
    im Programm hinterlegt.
  </p>
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Wie viele Produktionen oder Termine ein Feld haben</caption>
      <thead>
        <tr>
          <th scope="col">Feld</th><th scope="col">Pflicht</th><th scope="col">Genutzt in</th><th
            scope="col"
          >
            Vorhanden
          </th>
        </tr>
      </thead>
      <tbody>
        {#each data.abdeckung as f (f.feld)}
          <tr>
            <th scope="row">{f.feld}</th>
            <td data-label="Pflicht">{f.pflicht ? 'ja' : 'nein'}</td>
            <td data-label="Genutzt in">{f.genutzt}</td>
            <td data-label="Vorhanden">
              {z(f.vorhanden)} von {z(f.von)}
              {#if f.pflicht && f.vorhanden < f.von}
                <StatusChip status="warnung" text={`fehlt bei ${z(f.von - f.vorhanden)}`} />
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>

<section aria-labelledby="vorschau-titel">
  <h2 id="vorschau-titel">Vorschau</h2>
  {#if data.produktionen.length === 0}
    <div class="sg-notice sg-notice--info"><span>Noch keine Produktionen.</span></div>
  {:else}
    <form method="GET" data-sveltekit-replacestate class="formular-zeile">
      <div class="sg-field">
        <label class="sg-field__label" for="produktion">Produktion</label>
        <select class="sg-field__input" id="produktion" name="produktion">
          {#each data.produktionen as p (p.id)}
            <option value={p.id} selected={v?.id === p.id}>
              {p.titel}{p.untertitel ? ` – ${p.untertitel}` : ''}
            </option>
          {/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--secondary"><Icon fuer="Anzeigen" /> Anzeigen</button>
    </form>
    {#if v}
      <dl class="daten" data-testid="vorschau">
        <dt>Titel</dt>
        <dd>{v.titel}</dd>
        <dt>Untertitel</dt>
        <dd>{v.untertitel ?? '–'}</dd>
        <dt>Kategorie</dt>
        <dd>{v.kategorie ?? '–'}{v.sparte ? ` · ${v.sparte}` : ''}</dd>
        <dt>Leitungsteam</dt>
        <dd>
          {#if v.leitung.length === 0}–{:else}
            <ul class="liste">
              {#each v.leitung as r, i (i)}<li>{r.rolle}: {r.namen.join(', ')}</li>{/each}
            </ul>
          {/if}
        </dd>
        <dt>Besetzung</dt>
        <dd>
          {#if v.besetzung.length === 0}–{:else}
            <ul class="liste">
              {#each v.besetzung as r, i (i)}<li>{r.rolle}: {r.namen.join(', ')}</li>{/each}
            </ul>
          {/if}
        </dd>
        <dt>Bild</dt>
        <dd>
          {#if v.bild_url}<span class="umbruch">{v.bild_url}</span>
            <span class="meldung">Foto: {v.bildnachweis ?? 'Bildnachweis fehlt'}</span>
          {:else}–{/if}
        </dd>
        <dt>Pause</dt>
        <dd>{v.pause ?? '–'}</dd>
        <dt>Beschreibung</dt>
        <dd class="beschreibung">{v.beschreibung ?? '–'}</dd>
      </dl>
      <h3>Nächste Termine</h3>
      {#if v.termine.length === 0}
        <p>Keine kommenden Termine.</p>
      {:else}
        <div class="tabelle-rahmen">
          <table>
            <caption class="vh">Nächste Termine der Produktion {v.titel}</caption>
            <thead>
              <tr>
                <th scope="col">Beginn</th><th scope="col">Ende</th><th scope="col">
                  Spielstätte
                </th><th scope="col">Terminart</th><th scope="col">Kartenstatus</th>
              </tr>
            </thead>
            <tbody>
              {#each v.termine as t (t.auff_nr)}
                <tr>
                  <th scope="row">{datumZeit(t.beginn)}</th>
                  <td data-label="Ende">{datumZeit(t.ende)}</td>
                  <td data-label="Spielstätte">{t.spielstaette ?? '–'}</td>
                  <td data-label="Terminart">{t.terminart ?? 'Vorstellung'}</td>
                  <td data-label="Kartenstatus">{t.kartenstatus ?? '–'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  {/if}
</section>

<section aria-labelledby="terminarten-titel">
  <h2 id="terminarten-titel">Terminarten</h2>
  <p class="hinweis">
    Termine einer Art ohne Haken erscheinen auf keiner Folie und schalten keine Bildschirme ein –
    zum Beispiel geschlossene Veranstaltungen. Welche Spielstätten eine Folie oder ein Eintrag
    zeigt, stellst du an der Folie bzw. im Zeitplan ein.
  </p>
  {#if data.terminarten.length === 0}
    <p>Noch keine Terminarten. Sie erscheinen nach dem ersten Abruf.</p>
  {:else}
    <form method="POST" action="?/terminarten" use:enhance={behalten} class="karte">
      <div class="tabelle-rahmen">
        <table>
          <caption class="vh">Terminarten mit Anzahl der Termine und Anzeige</caption>
          <thead>
            <tr>
              <th scope="col">Terminart</th><th scope="col">Termine im letzten Abruf</th><th
                scope="col"
              >
                Anzeigen
              </th>
            </tr>
          </thead>
          <tbody>
            {#each data.terminarten as t, i (t.terminart)}
              <tr>
                <th scope="row">
                  <label for={`terminart-${i}`}>{t.terminart}</label>
                  <input type="hidden" name="bekannt" value={t.terminart} />
                </th>
                <td data-label="Termine im letzten Abruf">{z(t.termine)}</td>
                <td data-label="Anzeigen">
                  <input
                    class="haken"
                    type="checkbox"
                    id={`terminart-${i}`}
                    name="zeigen"
                    value={t.terminart}
                    checked={!t.ausblenden}
                  />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
    </form>
  {/if}
</section>

<section aria-labelledby="protokoll-titel">
  <h2 id="protokoll-titel">Abruf-Protokoll</h2>
  {#if data.protokoll.length === 0}
    <p>Noch keine Abrufe.</p>
  {:else}
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Die letzten Abrufe der Spielplan-API</caption>
        <thead>
          <tr>
            <th scope="col">Zeit</th><th scope="col">Ergebnis</th><th scope="col">Termine</th><th
              scope="col"
            >
              Neu
            </th><th scope="col">Geändert</th><th scope="col">Entfernt</th><th scope="col">
              Meldung
            </th>
          </tr>
        </thead>
        <tbody>
          {#each data.protokoll as a (a.id)}
            <tr>
              <th scope="row">{datumZeit(a.zeit)}</th>
              <td data-label="Ergebnis">
                <StatusChip status={ERGEBNIS[a.ergebnis].status} text={ERGEBNIS[a.ergebnis].text} />
              </td>
              <td data-label="Termine">{z(a.termine)}</td>
              <td data-label="Neu">{z(a.neu)}</td>
              <td data-label="Geändert">{z(a.geaendert)}</td>
              <td data-label="Entfernt">{z(a.entfernt)}</td>
              <td data-label="Meldung">{a.meldung ?? '–'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  .daten {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  .daten dt {
    color: var(--ink-muted);
    font-weight: 600;
  }
  .daten dd {
    margin: 0;
    min-width: 0;
  }
  section + section {
    margin-top: var(--space-6);
  }
  .breit {
    flex: 1 1 28rem;
  }
  .aktion {
    margin-top: var(--space-4);
  }
  .meldung {
    display: block;
    color: var(--ink-secondary);
  }
  .hinweis {
    color: var(--ink-secondary);
    margin-bottom: var(--space-3);
  }
  .liste {
    margin: 0;
    padding-left: var(--space-4);
  }
  .beschreibung {
    white-space: pre-line;
  }
  .umbruch {
    overflow-wrap: anywhere;
  }
  input.haken {
    width: 24px;
    height: 24px;
    accent-color: var(--accent);
  }
</style>
