<script lang="ts">
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import SymbolIcon from '#lib/components/SymbolIcon.svelte';
  import { bisText, endeteText, ortText, wann } from '#lib/hinweis-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { page } from '$app/state';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  $effect(() => {
    const m = page.url.searchParams.get('gespeichert');
    if (m === 'neu') toast.show('Hinweis wird gezeigt.');
    if (m === 'geplant') toast.show('Hinweis geplant.');
    if (m === 'geaendert') toast.show('Hinweis gespeichert.');
    if (m === 'beendet') toast.show('Hinweis beendet.');
  });
  const ART = { band: 'Band', folie: 'Folie' } as const;
  // the clock of the page; the list comes fresh with every load
  const jetzt = $derived(new Date());
</script>

<svelte:head>
  <title>Hinweise – Infobildschirme</title>
</svelte:head>

{#if !data.nurSchmal}
  <Pfad teile={[{ text: 'Inhalte', href: '/inhalte' }, { text: 'Hinweise' }]} />
{/if}
<div class="titelzeile">
  <div class="mit-hilfe">
    <h1>Hinweise</h1>
    <Hilfe thema="hinweise.schreiben" name="Hinweise" />
  </div>
  <div class="sg-titel-knoepfe">
    {#if data.darfVorlagen}
      <a class="sg-btn sg-btn--secondary" href="/inhalte/hinweise/vorlagen">
        <Icon fuer="Bearbeiten" />Vorlagen bearbeiten
      </a>
    {/if}
    {#if !data.ohneOrte}
      <a class="sg-btn sg-btn--primary" href="/inhalte/hinweise/neu">
        <Icon fuer="Hinweis schreiben" />Hinweis schreiben
      </a>
    {/if}
  </div>
</div>
<p class="einleitung">
  Kurze Hinweise erscheinen an den gewählten Orten – als Band über der Fußleiste oder als eigene
  Folie – und verschwinden zur gewählten Zeit von selbst.
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if data.ohneOrte}
  <div class="sg-notice sg-notice--info abstand">
    <span>
      Noch ist kein Ort für Hinweise freigegeben. Die Redaktion schaltet das auf der Seite Zeitplan
      einer Gruppe unter „Hinweise“ ein.
    </span>
  </div>
{:else}
  <section class="karte abstand" aria-labelledby="schnell-titel">
    <div class="mit-hilfe">
      <h2 id="schnell-titel">Schnell aus einer Vorlage</h2>
      <Hilfe thema="hinweise.vorlagen" name="Vorlagen" />
    </div>
    <ul class="kacheln">
      {#each data.vorlagen as v (v.id)}
        <li>
          <a class="kachel" href={`/inhalte/hinweise/neu?vorlage=${v.id}`}>
            {#if v.symbol}<SymbolIcon art={v.symbol} />{:else}<Icon name="note" />{/if}
            <span>{v.titel}</span>
          </a>
        </li>
      {/each}
      <li>
        <a class="kachel kachel--eigen" href="/inhalte/hinweise/neu">
          <Icon name="pencil" /><span>Eigener Text</span>
        </a>
      </li>
    </ul>
    {#if data.vorlagen.length === 0 && data.darfVorlagen}
      <p class="sg-meta">
        Häufige Hinweise als Vorlage sparen Tipparbeit. Du legst sie unter
        <a href="/inhalte/hinweise/vorlagen">Vorlagen</a> an.
      </p>
    {/if}
  </section>
{/if}

<section class="karte abstand" aria-labelledby="laeuft-titel">
  <h2 id="laeuft-titel">Läuft jetzt <span class="anzahl">({data.laeuft.length})</span></h2>
  {#if data.laeuft.length === 0}
    <p class="sg-meta">Gerade läuft kein Hinweis.</p>
  {:else}
    <ul class="liste" data-testid="laeuft">
      {#each data.laeuft as h (h.id)}
        <li>
          <span class="symbol">
            {#if h.symbol}<SymbolIcon art={h.symbol} />{:else}<Icon name="note" />{/if}
          </span>
          <span class="inhalt">
            <a class="sg-link--objekt" href={`/inhalte/hinweise/${h.id}`}>{h.titel}</a>
            <span class="sg-meta block">
              {ortText(h.orte, h.bildschirme)} · {bisText(h.bis, jetzt)}
            </span>
          </span>
          <span class="sg-chip sg-chip--ok">{ART[h.art]}</span>
          <Bestaetigen
            knopf="Beenden"
            titel="Hinweis beenden?"
            text={`„${h.titel}“ verschwindet sofort von den Bildschirmen. Er bleibt unter „Abgelaufen“, dort kannst du ihn erneut zeigen.`}
            bestaetigen="Beenden"
            action="?/beenden"
          >
            <input type="hidden" name="id" value={h.id} />
          </Bestaetigen>
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if data.geplant.length > 0}
  <section class="karte abstand" aria-labelledby="geplant-titel">
    <h2 id="geplant-titel">Geplant <span class="anzahl">({data.geplant.length})</span></h2>
    <ul class="liste" data-testid="geplant">
      {#each data.geplant as h (h.id)}
        <li>
          <span class="symbol">
            {#if h.symbol}<SymbolIcon art={h.symbol} />{:else}<Icon name="note" />{/if}
          </span>
          <span class="inhalt">
            <a class="sg-link--objekt" href={`/inhalte/hinweise/${h.id}`}>{h.titel}</a>
            <span class="sg-meta block">
              {ortText(h.orte, h.bildschirme)} · ab {wann(h.ab, jetzt)}
              {bisText(h.bis, jetzt)}
            </span>
          </span>
          <span class="sg-chip sg-chip--plan">{ART[h.art]}</span>
          <Bestaetigen
            knopf="Löschen"
            symbol={`Hinweis „${h.titel}“ löschen`}
            titel="Hinweis löschen?"
            text={`„${h.titel}“ wird gelöscht und erscheint nicht.`}
            bestaetigen="Löschen"
            action="?/loeschen"
          >
            <input type="hidden" name="id" value={h.id} />
          </Bestaetigen>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if data.abgelaufen.length > 0}
  <details class="karte abgelaufen">
    <summary>
      <h2>Abgelaufen <span class="anzahl">({data.abgelaufen.length})</span></h2>
    </summary>
    <p class="sg-meta">Abgelaufene Hinweise verschwinden nach {data.aufbewahrung} Tagen.</p>
    <ul class="liste" data-testid="abgelaufen">
      {#each data.abgelaufen as h (h.id)}
        <li>
          <span class="symbol">
            {#if h.symbol}<SymbolIcon art={h.symbol} />{:else}<Icon name="note" />{/if}
          </span>
          <span class="inhalt">
            <strong>{h.titel}</strong>
            <span class="sg-meta block">
              {ortText(h.orte, h.bildschirme)} · {endeteText(h.bis, jetzt)}
            </span>
          </span>
          <a class="sg-btn sg-btn--secondary" href={`/inhalte/hinweise/neu?von=${h.id}`}>
            <Icon fuer="Erneut zeigen" />Erneut zeigen
          </a>
          <Bestaetigen
            knopf="Löschen"
            symbol={`Hinweis „${h.titel}“ löschen`}
            titel="Hinweis löschen?"
            text={`„${h.titel}“ wird aus der Liste gelöscht.`}
            bestaetigen="Löschen"
            action="?/loeschen"
          >
            <input type="hidden" name="id" value={h.id} />
          </Bestaetigen>
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .titelzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  h2 {
    margin: 0;
  }
  .anzahl {
    color: var(--ink-muted);
    font-weight: 400;
  }
  .kacheln {
    list-style: none;
    margin: var(--space-3) 0 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: var(--space-2);
  }
  .kachel {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    height: 100%;
    box-sizing: border-box;
    padding: var(--space-3);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;
  }
  .kachel:hover {
    border-color: var(--accent);
    background: var(--surface-subtle);
  }
  .kachel--eigen {
    border-style: dashed;
  }
  .kachel :global(.icon) {
    flex: none;
    width: 24px;
    height: 24px;
  }
  .liste {
    list-style: none;
    margin: var(--space-3) 0 0;
    padding: 0;
  }
  .liste li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--line);
  }
  .liste li:last-child {
    border-bottom: 0;
  }
  .symbol {
    display: inline-flex;
    flex: none;
    color: var(--accent);
  }
  .symbol :global(.icon) {
    width: 28px;
    height: 28px;
  }
  .inhalt {
    flex: 1 1 14rem;
    min-width: 0;
  }
  .block {
    display: block;
    overflow-wrap: anywhere;
  }
  .abgelaufen summary {
    cursor: pointer;
    min-height: var(--size-touch);
    display: flex;
    align-items: center;
  }
  .abgelaufen summary h2 {
    display: inline;
  }
</style>
