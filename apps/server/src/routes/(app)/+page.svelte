<script lang="ts">
  import { enhance } from '$app/forms';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { lage } from '#lib/lage.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const u = $derived(data.uebersicht);
  const s = $derived(data.system);
  const e = $derived(s?.einrichtung);
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  const EBENE: Record<string, string> = {
    notfall: 'Notfall',
    sonder: 'Sonder-Eintrag',
    ausnahme: 'Ausnahme',
    abschaltzeit: 'Abschaltzeit',
    spielplan: 'Aus dem Spielplan',
    fest: 'Feste Uhrzeit',
    rueckfall: 'Rückfall',
  };
  const LEGENDE = ['fest', 'spielplan', 'sonder', 'ausnahme', 'abschaltzeit', 'rueckfall'];
  const ACHSE = [6, 9, 12, 15, 18, 21, 24];
  const ZEICHEN: Record<string, string> = {
    online: '✓',
    warnung: '!',
    offline: '×',
    nie_verbunden: '–',
    gesperrt: '×',
    aus: '–',
  };
  const MARKE: Record<string, string> = {
    offline: 'sg-chip--off',
    warnung: 'sg-chip--warn',
    zeitplan: 'sg-chip--warn',
    bereich: 'sg-chip--warn',
  };

  const jetzt = $derived(new Date(data.jetzt));
  const heuteText = $derived(
    jetzt.toLocaleDateString('de-DE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Europe/Berlin',
    }) +
      ' · ' +
      jetzt.toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Berlin',
      }),
  );
  const zahl = (n: number) => n.toLocaleString('de-DE');
  const kurz = (d: string) => {
    const [, m, t] = d.split('-');
    return `${Number(t)}.${Number(m)}.`;
  };
  const gruppenText = (g: string[]) =>
    g.length === 0
      ? 'ohne Gruppe'
      : g.length === 1
        ? g[0]
        : `${g.slice(0, -1).join(', ')} und ${g.at(-1)}`;

  function zertifikatText(z: NonNullable<PageData['system']>['zertifikate'][number]): string {
    if (!z.gueltigBis) {
      return 'fehlt. Der Worker konnte es nicht ausstellen – prüfe seine Meldungen und die Zwischen-CA.';
    }
    const wann = z.abgelaufen
      ? `ist am ${datum(z.gueltigBis)} abgelaufen`
      : `läuft am ${datum(z.gueltigBis)} ab`;
    if (z.vonHand) {
      return `${wann}. Bereite den Wechsel vor (Betriebsanleitung, „Zwischen-CA wechseln“).`;
    }
    const fehler = z.fehler ? ' – die letzte Erneuerung ist fehlgeschlagen' : '';
    return `${wann} und wurde nicht automatisch erneuert${fehler}. Prüfe die Meldungen des Workers.`;
  }

  const anzahlAufmerksamkeit = $derived(
    (u?.aufmerksamkeit.length ?? 0) +
      (s ? s.zertifikate.length + s.geraete.length + (s.spielplanWarnung ? 1 : 0) : 0),
  );
</script>

<svelte:head>
  <title>Übersicht – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Übersicht</h1>
  <Hilfe thema="start.redaktion" name="Erste Schritte" />
</div>
<p class="einleitung">Hallo {data.benutzer.anzeigename} · {heuteText}</p>

