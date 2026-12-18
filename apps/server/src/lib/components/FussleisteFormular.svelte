<script lang="ts">
  // Form of a foot strip: name and the three places left to right;
  // the division (three places or the whole strip), up to three texts with symbol, „wichtig“
  // and „Gilt bis“, their change by the clock and running texts. Plain fields (no bind), so
  // the values after saving come from the server; the form keeps a copy of what is typed for
  // the length check, which shows per text and format whether it fits.
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import {
    FUSS_TAKTE,
    FUSS_TEXT_MAX,
    fussPruefungText,
    fussTextPruefen,
    type FussFormat,
  } from '@infobildschirme/manifest';

  interface Werte {
    name: string;
    plaetze: string[];
    bereich?: string;
    aufteilung: string;
    takt_s: string;
    lauftext: boolean;
    texte: { text: string; symbol: string; wichtig: boolean; bis: string }[];
  }

  let {
    werte,
    inhalte,
    symbole,
    formate,
    heute,
    feld,
    fehler,
    bereiche = [],
    knopf,
    abbrechen,
    action,
  }: {
    werte: Werte;
    /** Choices per place: value and text. */
    inhalte: { wert: string; text: string }[];
    symbole: { wert: string; text: string }[];
    /** Formats the strip runs in (lengths are checked for these). */
    formate: FussFormat[];
    /** Today, local date (earliest „Gilt bis“). */
    heute: string;
    feld: string | null;
    fehler: string | null;
    /** Areas to choose from (new strips, more than one area). */
    bereiche?: { id: string; name: string }[];
    knopf: string;
    abbrechen: string;
    /** Named action of the page (the detail page has several); default action without. */
    action?: string;
  } = $props();

  const PLATZ = ['Links', 'Mitte', 'Rechts'] as const;
  const FORMAT: Record<FussFormat, string> = { quer: 'Querformat', hoch: 'Hochformat' };

  /** What is typed now; follows the server's values after saving. */
  let stand = $derived({
    aufteilung: werte.aufteilung,
    lauftext: werte.lauftext,
    texte: werte.texte.map((t) => ({ text: t.text, symbol: t.symbol, wichtig: t.wichtig })),
  });
  function lesen(e: Event) {
    const f = new FormData(e.currentTarget as HTMLFormElement);
    stand = {
      aufteilung: String(f.get('aufteilung') ?? 'plaetze'),
      lauftext: f.get('lauftext') === 'on',
      texte: [0, 1, 2].map((i) => ({
        text: String(f.get(`text${i}`) ?? '').trim(),
        symbol: String(f.get(`symbol${i}`) ?? ''),
        wichtig: f.get(`wichtig${i}`) === 'on',
      })),
    };
  }
  const ganz = $derived(stand.aufteilung === 'ganz');
  const pruefung = (i: number) => {
    const t = stand.texte[i];
    if (!t?.text) return [];
    return formate.map((format) => {
      const p = fussTextPruefen(
        { text: t.text, symbol: t.symbol || null, wichtig: t.wichtig },
        { format, ganz, lauftext: stand.lauftext },
      );
      return { format, art: p.art, text: `${FORMAT[format]}: ${fussPruefungText(p)}` };
    });
  };
  const beschrieben = (...ids: (string | false)[]) => ids.filter(Boolean).join(' ') || undefined;
</script>

<form
  method="POST"
  {action}
  class="karte formular"
  oninput={lesen}
  onchange={lesen}
  use:enhance={() =>
    ({ update }) =>
      update({ reset: false })}
  novalidate
