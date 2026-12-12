<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { startAuthentication } from '@simplewebauthn/browser';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  let passkeyFehler = $state<string | null>(null);
  let passkeyNeu = $state(false);
  let laeuft = $state(false);

  async function post(body: unknown) {
    const res = await fetch('/anmelden/zweiter-faktor/passkey', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  async function mitPasskey() {
    passkeyFehler = null;
    laeuft = true;
    try {
      const opt = await post({ schritt: 'optionen' });
      if (!opt.ok) {
        passkeyFehler = opt.data.fehler ?? 'Das hat nicht geklappt.';
        passkeyNeu = !!opt.data.neu;
        return;
      }
      const antwort = await startAuthentication({ optionsJSON: opt.data });
      const res = await post({ schritt: 'pruefen', antwort });
      if (res.ok && typeof res.data.weiter === 'string') {
        await goto(res.data.weiter, { invalidateAll: true });
        return;
      }
      passkeyFehler = res.data.fehler ?? 'Der Passkey konnte nicht bestätigt werden.';
      passkeyNeu = !!res.data.neu;
    } catch {
      passkeyFehler =
        'Der Passkey wurde nicht bestätigt. Versuche es noch einmal oder nimm die Authenticator-App.';
    } finally {
      laeuft = false;
    }
  }
</script>

<svelte:head>
  <title>Anmeldung bestätigen – Infobildschirme</title>
</svelte:head>

<AuthCard title="Anmeldung bestätigen">
  {#if (form && 'gesperrt' in form && form.gesperrt) || passkeyNeu}
    <div class="sg-notice sg-notice--error" role="alert">
      <span>{form?.fehler ?? passkeyFehler}</span>
    </div>
    <a class="sg-btn sg-btn--secondary" href="/anmelden?lokal=1">
      <Icon fuer="Zur Anmeldung" /> Zur Anmeldung
    </a>
  {:else}
    <p>Bestätige die Anmeldung mit deinem zweiten Faktor.</p>

    {#if data.methoden.passkey}
      <button
        type="button"
        class="sg-btn sg-btn--primary voll"
        onclick={mitPasskey}
        disabled={laeuft}
      >
        <Icon fuer="Mit Passkey bestätigen" />Mit Passkey bestätigen
      </button>
      {#if passkeyFehler}
        <div class="sg-notice sg-notice--error" role="alert"><span>{passkeyFehler}</span></div>
      {/if}
    {/if}

    {#if data.methoden.totp}
      {#if data.methoden.passkey}<div class="sg-login__sep">oder</div>{/if}
      <form method="POST" action="?/totp" class="formular" use:enhance>
        {#if form?.fehler}
          <div class="sg-notice sg-notice--error" role="alert" id="code-fehler">
            <span>{form.fehler}</span>
          </div>
        {/if}
        <div class="sg-field">
          <label class="sg-field__label" for="code">Code aus der Authenticator-App</label>
          <input
            class="sg-field__input"
            id="code"
            name="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="7"
            required
            aria-invalid={form?.fehler ? 'true' : undefined}
            aria-describedby={form?.fehler ? 'code-fehler code-hilfe' : 'code-hilfe'}
          />
          <span class="sg-field__hint" id="code-hilfe">
            Sechs Ziffern, der Code wechselt alle 30 Sekunden.
          </span>
        </div>
        <button class="sg-btn sg-btn--dark voll"><Icon fuer="Bestätigen" /> Bestätigen</button>
      </form>
    {/if}
    <a class="abbrechen" href="/anmelden?lokal=1">Abbrechen</a>
  {/if}
</AuthCard>

<style>
  .voll {
    width: 100%;
    justify-content: center;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .abbrechen {
    align-self: flex-start;
    min-height: var(--size-touch);
    display: inline-flex;
    align-items: center;
    color: var(--accent);
  }
</style>
