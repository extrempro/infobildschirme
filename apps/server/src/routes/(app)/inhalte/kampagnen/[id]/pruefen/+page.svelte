<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Assistent from '#lib/components/Assistent.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const z = $derived(data.zusammenfassung);
  const k = $derived(data.kampagne);
  const tag = (d: string) => datum(`${d}T12:00:00Z`);
  const offen = $derived(data.hinweise.filter((h) => h.schwere === 'fehler'));
  const SCHWERE = {
    fehler: ['sg-notice--error', 'Fehlt'],
    warnung: ['sg-notice--warn', 'Achtung'],
    info: ['sg-notice--info', 'Hinweis'],
  } as const;
  const SCHRITT: Record<string, string> = {
    grunddaten: '',
    material: '/material',
    einblendung: '/einblendung',
    verteilung: '/verteilung',
  };
  const STATUS = { entwurf: 'Entwurf', veroeffentlicht: 'Veröffentlicht', beendet: 'Beendet' };
</script>

<svelte:head>
  <title>Prüfen – {k.titel} – Kampagnen – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Kampagnen', href: '/inhalte/kampagnen' },
    { text: k.titel },
  ]}
/>
<div class="mit-hilfe">
  <h1>Kampagne: {k.titel}</h1>
  <Hilfe thema="kampagnen.uebersicht" name="Prüfung der Kampagne" />
</div>
<p class="sg-meta">{k.kuerzel} · {STATUS[k.status]}</p>
{#if k.status !== 'beendet'}
  <Assistent schritt={5} schritte={kampagnenSchritte(k.id)} />
{/if}

{#if fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="zusammenfassung-titel">
  <h2 id="zusammenfassung-titel">Zusammenfassung</h2>
  <dl>
    <dt>Zeitraum</dt>
    <dd>
      {tag(z.start)} – {z.bis ? tag(z.bis) : 'offen'}
      {#if !z.ende}<span class="sg-meta block">bis zur letzten Vorstellung</span>{/if}
    </dd>
    <dt>Querformat</dt>
    <dd>{z.quer ?? 'fehlt'}</dd>
    <dt>Hochformat</dt>
    <dd>
      {z.hochformat}{#if z.hoch}: {z.hoch}{/if}
    </dd>
    <dt>Rechte bis</dt>
    <dd>{z.rechte ? tag(z.rechte) : 'fehlt'}</dd>
    <dt>Einblendung</dt>
    <dd>
      {z.einblendung}{#if z.kartenstatus}<span class="sg-meta block">
          wechselt nach Kartenstatus
        </span>{/if}
    </dd>
    <dt>Gruppen</dt>
    <dd>{z.gruppen.length ? z.gruppen.join(', ') : 'keine'}</dd>
    <dt>Häufigkeit</dt>
    <dd>jede {z.haeufigkeit}. Folie, {z.tageszeit}</dd>
  </dl>
</section>

<section class="karte" aria-labelledby="hinweise-titel">
  <h2 id="hinweise-titel">Hinweise</h2>
  {#if data.hinweise.length === 0}
    <p>Alles vollständig.</p>
  {:else}
    <ul class="hinweise">
      {#each data.hinweise as h, i (i)}
        <li class={`sg-notice ${SCHWERE[h.schwere][0]}`}>
          <span>
            <strong>{SCHWERE[h.schwere][1]}:</strong>
            {h.text}
            {#if h.schritt !== null && k.status !== 'beendet'}
              <a class="sg-link--mehr" href={`/inhalte/kampagnen/${k.id}${SCHRITT[h.schritt]}`}>
                Ändern
              </a>
            {/if}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if k.status !== 'beendet'}
  <section class="karte" aria-labelledby="veroeffentlichen-titel">
    <h2 id="veroeffentlichen-titel">
      {k.status === 'entwurf' ? 'Veröffentlichen' : 'Verteilung'}
    </h2>
    {#if k.status === 'veroeffentlicht' && data.aktiv_ab}
      <p>Verteilt ab {datumZeit(data.aktiv_ab)}. Änderungen gelten mit dem nächsten Manifest.</p>
    {/if}
    {#if offen.length > 0}
      <p>
        {offen.length === 1 ? 'Eine Angabe fehlt' : `${offen.length} Angaben fehlen`} – ergänze sie, dann
        kannst du veröffentlichen.
      </p>
    {:else}
      <form method="POST" action="?/veroeffentlichen" use:enhance class="formular">
        <fieldset class="gruppe">
          <legend class="sg-field__label">Verteilen</legend>
          <label class="haken">
            <input
              type="radio"
              name="verteilung"
              value="sofort"
              checked={data.verteilung === 'sofort'}
            />
            Sofort
          </label>
          <label class="haken">
            <input
              type="radio"
              name="verteilung"
              value="nacht"
              checked={data.verteilung === 'nacht'}
            />
            In der nächsten Nacht (ab 1 Uhr, schont das Netz bei großen Videos)
          </label>
        </fieldset>
        <div>
          <button class="sg-btn sg-btn--primary">
            <Icon
              fuer={k.status === 'entwurf' ? 'Veröffentlichen' : 'Verteilung speichern'}
            />{k.status === 'entwurf' ? 'Veröffentlichen' : 'Verteilung speichern'}
          </button>
        </div>
      </form>
    {/if}
    <div class="gefahr">
      {#if k.status === 'entwurf'}
        <Bestaetigen
          knopf="Entwurf löschen"
          titel="Entwurf löschen?"
          text="Der Entwurf wird gelöscht. Die Medien bleiben."
          bestaetigen="Löschen"
          action="?/loeschen"
        />
      {:else}
        <Bestaetigen
          knopf="Kampagne beenden"
          titel="Kampagne beenden?"
          text="Die Bildschirme zeigen sie mit dem nächsten Manifest nicht mehr. Das lässt sich nicht rückgängig machen."
          bestaetigen="Beenden"
          action="?/beenden"
        />
      {/if}
    </div>
  </section>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  section.karte {
    margin-bottom: var(--space-4);
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .hinweise {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .gruppe {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .gefahr {
    margin-top: var(--space-4);
  }
  @media (max-width: 600px) {
    dl {
      grid-template-columns: 1fr;
    }
  }
</style>
