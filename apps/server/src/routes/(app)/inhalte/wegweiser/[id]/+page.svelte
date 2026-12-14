<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Umzug from '#lib/components/Umzug.svelte';
  import LiveVorschau from '#lib/components/LiveVorschau.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import SymbolIcon from '#lib/components/SymbolIcon.svelte';
  import TageWahl from '#lib/components/TageWahl.svelte';
  import OrteWahl from '#lib/components/OrteWahl.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  afterNavigate(() => {
    if (page.url.searchParams.has('gespeichert')) toast.show('Aufbau gespeichert.');
  });

  const regelForm = $derived(
    form && 'form' in form && form.form === 'regel' && 'werte' in form && form.werte
      ? { ...form, werte: form.werte }
      : null,
  );
  const feld = $derived(regelForm?.feld ?? null);
  const abForm = $derived(form && 'form' in form && form.form === 'abschaltzeit' ? form : null);
  const abFeld = $derived(abForm?.feld ?? null);
  const fehler = $derived(form && 'fehler' in form && !regelForm && !abForm ? form.fehler : null);
  // svelte-ignore state_referenced_locally
  let abModus = $state(data.abschaltung.modus);
  const abWerte = $derived(
    (abForm && 'abWerte' in abForm ? abForm.abWerte : undefined) ?? data.abschaltung,
  );
  // svelte-ignore state_referenced_locally
  let abVerlaengern = $state(data.abschaltung.verlaengern);
  // svelte-ignore state_referenced_locally
  let art = $state(regelForm?.werte.art === 'vorstellung' ? 'vorstellung' : 'zeit');
  let zeitplanOffen = $state(false);
  $effect(() => {
    if (regelForm) zeitplanOffen = true;
  });

  const b = $derived(data.bildschirm);
  const mitRegeln = $derived(
    data.ebenen.flatMap((e) =>
      e.seiten.flatMap((s) =>
        s.symbole
          .filter((x) => x.regeln.length > 0)
          .map((x) => ({ ...x, ebene: e.titel, seite: s.text })),
      ),
    ),
  );
  // keeps „Gilt für“ after an action (the query of the action URL replaces the page's)
  const aktion = (name: string) => (b ? `?bildschirm=${b.id}&/${name}` : `?/${name}`);
  const link = (id: string | null) =>
    `/inhalte/wegweiser/${data.wegweiser.id}${id ? `?bildschirm=${id}` : ''}`;
</script>

<svelte:head>
  <title>{data.wegweiser.name} – Wegweiser – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    ...(data.nurSchalten ? [] : [{ text: 'Inhalte', href: '/inhalte' }]),
    { text: 'Wegweiser', href: '/inhalte/wegweiser' },
    { text: data.wegweiser.name },
  ]}
