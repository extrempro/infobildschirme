<script lang="ts">
  import { MONTAGEN, MONTAGE_WERTE } from '#lib/montage.ts';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const b = $derived(data.bildschirm);

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  $effect(() => {
    if (page.url.searchParams.has('gekoppelt')) toast.show('Bildschirm gekoppelt.');
  });

  // While a command waits for its result, refresh briefly (at most 20 s).
  const wartet = $derived(
    data.befehle.some((x) => x.status === 'offen' || x.status === 'gesendet'),
  );
  $effect(() => {
    if (!wartet) return;
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      if (n > 10) clearInterval(t);
      void invalidateAll();
    }, 2000);
    return () => clearInterval(t);
  });

  const BEFEHL_TEXT = {
    neu_laden: 'Seite neu laden',
    neu_starten: 'Player neu starten',
    identifizieren: 'Identifizieren',
    screenshot: 'Screenshot',
    logs: 'Logs',
  } as const;
  const ERGEBNIS_TEXT = {
    offen: 'Wartet',
    gesendet: 'Gesendet',
    ok: 'Ausgeführt',
    fehler: 'Fehler',
    nicht_zugestellt: 'Nicht zugestellt',
  } as const;
</script>

<svelte:head>
  <title>{b.name} – Bildschirme – Infobildschirme</title>
</svelte:head>

<p><a href="/bildschirme">Zurück zur Liste</a></p>
<div class="kopfzeile">
  <h1>{b.name}</h1>
  <StatusChip status={b.status} text={b.statusText} />
