<script lang="ts">
  // Fonts of the design system, served by the app itself (no external font service).
  import '@fontsource/inter/latin-400.css';
  import '@fontsource/inter/latin-500.css';
  import '@fontsource/inter/latin-600.css';
  import '@fontsource/inter/latin-700.css';
  import '@fontsource/space-grotesk/latin-500.css';
  import '@fontsource/space-grotesk/latin-700.css';
  import '../app.css';
  import '#lib/styles/components.css';
  import Toast from '#lib/components/Toast.svelte';
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

{@render children()}
<Toast />
