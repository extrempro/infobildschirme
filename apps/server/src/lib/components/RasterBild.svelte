<script lang="ts">
  // Small picture of a page grid (landscape), decorative: the name stands beside it.
  let { raster }: { raster: string } = $props();
  const zonen: Record<string, string[]> = {
    vollbild: ['haupt'],
    fuss: ['haupt', 'fuss'],
    seite: ['haupt', 'seite'],
    halb: ['links', 'rechts'],
    seite_fuss: ['haupt', 'seite', 'fuss'],
  };
</script>

<span class={`raster r-${raster}`} aria-hidden="true">
  {#each zonen[raster] ?? [] as z (z)}<span class={`z ${z}`}></span>{/each}
</span>

<style>
  .raster {
    display: grid;
    aspect-ratio: 16 / 9;
    width: 100%;
    gap: 2px;
    grid-template-areas: 'haupt';
  }
  .z {
    background: var(--accent);
    opacity: 0.55;
    border-radius: 2px;
  }
  .haupt {
    grid-area: haupt;
  }
  .seite {
    grid-area: seite;
  }
  .links {
    grid-area: links;
  }
  .rechts {
    grid-area: rechts;
  }
  .fuss {
    grid-area: fuss;
  }
  .r-fuss {
    grid-template-areas: 'haupt' 'fuss';
    grid-template-rows: 1fr 18%;
  }
  .r-seite {
    grid-template-areas: 'haupt seite';
    grid-template-columns: 1fr 32%;
  }
  .r-halb {
    grid-template-areas: 'links rechts';
    grid-template-columns: 1fr 1fr;
  }
  .r-seite_fuss {
    grid-template-areas: 'haupt seite' 'fuss fuss';
    grid-template-columns: 1fr 32%;
    grid-template-rows: 1fr 18%;
  }
</style>
