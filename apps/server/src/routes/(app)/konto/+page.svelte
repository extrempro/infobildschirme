<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import { startRegistration } from '@simplewebauthn/browser';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  let passkeyName = $state('');
  let passkeyFehler = $state<string | null>(null);
  let laeuft = $state(false);
  const totpEinrichten = $derived(form && 'totpEinrichten' in form ? form.totpEinrichten : null);

  async function post(body: unknown) {
    const res = await fetch('/konto/passkey', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  async function passkeyHinzufuegen() {
    passkeyFehler = null;
    laeuft = true;
    try {
      const opt = await post({ schritt: 'optionen' });
      if (!opt.ok) {
        passkeyFehler = 'Das hat nicht geklappt. Versuche es noch einmal.';
        return;
      }
      const antwort = await startRegistration({ optionsJSON: opt.data });
      const res = await post({ schritt: 'pruefen', antwort, name: passkeyName });
      if (res.ok) {
        passkeyName = '';
        toast.show('Passkey hinzugefügt.');
        await invalidateAll();
        return;
      }
      passkeyFehler = res.data.fehler ?? 'Der Passkey konnte nicht eingerichtet werden.';
    } catch {
      passkeyFehler = 'Der Passkey wurde nicht eingerichtet.';
    } finally {
      laeuft = false;
    }
  }
</script>

<svelte:head>
  <title>Konto und Sicherheit – Infobildschirme</title>
</svelte:head>

<h1>Konto und Sicherheit</h1>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="konto-titel">
  <h2 id="konto-titel">Konto</h2>
  <dl class="daten">
    <dt>Name</dt>
    <dd>{data.konto.anzeigename}</dd>
    {#if data.konto.email}<dt>E-Mail</dt>
      <dd>{data.konto.email}</dd>{/if}
    <dt>Art</dt>
    <dd>{data.konto.art === 'sso' ? 'Firmenkonto (SSO)' : 'Lokales Konto'}</dd>
    <dt>Rollen</dt>
    <dd>{data.rollen.join(', ')}</dd>
  </dl>
</section>

{#if data.konto.art === 'sso'}
  <section class="karte" aria-labelledby="faktor-titel">
    <h2 id="faktor-titel">Zweiter Faktor</h2>
    <p class="sg-meta">
      Passwort und zweiten Faktor deines Firmenkontos verwaltest du beim Identity Provider.
    </p>
  </section>
{:else}
  <section class="karte" aria-labelledby="passkey-titel">
    <h2 id="passkey-titel">Passkeys</h2>
    {#if data.passkeys.length}
      <ul class="liste">
        {#each data.passkeys as p (p.id)}
          <li>
            <span>
              <strong>{p.name}</strong>
              <span class="sg-meta block">
                Eingerichtet {datumZeit(p.erstelltAm)} · zuletzt benutzt {datumZeit(p.zuletzt)}
              </span>
            </span>
            <form method="POST" action="?/entfernen" use:enhance>
              <input type="hidden" name="art" value="passkey" />
              <input type="hidden" name="id" value={p.id} />
              <button class="sg-btn sg-btn--ghost" aria-label={`Passkey entfernen: ${p.name}`}>
                <Icon fuer="Entfernen" />Entfernen
              </button>
            </form>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="sg-meta">Noch kein Passkey.</p>
    {/if}
    <div class="formular-zeile">
      <div class="sg-field">
        <label class="sg-field__label" for="passkey-name">Name für den neuen Passkey</label>
        <input
          class="sg-field__input"
          id="passkey-name"
          bind:value={passkeyName}
          maxlength="80"
          placeholder="z. B. Laptop"
        />
      </div>
      <button
        type="button"
        class="sg-btn sg-btn--primary"
        onclick={passkeyHinzufuegen}
        disabled={laeuft}
      >
        <Icon fuer="Passkey hinzufügen" />Passkey hinzufügen
      </button>
    </div>
    {#if passkeyFehler}
      <div class="sg-notice sg-notice--error oben" role="alert"><span>{passkeyFehler}</span></div>
    {/if}
  </section>

  <section class="karte" aria-labelledby="totp-titel">
    <h2 id="totp-titel">Authenticator-App</h2>
    {#if data.totp}
      <div class="zeile">
        <span>Eingerichtet</span>
        <form method="POST" action="?/entfernen" use:enhance>
          <input type="hidden" name="art" value="totp" />
          <button class="sg-btn sg-btn--ghost" aria-label="Authenticator-App entfernen">
            <Icon fuer="Entfernen" />Entfernen
          </button>
        </form>
      </div>
    {:else if totpEinrichten}
      <p class="sg-meta">Scanne den Code mit deiner App und gib den angezeigten Code ein.</p>
      <img
        class="qr"
        src={totpEinrichten.qr}
        width="180"
        height="180"
        alt="QR-Code für die Authenticator-App"
      />
      <p class="sg-meta">
        Ohne Kamera: Schlüssel eintippen <code class="schluessel">{totpEinrichten.geheimnis}</code>
      </p>
      <form method="POST" action="?/totpBestaetigen" class="formular-zeile" use:enhance>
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
          />
        </div>
        <button class="sg-btn sg-btn--primary"><Icon fuer="Einrichten" /> Einrichten</button>
      </form>
    {:else}
      <form method="POST" action="?/totpStarten" use:enhance>
        <button class="sg-btn sg-btn--secondary">
          <Icon fuer="Authenticator-App einrichten" /> Authenticator-App einrichten
        </button>
      </form>
    {/if}
  </section>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .oben {
    margin-top: var(--space-3);
  }
  .daten {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  .daten dt {
    color: var(--ink-muted);
    font-weight: 600;
  }
  .daten dd {
    margin: 0;
  }
  .liste {
    list-style: none;
    margin: 0 0 var(--space-4);
    padding: 0;
  }
  .liste li,
  .zeile {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: var(--size-touch);
    border-bottom: 1px solid var(--line);
    padding: var(--space-2) 0;
  }
  .qr {
    display: block;
    margin: var(--space-3) 0;
  }
  .schluessel {
    font-family: var(--font-mono);
    word-break: break-all;
    color: var(--ink);
  }
  @media (max-width: 640px) {
    .daten {
      grid-template-columns: 1fr;
      gap: 0;
    }
    .daten dd {
      margin-bottom: var(--space-2);
    }
  }
</style>