{#if u}
  <ul class="kennzahlen" aria-label="Kennzahlen">
    {#if u.zahlen.gesamt !== null}
      <li class="sg-stat">
        <span class="sg-stat__label">Bildschirme online</span>
        <span class="sg-stat__value" data-testid="zahl-online">
          {zahl(u.zahlen.online ?? 0)} von {zahl(u.zahlen.gesamt)}
        </span>
        <a class="sg-stat__hint sg-link--mehr" href="/bildschirme/flotte">
          {u.zahlen.offline ?? 0} offline, {u.zahlen.warnung ?? 0} mit Warnung
        </a>
      </li>
    {/if}
    <li class="sg-stat">
      <span class="sg-stat__label">Lücken heute</span>
      <span class="sg-stat__value" data-testid="zahl-luecken">{zahl(u.zahlen.luecken.anzahl)}</span>
      {#if u.zahlen.luecken.erste}
        {@const l = u.zahlen.luecken.erste}
        <a class="sg-stat__hint sg-stat__hint--warn sg-link--mehr" href={`/zeitplaene/${l.id}`}>
          {l.gruppe}: {l.ab}{u.zahlen.luecken.anzahl > 1
            ? ` · +${u.zahlen.luecken.anzahl - 1} weitere`
            : ''}
        </a>
      {:else}
        <a class="sg-stat__hint sg-link--mehr" href="/zeitplaene">Alles geplant</a>
      {/if}
    </li>
    <li class="sg-stat">
      <span class="sg-stat__label">Kampagnen aktiv</span>
      <span class="sg-stat__value" data-testid="zahl-kampagnen">{zahl(u.zahlen.kampagnen)}</span>
      <a class="sg-stat__hint sg-link--mehr" href="/inhalte/kampagnen">Kampagnen</a>
    </li>
    {#if data.hinweise}
      <li class="sg-stat">
        <span class="sg-stat__label">Hinweise laufen jetzt</span>
        <span class="sg-stat__value" data-testid="zahl-hinweise">
          {zahl(u.zahlen.hinweise.laeuft)}
        </span>
        <a class="sg-stat__hint sg-link--mehr" href="/inhalte/hinweise">
          {u.zahlen.hinweise.geplant > 0
            ? `${zahl(u.zahlen.hinweise.geplant)} geplant`
            : 'Hinweise'}
        </a>
      </li>
    {/if}
    <li class="sg-stat">
      <span class="sg-stat__label">Folien im Umlauf</span>
      <span class="sg-stat__value" data-testid="zahl-folien">{zahl(u.zahlen.folien)}</span>
      <a class="sg-stat__hint sg-link--mehr" href="/inhalte/playlists">
        in {zahl(u.zahlen.playlists)}
        {u.zahlen.playlists === 1 ? 'Playlist' : 'Playlists'}
      </a>
    </li>
  </ul>
{/if}

{#if e && !e.ausgeblendet && !e.fertig}
  <section class="karte einrichtung" aria-labelledby="einrichtung-titel" data-testid="einrichtung">
    <div class="kopf">
      <div class="mit-hilfe">
        <h2 id="einrichtung-titel">Einrichtung</h2>
        <Hilfe thema="tutorial.it-einrichten" name="Einrichtung" />
      </div>
      <div class="einrichtung__kopf-rechts">
        <span class="sg-meta" data-testid="einrichtung-stand">
          {e.erledigt} von {e.schritte.length} erledigt
        </span>
        <form method="POST" action="?/einrichtung" use:enhance data-ohne-schutz>
          <input type="hidden" name="art" value="ausblenden" />
          <button class="sg-btn sg-btn--ghost" type="submit">
            <Icon fuer="Ausblenden" />Ausblenden
          </button>
        </form>
      </div>
    </div>
    <ol class="liste" data-testid="einrichtung-schritte">
      {#each e.schritte as schritt (schritt.id)}
        <li data-testid={`einrichtung-${schritt.id}`}>
          <div class="was">
            <span
              class={`sg-chip ${schritt.erledigt ? 'sg-chip--ok' : schritt.uebersprungen ? 'sg-chip--idle' : 'sg-chip--warn'}`}
            >
              {schritt.erledigt ? 'Erledigt' : schritt.uebersprungen ? 'Übersprungen' : 'Offen'}
            </span>
            <p>
              {schritt.titel}
              {#if !schritt.erledigt}<small>{schritt.text}</small>{/if}
            </p>
          </div>
          {#if !schritt.erledigt}
            <div class="einrichtung__knoepfe">
              {#if schritt.href && schritt.knopf && !schritt.uebersprungen}
                <a class="sg-btn sg-btn--secondary" href={schritt.href}>
                  <Icon fuer={schritt.knopf} />{schritt.knopf}
                </a>
              {/if}
              <form method="POST" action="?/einrichtung" use:enhance data-ohne-schutz>
                <input type="hidden" name="schritt" value={schritt.id} />
                {#if schritt.uebersprungen}
                  <input type="hidden" name="art" value="zuruecknehmen" />
                  <button class="sg-btn sg-btn--ghost" type="submit">
                    <Icon fuer="Wieder aufnehmen" />Wieder aufnehmen
                  </button>
                {:else}
                  <input type="hidden" name="art" value="ueberspringen" />
                  <button class="sg-btn sg-btn--ghost" type="submit">
                    <Icon fuer="Überspringen" />Überspringen
                  </button>
                {/if}
              </form>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  </section>
{/if}

<div class="raster">
  <div class="links">
    <section class="karte" aria-labelledby="aufmerksamkeit-titel">
      <div class="kopf">
        <h2 id="aufmerksamkeit-titel">Braucht Aufmerksamkeit</h2>
        {#if anzahlAufmerksamkeit > 0}
          <span class="sg-meta">
            {anzahlAufmerksamkeit}
            {anzahlAufmerksamkeit === 1 ? 'Punkt' : 'Punkte'}
          </span>
        {/if}
      </div>
      {#if anzahlAufmerksamkeit === 0}
        <p class="alles-gut" data-testid="alles-gut">
          <span class="sg-chip sg-chip--ok">Alles in Ordnung</span>
          Gerade braucht nichts deine Aufmerksamkeit.
        </p>
      {:else}
        <ul class="liste" data-testid="aufmerksamkeit">
          {#if s}
            {#each s.zertifikate as z (z.art)}
              <li>
                <div class="was">
                  <span class="sg-chip sg-chip--warn">Zertifikat</span>
                  <p><strong>{z.name}</strong> <small>{zertifikatText(z)}</small></p>
                </div>
              </li>
            {/each}
            {#if s.spielplanWarnung}
              <li>
                <div class="was">
                  <span class="sg-chip sg-chip--warn">Spielplan-API</span>
                  <p><strong>Spielplan-API prüfen</strong> <small>{s.spielplanWarnung}</small></p>
                </div>
                <a class="sg-btn sg-btn--secondary" href="/verwaltung/datenquelle">
                  <Icon fuer="Zur Datenquelle" />Zur Datenquelle
                </a>
              </li>
            {/if}
            {#each s.geraete as g (g.id)}
              <li>
                <div class="was">
                  <span class="sg-chip sg-chip--warn">Gerät</span>
                  <p>
                    <strong>{g.name}</strong>
                    <small>
                      {#if g.grund === 'kopplung'}Kopplung nötig – das Gerät fragt neu an.
                      {:else if g.grund === 'abgelaufen'}Gerätezertifikat abgelaufen – neu koppeln.
                      {:else}Gerätezertifikat läuft am {datum(g.gueltigBis)} ab und ist nicht erneuert.{/if}
                    </small>
                  </p>
                </div>
                <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${g.id}`}>
                  <Icon fuer="Bildschirm öffnen" />Bildschirm öffnen
                </a>
              </li>
            {/each}
          {/if}
          {#each u?.aufmerksamkeit ?? [] as h, i (i)}
            <li data-art={h.art}>
              <div class="was">
                <span class={`sg-chip ${MARKE[h.art]}`}>{h.marke}</span>
                <p><strong>{h.titel}</strong> <small>{h.text}</small></p>
              </div>
              <div class="knoepfe">
                {#each h.links as l (l.href)}
                  <a
                    class={`sg-btn ${l.haupt ? 'sg-btn--primary' : 'sg-btn--secondary'}`}
                    href={l.href}
                  >
                    <Icon fuer={l.text} />{l.text}
                  </a>
                {/each}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    {#if u && u.gruppen.length > 0}
      <section class="karte" aria-labelledby="heute-titel">
        <div class="kopf">
          <h2 id="heute-titel">Heute je Gruppe</h2>
          <a class="sg-link--mehr" href={data.it ? '/bildschirme?ansicht=wand' : '/zeitplaene'}>
            {data.it ? 'Wand öffnen' : 'Zeitpläne'}
          </a>
        </div>
        <div class="zeitleiste" class:mit-player={data.it}>
          <div class="achse" aria-hidden="true">
            {#each ACHSE as h (h)}
              <span use:lage={{ links: ((h - 6) / 18) * 100 }}>{h}</span>
            {/each}
          </div>
          {#each u.gruppen as g (g.id)}
            <div class="zeile" data-testid="gruppe-heute">
              <a class="name sg-link--objekt" href={`/zeitplaene/${g.id}`}>{g.name}</a>
              <div class="balken" aria-hidden="true">
                {#each g.leiste.stuecke as st (st.links)}
                  <span
                    class={`stueck ebene-${st.ebene}`}
                    use:lage={{ links: st.links, breite: st.breite }}
                    title={`${st.vonZeit}–${st.bisZeit} ${st.text} (${EBENE[st.ebene]})`}
                  >
                    {st.breite >= 12 && st.ebene !== 'abschaltzeit' ? st.text : ''}
                  </span>
                {/each}
                {#if g.leiste.jetzt !== null}
                  <span class="jetzt" use:lage={{ links: g.leiste.jetzt }}></span>
                {/if}
              </div>
              {#if data.it}
                <ul class="player" aria-label={`Player der Gruppe ${g.name}`}>
                  {#each g.player as p (p.id)}
                    <li>
                      <a
                        class={`kaestchen ${p.status}`}
                        href={`/bildschirme/${p.id}/diagnose`}
                        title={`${p.name} (${p.kuerzel}): ${p.text}`}
                      >
                        <b aria-hidden="true">{ZEICHEN[p.status]}</b>
                        <span>{p.kuerzel.replace(/^S-/, '')}</span>
                        <span class="sr-only"> – {p.name}: {p.text}</span>
                      </a>
                    </li>
                  {/each}
                </ul>
              {/if}
              <p class="satz">
                {#if g.leiste.jetztText}
                  Jetzt: <strong>{g.leiste.jetztText}</strong>{#if g.leiste.danachText}
                    · danach {g.leiste.danachText}{/if}
                {:else}
                  Heute nichts geplant.
                {/if}
              </p>
              <ul class="sr-only">
                {#each g.leiste.stuecke as st (st.links)}
                  <li>{st.vonZeit}–{st.bisZeit}: {st.text} ({EBENE[st.ebene]})</li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
        {#if u.weitereGruppen > 0}
          <p class="sg-meta mehr">
            <a class="sg-link--mehr" href="/zeitplaene">
              Alle Gruppen ({zahl(u.gruppen.length + u.weitereGruppen)})
            </a>
          </p>
        {/if}
        <ul class="legende" aria-hidden="true">
          {#each LEGENDE as e (e)}
            <li><span class={`farbe ebene-${e}`}></span>{EBENE[e]}</li>
          {/each}
          <li><span class="farbe jetzt-farbe"></span>jetzt</li>
        </ul>
        {#if data.it}
          <ul class="legende" aria-hidden="true">
            <li><span class="farbe kaestchen online"></span>✓ online</li>
            <li><span class="farbe kaestchen warnung"></span>! Warnung</li>
            <li><span class="farbe kaestchen offline"></span>× offline</li>
            <li><span class="farbe kaestchen aus"></span>– Display aus oder nie verbunden</li>
          </ul>
        {/if}
      </section>
    {/if}
  </div>

  {#if u || s}
    <div class="rechts">
      {#if u}
        <section class="karte" aria-labelledby="kampagnen-titel">
          <div class="kopf">
            <h2 id="kampagnen-titel">Kampagnen</h2>
            <a class="sg-link--mehr" href="/inhalte/kampagnen">Alle</a>
          </div>
          {#if u.kampagnen.length === 0 && u.geplant.length === 0}
            <p class="sg-meta">Gerade läuft keine Kampagne.</p>
          {:else}
            <ul class="liste kampagnen" data-testid="kampagnen">
              {#each u.kampagnen as k (k.id)}
                <li>
                  <a class="sg-link--objekt" href={`/inhalte/kampagnen/${k.id}`}>{k.titel}</a>
                  <small>
                    {gruppenText(k.gruppen)} · {k.ende
                      ? `bis ${kurz(k.ende)}`
                      : 'bis zur letzten Vorstellung'}
                  </small>
                </li>
              {/each}
              {#each u.geplant as k (k.id)}
                <li>
                  <span class="sg-chip sg-chip--idle">Geplant</span>
                  <a class="sg-link--objekt" href={`/inhalte/kampagnen/${k.id}`}>{k.titel}</a>
                  <small>startet am {kurz(k.start)}</small>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}

      {#if s}
        <section class="karte" aria-labelledby="system-titel">
          <h2 id="system-titel">System</h2>
          <ul class="liste" data-testid="system">
            <li>
              <div class="was">
                <span
                  class={`sg-chip ${s.spielplanWarnung ? 'sg-chip--warn' : s.spielplanAbruf ? 'sg-chip--ok' : 'sg-chip--idle'}`}
                >
                  {s.spielplanWarnung ? 'Prüfen' : s.spielplanAbruf ? 'OK' : 'Keiner'}
                </span>
                <p>
                  Spielplan-API
                  <small>
                    {s.spielplanAbruf
                      ? `letzter Abruf ${datumZeit(s.spielplanAbruf)}`
                      : 'noch kein Abruf'}
                  </small>
                </p>
              </div>
            </li>
            <li>
              <div class="was">
                <span
                  class={`sg-chip ${s.sicherung?.status === 'ok' ? 'sg-chip--ok' : s.sicherung?.status === 'fehler' ? 'sg-chip--off' : 'sg-chip--idle'}`}
                >
                  {s.sicherung?.status === 'ok'
                    ? 'OK'
                    : s.sicherung?.status === 'fehler'
                      ? 'Fehler'
                      : s.sicherung
                        ? 'Läuft'
                        : 'Keine'}
                </span>
                <p>
                  <a class="sg-link--objekt" href="/verwaltung/datensicherung">Datensicherung</a>
                  <small>
                    {s.sicherung ? datumZeit(s.sicherung.zeit) : 'noch keine Sicherung'}
                  </small>
                </p>
              </div>
            </li>
            <li>
              <div class="was">
                <span class={`sg-chip ${s.zertifikate.length ? 'sg-chip--warn' : 'sg-chip--ok'}`}>
                  {s.zertifikate.length ? 'Prüfen' : 'OK'}
                </span>
                <p>
                  Zertifikate
                  <small>
                    {s.zertifikatBis
                      ? `gültig bis ${datum(s.zertifikatBis)}, Erneuerung automatisch`
                      : 'noch nicht ausgestellt'}
                  </small>
                </p>
              </div>
            </li>
            {#if e}
              <li data-testid="system-einrichtung">
                <div class="was">
                  <span
                    class={`sg-chip ${e.fertig ? 'sg-chip--ok' : e.ausgeblendet ? 'sg-chip--idle' : 'sg-chip--warn'}`}
                  >
                    {e.fertig ? 'Fertig' : e.ausgeblendet ? 'Ausgeblendet' : 'Offen'}
                  </span>
                  <p>
                    Einrichtung
                    <small>
                      {e.erledigt} von {e.schritte.length} Schritten erledigt oder übersprungen
                    </small>
                  </p>
                </div>
                {#if e.ausgeblendet && !e.fertig}
                  <form method="POST" action="?/einrichtung" use:enhance data-ohne-schutz>
                    <input type="hidden" name="art" value="einblenden" />
                    <button class="sg-btn sg-btn--ghost" type="submit">
                      <Icon fuer="Einblenden" />Einblenden
                    </button>
                  </form>
                {/if}
              </li>
            {/if}
          </ul>
        </section>
      {/if}
    </div>
  {/if}
</div>

<style>
  .einleitung {
    margin: 0 0 var(--space-4);
    color: var(--ink-secondary);
  }
  .kennzahlen {
    list-style: none;
    margin: 0 0 var(--space-4);
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
    gap: var(--space-3);
  }
  .kennzahlen .sg-stat {
    min-width: 0;
  }
  .raster {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  .links {
    flex: 999 1 40rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .rechts {
    flex: 1 1 20rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .einrichtung {
    margin-bottom: var(--space-5);
  }
  .einrichtung__kopf-rechts,
  .einrichtung__knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    align-items: center;
  }
  .karte {
    background: var(--surface-card);
    border: 1px solid var(--line-card);
    box-shadow: var(--shadow-card);
    border-radius: var(--radius-xl);
    padding: var(--space-5);
    min-width: 0;
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .liste > li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    justify-content: space-between;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--line);
  }
  .liste > li:first-child {
    border-top: 0;
    padding-top: 0;
  }
  .was {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    flex: 1 1 20rem;
    min-width: 0;
  }
  .was p {
    margin: 0;
  }
  .was small,
  .kampagnen small {
    display: block;
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  .was .sg-chip {
    flex: none;
  }
  .kampagnen > li {
    display: block;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .alles-gut {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    align-items: center;
    color: var(--ink-secondary);
  }

  /* timeline: name | bar | players (IT); sentence below */
  .zeitleiste {
    --name: 7rem;
    --player: 0px;
  }
  .zeitleiste.mit-player {
    --player: 10rem;
  }
  .achse {
    position: relative;
    height: 1.25rem;
    margin-left: calc(var(--name) + var(--space-3));
    font-size: var(--type-meta-size);
    color: var(--ink-secondary);
  }
  .mit-player .achse {
    margin-right: calc(var(--player) + var(--space-3));
  }
  .achse span {
    position: absolute;
    transform: translateX(-50%);
  }
  .achse span:first-child {
    transform: none;
  }
  .achse span:last-child {
    transform: translateX(-100%);
  }
  .zeile {
    display: grid;
    grid-template-columns: var(--name) minmax(0, 1fr);
    gap: var(--space-1) var(--space-3);
    align-items: center;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--line);
  }
  .mit-player .zeile {
    grid-template-columns: var(--name) minmax(0, 1fr) var(--player);
  }
  .zeile:first-of-type {
    border-top: 0;
  }
  .name {
    font-weight: 600;
    min-height: var(--size-touch);
    display: flex;
    align-items: center;
    overflow-wrap: anywhere;
  }
  .satz {
    grid-column: 2 / -1;
    margin: 0;
    font-size: var(--type-meta-size);
    color: var(--ink-secondary);
  }
  .satz strong {
    color: var(--ink);
  }
  .balken {
    position: relative;
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    overflow: visible;
  }
  .stueck {
    position: absolute;
    top: 0;
    bottom: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding: 0 var(--space-1);
    font-size: var(--type-meta-size);
    line-height: 32px;
    border-right: 2px solid var(--surface-card);
    box-sizing: border-box;
  }
  .jetzt {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    margin-left: -1px;
    background: var(--ink);
  }
  .player {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    justify-content: flex-end;
  }
  .kaestchen {
    width: var(--size-touch);
    height: var(--size-touch);
    box-sizing: border-box;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: var(--type-chip-size);
    font-weight: 700;
    line-height: 1.1;
    text-decoration: none;
    font-variant-numeric: tabular-nums;
  }
  .kaestchen.online {
    background: var(--success-soft);
    color: var(--success);
  }
  .kaestchen.warnung {
    background: var(--warning-soft);
    color: var(--warning);
    border-color: var(--warning);
  }
  .kaestchen.offline,
  .kaestchen.gesperrt {
    background: var(--danger-soft);
    color: var(--danger-ink);
    border-color: var(--danger);
  }
  .kaestchen.aus,
  .kaestchen.nie_verbunden {
    background: var(--surface-subtle);
    color: var(--ink-secondary);
    border-color: var(--line-field);
  }
  .mehr {
    margin: var(--space-2) 0 0;
  }
  .legende {
    list-style: none;
    margin: var(--space-3) 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    font-size: var(--type-meta-size);
    color: var(--ink-secondary);
  }
  .legende .farbe {
    display: inline-block;
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 3px;
    margin-right: var(--space-1);
    vertical-align: -2px;
  }
  .legende .farbe.kaestchen {
    width: 0.9rem;
    height: 0.9rem;
  }
  .jetzt-farbe {
    background: var(--ink);
    width: 3px !important;
  }
  .ebene-fest {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .ebene-spielplan {
    background: var(--success-soft);
    color: var(--success);
  }
  .ebene-sonder {
    background: var(--kind-image-soft);
    color: var(--kind-image);
  }
  .ebene-ausnahme {
    background: var(--warning-soft);
    color: var(--warning);
  }
  .ebene-abschaltzeit {
    background: var(--ink-muted);
    color: var(--ink-inverse);
  }
  .ebene-rueckfall {
    background: var(--surface-card);
    color: var(--ink-muted);
    box-shadow: inset 0 0 0 1px var(--line-field);
  }
  .ebene-notfall {
    background: var(--danger);
    color: var(--ink-inverse);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    margin: 0;
    padding: 0;
  }
  @media (max-width: 40rem) {
    .zeile,
    .mit-player .zeile {
      grid-template-columns: minmax(0, 1fr);
    }
    .achse,
    .mit-player .achse {
      margin: 0;
    }
    .satz {
      grid-column: 1;
    }
    .player {
      justify-content: flex-start;
    }
  }
</style>
