<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { startRegistration } from '@simplewebauthn/browser';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  let passkeyFehler = $state<string | null>(null);
  let laeuft = $state(false);

  async function post(body: unknown) {
    const res = await fetch('/anmelden/einrichten/passkey', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  async function passkeyEinrichten() {
    passkeyFehler = null;
    laeuft = true;
    try {
      const opt = await post({ schritt: 'optionen' });
      if (!opt.ok) {
        passkeyFehler = opt.data.fehler ?? 'Das hat nicht geklappt.';
        return;
      }
      const antwort = await startRegistration({ optionsJSON: opt.data });
      const res = await post({ schritt: 'pruefen', antwort });
      if (res.ok) {
        await goto(res.data.weiter ?? '/', { invalidateAll: true });
        return;
      }
      passkeyFehler = res.data.fehler ?? 'Der Passkey konnte nicht eingerichtet werden.';
    } catch {
      passkeyFehler =
        'Der Passkey wurde nicht eingerichtet. Versuche es noch einmal oder nimm die Authenticator-App.';
    } finally {
      laeuft = false;
    }
  }
</script>

<svelte:head>
  <title>Zweiten Faktor einrichten – Infobildschirme</title>
</svelte:head>

{#if !data.gueltig}
  <AuthCard title="Einrichtung abgelaufen">
    <div class="sg-notice sg-notice--warn" role="status">
      <span>Die Einrichtung hat zu lange gedauert. Öffne den Link aus der Einladung erneut.</span>
    </div>
  </AuthCard>
{:else}
  <AuthCard title="Zweiten Faktor einrichten">
    <p>Wähle, wie du deine Anmeldung künftig bestätigst. Du kannst später weitere hinzufügen.</p>

    <section class="block" aria-labelledby="passkey-titel">
      <h2 id="passkey-titel">Passkey</h2>
      <p class="sg-meta">
        Mit Fingerabdruck, Gesichtserkennung, PIN des Geräts oder einem Sicherheitsschlüssel.
      </p>
      <button
        type="button"
        class="sg-btn sg-btn--primary voll"
        onclick={passkeyEinrichten}
        disabled={laeuft}
      >
        <Icon fuer="Passkey einrichten" />Passkey einrichten
      </button>
      {#if passkeyFehler}
        <div class="sg-notice sg-notice--error" role="alert"><span>{passkeyFehler}</span></div>
      {/if}
    </section>

    <div class="sg-login__sep">oder</div>

    <section class="block" aria-labelledby="totp-titel">
      <h2 id="totp-titel">Authenticator-App</h2>
      <p class="sg-meta">
        Scanne den Code mit einer Authenticator-App und gib den angezeigten Code ein.
      </p>
      <img
        class="qr"
        src={data.totp.qr}
        width="180"
        height="180"
        alt="QR-Code für die Authenticator-App"
      />
      <p class="sg-meta">
        Ohne Kamera: Schlüssel eintippen <code class="schluessel">{data.totp.geheimnis}</code>
      </p>
      <form method="POST" action="?/totp" class="formular" use:enhance>
        {#if form?.fehler}
          <div class="sg-notice sg-notice--error" role="alert" id="code-fehler">
            <span>{form.fehler}</span>
          </div>
        {/if}
        <div class="sg-field">
          <label class="sg-field__label" for="code">Code aus der App</label>
          <input
            class="sg-field__input"
            id="code"
            name="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="7"
            required
            aria-invalid={form?.fehler ? 'true' : undefined}
            aria-describedby={form?.fehler ? 'code-fehler' : undefined}
          />
        </div>
        <button class="sg-btn sg-btn--dark voll">
          <Icon fuer="Einrichten und anmelden" /> Einrichten und anmelden
        </button>
      </form>
    </section>
  </AuthCard>
{/if}

<style>
  .block {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  h2 {
    margin: 0;
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  .qr {
    align-self: center;
    background: var(--surface-card);
  }
  .schluessel {
    font-family: var(--font-mono);
    word-break: break-all;
    color: var(--ink);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .voll {
    width: 100%;
    justify-content: center;
  }
</style>
