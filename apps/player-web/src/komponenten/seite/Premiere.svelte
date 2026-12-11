<script lang="ts">
  // Block „Nächste Premiere“: title, venue, date and the days left – counted in days only,
  // nothing runs (no motion except the slide change).
  import type { BausteinZone, Manifest } from '@infobildschirme/manifest';
  import { premiereDaten } from '../../lib/seite.ts';

  let {
    manifest,
    zone,
    jetzt,
  }: {
    manifest: Manifest;
    zone: Extract<BausteinZone, { baustein: 'premiere' }>;
    jetzt: Date;
  } = $props();
  const d = $derived(premiereDaten(manifest, zone, jetzt));
</script>

<div class="premiere" data-testid="baustein-premiere">
  <p class="ober">Nächste Premiere</p>
  {#if d}
    <h2 class="titel">{d.titel}</h2>
    {#if d.untertitel}<p class="unter">{d.untertitel}</p>{/if}
    <p class="wann">{d.ort ? `${d.ort} · ` : ''}{d.wann}</p>
    <p class="zahl" data-testid="premiere-tage">
      {#if d.tage === 0}<strong>Heute</strong>
      {:else if d.tage === 1}<strong>Morgen</strong>
      {:else}<strong>{d.tage.toLocaleString('de-DE')}</strong>
        <span>Tage bis zur Premiere</span>{/if}
    </p>
  {:else}
    <p class="leer">Zurzeit ist keine Premiere angekündigt.</p>
  {/if}
</div>

<style>
  .premiere {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: calc(16 * var(--px));
    padding: max(5cqh, calc(40 * var(--px))) max(6cqw, calc(48 * var(--px)));
    background: var(--screen-ground);
    color: var(--screen-ink);
    overflow: hidden;
  }
  p,
  h2 {
    margin: 0;
  }
  .ober {
    color: var(--screen-accent);
    font-weight: 700;
    font-size: calc(32 * var(--px));
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: max(calc(48 * var(--px)), min(calc(104 * var(--px)), 9cqw));
    line-height: 1.05;
  }
  .unter,
  .wann,
  .leer {
    font-size: max(calc(30 * var(--px)), min(calc(40 * var(--px)), 3.6cqw));
  }
  .zahl {
    display: flex;
    flex-direction: column;
    margin-top: calc(12 * var(--px));
  }
  .zahl strong {
    font-family: var(--type-screen-title-family);
    font-size: max(calc(96 * var(--px)), min(calc(200 * var(--px)), 18cqmin));
    line-height: 1;
    color: var(--screen-accent);
  }
  .zahl span {
    font-weight: 700;
    font-size: calc(34 * var(--px));
  }
</style>
