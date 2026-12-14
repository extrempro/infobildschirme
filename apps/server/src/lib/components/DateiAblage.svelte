<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { page } from '$app/state';

  // Small upload area after the design's „Ablage“ (Medien, Updates): dashed box, drag and
  // drop or „Datei auswählen“; choosing a file sends the surrounding form at once.
  let {
    id,
    name = 'datei',
    accept,
    titel,
    hinweis,
    knopf = 'Datei auswählen',
    ungueltig = false,
    fehlerId,
    beschriftung,
  }: {
    id: string;
    name?: string;
    accept: string;
    /** Visible name of the field, e.g. „Logodatei“. */
    titel: string;
    hinweis?: string;
    knopf?: string;
    ungueltig?: boolean;
    fehlerId?: string;
    /** Name of the file field for screen readers, e.g. „Logodatei“. */
    beschriftung: string;
  } = $props();

  let eingabe: HTMLInputElement | undefined = $state();
  let zieht = $state(false);
  let sendet = $state(false);

  function senden() {
    if (!eingabe?.files?.length) return;
    sendet = true;
    eingabe.form?.requestSubmit();
  }
  function fallen(ev: DragEvent) {
    ev.preventDefault();
    zieht = false;
    const dateien = ev.dataTransfer?.files;
    if (!eingabe || !dateien?.length || sendet) return;
    const dt = new DataTransfer();
    dt.items.add(dateien[0]!);
    eingabe.files = dt.files;
    senden();
  }
  // The form came back (success or error, page.form changes): ready for the next file.
  $effect(() => {
    void page.form;
    sendet = false;
    if (eingabe) eingabe.value = '';
  });
  const beschrieben = $derived(
    [hinweis ? `${id}-hinweis` : null, ungueltig && fehlerId ? fehlerId : null]
      .filter(Boolean)
      .join(' ') || undefined,
  );
</script>

<div
  class="ablage"
  class:zieht
  role="group"
  aria-labelledby={`${id}-titel`}
  ondragenter={(ev) => {
    ev.preventDefault();
    if (!sendet) zieht = true;
  }}
  ondragover={(ev) => ev.preventDefault()}
  ondragleave={(ev) => {
    if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node | null)) zieht = false;
  }}
  ondrop={fallen}
>
  <svg class="symbol" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5" />
    <path d="M12 12v9M9 15l3-3 3 3" />
  </svg>
  <div class="text">
    <p class="titel" id={`${id}-titel`}>{sendet ? 'Wird hochgeladen …' : titel}</p>
    {#if hinweis}<p class="sg-meta" id={`${id}-hinweis`}>{hinweis}</p>{/if}
  </div>
  <input
    class="vh feld"
    {id}
    {name}
    type="file"
    {accept}
    bind:this={eingabe}
    onchange={senden}
    aria-label={beschriftung}
    aria-invalid={ungueltig ? 'true' : undefined}
    aria-describedby={beschrieben}
  />
  <label class="sg-btn sg-btn--secondary knopf" for={id}><Icon fuer="Hochladen" />{knopf}</label>
</div>

<style>
  .ablage {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 2px dashed var(--line-control);
    border-radius: var(--radius-lg);
    background: var(--surface-subtle);
  }
  .ablage.zieht {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .symbol {
    width: 1.75rem;
    height: 1.75rem;
    flex: none;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .text {
    flex: 1 1 10rem;
    min-width: 0;
  }
  .text p {
    margin: 0;
  }
  .titel {
    font-weight: 600;
  }
  .knopf {
    cursor: pointer;
  }
  .feld:focus-visible + .knopf {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
</style>
