<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import LoginArt from '#lib/components/LoginArt.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  // The local form is open after a failed attempt or with ?lokal (works without JavaScript).
  let lokalOffen = $state(false);
  const offen = $derived(lokalOffen || data.lokalOffen || !!form?.lokal || !data.ssoVerfuegbar);
  let emailFeld: HTMLInputElement | undefined = $state();

  const heading = $derived(
    data.status === 'abgemeldet'
      ? 'Du bist abgemeldet'
      : data.status === 'abgelaufen'
        ? 'Erneut anmelden'
        : 'Bei Infobildschirme anmelden',
  );

  function openLocal() {
    lokalOffen = true;
    queueMicrotask(() => emailFeld?.focus());
  }
</script>

<svelte:head>
  <title>{heading} – Infobildschirme</title>
</svelte:head>

<div class="sg-login">
  <LoginArt />
  <main class="sg-login__main">
    <div class="sg-login__card">
      <h1 class="sg-login__heading">{heading}</h1>

      {#if data.status === 'abgemeldet'}
        <div class="sg-notice sg-notice--ok hinweis" role="status">
          <span>
            Beim Firmenkonto bleibst du angemeldet. An einem geteilten Gerät: Browser schließen.
          </span>
        </div>
      {:else if data.status === 'abgelaufen'}
        <div class="sg-notice sg-notice--warn hinweis" role="status">
          <span>
            Deine Sitzung ist abgelaufen. Nach der Anmeldung geht es auf derselben Seite weiter.
          </span>
        </div>
      {:else if !data.ssoVerfuegbar}
        <p class="sg-login__text">Melde dich mit deinem lokalen Konto an.</p>
      {/if}

      {#if data.fehler}
        <div class="sg-notice sg-notice--error hinweis" role="alert">
          <span>{data.fehler}</span>
        </div>
      {/if}

      {#if data.ssoVerfuegbar}
        <a
          class="sg-btn sg-btn--primary sg-login__sso"
          href={`/anmelden/sso${data.weiter !== '/' ? `?weiter=${encodeURIComponent(data.weiter)}` : ''}`}
          data-sveltekit-reload
        >
          <Icon fuer="Mit Firmenkonto anmelden" />
          {data.status === 'abgemeldet' ? 'Wieder anmelden' : 'Mit Firmenkonto anmelden'}
        </a>
        <p class="sg-login__hint">
          Du meldest dich beim Firmenkonto an und kommst danach hierher zurück.
        </p>
        <div class="sg-login__sep">oder</div>
      {/if}

      {#if !offen}
        <button
          type="button"
          class="sg-btn sg-btn--secondary sg-login__local"
          aria-expanded="false"
          aria-controls="lokal"
          onclick={openLocal}
        >
          <Icon fuer="Mit lokalem Konto anmelden" />Mit lokalem Konto anmelden
        </button>
        {#if data.ssoVerfuegbar}
          <p class="sg-login__hint">Für eingeladene Partner und den Notzugang der IT.</p>
        {/if}
      {/if}

      <form id="lokal" class="lokal" method="POST" action="?/lokal" hidden={!offen} use:enhance>
        <input type="hidden" name="weiter" value={data.weiter} />
        {#if form?.fehler}
          <div class="sg-notice sg-notice--error" role="alert" id="lokal-fehler">
            <span>{form.fehler}</span>
          </div>
        {/if}
        <div class="sg-field">
          <label class="sg-field__label" for="email">E-Mail-Adresse</label>
          <input
            bind:this={emailFeld}
            class="sg-field__input"
            id="email"
            name="email"
            type="email"
            autocomplete="username"
            required
            value={form?.email ?? ''}
            aria-invalid={form?.fehler ? 'true' : undefined}
            aria-describedby={form?.fehler ? 'lokal-fehler' : undefined}
          />
        </div>
        <div class="sg-field">
          <label class="sg-field__label" for="passwort">Passwort</label>
          <input
            class="sg-field__input"
            id="passwort"
            name="passwort"
            type="password"
            autocomplete="current-password"
            required
            aria-invalid={form?.fehler ? 'true' : undefined}
            aria-describedby={form?.fehler ? 'lokal-fehler' : undefined}
          />
        </div>
        <button class="sg-btn sg-btn--dark weiter-knopf"><Icon fuer="Weiter" /> Weiter</button>
        <p class="sg-login__hint">
          Danach bestätigst du mit Passkey oder Authenticator-App. Passwort vergessen? Die IT setzt
          deinen Zugang zurück.
        </p>
      </form>
    </div>
    <p class="sg-login__foot">Zugang nur für Beschäftigte mit Freigabe und eingeladene Konten.</p>
  </main>
</div>

<style>
  :global(html),
  :global(body) {
    height: 100%;
  }
  .sg-login {
    min-height: 100vh;
  }
  .hinweis {
    margin-top: var(--space-3);
  }
  .lokal {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }
  .lokal[hidden] {
    display: none;
  }
  .lokal .sg-field {
    max-width: none;
  }
  .sg-login__sso {
    text-decoration: none;
  }
  .weiter-knopf {
    justify-content: center;
  }

  /* Below 820 px the dark side becomes a band at the top (design system). */
  @media (max-width: 820px) {
    .sg-login {
      grid-template-columns: 1fr;
      grid-template-rows: auto 1fr;
    }
    .sg-login :global(.sg-login__aside) {
      flex-direction: row;
      align-items: center;
      padding: var(--space-3) var(--space-4);
    }
    .sg-login :global(.sg-login__art-wrap) {
      display: none;
    }
    .sg-login__main {
      padding: var(--space-5) var(--space-4);
      justify-content: flex-start;
    }
  }
</style>
