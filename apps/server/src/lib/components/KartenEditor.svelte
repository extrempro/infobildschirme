<script lang="ts">
  // Map editor of a Zabbix slide (spec 8.3, 0.115.0): hosts on a background, lines between them.
  // Everything works with the keyboard: hosts are buttons (arrow keys move the chosen one, Shift
  // in larger steps), X and Y are also fields, connections are made from a list. The pointer
  // can drag. The result goes to the form as JSON in the hidden field „karte“.
  import Format from '#lib/components/Format.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { stil } from '#lib/lage.ts';

  interface Knoten {
    id: string;
    hostid: string;
    beschriftung: string | null;
    x: number;
    y: number;
  }
  interface Karte {
    format: 'quer' | 'hoch';
    hintergrund: string | null;
    knoten: Knoten[];
    verbindungen: { von: string; nach: string }[];
  }

  let {
    karte: start,
    hosts,
    bilder,
    max,
    fehler = null,
  }: {
    karte: Karte;
    hosts: { hostid: string; name: string }[];
    bilder: { id: string; name: string; quer: boolean; hoch: boolean }[];
    max: number;
    fehler?: string | null;
  } = $props();

  // svelte-ignore state_referenced_locally
  let k = $state<Karte>(structuredClone(start));
  let gewaehlt = $state<string | null>(null);
  let suche = $state('');
  let neuerHost = $state('');
  let verbindenMit = $state('');
  let flaecheEl = $state<HTMLDivElement | null>(null);

  const hostName = (id: string) => hosts.find((h) => h.hostid === id)?.name ?? null;
  const name = (n: Knoten) => n.beschriftung || hostName(n.hostid) || `Host ${n.hostid}`;
  const auswahl = $derived(k.knoten.find((n) => n.id === gewaehlt) ?? null);
  const passendeBilder = $derived(bilder.filter((b) => b[k.format]));
  const treffer = $derived(
    hosts
      .filter((h) => !k.knoten.some((n) => n.hostid === h.hostid))
      .filter((h) => h.name.toLowerCase().includes(suche.trim().toLowerCase()))
      .slice(0, 200),
  );
  const json = $derived(JSON.stringify(k));

  const runden = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;

  function neueId(): string {
    let i = 1;
    while (k.knoten.some((n) => n.id === `k${i}`)) i++;
    return `k${i}`;
  }

  function hostUebernehmen() {
    if (!neuerHost || k.knoten.length >= max) return;
    // new hosts in rows of four, so they do not cover each other; then move them
    const i = k.knoten.length;
    const n: Knoten = {
      id: neueId(),
      hostid: neuerHost,
      beschriftung: null,
      x: 14 + (i % 4) * 24,
      y: 14 + (Math.floor(i / 4) % 6) * 14,
    };
    k.knoten.push(n);
    gewaehlt = n.id;
    neuerHost = '';
  }

  function entfernen(id: string) {
    k.knoten = k.knoten.filter((n) => n.id !== id);
    k.verbindungen = k.verbindungen.filter((v) => v.von !== id && v.nach !== id);
    if (gewaehlt === id) gewaehlt = null;
  }

  function verbinden() {
    if (!auswahl || !verbindenMit) return;
    const da = k.verbindungen.some(
      (v) =>
        (v.von === auswahl.id && v.nach === verbindenMit) ||
        (v.nach === auswahl.id && v.von === verbindenMit),
    );
    if (!da) k.verbindungen.push({ von: auswahl.id, nach: verbindenMit });
    verbindenMit = '';
  }

  function tasten(e: KeyboardEvent, n: Knoten) {
    const schritt = e.shiftKey ? 5 : 1;
    const weg: Record<string, [number, number]> = {
      ArrowLeft: [-schritt, 0],
      ArrowRight: [schritt, 0],
      ArrowUp: [0, -schritt],
      ArrowDown: [0, schritt],
    };
    const w = weg[e.key];
    if (!w) return;
    e.preventDefault();
    gewaehlt = n.id;
    n.x = runden(n.x + w[0]);
    n.y = runden(n.y + w[1]);
  }

  let ziehen: { id: string; bewegt: boolean } | null = null;
  function runter(e: PointerEvent, n: Knoten) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ziehen = { id: n.id, bewegt: false };
    gewaehlt = n.id;
  }
  function bewegen(e: PointerEvent, n: Knoten) {
    if (!ziehen || ziehen.id !== n.id || !flaecheEl) return;
    const r = flaecheEl.getBoundingClientRect();
    n.x = runden(((e.clientX - r.left) / r.width) * 100);
    n.y = runden(((e.clientY - r.top) / r.height) * 100);
    ziehen.bewegt = true;
  }
  function hoch() {
    ziehen = null;
  }

  const lage = (id: string) => k.knoten.find((n) => n.id === id);
</script>

<input type="hidden" name="karte" value={json} />

