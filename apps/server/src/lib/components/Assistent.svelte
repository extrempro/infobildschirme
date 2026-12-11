<script lang="ts">
  // Steps of an assistant: playlists (spec 7.2: Grunddaten → Folien → Zuweisen → Prüfen) by
  // default, or any list of steps (campaigns, spec 7.5). Done steps are links (back is always
  // possible), the current one carries aria-current.
  let {
    schritt,
    playlistId = null,
    schritte = null,
  }: {
    schritt: number;
    playlistId?: string | null;
    /** Own steps: name and link (null = not reachable yet) */
    schritte?: { name: string; href: string | null }[] | null;
  } = $props();
  const PLAYLIST = ['Grunddaten', 'Folien', 'Zuweisen', 'Prüfen'] as const;
  const ZIEL = ['', '', '/zuweisen', '/pruefen'] as const;
  const liste = $derived(
    schritte ??
      PLAYLIST.map((name, i) => ({
        name,
        href: playlistId && i > 0 ? `/inhalte/playlists/${playlistId}${ZIEL[i]}` : null,
      })),
  );
</script>

<nav class="assistent" aria-label="Schritte des Assistenten">
  <ol>
    {#each liste as s, i (s.name)}
      {@const nr = i + 1}
      {@const name = s.name}
      <li class:aktuell={nr === schritt} class:erledigt={nr < schritt}>
        {#if nr === schritt}
          <span aria-current="step"><span class="nr">{nr}</span>{name}</span>
        {:else if s.href}
          <a href={s.href}>
            <span class="nr">{nr}</span>{name}{#if nr < schritt}<span class="vh">
                (erledigt)
              </span>{/if}
          </a>
        {:else}
          <span><span class="nr">{nr}</span>{name}</span>
        {/if}
      </li>
    {/each}
  </ol>
</nav>

<style>
  .assistent ol {
    list-style: none;
    margin: 0 0 var(--space-4);
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .assistent li > a,
  .assistent li > span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--surface-card);
    color: var(--ink-secondary);
    box-shadow: inset 0 0 0 1px var(--line-control);
    text-decoration: none;
  }
  .assistent li.aktuell > span {
    background: var(--ink);
    color: var(--ink-inverse);
    box-shadow: none;
  }
  .assistent li.erledigt > a {
    background: var(--surface-selected);
    color: var(--accent-strong);
  }
  .nr {
    font-weight: 600;
  }
</style>
