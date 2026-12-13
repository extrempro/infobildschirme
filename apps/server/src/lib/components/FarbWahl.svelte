<script lang="ts">
  // A colour with contrast check (from 0.90.0): browser colour picker and #rrggbb side by side,
  // the contrast against white as words, and for a colour that is too light a darker one of the
  // same hue to take over with one click.
  import Icon from '#lib/components/Icon.svelte';
  import {
    farbeLesen,
    farbVorschlag,
    kontrastText,
    kontrastZuWeiss,
    MIN_KONTRAST,
  } from '#lib/farben.ts';

  let {
    id,
    label,
    text = $bindable(''),
    leerErlaubt = false,
    vorgabe,
    wofuer = 'auf Weiß',
  }: {
    id: string;
    label: string;
    /** What is typed (#rrggbb or empty). */
    text?: string;
    /** Empty means the default. */
    leerErlaubt?: boolean;
    /** Shown in the picker while empty. */
    vorgabe: string;
    /** „auf Weiß“ or „mit weißer Schrift“ */
    wofuer?: string;
  } = $props();

  const farbe = $derived(farbeLesen(text));
  const kontrast = $derived(farbe ? kontrastZuWeiss(farbe) : null);
  const vorschlag = $derived(farbe ? farbVorschlag(farbe) : null);
  const leer = $derived(!text.trim());
</script>

<div class="farbwahl">
  <div class="zeile">
    <input
      type="color"
      class="picker"
      aria-label={`${label}: Farbwahl`}
      value={farbe ?? vorgabe}
      oninput={(e) => (text = e.currentTarget.value)}
    />
    <div class="sg-field">
      <label class="sg-field__label" for={id}>{label}</label>
      <input
        class="sg-field__input hex"
        {id}
        maxlength="7"
        placeholder={leerErlaubt ? vorgabe : '#rrggbb'}
        bind:value={text}
        aria-invalid={!leer && (!farbe || (kontrast ?? 0) < MIN_KONTRAST) ? 'true' : undefined}
        aria-describedby={`${id}-pruefung`}
      />
    </div>
  </div>
  <p class="pruefung" id={`${id}-pruefung`} data-testid={`${id}-pruefung`}>
    {#if leer}
      <span class="sg-meta">{leerErlaubt ? `Leer = Vorgabe ${vorgabe}.` : ''}</span>
    {:else if !farbe}
      <span class="schlecht"><Icon name="alert" />Schreib die Farbe als #rrggbb.</span>
    {:else if (kontrast ?? 0) >= MIN_KONTRAST}
      <span class="gut"><Icon name="check" />Kontrast {kontrastText(kontrast!)} {wofuer}</span>
    {:else}
      <span class="schlecht">
        <Icon name="alert" />Zu schwach {wofuer}: {kontrastText(kontrast!)}, nötig 4,5 : 1.
      </span>
      {#if vorschlag}
        <button type="button" class="sg-btn sg-btn--secondary" onclick={() => (text = vorschlag)}>
          <Icon name="check" />Vorschlag {vorschlag} übernehmen ({kontrastText(
            kontrastZuWeiss(vorschlag),
          )})
        </button>
      {/if}
    {/if}
  </p>
</div>

<style>
  .farbwahl {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .zeile {
    display: flex;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .picker {
    width: 44px;
    height: 44px;
    padding: 2px;
    border: 1px solid var(--line-field);
    border-radius: var(--radius-sm);
    background: var(--surface-card);
    cursor: pointer;
  }
  .hex {
    max-width: 9rem;
    font-variant-numeric: tabular-nums;
  }
  .pruefung {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin: 0;
    min-height: 1.5rem;
  }
  .gut,
  .schlecht {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-weight: 600;
  }
  .gut {
    color: var(--success);
  }
  .schlecht {
    color: var(--danger-ink);
  }
</style>
