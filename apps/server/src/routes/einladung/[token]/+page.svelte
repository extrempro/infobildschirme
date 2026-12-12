<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import AuthCard from '#lib/components/AuthCard.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const feld = $derived(form && 'feld' in form ? form.feld : null);
</script>

<svelte:head>
  <title>Zugang einrichten – Infobildschirme</title>
</svelte:head>

{#if !data.gueltig}
  <AuthCard title="Link nicht gültig">
    <div class="sg-notice sg-notice--warn" role="status">
      <span>
        Der Link ist abgelaufen, wurde schon benutzt oder widerrufen. Bitte die IT um einen neuen
        Link.
      </span>
    </div>
  </AuthCard>
{:else}
  <AuthCard title={data.zuruecksetzen ? 'Zugang neu einrichten' : 'Zugang einrichten'}>
    <p>
      Hallo {data.anzeigename}, lege ein Passwort fest. Danach richtest du einen zweiten Faktor ein.
    </p>
    <p class="sg-meta">Anmeldename: <strong>{data.email}</strong></p>

    <form method="POST" class="formular" use:enhance>
      {#if form?.fehler && !feld}
        <div class="sg-notice sg-notice--error" role="alert"><span>{form.fehler}</span></div>
      {/if}
      <!-- Hidden username for password managers (WCAG 3.3.8, autocomplete). -->
      <input
        type="email"
        name="benutzername"
        autocomplete="username"
        value={data.email}
        hidden
        readonly
      />
      <div class="sg-field" class:sg-field--error={feld === 'passwort'}>
        <label class="sg-field__label" for="passwort">Neues Passwort</label>
        <input
          class="sg-field__input"
          id="passwort"
          name="passwort"
          type="password"
          autocomplete="new-password"
          minlength="12"
          maxlength="128"
          required
          aria-invalid={feld === 'passwort' ? 'true' : undefined}
          aria-describedby="passwort-hilfe"
        />
        <span class="sg-field__hint" id="passwort-hilfe">
          {feld === 'passwort'
            ? form?.fehler
            : 'Mindestens 12 Zeichen. Ein Satz aus mehreren Wörtern ist gut zu merken.'}
        </span>
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'wiederholung'}>
        <label class="sg-field__label" for="wiederholung">Passwort wiederholen</label>
        <input
          class="sg-field__input"
          id="wiederholung"
          name="wiederholung"
          type="password"
          autocomplete="new-password"
          required
          aria-invalid={feld === 'wiederholung' ? 'true' : undefined}
          aria-describedby={feld === 'wiederholung' ? 'wiederholung-fehler' : undefined}
        />
        {#if feld === 'wiederholung'}
          <span class="sg-field__hint" id="wiederholung-fehler">{form?.fehler}</span>
        {/if}
      </div>
      <button class="sg-btn sg-btn--primary voll"><Icon fuer="Weiter" /> Weiter</button>
    </form>
  </AuthCard>
{/if}

<style>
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
