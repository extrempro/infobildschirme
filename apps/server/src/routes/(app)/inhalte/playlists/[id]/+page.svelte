<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  // Edit a playlist (overhaul 0.91.0, after the agreed mockup): slides on the left with a
  // timeline, live sorting (drag, arrows, keyboard) and durations – both saved together with
  // one „Speichern“; adding and removing take effect at once. On the right: preview, where it
  // runs, settings.
  import Format from '#lib/components/Format.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import LiveVorschau from '#lib/components/LiveVorschau.svelte';
  import FolienHinzufuegen from '#lib/components/FolienHinzufuegen.svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll, afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Umzug from '#lib/components/Umzug.svelte';
  import {
    ART_KLASSE,
    ART_TEXT,
    AUSRICHTUNG_TEXT,
    MEDIEN_STATUS,
    dauerText,
    eintragText,
  } from '#lib/inhalte-text.ts';
  import Assistent from '#lib/components/Assistent.svelte';
  import { behalten } from '#lib/behalten.ts';
  import { stil } from '#lib/lage.ts';
  import { verschoben, versatz, zielIndex } from '#lib/sortieren.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  const VORLAGEN = [
    ['fokus', 'Produktion im Fokus'],
    ['auswahl', 'Produktionen im Fokus (automatisch)'],
    ['monat', 'Monatsspielplan'],
  ] as const;

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const p = $derived(data.playlist);

  afterNavigate(() => {
    if (page.url.searchParams.has('neu')) toast.show('Playlist angelegt.');
    const v = page.url.searchParams.get('vorlage');
    if (v === 'neu') toast.show('Folie hinzugefügt.');
    if (v === 'geaendert') toast.show('Folie gespeichert.');
  });
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const fehlerFolie = $derived(form && 'folie' in form ? form.folie : null);
  const fehlerFeld = $derived(form && 'feld' in form ? form.feld : null);

  // ---- order and durations: typed here, saved together ----
  const sekunden = (ms: number | null | undefined) => String(Math.round((ms ?? 10_000) / 1000));
  let reihe = $state<string[]>([]);
  let dauern = $state<Record<string, string>>({});
  let basis = $state<{ reihe: string[]; dauern: Record<string, string> }>({
    reihe: [],
    dauern: {},
  });
  // New data from the server: take it, but keep what was changed here and not yet saved
  // (adding or removing a slide must not throw away a new order).
  $effect.pre(() => {
    const sR = p.folien.map((f) => f.id);
    const sD = Object.fromEntries(
      p.folien.filter((f) => f.einstellbar).map((f) => [f.id, sekunden(f.dauer_ms)]),
    );
    untrack(() => {
      const vorher = basis;
      reihe = [...reihe.filter((id) => sR.includes(id)), ...sR.filter((id) => !reihe.includes(id))];
      if (vorher.reihe.join() === reihe.join() || reihe.length === 0) reihe = sR;
      const d: Record<string, string> = {};
      for (const [id, wert] of Object.entries(sD)) {
        const lokal = dauern[id];
        // number inputs bind numbers: compare as text
        d[id] = lokal !== undefined && String(lokal) !== vorher.dauern[id] ? String(lokal) : wert;
      }
      dauern = d;
      basis = { reihe: sR, dauern: sD };
    });
  });
  const geaendert = $derived(
    reihe.join() !== basis.reihe.join() ||
      Object.entries(dauern).some(([id, w]) => String(w) !== basis.dauern[id]),
  );
  function verwerfen() {
    reihe = [...basis.reihe];
    dauern = { ...basis.dauern };
  }
  const nachId = $derived(new Map(p.folien.map((f) => [f.id, f])));
  const dauerOk = (w: string | undefined) => {
    const n = Number(w);
    return Number.isInteger(n) && n >= data.dauerGrenzen.min && n <= data.dauerGrenzen.max;
  };

  // ---- live sorting ----
  let zug = $state<{ id: string; von: number; dy: number; h: number; y0: number } | null>(null);
  let aufgenommen = $state<{ id: string; vorher: string[] } | null>(null);
  let ansage = $state('');
  const ziel = $derived(zug ? zielIndex(zug.von, zug.dy, zug.h, reihe.length) : null);
  /** Order as it would be when dropping now (numbers and timeline count with it). */
  const vorschauReihe = $derived(zug && ziel !== null ? verschoben(reihe, zug.von, ziel) : reihe);
  const liste = $derived(reihe.flatMap((id) => nachId.get(id) ?? []));
  const ablauf = $derived(vorschauReihe.flatMap((id) => nachId.get(id) ?? []));
  const dauerVon = (f: (typeof p.folien)[number]) =>
    f.einstellbar && dauerOk(dauern[f.id]) ? Number(dauern[f.id]) * 1000 : (f.dauer_ms ?? 0);
  const summe = $derived(liste.reduce((a, f) => a + dauerVon(f), 0));
  /** Numbers of the slides whose duration cannot be saved (shown in the save bar, 0.133.7). */
  const ungueltig = $derived(
    liste.flatMap((f, i) => (f.einstellbar && !dauerOk(dauern[f.id]) ? [i + 1] : [])),
  );

  function greifen(e: PointerEvent, id: string, i: number) {
    if (e.button !== 0) return;
    const li = (e.currentTarget as HTMLElement).closest('li');
    if (!li) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    zug = { id, von: i, dy: 0, h: li.getBoundingClientRect().height, y0: e.pageY };
  }
  function ziehen(e: PointerEvent) {
    if (!zug) return;
    // near the window edge the page scrolls along
    if (e.clientY < 72) window.scrollBy(0, -12);
    else if (e.clientY > innerHeight - 72) window.scrollBy(0, 12);
    zug = { ...zug, dy: e.clientY + scrollY - zug.y0 };
  }
  function ablegen() {
    if (!zug || ziel === null) return;
    const neu = verschoben(reihe, zug.von, ziel);
    const name = nachId.get(zug.id)?.medium ?? '';
    if (ziel !== zug.von) ansage = `„${name}“ an Position ${ziel + 1} von ${reihe.length}.`;
    reihe = neu;
    zug = null;
  }
  function taste(e: KeyboardEvent, id: string) {
    const i = reihe.indexOf(id);
    const name = nachId.get(id)?.medium ?? '';
    if (e.key === 'Escape') {
      if (zug) {
        e.preventDefault();
        zug = null;
        ansage = 'Verschieben abgebrochen.';
      } else if (aufgenommen) {
        e.preventDefault();
        reihe = aufgenommen.vorher;
        aufgenommen = null;
        ansage = 'Verschieben abgebrochen.';
      }
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (aufgenommen?.id === id) {
        aufgenommen = null;
        ansage = `„${name}“ an Position ${i + 1} abgelegt.`;
      } else {
        aufgenommen = { id, vorher: [...reihe] };
        ansage = `„${name}“ aufgenommen, Position ${i + 1} von ${reihe.length}. Pfeiltasten verschieben, Leertaste legt ab, Escape bricht ab.`;
      }
      return;
    }
    if (aufgenommen?.id === id && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const j = e.key === 'ArrowUp' ? i - 1 : i + 1;
      if (j < 0 || j >= reihe.length) return;
      reihe = verschoben(reihe, i, j);
      ansage = `Position ${j + 1} von ${reihe.length}.`;
    }
  }
  function schieben(i: number, j: number) {
    if (j < 0 || j >= reihe.length) return;
    reihe = verschoben(reihe, i, j);
  }
  function zeilenStil(i: number): Record<string, string> {
    if (!zug || ziel === null) return { transform: '' };
    if (i === zug.von) return { transform: `translateY(${zug.dy}px)` };
    const v = versatz(i, zug.von, ziel);
    return { transform: v ? `translateY(${v * zug.h}px)` : '' };
  }

  // ---- selection ----
  let auswahl = $state<string[]>([]);
  const gewaehlt = $derived(auswahl.filter((id) => nachId.has(id)));
  let sammelDauer = $state('10');
  function dauerFuerAuswahl() {
    if (!dauerOk(sammelDauer)) return;
    const d = { ...dauern };
    for (const id of gewaehlt) if (id in d) d[id] = sammelDauer;
    dauern = d;
  }

  // ---- checks ----
  const ohneHoch = $derived(
    p.ausrichtung !== 'quer'
      ? p.folien.filter((f) => f.status === 'fertig' && !f.hochformat).length
      : 0,
  );
  const ohneQuer = $derived(
    p.ausrichtung !== 'hoch'
      ? p.folien.filter((f) => f.status === 'fertig' && !f.querformat).length
      : 0,
  );
  const inArbeit = $derived(p.folien.some((f) => f.status === 'neu' || f.status === 'in_arbeit'));
  const folienText = (n: number) => (n === 1 ? '1 Folie hat' : `${n} Folien haben`);
  const hinweise = $derived([
    ...(ohneHoch
      ? [
          `${folienText(ohneHoch)} kein Hochformat und werden auf Hochformat-Bildschirmen übersprungen.`,
        ]
      : []),
    ...(ohneQuer
      ? [
          `${folienText(ohneQuer)} kein Querformat und werden auf Querformat-Bildschirmen übersprungen.`,
        ]
      : []),
    ...data.gruppenHinweise,
    ...(inArbeit
      ? ['Einige Medien werden noch umgerechnet. Sie laufen, sobald sie fertig sind.']
      : []),
  ]);
  // while media are converted the page follows – but never over unsaved changes
  $effect(() => {
    if (!inArbeit || geaendert || zug) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void invalidateAll();
    }, 3000);
    return () => clearInterval(t);
  });

  let hinzufuegenOffen = $state(false);
  const vorlagen = $derived([
    ...VORLAGEN.filter(([art]) => data.funktionen.includes(art)).map(([art, name]) => ({
      art,
      name,
      href: `/inhalte/playlists/${p.id}/vorlage?art=${art}`,
    })),
    ...(data.zabbix
      ? [
          { art: 'zabbix', name: 'Zabbix-Übersicht', href: `/inhalte/playlists/${p.id}/zabbix` },
          {
            art: 'zabbix-statistik',
            name: 'Zabbix-Statistik',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=statistik`,
          },
          {
            art: 'zabbix-karte',
            name: 'Zabbix-Karte',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=karte`,
          },
          {
            art: 'zabbix-wan',
            name: 'Zabbix-WAN',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=wan`,
          },
          {
            art: 'zabbix-firewalls',
            name: 'Zabbix-Firewalls',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=firewalls`,
          },
          {
            art: 'zabbix-wlan',
            name: 'Zabbix-WLAN',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=wlan`,
          },
          {
            art: 'zabbix-gruppen',
            name: 'Zabbix-Host-Gruppen',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=gruppen`,
          },
          {
            art: 'zabbix-engpaesse',
            name: 'Zabbix-Engpässe',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=engpaesse`,
          },
          {
            art: 'zabbix-standorte',
            name: 'Zabbix-Standorte',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=standorte`,
          },
          {
            art: 'zabbix-netz',
            name: 'Zabbix-Netzwerk',
            href: `/inhalte/playlists/${p.id}/zabbix?ansicht=netz`,
          },
        ]
      : []),
  ]);
  const vorschauFormat = $derived<'quer' | 'hoch'>(p.ausrichtung === 'hoch' ? 'hoch' : 'quer');
  const zuweisenText = $derived(p.eintraege.length === 0 ? 'Weiter: Zuweisen' : 'Zuweisen');
  const ART_FARBE: Record<string, string> = {
    bild: 'var(--accent)',
    video: 'var(--accent)',
    vorlage: 'var(--warning)',
    seite: 'var(--success)',
  };
