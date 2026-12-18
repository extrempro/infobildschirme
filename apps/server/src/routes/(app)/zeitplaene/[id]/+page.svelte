<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import WiedergabeKarte from '#lib/components/WiedergabeKarte.svelte';
  import HinweiseKarte from '#lib/components/HinweiseKarte.svelte';
  import Format from '#lib/components/Format.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import OrteWahl from '#lib/components/OrteWahl.svelte';
  import { lage } from '#lib/lage.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import TageWahl from '#lib/components/TageWahl.svelte';
  import ZeitBalken from '#lib/components/ZeitBalken.svelte';
  import ZeitLegende from '#lib/components/ZeitLegende.svelte';
  import { EINTRAG_ART_TEXT, kalenderText, tageText, zeitText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  type Art = 'fest' | 'spielplan' | 'sonder';
  const ARTEN: Art[] = ['fest', 'spielplan', 'sonder'];
  const ART_KNOPF: Record<Art, string> = {
    fest: 'Feste Uhrzeit',
    spielplan: 'Bei Vorstellung',
    sonder: 'Sonder (ein Datum)',
  };
  const HINWEIS: Record<Art, string> = {
    fest: 'An den gewählten Tagen. Ein Ende vor dem Beginn läuft über Mitternacht, 00:00 ist Mitternacht.',
    spielplan:
      'An den gewählten Tagen mit Vorstellung in den gewählten Spielstätten: ab Einlass bis zum Vorstellungsende. Ohne Vorstellung gilt der übrige Zeitplan.',
    sonder:
      'Nur an diesem Datum, auch in der Abschaltzeit. Geht vor allen anderen Einträgen. 00:00 als Ende ist Mitternacht.',
  };

  type Fehler = { form: string; feld: string; fehler: string; werte?: unknown };
  const f = $derived(
    form && 'form' in form && 'fehler' in form ? (form as unknown as Fehler) : null,
  );
  const eintragFehler = $derived(f?.form === 'eintrag' ? f : null);
  const abschaltFehler = $derived(f?.form === 'abschaltzeit' ? f : null);
  const wiedergabeFehler = $derived(f?.form === 'wiedergabe' ? f.fehler : null);
  const hinweiseFehler = $derived(f?.form === 'hinweise' ? f.fehler : null);
  const listenFehler = $derived(f?.form === 'liste' ? f.fehler : null);
  type Werte = NonNullable<PageData['panel']>['werte'];
  const werte = $derived((eintragFehler?.werte as Werte | undefined) ?? data.panel?.werte ?? null);
  const fehlerAm = (feld: string) => (eintragFehler?.feld === feld ? eintragFehler.fehler : null);

  // The kind switches the fields at once; the preview follows from the address.
  // svelte-ignore state_referenced_locally
  let art: Art = $state(data.panel?.werte.art ?? 'fest');
  $effect(() => {
    if (werte) art = werte.art;
  });

  /** Address of this page without the panel (closing it, after saving). */
  const ohnePanel = $derived(`/zeitplaene/${data.gruppe.id}?woche=${data.montag}`);
  const panelParam = $derived(
    data.panel?.art === 'bearbeiten' ? `bearbeiten=${data.panel.id}` : 'neu=1',
  );

  let formular: HTMLFormElement | undefined = $state();
  let warten: ReturnType<typeof setTimeout> | undefined;
  let laufend: Promise<void> = Promise.resolve();
  /** Shows the entry dashed in the week while typing. */
  function vorschauNachladen() {
    clearTimeout(warten);
    warten = setTimeout(() => {
      if (!formular) return;
      const teile: string[] = [];
      for (const [k, v] of new FormData(formular)) {
        if (typeof v === 'string' && k !== 'eintrag') {
          teile.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
        }
      }
      const p = teile.join('&');
      laufend = goto(`?${panelParam}&${p}`, { reset: false, replace: true });
    }, 400);
  }

  const wann = (e: PageData['eintraege'][number]) =>
    e.art === 'sonder' && e.datum
      ? `Nur ${kalenderText(e.datum)} · ${zeitText(e.von!, e.bis!)}`
      : e.art === 'spielplan'
        ? `${tageText(e.tage ?? [])} bei Vorstellung in ${e.spielstaetten.length ? e.spielstaetten.join(', ') : '– (keine Spielstätte)'} · Einlass bis Ende`
        : `${tageText(e.tage ?? [])} · ${zeitText(e.von!, e.bis!)}`;

  let abschaltOffen = $state(false);
  $effect(() => {
    if (abschaltFehler) abschaltOffen = true;
  });
  // svelte-ignore state_referenced_locally
  let abschaltModus: 'keine' | 'zeit' = $state(data.abschaltzeit ? 'zeit' : 'keine');
  // svelte-ignore state_referenced_locally
  let verlaengern = $state(data.abschaltzeit?.verlaengern ?? false);

  const az = $derived(data.abschaltzeit);
  const abschaltText = $derived(
    az
      ? [
          az.wochenende ? 'Am Wochenende aus' : null,
          az.verlaengern
            ? `bei Vorstellungen an (${(az.spielstaetten ?? []).join(', ') || 'keine Spielstätte'})`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '',
  );
  const kurz = (datum: string) => {
    const [, m, d] = datum.split('-').map(Number);
    return `${d}.${m}.`;
  };
  const sonntag = $derived(data.woche[6]!.datum);
  const r = $derived(data.reise.ergebnis);
  const stunden = [3, 6, 9, 12, 15, 18, 21];
</script>

<svelte:head>
  <title>Zeitplan {data.gruppe.name} – Infobildschirme</title>
</svelte:head>

<Pfad teile={[{ text: 'Zeitpläne', href: '/zeitplaene' }, { text: data.gruppe.name }]} />
<div class="kopfzeile">
  <div>
    <div class="mit-hilfe">
      <h1>Zeitplan: {data.gruppe.name}</h1>
      <Hilfe thema="zeitplan.eintraege" name="Zeitplan" />
    </div>
    <p class="einleitung">
      {data.bildschirme.length === 0
        ? 'Noch kein Bildschirm in dieser Gruppe.'
        : data.bildschirme.map((b) => `${b.name} (${b.kuerzel})`).join(', ')}
    </p>
  </div>
  <div class="knoepfe">
    <a
      class="sg-btn sg-btn--secondary"
      href={data.reise.offen ? `${ohnePanel}` : `${ohnePanel}&reise=1#reise-titel`}
      aria-expanded={data.reise.offen}
    >
      <Icon name="search" />Zeitreise
    </a>
    {#if !data.panel}
      <a class="sg-btn sg-btn--primary" href={`${ohnePanel}&neu=1`} data-sveltekit-noscroll>
        <Icon name="plus" />Eintrag hinzufügen
      </a>
    {/if}
  </div>
</div>

{#if listenFehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{listenFehler}</span></div>
{/if}

{#if data.hinweise.length > 0}
  <section class="pruefung" aria-labelledby="pruefung-titel">
    <h2 id="pruefung-titel" class="vh">Prüfung</h2>
    <ul>
      {#each data.hinweise as h, i (i)}
        <li class={`sg-notice ${h.schwere === 'warnung' ? 'sg-notice--warn' : 'sg-notice--info'}`}>
          <span><strong>{h.schwere === 'warnung' ? 'Achtung:' : 'Hinweis:'}</strong> {h.text}</span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if data.panel && werte}
  {@const titel =
    data.panel.art === 'bearbeiten'
      ? `Eintrag bearbeiten: ${data.panel.name}`
      : 'Eintrag hinzufügen'}
  <section class="karte panel" aria-labelledby="panel-titel">
    <div class="karten-kopf">
      <h2 id="panel-titel">{titel}</h2>
      <a
        class="sg-btn sg-btn--ghost sg-btn--symbol"
        href={ohnePanel}
        data-verwerfen
        data-sveltekit-noscroll
        aria-label={`${titel} schließen`}
        data-tip="Schließen"
      >
        <Icon name="x" />
      </a>
    </div>
    {#if data.playlists.length === 0}
      <p class="sg-meta leer">
        Für Einträge brauchst du eine Playlist in diesem Bereich.
        <a class="sg-btn sg-btn--secondary" href="/inhalte/playlists/neu">
          <Icon fuer="Playlist anlegen" />Playlist anlegen
        </a>
      </p>
    {:else}
      {#key data.panel.id ?? 'neu'}
        <form
          bind:this={formular}
          method="POST"
          action={`?woche=${data.montag}&${panelParam}&/${data.panel.art === 'bearbeiten' ? 'bearbeiten' : 'eintrag'}`}
          oninput={vorschauNachladen}
          onchange={vorschauNachladen}
          use:enhance={async () => {
            // a pending preview must not replace the answer of the save
            clearTimeout(warten);
            await laufend;
            return async ({ result, update }) => {
              if (result.type === 'success') {
                const t = result.data?.toast;
                await goto(ohnePanel, { refreshAll: true, reset: false });
                if (typeof t === 'string') toast.show(t);
              } else {
                await update({ reset: false });
              }
            };
          }}
          novalidate
        >
          <input type="hidden" name="woche" value={data.montag} />
          {#if data.panel.id}<input type="hidden" name="eintrag" value={data.panel.id} />{/if}
          <fieldset class="arten">
            <legend class="sg-field__label">Wann läuft der Eintrag?</legend>
            <div class="umschalter">
              {#each ARTEN as a (a)}
                <label class:aktiv={art === a}>
                  <input
                    type="radio"
                    name="art"
                    value={a}
                    checked={art === a}
                    onchange={() => (art = a)}
                  />
                  {ART_KNOPF[a]}
                </label>
              {/each}
            </div>
          </fieldset>
          <div class="felder">
            <div class="sg-field" class:sg-field--error={fehlerAm('playlist')}>
              <label class="sg-field__label" for="playlist">Playlist</label>
              <select class="sg-field__input" id="playlist" name="playlist" value={werte.playlist}>
                {#each data.playlists as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
              </select>
            </div>
            {#if art === 'sonder'}
              <div class="sg-field" class:sg-field--error={fehlerAm('datum')}>
                <label class="sg-field__label" for="datum">Datum</label>
                <input
                  class="sg-field__input"
                  id="datum"
                  name="datum"
                  type="date"
                  required
                  min={data.heute}
                  value={werte.datum || data.heute}
                  aria-invalid={fehlerAm('datum') ? 'true' : undefined}
                  aria-describedby={eintragFehler ? 'eintrag-fehler' : 'eintrag-hinweis'}
                />
              </div>
            {:else}
              <TageWahl id="eintrag" wert={werte.tage_wahl} tage={werte.tage} />
            {/if}
            {#if art === 'spielplan'}
              <OrteWahl
                id="eintrag-orte"
                name="spielstaette"
                legende="Vorstellungen in"
                orte={data.orte}
                gewaehlt={werte.spielstaetten}
                hinweis="Nur Vorstellungen dieser Spielstätten zählen. Mindestens eine."
                fehler={fehlerAm('spielstaette')}
              />
            {/if}
            {#if art !== 'spielplan'}
              <div class="sg-field" class:sg-field--error={fehlerAm('von')}>
                <label class="sg-field__label" for="von">Von</label>
                <input
                  class="sg-field__input"
                  id="von"
                  name="von"
                  type="time"
                  required
                  value={werte.von || '07:00'}
                  aria-invalid={fehlerAm('von') ? 'true' : undefined}
                  aria-describedby={eintragFehler ? 'eintrag-fehler' : 'eintrag-hinweis'}
                />
              </div>
              <div class="sg-field" class:sg-field--error={fehlerAm('bis')}>
                <label class="sg-field__label" for="bis">Bis</label>
                <input
                  class="sg-field__input"
                  id="bis"
                  name="bis"
                  type="time"
                  required
                  value={werte.bis || '22:00'}
                  aria-invalid={fehlerAm('bis') ? 'true' : undefined}
                  aria-describedby={eintragFehler ? 'eintrag-fehler' : 'eintrag-hinweis'}
                />
              </div>
            {/if}
          </div>
          <p class="sg-meta" id="eintrag-hinweis">
            {HINWEIS[art]}
            Die Woche unten zeigt den Eintrag gestrichelt.
          </p>
          {#if eintragFehler}
            <div class="sg-notice sg-notice--error" role="alert" id="eintrag-fehler">
              <span>{eintragFehler.fehler}</span>
            </div>
          {/if}
          <div class="aktionen">
            <button
              class={`sg-btn ${data.panel.art === 'bearbeiten' ? 'sg-btn--confirm' : 'sg-btn--primary'}`}
            >
              {#if data.panel.art === 'bearbeiten'}
                <Icon name="save" />Speichern
              {:else}
                <Icon name="plus" />Eintrag anlegen
              {/if}
            </button>
            <a
              class="sg-btn sg-btn--secondary"
              href={ohnePanel}
              data-verwerfen
              data-sveltekit-noscroll
            >
              <Icon name="x" />Abbrechen
            </a>
          </div>
        </form>
      {/key}
      {#if data.panel.art === 'bearbeiten' && data.panel.id}
        <div class="beenden">
          <Bestaetigen
            knopf="Eintrag beenden"
            titel="Eintrag beenden?"
            text={`„${data.panel.name}“ läuft dann nicht mehr auf „${data.gruppe.name}“.`}
            bestaetigen="Beenden"
            action="?/beenden"
          >
            <input type="hidden" name="eintrag" value={data.panel.id} />
          </Bestaetigen>
        </div>
      {/if}
    {/if}
  </section>
{/if}

<div class="zweispalt">
  <section class="karte" aria-labelledby="woche-titel">
    <div class="karten-kopf">
      <h2 id="woche-titel">Woche {kurz(data.montag)}–{kurz(sonntag)}</h2>
      <nav class="blaettern" aria-label="Woche wählen">
        {#if data.vorher}
          <a
            class="sg-btn sg-btn--secondary"
            href={`?woche=${data.vorher}`}
            data-sveltekit-noscroll
          >
            <Icon name="arrowleft" />Vorherige Woche
          </a>
        {/if}
        {#if data.nachher}
          <a
            class="sg-btn sg-btn--secondary"
            href={`?woche=${data.nachher}`}
            data-sveltekit-noscroll
          >
            Nächste Woche<Icon name="arrowright" />
          </a>
        {/if}
      </nav>
    </div>
    <ZeitLegende ebenen={data.ebenen} entwurf={data.entwurf} />
    <div class="tag kopf-skala" aria-hidden="true">
      <span></span>
      <span class="skala">
        {#each stunden as h (h)}<span use:lage={{ links: (h / 24) * 100 }}>
            {String(h).padStart(2, '0')}
          </span>{/each}
      </span>
    </div>
    <ol class="tage">
      {#each data.woche as tag (tag.datum)}
        <li class="tag" class:heute={tag.datum === data.heute}>
          <h3 class="tag-name">
            {tag.text}{#if tag.datum === data.heute}<span class="vh"> (heute)</span>{/if}
          </h3>
          <ZeitBalken
            balken={tag.balken}
            laenge={tag.laenge}
            jetzt={tag.datum === data.heute ? data.jetztMinute : null}
            hoch={36}
          />
          <ul class="vh">
            {#each tag.balken as s (s.von)}
              <li>
                {s.vonZeit}–{s.bisZeit}: {s.text} ({data.ebenen[s.ebene]}){s.entwurf
                  ? ', neu oder geändert'
                  : ''}
              </li>
            {/each}
          </ul>
        </li>
      {/each}
    </ol>
  </section>

  <div class="seite">
    <section class="karte" aria-labelledby="eintraege-titel">
      <div class="karten-kopf">
        <h2 id="eintraege-titel">Einträge</h2>
        <span class="sg-meta">Sonder geht vor</span>
      </div>
      {#if data.eintraege.length === 0}
        <p class="sg-meta">Keine Einträge – die Bildschirme zeigen Logo, Uhr und Datum.</p>
      {:else}
        <ul class="eintraege">
          {#each data.eintraege as e (e.id)}
            <li class:gewaehlt={data.panel?.id === e.id}>
              <span class={`farbe ebene-${e.art}`} aria-hidden="true"></span>
              <span class="was">
                <a class="sg-link--objekt" href={`/inhalte/playlists/${e.playlist_id}`}>
                  {e.playlist}
                </a>
                <small>{EINTRAG_ART_TEXT[e.art]} · {wann(e)}</small>
              </span>
              <span class="zeile-aktionen">
                <a
                  class="sg-btn sg-btn--ghost sg-btn--symbol"
                  href={`${ohnePanel}&bearbeiten=${e.id}`}
                  data-sveltekit-noscroll
                  aria-label={`Eintrag „${e.playlist}“ bearbeiten`}
                  data-tip="Bearbeiten"
                >
                  <Icon name="pencil" />
                </a>
                <Bestaetigen
                  knopf="Beenden"
                  symbol={`Eintrag „${e.playlist}“ beenden`}
                  titel="Eintrag beenden?"
                  text={`„${e.playlist}“ läuft dann nicht mehr auf „${data.gruppe.name}“.`}
                  bestaetigen="Beenden"
                  action="?/beenden"
                >
                  <input type="hidden" name="eintrag" value={e.id} />
                </Bestaetigen>
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="karte" aria-labelledby="abschalt-titel">
      <div class="mit-hilfe">
        <h2 id="abschalt-titel">Abschaltzeit</h2>
        <Hilfe thema="zeitplan.abschaltzeit" name="Abschaltzeit" />
      </div>
      {#if !abschaltOffen}
        <div class="zusammenfassung">
          <span>
            {#if az}
              <b>Aus {az.aus_ab} – {az.an_um} Uhr</b>
              {#if abschaltText}<small>{abschaltText}</small>{/if}
            {:else}
              <b>Keine Abschaltzeit</b><small>Die Bildschirme sind immer an.</small>
            {/if}
          </span>
          <button
            type="button"
            class="sg-btn sg-btn--secondary"
            aria-label="Abschaltzeit ändern"
            onclick={() => (abschaltOffen = true)}
          >
            <Icon name="pencil" />Ändern
          </button>
        </div>
      {:else}
        <form
          method="POST"
          action="?/abschaltzeit"
          class="abschalt"
          use:enhance={() =>
            async ({ result, update }) => {
              await update({ reset: false });
              if (result.type === 'success') abschaltOffen = false;
            }}
          novalidate
        >
          <fieldset class="abschalt-wahl">
            <legend class="vh">Abschaltzeit für {data.gruppe.name}</legend>
            <label class="haken">
              <input type="radio" name="modus" value="keine" bind:group={abschaltModus} />
              Keine Abschaltzeit (immer an)
            </label>
            <label class="haken">
              <input type="radio" name="modus" value="zeit" bind:group={abschaltModus} />
              Aus zu festen Zeiten
            </label>
          </fieldset>
          {#if abschaltModus === 'zeit'}
            <div class="felder">
              <div class="sg-field" class:sg-field--error={abschaltFehler?.feld === 'aus_ab'}>
                <label class="sg-field__label" for="aus-ab">Aus ab</label>
                <input
                  class="sg-field__input"
                  id="aus-ab"
                  name="aus_ab"
                  type="time"
                  value={az?.aus_ab ?? ''}
                  aria-invalid={abschaltFehler?.feld === 'aus_ab' ? 'true' : undefined}
                  aria-describedby={abschaltFehler ? 'abschalt-fehler' : 'abschalt-hinweis'}
                />
              </div>
              <div class="sg-field" class:sg-field--error={abschaltFehler?.feld === 'an_um'}>
                <label class="sg-field__label" for="an-um">An um</label>
                <input
                  class="sg-field__input"
                  id="an-um"
                  name="an_um"
                  type="time"
                  value={az?.an_um ?? ''}
                  aria-invalid={abschaltFehler?.feld === 'an_um' ? 'true' : undefined}
                  aria-describedby={abschaltFehler ? 'abschalt-fehler' : 'abschalt-hinweis'}
                />
              </div>
            </div>
            <label class="haken">
              <input type="checkbox" name="wochenende" checked={az?.wochenende ?? false} />
              Am Wochenende aus
            </label>
            <label class="haken">
              <input type="checkbox" name="verlaengern" bind:checked={verlaengern} />
              Bei Vorstellungen an
            </label>
            {#if verlaengern}
              <OrteWahl
                id="abschalt-orte"
                name="abschalt_spielstaette"
                legende="Vorstellungen in"
                orte={data.orte}
                gewaehlt={az?.spielstaetten ?? []}
                hinweis="Nur Vorstellungen dieser Spielstätten schalten die Bildschirme ein."
                fehler={abschaltFehler?.feld === 'abschalt_spielstaette'
                  ? abschaltFehler.fehler
                  : null}
              />
            {/if}
          {/if}
          <p class="sg-meta" id="abschalt-hinweis">
            In der Abschaltzeit sind die Bildschirme aus. „Bei Vorstellungen an“: ab Einlass bis 30
            Minuten nach Vorstellungsende bleiben sie an.
          </p>
          {#if abschaltFehler}
            <div class="sg-notice sg-notice--error" role="alert" id="abschalt-fehler">
              <span>{abschaltFehler.fehler}</span>
            </div>
          {/if}
          <div class="aktionen">
            <button class="sg-btn sg-btn--primary">
              <Icon name="save" />Abschaltzeit speichern
            </button>
            <button
              type="button"
              class="sg-btn sg-btn--secondary"
              onclick={() => {
                abschaltOffen = false;
                abschaltModus = data.abschaltzeit ? 'zeit' : 'keine';
                verlaengern = data.abschaltzeit?.verlaengern ?? false;
              }}
            >
              <Icon name="x" />Abbrechen
            </button>
          </div>
        </form>
      {/if}
    </section>

    <WiedergabeKarte wiedergabe={data.wiedergabe} fehler={wiedergabeFehler} />
    {#if data.hinweisFreigabe}
      <HinweiseKarte
        erlaubt={data.hinweisFreigabe.erlaubt}
        laufen={data.hinweisFreigabe.laufen}
        fehler={hinweiseFehler}
      />
    {/if}
  </div>
</div>

{#if data.reise.offen}
  <section class="karte" aria-labelledby="reise-titel">
    <h2 id="reise-titel">Zeitreise</h2>
    <p class="sg-meta unter-titel">Was läuft zu einem Zeitpunkt – und welche Ebene entscheidet.</p>
    <form method="GET" data-sveltekit-replacestate data-sveltekit-noscroll class="formular-zeile">
      <input type="hidden" name="woche" value={data.montag} />
      <input type="hidden" name="reise" value="1" />
      <div class="sg-field" class:sg-field--error={!!data.reise.fehler}>
        <label class="sg-field__label" for="reise-datum">Datum</label>
        <input
          class="sg-field__input"
          id="reise-datum"
          name="datum_reise"
          type="date"
          min={data.heute}
          max={data.ende}
          value={data.reise.datum}
          aria-invalid={data.reise.fehler ? 'true' : undefined}
          aria-describedby={data.reise.fehler ? 'reise-fehler' : undefined}
        />
      </div>
      <div class="sg-field">
        <label class="sg-field__label" for="reise-uhrzeit">Uhrzeit</label>
        <input
          class="sg-field__input"
          id="reise-uhrzeit"
          name="uhrzeit"
          type="time"
          value={data.reise.uhrzeit}
        />
      </div>
      <fieldset class="formate">
        <legend class="sg-field__label">Format</legend>
        {#each ['quer', 'hoch'] as const as fm (fm)}
          <label class="haken">
            <input type="radio" name="format" value={fm} checked={data.reise.format === fm} />
            <Format art={fm} variante="wort" lang />
          </label>
        {/each}
      </fieldset>
      <button class="sg-btn sg-btn--primary"><Icon name="eye" />Anzeigen</button>
    </form>
    {#if data.reise.fehler}
      <div class="sg-notice sg-notice--error" role="alert" id="reise-fehler">
        <span>{data.reise.fehler}</span>
      </div>
    {/if}
    <div class="ergebnis" role="status">
      <p>
        <strong>{kalenderText(r.datum)}, {r.uhrzeit} Uhr:</strong>
        {r.text}
        <span class="sg-chip sg-chip--plan">{r.ebeneText}</span>
      </p>
    </div>
    {#if data.vorschau}
      <Geraet passend>
        <div class={`vorschau vorschau--${data.reise.format}`}>
          {#key `${data.reise.zeitpunkt}|${data.reise.format}`}
            <iframe
              title={`Vorschau der Player-Oberfläche am ${kalenderText(r.datum)} um ${r.uhrzeit} Uhr`}
              src={`/vorschau/player/${data.gruppe.id}/${data.reise.format}/index.html?zeit=${encodeURIComponent(data.reise.zeitpunkt)}`}
              tabindex="-1"
            ></iframe>
          {/key}
        </div>
      </Geraet>
      <p class="sg-meta">
        Die echte Player-Oberfläche mit den Inhalten dieser Gruppe; sie läuft ab dem gewählten
        Zeitpunkt weiter. Ohne Ton, ohne Notfall.
      </p>
    {/if}
    <table class="ebenen-tabelle">
      <caption class="vh">Was jede Ebene zu diesem Zeitpunkt sagt</caption>
      <thead>
        <tr><th scope="col">Ebene</th><th scope="col">Sagt</th></tr>
      </thead>
      <tbody>
        {#each r.spuren as s (s.ebene)}
          <tr class:entscheidet={s.ebene === r.ebene}>
            <th scope="row">{s.ebeneText}</th>
            <td>{s.text ?? '–'}{s.ebene === r.ebene ? ' (entscheidet)' : ''}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
{/if}

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .kopfzeile .einleitung {
    margin-bottom: 0;
  }
  .knoepfe,
  .aktionen,
  .blaettern {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .aktionen {
    margin-top: var(--space-3);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .pruefung ul {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-4);
    display: grid;
    gap: var(--space-2);
  }
  .karten-kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-2);
  }
  .karten-kopf h2 {
    margin: 0;
  }
  .panel {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .arten {
    border: 0;
    margin: 0 0 var(--space-3);
    padding: 0;
  }
  .umschalter {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    padding: var(--space-1);
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
  }
  .umschalter label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    font-weight: 600;
    cursor: pointer;
    color: var(--ink-secondary);
  }
  .umschalter label.aktiv {
    background: var(--surface-card);
    color: var(--ink);
    box-shadow: var(--shadow-card);
  }
  .umschalter label:focus-within {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .umschalter input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .felder {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-4);
    align-items: flex-end;
  }
  .felder .sg-field {
    margin: 0;
  }
  .beenden {
    margin-top: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--line);
  }
  .zweispalt {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(18rem, 24rem);
    gap: var(--space-4);
    align-items: start;
  }
  .seite {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .seite .karte,
  .zweispalt > .karte {
    margin: 0;
  }
  @media (max-width: 1100px) {
    .zweispalt {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .tage {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .tag {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    gap: var(--space-3);
    align-items: center;
    padding: var(--space-1) 0;
  }
  .tag.heute .tag-name {
    color: var(--accent-strong);
  }
  .tag-name {
    margin: 0;
    font-size: var(--type-label-size);
    line-height: var(--type-label-line);
    font-weight: var(--type-label-weight);
  }
  .skala {
    position: relative;
    display: block;
    height: 1.25rem;
    font-size: var(--type-meta-size);
    color: var(--ink-muted);
  }
  .skala span {
    position: absolute;
    transform: translateX(-50%);
    font-variant-numeric: tabular-nums;
  }
  .eintraege {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .eintraege li {
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) auto;
    gap: var(--space-3);
    align-items: center;
    padding: var(--space-2);
    border-top: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  .eintraege li:first-child {
    border-top: 0;
  }
  .eintraege li.gewaehlt {
    background: var(--surface-selected);
  }
  .farbe {
    align-self: stretch;
    border-radius: var(--radius-sm);
  }
  .was a {
    font-weight: 600;
  }
  .was small,
  .zusammenfassung small {
    display: block;
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  .zeile-aktionen {
    display: flex;
    gap: var(--space-1);
  }
  .ebene-fest {
    background: var(--accent-soft);
  }
  .ebene-spielplan {
    background: var(--success-soft);
  }
  .ebene-sonder {
    background: var(--kind-image-soft);
  }
  .zusammenfassung {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }
  .abschalt-wahl {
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
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .unter-titel {
    margin: calc(-1 * var(--space-2)) 0 var(--space-3);
  }
  .formate {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
    border: 0;
    margin: 0;
    padding: 0;
  }
  .ergebnis {
    margin: var(--space-3) 0;
  }
  /* The UI renders at the screen's size and is scaled down (1920 × 1080 or 1080 × 1920). */
  .vorschau {
    position: relative;
    overflow: hidden;
    background: var(--preview-ground);
    border-radius: var(--radius-md);
  }
  .vorschau iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
  }
  .vorschau--quer {
    width: 480px;
    height: 270px;
  }
  .vorschau--quer iframe {
    width: 1920px;
    height: 1080px;
    transform: scale(0.25);
  }
  .vorschau--hoch {
    width: 216px;
    height: 384px;
  }
  .vorschau--hoch iframe {
    width: 1080px;
    height: 1920px;
    transform: scale(0.2);
  }
  @media (max-width: 560px) {
    .vorschau--quer {
      width: 288px;
      height: 162px;
    }
    .vorschau--quer iframe {
      transform: scale(0.15);
    }
    .tag {
      grid-template-columns: 3.5rem minmax(0, 1fr);
      gap: var(--space-2);
    }
  }
  .ebenen-tabelle {
    width: 100%;
    border-collapse: collapse;
  }
  .ebenen-tabelle th,
  .ebenen-tabelle td {
    text-align: left;
    padding: var(--space-2);
    border-top: 1px solid var(--line);
  }
  .entscheidet {
    background: var(--surface-selected);
  }
  .leer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
</style>
