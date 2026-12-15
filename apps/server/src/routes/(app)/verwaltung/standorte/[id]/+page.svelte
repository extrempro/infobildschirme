<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  // One location (after the agreed mockup): screens by group with their state,
  // move a selection to another location; on the right name and short code, who may look
  // after it, delete when empty.
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Format from '#lib/components/Format.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const s = $derived(data.standort);

  afterNavigate(() => {
    if (page.url.searchParams.has('angelegt')) toast.show('Standort angelegt.');
  });
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const werte = $derived(
    form && 'werte' in form && form.werte ? form.werte : { name: s.name, kuerzel: s.kuerzel },
  );

  let auswahl = $state<string[]>([]);
  const alleIds = $derived(s.gruppen.flatMap((g) => g.bildschirme.map((b) => b.id)));
  const gewaehlt = $derived(auswahl.filter((x) => alleIds.includes(x)));
  let ziel = $state('');
  const zielName = $derived(data.andere.find((x) => x.id === ziel)?.name ?? '');
  const KLASSE: Record<string, string> = {
    online: 'sg-chip--ok',
    warnung: 'sg-chip--warn',
    offline: 'sg-chip--off',
    nie_verbunden: 'sg-chip--idle',
    gesperrt: 'sg-chip--off',
  };
</script>

<svelte:head>
  <title>{s.name} – Standorte – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Standorte', href: '/verwaltung/standorte' },
    { text: s.name },
  ]}
