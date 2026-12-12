<script lang="ts">
  // Icon of the common set (lib/icons.ts). Decorative: the word next to it names the action;
  // a button with only an icon needs its own name (aria-label).
  import { iconFuer, ICONS, type IconName } from '#lib/icons.ts';

  let { name, fuer, groesse = 18 }: { name?: IconName; fuer?: string; groesse?: number } = $props();
  const n = $derived(name ?? iconFuer(fuer ?? ''));
</script>

<svg
  class="icon"
  width={groesse}
  height={groesse}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.7"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
  data-icon={n}
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- fixed SVG paths from lib/icons.ts -->
  {@html ICONS[n]}
</svg>

<style>
  .icon {
    flex: none;
  }
</style>
