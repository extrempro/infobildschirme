<script lang="ts">
  // Path above the title (navigation A, from 0.67.0): where the page lies, every step a link
  // except the page itself. Replaces „Zurück zu …“ links. On narrow screens only the step
  // above („‹ Flotte“) is shown.
  import Icon from '#lib/components/Icon.svelte';
  import { navIcon } from '#lib/nav.ts';

  type Teil = { text: string; href?: string };
  let { teile }: { teile: Teil[] } = $props();
  const oben = $derived(teile.slice(0, -1).findLast((t) => t.href));
</script>

<nav class="pfad" aria-label="Pfad">
  <ol class="voll">
    {#each teile as t, i (i)}
      <li>
        {#if t.href && i < teile.length - 1}
          <a href={t.href}>
            {#if i === 0}<Icon name={navIcon(t.href)} groesse={16} />{/if}{t.text}
          </a>
        {:else}
          <span aria-current="page">{t.text}</span>
        {/if}
      </li>
    {/each}
  </ol>
  {#if oben?.href}
    <a class="kurz" href={oben.href}><Icon name="arrowleft" groesse={16} />{oben.text}</a>
  {/if}
</nav>

<style>
  .pfad {
    margin: 0 0 var(--space-2);
    font-size: var(--type-meta-size);
    line-height: var(--type-meta-line);
  }
  ol {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-1);
    margin: 0;
    padding: 0;
    color: var(--ink-secondary);
  }
  li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  li + li::before {
    content: '›';
    color: var(--ink-muted);
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    padding: 0 var(--space-2);
    border-radius: var(--radius-sm);
    color: var(--ink-secondary);
    font-weight: 600;
    text-decoration: none;
  }
  a:hover {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  [aria-current] {
    padding: 0 var(--space-2);
    color: var(--ink);
    font-weight: 600;
  }
  .kurz {
    display: none;
  }
  @media (max-width: 640px) {
    .voll {
      display: none;
    }
    .kurz {
      display: inline-flex;
      min-height: var(--size-touch);
      padding-left: 0;
    }
  }
</style>