<div class="editor">
  <div class="kopf">
    <fieldset class="format">
      <legend class="sg-field__label">Format</legend>
      {#each ['quer', 'hoch'] as const as f (f)}
        <label class="haken">
          <input
            type="radio"
            name="karte-format"
            value={f}
            checked={k.format === f}
            data-ohne-schutz
            onchange={() => {
              k.format = f;
              if (k.hintergrund && !bilder.find((b) => b.id === k.hintergrund)?.[f])
                k.hintergrund = null;
            }}
          />
          <Format art={f} lang />
        </label>
      {/each}
    </fieldset>
    <div class="sg-field">
      <label class="sg-field__label" for="karte-hintergrund">Hintergrund</label>
      <select
        class="sg-field__input"
        id="karte-hintergrund"
        value={k.hintergrund ?? ''}
        onchange={(e) => (k.hintergrund = (e.currentTarget as HTMLSelectElement).value || null)}
      >
        <option value="">Kein Bild (Raster)</option>
        {#each passendeBilder as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
  </div>

  <div
    class={`flaeche flaeche--${k.format}`}
    class:raster={!k.hintergrund}
    bind:this={flaecheEl}
    data-testid="karte-flaeche"
    data-verbunden="frei platzierte Knoten dürfen sich berühren"
  >
    {#if k.hintergrund}
      <img src={`/inhalte/medien/${k.hintergrund}/${k.format}`} alt="" draggable="false" />
    {/if}
    <svg class="linien" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {#each k.verbindungen as v (`${v.von}-${v.nach}`)}
        {@const a = lage(v.von)}
        {@const b = lage(v.nach)}
        {#if a && b}<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />{/if}
      {/each}
    </svg>
    {#each k.knoten as n (n.id)}
      <button
        type="button"
        class="knoten"
        class:gewaehlt={gewaehlt === n.id}
        class:fehlt={!hostName(n.hostid)}
        aria-pressed={gewaehlt === n.id}
        aria-label={`${name(n)}, ${Math.round(n.x)} % von links, ${Math.round(n.y)} % von oben`}
        use:stil={{ left: `${n.x}%`, top: `${n.y}%` }}
        onclick={() => (gewaehlt = n.id)}
        onkeydown={(e) => tasten(e, n)}
        onpointerdown={(e) => runter(e, n)}
        onpointermove={(e) => bewegen(e, n)}
        onpointerup={hoch}
        onpointercancel={hoch}
      >
        <span class="punkt" aria-hidden="true"></span>
        <span class="text">{name(n)}</span>
      </button>
    {/each}
  </div>
  <p class="sg-meta" id="karte-hinweis">
    Host anklicken oder mit Tab wählen, dann mit den Pfeiltasten verschieben (mit Umschalt in
    größeren Schritten) oder ziehen.
  </p>
  {#if fehler}<p class="fehler-text" role="alert">{fehler}</p>{/if}

  <div class="spalten">
    <section class="teil" aria-labelledby="karte-neu-titel">
      <h3 id="karte-neu-titel">Host hinzufügen ({k.knoten.length} von {max})</h3>
      {#if hosts.length === 0}
        <p class="sg-meta" role="status">
          Für diese Datenquelle liegen noch keine Hosts vor. Der Server lädt sie alle 15 Minuten aus
          Zabbix; versuche es gleich noch einmal.
        </p>
      {:else if k.knoten.length < max}
        <div class="sg-field">
          <label class="sg-field__label" for="karte-suche">Host suchen</label>
          <input
            class="sg-field__input"
            id="karte-suche"
            type="search"
            bind:value={suche}
            data-ohne-schutz
          />
        </div>
        <div class="sg-field">
          <label class="sg-field__label" for="karte-host">Host</label>
          <select class="sg-field__input" id="karte-host" bind:value={neuerHost}>
            <option value="">{treffer.length ? 'Bitte wählen' : 'Kein Treffer'}</option>
            {#each treffer as h (h.hostid)}<option value={h.hostid}>{h.name}</option>{/each}
          </select>
        </div>
        <button
          type="button"
          class="sg-btn sg-btn--secondary"
          disabled={!neuerHost}
          onclick={hostUebernehmen}
        >
          <Icon fuer="Übernehmen" />Host übernehmen
        </button>
      {/if}
    </section>

    <section class="teil" aria-labelledby="karte-wahl-titel">
      <h3 id="karte-wahl-titel">Gewählter Host</h3>
      {#if !auswahl}
        <p class="sg-meta">Wähle einen Host auf der Karte oder in der Liste darunter.</p>
      {:else}
        <p>
          <strong>{hostName(auswahl.hostid) ?? `Host ${auswahl.hostid}`}</strong>
          {#if !hostName(auswahl.hostid)}
            <span class="fehler-text">– gibt es in Zabbix nicht mehr</span>
          {/if}
        </p>
        <div class="sg-field">
          <label class="sg-field__label" for="karte-beschriftung">Beschriftung (optional)</label>
          <input
            class="sg-field__input"
            id="karte-beschriftung"
            maxlength="40"
            value={auswahl.beschriftung ?? ''}
            oninput={(e) =>
              (auswahl.beschriftung = (e.currentTarget as HTMLInputElement).value || null)}
          />
          <span class="sg-field__hint">Leer: Name aus Zabbix.</span>
        </div>
        <div class="zahlen">
          <div class="sg-field">
            <label class="sg-field__label" for="karte-x">Von links (%)</label>
            <input
              class="sg-field__input"
              id="karte-x"
              type="number"
              min="0"
              max="100"
              step="1"
              value={Math.round(auswahl.x)}
              onchange={(e) =>
                (auswahl.x = runden(Number((e.currentTarget as HTMLInputElement).value)))}
            />
          </div>
          <div class="sg-field">
            <label class="sg-field__label" for="karte-y">Von oben (%)</label>
            <input
              class="sg-field__input"
              id="karte-y"
              type="number"
              min="0"
              max="100"
              step="1"
              value={Math.round(auswahl.y)}
              onchange={(e) =>
                (auswahl.y = runden(Number((e.currentTarget as HTMLInputElement).value)))}
            />
          </div>
        </div>
        {#if k.knoten.length > 1}
          <div class="verbinden">
            <div class="sg-field">
              <label class="sg-field__label" for="karte-verbinden">Verbinden mit</label>
              <select class="sg-field__input" id="karte-verbinden" bind:value={verbindenMit}>
                <option value="">Bitte wählen</option>
                {#each k.knoten.filter((n) => n.id !== auswahl.id) as n (n.id)}
                  <option value={n.id}>{name(n)}</option>
                {/each}
              </select>
            </div>
            <button
              type="button"
              class="sg-btn sg-btn--secondary"
              disabled={!verbindenMit}
              onclick={verbinden}
            >
              <Icon fuer="Verbinden" />Verbindung anlegen
            </button>
          </div>
        {/if}
        {@const eigene = k.verbindungen.filter(
          (v) => v.von === auswahl.id || v.nach === auswahl.id,
        )}
        {#if eigene.length > 0}
          <ul class="liste" aria-label="Verbindungen">
            {#each eigene as v (`${v.von}-${v.nach}`)}
              {@const anderer = lage(v.von === auswahl.id ? v.nach : v.von)}
              <li>
                <span>Verbunden mit {anderer ? name(anderer) : ''}</span>
                <button
                  type="button"
                  class="sg-btn sg-btn--secondary sg-btn--symbol"
                  aria-label={`Verbindung mit ${anderer ? name(anderer) : ''} entfernen`}
                  data-tip="Entfernen"
                  onclick={() => (k.verbindungen = k.verbindungen.filter((x) => x !== v))}
                >
                  <Icon fuer="Entfernen" />
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        <button
          type="button"
          class="sg-btn sg-btn--secondary"
          onclick={() => entfernen(auswahl.id)}
        >
          <Icon fuer="Entfernen" />Host entfernen
        </button>
      {/if}
    </section>
  </div>

  {#if k.knoten.length > 0}
    <section class="teil" aria-labelledby="karte-liste-titel">
      <h3 id="karte-liste-titel">Hosts auf der Karte</h3>
      <ul class="liste">
        {#each k.knoten as n (n.id)}
          <li>
            <button
              type="button"
              class="sg-btn sg-btn--secondary"
              aria-pressed={gewaehlt === n.id}
              onclick={() => (gewaehlt = n.id)}
            >
              <Icon fuer="Bearbeiten" />{name(n)}
            </button>
            {#if !hostName(n.hostid)}<span class="fehler-text">
                gibt es in Zabbix nicht mehr
              </span>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: end;
  }
  .format {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .format legend {
    width: 100%;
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
  .flaeche {
    position: relative;
    width: 100%;
    border: 1px solid var(--line-field);
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--surface-card);
    touch-action: none;
    user-select: none;
  }
  .flaeche--quer {
    aspect-ratio: 16 / 9;
  }
  .flaeche--hoch {
    aspect-ratio: 9 / 16;
    max-width: 24rem;
  }
  .raster {
    background-image:
      linear-gradient(var(--line) 1px, transparent 1px),
      linear-gradient(90deg, var(--line) 1px, transparent 1px);
    background-size: 10% 10%;
  }
  .flaeche img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
  }
  .linien {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .linien line {
    stroke: var(--ink-secondary);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }
  .knoten {
    position: absolute;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--size-touch);
    min-width: var(--size-touch);
    padding: 0 var(--space-2);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-pill, 999px);
    background: var(--surface-card);
    color: var(--ink);
    font: inherit;
    font-size: 0.875rem;
    cursor: grab;
    white-space: nowrap;
  }
  .knoten.gewaehlt {
    border: 2px solid var(--accent);
    background: var(--surface-selected);
  }
  .knoten.fehlt {
    border-style: dashed;
    color: var(--danger-ink);
  }
  .knoten:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .punkt {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--accent);
    flex: none;
  }
  .spalten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-4);
  }
  .teil {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .teil h3 {
    margin: 0;
    font-size: 1rem;
  }
  .zahlen,
  .verbinden {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: var(--space-2);
    align-items: end;
  }
  .liste {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .liste li {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .fehler-text {
    color: var(--danger-ink);
  }
</style>
