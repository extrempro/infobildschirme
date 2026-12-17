<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { lage } from '#lib/lage.ts';
  import Icon from '#lib/components/Icon.svelte';
  import ZeitBalken from '#lib/components/ZeitBalken.svelte';
  import ZeitLegende from '#lib/components/ZeitLegende.svelte';
  import { AUSNAHME_WIRKUNG_TEXT, kalenderText } from '#lib/inhalte-text.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  // Day overview of all groups: the bar shows what really plays.
  const ziel = (id: string) =>
    data.vorwahl ? `/zeitplaene/${id}?neu=1&playlist=${data.vorwahl.id}` : `/zeitplaene/${id}`;
  const zeitraum = (von: string, bis: string) =>
    von === bis ? kalenderText(von) : `${kalenderText(von)} – ${kalenderText(bis)}`;
  const LAEUFT = new Set(['fest', 'spielplan', 'sonder']);
  function chip(ebene: string, eintraege: number): { klasse: string; text: string } {
    if (LAEUFT.has(ebene)) return { klasse: 'sg-chip--ok', text: 'Läuft' };
    if (ebene === 'abschaltzeit') return { klasse: 'sg-chip--idle', text: 'Aus' };
    if (ebene === 'ausnahme') return { klasse: 'sg-chip--idle', text: 'Ausnahme' };
    if (ebene === 'notfall') return { klasse: 'sg-chip--off', text: 'Notfall' };
    return eintraege === 0
      ? { klasse: 'sg-chip--idle', text: 'Keine Einträge' }
      : { klasse: 'sg-chip--warn', text: 'Nur Rückfall' };
  }
  const stunden = [3, 6, 9, 12, 15, 18, 21];
  const tagTitel = $derived(
    data.tag === data.heute
      ? `Heute, ${kalenderText(data.tag)}`
      : data.tag === data.morgen
        ? `Morgen, ${kalenderText(data.tag)}`
        : kalenderText(data.tag),
  );
  const uhr = $derived(
    data.minute === null
      ? null
      : `${String(Math.floor(data.minute / 60) % 24).padStart(2, '0')}:${String(data.minute % 60).padStart(2, '0')}`,
  );
</script>

<svelte:head>
  <title>Zeitpläne – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div>
    <div class="mit-hilfe">
      <h1>Zeitpläne</h1>
      <Hilfe thema="zeitplan.eintraege" name="Zeitpläne" />
    </div>
    <p class="einleitung">
      Was wann auf welcher Gruppe läuft. Eine Zeile öffnet Woche, Einträge und Abschaltzeit.
    </p>
  </div>
  <a class="sg-btn sg-btn--secondary" href="/zeitplaene/ausnahmen">
    <Icon name="calendar" />Ausnahmen ({data.ausnahmenAnzahl})
  </a>
</div>