/>
<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>{s.name}</h1>
    <Hilfe thema="verwaltung.standorte" name="Standort" />
  </div>
  <span class="sg-meta">
    {s.kuerzel} · {s.anzahl === 1 ? '1 Bildschirm' : `${s.anzahl} Bildschirme`}
  </span>
  {#if s.anzahl > 0}
    <div class="sg-titel-knoepfe">
      <a
        class="sg-btn sg-btn--secondary"
        href={`/bildschirme/flotte?standort=${encodeURIComponent(s.name)}`}
      >
        <Icon fuer="Flotte öffnen" />Flotte öffnen
      </a>
    </div>
  {/if}
</div>

{#if fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<div class="zweispaltig">
  <section class="karte" aria-labelledby="bs-titel">
    <h2 id="bs-titel">Bildschirme</h2>
    {#if s.anzahl === 0}
      <p class="sg-meta">Noch keine Bildschirme an diesem Standort.</p>
    {:else}
      {#if gewaehlt.length > 0}
        <div class="sammel" role="toolbar" aria-label="Auswahl">
          <strong>
            {gewaehlt.length === 1
              ? '1 Bildschirm gewählt'
              : `${gewaehlt.length} Bildschirme gewählt`}
          </strong>
          {#if data.andere.length > 0}
            <div class="sg-field ziel">
              <label class="sg-field__label" for="ziel">An Standort</label>
              <select class="sg-field__input" id="ziel" bind:value={ziel}>
                <option value="" disabled>Bitte wählen</option>
                {#each data.andere as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
              </select>
            </div>
            {#if ziel}
              <Bestaetigen
                knopf="Verschieben"
                titel={`${gewaehlt.length === 1 ? '1 Bildschirm' : `${gewaehlt.length} Bildschirme`} nach „${zielName}“ verschieben?`}
                text="Wer am neuen Standort „Bildschirme pflegen“ darf, sieht sie danach; Notfälle für einen Standort treffen sie dort."
                bestaetigen="Verschieben"
                art="normal"
                action="?/verschieben"
              >
                <input type="hidden" name="ziel" value={ziel} />
                {#each gewaehlt as b (b)}<input type="hidden" name="bildschirm" value={b} />{/each}
              </Bestaetigen>
            {/if}
          {:else}
            <span class="sg-meta">Es gibt keinen anderen Standort.</span>
          {/if}
          <button type="button" class="sg-btn sg-btn--ghost" onclick={() => (auswahl = [])}>
            <Icon fuer="Schließen" />Auswahl aufheben
          </button>
        </div>
      {/if}
      {#each s.gruppen as g (`${g.name}|${g.bereich}`)}
        <h3>{g.name} <span class="sg-meta">· {g.bereich}</span></h3>
        <ul class="liste" aria-label={`Bildschirme der Gruppe ${g.name}`}>
          {#each g.bildschirme as b (b.id)}
            <li>
              <input
                type="checkbox"
                aria-label={`Bildschirm ${b.name} auswählen`}
                checked={auswahl.includes(b.id)}
                onchange={(e) =>
                  (auswahl = e.currentTarget.checked
                    ? [...auswahl, b.id]
                    : auswahl.filter((x) => x !== b.id))}
              />
              <span class="name">
                <a class="sg-link--objekt" href={`/bildschirme/${b.id}`}>{b.name}</a>
                <span class="sg-meta">{b.kuerzel}</span>
              </span>
              <Format art={b.ausrichtung} />
              <span class={`sg-chip ${KLASSE[b.status] ?? ''}`}>{b.statusText}</span>
            </li>
          {/each}
        </ul>
      {/each}
      <p class="sg-meta">
        Auswählen, dann „An Standort … verschieben“ – zum Beispiel vor dem Löschen.
      </p>
    {/if}
  </section>

  <aside class="seitlich">
    <section class="karte" aria-labelledby="angaben-titel">
      <h2 id="angaben-titel">Angaben</h2>
      <form method="POST" action="?/speichern" class="formular" use:enhance novalidate>
        <div class="sg-field" class:sg-field--error={feld === 'name'}>
          <label class="sg-field__label" for="name">Name</label>
          <input
            class="sg-field__input"
            id="name"
            name="name"
            required
            maxlength="80"
            value={werte.name}
            aria-invalid={feld === 'name' ? 'true' : undefined}
            aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
          />
          {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">{fehler}</span>{/if}
        </div>
        <div class="sg-field" class:sg-field--error={feld === 'kuerzel'}>
          <label class="sg-field__label" for="kuerzel">Kürzel</label>
          <input
            class="sg-field__input"
            id="kuerzel"
            name="kuerzel"
            required
            maxlength="32"
            value={werte.kuerzel}
            aria-invalid={feld === 'kuerzel' ? 'true' : undefined}
            aria-describedby={feld === 'kuerzel' ? 'fehler-kuerzel' : 'hilfe-kuerzel'}
          />
          {#if feld === 'kuerzel'}<span class="sg-field__hint" id="fehler-kuerzel">{fehler}</span>
          {:else}<span class="sg-field__hint" id="hilfe-kuerzel">
              Ein neues Kürzel ändert Links und Exporte; Bildschirme und Rechte bleiben.
            </span>{/if}
        </div>
        <button class="sg-btn sg-btn--primary"><Icon fuer="Speichern" />Speichern</button>
      </form>
    </section>

    <section class="karte" aria-labelledby="pflege-titel">
      <h2 id="pflege-titel">Darf hier pflegen</h2>
      <p class="sg-meta">Rolle „Bildschirme pflegen“ für diesen Standort.</p>
      {#if s.pflege.length === 0}
        <p>Niemand.</p>
      {:else}
        <ul class="pflege">
          {#each s.pflege as x (x.id)}
            <li>
              {#if x.art === 'benutzer'}
                <a class="sg-link--objekt" href={`/verwaltung/benutzer/${x.id}`}>{x.name}</a>
                <span class="sg-meta">Person</span>
              {:else}
                <span>{x.name}</span><span class="sg-meta">SSO-Gruppe</span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      <div class="knoepfe">
        <a class="sg-btn sg-btn--secondary" href="/verwaltung/benutzer">
          <Icon fuer="Benutzer öffnen" />Benutzer öffnen
        </a>
      </div>
    </section>

    <section class="karte" aria-labelledby="loeschen-titel">
      <h2 id="loeschen-titel">Löschen</h2>
      {#if s.loeschenGesperrt}
        <p class="sg-meta">{s.loeschenGesperrt}</p>
      {:else}
        <Bestaetigen
          knopf="Löschen"
          titel={`„${s.name}“ löschen?`}
          text="Der Standort wird gelöscht. Das lässt sich nicht rückgängig machen."
          bestaetigen="Löschen"
          action="?/loeschen"
        />
      {/if}
    </section>
  </aside>
</div>

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-4);
  }
  .kopfzeile h1 {
    margin: 0;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .zweispaltig {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
    gap: var(--space-4);
    align-items: start;
  }
  .seitlich {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }
  .karte h2 {
    margin-top: 0;
  }
  h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .liste li {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
    border-top: 1px solid var(--line);
  }
  .liste input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .name a {
    font-weight: 600;
  }
  .sammel {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-selected);
  }
  .sammel strong {
    align-self: center;
  }
  .ziel {
    min-width: 12rem;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .formular > button {
    align-self: flex-start;
  }
  .pflege {
    list-style: none;
    margin: 0 0 var(--space-3);
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .pflege li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  @media (max-width: 1100px) {
    .zweispaltig {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