</div>
<p class="einleitung">
  {b.kuerzel} · {b.gruppe ?? 'ohne Gruppe'} · {b.standort}{#if data.darfDiagnose}
    · <a href={`/bildschirme/${b.id}/diagnose`}>Diagnose öffnen</a>{/if}
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}
{#if b.gruende.length}
  <div class="sg-notice sg-notice--warn abstand">
    <span><strong>Warnung:</strong> {b.gruende.join(', ')}</span>
  </div>
{/if}
{#if b.gesperrt}
  <div class="sg-notice sg-notice--error abstand">
    <span>
      Das Gerät dieses Bildschirms ist gesperrt. Ein neues Gerät kommt über „Gerät tauschen“ dazu
      (folgt).
    </span>
  </div>
{/if}

<div class="raster">
  <section class="karte" aria-labelledby="fakten-titel">
    <h2 id="fakten-titel">Fakten</h2>
    <dl class="daten">
      <dt>Montage</dt>
      <dd>{MONTAGEN[b.montage].text}</dd>
      <dt>Auflösung</dt>
      <dd>{b.aufloesung}</dd>
      <dt>Letzte Meldung</dt>
      <dd>{datumZeit(b.letzteMeldung)}</dd>
      <dt>Temperatur</dt>
      <dd>{b.temperatur !== null ? `${Math.round(b.temperatur)} °C` : '–'}</dd>
      <dt>Speicher belegt</dt>
      <dd>{b.speicher !== null ? `${Math.round(b.speicher)} %` : '–'}</dd>
      <dt>Signal</dt>
      <dd>{b.signal !== null ? `${b.signal} dBm` : '–'}</dd>
      <dt>Player-Version</dt>
      <dd>{b.version ?? '–'}</dd>
    </dl>
  </section>

  <section class="karte" aria-labelledby="geraet-titel">
    <h2 id="geraet-titel">Gerät und Zertifikat</h2>
    {#if b.geraet}
      <dl class="daten">
        <dt>Gültig bis</dt>
        <dd>{datum(b.geraet.gueltigBis)}</dd>
        <dt>Erneuerung ab</dt>
        <dd>{datum(b.geraet.erneuerungAb)}</dd>
        <dt>Gerätekennung</dt>
        <dd><code>{b.geraet.kennung}</code></dd>
        <dt>Gekoppelt am</dt>
        <dd>{datumZeit(b.geraet.gekoppeltAm)}</dd>
      </dl>
    {:else}
      <p class="sg-meta">Kein aktives Gerät.</p>
    {/if}
    {#if data.darfSperren}
      <div class="oben">
        <Bestaetigen
          knopf="Gerät sperren"
          titel="Gerät sperren?"
          text={`Das Zertifikat von ${b.name} wird widerrufen. Das Gerät wird sofort getrennt und kann sich nicht mehr verbinden.`}
          bestaetigen="Sperren"
          action="?/sperren"
        />
      </div>
    {/if}
  </section>

  {#if data.gruppen.length > 0}
    <section class="karte" aria-labelledby="gruppe-titel">
      <h2 id="gruppe-titel">Gruppe</h2>
      <form method="POST" action="?/gruppe" use:enhance>
        <div class="sg-field">
          <label class="sg-field__label" for="gruppe">Gruppe des Bildschirms</label>
          <select
            class="sg-field__input"
            id="gruppe"
            name="gruppe"
            aria-describedby="gruppe-hinweis"
          >
            {#each data.gruppen as g (g.id)}
              <option value={g.id} selected={g.id === b.gruppeId}>{g.name}</option>
            {/each}
          </select>
          <span class="sg-field__hint" id="gruppe-hinweis">
            Die Gruppe bestimmt, welche Zeitpläne der Bildschirm zeigt.
          </span>
        </div>
        <button class="sg-btn sg-btn--primary">Speichern</button>
      </form>
    </section>
  {/if}

  {#if data.darfMontage}
    <section class="karte" aria-labelledby="montage-titel">
      <h2 id="montage-titel">Montage</h2>
      <form method="POST" action="?/montage" use:enhance>
        <fieldset class="montage" aria-describedby="montage-hinweis">
          <legend class="sg-field__label">Wie hängt das Display?</legend>
          {#each MONTAGE_WERTE as m (m)}
            <label class="haken">
              <input type="radio" name="montage" value={m} checked={m === b.montage} />
              {MONTAGEN[m].text}
            </label>
          {/each}
          <span class="sg-field__hint" id="montage-hinweis">
            Der Player dreht die Anzeige selbst. Steht das Bild auf dem Kopf, die andere Variante
            wählen.
          </span>
        </fieldset>
        <button class="sg-btn sg-btn--primary">Speichern</button>
      </form>
    </section>
  {/if}
</div>

{#if data.darfSteuern}
  <section class="karte" aria-labelledby="befehle-titel">
    <h2 id="befehle-titel">Befehle</h2>
    <form method="POST" action="?/befehl" class="knoepfe" use:enhance>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="neu_laden">
        Seite neu laden
      </button>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="neu_starten">
        Player neu starten
      </button>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="identifizieren">
        Identifizieren
      </button>
    </form>
  </section>
{/if}

{#if data.befehle.length}
  <h2>Letzte Befehle</h2>
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Letzte Befehle mit Ergebnis</caption>
      <thead>
        <tr>
          <th scope="col">Befehl</th><th scope="col">Gesendet</th><th scope="col">Ergebnis</th>
        </tr>
      </thead>
      <tbody>
        {#each data.befehle as x (x.id)}
          <tr>
            <th scope="row">{BEFEHL_TEXT[x.art]}</th>
            <td data-label="Gesendet">{datumZeit(x.erstellt_am)}</td>
            <td data-label="Ergebnis">
              {ERGEBNIS_TEXT[x.status]}{#if x.meldung}<span class="sg-meta block">
                  {x.meldung}
                </span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

{#if data.darfAusmustern}
  <section class="karte" aria-labelledby="ausmustern-titel">
    <h2 id="ausmustern-titel">Ausmustern</h2>
    <p class="sg-meta">
      Für Bildschirme, die abgebaut werden. Das Gerät wird gesperrt, der Bildschirm verschwindet aus
      Listen, Gruppen und Zeitplänen. Das Protokoll bleibt erhalten. Ein neues Gerät wird als neuer
      Bildschirm gekoppelt.
    </p>
    <Bestaetigen
      knopf="Bildschirm ausmustern"
      titel="Bildschirm ausmustern?"
      text={`${b.name} (${b.kuerzel}) wird ausgemustert und sein Gerät gesperrt. Das lässt sich in der Verwaltung nicht rückgängig machen.`}
      bestaetigen="Ausmustern"
      action="?/ausmustern"
    />
  </section>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .oben {
    margin-top: var(--space-4);
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: var(--space-4);
  }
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
  }
  .montage {
    margin: 0 0 var(--space-3);
    padding: 0;
    border: 0;
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
