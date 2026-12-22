<script lang="ts">
  // Command „Testbild“ (spec 6.3): colour bars, grey ramp, edge lines and the safe area to
  // check colours, overscan and sharpness at the display. Technical exception to the
  // design tokens: the bars use the standard colours of a test pattern (decision 12/2026).
  let { kuerzel, name }: { kuerzel: string | null; name: string | null } = $props();
  const BALKEN = [
    '#ffffff',
    '#ffff00',
    '#00ffff',
    '#00ff00',
    '#ff00ff',
    '#ff0000',
    '#0000ff',
    '#000000',
  ];
  const GRAU = Array.from({ length: 11 }, (_, i) => `rgb(${i * 25.5}, ${i * 25.5}, ${i * 25.5})`);
  const pixel = `${Math.round(window.innerWidth * window.devicePixelRatio)} × ${Math.round(
    window.innerHeight * window.devicePixelRatio,
  )}`;
  const text = $derived(
    ['Testbild', kuerzel ?? 'Bildschirm', name, `${pixel} Pixel`].filter(Boolean).join(' · '),
  );
</script>

<div
  class="testbild"
  data-testid="testbild"
  data-verbunden="Testbild: Rahmen des Sicherheitsrands und Kreis liegen bewusst übereinander"
>
  <div class="balken" aria-hidden="true">
    {#each BALKEN as farbe (farbe)}<span style:background={farbe}></span>{/each}
  </div>
  <div class="grau" aria-hidden="true">
    {#each GRAU as farbe (farbe)}<span style:background={farbe}></span>{/each}
  </div>
  <div class="sicher" aria-hidden="true"></div>
  <div class="kreis" aria-hidden="true"></div>
  <p class="text">{text}</p>
</div>

<style>
  .testbild {
    position: absolute;
    inset: 0;
    z-index: 11;
    background: #000000;
    /* 1 px lines at the very edge: all four must be visible (no overscan). */
    box-shadow: inset 0 0 0 1px #ffffff;
    overflow: hidden;
  }
  .balken {
    position: absolute;
    inset: 0 0 30% 0;
    display: flex;
  }
  .grau {
    position: absolute;
    inset: 70% 0 12% 0;
    display: flex;
  }
  .balken span,
  .grau span {
    flex: 1;
  }
  .sicher {
    position: absolute;
    inset: var(--size-safe);
    border: 2px dashed #ffffff;
  }
  .kreis {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 40vmin;
    height: 40vmin;
    transform: translate(-50%, -50%);
    border: 3px solid #ffffff;
    border-radius: 50%;
  }
  .text {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 3%;
    margin: 0;
    text-align: center;
    color: #ffffff;
    font-family: var(--type-screen-dates-family);
    font-size: calc(40 * var(--px));
  }
</style>
