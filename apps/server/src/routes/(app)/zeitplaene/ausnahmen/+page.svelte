<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { AUSNAHME_WIRKUNG_TEXT, kalenderText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  type Werte = { name: string; ziel: string; von: string; bis: string; wirkung: string };
  const fehler = $derived(
    form && 'form' in form && form.form === 'ausnahme' && 'fehler' in form
      ? {
          feld: 'feld' in form ? String(form.feld) : '',
          fehler: String(form.fehler),
          werte: ('werte' in form ? form.werte : null) as Werte | null,
        }
      : null,
  );
  const listenFehler = $derived(
    form && 'form' in form && form.form === 'ausnahmen' && 'fehler' in form
      ? String(form.fehler)
      : null,
  );
  const am = (feld: string) => fehler?.feld === feld;
  const zeitraum = (von: string, bis: string) =>
    von === bis ? kalenderText(von) : `${kalenderText(von)} – ${kalenderText(bis)}`;
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

  // The form opens on the button (structure rule: new things via a button).
  let offen = $state(false);
  $effect(() => {
    if (fehler) offen = true;
  });
</script>

<svelte:head>
  <title>Ausnahmen – Zeitpläne – Infobildschirme</title>
</svelte:head>

<Pfad teile={[{ text: 'Zeitpläne', href: '/zeitplaene' }, { text: 'Ausnahmen' }]} />
<div class="kopfzeile">
  <div>
    <div class="mit-hilfe">
      <h1>Ausnahmen</h1>
      <Hilfe thema="zeitplan.ausnahmen" name="Ausnahmen" />
    </div>
    <p class="einleitung">
      Schließtage wie Heiligabend, Spielpause oder Betriebsferien, ganze Tage. Sonder-Einträge und
      Notfälle gelten trotzdem. Eine Ausnahme für eine Gruppe geht der für alle Gruppen vor.
    </p>
  </div>
  {#if !offen}
    <button type="button" class="sg-btn sg-btn--primary" onclick={() => (offen = true)}>
      <Icon name="plus" />Ausnahme anlegen
    </button>
  {/if}
</div>

{#if listenFehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{listenFehler}</span></div>
{/if}

{#if offen}
  <section class="karte panel" aria-labelledby="neu-titel">
    <h2 id="neu-titel">Ausnahme anlegen</h2>
    <form
      method="POST"
      action="?/ausnahme"
      class="formular-zeile"
      use:enhance={() =>
        async ({ result, update }) => {
          await update({ reset: false });
          if (result.type === 'success') offen = false;
        }}
      novalidate
    >
      <div class="sg-field" class:sg-field--error={am('name')}>
        <label class="sg-field__label" for="ausnahme-name">Name</label>
        <input
          class="sg-field__input"
          id="ausnahme-name"
          name="name"
          maxlength="80"
          required
          value={fehler?.werte?.name ?? ''}
          aria-invalid={am('name') ? 'true' : undefined}
          aria-describedby={fehler ? 'ausnahme-fehler' : undefined}
        />
      </div>
      <div class="sg-field" class:sg-field--error={am('ziel')}>
        <label class="sg-field__label" for="ausnahme-ziel">Gilt für</label>
        <select
          class="sg-field__input"
          id="ausnahme-ziel"
          name="ziel"
          value={fehler?.werte?.ziel ?? `bereich:${data.bereiche[0]?.id}`}
          aria-invalid={am('ziel') ? 'true' : undefined}
          aria-describedby={fehler ? 'ausnahme-fehler' : undefined}
        >
          {#each data.bereiche as b (b.id)}
            <optgroup label={b.name}>
              <option value={`bereich:${b.id}`}>
                Alle Gruppen{data.mehrereBereiche ? ` in ${b.name}` : ''}
              </option>
              {#each data.gruppen.filter((g) => g.bereich_id === b.id) as g (g.id)}
                <option value={`gruppe:${g.id}`}>{g.name}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </div>
      <div class="sg-field" class:sg-field--error={am('von')}>
        <label class="sg-field__label" for="ausnahme-von">Erster Tag</label>
        <input
          class="sg-field__input"
          id="ausnahme-von"
          name="von"
          type="date"
          required
          min={heute}
          value={fehler?.werte?.von || heute}
          aria-invalid={am('von') ? 'true' : undefined}
          aria-describedby={fehler ? 'ausnahme-fehler' : undefined}
        />
      </div>
      <div class="sg-field" class:sg-field--error={am('bis')}>
        <label class="sg-field__label" for="ausnahme-bis">Letzter Tag</label>
        <input
          class="sg-field__input"
          id="ausnahme-bis"
          name="bis"
          type="date"
          required
          min={heute}
          value={fehler?.werte?.bis || heute}
          aria-invalid={am('bis') ? 'true' : undefined}
          aria-describedby={fehler ? 'ausnahme-fehler' : undefined}
        />
      </div>
      <div class="sg-field">
        <label class="sg-field__label" for="ausnahme-wirkung">An diesen Tagen</label>
        <select
          class="sg-field__input"
          id="ausnahme-wirkung"
          name="wirkung"
          value={fehler?.werte?.wirkung || 'aus'}
        >
          {#each ['aus', 'rueckfall', 'wochenplan'] as const as w (w)}
            <option value={w}>{AUSNAHME_WIRKUNG_TEXT[w]}</option>
          {/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--primary"><Icon name="plus" />Ausnahme anlegen</button>
      <button type="button" class="sg-btn sg-btn--secondary" onclick={() => (offen = false)}>
        <Icon name="x" />Abbrechen
      </button>
    </form>
    <p class="sg-meta">
      „Wochenplan gilt“ lässt eine Gruppe normal weiterlaufen, obwohl für alle Gruppen geschlossen
      ist.
    </p>
    {#if fehler}
      <div class="sg-notice sg-notice--error" role="alert" id="ausnahme-fehler">
        <span>{fehler.fehler}</span>
      </div>
    {/if}
  </section>
{/if}

<section class="karte" aria-labelledby="liste-titel">
  <h2 id="liste-titel">Anstehende Ausnahmen</h2>
  {#if data.ausnahmen.length === 0}
    <p class="sg-meta">Keine anstehenden Ausnahmen.</p>
  {:else}
    <div class="tabelle-rahmen innen">
      <table>
        <caption class="vh">Anstehende Ausnahmen</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Zeitraum</th>
            <th scope="col">Wirkung</th>
            <th scope="col"><span class="vh">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {#each data.ausnahmen as a (a.id)}
            <tr>
              <th scope="row">
                {a.name}
                <small>
                  {a.gruppe ?? 'Alle Gruppen'}{data.mehrereBereiche ? ` · ${a.bereich}` : ''}
                </small>
              </th>
              <td data-label="Zeitraum">{zeitraum(a.von, a.bis)}</td>
              <td data-label="Wirkung">{AUSNAHME_WIRKUNG_TEXT[a.wirkung]}</td>
              <td>
                <Bestaetigen
                  knopf="Löschen"
                  symbol={`Ausnahme „${a.name}“ löschen`}
                  titel="Ausnahme löschen?"
                  text={`„${a.name}“ gilt dann nicht mehr; die Bildschirme folgen wieder dem Zeitplan.`}
                  bestaetigen="Löschen"
                  action="?/ausnahme_loeschen"
                >
                  <input type="hidden" name="ausnahme" value={a.id} />
                </Bestaetigen>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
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
    max-width: 60rem;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .panel {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .innen {
    padding: 0;
  }
  th small {
    display: block;
    font-weight: 400;
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
</style>
