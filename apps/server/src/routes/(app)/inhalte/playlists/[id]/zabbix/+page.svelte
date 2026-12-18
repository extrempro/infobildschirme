<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import KartenEditor from '#lib/components/KartenEditor.svelte';
  import { enhance } from '$app/forms';
  import { tunnelZiel, type Zuordnung } from '@infobildschirme/manifest';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const fehler = $derived(form?.fehler ?? null);
  const feld = $derived(form?.feld ?? '');
  const neu = $derived(data.folie === null);
  const statistik = $derived(data.ansicht === 'statistik');
  const karte = $derived(data.ansicht === 'karte');
  const mitGruppen = $derived(
    data.ansicht === 'gruppen' || data.ansicht === 'engpaesse' || data.ansicht === 'netz',
  );
  const standorte = $derived(data.ansicht === 'standorte');
  // svelte-ignore state_referenced_locally
  let tunnelKatalog = $state([...data.tunnel]);
  /** Choice per tunnel: '' = automatic, '-' = do not show, otherwise the site. */
  // svelte-ignore state_referenced_locally
  let wahlTunnel = $state<Record<string, string>>(
    Object.fromEntries(
      data.werte.zuordnung.map((z) => [`${z.firewall}|${z.tunnel}`, z.ziel ?? '-']),
    ),
  );
  const orte = $derived(
    [...new Set(tunnelKatalog.map((t) => t.standort).filter((s): s is string => !!s))].sort(
      (a, b) => a.localeCompare(b, 'de'),
    ),
  );
  const tunnelZeilen = $derived(
    [
      ...tunnelKatalog,
      // assigned earlier, but no longer in Zabbix: still listed, so it can be reset
      ...data.werte.zuordnung
        .filter(
          (z) => !tunnelKatalog.some((t) => t.firewall === z.firewall && t.tunnel === z.tunnel),
        )
        .map((z) => ({ firewall: z.firewall, tunnel: z.tunnel, standort: null, fehlt: true })),
    ].map((t) => {
      const auto = tunnelZiel(t.tunnel, orte, t.standort);
      return { ...t, schluessel: `${t.firewall}|${t.tunnel}`, auto };
    }),
  );
  const zuordnungJson = $derived(
    JSON.stringify(
      tunnelZeilen.flatMap((t): Zuordnung[] => {
        const w = wahlTunnel[t.schluessel] ?? '';
        return w === ''
          ? []
          : [{ firewall: t.firewall, tunnel: t.tunnel, ziel: w === '-' ? null : w }];
      }),
    ),
  );
  const ohneZiel = $derived(
    tunnelZeilen.filter((t) => !t.auto && (wahlTunnel[t.schluessel] ?? '') === '').length,
  );
  // svelte-ignore state_referenced_locally
  let gruppenKatalog = $state([...data.gruppen]);
  // svelte-ignore state_referenced_locally
  let gruppenWahl = $state<string[]>([...(form?.werte?.gruppen ?? data.werte.gruppen)]);
  // after a failed save the editor keeps what was sent
  const karteStart = $derived(
    (form && 'karte' in form && form.karte && typeof form.karte === 'object'
      ? form.karte
      : data.karte) as typeof data.karte,
  );
  const titel = $derived(`${neu ? 'Neue Folie' : 'Folie bearbeiten'}: ${data.name}`);
  const fehlerVon = (n: string) => (feld === n && fehler ? `${n}-fehler` : undefined);

  interface Wert {
    itemid: string;
    host: string;
    name: string;
    einheit: string;
  }

  // svelte-ignore state_referenced_locally
  let quelle = $state(form?.werte?.quelle ?? data.werte.quelle);
  // svelte-ignore state_referenced_locally
  let werte = $state<Wert[]>([...data.werte.items]);
  // svelte-ignore state_referenced_locally
  let hosts = $state<string[]>([...data.hosts]);
  let host = $state('');
  let angebot = $state<Wert[]>([]);
  let wahl = $state('');
  let laedt = $state(false);

  async function katalog(params: Record<string, string>) {
    const r = await fetch(
      `/inhalte/playlists/${data.playlist.id}/zabbix/katalog?${new URLSearchParams({ quelle, ...params })}`,
    );
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  /** Another source: its hosts; chosen values of the old one no longer fit. */
  // svelte-ignore state_referenced_locally
  let kartenHosts = $state([...data.kartenHosts]);
  let karteNeu = $state(false);

  async function quelleGewechselt() {
    werte = [];
    if (standorte) {
      // tunnels of another source: start without manual assignments
      wahlTunnel = {};
      tunnelKatalog = quelle
        ? ((await katalog({ art: 'tunnel' })) as { tunnel: typeof tunnelKatalog }).tunnel
        : [];
      return;
    }
    if (mitGruppen) {
      // groups of another source: start with none (= all)
      gruppenWahl = [];
      gruppenKatalog = quelle
        ? ((await katalog({ art: 'gruppen' })) as { gruppen: typeof gruppenKatalog }).gruppen
        : [];
      return;
    }
    host = '';
    angebot = [];
    if (karte) {
      // hosts of another source: start with an empty map
      karteNeu = true;
      kartenHosts = quelle
        ? ((await katalog({ art: 'karte' })) as { hosts: { hostid: string; name: string }[] }).hosts
        : [];
      return;
    }
    hosts = quelle ? ((await katalog({})) as { hosts: string[] }).hosts : [];
  }

  async function hostGewechselt() {
    wahl = '';
    angebot = [];
    if (!host) return;
    laedt = true;
    try {
      angebot = ((await katalog({ host })) as { items: Wert[] }).items;
    } finally {
      laedt = false;
    }
  }

  function uebernehmen() {
    const w = angebot.find((a) => a.itemid === wahl);
    if (!w || werte.some((x) => x.itemid === w.itemid) || werte.length >= data.itemsMax) return;
    werte = [...werte, w];
    wahl = '';
  }

  const wertText = (w: Wert) =>
    w.name ? `${w.name}${w.einheit ? ` (${w.einheit})` : ''}` : 'Wert gibt es in Zabbix nicht mehr';
</script>

<svelte:head>
  <title>{titel} – {data.playlist.name} – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: data.playlist.name, href: `/inhalte/playlists/${data.playlist.id}` },
    { text: 'Zabbix' },
  ]}
