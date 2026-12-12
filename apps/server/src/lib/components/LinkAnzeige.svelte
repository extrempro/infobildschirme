<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  // Shows a one-time link (invitation, reset) with a copy button.
  let { link, titel }: { link: string; titel: string } = $props();
  let kopiert = $state(false);

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(link);
      kopiert = true;
      setTimeout(() => (kopiert = false), 3000);
    } catch {
      kopiert = false;
    }
  }
</script>

<div class="sg-notice sg-notice--ok link" role="status">
  <div class="inhalt">
    <strong>{titel}</strong>
    <span>
      Gib den Link persönlich weiter. Er ist 7 Tage gültig, funktioniert nur einmal und wird nur
      jetzt angezeigt.
    </span>
    <label class="vh" for="einladungslink">Link</label>
    <input
      id="einladungslink"
      class="sg-field__input feld"
      readonly
      value={link}
      onfocus={(e) => e.currentTarget.select()}
    />
    <div>
      <button type="button" class="sg-btn sg-btn--secondary" onclick={kopieren}>
        <Icon fuer="Link kopieren" />Link kopieren
      </button>
      <span class="sg-meta" aria-live="polite">{kopiert ? 'Kopiert.' : ''}</span>
    </div>
  </div>
</div>

<style>
  .link {
    margin-bottom: var(--space-4);
  }
  .inhalt {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: 100%;
  }
  .feld {
    width: 100%;
    font-family: var(--font-mono);
    font-size: var(--type-meta-size);
  }
</style>