</script>

<svelte:head>
  <title>{p.name} – Playlists – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: p.name },
  ]}
/>
<div class="kopfzeile">
  <h1>{p.name}</h1>
  <span class="sg-meta">{p.kuerzel}</span>
  <Format art={p.ausrichtung} />
  <span class="sg-meta" data-testid="playlist-kopf">
    {liste.length === 1 ? '1 Folie' : `${liste.length} Folien`} · {dauerText(summe)} · {p.bereich}
  </span>
  <div class="sg-titel-knoepfe">
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/playlists/${p.id}/pruefen`}>
      <Icon fuer="Vorschau öffnen" />Vorschau öffnen
    </a>
    <a class="sg-btn sg-btn--primary" href={`/inhalte/playlists/${p.id}/zuweisen`}>
      <Icon fuer={zuweisenText} />{zuweisenText}
    </a>
  </div>
</div>
{#if p.eintraege.length === 0}
  <Assistent schritt={2} playlistId={p.id} />
{/if}

{#if fehler && !fehlerFolie && !fehlerFeld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}
<div role="status" class:vh={hinweise.length === 0}>
  {#if hinweise.length > 0}
    <details class="hinweise" open data-testid="wiedergabe-hinweise">
      <summary>
        <Icon name="alert" />
        {hinweise.length === 1
          ? '1 Hinweis zur Wiedergabe'
          : `${hinweise.length} Hinweise zur Wiedergabe`}
      </summary>
      <ul>
        {#each hinweise as h (h)}<li>{h}</li>{/each}
      </ul>
    </details>
  {/if}
</div>

<div class="zweispaltig">
  <section class="karte folien" aria-labelledby="folien-titel">
    <div class="folien-kopf">
      <div class="mit-hilfe">
        <h2 id="folien-titel">Folien</h2>
        <Hilfe thema="playlist.folien" name="Folien" />
      </div>
      <span class="sg-meta">
        {liste.length === 1 ? '1 Folie' : `${liste.length} Folien`} · {dauerText(summe)} je Durchlauf
      </span>
      <button
        type="button"
        class="sg-btn sg-btn--secondary rechts"
        aria-expanded={hinzufuegenOffen}
        onclick={() => (hinzufuegenOffen = !hinzufuegenOffen)}
      >
        <Icon fuer="Hinzufügen" />Folien hinzufügen
      </button>
    </div>

    {#if ablauf.length > 0}
      <div class="ablauf" aria-hidden="true" data-testid="ablauf">
        {#each ablauf as f (f.id)}
          <span
            class="ablauf-teil"
            use:stil={{
              'flex-grow': String(Math.max(1, dauerVon(f))),
              background: ART_FARBE[f.art] ?? 'var(--accent)',
            }}
          ></span>
        {/each}
      </div>
      <p class="sg-meta legende">
        Ablauf: so breit, wie die Folie läuft – <span class="punkt punkt--medium"></span>Medien ·
        <span class="punkt punkt--vorlage"></span>Vorlagen ·
        <span class="punkt punkt--seite"></span>Seiten
      </p>
    {/if}

    {#if hinzufuegenOffen}
      <FolienHinzufuegen
        ausrichtung={p.ausrichtung}
        medien={data.medien}
        seiten={data.funktionen.includes('seiten') ? data.seiten : null}
        {vorlagen}
        folien={liste.map((f) => f.medium)}
        onfertig={() => (hinzufuegenOffen = false)}
      />
    {/if}

    {#if geaendert}
      <div class="speicherleiste" role="status" data-testid="speicherleiste">
        <strong>Ungespeicherte Änderungen an Reihenfolge und Dauer</strong>
        {#if ungueltig.length}
          <span class="fehlertext">
            So nicht speicherbar – {ungueltig.length === 1 ? 'Folie' : 'Folien'}
            {ungueltig.join(', ')}: zwischen {data.dauerGrenzen.min} und {data.dauerGrenzen.max} Sekunden.
          </span>
        {/if}
        <button type="button" class="sg-btn sg-btn--ghost" onclick={verwerfen}>
          <Icon fuer="Verwerfen" />Verwerfen
        </button>
        <button class="sg-btn sg-btn--confirm" form="ordnen">
          <Icon fuer="Speichern" />Speichern
        </button>
      </div>
    {/if}

    {#if gewaehlt.length > 0}
      <div class="sammel" role="toolbar" aria-label="Auswahl">
        <strong>
          {gewaehlt.length === 1 ? '1 Folie gewählt' : `${gewaehlt.length} Folien gewählt`}
        </strong>
        <div class="sammel-dauer">
          <label for="sammel-dauer">Dauer</label>
          <input
            class="sg-field__input zahl"
            id="sammel-dauer"
            type="number"
            inputmode="numeric"
            min={data.dauerGrenzen.min}
            max={data.dauerGrenzen.max}
            bind:value={sammelDauer}
          />
          <span aria-hidden="true">s</span>
          <button type="button" class="sg-btn sg-btn--secondary" onclick={dauerFuerAuswahl}>
            <Icon fuer="Übernehmen" />Dauer übernehmen
          </button>
        </div>
        <Bestaetigen
          knopf="Entfernen"
          titel={gewaehlt.length === 1
            ? 'Folie entfernen?'
            : `${gewaehlt.length} Folien entfernen?`}
          text="Die Folien verschwinden aus dieser Playlist. Medien und Seiten bleiben erhalten."
          bestaetigen="Entfernen"
          action="?/entfernen"
        >
          {#each gewaehlt as id (id)}<input type="hidden" name="folie" value={id} />{/each}
        </Bestaetigen>
        <button type="button" class="sg-btn sg-btn--ghost" onclick={() => (auswahl = [])}>
          <Icon fuer="Schließen" />Auswahl aufheben
        </button>
      </div>
    {/if}

    {#if liste.length === 0}
      <p class="sg-meta">
        Noch keine Folien. Füge mit „Folien hinzufügen“ Medien, Seiten oder Vorlagen hinzu.
      </p>
    {:else}
      <p class="vh" role="status" aria-live="assertive">{ansage}</p>
      <form id="ordnen" method="POST" action="?/ordnen" use:enhance={behalten} novalidate>
        <input type="hidden" name="reihenfolge" value={reihe.join(',')} />
        <ol
          class="liste"
          aria-label="Folien in der Reihenfolge, in der sie laufen"
          class:zieht={!!zug}
        >
          {#each liste as f, i (f.id)}
            {@const nr = vorschauReihe.indexOf(f.id) + 1}
            <li
              class="zeile"
              class:gezogen={zug?.id === f.id}
              class:aufgenommen={aufgenommen?.id === f.id}
              use:stil={zeilenStil(i)}
              data-folie={f.id}
            >
              <button
                type="button"
                class="griff"
                aria-label={`Folie ${i + 1} „${f.medium}“ verschieben`}
                aria-pressed={aufgenommen?.id === f.id}
                aria-describedby="griff-hilfe"
                data-tip="Ziehen oder Leertaste, dann ↑ ↓"
                onpointerdown={(e) => greifen(e, f.id, i)}
                onpointermove={ziehen}
                onpointerup={ablegen}
                onpointercancel={() => (zug = null)}
                onkeydown={(e) => taste(e, f.id)}
                onblur={() => {
                  if (aufgenommen?.id === f.id) aufgenommen = null;
                }}
              >
                <Icon name="griff" />
              </button>
              <input
                type="checkbox"
                class="wahl"
                aria-label={`Folie ${i + 1} „${f.medium}“ auswählen`}
                checked={auswahl.includes(f.id)}
                onchange={(e) =>
                  (auswahl = e.currentTarget.checked
                    ? [...auswahl, f.id]
                    : auswahl.filter((x) => x !== f.id))}
              />
              <span class="nr" data-testid="folie-nr">{nr}</span>
              {#if f.vorschau}
                <img
                  src={`/inhalte/medien/${f.medium_id}/vorschau`}
                  alt=""
                  width="96"
                  height="54"
                />
              {:else}
                <span class={`platzhalter platzhalter--${f.art}`} aria-hidden="true"></span>
              {/if}
              <span class="titel">
                {#if f.art === 'vorlage'}
                  <a
                    class="sg-link--objekt"
                    href={f.vorlage === 'zabbix'
                      ? `/inhalte/playlists/${p.id}/zabbix?folie=${f.id}`
                      : `/inhalte/playlists/${p.id}/vorlage?folie=${f.id}`}
                  >
                    {f.medium}
                  </a>
                {:else if f.art === 'seite'}
                  <a class="sg-link--objekt" href={`/inhalte/seiten/${f.seite_id}`}>{f.medium}</a>
                {:else}
                  <a class="sg-link--objekt" href={`/inhalte/medien/${f.medium_id}`}>{f.medium}</a>
                {/if}
                <span class="chips">
                  <span class={`sg-kind ${ART_KLASSE[f.art]}`}>{ART_TEXT[f.art]}</span>
                  {#if f.medium_kuerzel}<span class="sg-meta">{f.medium_kuerzel}</span>{/if}
                  {#if f.status !== 'fertig'}
                    <span class={`sg-chip ${MEDIEN_STATUS[f.status].klasse}`}>
                      {MEDIEN_STATUS[f.status].text}
                    </span>
                  {/if}
                  {#if p.ausrichtung !== 'quer' && f.status === 'fertig' && !f.hochformat}
                    <span class="sg-chip sg-chip--warn">Kein Hochformat</span>
                  {/if}
                  {#if p.ausrichtung !== 'hoch' && f.status === 'fertig' && !f.querformat}
                    <span class="sg-chip sg-chip--warn">Kein Querformat</span>
                  {/if}
                </span>
                {#each f.hinweise as h (h)}
                  <span class="sg-meta block warnung"><strong>Hinweis:</strong> {h}</span>
                {/each}
              </span>
              <span class="dauer">
                {#if f.einstellbar}
                  <button
                    type="button"
                    class="sg-btn sg-btn--ghost sg-btn--symbol"
                    aria-label={`Folie ${i + 1} eine Sekunde kürzer`}
                    data-tip="Kürzer"
                    onclick={() =>
                      (dauern[f.id] = String(
                        Math.max(data.dauerGrenzen.min, (Number(dauern[f.id]) || 10) - 1),
                      ))}
                  >
                    <Icon name="minus" />
                  </button>
                  <label class="vh" for={`dauer-${f.id}`}>Dauer in Sekunden, Folie {i + 1}</label>
                  <input
                    class="sg-field__input zahl"
                    id={`dauer-${f.id}`}
                    name={`dauer_${f.id}`}
                    type="number"
                    min={data.dauerGrenzen.min}
                    max={data.dauerGrenzen.max}
                    step="1"
                    inputmode="numeric"
                    bind:value={dauern[f.id]}
                    aria-invalid={!dauerOk(dauern[f.id]) || fehlerFolie === f.id
                      ? 'true'
                      : undefined}
                    aria-describedby={!dauerOk(dauern[f.id]) || fehlerFolie === f.id
                      ? `dauer-fehler-${f.id}`
                      : undefined}
                  />
                  <span aria-hidden="true">s</span>
                  <button
                    type="button"
                    class="sg-btn sg-btn--ghost sg-btn--symbol"
                    aria-label={`Folie ${i + 1} eine Sekunde länger`}
                    data-tip="Länger"
                    onclick={() =>
                      (dauern[f.id] = String(
                        Math.min(data.dauerGrenzen.max, (Number(dauern[f.id]) || 10) + 1),
                      ))}
                  >
                    <Icon name="plus" />
                  </button>
                  {#if !dauerOk(dauern[f.id]) || fehlerFolie === f.id}
                    <span class="fehlertext" id={`dauer-fehler-${f.id}`}>
                      {fehlerFolie === f.id && fehler
                        ? fehler
                        : `Zwischen ${data.dauerGrenzen.min} und ${data.dauerGrenzen.max} Sekunden.`}
                    </span>
                  {/if}
                {:else if f.art === 'seite'}
                  {dauerText(f.dauer_ms)} <span class="sg-meta">(an der Seite)</span>
                {:else}
                  {dauerText(f.dauer_ms)} <span class="sg-meta">(Länge des Videos)</span>
                {/if}
              </span>
              <span class="pfeile">
                <button
                  type="button"
                  class="sg-btn sg-btn--ghost sg-btn--symbol"
                  aria-label={`Folie ${i + 1} „${f.medium}“ nach oben`}
                  data-tip="Nach oben"
                  disabled={i === 0}
                  onclick={() => schieben(i, i - 1)}
                >
                  <Icon fuer="Nach oben" />
                </button>
                <button
                  type="button"
                  class="sg-btn sg-btn--ghost sg-btn--symbol"
                  aria-label={`Folie ${i + 1} „${f.medium}“ nach unten`}
                  data-tip="Nach unten"
                  disabled={i === liste.length - 1}
                  onclick={() => schieben(i, i + 1)}
                >
                  <Icon fuer="Nach unten" />
                </button>
              </span>
            </li>
          {/each}
        </ol>
      </form>
      <p class="sg-meta" id="griff-hilfe">
        Reihenfolge am Griff ziehen, mit den Pfeilen oder per Tastatur (Griff, Leertaste, ↑ ↓,
        Leertaste; Esc bricht ab). Reihenfolge und Dauer gelten erst mit „Speichern“; Hinzufügen und
        Entfernen sofort.
      </p>
    {/if}
  </section>

  <aside class="seitlich">
    <section class="karte" aria-labelledby="einstellungen-titel">
      <div class="mit-hilfe">
        <h2 id="einstellungen-titel">Einstellungen</h2>
        <Hilfe thema="playlist.einstellungen" name="Einstellungen der Playlist" />
      </div>
      <form
        method="POST"
        action="?/speichern"
        class="einstellungen"
        use:enhance={behalten}
        novalidate
      >
        <div class="sg-field">
          <label class="sg-field__label" for="name">Name</label>
          <input
            class="sg-field__input"
            id="name"
            name="name"
            required
            maxlength="80"
            value={p.name}
          />
        </div>
        <div class="sg-field">
          <label class="sg-field__label" for="ausrichtung">Format</label>
          <select class="sg-field__input" id="ausrichtung" name="ausrichtung" value={p.ausrichtung}>
            {#each Object.entries(AUSRICHTUNG_TEXT) as [wert, text] (wert)}
              <option value={wert}>{text}</option>
            {/each}
          </select>
        </div>
        <input type="hidden" name="fussleiste_feld" value="1" />
        <div class="sg-field">
          <label class="sg-field__label" for="fussleiste">Fußleiste</label>
          <select
            class="sg-field__input"
            id="fussleiste"
            name="fussleiste"
            value={p.fussleiste ?? ''}
            aria-describedby="fussleiste-hinweis"
          >
            <option value="">Keine Fußleiste</option>
            {#each data.fussleisten as f (f.id)}
              <option value={f.id}>{f.name} ({f.plaetze})</option>
            {/each}
          </select>
          <span class="sg-meta" id="fussleiste-hinweis">
            Steht unter allen Folien und bleibt beim Wechsel stehen.
            <a class="sg-link--mehr" href="/inhalte/fussleisten">Fußleisten verwalten</a>
          </span>
        </div>
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
      </form>
      {#if p.eintraege.length === 0}
        <div class="oben">
          <Bestaetigen
            knopf="Playlist löschen"
            titel="Playlist löschen?"
            text={`„${p.name}“ und ihre Folien werden gelöscht. Die Medien bleiben erhalten.`}
            bestaetigen="Löschen"
            action="?/loeschen"
          />
        </div>
      {/if}
    </section>
    <section class="karte" aria-labelledby="vorschau-titel">
      <h2 id="vorschau-titel">So läuft sie</h2>
      {#if liste.length > 0}
        <div class={`vorschau vorschau--${vorschauFormat}`}>
          <LiveVorschau
            id={p.id}
            ausrichtung={vorschauFormat}
            name={`Playlist ${p.name}, ${vorschauFormat}`}
            quelle="playlist"
          />
        </div>
        <p class="sg-meta">Zeigt den gespeicherten Stand mit Fußleiste.</p>
      {:else}
        <p class="sg-meta">Noch keine Folien.</p>
      {/if}
    </section>

    <section class="karte" aria-labelledby="zeitplan-titel">
      <h2 id="zeitplan-titel">Läuft auf</h2>
      {#if p.eintraege.length === 0}
        <p class="sg-meta">Noch keiner Gruppe zugewiesen (Entwurf).</p>
      {:else}
        <ul class="laeuft">
          {#each p.eintraege as e (e.id)}
            <li><strong>{e.gruppe}</strong> <span class="sg-meta">{eintragText(e)}</span></li>
          {/each}
        </ul>
      {/if}
      {#if data.mitnutzung.length > 0}
        <h3>Auch auf Bildschirmen anderer Bereiche</h3>
        <ul class="laeuft">
          {#each data.mitnutzung as m, i (i)}
            <li><strong>{m.bildschirm}</strong> <span class="sg-meta">{m.text}</span></li>
          {/each}
        </ul>
      {/if}
      <div class="knoepfe">
        <a class="sg-btn sg-btn--secondary" href={`/zeitplaene?playlist=${p.id}`}>
          <Icon fuer="Im Zeitplan zuweisen" />Im Zeitplan zuweisen
        </a>
      </div>
    </section>
  </aside>
</div>

{#if data.umzug}
  <Umzug daten={data.umzug} name={p.name} art="die Playlist" {form} />
{/if}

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
  .oben {
    margin-top: var(--space-4);
  }
  .hinweise {
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--warning-soft);
    color: var(--warning);
  }
  .hinweise summary {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    font-weight: 600;
    cursor: pointer;
  }
  .hinweise ul {
    margin: var(--space-2) 0 0;
    padding-left: var(--space-6);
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
    margin: var(--space-3) 0 var(--space-2);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
  }
  .folien {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }
  .folien-kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .folien-kopf h2 {
    margin: 0;
  }
  .rechts {
    margin-left: auto;
  }
  .ablauf {
    display: flex;
    gap: 2px;
    height: 24px;
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .ablauf-teil {
    flex: 1 1 0;
    min-width: 4px;
    opacity: 0.8;
  }
  .legende {
    margin: calc(-1 * var(--space-2)) 0 0;
  }
  .punkt {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: var(--space-1);
    border-radius: 2px;
  }
  .punkt--medium {
    background: var(--accent);
  }
  .punkt--vorlage {
    background: var(--warning);
  }
  .punkt--seite {
    background: var(--success);
  }
  .speicherleiste,
  .sammel {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
  }
  .speicherleiste {
    position: sticky;
    top: var(--space-2);
    z-index: 3;
    background: var(--warning-soft);
    color: var(--warning);
    box-shadow: 0 2px 8px rgb(0 0 0 / 10%);
  }
  .speicherleiste strong {
    margin-right: auto;
  }
  .sammel {
    background: var(--surface-selected);
  }
  .sammel-dauer {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .zeile {
    position: relative;
    display: grid;
    /* the name keeps a readable width, even when the duration shows an error (0.133.7) */
    grid-template-columns: 44px 28px 24px 96px minmax(8rem, 1fr) auto auto;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--line);
    background: var(--surface-card);
    transition: transform 150ms ease;
  }
  .zieht .zeile {
    user-select: none;
  }
  .zeile.gezogen {
    z-index: 2;
    transition: none;
    border-radius: var(--radius-md);
    box-shadow:
      0 10px 24px rgb(21 23 26 / 18%),
      0 0 0 2px var(--accent);
  }
  .zeile.aufgenommen {
    border-radius: var(--radius-md);
    box-shadow: 0 0 0 2px var(--accent);
  }
  .griff {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink-secondary);
    cursor: grab;
    touch-action: none;
  }
  .zieht .griff {
    cursor: grabbing;
  }
  .griff[aria-pressed='true'] {
    background: var(--surface-selected);
  }
  .wahl {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .nr {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--ink-secondary);
  }
  img,
  .platzhalter {
    display: block;
    width: 96px;
    height: 54px;
    object-fit: cover;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .platzhalter--vorlage {
    background: var(--warning-soft);
  }
  .platzhalter--seite {
    background: var(--success-soft);
  }
  .titel {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .titel a {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
  }
  .block {
    display: block;
  }
  .warnung {
    color: var(--warning);
  }
  .dauer,
  .pfeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
  .dauer .fehlertext {
    flex-basis: 100%;
    /* does not widen the column: wraps within the width of field and buttons (0.133.7) */
    contain: inline-size;
  }
  .zahl {
    width: 5em;
  }
  .fehlertext {
    color: var(--danger-ink);
    font-size: var(--type-meta-size);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .laeuft {
    list-style: none;
    margin: 0 0 var(--space-3);
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .vorschau {
    margin-bottom: var(--space-2);
  }
  .vorschau--hoch {
    max-width: 12rem;
    margin-inline: auto;
  }
  .einstellungen {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    align-items: stretch;
  }
  .einstellungen > button {
    align-self: flex-start;
  }
  .haken {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  @media (max-width: 1100px) {
    .zweispaltig {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 720px) {
    .zeile {
      grid-template-columns: 44px 28px minmax(0, 1fr) auto;
    }
    .zeile .nr,
    .zeile img,
    .zeile .platzhalter {
      display: none;
    }
    .zeile .dauer,
    .zeile .pfeile {
      grid-column: 3 / -1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .zeile {
      transition: none;
    }
  }
</style>
