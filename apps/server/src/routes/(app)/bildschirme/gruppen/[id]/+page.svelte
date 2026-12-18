<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import ZeitBalken from '#lib/components/ZeitBalken.svelte';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { behalten } from '#lib/behalten.ts';
  import { AUSNAHME_WIRKUNG_TEXT, kalenderText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { tick } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const g = $derived(data.gruppe);
  const z = $derived(data.zusaetzlich);

  $effect(() => {
    if (form && 'toast' in form && form.toast) {
      toast.show(form.toast);
      bearbeiten = false;
    }
  });
  $effect(() => {
    if (page.url.searchParams.has('angelegt')) toast.show('Gruppe angelegt.');
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const werte = $derived(form && 'werte' in form ? form.werte : null);
  // svelte-ignore state_referenced_locally
  let bearbeiten = $state(!!(form && 'feld' in form));
  // svelte-ignore state_referenced_locally
  let name = $state(g.name);
  // svelte-ignore state_referenced_locally
  let beschreibung = $state(g.beschreibung ?? '');

  async function aufklappen() {
    bearbeiten = !bearbeiten;
    if (bearbeiten) {
      name = werte?.name ?? g.name;
      beschreibung = werte?.beschreibung ?? g.beschreibung ?? '';
      await tick();
      document.getElementById('name')?.focus();
    }
  }
  /** „Abbrechen“: back to the saved values, so leaving asks nothing. */
  function verwerfen() {
    name = g.name;
    beschreibung = g.beschreibung ?? '';
    bearbeiten = false;
  }
  const datum = (iso: string) => kalenderText(iso).replace(/^\w+, /, '');
  const bildschirmeText = (n: number) => (n === 1 ? '1 Bildschirm' : `${n} Bildschirme`);
  const nichtsZusaetzlich = $derived(
    z.ausnahmen.length + z.kampagnen.length + z.mitnutzung.length === 0,
  );
</script>

<svelte:head>
  <title>{g.name} – Bildschirmgruppen – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Bildschirme', href: '/bildschirme' },
    { text: 'Bildschirmgruppen', href: '/bildschirme/gruppen' },
    { text: g.name },
  ]}
/>
<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>{g.name}</h1>
    <Hilfe thema="bildschirme.gruppen" name="Gruppe" />
  </div>
  <div class="sg-titel-knoepfe">
    <button
      type="button"
      class="sg-btn sg-btn--secondary"
      aria-expanded={bearbeiten}
      aria-controls="bearbeiten"
      onclick={aufklappen}
    >
      <Icon fuer="Bearbeiten" />Umbenennen
    </button>
    <a class="sg-btn sg-btn--secondary" href={`/zeitplaene/${g.id}`}>
      <Icon fuer="Zeitplan öffnen" />Zeitplan öffnen
    </a>
  </div>
</div>
<p class="einleitung">
  {g.bereich} · {bildschirmeText(data.bildschirme.length)}{g.beschreibung
    ? ` · ${g.beschreibung}`
    : ''}
</p>

{#if fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<section
  class="karte abstand"
  id="bearbeiten"
  aria-labelledby="bearbeiten-titel"
  hidden={!bearbeiten}
>
  <h2 id="bearbeiten-titel">Name und Beschreibung</h2>
  <form method="POST" action="?/speichern" class="spalte" use:enhance={behalten} novalidate>
    <div class="sg-field" class:sg-field--error={feld === 'name'}>
      <label class="sg-field__label" for="name">Name</label>
      <input
        class="sg-field__input"
        id="name"
        name="name"
        required
        maxlength={data.nameMax}
        bind:value={name}
        aria-invalid={feld === 'name' ? 'true' : undefined}
        aria-describedby={feld === 'name' ? 'name-fehler' : undefined}
      />
      {#if feld === 'name'}<span class="sg-field__hint" id="name-fehler">{fehler}</span>{/if}
    </div>
    <div class="sg-field" class:sg-field--error={feld === 'beschreibung'}>
      <label class="sg-field__label" for="beschreibung">Beschreibung (freiwillig)</label>
      <input
        class="sg-field__input"
        id="beschreibung"
        name="beschreibung"
        maxlength={data.beschreibungMax}
        bind:value={beschreibung}
        aria-invalid={feld === 'beschreibung' ? 'true' : undefined}
        aria-describedby={feld === 'beschreibung' ? 'beschreibung-fehler' : 'beschreibung-hinweis'}
      />
      {#if feld === 'beschreibung'}
        <span class="sg-field__hint" id="beschreibung-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="beschreibung-hinweis">
          Zum Beispiel, wo die Bildschirme hängen. Höchstens {data.beschreibungMax} Zeichen.
        </span>
      {/if}
    </div>
    <div class="knoepfe">
      <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
      <button type="button" class="sg-btn sg-btn--ghost" onclick={verwerfen}>
        <Icon fuer="Abbrechen" />Abbrechen
      </button>
    </div>
  </form>
</section>

<section class="karte abstand" aria-labelledby="heute-titel">
  <h2 id="heute-titel">Heute im Zeitplan</h2>
  <ZeitBalken balken={data.balken} laenge={data.laenge} jetzt={data.minute} />
  <p>
    {#if data.jetzt}
      <strong>Jetzt:</strong>
      {data.jetzt.text} bis {data.jetzt.bis}{data.danach
        ? ` · danach ${data.danach.text} ab ${data.danach.ab}`
        : ''}
    {:else}
      <strong>Jetzt:</strong> nichts geplant
    {/if}
  </p>
  {#if data.eintraege === 0}
    <p class="sg-meta">Noch keine Einträge – die Bildschirme zeigen den Rückfall.</p>
  {/if}
</section>

<section class="karte abstand" aria-labelledby="bildschirme-titel">
  <h2 id="bildschirme-titel">Bildschirme</h2>
  {#if data.bildschirme.length === 0}
    <p class="sg-meta">
      Noch keine Bildschirme. Du ordnest einen Bildschirm auf seiner Seite einer Gruppe zu.
    </p>
  {:else}
    <ul class="liste">
      {#each data.bildschirme as b (b.id)}
        <li>
          <span>
            <a class="sg-link--objekt" href={`/bildschirme/${b.id}`}><strong>{b.name}</strong></a>
            <span class="sg-meta block">
              {b.kuerzel} · {b.standort}
              <Format art={b.ausrichtung} />
            </span>
          </span>
          <StatusChip status={b.status} text={b.statusText} />
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="karte abstand" aria-labelledby="abschalt-titel">
  <h2 id="abschalt-titel">Abschaltzeit</h2>
  {#if data.abschaltzeit}
    <dl class="werte">
      <dt>Aus</dt>
      <dd>{data.abschaltzeit.aus_ab} bis {data.abschaltzeit.an_um}</dd>
      <dt>Wochenende</dt>
      <dd>{data.abschaltzeit.wochenende ? 'ganz aus' : 'wie werktags'}</dd>
      <dt>Vorstellungen</dt>
      <dd>
        {#if data.abschaltzeit.verlaengern}
          an bei Vorstellungen in {data.abschaltzeit.spielstaetten.join(', ') ||
            'keiner Spielstätte'}
        {:else}
          bleiben aus
        {/if}
      </dd>
    </dl>
  {:else}
    <p class="sg-meta">Keine Abschaltzeit – die Bildschirme laufen rund um die Uhr.</p>
  {/if}
  <p class="sg-meta">Ändern im Zeitplan der Gruppe.</p>
</section>

<section class="karte abstand" aria-labelledby="wiedergabe-titel">
  <h2 id="wiedergabe-titel">Wiedergabe</h2>
  {#if data.wiedergabe.versetzt}
    <p>
      <b>Versetzt:</b> Jeder Bildschirm beginnt an einer anderen Folie ({data.wiedergabe.bildschirme
        .map((b) => b.kuerzel)
        .join(', ')}).
    </p>
  {:else}
    <p><b>Alle gleich:</b> Jeder Bildschirm spielt die Playlist von vorn.</p>
  {/if}
  <p class="sg-meta">Ändern im Zeitplan der Gruppe.</p>
</section>

<section class="karte abstand" aria-labelledby="zusaetzlich-titel">
  <h2 id="zusaetzlich-titel">Wirkt auf diese Gruppe</h2>
  {#if nichtsZusaetzlich}
    <p class="sg-meta">Keine Ausnahmen, Kampagnen oder Mitnutzung.</p>
  {:else}
    <ul class="liste">
      {#each z.ausnahmen as x (x.id)}
        <li>
          <span>
            <strong>Ausnahme „{x.name}“</strong>
            <span class="sg-meta block">
              {x.alle ? 'alle Gruppen' : 'nur diese Gruppe'} · {datum(x.von)}–{datum(x.bis)} ·
              {AUSNAHME_WIRKUNG_TEXT[x.wirkung as keyof typeof AUSNAHME_WIRKUNG_TEXT] ?? x.wirkung}
            </span>
          </span>
        </li>
      {/each}
      {#each z.kampagnen as k (k.id)}
        <li>
          <span>
            <strong>Kampagne „{k.titel}“</strong>
            <span class="sg-meta block">
              jede {k.haeufigkeit}. Folie{k.ende ? ` · bis ${datum(k.ende)}` : ''}
            </span>
          </span>
        </li>
      {/each}
      {#each z.mitnutzung as m (m.id)}
        <li>
          <span>
            <strong>Mitnutzung {m.bereich} auf {m.bildschirm}</strong>
            <span class="sg-meta block">
              {m.tage}
              {m.von}–{m.bis === '00:00' ? '24:00' : m.bis} · jede {m.haeufigkeit}. Folie
            </span>
          </span>
        </li>
      {/each}
    </ul>
    <p class="sg-meta">Nur zur Info – ändern dort, wo sie angelegt sind.</p>
  {/if}
</section>

<section class="karte" aria-labelledby="loeschen-titel">
  <h2 id="loeschen-titel">Gruppe löschen</h2>
  {#if data.bildschirme.length > 0}
    <p class="sg-meta">Geht erst, wenn kein Bildschirm mehr in der Gruppe ist.</p>
  {:else}
    <Bestaetigen
      knopf="Gruppe löschen"
      titel="Gruppe löschen?"
      text={`„${g.name}“ wird mit ihrem Zeitplan gelöscht. Das lässt sich nicht rückgängig machen.`}
      bestaetigen="Löschen"
      action="?/loeschen"
    />
  {/if}
</section>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .spalte {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 40rem;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .liste li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  .liste li:last-child {
    border-bottom: 0;
  }
  .block {
    display: block;
  }
  .werte {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-1) var(--space-4);
    margin: 0 0 var(--space-2);
  }
  .werte dt {
    font-weight: 600;
  }
  .werte dd {
    margin: 0;
  }
</style>
