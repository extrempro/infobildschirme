<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { enhance } from '$app/forms';
  import Formular from '../Formular.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const werte = $derived(
    form?.werte ?? { name: 'Zabbix', adresse: '', geheimnis: '', aktiv: true, bereich: '' },
  );
  const feld = $derived(form?.feld ?? null);
  const fehler = $derived(form?.fehler ?? null);
</script>

<svelte:head>
  <title>Neue Datenquelle – Verwaltung – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Datenquellen', href: '/verwaltung/datenquellen' },
    { text: 'Neue Datenquelle' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Neue Datenquelle</h1>
  <Hilfe thema="verwaltung.datenquellen" name="Neue Datenquelle" />
</div>

<section class="karte" aria-labelledby="angaben-titel">
  <h2 id="angaben-titel">Zabbix</h2>
  <p class="sg-meta">
    Monitoring über die API von Zabbix. Lege dort einen Benutzer nur mit Leserecht und eine Rolle
    mit API-Zugriff an und erzeuge für ihn ein API-Token.
  </p>
  <form method="POST" class="formular" use:enhance novalidate>
    <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select
        class="sg-field__input"
        id="bereich"
        name="bereich"
        required
        value={werte.bereich}
        aria-invalid={feld === 'bereich' ? 'true' : undefined}
        aria-describedby={feld === 'bereich' ? 'fehler-bereich' : 'hilfe-bereich'}
      >
        <option value="" disabled>Bitte wählen</option>
        {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
      {#if feld === 'bereich'}<span class="sg-field__hint" id="fehler-bereich">{fehler}</span>
      {:else}<span class="sg-field__hint" id="hilfe-bereich">
          Die Daten erscheinen nur auf Bildschirmen dieses Bereichs.
        </span>{/if}
    </div>
    <Formular {werte} {feld} {fehler} />
    <div class="knoepfe">
      <button class="sg-btn sg-btn--primary"><Icon fuer="Anlegen" />Anlegen</button>
      <a class="sg-btn sg-btn--secondary" href="/verwaltung/datenquellen" data-verwerfen>
        <Icon fuer="Abbrechen" />Abbrechen
      </a>
    </div>
  </form>
</section>

<style>
  .karte {
    max-width: 44rem;
  }
  .karte h2 {
    margin-top: 0;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
