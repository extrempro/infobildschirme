<script lang="ts">
  // Emergency (spec 10): full screen in screen-emergency, text only – no change, no logo,
  // no motion. Safe area 5 %, the text grows down to fit long messages.
  let { text }: { text: string } = $props();
  const lang = $derived(text.length > 160);
</script>

<div class="notfall" data-testid="notfall" role="alert">
  <p class:lang>{text}</p>
</div>

<style>
  .notfall {
    position: absolute;
    inset: 0;
    z-index: 20;
    padding: var(--size-safe);
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--screen-emergency);
    color: var(--ink-inverse);
    text-align: center;
  }
  p {
    margin: 0;
    font-family: var(--type-screen-subtitle-family);
    font-weight: 700;
    font-size: calc(88 * var(--px));
    line-height: 1.15;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  p.lang {
    font-size: calc(64 * var(--px));
  }
</style>
