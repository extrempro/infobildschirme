<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import LiveVorschau from '#lib/components/LiveVorschau.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import { kartenLinks } from '#lib/zeilen.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  /** Link with the group filter and the view. */
  function link(gruppe: string | null, ansicht = data.ansicht): string {
    const p: string[] = [];
    if (gruppe) p.push(`gruppe=${gruppe}`);
    if (ansicht === 'wand') p.push('ansicht=wand');
    return `/bildschirme${p.length ? `?${p.join('&')}` : ''}`;
  }
  const gross = (id: string) =>
    `/bildschirme/${id}/gross${data.gruppe ? `?gruppe=${data.gruppe}` : ''}`;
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

  // List for the editors: grouped by group, state in everyday words, no technics.
  type Zeile = (typeof data.bildschirme)[number];
  type Plan = NonNullable<(typeof data.plaene)[string]>;
  const uhr = (t: string) => t;
  const planText = (p: Plan) =>
    `${p.jetzt!.text.replace(/^„|“$/g, '')} bis ${uhr(p.jetzt!.bis)}${p.danach ? `, dann ${p.danach.text.replace(/^„|“$/g, '')}` : ''}`;
  /** State of a screen in everyday words (status never by colour alone). */
  function alltag(b: Zeile): {
    wort: string;
    chip: string;
    playlist: string | null;
    zeile: string;
    hinweis: string | null;
    problem: boolean;
    eintragKnopf: boolean;
  } {
    const plan = data.plaene[b.gruppeId];
    const danach = plan?.danach
      ? `Danach: ${plan.danach.ebene === 'abschaltzeit' ? 'aus' : plan.danach.text.replace(/^„|“$/g, '')} ab ${plan.danach.ab}`
      : null;
    const basis = { playlist: null, hinweis: danach, problem: false, eintragKnopf: false };
    if (b.status === 'gesperrt') {
      return {
        ...basis,
        wort: 'Gesperrt',
        chip: 'sg-chip--off',
        zeile: 'Das Gerät ist gesperrt.',
        hinweis: 'Die IT kümmert sich darum.',
        problem: true,
      };
    }
    if (b.status === 'nie_verbunden') {
      return {
        ...basis,
        wort: 'Nicht eingerichtet',
        chip: 'sg-chip--idle',
        zeile: 'Noch nie verbunden.',
        hinweis: null,
      };
    }
    if (!b.meldet) {
      const seit = b.letzteMeldung
        ? new Date(b.letzteMeldung).toLocaleTimeString('de-DE', {
            timeZone: 'Europe/Berlin',
            hour: '2-digit',
            minute: '2-digit',
          })
        : null;
      return {
        ...basis,
        wort: 'Gestört',
        chip: 'sg-chip--off',
        zeile: seit ? `Zeigt seit ${seit} Uhr nichts Neues.` : 'Meldet sich nicht.',
        hinweis: 'Die IT sieht die Störung in der Flotte.',
        problem: true,
      };
    }
    if (b.notfall)
      return {
        ...basis,
        wort: 'Notfall',
        chip: 'sg-chip--off',
        zeile: 'Zeigt die Notfall-Meldung.',
      };
    if (b.display.aus) {
      return { ...basis, wort: 'Aus', chip: 'sg-chip--idle', zeile: 'Von der IT ausgeschaltet.' };
    }
    if (b.zustand === 'aus') {
      return {
        ...basis,
        wort: 'Aus',
        chip: 'sg-chip--idle',
        zeile: plan?.jetzt
          ? `Aus bis ${plan.jetzt.bis} Uhr (Abschaltzeit).`
          : 'Aus (Abschaltzeit).',
      };
    }
    if (b.zustand === 'rueckfall') {
      const mitEintraegen = (plan?.eintraege ?? 0) > 0;
      return {
        ...basis,
        wort: 'Nur Logo',
        chip: 'sg-chip--warn',
        zeile: plan?.jetzt
          ? `Kein Eintrag bis ${plan.jetzt.bis} Uhr.`
          : 'Kein Eintrag im Zeitplan.',
        hinweis: mitEintraegen
          ? 'Lücke im Zeitplan – lege einen Eintrag an.'
          : 'Diese Gruppe hat noch keinen Zeitplan-Eintrag.',
        problem: true,
        eintragKnopf: data.darfZeitplan,
      };
    }
    if (b.zustand === 'wegweiser')
      return {
        ...basis,
        wort: 'Zeigt Wegweiser',
        chip: 'sg-chip--ok',
        zeile: 'Zeigt den Wegweiser.',
      };
    return {
      ...basis,
      wort: 'Zeigt Inhalte',
      chip: 'sg-chip--ok',
      playlist: b.laeuft,
      zeile: b.laeuft ?? 'Zeigt Inhalte.',
    };
  }
  let nurProbleme = $state(false);
  const probleme = $derived(data.bildschirme.filter((b) => alltag(b).problem).length);
  const gruppenListe = $derived.by(() => {
    const liste: { id: string; name: string; bildschirme: Zeile[] }[] = [];
    for (const b of data.bildschirme) {
      if (nurProbleme && !alltag(b).problem) continue;
      const id = b.gruppe ? b.gruppeId : 'ohne';
      let g = liste.find((x) => x.id === id);
      if (!g) liste.push((g = { id, name: b.gruppe ?? 'Ohne Gruppe', bildschirme: [] }));
      g.bildschirme.push(b);
    }
    return liste;
  });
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
  <div class="mit-hilfe">
    <h1>Bildschirme</h1>
    <Hilfe thema="bildschirme.pflegen" name="Bildschirme" />
  </div>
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
          href={link(null)}
          aria-current={data.gruppe === null ? 'true' : undefined}
        >
          Alle
        </a>
        {#each data.gruppen as g (g.id)}
          <a
            class="sg-pill"
            href={link(g.id)}
            aria-current={data.gruppe === g.id ? 'true' : undefined}
          >
            {g.name} <span class="sg-pill__count">{g.anzahl}</span>
          </a>
        {/each}
      </nav>
    {/if}
    {#if data.bildschirme.length > 0 && data.ansicht === 'liste'}
      <button
        type="button"
        class="sg-pill"
        aria-pressed={nurProbleme}
        onclick={() => (nurProbleme = !nurProbleme)}
      >
        <Icon name="alert" groesse={16} />Nur mit Problem
        <span class="sg-pill__count">{probleme}</span>
      </button>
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
        ein (auch in der Flotte).{:else}Noch keine Bildschirme in deinem Bereich.{/if}
    </span>
    {#if data.darfKoppeln}
      <a class="sg-btn sg-btn--secondary" href="/bildschirme/koppeln">
        <Icon fuer="Player koppeln" />Player koppeln
      </a>
    {/if}
  </div>
{:else if data.ansicht === 'wand'}
  <p class="sg-meta abstand">Alle Bildschirme auf einen Blick – Klick öffnet die Großansicht.</p>
  <ul class="wand" aria-label="Bildschirme als Wand">
    {#each data.bildschirme as b (b.id)}
      <li class="kachel">
        <span class="kachel-flaeche">
          <Geraet hoch={b.ausrichtung === 'hoch'} meldet={b.meldet}>
            {#if live(b)}
              <span class="kachel-live" class:hoch={b.ausrichtung === 'hoch'}>
                <LiveVorschau id={b.id} ausrichtung={b.ausrichtung} name={b.name} standbild />
                <span class="kachel-label">{rahmen(b)}</span>
              </span>
            {:else}
              {@render anzeige(b, false)}
            {/if}
          </Geraet>
        </span>
        <a class="kachel-link" href={gross(b.id)}>
          <span class="kachel-kopf">
            <strong>{b.name}</strong>
            <StatusChip status={b.status} text={b.statusText} />
          </span>
          <span class="sg-meta">
            {b.kuerzel} · {b.gruppe ?? 'ohne Gruppe'}
            <Format art={b.ausrichtung === 'hoch' ? 'hoch' : 'quer'} />
          </span>
          <span class="vh">Großansicht öffnen</span>
        </a>
      </li>
    {/each}
  </ul>
{:else}
  {#each gruppenListe as g (g.id)}
    {@const plan = data.plaene[g.id]}
    <section class="karte gruppe" aria-labelledby={`gruppe-${g.id}`}>
      <div class="gruppen-kopf">
        <h2 id={`gruppe-${g.id}`}>
          {g.name}
          <small>
            {g.bildschirme.length === 1
              ? '1 Bildschirm'
              : `${g.bildschirme.length} Bildschirme`}{plan?.jetzt ? ` · ${planText(plan)}` : ''}
          </small>
        </h2>
        {#if data.darfZeitplan && g.id !== 'ohne'}
          <a class="sg-btn sg-btn--secondary" href={`/zeitplaene/${g.id}`}>
            <Icon name="calendar" />Zeitplan öffnen
          </a>
        {/if}
      </div>
      <ul class="kacheln" use:kartenLinks>
        {#each g.bildschirme as b (b.id)}
          {@const z = alltag(b)}
          <li class="kachel2" data-karte>
            <!-- From 0.74.1 the whole card opens the screen; the large view has its own button. -->
            <div class="bild">
              <Geraet hoch={b.ausrichtung === 'hoch'} meldet={b.meldet}>
                {#if live(b)}
                  <span class="kachel-live" class:hoch={b.ausrichtung === 'hoch'}>
                    <LiveVorschau id={b.id} ausrichtung={b.ausrichtung} name={b.name} standbild />
                    <span class="kachel-label">{rahmen(b)}</span>
                  </span>
                {:else}
                  {@render anzeige(b, false)}
                {/if}
              </Geraet>
              <a
                class="sg-btn sg-btn--secondary sg-btn--symbol gross-knopf"
                href={gross(b.id)}
                aria-label={`Großansicht von ${b.name} öffnen`}
                data-tip="Großansicht"
                data-tip-seite="links"
              >
                <Icon name="maximize" />
              </a>
            </div>
            <div class="text">
              <div class="zeile">
                <a class="name sg-link--objekt" href={`/bildschirme/${b.id}`} data-karten-link>
                  {b.name}
                </a>
                <span class={`sg-chip ${z.chip}`}>{z.wort}</span>
              </div>
              <small>{b.kuerzel} <Format art={b.ausrichtung === 'hoch' ? 'hoch' : 'quer'} /></small>
              <span>
                {#if z.playlist}Läuft: <b>{z.playlist}</b>{b.folie
                    ? ` · ${b.folie}`
                    : ''}{:else}{z.zeile}{/if}
              </span>
              {#if z.hinweis}<small>{z.hinweis}</small>{/if}
              {#if z.eintragKnopf}
                <a class="sg-btn sg-btn--secondary klein" href={`/zeitplaene/${b.gruppeId}?neu=1`}>
                  <Icon name="plus" />Eintrag hinzufügen
                </a>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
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
  .heiss {
    color: var(--warning);
    font-weight: 700;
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
  .kachel-flaeche {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 9.5rem;
    box-sizing: border-box;
    padding: var(--space-4);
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
  .gruppe {
    margin-bottom: var(--space-4);
  }
  .gruppen-kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-3);
  }
  .gruppen-kopf h2 {
    margin: 0;
  }
  .gruppen-kopf small {
    margin-left: var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-meta-size);
    font-weight: 400;
    color: var(--ink-secondary);
  }
  .kacheln {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
    gap: var(--space-3);
  }
  .kachel2 {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line-card);
    box-shadow: var(--shadow-card);
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--surface-card);
  }
  .kachel2 .bild {
    display: block;
    position: relative;
    padding: var(--space-4);
    background: var(--surface-subtle);
  }
  .kachel2 .gross-knopf {
    position: absolute;
    right: var(--space-5);
    bottom: var(--space-5);
  }
  .kachel2 .text {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3);
  }
  .kachel2 .zeile {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
  .kachel2 .name {
    font-weight: 700;
  }
  .kachel2 small {
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  .kachel2 .klein {
    align-self: flex-start;
    margin-top: var(--space-1);
  }
</style>
