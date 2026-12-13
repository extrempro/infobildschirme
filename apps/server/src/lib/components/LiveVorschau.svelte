<script lang="ts">
  // Live preview of a screen („Soll“): the real player UI with the screen's manifest, scaled
  // into the box. The frame only exists while the box is on screen, so a wall of many
  // screens does not run every UI at once; `standbild` keeps videos still.
  import { onMount } from 'svelte';

  let {
    id,
    ausrichtung,
    name,
    standbild = false,
    quelle = 'bildschirm',
  }: {
    id: string;
    ausrichtung: 'quer' | 'hoch';
    name: string;
    standbild?: boolean;
    /** Kind of preview below /vorschau/ (screen, or a page on its editor). */
    quelle?: 'bildschirm' | 'seite' | 'entwurf' | 'wegweiser' | 'playlist';
  } = $props();

  let box = $state<HTMLElement>();
  let sichtbar = $state(false);
  const breite = $derived(ausrichtung === 'hoch' ? 1080 : 1920);
  const src = $derived(
    `/vorschau/${quelle}/${id}/${ausrichtung}/index.html${standbild ? '?standbild' : ''}`,
  );

  onMount(() => {
    const el = box!;
    const io = new IntersectionObserver(
      (e) => {
        sichtbar = e.some((x) => x.isIntersecting);
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    // Scaled via CSSOM (strict CSP: no style attribute from the markup).
    const setzen = () => {
      const f = el.querySelector('iframe');
      if (f) f.style.transform = `scale(${el.clientWidth / breite})`;
    };
    const ro = new ResizeObserver(setzen);
    ro.observe(el);
    const mo = new MutationObserver(setzen);
    mo.observe(el, { childList: true });
    return () => {
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
    };
  });
</script>

<div class={`live live--${ausrichtung}`} bind:this={box} data-testid="live-vorschau">
  {#if sichtbar}
    <iframe title={`Live-Vorschau von ${name}`} {src} tabindex="-1" class={`frame--${ausrichtung}`}
    ></iframe>
  {/if}
</div>

<style>
  .live {
    position: relative;
    overflow: hidden;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: var(--radius-md);
    background: var(--ink);
  }
  .live--hoch {
    aspect-ratio: 9 / 16;
  }
  iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
    pointer-events: none;
  }
  .frame--quer {
    width: 1920px;
    height: 1080px;
  }
  .frame--hoch {
    width: 1080px;
    height: 1920px;
  }
</style>
