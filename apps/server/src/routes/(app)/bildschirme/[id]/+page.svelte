<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { MONTAGEN, MONTAGE_WERTE } from '#lib/montage.ts';
  import { enhance } from '$app/forms';
  import { behalten } from '#lib/behalten.ts';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import TageWahl from '#lib/components/TageWahl.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { BEFEHL_TEXT } from '#lib/befehle.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { tick } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const mnForm = $derived(
    form && 'form' in form && form.form === 'mitnutzung' && 'werte' in form && form.werte
      ? { ...form, werte: form.werte }
      : null,
  );
  const mnFeld = $derived(mnForm && 'feld' in mnForm ? mnForm.feld : null);
  let mnOffen = $state(false);
  $effect(() => {
    if (mnForm) mnOffen = true;
  });
  const b = $derived(data.bildschirm);

  // Rename (IT): area under the title, like the group page.
  const nameFehler = $derived(
    form && 'feld' in form && form.feld === 'name' && 'fehler' in form ? form.fehler : null,
  );
  // svelte-ignore state_referenced_locally
  let umbenennenOffen = $state(!!nameFehler);
  // svelte-ignore state_referenced_locally
  let neuerName = $state(data.bildschirm.name);
  $effect(() => {
    if (form && 'umbenannt' in form && form.umbenannt) umbenennenOffen = false;
  });
  async function umbenennenAuf() {
    umbenennenOffen = !umbenennenOffen;
    if (umbenennenOffen) {
      neuerName = b.name;
      await tick();
      document.getElementById('bildschirm-name')?.focus();
    }
  }

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  $effect(() => {
    if (page.url.searchParams.has('gekoppelt')) toast.show('Bildschirm gekoppelt.');
  });

  // While a command waits for its result, refresh briefly (at most 20 s).
  const wartet = $derived(
    data.befehle.some((x) => x.status === 'offen' || x.status === 'gesendet'),
  );
  $effect(() => {
    if (!wartet) return;
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      if (n > 10) clearInterval(t);
      void invalidateAll();
    }, 2000);
    return () => clearInterval(t);
  });

  const tauschFehler = $derived(
    form && 'feld' in form && form.feld === 'tausch' && 'fehler' in form ? form.fehler : null,
  );
  const STAND_TEXT = {
    erneuerung: 'Automatische Erneuerung läuft (das Gerät erneuert selbst).',
    knapp: 'Achtung: Zertifikat läuft bald ab und ist noch nicht erneuert.',
    abgelaufen: 'Zertifikat abgelaufen: Das Gerät muss neu gekoppelt werden.',
  } as const;

  const ERGEBNIS_TEXT = {
    offen: 'Wartet',
    gesendet: 'Gesendet',
    ok: 'Ausgeführt',
    fehler: 'Fehler',
    nicht_zugestellt: 'Nicht zugestellt',
  } as const;
</script>

<svelte:head>
  <title>{b.name} – Bildschirme – Infobildschirme</title>
</svelte:head>

