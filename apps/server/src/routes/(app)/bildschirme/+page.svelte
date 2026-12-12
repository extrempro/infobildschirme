<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import LiveVorschau from '#lib/components/LiveVorschau.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  /** Link with the group filter, the view and the selected screen. */
  function link(
    gruppe: string | null,
    ansicht = data.ansicht,
    sel: string | null = data.gewaehlt,
  ): string {
    const p: string[] = [];
    if (gruppe) p.push(`gruppe=${gruppe}`);
    if (ansicht === 'wand') p.push('ansicht=wand');
    else if (sel) p.push(`sel=${sel}`);
    return `/bildschirme${p.length ? `?${p.join('&')}` : ''}`;
  }
  const gross = (id: string) =>
    `/bildschirme/${id}/gross${data.gruppe ? `?gruppe=${data.gruppe}` : ''}`;
  const sel = $derived(data.bildschirme.find((b) => b.id === data.gewaehlt) ?? null);
  // The action keeps filter and selection in the address (else the panel jumps back).
  const aktion = $derived(`${link(data.gruppe, 'liste', sel?.id ?? null)}&/befehl`);
  const zahl = (n: number) => Math.round(n).toLocaleString('de-DE');
  const format = (a: string) => (a === 'hoch' ? 'Hochformat' : 'Querformat');
  /** Label above the content in the dark frame. */
  const rahmen = (b: PageData['bildschirme'][number]) =>
    b.notfall ? 'Notfall' : b.meldet ? 'Jetzt' : 'Letzter Stand';
  /** Live preview while the screen reports and has a manifest; else the dark frame. */
  const live = (b: PageData['bildschirme'][number]) => data.vorschau && b.manifest && b.meldet;

  const zusammenfassung = $derived.by(() => {
    const n = data.bildschirme.length;
    const online = data.bildschirme.filter((b) => b.status === 'online').length;
    const warnung = data.bildschirme.filter((b) => b.status === 'warnung').length;
    const offline = data.bildschirme.filter((b) => b.status === 'offline').length;
    const teile = [`${n.toLocaleString('de-DE')} ${n === 1 ? 'Bildschirm' : 'Bildschirme'}`];
    teile.push(`${online.toLocaleString('de-DE')} online`);
    if (warnung) teile.push(`${warnung.toLocaleString('de-DE')} mit Warnung`);
    if (offline) teile.push(`${offline.toLocaleString('de-DE')} offline`);
    return teile.join(' · ');
  });

  afterNavigate(() => {
    if (page.url.searchParams.has('ausgemustert')) toast.show('Bildschirm ausgemustert.');
  });
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  // Status filter of the list (from 0.56.0)
  type Zeile = (typeof data.bildschirme)[number];
  const STATUS_FILTER: { wert: string; text: string; passt: (b: Zeile) => boolean }[] = [
    { wert: 'alle', text: 'Alle', passt: () => true },
    { wert: 'online', text: 'Online', passt: (b) => b.status === 'online' },
    { wert: 'hinweis', text: 'Mit Hinweis', passt: (b) => b.status === 'warnung' },
    {
      wert: 'offline',
      text: 'Offline',
      passt: (b) => b.status === 'offline' || b.status === 'nie_verbunden',
    },
  ];
  let statusFilter = $state('alle');
  const sichtbar = $derived(
    data.bildschirme.filter(STATUS_FILTER.find((f) => f.wert === statusFilter)!.passt),
  );
</script>

<svelte:head>
  <title>Bildschirme – Infobildschirme</title>
</svelte:head>

