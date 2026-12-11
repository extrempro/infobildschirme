<script lang="ts">
  import { page } from '$app/state';
  import Disclosure from '#lib/components/Disclosure.svelte';
  import { activeItem, currentSub } from '#lib/nav.ts';
  import { seiteBleiben } from '#lib/seite-bleiben.ts';
  import type { Snippet } from 'svelte';
  import type { LayoutData } from './$types';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();

  seiteBleiben();

  const pathname = $derived(page.url.pathname);
  const aktiv = $derived(activeItem(data.nav, pathname));
  const bereichName = $derived(
    data.bereichAuswahl
      ? (data.bereiche.find((b) => b.id === data.bereichAuswahl)?.name ?? 'Alle Bereiche')
      : 'Alle Bereiche',
  );
  const zurueck = $derived(pathname + page.url.search);
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>

<header class="kopf">
  <a class="marke" href="/">
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" />
    </svg>
    <span>Infobildschirme</span>
  </a>

  <nav class="nav-breit" aria-label="Hauptbereiche">
    <ul class="sg-nav">
      {#each data.nav as item (item.href)}
        <li>
          <a
            class="sg-nav__item"
            href={item.href}
            aria-current={aktiv === item ? 'page' : undefined}
          >
            {item.label}
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <div class="nav-schmal">
    <Disclosure id="menue-hauptbereiche" align="start" buttonClass="sg-pill">
      {#snippet button()}Menü{/snippet}
      <nav aria-label="Hauptbereiche">
        <ul class="liste">
          {#each data.nav as item (item.href)}
            <li>
              <a
                class="eintrag"
                href={item.href}
                aria-current={aktiv === item ? 'page' : undefined}
              >
                {item.label}
              </a>
            </li>
          {/each}
        </ul>
      </nav>
    </Disclosure>
  </div>

  <div class="rechts">
    {#if data.darfNotfall}
      <a
        class="sg-btn sg-btn--danger notfall-knopf"
        href="/notfall"
        aria-current={pathname === '/notfall' ? 'page' : undefined}
      >
        Notfall
      </a>
    {/if}
    {#if data.bereiche.length > 1}
      <Disclosure id="menue-bereich" buttonClass="sg-pill">
        {#snippet button()}<span class="vh">Bereich: </span>{bereichName}{/snippet}
        <form method="POST" action="/bereich">
          <input type="hidden" name="zurueck" value={zurueck} />
          <p class="panel-titel" id="bereich-titel">Bereich</p>
          <ul class="liste" aria-labelledby="bereich-titel">
            <li>
              <button
                class="eintrag"
                name="bereich"
                value=""
                aria-pressed={data.bereichAuswahl === null}
              >
                Alle Bereiche
              </button>
            </li>
            {#each data.bereiche as b (b.id)}
              <li>
                <button
                  class="eintrag"
                  name="bereich"
                  value={b.id}
                  aria-pressed={data.bereichAuswahl === b.id}
                >
                  {b.name}
                </button>
              </li>
            {/each}
          </ul>
        </form>
      </Disclosure>
    {:else if data.bereiche.length === 1}
      <span class="bereich-fest">{data.bereiche[0]?.name}</span>
    {/if}

    <Disclosure
      id="menue-konto"
      buttonClass="sg-pill konto-knopf"
      buttonLabel={`Konto: ${data.benutzer.anzeigename}`}
    >
      {#snippet button()}
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        </svg>
        <span class="konto-name">{data.benutzer.anzeigename}</span>
      {/snippet}
      <div class="konto-kopf">
        <strong>{data.benutzer.anzeigename}</strong>
        <span class="sg-meta">{data.benutzer.art === 'sso' ? 'Firmenkonto' : 'Lokales Konto'}</span>
        <span class="sg-meta">{data.benutzer.rollen.join(', ')}</span>
      </div>
      <ul class="liste">
        <li>
          <a
            class="eintrag"
            href="/konto"
            aria-current={pathname === '/konto' ? 'page' : undefined}
          >
            Konto und Sicherheit
          </a>
        </li>
        <li>
          <form method="POST" action="/abmelden">
            <button class="eintrag">Abmelden</button>
          </form>
        </li>
      </ul>
    </Disclosure>
  </div>
</header>

{#if aktiv?.sub}
  <nav class="unter" aria-label={`Unterbereiche: ${aktiv.label}`}>
    <ul class="sg-subnav">
      {#each aktiv.sub as s (s.href)}
        <li>
          <a
            class="sg-subnav__item"
            href={s.href}
            aria-current={currentSub(aktiv.sub, pathname) === s ? 'page' : undefined}
          >
            {s.label}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
{/if}

{#if data.notfaelle.length > 0}
  <div class="notfall-band" role="status">
    <strong>Notfall aktiv:</strong>
    {data.notfaelle.map((n) => `„${n.text}“`).join(' · ')}
    {#if data.darfNotfall && pathname !== '/notfall'}<a href="/notfall">Zum Notfall</a>{/if}
  </div>
{/if}

<main id="inhalt" tabindex="-1">
  {@render children()}
</main>

<footer class="fuss">
  <p class="sg-meta">Infobildschirme {data.version}</p>
</footer>

<style>
  .skip {
    position: absolute;
    left: var(--space-3);
    top: calc(-1 * var(--size-touch) * 2);
    z-index: 60;
    min-height: var(--size-touch);
    display: inline-flex;
    align-items: center;
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    background: var(--surface-card);
    color: var(--ink);
    box-shadow: var(--shadow-float);
  }
  .skip:focus {
    top: var(--space-3);
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-5);
    flex-wrap: wrap;
  }
  .marke {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    color: var(--ink);
    text-decoration: none;
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    font-weight: var(--type-card-title-weight);
  }
  .nav-breit {
    flex: 1;
    display: flex;
    justify-content: center;
  }
  .nav-breit ul,
  .liste,
  .sg-subnav {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .sg-nav__item,
  .sg-subnav__item {
    text-decoration: none;
    display: inline-flex;
    align-items: center;
  }
  .nav-schmal {
    display: none;
  }
  .rechts {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-left: auto;
  }
  .bereich-fest {
    color: var(--ink-secondary);
    font-weight: 600;
  }
  .unter {
    padding: 0 var(--space-5);
    max-width: 1200px;
    margin: 0 auto;
  }
  .sg-subnav {
    padding-top: 0;
    flex-wrap: wrap;
  }
  .panel-titel {
    margin: var(--space-1) var(--space-3) var(--space-2);
    font-size: var(--type-meta-size);
    color: var(--ink-muted);
    font-weight: 600;
  }
  .eintrag {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: var(--size-touch);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  .eintrag:hover {
    background: var(--surface-subtle);
  }
  .eintrag[aria-current='page'],
  .eintrag[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 600;
  }
  .konto-kopf {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2) var(--space-3) var(--space-3);
    border-bottom: 1px solid var(--line);
    margin-bottom: var(--space-2);
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  main {
    max-width: 1200px;
    margin: 0 auto;
    padding: var(--space-4) var(--space-5) var(--space-16);
  }
  main:focus {
    outline: none;
  }
  .notfall-knopf {
    text-decoration: none;
  }
  .notfall-band {
    background: var(--danger-soft);
    color: var(--danger-ink);
    padding: var(--space-3) var(--space-5);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .notfall-band a {
    color: inherit;
    font-weight: 600;
    margin-left: var(--space-2);
  }
  .fuss {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0 var(--space-5) var(--space-6);
  }
  .fuss p {
    margin: 0;
  }

  /* Narrow screens: the bar becomes a menu button, it never scrolls sideways. */
  @media (max-width: 760px) {
    .nav-breit {
      display: none;
    }
    .nav-schmal {
      display: block;
    }
    /* Name stays for screen readers (the link needs an accessible name). */
    .marke span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .kopf,
    .unter,
    main,
    .fuss {
      padding-left: var(--space-3);
      padding-right: var(--space-3);
    }
    :global(.konto-knopf) .konto-name {
      display: none;
    }
  }
</style>