<Pfad teile={[{ text: 'Bildschirme', href: '/bildschirme' }, { text: b.name }]} />
<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>{b.name}</h1>
    <Hilfe thema="bildschirme.einstellungen" name="Bildschirm" />
  </div>
  <StatusChip status={b.status} text={b.statusText} />
  <div class="sg-titel-knoepfe">
    {#if data.darfUmbenennen}
      <button
        type="button"
        class="sg-btn sg-btn--secondary"
        aria-expanded={umbenennenOffen}
        aria-controls="umbenennen"
        onclick={umbenennenAuf}
      >
        <Icon fuer="Bearbeiten" />Umbenennen
      </button>
    {/if}
    <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${b.id}/gross`}>
      <Icon name="maximize" />Großansicht öffnen
    </a>
    {#if data.darfBedienung}
      <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${b.id}/bedienung`}>
        <Icon fuer="Bedienung öffnen" />Bedienung öffnen
      </a>
    {/if}
    {#if data.darfDiagnose}
      <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${b.id}/diagnose`}>
        <Icon name="activity" />Diagnose öffnen
      </a>
    {/if}
  </div>
</div>
<p class="einleitung">{b.kuerzel} · {b.gruppe ?? 'ohne Gruppe'} · {b.standort}</p>

{#if data.darfUmbenennen}
  <section
    class="karte abstand"
    id="umbenennen"
    aria-labelledby="umbenennen-titel"
    hidden={!umbenennenOffen}
  >
    <h2 id="umbenennen-titel">Umbenennen</h2>
    <form method="POST" action="?/umbenennen" class="umbenennen" use:enhance={behalten} novalidate>
      <div class="sg-field" class:sg-field--error={!!nameFehler}>
        <label class="sg-field__label" for="bildschirm-name">Name</label>
        <input
          class="sg-field__input"
          id="bildschirm-name"
          name="name"
          required
          maxlength={data.nameMax}
          bind:value={neuerName}
          aria-invalid={nameFehler ? 'true' : undefined}
          aria-describedby={nameFehler ? 'name-fehler' : 'name-hinweis'}
        />
        {#if nameFehler}<span class="sg-field__hint" id="name-fehler">{nameFehler}</span>
        {:else}<span class="sg-field__hint" id="name-hinweis">
            Das Kürzel {b.kuerzel} bleibt. Höchstens {data.nameMax} Zeichen.
          </span>{/if}
      </div>
      <div class="knoepfe-zeile">
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
        <button
          type="button"
          class="sg-btn sg-btn--ghost"
          onclick={() => {
            neuerName = b.name;
            umbenennenOffen = false;
          }}
        >
          <Icon fuer="Abbrechen" />Abbrechen
        </button>
      </div>
    </form>
  </section>
{/if}

{#if form && 'fehler' in form && form.fehler && !('feld' in form && (form.feld === 'tausch' || form.feld === 'name'))}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}
{#if b.gruende.length}
  <div class="sg-notice sg-notice--warn abstand">
    <span><strong>Warnung:</strong> {b.gruende.join(', ')}</span>
  </div>
{/if}
{#if b.gesperrt}
  <div class="sg-notice sg-notice--error abstand">
    <span>
      Das Gerät dieses Bildschirms ist gesperrt. Ein neues Gerät kommt über „Gerät tauschen“ dazu.
    </span>
  </div>
{/if}

<div class="raster">
  <section class="karte" aria-labelledby="fakten-titel">
    <h2 id="fakten-titel">Fakten</h2>
    <dl class="daten">
      <dt>Geräteart</dt>
      <dd>{b.geraeteart}</dd>
      <dt>Montage</dt>
      <dd>{MONTAGEN[b.montage].text}</dd>
      <dt>Auflösung</dt>
      <dd>{b.aufloesung}</dd>
      <dt>Letzte Meldung</dt>
      <dd>{datumZeit(b.letzteMeldung)}</dd>
      <dt>Temperatur</dt>
      <dd>{b.temperatur !== null ? `${Math.round(b.temperatur)} °C` : '–'}</dd>
      <dt>Speicher belegt</dt>
      <dd>{b.speicher !== null ? `${Math.round(b.speicher)} %` : '–'}</dd>
      <dt>Signal</dt>
      <dd>{b.signal !== null ? `${b.signal} dBm` : '–'}</dd>
      <dt>Player-Version</dt>
      <dd>{b.version ?? '–'}</dd>
    </dl>
  </section>

  <section class="karte" aria-labelledby="geraet-titel">
    <h2 id="geraet-titel">Gerät und Zertifikat</h2>
    {#if b.geraet}
      <dl class="daten">
        <dt>Gültig bis</dt>
        <dd>{datum(b.geraet.gueltigBis)}</dd>
        <dt>Erneuerung ab</dt>
        <dd>{datum(b.geraet.erneuerungAb)}</dd>
        <dt>Gerätekennung</dt>
        <dd><code>{b.geraet.kennung}</code></dd>
        <dt>Gekoppelt am</dt>
        <dd>{datumZeit(b.geraet.gekoppeltAm)}</dd>
        <dt>Zuletzt erneuert</dt>
        <dd>{b.geraet.erneuertAm ? datumZeit(b.geraet.erneuertAm) : 'noch nicht'}</dd>
      </dl>
      {#if b.geraet.stand && b.geraet.stand !== 'ok'}
        <p class="sg-meta">
          <strong>{STAND_TEXT[b.geraet.stand]}</strong>
        </p>
      {/if}
    {:else}
      <p class="sg-meta">Kein aktives Gerät.</p>
    {/if}
    {#if data.darfSperren}
      <div class="oben">
        <Bestaetigen
          knopf="Gerät sperren"
          titel="Gerät sperren?"
          text={`Das Zertifikat von ${b.name} wird widerrufen. Das Gerät wird sofort getrennt und kann sich nicht mehr verbinden.`}
          bestaetigen="Sperren"
          action="?/sperren"
        />
      </div>
    {/if}
  </section>

  {#if data.darfGeraet}
    <section class="karte" aria-labelledby="koppeln-titel">
      <h2 id="koppeln-titel">Neu koppeln und Gerät tauschen</h2>
      {#if !data.frisch}
        <div class="sg-notice sg-notice--info">
          <span>
            Neu koppeln und Gerät tauschen brauchen eine frische Anmeldung (höchstens 15 Minuten
            alt).
          </span>
        </div>
        <form method="POST" action="/abmelden" class="oben">
          <input type="hidden" name="weiter" value={`/bildschirme/${b.id}`} />
          <button class="sg-btn sg-btn--secondary">
            <Icon fuer="Neu anmelden" /> Neu anmelden
          </button>
        </form>
      {:else}
        {#if data.wartend}
          <div class="sg-notice sg-notice--warn" data-testid="kopplung-noetig">
            <span>
              <strong>Kopplung nötig:</strong> Das Gerät dieses Bildschirms fragt neu an –
              <strong>gleiche Hardware wie bisher</strong> (Kennung
              <code>{data.wartend.kennung}</code>), seit {datumZeit(data.wartend.seit)}{data.wartend
                .netz
                ? `, aus ${data.wartend.netz}`
                : ''}.
            </span>
          </div>
          <div class="oben">
            <Bestaetigen
              knopf="Neu koppeln"
              titel={`${b.name} neu koppeln?`}
              text="Das Gerät bekommt ein neues Zertifikat. Name, Gruppe und Verlauf bleiben erhalten; das bisherige Zertifikat wird ungültig."
              bestaetigen="Neu koppeln"
              action="?/neu_koppeln"
            >
              <input type="hidden" name="kopplung" value={data.wartend.id} />
            </Bestaetigen>
          </div>
        {:else}
          <p class="sg-meta">
            Neu koppeln erscheint hier, wenn das bisherige Gerät aus der Ferne neu anfragt (z. B.
            nach abgelaufenem Zertifikat).
          </p>
        {/if}
        <form method="POST" action="?/tauschen" use:enhance class="tausch">
          <div class="sg-field" class:sg-field--error={tauschFehler}>
            <label class="sg-field__label" for="tausch-code">Code vom neuen Gerät</label>
            <input
              class="sg-field__input schmal"
              id="tausch-code"
              name="code"
              autocomplete="off"
              maxlength="9"
              value={form && 'code' in form ? form.code : ''}
              aria-invalid={tauschFehler ? 'true' : undefined}
              aria-describedby={tauschFehler ? 'tausch-fehler' : 'tausch-hinweis'}
            />
            {#if tauschFehler}
              <span class="sg-field__hint" id="tausch-fehler" role="alert">{tauschFehler}</span>
            {:else}
              <span class="sg-field__hint" id="tausch-hinweis">
                Für ein anderes Gerät (neuer Mini-PC): Das bisherige wird gesperrt, das neue
                übernimmt alle Einstellungen.
              </span>
            {/if}
          </div>
          <div>
            <button class="sg-btn sg-btn--secondary">
              <Icon fuer="Gerät tauschen" /> Gerät tauschen
            </button>
          </div>
        </form>
      {/if}
    </section>
  {/if}

  {#if data.gruppen.length > 0}
    <section class="karte" aria-labelledby="gruppe-titel">
      <h2 id="gruppe-titel">Gruppe</h2>
      <form method="POST" action="?/gruppe" use:enhance={behalten}>
        <div class="sg-field">
          <label class="sg-field__label" for="gruppe">Gruppe des Bildschirms</label>
          <select
            class="sg-field__input"
            id="gruppe"
            name="gruppe"
            aria-describedby="gruppe-hinweis"
          >
            {#each data.gruppen as g (g.id)}
              <option value={g.id} selected={g.id === b.gruppeId}>{g.name}</option>
            {/each}
          </select>
          <span class="sg-field__hint" id="gruppe-hinweis">
            Die Gruppe bestimmt, welche Zeitpläne der Bildschirm zeigt.
          </span>
        </div>
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" /> Speichern</button>
      </form>
    </section>
  {/if}

  {#if data.anzeige}
    <section class="karte" aria-labelledby="anzeige-titel">
      <h2 id="anzeige-titel">Anzeige</h2>
      <form method="POST" action="?/anzeige" use:enhance={behalten}>
        <div class="sg-field">
          <label class="sg-field__label" for="anzeige">Was zeigt der Bildschirm?</label>
          <select
            class="sg-field__input"
            id="anzeige"
            name="anzeige"
            aria-describedby="anzeige-hinweis"
          >
            <option value="zeitplan" selected={!data.anzeige.aktuell}>Zeitpläne der Gruppe</option>
            {#each data.anzeige.wegweiser as w (w.id)}
              <option value={w.id} selected={w.id === data.anzeige.aktuell}>
                Wegweiser „{w.name}“
              </option>
            {/each}
          </select>
          <span class="sg-field__hint" id="anzeige-hinweis">
            Ein Wegweiser läuft dauerhaft statt der Playlists. Notfall und Abschaltzeit gelten
            weiter.{#if data.anzeige.wegweiser.length === 0}
              Wegweiser legt die Redaktion unter Inhalte › Wegweiser an.{/if}
          </span>
        </div>
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" /> Speichern</button>
      </form>
    </section>
  {/if}

  {#if data.mitnutzung}
    <section class="karte" aria-labelledby="mitnutzung-titel">
      <h2 id="mitnutzung-titel">Mitnutzung durch andere Bereiche</h2>
      <p class="sg-meta">
        Der Bildschirm gehört zum Bereich seiner Gruppe; der bestimmt Rechte, Abschaltzeit und
        Notfall. Andere Bereiche dürfen hier zusätzlich eine Playlist zeigen – zwischen den Folien
        des Bildschirms.
      </p>
      {#if data.mitnutzung.liste.length > 0}
        <div class="tabelle-rahmen">
          <table>
            <caption class="vh">Bereiche, die den Bildschirm mitnutzen</caption>
            <thead>
              <tr>
                <th scope="col">Bereich</th>
                <th scope="col">Wann</th>
                <th scope="col">Anteil</th>
                <th scope="col"><span class="vh">Aktion</span></th>
              </tr>
            </thead>
            <tbody>
              {#each data.mitnutzung.liste as m (m.id)}
                <tr>
                  <th scope="row">
                    {m.bereich}
                    <span class="sg-meta block">Playlist „{m.playlist}“</span>
                  </th>
                  <td data-label="Wann">{m.wann}</td>
                  <td data-label="Anteil">jede {m.haeufigkeit}. Folie</td>
                  <td>
                    <form method="POST" action="?/mitnutzungEntfernen" use:enhance data-ohne-schutz>
                      <input type="hidden" name="id" value={m.id} />
                      <button
                        class="sg-btn sg-btn--ghost sg-btn--symbol"
                        aria-label={`Mitnutzung von ${m.bereich} (${m.playlist}) entfernen`}
                        data-tip="Entfernen"
                      >
                        <Icon fuer="Entfernen" />
                      </button>
                    </form>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      {#if data.mitnutzung.gaeste.every((g) => g.playlists.length === 0)}
        <p class="sg-meta">Kein anderer Bereich hat bisher eine Playlist.</p>
      {:else}
        <p>
          <button
            type="button"
            class="sg-btn sg-btn--secondary"
            aria-expanded={mnOffen}
            aria-controls="mitnutzung-form"
            onclick={() => (mnOffen = !mnOffen)}
          >
            <Icon fuer="Bereich hinzufügen" />Bereich hinzufügen
          </button>
        </p>
        {#if mnOffen}
          <form
            method="POST"
            action="?/mitnutzung"
            id="mitnutzung-form"
            class="mn-form"
            use:enhance
          >
            <div class="sg-field" class:sg-field--error={mnFeld === 'playlist'}>
              <label class="sg-field__label" for="mn-playlist">Bereich und Playlist</label>
              <select
                class="sg-field__input"
                id="mn-playlist"
                name="playlist"
                required
                aria-invalid={mnFeld === 'playlist' ? 'true' : undefined}
                aria-describedby={mnFeld === 'playlist' ? 'mn-fehler-playlist' : undefined}
              >
                {#each data.mitnutzung.gaeste.filter((g) => g.playlists.length > 0) as g (g.id)}
                  <optgroup label={g.name}>
                    {#each g.playlists as p (p.id)}
                      <option
                        value={`${g.id}:${p.id}`}
                        selected={mnForm?.werte.playlist === `${g.id}:${p.id}`}
                      >
                        {p.name}
                      </option>
                    {/each}
                  </optgroup>
                {/each}
              </select>
              {#if mnFeld === 'playlist'}
                <span class="sg-field__hint" id="mn-fehler-playlist">{mnForm?.fehler}</span>
              {/if}
            </div>
            <TageWahl id="mn" wert={mnForm?.werte.tage_wahl || 'mofr'} />
            {#if mnFeld === 'tage'}<p class="sg-field__hint">{mnForm?.fehler}</p>{/if}
            <div class="zeiten">
              <div class="sg-field" class:sg-field--error={mnFeld === 'von'}>
                <label class="sg-field__label" for="mn-von">Von</label>
                <input
                  class="sg-field__input"
                  type="time"
                  id="mn-von"
                  name="von"
                  required
                  value={mnForm?.werte.von || '08:00'}
                  aria-invalid={mnFeld === 'von' ? 'true' : undefined}
                  aria-describedby={mnFeld === 'von' ? 'mn-fehler-von' : undefined}
                />
                {#if mnFeld === 'von'}
                  <span class="sg-field__hint" id="mn-fehler-von">{mnForm?.fehler}</span>
                {/if}
              </div>
              <div class="sg-field" class:sg-field--error={mnFeld === 'bis'}>
                <label class="sg-field__label" for="mn-bis">Bis</label>
                <input
                  class="sg-field__input"
                  type="time"
                  id="mn-bis"
                  name="bis"
                  required
                  value={mnForm?.werte.bis || '16:00'}
                  aria-invalid={mnFeld === 'bis' ? 'true' : undefined}
                  aria-describedby={mnFeld === 'bis' ? 'mn-fehler-bis' : 'mn-hilfe-bis'}
                />
                {#if mnFeld === 'bis'}
                  <span class="sg-field__hint" id="mn-fehler-bis">{mnForm?.fehler}</span>
                {:else}
                  <span class="sg-field__hint" id="mn-hilfe-bis">00:00 heißt bis Mitternacht.</span>
                {/if}
              </div>
            </div>
            <fieldset class="haeufigkeit">
              <legend class="sg-field__label">Anteil</legend>
              {#each [2, 3, 5] as n (n)}
                <label class="haken">
                  <input
                    type="radio"
                    name="haeufigkeit"
                    value={n}
                    checked={(mnForm?.werte.haeufigkeit || '3') === String(n)}
                  />
                  jede {n}. Folie
                </label>
              {/each}
            </fieldset>
            <div>
              <button class="sg-btn sg-btn--primary">
                <Icon fuer="Mitnutzung speichern" /> Mitnutzung speichern
              </button>
            </div>
          </form>
        {/if}
      {/if}
    </section>
  {/if}

  {#if data.darfMontage}
    <section class="karte" aria-labelledby="montage-titel">
      <h2 id="montage-titel">Montage</h2>
      <form method="POST" action="?/montage" use:enhance={behalten}>
        <fieldset class="montage" aria-describedby="montage-hinweis">
          <legend class="sg-field__label">Wie hängt das Display?</legend>
          {#each MONTAGE_WERTE as m (m)}
            <label class="haken">
              <input type="radio" name="montage" value={m} checked={m === b.montage} />
              <Format
                art={MONTAGEN[m].ausrichtung}
                variante="wort"
                gedreht={MONTAGEN[m].ausrichtung === 'hoch'}
                text={MONTAGEN[m].text}
              />
            </label>
          {/each}
          <span class="sg-field__hint" id="montage-hinweis">
            Der Player dreht die Anzeige selbst. Steht das Bild auf dem Kopf, die andere Variante
            wählen.
          </span>
        </fieldset>
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" /> Speichern</button>
      </form>
    </section>
    <section class="karte" aria-labelledby="eingang-titel">
      <div class="mit-hilfe">
        <h2 id="eingang-titel">Eingang am Display</h2>
        <Hilfe thema="bildschirme.einstellungen" name="Eingang am Display" />
      </div>
      <form method="POST" action="?/display_eingang" use:enhance={behalten}>
        <label class="sg-field">
          <span class="sg-field__label">Eingang</span>
          <select
            class="sg-field__input"
            name="display_eingang"
            aria-describedby="eingang-hinweis"
            value={b.displayEingang ?? ''}
          >
            <option value="">Beim nächsten „Display prüfen“ übernehmen</option>
            <option value="nicht">Nicht korrigieren</option>
            {#each data.eingaenge as e (e)}<option value={e}>{e}</option>{/each}
          </select>
          <span class="sg-field__hint" id="eingang-hinweis">
            Nur mit Samsung-Display am seriellen Kabel (RS232): Der Player prüft alle 5 Minuten und
            stellt einen anderen Eingang zurück. Ohne Auswahl übernimmt er den Eingang, den das
            Display beim nächsten „Display prüfen“ zeigt.
          </span>
        </label>
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" /> Speichern</button>
      </form>
    </section>
  {/if}
</div>

{#if data.darfSteuern}
  <section class="karte" aria-labelledby="befehle-titel">
    <h2 id="befehle-titel">Befehle</h2>
    <form method="POST" action="?/befehl" class="knoepfe" use:enhance>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="neu_laden">
        <Icon fuer="Seite neu laden" />Seite neu laden
      </button>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="neu_starten">
        <Icon fuer="Player neu starten" />Player neu starten
      </button>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="identifizieren">
        <Icon fuer="Identifizieren" />Identifizieren
      </button>
      <button class="sg-btn sg-btn--secondary" name="befehl" value="testbild">
        <Icon fuer="Testbild" /> Testbild
      </button>
    </form>
  </section>
{/if}

{#if data.befehle.length}
  <h2>Letzte Befehle</h2>
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Letzte Befehle mit Ergebnis</caption>
      <thead>
        <tr>
          <th scope="col">Befehl</th><th scope="col">Gesendet</th><th scope="col">Ergebnis</th>
        </tr>
      </thead>
      <tbody>
        {#each data.befehle as x (x.id)}
          <tr>
            <th scope="row">{BEFEHL_TEXT[x.art]}</th>
            <td data-label="Gesendet">{datumZeit(x.erstellt_am)}</td>
            <td data-label="Ergebnis">
              {ERGEBNIS_TEXT[x.status]}{#if x.meldung}<span class="sg-meta block">
                  {x.meldung}
                </span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

{#if data.darfAusmustern}
  <section class="karte" aria-labelledby="ausmustern-titel">
    <h2 id="ausmustern-titel">Ausmustern</h2>
    <p class="sg-meta">
      Für Bildschirme, die abgebaut werden. Das Gerät wird gesperrt, der Bildschirm verschwindet aus
      Listen, Gruppen und Zeitplänen. Das Protokoll bleibt erhalten. Ein neues Gerät wird als neuer
      Bildschirm gekoppelt.
    </p>
    <Bestaetigen
      knopf="Bildschirm ausmustern"
      titel="Bildschirm ausmustern?"
      text={`${b.name} (${b.kuerzel}) wird ausgemustert und sein Gerät gesperrt. Das lässt sich in der Verwaltung nicht rückgängig machen.`}
      bestaetigen="Ausmustern"
      action="?/ausmustern"
    />
  </section>
{/if}

<style>
  .mn-form {
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
  }
  .mn-form .zeiten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
  }
  .haeufigkeit {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
  }
  .haeufigkeit .haken {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .block {
    display: block;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .oben {
    margin-top: var(--space-4);
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: var(--space-4);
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
  .montage {
    margin: 0 0 var(--space-3);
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
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .tausch {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }
  .schmal {
    max-width: 12rem;
  }
  .umbenennen {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 32rem;
  }
  .knoepfe-zeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
