<script lang="ts">
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import Verlauf from '#lib/components/Verlauf.svelte';
  import Erreichbarkeit from '#lib/components/Erreichbarkeit.svelte';
  import { prozentText } from '#lib/prozent.ts';
  import { datum, datumZeit } from '#lib/format.ts';
  import { BEFEHL_TEXT } from '#lib/befehle.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { dauerText } from '#lib/verlauf.ts';
  import { BILD_TEXT, START_GRUND } from '#lib/diagnose-text.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const z = $derived(data.zeile);
  const zahlDe = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  const mb = (b: number) =>
    b >= 1e9 ? `${zahlDe(b / 1e9)} GB` : `${zahlDe(Math.max(b / 1e6, b > 0 ? 0.1 : 0))} MB`;
  const uhrText = (s: number) =>
    `${s > 0 ? '+' : s < 0 ? '−' : ''}${Math.abs(s).toLocaleString('de-DE', { maximumFractionDigits: 1 })} s`;

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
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

  const REITER = [
    ['system', 'System'],
    ['netzwerk', 'Netzwerk'],
    ['wiedergabe', 'Wiedergabe'],
    ['ereignisse', 'Ereignisse'],
  ] as const;
  const uhr = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Europe/Berlin',
  });
  const LOG_FILTER = [
    ['alle', 'Alle'],
    ['warnungen', 'Warnungen und Fehler'],
    ['fehler', 'Nur Fehler'],
  ] as const;
  const ERGEBNIS_TEXT = {
    offen: 'Wartet',
    gesendet: 'Gesendet',
    ok: 'Ausgeführt',
    fehler: 'Fehler',
    nicht_zugestellt: 'Nicht zugestellt',
  } as const;
  const UPDATE_TEXT: Record<string, string> = {
    wartet: 'wartet auf das Nacht-Fenster',
    laedt: 'lädt',
    bereit: 'bereit zum Einspielen',
    einspielen: 'spielt ein',
    aktuell: 'eingespielt',
    fehler: 'fehlgeschlagen',
    zurueckgesetzt: 'zurückgesetzt',
  };
  const SYNC = { aktuell: 'aktuell', laedt: 'lädt neuen Stand', unbekannt: '–' } as const;

  const zahl = (n: number | null, einheit: string) =>
    n === null ? '–' : `${Math.round(n).toLocaleString('de-DE')} ${einheit}`;
  const kurz = (v: string | null) => (v ? `${v.slice(0, 8)}…` : '–');
  const v = $derived(data.verlauf);
  const punkte = (feld: 'temperatur' | 'speicher' | 'signal' | 'latenz') =>
    v.punkte.map((p) => ({ zeit: new Date(p.zeit), wert: p[feld] }));
</script>

{#snippet zeitraumWahl()}
  <nav class="zeitraum" aria-label="Zeitraum der Verläufe">
    {#each [['24h', '24 Stunden'], ['7t', '7 Tage']] as [wert, text] (wert)}
      <a
        class="sg-pill"
        href={`?reiter=${data.reiter}&zeitraum=${wert}`}
        aria-current={data.zeitraum === wert ? 'page' : undefined}
      >
        {text}
      </a>
    {/each}
  </nav>
{/snippet}

<svelte:head>
  <title>Diagnose {z.name} – Bildschirme – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Bildschirme', href: '/bildschirme' },
    { text: 'Flotte', href: '/bildschirme/flotte' },
    { text: z.name },
  ]}
