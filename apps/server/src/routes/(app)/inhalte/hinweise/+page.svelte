<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  $effect(() => {
    const m = page.url.searchParams.get('gespeichert');
    if (m === 'neu') toast.show('Hinweis angelegt.');
    if (m === 'geaendert') toast.show('Hinweis gespeichert.');
  });
  const datum = (iso: string) => {
    const [j, m, t] = iso.split('-').map(Number);
    return `${t}.${m}.${j === Number(data.heute.slice(0, 4)) ? '' : j}`;
  };
  const leer = $derived(data.playlists.length === 0);
</script>

<svelte:head>
  <title>Hinweise – Infobildschirme</title>
</svelte:head>

{#if !data.nurSchmal}
  <Pfad teile={[{ text: 'Inhalte', href: '/inhalte' }, { text: 'Hinweise' }]} />
{/if}
<div class="mit-hilfe">
  <h1>Hinweise</h1>
  <Hilfe thema="hinweise.schreiben" name="Hinweise" />
</div>
<p class="einleitung">
  Kurze Hinweise erscheinen zwischen den anderen Folien der Playlist. Nach dem Tag „Gilt bis“
  verschwinden sie von selbst.
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if leer}
  <div class="sg-notice sg-notice--info">
    <span>
      Noch keine Playlist ist für Hinweise freigegeben. Die Redaktion gibt eine Playlist auf ihrer
      Seite unter „Einstellungen“ frei.
    </span>
  </div>
{/if}

{#each data.playlists as p (p.id)}
  <section class="karte abstand" aria-labelledby={`pl-${p.id}`}>
    <div class="kopfzeile">
      <h2 id={`pl-${p.id}`}>
        {p.name}
        <small class="sg-meta">{p.bereich} · {p.kuerzel}</small>
      </h2>
      <div class="sg-titel-knoepfe">
        <a class="sg-btn sg-btn--primary" href={`/inhalte/hinweise/neu?playlist=${p.id}`}>
          <Icon fuer="Hinweis anlegen" />Hinweis anlegen
        </a>
      </div>
    </div>
    {#if p.hinweise.length === 0}
      <p class="sg-meta">Noch keine Hinweise in dieser Playlist.</p>
    {:else}
      <ul class="liste">
        {#each p.hinweise as h (h.id)}
          {@const vorbei = h.bis < data.heute}
          <li>
            <span class="inhalt">
              <a class="sg-link--objekt" href={`/inhalte/hinweise/${h.id}`}>
                <strong>{h.titel}</strong>
              </a>
              <span class="sg-meta block">
                {h.symbol ? `${data.symbole[h.symbol]} · ` : ''}{h.text ?? 'ohne Text'}
              </span>
            </span>
            <span class={`sg-chip ${vorbei ? 'sg-chip--off' : 'sg-chip--ok'}`}>
              {vorbei ? `abgelaufen ${datum(h.bis)}` : `gilt bis ${datum(h.bis)}`}
            </span>
            <Bestaetigen
              knopf="Löschen"
              symbol={`Hinweis „${h.titel}“ löschen`}
              titel="Hinweis löschen?"
              text={`„${h.titel}“ wird aus „${p.name}“ entfernt.`}
              bestaetigen="Löschen"
              action="?/loeschen"
            >
              <input type="hidden" name="id" value={h.id} />
            </Bestaetigen>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/each}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .kopfzeile h2 {
    margin: 0;
  }
  .liste {
    list-style: none;
    margin: var(--space-3) 0 0;
    padding: 0;
  }
  .liste li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  .liste li:last-child {
    border-bottom: 0;
  }
  .inhalt {
    flex: 1;
    min-width: 0;
  }
  .block {
    display: block;
    overflow-wrap: anywhere;
  }
</style>
