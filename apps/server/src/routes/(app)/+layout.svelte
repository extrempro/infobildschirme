<script lang="ts">
  import NeueVersion from '#lib/components/NeueVersion.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { page } from '$app/state';
  import Disclosure from '#lib/components/Disclosure.svelte';
  import { activeItem, currentSub, gruppiert, navIcon } from '#lib/nav.ts';
  import { seiteBleiben } from '#lib/seite-bleiben.ts';
  import VerlassenDialog from '#lib/components/VerlassenDialog.svelte';
  import HilfePanel from '#lib/components/HilfePanel.svelte';
  import { verlassenSchuetzen } from '#lib/verlassen.svelte.ts';
  import { fehlerMelden } from '#lib/fehler-melden.svelte.ts';
  import { tippSchliessbar } from '#lib/tipp.ts';
  import { onMount, type Snippet } from 'svelte';
  import type { LayoutData } from './$types';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();

  seiteBleiben();
  verlassenSchuetzen();
  fehlerMelden();
  onMount(() => tippSchliessbar());

  const pathname = $derived(page.url.pathname);
  const aktiv = $derived(activeItem(data.nav, pathname));
  // Verwaltung, Inhalte and Bildschirme (IT): sub items in a side bar instead of a row
  const gruppen = $derived(aktiv?.sub ? gruppiert(aktiv.sub) : []);
  const unterAktiv = $derived(aktiv?.sub ? currentSub(aktiv.sub, pathname) : undefined);
  const bereichName = $derived(
    data.bereichAuswahl
      ? (data.bereiche.find((b) => b.id === data.bereichAuswahl)?.name ?? 'Alle Bereiche')
      : 'Alle Bereiche',
  );
  const zurueck = $derived(pathname + page.url.search);
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<VerlassenDialog />
<HilfePanel />