{#if data.vorwahl}
  <div class="sg-notice sg-notice--info abstand" role="status">
    <span>Wähle die Gruppe, auf der „{data.vorwahl.name}“ laufen soll.</span>
  </div>
{/if}

{#if data.gruppen.length === 0}
  {#if data.darfGruppen}
    <Leer text="Noch keine Gruppen. Ein Zeitplan gehört immer zu einer Gruppe von Bildschirmen.">
      <a class="sg-btn sg-btn--secondary" href="/bildschirme/gruppen">
        <Icon fuer="Gruppe anlegen" />Gruppe anlegen
      </a>
    </Leer>
  {:else}
    <Leer
      text="Noch keine Gruppen. Gruppen legt die IT unter Bildschirme › Bildschirmgruppen an."
    />
  {/if}
{:else}
  <section class="karte" aria-labelledby="tag-titel">
    <div class="karten-kopf">
      <h2 id="tag-titel">{tagTitel}</h2>
      <form method="GET" class="tag-wahl" data-sveltekit-keepfocus data-sveltekit-noscroll>
        <nav class="tage" aria-label="Tag wählen">
          <a
            class="sg-pill"
            href="?tag={data.heute}"
            aria-current={data.tag === data.heute ? 'page' : undefined}
          >
            Heute
          </a>
          <a
            class="sg-pill"
            href="?tag={data.morgen}"
            aria-current={data.tag === data.morgen ? 'page' : undefined}
          >
            Morgen
          </a>
        </nav>
        <label class="vh" for="tag-datum">Datum</label>
        <input
          class="sg-field__input datum"
          id="tag-datum"
          name="tag"
          type="date"
          min={data.heute}
          max={data.ende}
          value={data.tag}
        />
        <button class="sg-btn sg-btn--secondary"><Icon fuer="Anzeigen" />Anzeigen</button>
      </form>
    </div>
    <ZeitLegende ebenen={data.ebenen} />

    <div class="tabelle-rahmen innen">
      <table use:zeilenLinks class="tagesplan">
        <caption class="vh">Zeitpläne aller Gruppen, {tagTitel}</caption>
        <thead>
          <tr>
            <th scope="col">Gruppe</th>
            <th scope="col" class="verlauf">
              <span class="vh">Verlauf von 0 bis 24 Uhr</span>
              <span class="skala" aria-hidden="true">
                {#each stunden as h (h)}<span use:lage={{ links: (h / 24) * 100 }}>
                    {String(h).padStart(2, '0')}
                  </span>{/each}
              </span>
            </th>
            <th scope="col">{uhr ? `Jetzt · ${uhr}` : 'An diesem Tag'}</th>
          </tr>
        </thead>
        <tbody>
          {#each data.gruppen as g (g.id)}
            {@const c = g.jetzt ? chip(g.jetzt.ebene, g.eintraege) : null}
            <tr>
              <th scope="row">
                <a class="sg-link--objekt" href={ziel(g.id)}>{g.name}</a>
                <small>
                  {data.mehrereBereiche ? `${g.bereich} · ` : ''}{g.bildschirme === 1
                    ? '1 Bildschirm'
                    : `${g.bildschirme} Bildschirme`}
                </small>
              </th>
              <td class="verlauf">
                <ZeitBalken balken={g.balken} laenge={g.laenge} jetzt={data.minute} />
                <ul class="vh">
                  {#each g.balken as s (s.von)}
                    <li>{s.vonZeit}–{s.bisZeit}: {s.text} ({data.ebenen[s.ebene]})</li>
                  {/each}
                </ul>
              </td>
              <td data-label={uhr ? 'Jetzt' : 'An diesem Tag'}>
                {#if g.jetzt && c}
                  <span class={`sg-chip ${c.klasse}`}>{c.text}</span>
                  <span class="was">{g.jetzt.text} bis {g.jetzt.bis}</span>
                  {#if g.danach}
                    <small>Danach: {g.danach.text} ab {g.danach.ab}</small>
                  {/if}
                {:else if g.eintraege === 0}
                  <span class="sg-chip sg-chip--idle">Keine Einträge</span>
                {:else if g.luecken > 0}
                  <span class="sg-chip sg-chip--warn">
                    {g.luecken === 1 ? '1 Lücke' : `${g.luecken} Lücken`}
                  </span>
                  <small>Dann nur Logo, Uhr und Datum</small>
                {:else}
                  <span class="sg-chip sg-chip--ok">Ohne Lücken</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
{/if}

<section class="karte" aria-labelledby="ausnahmen-titel">
  <div class="karten-kopf">
    <h2 id="ausnahmen-titel">Nächste Ausnahmen</h2>
    <a class="sg-link--mehr" href="/zeitplaene/ausnahmen">Alle Ausnahmen</a>
  </div>
  {#if data.ausnahmen.length === 0}
    <p class="sg-meta">Keine anstehenden Ausnahmen wie Schließtage oder Spielpausen.</p>
  {:else}
    <ul class="ausnahmen">
      {#each data.ausnahmen as x (x.id)}
        <li>
          <span><b>{x.name}</b><small>{x.gruppe ?? 'Alle Gruppen'}</small></span>
          <span>{zeitraum(x.von, x.bis)}</span>
          <span class="sg-chip sg-chip--idle">{AUSNAHME_WIRKUNG_TEXT[x.wirkung]}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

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
  .abstand {
    margin-bottom: var(--space-4);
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
  .tag-wahl {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .tage {
    display: flex;
    gap: var(--space-1);
  }
  .datum {
    width: auto;
  }
  .innen {
    padding: 0;
  }
  .tagesplan th[scope='row'] {
    width: 13rem;
  }
  .tagesplan th[scope='row'] small,
  td small {
    display: block;
    font-weight: 400;
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  .tagesplan td:last-child {
    width: 14rem;
  }
  .was {
    display: block;
    margin-top: var(--space-1);
  }
  .skala {
    position: relative;
    display: block;
    height: 1em;
  }
  .skala span {
    position: absolute;
    transform: translateX(-50%);
    font-variant-numeric: tabular-nums;
  }
  .ausnahmen {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ausnahmen li {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) auto;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    padding: var(--space-2) 0;
    border-top: 1px solid var(--line);
  }
  .ausnahmen li:first-child {
    border-top: 0;
  }
  .ausnahmen small {
    display: block;
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  /* Phone: what plays now in words; the bar needs width (decision 12/2026). */
  @media (max-width: 640px) {
    .verlauf {
      display: none;
    }
    .ausnahmen li {
      grid-template-columns: 1fr;
    }
  }
</style>