/>
<div class="mit-hilfe">
  <h1>{titel}</h1>
  <Hilfe thema="vorlagen.zabbix" name="Zabbix-Folie" />
</div>
<p class="einleitung">
  {#if standorte}
    Die Verbindungen zwischen den Standorten über die VPN-Tunnel der Firewalls, je Paar von
    Standorten mit Zustand. Den Ziel-Standort eines Tunnels erkennt die Folie am Namen des Tunnels;
    wo das nicht klappt, ordnest du ihn hier von Hand zu.
  {:else if data.ansicht === 'gruppen'}
    Je Host-Gruppe aus Zabbix, wie viele Hosts ohne Problem sind und wie schwer die Probleme der
    übrigen sind – Gruppen mit Problemen zuerst. Ohne Auswahl zeigt die Folie alle Gruppen.
  {:else if data.ansicht === 'engpaesse'}
    Die fünf Hosts mit der höchsten CPU-Last, dem vollsten Arbeitsspeicher und dem vollsten
    Plattenplatz – aus den Standard-Vorlagen für Linux und Windows. Ohne Auswahl zählen alle Hosts.
  {:else if data.ansicht === 'netz'}
    Switche und Router der gewählten Host-Gruppen: wie viele erreichbar sind, je Standort der
    höchste Uplink, die am stärksten ausgelasteten Ports und Ports mit Fehlern – aus den
    Standard-Vorlagen für Netzwerkgeräte. Ein Uplink ist ein Port, dessen Beschreibung mit „Uplink“
    beginnt.
  {:else if data.ansicht === 'wan'}
    Je Firewall mit SD-WAN die Leitungen mit Zustand und Verkehr und die SD-WAN-Prüfungen mit
    Latenz, Jitter und Verlust – alles aus der SNMP-Vorlage der Firewalls in Zabbix, ohne dass du
    Werte auswählst.
  {:else if data.ansicht === 'wlan'}
    Die Access Points aller Firewalls der Datenquelle: wie viele online sind, verbundene Geräte je
    Standort und welche Access Points unten sind – aus der SNMP-Vorlage der Firewalls in Zabbix,
    ohne dass du Werte auswählst.
  {:else if data.ansicht === 'firewalls'}
    Je Firewall CPU, Speicher, Platte, Sitzungen, Laufzeit, Hochverfügbarkeit und das schwerste
    offene Problem – aus der SNMP-Vorlage der Firewalls in Zabbix, ohne dass du Werte auswählst.
  {:else if karte}
    Eine eigene Karte: Hosts aus Zabbix auf einem Bild oder Raster, mit Linien verbunden. Auf dem
    Bildschirm zeigt jeder Host seinen Zustand – mit Wort und Farbe.
  {:else if statistik}
    Der Verlauf von bis zu {data.itemsMax} Werten aus Zabbix, je Wert ein eigenes Feld mit Linie, aktuellem
    Wert, Minimum und Maximum. Die Werte holt der Server jede Minute.
  {:else}
    Offene Probleme nach Schweregrad, die überwachten Hosts und die wichtigsten Probleme mit Host
    und Dauer. Die Zahlen holt der Server jede Minute von Zabbix; der Bildschirm zeigt, von wann sie
    sind.
  {/if}
</p>

{#if fehler && !fehlerVon(feld)}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

{#if data.quellen.length === 0}
  <div class="sg-notice abstand" role="status">
    <span>
      In diesem Bereich gibt es noch keine Zabbix-Datenquelle. Die IT legt sie unter Verwaltung ›
      Datenquellen an.
    </span>
  </div>
{:else}
  <form method="POST" class="karte formular" use:enhance novalidate>
    <input type="hidden" name="ansicht" value={data.ansicht} />
    <div class="sg-field" class:sg-field--error={feld === 'quelle'}>
      <label class="sg-field__label" for="quelle">Datenquelle</label>
      <select
        class="sg-field__input"
        id="quelle"
        name="quelle"
        bind:value={quelle}
        onchange={quelleGewechselt}
        aria-invalid={feld === 'quelle' ? 'true' : undefined}
        aria-describedby={fehlerVon('quelle')}
      >
        {#if data.quellen.length > 1 && !quelle}
          <option value="">Bitte wählen</option>
        {/if}
        {#each data.quellen as q (q.id)}
          <option value={q.id}>{q.name}{q.aktiv ? '' : ' (Abruf aus)'}</option>
        {/each}
      </select>
      {#if fehlerVon('quelle')}
        <span class="sg-field__hint" id="quelle-fehler">{fehler}</span>
      {/if}
    </div>

    {#if karte}
      {#key quelle}
        <KartenEditor
          karte={karteNeu
            ? { format: karteStart.format, hintergrund: null, knoten: [], verbindungen: [] }
            : karteStart}
          hosts={kartenHosts}
          bilder={data.bilder}
          max={data.knotenMax}
          fehler={feld === 'karte' ? fehler : null}
        />
      {/key}
    {/if}

    {#if standorte}
      <input type="hidden" name="zuordnung" value={zuordnungJson} />
      <fieldset class="auswahl" aria-describedby={fehlerVon('zuordnung') ?? 'tunnel-hinweis'}>
        <legend class="sg-field__label">Tunnel und Ziel-Standort</legend>
        {#if fehlerVon('zuordnung')}
          <span class="sg-field__hint fehler-text" id="zuordnung-fehler">{fehler}</span>
        {:else}
          <span class="sg-field__hint" id="tunnel-hinweis">
            „Automatisch“ nimmt den Standort, dessen Name im Tunnelnamen steht. Den Standort einer
            Firewall nennt ihr Host-Tag <code>standort</code> in Zabbix.
            {#if ohneZiel > 0}{ohneZiel}
              {ohneZiel === 1 ? 'Tunnel hat' : 'Tunnel haben'} noch kein Ziel.{/if}
          </span>
        {/if}
        {#if tunnelZeilen.length === 0}
          <p class="sg-meta" role="status">
            Für diese Datenquelle liegen noch keine VPN-Tunnel vor. Der Server lädt sie alle 15
            Minuten aus Zabbix (SNMP-Vorlage der Firewalls); versuche es gleich noch einmal.
          </p>
        {:else}
          <table class="sg-table tunnel">
            <caption class="vh">Tunnel und Ziel-Standort</caption>
            <thead>
              <tr>
                <th scope="col">Tunnel</th>
                <th scope="col">Führt zu</th>
              </tr>
            </thead>
            <tbody>
              {#each tunnelZeilen as t (t.schluessel)}
                <tr>
                  <th scope="row">
                    <strong class:fehlt={'fehlt' in t}>{t.tunnel}</strong>
                    <span class="sg-meta">
                      {t.firewall}{t.standort ? ` · ${t.standort}` : ''}{'fehlt' in t
                        ? ' · gibt es in Zabbix nicht mehr'
                        : ''}
                    </span>
                  </th>
                  <td>
                    <select
                      class="sg-field__input"
                      aria-label={`Führt zu: ${t.tunnel} auf ${t.firewall}`}
                      value={wahlTunnel[t.schluessel] ?? ''}
                      onchange={(ev) =>
                        (wahlTunnel = {
                          ...wahlTunnel,
                          [t.schluessel]: (ev.currentTarget as HTMLSelectElement).value,
                        })}
                    >
                      <option value="">Automatisch: {t.auto ?? 'nicht erkannt'}</option>
                      {#each orte.filter((o) => o !== t.standort) as o (o)}
                        <option value={o}>{o}</option>
                      {/each}
                      <option value="-">Nicht zeigen</option>
                    </select>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </fieldset>
    {/if}

    {#if mitGruppen}
      {@const fremd = gruppenWahl.filter((g) => !gruppenKatalog.some((k) => k.groupid === g))}
      <fieldset class="auswahl" aria-describedby={fehlerVon('gruppen') ?? 'gruppen-hinweis'}>
        <legend class="sg-field__label">
          Host-Gruppen (optional, {gruppenWahl.length} von höchstens {data.gruppenMax})
        </legend>
        {#if fehlerVon('gruppen')}
          <span class="sg-field__hint fehler-text" id="gruppen-fehler">{fehler}</span>
        {:else}
          <span class="sg-field__hint" id="gruppen-hinweis">
            Keine gewählt: alle Gruppen bzw. alle Hosts.
          </span>
        {/if}
        {#if gruppenKatalog.length === 0}
          <p class="sg-meta" role="status">
            Für diese Datenquelle liegen noch keine Host-Gruppen vor. Der Server lädt sie alle 15
            Minuten aus Zabbix; versuche es gleich noch einmal.
          </p>
        {/if}
        {#each fremd as g (g)}
          <label class="haken fehlt">
            <input type="checkbox" name="gruppe" value={g} bind:group={gruppenWahl} />
            Gruppe gibt es in Zabbix nicht mehr
          </label>
        {/each}
        <div class="gruppen">
          {#each gruppenKatalog as g (g.groupid)}
            <label class="haken">
              <input
                type="checkbox"
                name="gruppe"
                value={g.groupid}
                bind:group={gruppenWahl}
                disabled={!gruppenWahl.includes(g.groupid) && gruppenWahl.length >= data.gruppenMax}
              />
              {g.name}
            </label>
          {/each}
        </div>
      </fieldset>
    {/if}

    {#if statistik}
      <fieldset class="auswahl">
        <legend class="sg-field__label">Zeitraum</legend>
        {#each data.zeitraeume as z (z.wert)}
          <label class="haken">
            <input
              type="radio"
              name="zeitraum"
              value={z.wert}
              checked={data.werte.zeitraum === z.wert}
            />
            {z.text.charAt(0).toUpperCase() + z.text.slice(1)}
          </label>
        {/each}
      </fieldset>

      <fieldset class="auswahl werte" aria-describedby={fehlerVon('werte') ?? 'werte-hinweis'}>
        <legend class="sg-field__label">Werte ({werte.length} von {data.itemsMax})</legend>
        {#if werte.length > 0}
          <ul class="gewaehlt" aria-label="Gewählte Werte">
            {#each werte as w (w.itemid)}
              <li>
                <input type="hidden" name="item" value={w.itemid} />
                <span class="wert">
                  <strong class:fehlt={!w.name}>{wertText(w)}</strong>
                  {#if w.host}<span class="sg-meta">{w.host}</span>{/if}
                </span>
                <button
                  type="button"
                  class="sg-btn sg-btn--secondary sg-btn--symbol"
                  aria-label={`${w.name || 'Wert'} entfernen`}
                  data-tip="Entfernen"
                  onclick={() => (werte = werte.filter((x) => x.itemid !== w.itemid))}
                >
                  <Icon fuer="Entfernen" />
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        {#if fehlerVon('werte')}
          <span class="sg-field__hint fehler-text" id="werte-fehler">{fehler}</span>
        {:else}
          <span class="sg-field__hint" id="werte-hinweis">
            Erst den Host wählen, dann den Wert. Jeder Wert bekommt ein eigenes Feld.
          </span>
        {/if}

        {#if hosts.length === 0}
          <p class="sg-meta" role="status">
            Für diese Datenquelle liegen noch keine Werte vor. Der Server lädt sie alle 15 Minuten
            aus Zabbix; versuche es gleich noch einmal.
          </p>
        {:else if werte.length < data.itemsMax}
          <div class="neu">
            <div class="sg-field">
              <label class="sg-field__label" for="host">Host</label>
              <select class="sg-field__input" id="host" bind:value={host} onchange={hostGewechselt}>
                <option value="">Bitte wählen</option>
                {#each hosts as h (h)}<option value={h}>{h}</option>{/each}
              </select>
            </div>
            <div class="sg-field">
              <label class="sg-field__label" for="wert">Wert</label>
              <select
                class="sg-field__input"
                id="wert"
                bind:value={wahl}
                disabled={!host || laedt}
                aria-busy={laedt ? 'true' : undefined}
              >
                <option value="">{laedt ? 'Wird geladen …' : 'Bitte wählen'}</option>
                {#each angebot.filter((a) => !werte.some((w) => w.itemid === a.itemid)) as a (a.itemid)}
                  <option value={a.itemid}>{a.name}{a.einheit ? ` (${a.einheit})` : ''}</option>
                {/each}
              </select>
            </div>
            <button
              type="button"
              class="sg-btn sg-btn--secondary"
              disabled={!wahl}
              onclick={uebernehmen}
            >
              <Icon fuer="Übernehmen" />Wert übernehmen
            </button>
          </div>
        {/if}
      </fieldset>
    {/if}

    <div class="sg-field" class:sg-field--error={feld === 'titel'}>
      <label class="sg-field__label" for="titel">Eigener Titel (optional)</label>
      <input
        class="sg-field__input"
        id="titel"
        name="titel"
        maxlength="120"
        value={form?.werte?.titel ?? data.werte.titel}
        aria-invalid={feld === 'titel' ? 'true' : undefined}
        aria-describedby={fehlerVon('titel') ?? 'titel-hinweis'}
      />
      {#if fehlerVon('titel')}
        <span class="sg-field__hint" id="titel-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="titel-hinweis">Leer: Name der Datenquelle.</span>
      {/if}
    </div>

    <div class="knoepfe">
      <button class={`sg-btn ${neu ? 'sg-btn--primary' : 'sg-btn--confirm'}`}>
        <Icon fuer={neu ? 'Hinzufügen' : 'Speichern'} />
        {neu ? 'Hinzufügen' : 'Speichern'}
      </button>
      <a
        class="sg-btn sg-btn--secondary"
        href={`/inhalte/playlists/${data.playlist.id}`}
        data-verwerfen
      >
        <Icon fuer="Abbrechen" />Abbrechen
      </a>
    </div>
  </form>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 720px;
  }
  .auswahl {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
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
  .tunnel th[scope='row'] {
    display: flex;
    flex-direction: column;
    font-weight: 400;
  }
  .gruppen {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    column-gap: var(--space-4);
  }
  .gewaehlt {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
  }
  .gewaehlt li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  .wert {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .fehlt {
    color: var(--danger-ink);
  }
  .fehler-text {
    color: var(--danger-ink);
  }
  .neu {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-3);
    align-items: end;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