/>
<div class="kopfzeile">
  <h1>{z.name}</h1>
  <StatusChip status={z.status} text={z.statusText} />
  <div class="sg-titel-knoepfe">
    <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${z.id}`}>
      <Icon name="monitor" />Bildschirm öffnen
    </a>
  </div>
</div>
<p class="einleitung">
  {z.kuerzel} · {z.bereich} · {z.gruppe ?? 'ohne Gruppe'} · {z.standort}
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}
{#if z.hinweise.length}
  <div class="sg-notice sg-notice--warn abstand">
    <span><strong>Hinweise:</strong> {z.hinweise.join(', ')}</span>
  </div>
{/if}
{#if z.status === 'offline' && data.darfSteuern}
  <div class="sg-notice sg-notice--info abstand">
    <span>
      Der Player ist offline. Befehle werden nur zugestellt, solange er verbunden ist – sonst stehen
      sie als „Nicht zugestellt“ in der Liste.
    </span>
  </div>
{/if}

<div class="raster">
  <section class="karte haupt" aria-labelledby="diagnose-titel">
    <h2 id="diagnose-titel" class="vh">Diagnose</h2>
    <nav class="reiter" aria-label="Diagnose-Bereich">
      {#each REITER as [wert, text] (wert)}
        <a
          class="sg-pill"
          href={`?reiter=${wert}`}
          aria-current={data.reiter === wert ? 'page' : undefined}
        >
          {text}
        </a>
      {/each}
    </nav>

    {#if data.reiter === 'system'}
      <dl class="daten">
        <dt>Player-Version</dt>
        <dd>{z.version ?? '–'}</dd>
        <dt>Image</dt>
        <dd>{data.system.image ?? '–'}</dd>
        <dt>Laufzeit</dt>
        <dd>{dauerText(z.laufzeitS)}</dd>
        <dt>Temperatur</dt>
        <dd>
          {zahl(z.temperatur, '°C')}
          <span class="sg-meta">Warnung über {v.temperaturGrenze} °C</span>
        </dd>
        <dt>Drosselung durch Hitze</dt>
        <dd>
          {#if z.hardware?.drosselungen === null || z.hardware?.drosselungen === undefined}–{:else}
            {zahlDe(z.hardware.drosselungen)}× seit dem Start
            {#if z.hardware.taktProzent !== null}<span class="sg-meta">
                Takt jetzt {zahlDe(z.hardware.taktProzent)} %
              </span>{/if}
          {/if}
        </dd>
        <dt>SSD</dt>
        <dd>
          {#if z.hardware?.ssd}
            {@const s = z.hardware.ssd}
            {#if s.gesund}In Ordnung{:else}<strong>Meldet Fehler (SMART)</strong>{/if}
            <span class="sg-meta block">
              {#if s.verschleissProzent !== null}Verschleiß {zahlDe(s.verschleissProzent)} % ·
              {/if}{zahlDe(s.medienfehler ?? 0)} Medienfehler{#if s.geprueft}
                · geprüft {datumZeit(s.geprueft)}{/if}
            </span>
          {:else}–{/if}
        </dd>
        <dt>Datenträger und System</dt>
        <dd>
          {#if z.hardware}
            {@const hw = z.hardware}
            {#if hw.ioFehler}<strong>{zahlDe(hw.ioFehler)} Lese-/Schreibfehler</strong> ·
            {/if}{#if hw.dateisystemFehler}<strong>Dateisystem meldet Fehler</strong> ·
            {/if}{#if hw.wurzelSchreibgeschuetzt === false}<strong>
                nicht schreibgeschützt
              </strong>{:else if hw.wurzelSchreibgeschuetzt}schreibgeschützt{:else}–{/if}
            {#if !hw.ioFehler && !hw.dateisystemFehler}<span class="sg-meta">
                keine Fehler
              </span>{/if}
          {:else}–{/if}
        </dd>
        <dt>Speicher belegt</dt>
        <dd>{zahl(z.speicher, '%')} <span class="sg-meta">Warnung über 90 %</span></dd>
        <dt>Arbeitsspeicher</dt>
        <dd>{zahl(z.ram, '%')}</dd>
        <dt>Uhr</dt>
        <dd>
          {#if z.uhrAbweichungS === null}–{:else if Math.abs(z.uhrAbweichungS) <= v.uhrGrenze}
            Synchron <span class="sg-meta">Abweichung {uhrText(z.uhrAbweichungS)}</span>
          {:else}
            <strong>Weicht um {uhrText(z.uhrAbweichungS)} ab</strong>
            <span class="sg-meta">Zeitpläne und Zertifikate brauchen eine genaue Uhr</span>
          {/if}
        </dd>
        <dt>Bildschirm-Signal</dt>
        <dd>
          {#if !z.hdmi}–{:else if z.hdmi.verbunden}
            Verbunden{#if z.hdmi.modell}: {z.hdmi.modell}{/if}
            {#if z.hdmi.modus}<span class="sg-meta">{z.hdmi.modus}</span>{/if}
          {:else}
            <strong>Kein Signal</strong>
            <span class="sg-meta">Kabel, Eingang oder Strom am Bildschirm prüfen</span>
          {/if}
        </dd>
        <dt>Erreichbar</dt>
        <dd>
          {z.verfuegbarkeit7 === null ? '–' : prozentText(z.verfuegbarkeit7)}
          <span class="sg-meta">in 7 Tagen</span>
        </dd>
        <dt>Letzter Start</dt>
        <dd>
          {#if z.start}
            {datumZeit(z.start.zeit)}
            <span class="sg-meta">{START_GRUND[z.start.grund] ?? z.start.grund}</span>
          {:else}–{/if}
        </dd>
        <dt>Auflösung</dt>
        <dd>{data.system.aufloesung}</dd>
        <dt>Montage</dt>
        <dd>{data.system.montage}</dd>
        <dt>Letzte Meldung</dt>
        <dd>{datumZeit(z.letzteMeldung)}</dd>
      </dl>
      {@render zeitraumWahl()}
      <Erreichbarkeit
        streifen={data.erreichbar.streifen.map((x) => ({ ...x, ab: new Date(x.ab) }))}
        tage7={data.erreichbar.tage7}
        stunden24={data.erreichbar.stunden24}
        zeitraum={data.zeitraum}
      />
      <Verlauf
        id="temperatur"
        titel="Temperatur"
        einheit="°C"
        punkte={punkte('temperatur')}
        von={new Date(v.von)}
        bis={new Date(v.bis)}
        zeitraum={data.zeitraum}
        schwelle={v.temperaturGrenze}
        schwelleText={`Warnung ab ${v.temperaturGrenze} °C`}
      />
      <Verlauf
        id="speicher"
        titel="Speicher belegt"
        einheit="%"
        punkte={punkte('speicher')}
        von={new Date(v.von)}
        bis={new Date(v.bis)}
        zeitraum={data.zeitraum}
      />
    {:else if data.reiter === 'netzwerk'}
      {@const n = data.netz}
      <dl class="daten">
        <dt>Verbindung</dt>
        <dd>
          {#if n.art}
            {n.art}{#if n.geschwindigkeit}
              · {n.geschwindigkeit}{/if}{#if n.ssid}
              · „{n.ssid}“{/if}
          {:else}–{/if}
        </dd>
        <dt>Schnittstelle</dt>
        <dd>{n.schnittstelle ?? '–'}</dd>
        <dt>IP-Adresse</dt>
        <dd>{n.adresse ?? '–'}</dd>
        <dt>Router</dt>
        <dd>{n.router ?? '–'}</dd>
        <dt>VPN</dt>
        <dd>
          {#if n.vpn}
            {#if n.vpnFehler}<strong>Achtung:</strong>{/if}
            {n.vpn}{#if n.vpnAdresse}<span class="sg-meta block">{n.vpnAdresse}</span>{/if}
          {:else}–{/if}
        </dd>
        <dt>Latenz zum Gateway</dt>
        <dd>{z.latenzMs === null ? '–' : `${Math.round(z.latenzMs)} ms`}</dd>
        <dt>Paketverlust</dt>
        <dd>
          {#if z.verlustProzent === null}–{:else if z.verlustProzent > 5}<strong>
              {zahlDe(z.verlustProzent)} %
            </strong>{:else}{zahlDe(z.verlustProzent)} %{/if}
          <span class="sg-meta">letzte 10 Minuten, Warnung über 5 %</span>
        </dd>
        <dt>Verbindungsabbrüche</dt>
        <dd>
          {#if z.netzStand}{zahlDe(z.netzStand.abbrueche24h)}
            <span class="sg-meta">in 24 Std.</span>{:else}–{/if}
        </dd>
        <dt>Namensauflösung (DNS)</dt>
        <dd>
          {#if z.netzStand?.dnsOk === true}In Ordnung{#if z.netzStand.dnsMs !== null}
              <span class="sg-meta">{zahlDe(z.netzStand.dnsMs)} ms</span>{/if}
          {:else if z.netzStand?.dnsOk === false}<strong>Fehlgeschlagen</strong>
            <span class="sg-meta">Der Player findet den Server nicht über seinen Namen.</span>
          {:else}–{/if}
        </dd>
        <dt>WLAN-Kanal</dt>
        <dd>
          {#if z.netzStand?.wlanKanal}{z.netzStand.wlanKanal}
            <span class="sg-meta">
              {(z.netzStand.wlanMhz ?? 0) >= 5900
                ? '6 GHz'
                : (z.netzStand.wlanMhz ?? 0) >= 5000
                  ? '5 GHz'
                  : '2,4 GHz'}
            </span>{:else}–{/if}
        </dd>
        <dt>Signal (WLAN)</dt>
        <dd>
          {z.signal === null ? 'kein WLAN' : `${z.signal} dBm`}
          <span class="sg-meta">schwach unter {v.signalGrenze} dBm</span>
        </dd>
        <dt>Zertifikat gültig bis</dt>
        <dd>{datum(data.netz.gueltigBis)}</dd>
        <dt>Erneuerung ab</dt>
        <dd>{datum(data.netz.erneuerungAb)} <span class="sg-meta">automatisch</span></dd>
        <dt>Gerätekennung</dt>
        <dd><code>{data.netz.kennung ?? '–'}</code></dd>
        <dt>Gekoppelt am</dt>
        <dd>{datumZeit(data.netz.gekoppeltAm)}</dd>
      </dl>
      {#if !n.art}
        <p class="sg-meta">Netz, VPN und Wiedergabe meldet der Player ab Version 0.17.0.</p>
      {/if}
      {@render zeitraumWahl()}
      <Verlauf
        id="latenz"
        titel="Latenz"
        einheit="ms"
        punkte={punkte('latenz')}
        von={new Date(v.von)}
        bis={new Date(v.bis)}
        zeitraum={data.zeitraum}
      />
      {#if z.signal !== null || punkte('signal').some((p) => p.wert !== null)}
        <Verlauf
          id="signal"
          titel="Signal"
          einheit="dBm"
          punkte={punkte('signal')}
          von={new Date(v.von)}
          bis={new Date(v.bis)}
          zeitraum={data.zeitraum}
          schwelle={v.signalGrenze}
          schwelleText={`schwach unter ${v.signalGrenze} dBm`}
        />
      {/if}
    {:else if data.reiter === 'wiedergabe'}
      {@const w = data.wiedergabe}
      {@const g = z.gesundheit}
      <dl class="daten">
        <dt>Anzeige</dt>
        <dd>{w.zustand ?? '–'}</dd>
        <dt>Playlist</dt>
        <dd>
          {w.playlist ?? '–'}{#if w.folie && w.folien}<span class="sg-meta block">
              Folie {w.folie} von {w.folien}
            </span>{/if}
        </dd>
        <dt>Letzter Folienwechsel</dt>
        <dd>
          {#if w.folieSeit}{datumZeit(w.folieSeit)}{:else}–{/if}
        </dd>
        <dt>Bildprüfung</dt>
        <dd>
          {#if g?.bild}
            {#if g.bild.zustand === 'ok'}In Ordnung{:else}<strong>
                {BILD_TEXT[g.bild.zustand]}
              </strong>{/if}
            <span class="sg-meta block">geprüft {datumZeit(g.bild.geprueft)}, alle 10 Minuten</span>
          {:else}–{/if}
        </dd>
        <dt>Oberfläche seit dem Start</dt>
        <dd>
          {#if g}
            {g.uiNeustarts.toLocaleString('de-DE')}
            {g.uiNeustarts === 1 ? 'Neustart' : 'Neustarts'} · {g.uiFehler.toLocaleString('de-DE')}
            {g.uiFehler === 1 ? 'Fehler' : 'Fehler'} · {g.bilderVerworfen.toLocaleString('de-DE')}
            verworfene Video-Bilder
          {:else}–{/if}
        </dd>
        <dt>Inhalte</dt>
        <dd>
          {SYNC[z.sync]}{#if z.neuerStandSeit}<span class="sg-meta block">
              neuer Stand seit {datumZeit(z.neuerStandSeit)}
            </span>{/if}
        </dd>
        <dt>Letzter Abgleich</dt>
        <dd>
          {#if z.syncStand?.letzterAbgleich}{datumZeit(z.syncStand.letzterAbgleich)}{:else}–{/if}
          {#if z.syncStand && z.syncStand.offenDateien > 0}<span class="sg-meta block">
              noch {zahlDe(z.syncStand.offenDateien)}
              {z.syncStand.offenDateien === 1 ? 'Datei' : 'Dateien'} ({mb(z.syncStand.offenBytes)})
              zu laden
            </span>{/if}
        </dd>
        <dt>Prüfsummenfehler</dt>
        <dd>
          {#if z.syncStand}
            {#if z.syncStand.pruefsummenfehler}<strong>
                {zahlDe(z.syncStand.pruefsummenfehler)} verworfen
              </strong>{#if z.syncStand.letzterFehler}<span class="sg-meta">
                  zuletzt <code>{z.syncStand.letzterFehler}…</code>
                </span>{/if}{:else}keine{/if}
            <span class="sg-meta block">seit dem Start</span>
          {:else}–{/if}
        </dd>
        <dt>Manifest auf dem Server</dt>
        <dd><code>{kurz(data.wiedergabe.manifestServer)}</code></dd>
        <dt>Manifest auf dem Player</dt>
        <dd><code>{kurz(data.wiedergabe.manifestPlayer)}</code></dd>
        <dt>Update-Ring</dt>
        <dd>{z.ring}</dd>
        <dt>Update</dt>
        <dd>
          {#if data.wiedergabe.updateVersion}
            {data.wiedergabe.updateVersion}: {UPDATE_TEXT[data.wiedergabe.updateZustand ?? ''] ??
              data.wiedergabe.updateZustand}
          {:else}keine Rückmeldung{/if}
        </dd>
      </dl>
      {#if z.updateJetzt}
        <p class="sg-meta">
          Update {z.updateJetzt} wartet auf das Nacht-Fenster. Sofort einspielen kannst du es unter
          <a href="/verwaltung/updates">Verwaltung › Updates</a>.
        </p>
      {/if}
    {:else}
      {#if data.ereignisse.length === 0}
        <p class="sg-meta">Keine Ereignisse in den letzten 14 Tagen.</p>
      {:else}
        <table>
          <caption class="vh">Ereignisse der letzten 14 Tage, neueste zuerst</caption>
          <thead>
            <tr>
              <th scope="col">Zeit</th>
              <th scope="col">Art</th>
              <th scope="col">Ereignis</th>
            </tr>
          </thead>
          <tbody>
            {#each data.ereignisse as e, i (i)}
              <tr>
                <td>{datumZeit(e.zeit)}</td>
                <td>{e.art}</td>
                <td>
                  {#if e.fehler}<strong>Fehler:</strong>{/if}
                  {e.text}
                  {#if e.wer}<span class="sg-meta block">{e.wer}</span>{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <p class="sg-meta">Aus dem Protokoll und dem Verlauf der Meldungen.</p>

      <h3 id="logs-titel">Logs des Players</h3>
      {#if data.darfSteuern}
        <form method="POST" action="?reiter=ereignisse&/befehl" class="knoepfe" use:enhance>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="logs">
            <Icon fuer="Logs der letzten Stunde anfordern" />Logs der letzten Stunde anfordern
          </button>
        </form>
      {/if}
      {#if data.logs}
        <p class="sg-meta">
          Stand {datumZeit(data.logs.zeit)} · {data.logs.anzahl.toLocaleString('de-DE')} Zeilen ·
          <a href={`/bildschirme/${z.id}/diagnose/logs/${data.logs.id}`} download>Herunterladen</a>
        </p>
        <nav class="reiter" aria-label="Logs filtern">
          {#each LOG_FILTER as [wert, text] (wert)}
            <a
              class="sg-pill"
              href={`?reiter=ereignisse&log=${wert}`}
              aria-current={data.logs.filter === wert ? 'page' : undefined}
            >
              {text}
            </a>
          {/each}
        </nav>
        {#if data.logs.zeilen.length === 0}
          <p class="sg-meta">Keine Zeilen für diese Auswahl.</p>
        {:else}
          <ol class="logs" aria-labelledby="logs-titel">
            {#each data.logs.zeilen as l, i (i)}
              <li class:warnung={l.p <= 4}>
                <span class="sg-meta">{uhr.format(new Date(l.t))} · {l.stufe} · {l.q}</span>
                <span class="log-text">{l.m}</span>
              </li>
            {/each}
          </ol>
        {/if}
      {:else}
        <p class="sg-meta">Noch keine Logs angefordert. Sie bleiben 14 Tage gespeichert.</p>
      {/if}
    {/if}
  </section>

  <div class="seite">
    <section class="karte" aria-labelledby="shot-titel">
      <h2 id="shot-titel">Screenshot</h2>
      <p class="sg-meta">Was der Bildschirm tatsächlich zeigt.</p>
      {#if data.screenshot}
        <img
          class="screenshot"
          src={`/bildschirme/${z.id}/diagnose/screenshot/${data.screenshot.id}`}
          alt={`Screenshot von ${z.name}, ${datumZeit(data.screenshot.zeit)}`}
        />
        <p class="sg-meta">Aufgenommen {datumZeit(data.screenshot.zeit)} · 30 Tage gespeichert</p>
      {:else}
        <p class="sg-meta">Noch kein Screenshot.</p>
      {/if}
      {#if data.darfSteuern}
        <form method="POST" action={`?reiter=${data.reiter}&/befehl`} class="knoepfe" use:enhance>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="screenshot">
            <Icon fuer="Neuen Screenshot anfordern" />Neuen Screenshot anfordern
          </button>
        </form>
      {/if}
    </section>

    <section class="karte" aria-labelledby="fern-titel">
      <h2 id="fern-titel">Fernaktionen</h2>
      {#if data.darfSteuern}
        <form method="POST" action={`?reiter=${data.reiter}&/befehl`} class="knoepfe" use:enhance>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="selbsttest">
            <Icon fuer="Selbsttest" />Selbsttest
          </button>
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
          {#if z.display.steuerbar}
            {#if z.display.aus}
              <button class="sg-btn sg-btn--secondary" name="befehl" value="display_an">
                <Icon fuer="Display an" />Display an
              </button>
            {:else}
              <button class="sg-btn sg-btn--secondary" name="befehl" value="display_aus">
                <Icon fuer="Display aus" />Display aus
              </button>
            {/if}
          {/if}
        </form>
        <p class="sg-meta">
          Der Selbsttest prüft DNS, Uhr, Speicher, Bildschirm-Signal, Zertifikat und Inhalte; das
          Ergebnis steht unter „Letzte Befehle“. Jede Aktion steht mit Person und Zeit im Protokoll.{#if !z.display.steuerbar}
            Display aus/an gibt es nur mit HDMI-CEC am Gerät.{/if}
        </p>
      {:else}
        <p class="sg-meta">Kein aktives Gerät.</p>
      {/if}
      {#if data.befehle.length}
        <h3>Letzte Befehle</h3>
        <ul class="befehle">
          {#each data.befehle as x (x.id)}
            <li>
              <strong>{BEFEHL_TEXT[x.art]}</strong> · {ERGEBNIS_TEXT[x.status]}
              <span class="sg-meta block">
                {datumZeit(x.erstellt_am)}{#if x.meldung}
                  · {x.meldung}{/if}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
</div>

<style>
  .zeitraum {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
  }
  @media (max-width: 900px) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .reiter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .reiter a {
    text-decoration: none;
  }
  .reiter a[aria-current='page'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .daten {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  .daten dt {
    color: var(--ink-muted);
    font-weight: 600;
  }
  .daten dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 480px) {
    .daten {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
    .daten dd {
      margin-bottom: var(--space-2);
    }
  }
  .seite {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .seite .karte {
    margin-bottom: 0;
  }
  .screenshot {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-md);
    background: var(--preview-ground);
    margin: var(--space-2) 0;
  }
  .logs {
    list-style: none;
    margin: var(--space-2) 0 0;
    padding: var(--space-2) var(--space-3);
    background: var(--surface-subtle);
    border-radius: var(--radius-md);
    font-family: var(--type-log-family);
    font-size: var(--type-log-size);
    line-height: var(--type-log-line);
  }
  .logs li {
    display: flex;
    flex-direction: column;
    padding: var(--space-1) 0;
    border-bottom: 1px solid var(--line);
  }
  .logs li:last-child {
    border-bottom: 0;
  }
  .logs li.warnung .log-text {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .log-text {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .befehle {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--type-label-size);
  }
</style>