{#if data.ansicht}
  {@const bis = new Date(data.ansicht.bis).toLocaleTimeString('de-DE', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
  })}
  <div class="ansicht" role="region" aria-label="Ansicht als">
    <Icon name="eye" />
    <p>
      <strong>Du siehst die App als {data.ansicht.name}</strong>
      <span>
        {data.ansicht.rollen}{data.ansicht.bereiche ? ` · ${data.ansicht.bereiche}` : ''} · nur lesen
        · endet um {bis} Uhr{data.ansicht.letzteAnmeldung
          ? ` · Rollen-Stand der letzten Anmeldung am ${new Date(data.ansicht.letzteAnmeldung).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })}`
          : ''}
      </span>
    </p>
    <form method="POST" action="/ansicht/beenden" data-ohne-schutz>
      <button class="sg-btn sg-btn--secondary"><Icon name="x" />Ansicht beenden</button>
    </form>
  </div>
{/if}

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
            <Icon name={navIcon(item.href)} />{item.label}
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <div class="nav-schmal">
    <Disclosure id="menue-hauptbereiche" align="start" buttonClass="sg-pill">
      {#snippet button()}<Icon name="list" />Menü{/snippet}
      <nav aria-label="Hauptbereiche">
        <ul class="liste">
          {#each data.nav as item (item.href)}
            <li>
              <a
                class="eintrag"
                href={item.href}
                aria-current={aktiv === item ? 'page' : undefined}
              >
                <Icon name={navIcon(item.href)} />{item.label}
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
        <Icon fuer="Notfall" />Notfall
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

    <a
      class="sg-pill handbuch-knopf"
      href="/handbuch"
      aria-current={pathname.startsWith('/handbuch') ? 'page' : undefined}
    >
      <Icon fuer="Handbuch" />Handbuch
    </a>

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
            <Icon name="lock" />Konto und Sicherheit
          </a>
        </li>
        <li>
          <a class="eintrag" href="/handbuch">
            <Icon fuer="Handbuch" />Handbuch
          </a>
        </li>
        <li>
          <form method="POST" action="/abmelden">
            <button class="eintrag"><Icon name="logout" />Abmelden</button>
          </form>
        </li>
      </ul>
    </Disclosure>
  </div>
</header>

{#if aktiv?.sub && gruppen.length === 0}
  <nav class="unter" aria-label={`Unterbereiche: ${aktiv.label}`}>
    <ul class="sg-subnav">
      {#each aktiv.sub as s (s.href)}
        <li>
          <a
            class="sg-subnav__item"
            href={s.href}
            aria-current={currentSub(aktiv.sub, pathname) === s ? 'page' : undefined}
          >
            <Icon name={navIcon(s.href)} />{s.label}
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

{#if aktiv?.sub && gruppen.length > 0}
  <div class="mit-leiste">
    {#snippet gruppenListe()}
      {#each gruppen as g (g.titel)}
        {#if g.titel}<h2 class="leiste__titel">{g.titel}</h2>{/if}
        <ul class="leiste__liste">
          {#each g.items as s (s.href)}
            <li>
              <a
                class="leiste__eintrag"
                href={s.href}
                aria-current={unterAktiv === s ? 'page' : undefined}
              >
                <Icon name={navIcon(s.href)} />{s.label}
              </a>
            </li>
          {/each}
        </ul>
      {/each}
    {/snippet}
    <nav class="leiste leiste--breit" aria-label={`Unterbereiche: ${aktiv.label}`}>
      {@render gruppenListe()}
    </nav>
    <details class="leiste leiste--schmal">
      <summary>{aktiv.label}{unterAktiv ? `: ${unterAktiv.label}` : ''}</summary>
      <nav aria-label={`Unterbereiche: ${aktiv.label}`}>{@render gruppenListe()}</nav>
    </details>
    <main id="inhalt" tabindex="-1">
      {@render children()}
    </main>
  </div>
{:else}
  <main id="inhalt" tabindex="-1">
    {@render children()}
  </main>
{/if}

<NeueVersion />

<footer class="fuss">
  <p class="sg-meta">Infobildschirme {data.version}</p>
</footer>

<style>
  :global(:root) {
    /* content up to 1,400 px wide (was 1,200) */
    --inhalt-breite: 1400px;
  }
  .handbuch-knopf:not([aria-current='page']) {
    background: var(--surface-card);
    border-color: var(--line-control);
  }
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
    max-width: var(--inhalt-breite);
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
    gap: var(--space-2);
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
  /* the version line stays at the bottom of the window on short pages (usability 12/2026) */
  :global(.app-root:has(> .fuss)) {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
  }
  main {
    width: 100%;
    box-sizing: border-box;
    max-width: var(--inhalt-breite);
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
    width: 100%;
    box-sizing: border-box;
    max-width: var(--inhalt-breite);
    margin: auto auto 0;
    padding: 0 var(--space-5) var(--space-6);
  }
  .fuss p {
    margin: 0;
  }
  /* grouped side bar (Verwaltung) */
  .mit-leiste {
    width: 100%;
    box-sizing: border-box;
    max-width: var(--inhalt-breite);
    margin: 0 auto;
    padding: var(--space-4) var(--space-5) 0;
    display: grid;
    grid-template-columns: 13rem minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }
  .mit-leiste main {
    max-width: none;
    margin: 0;
    padding: 0 0 var(--space-16);
    min-width: 0;
  }
  /* Navigation, not content: no card of its own (12/2026). */
  .leiste--breit {
    position: sticky;
    top: var(--space-4);
    padding: var(--space-1) 0;
  }
  .leiste--schmal {
    display: none;
  }
  .leiste__titel {
    margin: var(--space-3) var(--space-3) var(--space-1);
    font-size: var(--type-meta-size);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ink-muted);
  }
  .leiste__titel:first-child {
    margin-top: var(--space-1);
  }
  .leiste__liste {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .leiste__eintrag {
    border: 1px solid transparent;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    padding: 0 var(--space-3);
    border-radius: var(--radius-md);
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;
  }
  .leiste__eintrag:hover {
    background: var(--surface-pill);
  }
  /* The chosen item lies white and framed on the page (12/2026). */
  .leiste__eintrag[aria-current='page'] {
    background: var(--surface-card);
    border-color: var(--line-card);
    box-shadow: var(--shadow-card);
    color: var(--accent-strong);
    font-weight: 700;
  }
  .leiste--schmal .leiste__eintrag:hover {
    background: var(--surface-subtle);
  }
  .leiste--schmal .leiste__eintrag[aria-current='page'] {
    background: var(--accent-soft);
    border-color: transparent;
    box-shadow: none;
  }
  @media (max-width: 64rem) {
    .mit-leiste {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }
    .leiste--breit {
      display: none;
    }
    .leiste--schmal {
      display: block;
      background: var(--surface-card);
      border: 1px solid var(--line-card);
      box-shadow: var(--shadow-card);
      border-radius: var(--radius-xl);
      padding: 0 var(--space-2) var(--space-2);
    }
    .leiste--schmal summary {
      min-height: var(--size-touch);
      display: flex;
      align-items: center;
      padding: 0 var(--space-3);
      font-weight: 600;
      cursor: pointer;
    }
    .leiste--schmal:not([open]) {
      padding-bottom: 0;
    }
  }

  /* Narrow screens: the bar becomes a menu button, it never scrolls sideways. */
  /* With icons the bar needs more room: first the brand text and account name
     go, below 1.100 px the main areas move into the menu. */
  @media (max-width: 1360px) {
    .marke span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    :global(.konto-knopf) .konto-name {
      display: none;
    }
    /* The handbook then sits only in the account menu. */
    .handbuch-knopf {
      display: none;
    }
  }
  @media (max-width: 1100px) {
    .nav-breit {
      display: none;
    }
    .nav-schmal {
      display: block;
    }
  }
  @media (max-width: 760px) {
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
    /* Very narrow: the buttons on the right may wrap instead of scrolling sideways. */
    /* Own row under logo and menu, aligned left like them (12/2026). */
    .rechts {
      flex: 1 0 100%;
      flex-wrap: wrap;
      justify-content: flex-start;
      margin-left: 0;
    }
  }
  /* „Ansicht als …“: always visible, never covers the page. */
  .ansicht {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-4);
    background: var(--ink);
    color: var(--ink-inverse);
  }
  .ansicht p {
    flex: 1 1 20rem;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
  }
  .ansicht span {
    font-size: var(--type-meta-size);
  }
  .ansicht form {
    margin: 0;
  }
</style>