{#snippet anzeige(b: PageData['bildschirme'][number], gross: boolean)}
  <div
    class="anzeige"
    class:hoch={b.ausrichtung === 'hoch'}
    class:notfall={b.notfall}
    class:aus={!b.meldet}
    class:gross
  >
    <span class="anzeige-label">{rahmen(b)}{gross ? ` · ${format(b.ausrichtung)}` : ''}</span>
    <span class="anzeige-inhalt">{b.laeuft ?? (b.meldet ? 'Keine Meldung' : 'Kein Signal')}</span>
    {#if gross && b.folie}<span class="anzeige-folie">{b.folie}</span>{/if}
  </div>
{/snippet}

<div class="kopfzeile">
  <h1>Bildschirme</h1>
</div>
{#if data.bildschirme.length > 0}
  <p class="einleitung">{zusammenfassung}</p>
{/if}

{#if data.bildschirme.length > 0 || data.gruppen.length > 1}
  <div class="leiste">
    {#if data.gruppen.length > 1}
      <nav class="filter" aria-label="Nach Gruppe filtern">
        <a
          class="sg-pill"
          href={link(null, data.ansicht, null)}
          aria-current={data.gruppe === null ? 'true' : undefined}
        >
          Alle
        </a>
        {#each data.gruppen as g (g.id)}
          <a
            class="sg-pill"
            href={link(g.id, data.ansicht, null)}
            aria-current={data.gruppe === g.id ? 'true' : undefined}
          >
            {g.name} <span class="sg-pill__count">{g.anzahl}</span>
          </a>
        {/each}
      </nav>
    {/if}
    {#if data.bildschirme.length > 0 && data.ansicht === 'liste'}
      <div class="filter" role="group" aria-label="Nach Status filtern">
        {#each STATUS_FILTER as f (f.wert)}
          <button
            type="button"
            class="sg-pill"
            aria-pressed={statusFilter === f.wert}
            onclick={() => (statusFilter = f.wert)}
          >
            {f.text} <span class="sg-pill__count">{data.bildschirme.filter(f.passt).length}</span>
          </button>
        {/each}
      </div>
    {/if}
    {#if data.bildschirme.length > 0}
      <nav class="filter" aria-label="Darstellung">
        <a
          class="sg-pill"
          href={link(data.gruppe, 'liste')}
          aria-current={data.ansicht === 'liste' ? 'page' : undefined}
        >
          Liste
        </a>
        <a
          class="sg-pill"
          href={link(data.gruppe, 'wand')}
          aria-current={data.ansicht === 'wand' ? 'page' : undefined}
        >
          Wand
        </a>
      </nav>
    {/if}
  </div>
{/if}

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if data.bildschirme.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {#if data.darfKoppeln}Noch keine Bildschirme. Starte einen Player und gib den Code vom Display
        ein: <a href="/bildschirme/koppeln">Player koppeln</a> (auch in der Flotte).{:else}Noch
        keine Bildschirme in deinem Bereich.{/if}
    </span>
  </div>
{:else if data.ansicht === 'wand'}
  <p class="sg-meta abstand">Alle Bildschirme auf einen Blick – Klick öffnet die Großansicht.</p>
  <ul class="wand" aria-label="Bildschirme als Wand">
    {#each data.bildschirme as b (b.id)}
      <li class="kachel">
        <span class="kachel-flaeche">
          {#if live(b)}
            <span class="kachel-live" class:hoch={b.ausrichtung === 'hoch'}>
              <LiveVorschau id={b.id} ausrichtung={b.ausrichtung} name={b.name} standbild />
              <span class="kachel-label">{rahmen(b)}</span>
            </span>
          {:else}
            {@render anzeige(b, false)}
          {/if}
        </span>
        <a class="kachel-link" href={gross(b.id)}>
          <span class="kachel-kopf">
            <strong>{b.name}</strong>
            <StatusChip status={b.status} text={b.statusText} />
          </span>
          <span class="sg-meta">
            {b.kuerzel} · {b.gruppe ?? 'ohne Gruppe'} · {format(b.ausrichtung)}
          </span>
          <span class="vh">Großansicht öffnen</span>
        </a>
      </li>
    {/each}
  </ul>
{:else}
  <div class="raster">
    <div class="tabelle-rahmen liste">
      <table use:zeilenLinks>
        <caption class="vh">Bildschirme mit Gruppe, Status, Inhalt und Verbindung</caption>
        <thead>
          <tr>
            <th scope="col">Bildschirm</th>
            <th scope="col">Gruppe</th>
            <th scope="col">Status</th>
            <th scope="col">Läuft gerade</th>
            <th scope="col">Verbindung</th>
          </tr>
        </thead>
        <tbody>
          {#each sichtbar as b (b.id)}
            <tr class:gewaehlt={b.id === data.gewaehlt}>
              <th scope="row">
                <a
                  href={link(data.gruppe, 'liste', b.id)}
                  aria-current={b.id === data.gewaehlt ? 'true' : undefined}
                  data-sveltekit-replacestate
                >
                  {b.name}
                </a>
                <span class="sg-meta block">
                  {b.kuerzel} · {b.standort} · {b.ausrichtung === 'hoch' ? 'hochkant' : 'quer'}
                </span>
              </th>
              <td data-label="Gruppe">{b.gruppe ?? '–'}</td>
              <td data-label="Status">
                <StatusChip status={b.status} text={b.statusText} />
                {#if b.gruende.length}<span class="sg-meta block">{b.gruende.join(', ')}</span>{/if}
                <!-- temperature only when it matters (from 0.56.0) -->
                {#if b.meldet && b.heiss && b.temperatur !== null}<span class="sg-meta block heiss">
                    Warm: {zahl(b.temperatur)} °C
                  </span>{/if}
              </td>
              <td data-label="Läuft gerade">
                {#if b.meldet && b.laeuft}{b.laeuft}{#if b.folie}<span class="sg-meta block">
                      {b.folie}
                    </span>{/if}{:else}–{/if}
              </td>
              <td data-label="Verbindung">{b.meldet ? (b.verbindung ?? '–') : '–'}</td>
            </tr>
          {:else}
            <tr><td colspan="5" class="sg-meta">Kein Bildschirm passt zum Filter.</td></tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if sel}
      <aside class="karte seite" aria-labelledby="sel-titel" data-testid="seitenleiste">
        <StatusChip status={sel.status} text={sel.statusText} />
        <h2 id="sel-titel">{sel.name}</h2>
        <p class="sg-meta">{sel.kuerzel} · {sel.standort} · {sel.gruppe ?? 'ohne Gruppe'}</p>
        <div class="vorschau">
          {#if live(sel)}
            <div class="live-rahmen" class:hoch={sel.ausrichtung === 'hoch'}>
              {#key sel.id}
                <LiveVorschau id={sel.id} ausrichtung={sel.ausrichtung} name={sel.name} />
              {/key}
            </div>
            <p class="live-text">
              <span class="anzeige-label">{rahmen(sel)} · {format(sel.ausrichtung)}</span>
              {sel.laeuft ?? 'Keine Meldung'}{#if sel.folie}<span class="sg-meta">
                  · {sel.folie}
                </span>{/if}
            </p>
          {:else}
            {@render anzeige(sel, true)}
          {/if}
        </div>
        <dl class="fakten">
          <dt>Auflösung</dt>
          <dd>{sel.aufloesung}</dd>
          <dt>Verbindung</dt>
          <dd>{sel.verbindung ?? '–'}</dd>
          <dt>Temperatur</dt>
          <dd class:heiss={sel.heiss}>
            {sel.temperatur !== null ? `${zahl(sel.temperatur)} °C` : '–'}
          </dd>
          <dt>Speicher</dt>
          <dd>{sel.speicher !== null ? `${zahl(sel.speicher)} % belegt` : '–'}</dd>
          <dt>Letzte Meldung</dt>
          <dd>{datumZeit(sel.letzteMeldung)}</dd>
          <dt>Version</dt>
          <dd>{sel.version ?? '–'}</dd>
        </dl>
        <div class="knoepfe">
          <a class="sg-btn sg-btn--primary" href={gross(sel.id)}>
            <Icon fuer="Großansicht" /> Großansicht
          </a>
          {#if sel.darfSteuern}
            <form method="POST" action={aktion} use:enhance class="inline">
              <input type="hidden" name="bildschirm" value={sel.id} />
              <button class="sg-btn sg-btn--secondary" name="befehl" value="neu_laden">
                <Icon fuer="Seite neu laden" />Seite neu laden
              </button>
            </form>
            <Bestaetigen
              knopf="Player neu starten"
              titel={`${sel.name} neu starten?`}
              text={`Der Player von ${sel.name} (${sel.kuerzel}) startet neu. Der Bildschirm ist dabei etwa eine Minute aus.`}
              bestaetigen="Neu starten"
              action={aktion}
            >
              <input type="hidden" name="bildschirm" value={sel.id} />
              <input type="hidden" name="befehl" value="neu_starten" />
            </Bestaetigen>
          {/if}
          {#if sel.display.steuerbar}
            {#if sel.display.aus}
              <form method="POST" action={aktion} use:enhance class="inline">
                <input type="hidden" name="bildschirm" value={sel.id} />
                <button class="sg-btn sg-btn--secondary" name="befehl" value="display_an">
                  <Icon fuer="Display an" />Display an
                </button>
              </form>
            {:else}
              <Bestaetigen
                knopf="Display aus"
                titel={`Display von ${sel.name} ausschalten?`}
                text={`Das Display von ${sel.name} (${sel.kuerzel}) geht aus, bis du es wieder einschaltest oder die Abschaltzeit endet.`}
                bestaetigen="Ausschalten"
                action={aktion}
              >
                <input type="hidden" name="bildschirm" value={sel.id} />
                <input type="hidden" name="befehl" value="display_aus" />
              </Bestaetigen>
            {/if}
          {/if}
          {#if data.darfDiagnose}
            <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${sel.id}/diagnose`}>
              <Icon fuer="Diagnose öffnen" />Diagnose öffnen
            </a>
          {/if}
        </div>
        {#if sel.zertifikat}
          <div class="geraet">
            <h3>Gerät und Zertifikat</h3>
            <dl class="fakten">
              <dt>Zertifikat</dt>
              <dd>
                {sel.zertifikat.gueltigBis ? `gültig bis ${datum(sel.zertifikat.gueltigBis)}` : '–'}
              </dd>
              <dt>Erneuerung</dt>
              <dd>
                {sel.zertifikat.erneuerungAb
                  ? `automatisch ab ${datum(sel.zertifikat.erneuerungAb)}`
                  : '–'}
              </dd>
              <dt>Gekoppelt</dt>
              <dd>{sel.zertifikat.gekoppeltAm ? datum(sel.zertifikat.gekoppeltAm) : '–'}</dd>
            </dl>
          </div>
        {:else}
          <p class="sg-meta geraet">Kein aktives Gerät.</p>
        {/if}
        <p class="einstellungen">
          <a href={`/bildschirme/${sel.id}`}>Alle Einstellungen ›</a>
          <span class="sg-meta block">
            Gruppe, Montage, Neu koppeln, Gerät tauschen, Ausmustern, Befehlsverlauf
          </span>
        </p>
      </aside>
    {/if}
  </div>
{/if}

<style>
  .leiste {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3) var(--space-6);
    margin-bottom: var(--space-4);
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .filter a {
    text-decoration: none;
  }
  .filter a[aria-current='true'],
  .filter a[aria-current='page'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .abstand {
    margin-bottom: var(--space-3);
  }
  /* List with the side panel beside it; below it on narrow screens. */
  .raster {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  .liste {
    flex: 999 1 40rem;
    min-width: 0;
  }
  .seite {
    flex: 1 1 20rem;
    min-width: 0;
  }
  tr.gewaehlt > * {
    background: var(--surface-selected);
  }
  .heiss {
    color: var(--warning);
    font-weight: 700;
  }
  .seite h2 {
    margin: var(--space-2) 0 0;
  }
  .seite > p {
    margin: 0;
  }
  .vorschau {
    margin-top: var(--space-4);
    padding: var(--space-3);
    border-radius: var(--radius-lg);
    background: var(--surface-subtle);
  }
  .fakten {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-2) var(--space-4);
    margin: var(--space-4) 0;
  }
  .fakten dt {
    color: var(--ink-muted);
  }
  .fakten dd {
    margin: 0;
    font-weight: 500;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .inline {
    display: contents;
  }
  .geraet {
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--line);
  }
  .geraet h3 {
    margin: 0;
    font-size: var(--type-label-size);
  }
  .geraet .fakten {
    margin-bottom: 0;
  }
  .einstellungen {
    margin-top: var(--space-4);
  }
  /* Dark frame in the screen's format: what runs now (or ran last). */
  .anzeige {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    box-sizing: border-box;
    padding: var(--space-2);
    border-radius: var(--radius-md);
    background: var(--ink);
    color: var(--ink-inverse);
    overflow: hidden;
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 100%;
  }
  .anzeige.hoch {
    width: auto;
    height: 100%;
    aspect-ratio: 9 / 16;
  }
  .anzeige.gross {
    padding: var(--space-3);
  }
  .anzeige.gross.hoch {
    width: 46%;
    height: auto;
    margin: 0 auto;
  }
  .anzeige.aus {
    background: var(--ink-secondary);
  }
  .anzeige.notfall {
    background: var(--danger);
  }
  .anzeige-label {
    font-size: var(--type-chip-size);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .anzeige-inhalt {
    font-family: var(--type-card-title-family);
    font-weight: 600;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .anzeige-folie {
    font-size: var(--type-meta-size);
  }
  /* Wall: one tile per screen, the whole tile opens the large view. */
  .wand {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    gap: var(--space-3);
  }
  .kachel {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    box-sizing: border-box;
    padding: var(--space-3);
    border-radius: var(--radius-xl);
    background: var(--surface-card);
    color: var(--ink);
  }
  /* The link covers the whole tile (the preview frame stays outside the link). */
  .kachel-link {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    color: inherit;
    text-decoration: none;
  }
  .kachel-link::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-xl);
  }
  .kachel-link:hover strong {
    text-decoration: underline;
  }
  .kachel-live {
    position: relative;
    width: 100%;
  }
  .kachel-live.hoch {
    width: auto;
    height: 100%;
    aspect-ratio: 9 / 16;
  }
  .kachel-label {
    position: absolute;
    left: var(--space-1);
    top: var(--space-1);
    padding: 0 var(--space-1);
    border-radius: var(--radius-md);
    background: var(--ink);
    color: var(--ink-inverse);
    font-size: var(--type-chip-size);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .live-rahmen {
    width: 100%;
  }
  .live-rahmen.hoch {
    width: 46%;
    margin: 0 auto;
  }
  .live-text {
    margin: var(--space-2) 0 0;
  }
  .live-text .anzeige-label {
    display: block;
    color: var(--ink-muted);
  }
  .kachel-flaeche {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 9.5rem;
    box-sizing: border-box;
    padding: var(--space-2);
    margin-bottom: var(--space-2);
    border-radius: var(--radius-lg);
    background: var(--surface-subtle);
  }
  .kachel-kopf {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
</style>
