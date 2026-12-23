<script lang="ts">
  // Bright page of the check after an update (spec 6.6): the agent takes a picture of it when
  // the content is dark (shutdown time, dark slide), so only a broken output looks black.
</script>

<div class="pruefseite" data-testid="pruefseite">
  <p>Update wird geprüft. Gleich geht es weiter.</p>
</div>

<style>
  .pruefseite {
    position: absolute;
    inset: 0;
    z-index: 12;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--size-safe);
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  p {
    margin: 0;
    text-align: center;
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(44 * var(--px));
  }
</style>
