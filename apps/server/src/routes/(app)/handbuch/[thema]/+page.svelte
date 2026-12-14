<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import HandbuchText from '#lib/components/HandbuchText.svelte';
  import { suchen } from '#lib/handbuch/text.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  let frage = $state('');
  const treffer = $derived(suchen(data.suche, frage));
  const t = $derived(data.thema);
  const alleHref = (id: string, alle: boolean) => `/handbuch/${id}${alle ? '?alle=1' : ''}`;
</script>

<svelte:head>
  <title>{t.titel} – Handbuch – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Handbuch', href: '/handbuch' },
    { text: t.kapitel },
    ...(t.gruppe ? [{ text: t.gruppe }] : []),
    { text: t.titel },
  ]}
/>
<div class="kopfzeile">
  <h1>{t.titel}</h1>
  {#if t.seite}
    <div class="sg-titel-knoepfe">
      <a class="sg-btn sg-btn--secondary" href={t.seite.href}>
        <Icon fuer={t.seite.text} />{t.seite.text}
      </a>
    </div>
  {/if}
</div>

<div class="raster">
  <nav class="karte kapitel" aria-label="Handbuch">
    <div class="sg-field">
      <label class="sg-field__label" for="handbuch-suche">Im Handbuch suchen</label>
      <input
        class="sg-field__input"
        id="handbuch-suche"
        type="search"
        bind:value={frage}
        autocomplete="off"
      />
    </div>
    {#if frage.trim()}
      <p class="sg-meta" role="status">
        {treffer.length === 1 ? '1 Treffer' : `${treffer.length} Treffer`}
      </p>
      <ul class="treffer">
        {#each treffer as x (x.id)}
          <li>
            <a class="sg-link--objekt" href={alleHref(x.id, true)}>{x.titel}</a>
            <span class="sg-meta block">{x.kapitel} · {x.kurz}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="umschalter" role="group" aria-label="Kapitel zeigen">
        <a
          class="sg-pill"
          href={alleHref(t.id, false)}
          aria-current={data.alle ? undefined : 'page'}
          data-sveltekit-noscroll
        >
          Meine Rollen
        </a>
        <a
          class="sg-pill"
          href={alleHref(t.id, true)}
          aria-current={data.alle ? 'page' : undefined}
          data-sveltekit-noscroll
        >
          Alle Rollen
        </a>
      </div>
      {#each data.inhalt as k (k.rolle)}
        <h2 class="kapitel-titel">{k.name}{k.eigen ? '' : ' (andere Rolle)'}</h2>
        <ul class="liste">
          {#each k.gruppen as g, gi (gi)}
            {#if g.name}
              <li>
                <span class="gruppe">{g.name}</span>
                <ul class="liste unter">
                  {#each g.themen as x (x.id)}
                    <li>
                      <a
                        href={alleHref(x.id, data.alle)}
                        aria-current={x.id === t.id ? 'page' : undefined}
                      >
                        {x.titel}
                      </a>
                    </li>
                  {/each}
                </ul>
              </li>
            {:else}
              {#each g.themen as x (x.id)}
                <li>
                  <a
                    href={alleHref(x.id, data.alle)}
                    aria-current={x.id === t.id ? 'page' : undefined}
                  >
                    {x.titel}
                  </a>
                </li>
              {/each}
            {/if}
          {/each}
        </ul>
      {/each}
    {/if}
  </nav>

  <article class="karte artikel">
    <p class="kurz">{t.kurz}</p>
    <HandbuchText bloecke={t.bloecke} ebene={2} />
    {#if data.vor || data.nach}
      <nav class="blaettern" aria-label="Weiterblättern">
        {#if data.vor}
          <a class="zurueck" href={alleHref(data.vor.id, data.alle)}>‹ {data.vor.titel}</a>
        {:else}<span></span>{/if}
        {#if data.nach}
          <a class="sg-link--mehr" href={alleHref(data.nach.id, data.alle)}>{data.nach.titel}</a>
        {/if}
      </nav>
    {/if}
  </article>
</div>

<style>
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 18rem) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
  }
  @media (max-width: 900px) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
    .artikel {
      order: -1;
    }
  }
  .kapitel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .umschalter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .kapitel-titel {
    margin: var(--space-2) 0 0;
    font-size: 0.875rem;
    color: var(--ink-muted);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .liste a {
    display: block;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-lg);
    color: var(--ink);
    text-decoration: none;
  }
  .liste a:hover {
    background: var(--surface-subtle);
  }
  .liste a[aria-current='page'] {
    background: var(--surface-selected);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .gruppe {
    display: block;
    padding: var(--space-2) var(--space-3) 0;
    font-weight: 600;
  }
  .unter {
    padding-left: var(--space-3);
  }
  .treffer {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .artikel {
    max-width: 52rem;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .kurz {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
  }
  .zurueck {
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
  }
  .zurueck:hover,
  .zurueck:focus-visible {
    text-decoration: underline;
  }
  .blaettern {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--line);
  }
</style>
