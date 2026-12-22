<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const f = $derived(form && 'fehler' in form ? form : null);
  const am = (formular: string, feld: string) => f?.form === formular && f.feld === feld;
  // svelte-ignore state_referenced_locally
  let rolle = $state(data.rollen[0]?.wert ?? 'redaktion');
  const art = $derived(data.rollen.find((r) => r.wert === rolle)?.art ?? 'bereich');
</script>

<svelte:head>
  <title>Ansicht als … – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Ansicht als …</h1>
  <Hilfe thema="verwaltung.ansicht" name="Ansicht als" />
</div>
<p class="einleitung">
  Sieh die App so, wie ein Konto oder eine Rolle sie sieht – mit denselben Bereichen, Seiten und
  Berechnungen. Nur lesen: Gespeichert wird nichts. Die Ansicht endet nach {data.minuten} Minuten, mit
  „Ansicht beenden“ oder beim Abmelden. Beginn und Ende stehen im Protokoll.
</p>

<div class="raster">
  <section class="karte" aria-labelledby="konto-titel">
    <h2 id="konto-titel">Als Konto</h2>
    <p class="sg-meta">Konten der IT lassen sich nicht so ansehen.</p>
    {#if data.konten.length === 0}
      <p class="sg-meta">Es gibt noch kein anderes Konto mit einer Rolle.</p>
    {:else}
      <form method="POST" action="?/konto" data-ohne-schutz>
        <div class="sg-field" class:sg-field--error={am('konto', 'konto')}>
          <label class="sg-field__label" for="konto">Konto</label>
          <select
            class="sg-field__input"
            id="konto"
            name="konto"
            value={data.vorwahl ?? data.konten[0]?.id}
            aria-invalid={am('konto', 'konto') ? 'true' : undefined}
            aria-describedby={f?.form === 'konto' ? 'konto-fehler' : undefined}
          >
            {#each data.konten as k (k.id)}
              <option value={k.id}>
                {k.name}{k.aktiv ? '' : ' (inaktiv)'} – {k.rollen.join(', ')}
              </option>
            {/each}
          </select>
        </div>
        {#if f?.form === 'konto'}
          <div class="sg-notice sg-notice--error" role="alert" id="konto-fehler">
            <span>{f.fehler}</span>
          </div>
        {/if}
        <button class="sg-btn sg-btn--primary"><Icon name="eye" />Ansicht starten</button>
      </form>
    {/if}
  </section>

  <section class="karte" aria-labelledby="rolle-titel">
    <h2 id="rolle-titel">Als Rolle</h2>
    <p class="sg-meta">Auch für Rollen, die noch kein Konto hat.</p>
    <form method="POST" action="?/rolle" data-ohne-schutz>
      <div class="sg-field" class:sg-field--error={am('rolle', 'rolle')}>
        <label class="sg-field__label" for="rolle">Rolle</label>
        <select class="sg-field__input" id="rolle" name="rolle" bind:value={rolle}>
          {#each data.rollen as r (r.wert)}<option value={r.wert}>{r.name}</option>{/each}
        </select>
      </div>
      {#if art === 'bereich'}
        <div class="sg-field" class:sg-field--error={am('rolle', 'bereich')}>
          <label class="sg-field__label" for="bereich">Bereich</label>
          <select
            class="sg-field__input"
            id="bereich"
            name="bereich"
            aria-invalid={am('rolle', 'bereich') ? 'true' : undefined}
          >
            {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          </select>
        </div>
      {:else}
        <div class="sg-field" class:sg-field--error={am('rolle', 'standort')}>
          <label class="sg-field__label" for="standort">Standort</label>
          <select
            class="sg-field__input"
            id="standort"
            name="standort"
            aria-invalid={am('rolle', 'standort') ? 'true' : undefined}
          >
            {#each data.standorte as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
        </div>
      {/if}
      {#if f?.form === 'rolle'}
        <div class="sg-notice sg-notice--error" role="alert">
          <span>{f.fehler}</span>
        </div>
      {/if}
      <button class="sg-btn sg-btn--primary"><Icon name="eye" />Ansicht starten</button>
    </form>
  </section>
</div>

<style>
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    gap: var(--space-4);
    align-items: start;
  }
  .raster .karte {
    margin: 0;
  }
  form {
    display: grid;
    /* as wide as the card – long options made the column wider on phones (0.133.7) */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    justify-items: start;
  }
  form .sg-field {
    width: 100%;
    margin: 0;
  }
</style>