>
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
      aria-describedby={feld === 'name' ? 'name-fehler' : undefined}
    />
    {#if feld === 'name'}<span class="sg-field__hint" id="name-fehler">{fehler}</span>{/if}
  </div>
  {#if bereiche.length > 1}
    <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select class="sg-field__input" id="bereich" name="bereich" value={werte.bereich}>
        {#each bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
  {:else if bereiche.length === 1}
    <input type="hidden" name="bereich" value={bereiche[0]!.id} />
  {/if}

  <fieldset class="gruppe">
    <legend class="sg-field__label">Aufteilung</legend>
    <div class="wahl">
      <label class="haken">
        <input
          type="radio"
          name="aufteilung"
          value="plaetze"
          checked={werte.aufteilung !== 'ganz'}
        />
        Drei Plätze
      </label>
      <label class="haken">
        <input type="radio" name="aufteilung" value="ganz" checked={werte.aufteilung === 'ganz'} />
        Ganze Leiste
      </label>
    </div>
    <p class="sg-meta hinweis">
      {ganz
        ? 'Die Texte nehmen die ganze Leiste, rechts bleibt klein die Uhr.'
        : 'Links, Mitte und Rechts mit je einem Inhalt; „Texte“ bekommt die halbe Leiste.'}
    </p>
  </fieldset>

  <fieldset class="gruppe" hidden={ganz}>
    <legend class="sg-field__label">Plätze von links nach rechts</legend>
    <div class="drei">
      {#each PLATZ as name, i (name)}
        <div class="sg-field" class:sg-field--error={feld === `platz${i}`}>
          <label class="sg-field__label" for={`platz${i}`}>{name}</label>
          <select
            class="sg-field__input"
            id={`platz${i}`}
            name={`platz${i}`}
            value={werte.plaetze[i]}
            aria-invalid={feld === `platz${i}` ? 'true' : undefined}
            aria-describedby={feld === `platz${i}` ? `platz${i}-fehler` : undefined}
          >
            {#each inhalte as x (x.wert)}<option value={x.wert}>{x.text}</option>{/each}
          </select>
          {#if feld === `platz${i}`}
            <span class="sg-field__hint" id={`platz${i}-fehler`}>{fehler}</span>
          {/if}
        </div>
      {/each}
    </div>
    <p class="sg-meta hinweis">
      Jeder Inhalt höchstens einmal. Die nächste Vorstellung ist nie leer: Ist heute nichts mehr,
      steht die nächste kommende da; zeigt die Folie dieselbe Produktion, die nächste andere.
    </p>
  </fieldset>

  <fieldset class="gruppe">
    <legend class="sg-field__label">Texte</legend>
    <p class="sg-meta hinweis">
      Bis zu drei Texte, sie wechseln nach der Uhr – alle Bildschirme zeigen gleichzeitig denselben.
      Ein wichtiger Text steht allein als Band über der ganzen Leiste, bis „Gilt bis“ vorbei ist.
      Texte brechen nie um: Zu lange werden kleiner, und was dann nicht passt, lässt sich nicht
      speichern.
    </p>
    {#each [0, 1, 2] as i (i)}
      {@const t = werte.texte[i]!}
      {@const ergebnis = pruefung(i)}
      <div class="text-zeile" data-testid={`fusstext-${i}`}>
        <div class="sg-field" class:sg-field--error={feld === `text${i}`}>
          <label class="sg-field__label" for={`text${i}`}>Text {i + 1} (optional)</label>
          <input
            class="sg-field__input"
            id={`text${i}`}
            name={`text${i}`}
            maxlength={FUSS_TEXT_MAX}
            value={t.text}
            aria-invalid={feld === `text${i}` ? 'true' : undefined}
            aria-describedby={beschrieben(
              ergebnis.length > 0 && `text${i}-laenge`,
              feld === `text${i}` && `text${i}-fehler`,
            )}
          />
          {#if ergebnis.length > 0}
            <ul class="laenge" id={`text${i}-laenge`}>
              {#each ergebnis as e (e.format)}
                <li class={`laenge-${e.art}`}>
                  <Icon name={e.art === 'zu' ? 'alert' : 'check'} />{e.text}
                </li>
              {/each}
            </ul>
          {/if}
          {#if feld === `text${i}`}
            <span class="sg-field__hint" id={`text${i}-fehler`}>{fehler}</span>
          {/if}
        </div>
        <div class="sg-field" class:sg-field--error={feld === `symbol${i}`}>
          <label class="sg-field__label" for={`symbol${i}`}>Symbol</label>
          <select
            class="sg-field__input"
            id={`symbol${i}`}
            name={`symbol${i}`}
            value={t.symbol}
            aria-invalid={feld === `symbol${i}` ? 'true' : undefined}
            aria-describedby={feld === `symbol${i}` ? `symbol${i}-fehler` : undefined}
          >
            <option value="">Kein Symbol</option>
            {#each symbole as s (s.wert)}<option value={s.wert}>{s.text}</option>{/each}
          </select>
          {#if feld === `symbol${i}`}
            <span class="sg-field__hint" id={`symbol${i}-fehler`}>{fehler}</span>
          {/if}
        </div>
        <div class="sg-field" class:sg-field--error={feld === `bis${i}`}>
          <label class="sg-field__label" for={`bis${i}`}>Gilt bis</label>
          <input
            class="sg-field__input"
            type="date"
            id={`bis${i}`}
            name={`bis${i}`}
            min={heute}
            value={t.bis}
            aria-invalid={feld === `bis${i}` ? 'true' : undefined}
            aria-describedby={feld === `bis${i}` ? `bis${i}-fehler` : undefined}
          />
          {#if feld === `bis${i}`}
            <span class="sg-field__hint" id={`bis${i}-fehler`}>{fehler}</span>
          {/if}
        </div>
        <label class="haken wichtig">
          <input type="checkbox" name={`wichtig${i}`} checked={t.wichtig} />
          Wichtig
        </label>
      </div>
    {/each}
    <div class="unten">
      <div class="sg-field">
        <label class="sg-field__label" for="takt_s">Dauer je Text</label>
        <select class="sg-field__input" id="takt_s" name="takt_s" value={werte.takt_s}>
          {#each FUSS_TAKTE as s (s)}<option value={String(s)}>{s} Sekunden</option>{/each}
        </select>
      </div>
      <label class="haken">
        <input
          type="checkbox"
          name="lauftext"
          checked={werte.lauftext}
          aria-describedby="lauftext-hinweis"
        />
        Lauftext erlauben (für Innenräume)
      </label>
    </div>
    <p class="sg-meta hinweis" id="lauftext-hinweis">
      Mit Lauftext laufen Texte, die auch klein nicht passen, einmal durch (höchstens doppelte
      Breite): 3 s stehen, langsam bis zum Ende, 3 s stehen. Wichtige Texte laufen nie.
    </p>
    {#if !formate.includes('hoch')}
      <p class="sg-meta hinweis">
        Geprüft wird das Querformat. Das Hochformat wird geprüft, sobald eine Playlist mit
        Hochformat diese Fußleiste nutzt.
      </p>
    {/if}
  </fieldset>

  <div class="knoepfe">
    <button
      class={`sg-btn ${knopf.startsWith('Speichern') ? 'sg-btn--confirm' : 'sg-btn--primary'}`}
    >
      <Icon fuer={knopf} />{knopf}
    </button>
    <a class="sg-btn sg-btn--ghost" href={abbrechen} data-verwerfen>
      <Icon fuer="Abbrechen" />Abbrechen
    </a>
  </div>
</form>

<style>
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 60rem;
  }
  .gruppe {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .gruppe[hidden] {
    display: none;
  }
  .wahl {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
  }
  .haken {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .drei {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
  }
  .text-zeile {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 1.4fr) minmax(0, 1.2fr) auto;
    align-items: start;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--line);
  }
  .text-zeile .wichtig {
    margin-top: var(--space-5);
  }
  .laenge {
    list-style: none;
    margin: var(--space-1) 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    font-size: var(--type-meta-size);
    line-height: var(--type-meta-line);
    color: var(--ink-secondary);
  }
  .laenge li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  .laenge-zu {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .unten {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-2) var(--space-4);
  }
  .hinweis {
    margin: 0;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  @media (max-width: 760px) {
    .drei,
    .text-zeile {
      grid-template-columns: minmax(0, 1fr);
    }
    .text-zeile .wichtig {
      margin-top: 0;
    }
  }
</style>