/>
<div class="kopf">
  <div>
    <div class="mit-hilfe">
      <h1>{data.wegweiser.name}</h1>
      <Hilfe thema="wegweiser.schalten" name="Wegweiser schalten" />
    </div>
    <p class="sg-meta">{data.wegweiser.kuerzel} · {data.wegweiser.bereich}</p>
  </div>
  {#if data.darfBearbeiten}
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/wegweiser/${data.wegweiser.id}/bearbeiten`}>
      <Icon fuer="Aufbau bearbeiten" />Aufbau bearbeiten
    </a>
  {/if}
</div>

{#if fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<div class="raster">
  <section class="karte schalt-spalte" aria-labelledby="schalten-titel">
    <h2 id="schalten-titel" class="vh">Symbole schalten</h2>
    <form method="GET" class="gilt" data-ohne-schutz>
      <label class="sg-field__label" for="gilt-fuer">Gilt für</label>
      <select class="sg-field__input" id="gilt-fuer" name="bildschirm">
        <option value="" selected={!b}>Alle Bildschirme</option>
        {#each data.bildschirme as x (x.id)}
          <option value={x.id} selected={b?.id === x.id}>
            {x.name}{x.abweichungen > 0 ? ` · ${x.abweichungen} abweichend` : ''}
          </option>
        {/each}
      </select>
      <button class="sg-btn sg-btn--secondary"><Icon fuer="Anzeigen" /> Anzeigen</button>
      <span class="sg-meta">
        {b
          ? `Gilt nur für „${b.name}“. „Wie alle“ nimmt die Abweichung zurück.`
          : 'Ein Klick schaltet sofort, bis du zurückschaltest.'}
      </span>
    </form>

    {#if data.leer}
      <div class="sg-notice sg-notice--info">
        <span>
          Noch keine Symbole.{data.darfBearbeiten
            ? ' Lege sie unter „Aufbau bearbeiten“ an.'
            : ' Die Redaktion legt sie an.'}
        </span>
      </div>
    {:else}
      <div class="tabelle-rahmen">
        <table class="schalt">
          <caption class="vh">
            Symbole je Ebene und Seite; der Schalter zeigt, ob das Symbol jetzt an ist
          </caption>
          <thead>
            <tr>
              <th scope="col">Ebene</th>
              <th scope="col">Links</th>
              <th scope="col">Mitte</th>
              <th scope="col">Rechts</th>
            </tr>
          </thead>
          <tbody>
            {#each data.ebenen as e (e.id)}
              <tr>
                <th scope="row">{e.titel}</th>
                {#each e.seiten as s (s.seite)}
                  <td data-label={s.text}>
                    {#each s.symbole as x (x.id)}
                      {@const zurueck = b
                        ? x.abweichung !== null
                        : x.zustand !== 'plan' && x.regeln.length > 0}
                      <form
                        method="POST"
                        action={aktion('schalten')}
                        class="symbol"
                        data-ohne-schutz
                        use:enhance={() =>
                          async ({ update }) =>
                            update({ reset: false, invalidateAll: true })}
                        data-testid={`symbol-${e.titel}-${x.art}`}
                      >
                        <input type="hidden" name="symbol" value={x.id} />
                        <input type="hidden" name="bildschirm" value={b?.id ?? ''} />
                        <button
                          class="kipp"
                          class:aus={!x.an}
                          name="wert"
                          value={x.an ? 'aus' : 'an'}
                          aria-pressed={x.an}
                        >
                          <SymbolIcon art={x.art} aus={!x.an} />
                          <span class="name">{x.text}</span>
                          {#if x.zustand === 'plan' && !(b && x.abweichung)}
                            <span class="zp">· Zeitplan</span>
                          {/if}
                          <span class="vh">({e.titel}, {s.text.toLowerCase()})</span>
                          <span class="sw" aria-hidden="true"></span>
                        </button>
                        {#if zurueck}
                          <button
                            class="zurueck"
                            name="wert"
                            value="plan"
                            aria-label={`${x.text} (${e.titel}, ${s.text.toLowerCase()}): ${b ? 'Wie alle' : 'Zeitplan folgen'}`}
                          >
                            {b ? 'Wie alle' : 'Zeitplan folgen'}
                          </button>
                        {/if}
                      </form>
                    {:else}
                      <span class="leer" aria-label="kein Symbol">–</span>
                    {/each}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="legende">
        <span>Schalter rechts = an</span>
        <span>Blass und durchgestrichen = aus</span>
        <span>„· Zeitplan“ = folgt dem Zeitplan; ein Klick schaltet von Hand</span>
      </p>
    {/if}

    {#if b && data.bildschirme.find((x) => x.id === b.id)?.abweichungen}
      <form
        method="POST"
        action={aktion('angleichen')}
        use:enhance={behalten}
        data-ohne-schutz
        class="abstand-oben"
      >
        <input type="hidden" name="bildschirm" value={b.id} />
        <button class="sg-btn sg-btn--secondary">
          <Icon fuer="„“ angleichen" /> „{b.name}“ angleichen
        </button>
        <span class="sg-meta">Entfernt alle Abweichungen dieses Bildschirms.</span>
      </form>
    {/if}
  </section>

  <section class="karte vorschau-spalte" aria-labelledby="vorschau-titel">
    <h2 id="vorschau-titel">Vorschau</h2>
    <p class="sg-meta">
      {b ? `So zeigt „${b.name}“ den Wegweiser jetzt.` : 'So sieht der Wegweiser jetzt aus.'}
    </p>
    <div class="vorschau">
      <Geraet>
        <LiveVorschau
          id={`${data.wegweiser.id}/${b?.id ?? 'alle'}`}
          ausrichtung="hoch"
          name={data.wegweiser.name}
          quelle="wegweiser"
        />
      </Geraet>
    </div>
  </section>
</div>

<section class="karte" aria-labelledby="zeitplaene-titel">
  <h2 id="zeitplaene-titel">Zeitpläne</h2>
  <p class="sg-meta">
    Ein Symbol mit Zeitplan ist nur zu diesen Zeiten an – zum Beispiel die Bar an Vorstellungstagen
    ab 18:00 oder die Garderobe um Vorstellungen herum.
  </p>
  {#if mitRegeln.length === 0}
    <p>Noch keine Zeitpläne.</p>
  {:else}
    <ul class="regeln">
      {#each mitRegeln as x (x.id)}
        <li>
          <strong>{x.text}</strong>
          <span class="sg-meta">({x.ebene}, {x.seite.toLowerCase()})</span>
          {#if x.zustand !== 'plan'}
            <span class="sg-chip sg-chip--warn">von Hand {x.zustand === 'an' ? 'an' : 'aus'}</span>
          {/if}
          <ul>
            {#each x.regeln as r (r.id)}
              <li class="regel">
                {r.text}
                <form
                  method="POST"
                  action={aktion('regelLoeschen')}
                  use:enhance={behalten}
                  data-ohne-schutz
                >
                  <input type="hidden" name="regel" value={r.id} />
                  <button
                    class="sg-btn sg-btn--ghost"
                    aria-label={`Zeitplan „${r.text}“ von ${x.text} entfernen`}
                  >
                    <Icon fuer="Entfernen" />Entfernen
                  </button>
                </form>
              </li>
            {/each}
          </ul>
        </li>
      {/each}
    </ul>
  {/if}

  {#if !data.leer}
    <p>
      <button
        type="button"
        class="sg-btn sg-btn--secondary"
        aria-expanded={zeitplanOffen}
        aria-controls="zeitplan-form"
        onclick={() => (zeitplanOffen = !zeitplanOffen)}
      >
        <Icon fuer="Zeitplan hinzufügen" />Zeitplan hinzufügen
      </button>
    </p>
    {#if zeitplanOffen}
      <form
        method="POST"
        action={aktion('regel')}
        class="regel-form"
        id="zeitplan-form"
        use:enhance={behalten}
      >
        {#if regelForm && !feld}
          <div class="sg-notice sg-notice--error" role="alert"><span>{regelForm.fehler}</span></div>
        {/if}
        <div class="sg-field" class:sg-field--error={feld === 'symbol'}>
          <label class="sg-field__label" for="regel-symbol">Symbol</label>
          <select class="sg-field__input" id="regel-symbol" name="symbol" required>
            {#each data.ebenen as e (e.id)}
              <optgroup label={e.titel}>
                {#each e.seiten as s (s.seite)}
                  {#each s.symbole as x (x.id)}
                    <option value={x.id} selected={regelForm?.werte.symbol === x.id}>
                      {x.text} ({s.text.toLowerCase()})
                    </option>
                  {/each}
                {/each}
              </optgroup>
            {/each}
          </select>
        </div>
        <fieldset class="art">
          <legend class="sg-field__label">Wann ist das Symbol an?</legend>
          <label class="haken">
            <input type="radio" name="art" value="zeit" bind:group={art} /> Zu festen Zeiten
          </label>
          <label class="haken">
            <input type="radio" name="art" value="vorstellung" bind:group={art} /> Um Vorstellungen herum
          </label>
        </fieldset>
        {#if art === 'zeit'}
          <TageWahl id="regel" wert={regelForm?.werte.tage_wahl || 'taeglich'} />
          {#if feld === 'tage'}<p class="sg-field__hint fehler" id="fehler-tage">
              {regelForm?.fehler}
            </p>{/if}
          <div class="zeiten">
            <div class="sg-field" class:sg-field--error={feld === 'von'}>
              <label class="sg-field__label" for="regel-von">Von</label>
              <input
                class="sg-field__input"
                type="time"
                id="regel-von"
                name="von"
                required
                value={regelForm?.werte.von || '18:00'}
                aria-invalid={feld === 'von' ? 'true' : undefined}
                aria-describedby={feld === 'von' ? 'fehler-von' : undefined}
              />
              {#if feld === 'von'}<span class="sg-field__hint" id="fehler-von">
                  {regelForm?.fehler}
                </span>{/if}
            </div>
            <div class="sg-field" class:sg-field--error={feld === 'bis'}>
              <label class="sg-field__label" for="regel-bis">Bis</label>
              <input
                class="sg-field__input"
                type="time"
                id="regel-bis"
                name="bis"
                required
                value={regelForm?.werte.bis || '23:00'}
                aria-invalid={feld === 'bis' ? 'true' : undefined}
                aria-describedby={feld === 'bis' ? 'fehler-bis' : 'hilfe-bis'}
              />
              {#if feld === 'bis'}
                <span class="sg-field__hint" id="fehler-bis">{regelForm?.fehler}</span>
              {:else}
                <span class="sg-field__hint" id="hilfe-bis">00:00 heißt bis Mitternacht.</span>
              {/if}
            </div>
          </div>
        {:else}
          <div class="sg-field">
            <label class="sg-field__label" for="regel-ort">Spielstätte</label>
            <select class="sg-field__input" id="regel-ort" name="spielstaette">
              <option value="">Alle Spielstätten</option>
              {#each data.spielstaetten as o (o)}
                <option value={o} selected={regelForm?.werte.spielstaette === o}>{o}</option>
              {/each}
            </select>
          </div>
          <div class="zeiten">
            <div class="sg-field" class:sg-field--error={feld === 'vorlauf_min'}>
              <label class="sg-field__label" for="regel-vorlauf">Minuten vor Beginn</label>
              <input
                class="sg-field__input"
                type="number"
                min="0"
                max="600"
                id="regel-vorlauf"
                name="vorlauf_min"
                required
                value={regelForm?.werte.vorlauf_min || '60'}
                aria-invalid={feld === 'vorlauf_min' ? 'true' : undefined}
                aria-describedby={feld === 'vorlauf_min' ? 'fehler-vorlauf' : undefined}
              />
              {#if feld === 'vorlauf_min'}
                <span class="sg-field__hint" id="fehler-vorlauf">{regelForm?.fehler}</span>
              {/if}
            </div>
            <div class="sg-field" class:sg-field--error={feld === 'nachlauf_min'}>
              <label class="sg-field__label" for="regel-nachlauf">Minuten nach Ende</label>
              <input
                class="sg-field__input"
                type="number"
                min="0"
                max="600"
                id="regel-nachlauf"
                name="nachlauf_min"
                required
                value={regelForm?.werte.nachlauf_min || '30'}
                aria-invalid={feld === 'nachlauf_min' ? 'true' : undefined}
                aria-describedby={feld === 'nachlauf_min' ? 'fehler-nachlauf' : undefined}
              />
              {#if feld === 'nachlauf_min'}
                <span class="sg-field__hint" id="fehler-nachlauf">{regelForm?.fehler}</span>
              {/if}
            </div>
          </div>
        {/if}
        <div class="knoepfe">
          <button class="sg-btn sg-btn--primary">
            <Icon fuer="Zeitplan anlegen" /> Zeitplan anlegen
          </button>
        </div>
      </form>
    {/if}
  {/if}
</section>

{#if data.darfBearbeiten}
  <section class="karte" aria-labelledby="abschaltzeit-titel">
    <h2 id="abschaltzeit-titel">Abschaltzeit</h2>
    <p class="sg-meta">
      Gilt für alle Bildschirme, die diesen Wegweiser zeigen. Ein Notfall schaltet sie auch dann
      ein.
    </p>
    <form method="POST" action={aktion('abschaltzeit')} class="regel-form" use:enhance={behalten}>
      <fieldset class="art">
        <legend class="sg-field__label">Wann sind die Bildschirme aus?</legend>
        <label class="haken">
          <input type="radio" name="modus" value="gruppe" bind:group={abModus} />
          Wie die Gruppe
        </label>
        {#if abModus === 'gruppe'}
          <p class="sg-meta einrueck" data-testid="abschalt-gruppen">
            {#if data.gruppen.length === 0}
              Noch kein Bildschirm zeigt diesen Wegweiser.
            {:else}
              {#each data.gruppen as g, i (g.name)}{i > 0 ? ' · ' : ''}{g.name}: {g.text}{/each}
            {/if}
          </p>
        {/if}
        <label class="haken">
          <input type="radio" name="modus" value="eigen" bind:group={abModus} />
          Eigene Zeit
        </label>
        <label class="haken">
          <input type="radio" name="modus" value="keine" bind:group={abModus} />
          Keine Abschaltzeit (immer an)
        </label>
      </fieldset>
      {#if abModus === 'eigen'}
        <div class="zeiten">
          <div class="sg-field" class:sg-field--error={abFeld === 'aus_ab'}>
            <label class="sg-field__label" for="ab-aus">Aus ab</label>
            <input
              class="sg-field__input"
              type="time"
              id="ab-aus"
              name="aus_ab"
              required
              value={abWerte.aus_ab || '23:00'}
              aria-invalid={abFeld === 'aus_ab' ? 'true' : undefined}
              aria-describedby={abFeld === 'aus_ab' ? 'fehler-ab-aus' : undefined}
            />
            {#if abFeld === 'aus_ab'}<span class="sg-field__hint" id="fehler-ab-aus">
                {abForm?.fehler}
              </span>{/if}
          </div>
          <div class="sg-field" class:sg-field--error={abFeld === 'an_um'}>
            <label class="sg-field__label" for="ab-an">An um</label>
            <input
              class="sg-field__input"
              type="time"
              id="ab-an"
              name="an_um"
              required
              value={abWerte.an_um || '07:00'}
              aria-invalid={abFeld === 'an_um' ? 'true' : undefined}
              aria-describedby={abFeld === 'an_um' ? 'fehler-ab-an' : undefined}
            />
            {#if abFeld === 'an_um'}<span class="sg-field__hint" id="fehler-ab-an">
                {abForm?.fehler}
              </span>{/if}
          </div>
        </div>
        <label class="haken">
          <input type="checkbox" name="wochenende" checked={abWerte.wochenende} />
          Am Wochenende ganz aus
        </label>
        <label class="haken">
          <input type="checkbox" name="verlaengern" bind:checked={abVerlaengern} />
          Bei Vorstellungen an (ab Einlass bis 30 Minuten nach dem Ende)
        </label>
        {#if abVerlaengern}
          <OrteWahl
            id="ab-orte"
            name="abschalt_spielstaette"
            legende="Vorstellungen in"
            orte={[...new Set([...data.spielstaetten, ...abWerte.spielstaetten])].sort()}
            gewaehlt={abWerte.spielstaetten}
            hinweis="Nur Vorstellungen dieser Spielstätten schalten die Bildschirme ein."
            fehler={abFeld === 'abschalt_spielstaette' ? abForm?.fehler : null}
          />
        {/if}
      {:else if abModus === 'keine'}
        <div class="sg-notice sg-notice--info">
          <span>
            Rund um die Uhr an kostet Strom und Lebensdauer; bei festen Bildern kann sich das Bild
            je nach Display einbrennen.
          </span>
        </div>
      {/if}
      {#if abForm && !abFeld}
        <div class="sg-notice sg-notice--error" role="alert"><span>{abForm.fehler}</span></div>
      {/if}
      <div class="knoepfe">
        <button class="sg-btn sg-btn--primary">
          <Icon fuer="Abschaltzeit speichern" /> Abschaltzeit speichern
        </button>
      </div>
    </form>
  </section>
{/if}

<section class="karte" aria-labelledby="bildschirme-titel">
  <h2 id="bildschirme-titel">Bildschirme</h2>
  {#if data.bildschirme.length === 0}
    <p>
      Noch kein Bildschirm zeigt diesen Wegweiser. Die Verwaltung ordnet ihn auf der Seite des
      Bildschirms unter „Anzeige“ zu.
    </p>
  {:else}
    <ul class="liste">
      {#each data.bildschirme as x (x.id)}
        <li>
          {x.name}
          {#if x.abweichungen > 0}
            <span class="sg-chip sg-chip--warn">{x.abweichungen} abweichend</span>
            <a class="sg-link--mehr" href={link(x.id)}>Abweichungen ansehen</a>
          {:else}
            <span class="sg-chip sg-chip--ok">wie alle</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if data.darfBearbeiten}
  {#if data.umzug}
    <Umzug daten={data.umzug} name={data.wegweiser.name} art="der Wegweiser" {form} />
  {/if}

  <section class="karte" aria-labelledby="loeschen-titel">
    <h2 id="loeschen-titel">Wegweiser löschen</h2>
    <p class="sg-meta">Geht nur, wenn kein Bildschirm ihn mehr zeigt.</p>
    <Bestaetigen
      knopf="Wegweiser löschen"
      titel="Wegweiser löschen?"
      text={`„${data.wegweiser.name}“ mit allen Ebenen und Zeitplänen wird gelöscht.`}
      bestaetigen="Löschen"
      action="?/loeschen"
    />
  </section>
{/if}

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .kopf h1 {
    margin: 0;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .abstand-oben {
    margin-top: var(--space-3);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(14rem, 18rem);
    gap: var(--space-5);
    align-items: start;
    margin-bottom: var(--space-5);
  }
  @media (max-width: 56rem) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
    .vorschau {
      max-width: 12rem;
    }
  }
  h2 {
    margin: 0 0 var(--space-1);
  }
  .vorschau {
    margin-top: var(--space-2);
    padding: var(--space-2);
  }
  .gilt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-3);
  }
  .gilt select {
    width: auto;
    min-width: 14rem;
  }
  .schalt {
    width: 100%;
    border-collapse: collapse;
  }
  .schalt th,
  .schalt td {
    padding: var(--space-1) var(--space-2);
    border-top: 1px solid var(--line);
    vertical-align: middle;
    text-align: left;
  }
  .schalt thead th {
    border-top: 0;
    font-size: var(--type-label-size);
    font-weight: 600;
    color: var(--ink-secondary);
  }
  @media (min-width: 641px) {
    .schalt tbody th {
      white-space: nowrap;
      width: 1%;
      padding-right: var(--space-4);
    }
  }
  .symbol {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    margin: 2px var(--space-1) 2px 0;
  }
  .kipp {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    padding: 0 var(--space-2) 0 var(--space-1);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: none;
    font: inherit;
    color: var(--ink);
    cursor: pointer;
  }
  .kipp:hover {
    background: var(--surface-subtle);
  }
  .kipp.aus .name {
    color: var(--ink-muted);
  }
  .zp {
    font-size: var(--type-meta-size);
    color: var(--accent-strong);
  }
  .sw {
    width: 32px;
    height: 18px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    position: relative;
    flex: none;
  }
  .sw::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 16px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--ink-inverse);
  }
  .kipp.aus .sw {
    background: var(--line-control);
  }
  .kipp.aus .sw::after {
    left: 2px;
  }
  .zurueck {
    min-height: 44px;
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--type-meta-size);
    color: var(--accent-strong);
    text-decoration: underline;
    cursor: pointer;
  }
  .leer {
    color: var(--line-control);
  }
  .legende {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin: var(--space-2) 0 0;
    font-size: var(--type-meta-size);
    color: var(--ink-secondary);
  }
  .karte {
    margin-bottom: var(--space-4);
  }
  .regeln,
  .liste {
    margin: var(--space-2) 0;
    padding-left: var(--space-5);
    display: grid;
    gap: var(--space-2);
  }
  .regel {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .regel-form {
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
  }
  .art {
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
  .zeiten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
  }
  .fehler {
    margin: 0;
  }
  .einrueck {
    margin: 0 0 var(--space-2) var(--space-6);
  }
  .knoepfe {
    display: flex;
    gap: var(--space-2);
  }
</style>
