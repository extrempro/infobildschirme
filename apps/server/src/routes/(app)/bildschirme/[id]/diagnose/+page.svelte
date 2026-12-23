<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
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
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import {
    eingangZeile,
    geraetZeilen,
    ramText,
    secureBootZeile,
    datenZeile,
    signalGuete,
    speicherText,
    steuerungZeile,
    UNBEKANNT,
    versionAelter,
  } from '#lib/diagnose.ts';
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
    pruefung: 'läuft, wird noch geprüft',
    aktuell: 'eingespielt',
    fehler: 'fehlgeschlagen',
    zurueckgesetzt: 'zurückgesetzt',
  };
  const SYNC = { aktuell: 'aktuell', laedt: 'lädt neuen Stand', unbekannt: '–' } as const;

  const kurz = (v: string | null) => (v ? `${v.slice(0, 8)}…` : '–');
  const v = $derived(data.verlauf);
  const punkte = (
    feld: 'temperatur' | 'speicher' | 'signal' | 'latenz' | 'ram' | 'cpu' | 'abbrueche',
  ) => v.punkte.map((p) => ({ zeit: new Date(p.zeit), wert: p[feld] }));
  const f0 = (n: number) => Math.round(n).toLocaleString('de-DE');
  const band = (mhz: number) => (mhz >= 5900 ? '6 GHz' : mhz >= 5000 ? '5 GHz' : '2,4 GHz');

  /** One row of a section: key, value, explanation, tone. */
  interface Zeile {
    k: string;
    v: string;
    m: string;
    /** '' | 'ok' | 'warn' | 'fehlt' */
    ton?: string;
    code?: boolean;
  }
  /** A value the player has not reported yet. */
  const fehlt = (k: string, mehr?: string): Zeile => ({
    k,
    v: 'noch nicht gemeldet',
    m: ['noch keine Meldung seit dem Start', mehr].filter(Boolean).join(' · '),
    ton: 'fehlt',
  });
  const updateWiderspruch = $derived(
    data.wiedergabe.updateZustand === 'aktuell' &&
      !!data.wiedergabe.updateVersion &&
      versionAelter(z.version, data.wiedergabe.updateVersion),
  );

  // „At a glance“: the five questions of every diagnosis.
  const blick = $derived.by(() => {
    const w = data.wiedergabe;
    const n = data.netz;
    const guete = signalGuete(z.signal, v.signalGrenze);
    const hinweis = data.system.agentVeraltet
      ? {
          wert: 'Agent veraltet',
          text: `Agent ${z.version}, Image ${data.system.imageVersion}`,
        }
      : z.hinweise.length
        ? { wert: z.hinweise[0]!, text: z.hinweise.slice(1).join(', ') || 'siehe oben' }
        : null;
    return [
      {
        name: 'Erreichbar',
        wert: z.verfuegbarkeit7 === null ? '–' : prozentText(z.verfuegbarkeit7),
        text: 'letzte 7 Tage',
        ton:
          z.verfuegbarkeit7 === null
            ? ''
            : z.verfuegbarkeit7 >= 0.99
              ? 'ok'
              : z.verfuegbarkeit7 < 0.95
                ? 'warn'
                : '',
      },
      {
        name: 'Anzeige',
        wert: w.zustand ?? '–',
        text: [w.playlist, w.folie && w.folien ? `Folie ${w.folie}/${w.folien}` : '']
          .filter(Boolean)
          .join(' · '),
        ton: z.gesundheit?.bild && z.gesundheit.bild.zustand !== 'ok' ? 'warn' : '',
      },
      {
        name: 'Inhalte',
        // the agent says why it does not take the new stand (0.119.1)
        wert: z.sync === 'laedt' && z.syncStand?.problem ? 'Problem beim Laden' : SYNC[z.sync],
        text:
          z.sync === 'laedt' && z.syncStand?.problem
            ? z.syncStand.problem
            : z.neuerStandSeit
              ? `neuer Stand seit ${datumZeit(z.neuerStandSeit)}`
              : z.syncStand?.letzterAbgleich
                ? `Abgleich ${datumZeit(z.syncStand.letzterAbgleich)}`
                : '',
        ton: z.sync === 'aktuell' ? 'ok' : z.sync === 'laedt' && z.syncStand?.problem ? 'warn' : '',
      },
      {
        name: 'Netz',
        wert: n.art ? (guete ? `${n.art} · ${guete}` : n.art) : '–',
        text: [
          z.signal !== null ? `${zahlDe(z.signal)} dBm` : '',
          z.latenzMs !== null ? `${f0(z.latenzMs)} ms` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        ton: guete === 'schwach' || (z.verlustProzent ?? 0) > 5 ? 'warn' : n.art ? 'ok' : '',
      },
      hinweis
        ? { name: 'Hinweis', wert: hinweis.wert, text: hinweis.text, ton: 'warn' }
        : { name: 'Hinweise', wert: 'keine', text: '', ton: 'ok' },
    ];
  });

  const ART_FILTER = [
    ['alle', 'Alle'],
    ['fehler', 'Fehler'],
    ['befehle', 'Befehle'],
    ['verbindung', 'Verbindung'],
  ] as const;

  const selbsttestZeile = (m: string) => /^[✓✗] /.test(m);
</script>

{#snippet abschnitt(titel: string, zeilen: Zeile[])}
  <section class="abschnitt">
    <h3>{titel}</h3>
    <dl class="daten">
      {#each zeilen as r (r.k)}
        <dt>{r.k}</dt>
        <dd>
          {#if r.code}<code>{r.v}</code>{:else}<span class={r.ton ? `ton-${r.ton}` : undefined}>
              {r.v}
            </span>{/if}
          {#if r.m}<span class="sg-meta block">{r.m}</span>{/if}
        </dd>
      {/each}
    </dl>
  </section>
{/snippet}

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
  <div class="mit-hilfe">
    <h1>{z.name}</h1>
    <Hilfe thema="bildschirme.diagnose" name="Diagnose" />
  </div>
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

<section class="karte blick" aria-labelledby="blick-titel">
  <h2 id="blick-titel">Auf einen Blick</h2>
  <ul>
    {#each blick as b (b.name)}
      <li class={b.ton ? `blick--${b.ton}` : undefined}>
        <span class="sg-meta">{b.name}</span>
        <strong>{b.wert}</strong>
        {#if b.text}<span class="sg-meta">{b.text}</span>{/if}
      </li>
    {/each}
  </ul>
</section>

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
      {@const hw = z.hardware}
      {@render abschnitt('Gerät', [
        ...geraetZeilen(z.geraet, z.ramGesamtMb),
        {
          k: 'Software',
          v: `Agent ${z.version ?? '–'} · Image ${data.system.imageVersion ?? data.system.image ?? '–'}`,
          m: data.system.agentVeraltet
            ? 'Agent älter als das Image – Image aus dem aktuellen Stand neu bauen'
            : '',
          ton: data.system.agentVeraltet ? 'warn' : '',
        },
        z.start
          ? {
              k: 'Laufzeit',
              v: dauerText(z.laufzeitS),
              m: `seit ${datumZeit(z.start.zeit)} · ${START_GRUND[z.start.grund] ?? z.start.grund}`,
            }
          : {
              k: 'Laufzeit',
              v: dauerText(z.laufzeitS),
              m: 'Startgrund noch nicht gemeldet',
            },
        z.uhrAbweichungS === null
          ? fehlt('Uhr')
          : Math.abs(z.uhrAbweichungS) <= v.uhrGrenze
            ? { k: 'Uhr', v: 'Synchron', m: `Abweichung ${uhrText(z.uhrAbweichungS)}`, ton: 'ok' }
            : {
                k: 'Uhr',
                v: `Weicht um ${uhrText(z.uhrAbweichungS)} ab`,
                m: 'Zeitpläne und Zertifikate brauchen eine genaue Uhr',
                ton: 'warn',
              },
        !z.hdmi
          ? fehlt('Bildschirm-Signal')
          : z.hdmi.verbunden
            ? {
                k: 'Bildschirm-Signal',
                v: z.hdmi.modell ? `Verbunden: ${z.hdmi.modell}` : 'Verbunden',
                m: z.hdmi.modus ?? '',
                ton: 'ok',
              }
            : {
                k: 'Bildschirm-Signal',
                v: 'Display aus oder nicht angeschlossen',
                m: 'Strom, Kabel und Eingang am Bildschirm prüfen. Bis es wieder da ist, startet der Player die Anzeige nicht neu.',
                ton: 'warn',
              },
        steuerungZeile(z.display.steuerung),
        eingangZeile(
          z.display.eingangSoll,
          z.display.korrektur,
          z.display.steuerung?.art === 'mdc',
        ),
        secureBootZeile(z.hardware?.secureBoot),
        datenZeile(z.hardware?.daten),
        { k: 'Anzeige', v: data.system.montage, m: data.system.aufloesung },
      ])}
      {@render abschnitt('Hardware jetzt', [
        z.temperatur === null
          ? fehlt('Temperatur')
          : {
              k: 'Temperatur',
              v: `${f0(z.temperatur)} °C`,
              m: `Warnung ab ${v.temperaturGrenze} °C · ${
                hw?.drosselungen
                  ? `${zahlDe(hw.drosselungen)}× gedrosselt seit dem Start${hw.taktProzent !== null ? `, Takt jetzt ${zahlDe(hw.taktProzent)} %` : ''}`
                  : hw
                    ? 'keine Drosselung'
                    : 'Drosselung noch nicht gemeldet'
              }`,
              ton: z.temperatur >= v.temperaturGrenze ? 'warn' : '',
            },
        z.speicher === null
          ? fehlt('Speicher')
          : {
              k: 'Speicher',
              v: speicherText(z.speicher, z.speicherFreiGb) ?? '–',
              m: `${z.speicherFreiGb !== null ? `${zahlDe(z.speicherFreiGb)} GB frei · ` : ''}Warnung über 90 %`,
              ton: z.speicher > 90 ? 'warn' : '',
            },
        z.ram === null
          ? fehlt('Arbeitsspeicher')
          : {
              k: 'Arbeitsspeicher',
              v: ramText(z.ram, z.ramGesamtMb) ?? '–',
              m: z.ramGesamtMb === null ? 'Größe noch nicht gemeldet' : '',
            },
        z.cpu === null
          ? fehlt('CPU-Last')
          : {
              k: 'CPU-Last',
              v: `${f0(z.cpu)} %`,
              m:
                z.cpuKerne === null
                  ? 'Kerne noch nicht gemeldet'
                  : `${z.cpuKerne} ${z.cpuKerne === 1 ? 'Kern' : 'Kerne'} · Last der letzten Minute`,
            },
        !hw
          ? fehlt('Datenträger')
          : {
              k: 'Datenträger',
              v: hw.ssd
                ? hw.ssd.gesund
                  ? hw.ssd.verschleissProzent !== null
                    ? `SSD in Ordnung · Verschleiß ${zahlDe(hw.ssd.verschleissProzent)} %`
                    : 'SSD in Ordnung'
                  : 'SSD meldet Fehler (SMART)'
                : hw.ioFehler || hw.dateisystemFehler
                  ? 'Fehler gemeldet'
                  : 'In Ordnung',
              m: [
                hw.ioFehler
                  ? `${zahlDe(hw.ioFehler)} Lese-/Schreibfehler`
                  : 'keine Lese-/Schreibfehler',
                hw.dateisystemFehler ? 'Dateisystem meldet Fehler' : '',
                hw.ssd ? `${zahlDe(hw.ssd.medienfehler ?? 0)} Medienfehler` : '',
                hw.wurzelSchreibgeschuetzt === false
                  ? 'System nicht schreibgeschützt'
                  : hw.wurzelSchreibgeschuetzt
                    ? 'System schreibgeschützt'
                    : '',
              ]
                .filter(Boolean)
                .join(' · '),
              ton:
                (hw.ssd && !hw.ssd.gesund) ||
                hw.ioFehler ||
                hw.dateisystemFehler ||
                hw.wurzelSchreibgeschuetzt === false
                  ? 'warn'
                  : 'ok',
            },
      ])}
      <section class="abschnitt" aria-labelledby="prozesse-titel">
        <div class="abschnitt-kopf">
          <h3 id="prozesse-titel">Größte Programme</h3>
          {#if data.darfSteuern}
            <form method="POST" action="?reiter=system&/befehl" use:enhance>
              <button class="sg-btn sg-btn--secondary" name="befehl" value="prozesse">
                <Icon fuer="Prozesse anzeigen" />Prozesse anzeigen
              </button>
            </form>
          {/if}
        </div>
        {#if data.prozesse?.zeilen}
          <table class="prozesse">
            <caption class="sg-meta">
              Gemessen {datumZeit(data.prozesse.zeit)} über 2 Sekunden · gleiche Programme zusammengefasst
            </caption>
            <thead>
              <tr>
                <th scope="col">Programm</th>
                <th scope="col" class="zahl">Arbeitsspeicher</th>
                <th scope="col" class="zahl">CPU</th>
              </tr>
            </thead>
            <tbody>
              {#each data.prozesse.zeilen as p (p.name)}
                <tr>
                  <th scope="row">
                    {p.name}{#if p.anzahl > 1}<span class="sg-meta">
                        · {p.anzahl} Prozesse
                      </span>{/if}
                  </th>
                  <td class="zahl">{p.ramMb.toLocaleString('de-DE')} MB</td>
                  <td class="zahl">{p.cpu.toLocaleString('de-DE')} %</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="sg-meta">
            Zeigt, welche Programme Arbeitsspeicher und CPU belegen. Noch nicht abgefragt. Bleibt
            die Last 5 Minuten über 90 %, steht die Liste von selbst unter „Ereignisse“.
          </p>
        {/if}
      </section>
      <section class="abschnitt" aria-labelledby="verlauf-titel">
        <div class="abschnitt-kopf">
          <h3 id="verlauf-titel">Verlauf</h3>
          {@render zeitraumWahl()}
        </div>
        <Erreichbarkeit
          streifen={data.erreichbar.streifen.map((x) => ({ ...x, ab: new Date(x.ab) }))}
          tage7={data.erreichbar.tage7}
          stunden24={data.erreichbar.stunden24}
          zeitraum={data.zeitraum}
        />
        <div class="kurven">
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
            bereich={[0, 100]}
            schwelle={90}
            schwelleText="Warnung über 90 %"
          />
          <Verlauf
            id="ram"
            titel="Arbeitsspeicher"
            einheit="%"
            punkte={punkte('ram')}
            von={new Date(v.von)}
            bis={new Date(v.bis)}
            zeitraum={data.zeitraum}
            bereich={[0, 100]}
          />
          <Verlauf
            id="cpu"
            titel="CPU-Last"
            einheit="%"
            punkte={punkte('cpu')}
            von={new Date(v.von)}
            bis={new Date(v.bis)}
            zeitraum={data.zeitraum}
            bereich={[0, 100]}
          />
        </div>
      </section>
    {:else if data.reiter === 'netzwerk'}
      {@const n = data.netz}
      {@const ns = z.netzStand}
      {@const guete = signalGuete(z.signal, v.signalGrenze)}
      {@render abschnitt('Verbindung', [
        !n.art
          ? fehlt('Art')
          : {
              k: 'Art',
              v: n.ssid ? `${n.art} „${n.ssid}“` : n.art,
              m: [
                n.geschwindigkeit,
                ns?.wlanMhz ? band(ns.wlanMhz) : '',
                ns?.wlanKanal ? `Kanal ${ns.wlanKanal}` : '',
              ]
                .filter(Boolean)
                .join(' · '),
            },
        ...(z.signal === null
          ? []
          : [
              {
                k: 'Signal',
                v: `${zahlDe(z.signal)} dBm · ${guete}`,
                m: `gut ab −67 dBm · schwach unter ${zahlDe(v.signalGrenze)} dBm`,
                ton: guete === 'schwach' ? 'warn' : guete === 'gut' ? 'ok' : '',
              },
            ]),
        {
          k: 'Adresse',
          v: n.adresse ?? '–',
          m: [
            n.router ? `Router ${n.router}` : '',
            n.schnittstelle ? `Schnittstelle ${n.schnittstelle}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        },
        ns?.dnsOk === true
          ? {
              k: 'Namensauflösung',
              v: 'funktioniert',
              m: ns.dnsMs !== null ? `${zahlDe(ns.dnsMs)} ms` : '',
              ton: 'ok',
            }
          : ns?.dnsOk === false
            ? {
                k: 'Namensauflösung',
                v: 'Fehlgeschlagen',
                m: 'Der Player findet den Server nicht über seinen Namen.',
                ton: 'warn',
              }
            : fehlt('Namensauflösung'),
        n.vpn
          ? { k: 'VPN', v: n.vpn, m: n.vpnAdresse ?? '', ton: n.vpnFehler ? 'warn' : '' }
          : { k: 'VPN', v: '–', m: '' },
      ])}
      {@render abschnitt('Qualität · 24 Stunden', [
        n.latenz24
          ? {
              k: 'Latenz zum Gateway',
              v: `${f0(n.latenz24.mittel)} ms im Mittel`,
              m: `höchstens ${f0(n.latenz24.max)} ms${z.latenzMs !== null ? ` · jetzt ${f0(z.latenzMs)} ms` : ''}`,
            }
          : {
              k: 'Latenz zum Gateway',
              v: z.latenzMs === null ? '–' : `${f0(z.latenzMs)} ms`,
              m: '',
            },
        z.verlustProzent === null
          ? { k: 'Paketverlust', v: '–', m: 'letzte 10 Minuten' }
          : {
              k: 'Paketverlust',
              v: `${zahlDe(z.verlustProzent)} %`,
              m: 'letzte 10 Minuten · Warnung über 5 %',
              ton: z.verlustProzent > 5 ? 'warn' : '',
            },
        ns
          ? ns.abbrueche2h === null
            ? {
                k: 'Verbindungsabbrüche',
                v: zahlDe(ns.abbrueche24h),
                m: 'Zählung vor Agent 0.107.0 unzuverlässig (ruhige Verbindungen endeten nach 90 s)',
              }
            : {
                k: 'Verbindungsabbrüche',
                v: `${zahlDe(ns.abbrueche2h)} in 2 Std. · ${zahlDe(ns.abbrueche24h)} in 24 Std.`,
                m: 'ohne Neustarts des Servers · Warnung über 12 in 2 Std.',
                ton: ns.abbrueche2h > 12 ? 'warn' : '',
              }
          : fehlt('Verbindungsabbrüche'),
      ])}
      {@render abschnitt('Kopplung', [
        {
          k: 'Zertifikat',
          v: n.gueltigBis ? `gültig bis ${datum(n.gueltigBis)}` : '–',
          m: n.erneuerungAb ? `erneuert sich ab ${datum(n.erneuerungAb)} selbst` : '',
        },
        { k: 'Gerätekennung', v: n.kennung ?? '–', m: '', code: true },
        { k: 'Gekoppelt', v: datumZeit(n.gekoppeltAm), m: '' },
      ])}
      <section class="abschnitt" aria-labelledby="verlauf-titel">
        <div class="abschnitt-kopf">
          <h3 id="verlauf-titel">Verlauf</h3>
          {@render zeitraumWahl()}
        </div>
        <div class="kurven">
          <Verlauf
            id="latenz"
            titel="Latenz zum Gateway"
            einheit="ms"
            punkte={punkte('latenz')}
            von={new Date(v.von)}
            bis={new Date(v.bis)}
            zeitraum={data.zeitraum}
          />
          {#if z.signal !== null || punkte('signal').some((p) => p.wert !== null)}
            <Verlauf
              id="signal"
              titel="WLAN-Signal"
              einheit="dBm"
              punkte={punkte('signal')}
              von={new Date(v.von)}
              bis={new Date(v.bis)}
              zeitraum={data.zeitraum}
              schwelle={v.signalGrenze}
              schwelleText={`schwach unter ${v.signalGrenze} dBm`}
            />
          {/if}
          {#if punkte('abbrueche').some((p) => p.wert !== null)}
            <Verlauf
              id="abbrueche"
              titel="Verbindungsabbrüche (je 2 Std.)"
              einheit="Abbrüche"
              punkte={punkte('abbrueche')}
              von={new Date(v.von)}
              bis={new Date(v.bis)}
              zeitraum={data.zeitraum}
              schwelle={12}
              schwelleText="Warnung über 12"
            />
          {/if}
        </div>
      </section>
    {:else if data.reiter === 'wiedergabe'}
      {@const w = data.wiedergabe}
      {@const g = z.gesundheit}
      {@const s = z.syncStand}
      {@render abschnitt('Jetzt', [
        {
          k: 'Anzeige',
          v: w.playlist ? `${w.zustand ?? 'spielt'} „${w.playlist}“` : (w.zustand ?? '–'),
          m: w.folie && w.folien ? `Folie ${w.folie} von ${w.folien}` : '',
        },
        w.folieSeit
          ? { k: 'Letzter Folienwechsel', v: datumZeit(w.folieSeit), m: '' }
          : fehlt('Letzter Folienwechsel'),
        g?.bild
          ? {
              k: 'Bildprüfung',
              v: g.bild.zustand === 'ok' ? 'In Ordnung' : BILD_TEXT[g.bild.zustand],
              m: `geprüft ${datumZeit(g.bild.geprueft)} · alle 2 Minuten`,
              ton: g.bild.zustand === 'ok' ? 'ok' : 'warn',
            }
          : g
            ? {
                k: 'Bildprüfung',
                v: 'Bild noch nicht geprüft',
                m: 'prüft alle 2 Minuten, solange Inhalt läuft und ein Display erkannt ist',
                ton: 'fehlt',
              }
            : fehlt('Bildprüfung', 'prüft alle 2 Minuten auf schwarz oder hängend'),
        g
          ? {
              k: 'Oberfläche',
              v: `${zahlDe(g.uiNeustarts)} ${g.uiNeustarts === 1 ? 'Neustart' : 'Neustarts'} · ${zahlDe(g.uiFehler)} Fehler`,
              m: `${zahlDe(g.bilderVerworfen)} verworfene Video-Bilder · seit dem Start`,
              ton: g.uiNeustarts || g.uiFehler ? 'warn' : '',
            }
          : fehlt('Oberfläche', 'Neustarts und Skriptfehler seit dem Start'),
      ])}
      {@render abschnitt('Inhalte', [
        {
          k: 'Stand',
          v: SYNC[z.sync],
          m: z.neuerStandSeit
            ? `neuer Stand seit ${datumZeit(z.neuerStandSeit)} · Server ${kurz(w.manifestServer)}, Player ${kurz(w.manifestPlayer)}`
            : w.manifestServer && w.manifestServer === w.manifestPlayer
              ? `Player und Server haben ${kurz(w.manifestServer)}`
              : `Server ${kurz(w.manifestServer)} · Player ${kurz(w.manifestPlayer)}`,
          ton: z.sync === 'aktuell' ? 'ok' : '',
        },
        ...(z.sync === 'laedt' && s?.problem
          ? [{ k: 'Problem', v: 'Neuer Stand nicht übernommen', m: s.problem, ton: 'warn' }]
          : []),
        s?.letzterAbgleich
          ? {
              k: 'Letzter Abgleich',
              v: datumZeit(s.letzterAbgleich),
              m:
                s.offenDateien > 0
                  ? `noch ${zahlDe(s.offenDateien)} ${s.offenDateien === 1 ? 'Datei' : 'Dateien'} (${mb(s.offenBytes)}) zu laden`
                  : '',
            }
          : fehlt('Letzter Abgleich'),
        s
          ? {
              k: 'Prüfsummenfehler',
              v: s.pruefsummenfehler ? `${zahlDe(s.pruefsummenfehler)} verworfen` : 'keine',
              m: `seit dem Start${s.letzterFehler ? ` · zuletzt ${s.letzterFehler}…` : ''}`,
              ton: s.pruefsummenfehler ? 'warn' : '',
            }
          : fehlt('Prüfsummenfehler'),
      ])}
      {@render abschnitt('Update', [
        { k: 'Ring', v: String(z.ring), m: '' },
        w.updateVersion
          ? {
              k: 'Version',
              v: `${w.updateVersion} ${UPDATE_TEXT[w.updateZustand ?? ''] ?? w.updateZustand ?? ''}`,
              m: updateWiderspruch ? `der Agent meldet aber ${z.version}` : '',
              ton: updateWiderspruch || w.updateZustand === 'fehler' ? 'warn' : '',
            }
          : { k: 'Version', v: 'keine Rückmeldung', m: '' },
        w.agentUpdateVersion
          ? {
              k: 'Agent-Paket',
              v: `${w.agentUpdateVersion} ${UPDATE_TEXT[w.agentUpdateZustand ?? ''] ?? w.agentUpdateZustand ?? ''}`,
              m: '',
              ton:
                w.agentUpdateZustand === 'fehler' || w.agentUpdateZustand === 'zurueckgesetzt'
                  ? 'warn'
                  : '',
            }
          : { k: 'Agent-Paket', v: 'keines', m: 'läuft mit dem Agent aus dem Image' },
      ])}
      {#if z.updateJetzt}
        <p class="sg-meta">
          Update {z.updateJetzt} wartet auf das Nacht-Fenster. Sofort einspielen kannst du es unter
          <a href="/verwaltung/updates">Verwaltung › Updates</a>.
        </p>
      {/if}
    {:else}
      <nav class="reiter" aria-label="Ereignisse filtern">
        {#each ART_FILTER as [wert, text] (wert)}
          <a
            class="sg-pill"
            href={`?reiter=ereignisse&art=${wert}`}
            aria-current={data.art === wert ? 'page' : undefined}
          >
            {text} <span class="anzahl">{data.anzahl[wert]}</span>
          </a>
        {/each}
      </nav>
      {#if data.ereignisse.length === 0}
        <p class="sg-meta">
          {data.art === 'alle'
            ? 'Keine Ereignisse in den letzten 14 Tagen.'
            : 'Keine Ereignisse für diesen Filter.'}
        </p>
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
                <td class="zahl">{datumZeit(e.zeit)}</td>
                <td>
                  <span
                    class="art"
                    class:art--fehler={e.fehler}
                    class:art--befehl={!e.fehler && e.art === 'Befehl'}
                  >
                    {e.art}
                  </span>
                </td>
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
          <a
            class="sg-btn sg-btn--secondary"
            href={`/bildschirme/${z.id}/diagnose/logs/${data.logs.id}`}
            download
          >
            <Icon fuer="Herunterladen" />Herunterladen
          </a>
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
        <div class="screenshot-rahmen">
          <Geraet meldet={z.status === 'online' || z.status === 'warnung'}>
            <img
              class="screenshot"
              src={`/bildschirme/${z.id}/diagnose/screenshot/${data.screenshot.id}`}
              alt={`Screenshot von ${z.name}, ${datumZeit(data.screenshot.zeit)}`}
            />
          </Geraet>
        </div>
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
        <h3>Prüfen</h3>
        <form method="POST" action={`?reiter=${data.reiter}&/befehl`} class="knoepfe" use:enhance>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="selbsttest">
            <Icon fuer="Selbsttest" />Selbsttest
          </button>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="display_pruefen">
            <Icon fuer="Display prüfen" />Display prüfen
          </button>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="identifizieren">
            <Icon fuer="Identifizieren" />Identifizieren
          </button>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="testbild">
            <Icon fuer="Testbild" />Testbild
          </button>
          <button class="sg-btn sg-btn--secondary" name="befehl" value="prozesse">
            <Icon fuer="Prozesse anzeigen" />Prozesse anzeigen
          </button>
        </form>
        <h3>Eingreifen</h3>
        <div class="knoepfe">
          <form method="POST" action={`?reiter=${data.reiter}&/befehl`} use:enhance>
            <button class="sg-btn sg-btn--secondary" name="befehl" value="neu_laden">
              <Icon fuer="Seite neu laden" />Seite neu laden
            </button>
          </form>
          {#if z.display.steuerbar}
            <form method="POST" action={`?reiter=${data.reiter}&/befehl`} use:enhance>
              {#if z.display.aus}
                <button class="sg-btn sg-btn--secondary" name="befehl" value="display_an">
                  <Icon fuer="Display an" />Display an
                </button>
              {:else}
                <button class="sg-btn sg-btn--secondary" name="befehl" value="display_aus">
                  <Icon fuer="Display aus" />Display aus
                </button>
              {/if}
            </form>
          {/if}
          <Bestaetigen
            knopf="Player neu starten"
            titel="Player neu starten?"
            text={`${z.name} ist etwa eine Minute schwarz und spielt danach den letzten Stand weiter.`}
            bestaetigen="Neu starten"
            action={`?reiter=${data.reiter}&/befehl`}
          >
            <input type="hidden" name="befehl" value="neu_starten" />
          </Bestaetigen>
        </div>
        <p class="sg-meta">
          Der Selbsttest prüft DNS, Uhr, Speicher, Bildschirm-Signal, Zertifikat und Inhalte.
          „Display prüfen“ stellt fest, ob der Player das Display über RS232 (Samsung MDC) oder
          HDMI-CEC steuern kann; das macht er sonst nur einmal nach dem Start. Jede Aktion steht mit
          Person und Zeit im Protokoll. Vor Ort helfen die
          <a href="/handbuch/bildschirme.geraete-info">Geräte-Info</a> (Strg+Alt+I) und die
          <a href="/handbuch/bildschirme.notfall-konsole">Notfall-Konsole</a> (Strg+Alt+F9).
          {#if !z.display.steuerbar}
            Display aus/an gibt es nur, wenn der Player das Display über RS232 oder HDMI-CEC steuern
            kann.{/if}
        </p>
      {:else}
        <p class="sg-meta">Kein aktives Gerät.</p>
      {/if}
      {#if data.displayPruefung?.punkte}
        <h3>Letzte Display-Prüfung · {datumZeit(data.displayPruefung.zeit)}</h3>
        <ul class="pruefungen">
          {#each data.displayPruefung.punkte as p, i (i)}
            <li class:fehler={!p.ok}>
              <Icon name={p.ok ? 'check' : 'x'} /><span class="vh">
                {p.ok ? 'Bestanden:' : 'Fehlgeschlagen:'}
              </span>{p.text}
            </li>
          {/each}
        </ul>
      {/if}
      {#if data.selbsttest?.punkte}
        <h3>Letzter Selbsttest · {datumZeit(data.selbsttest.zeit)}</h3>
        <ul class="pruefungen">
          {#each data.selbsttest.punkte as p, i (i)}
            <li class:fehler={!p.ok}>
              <Icon name={p.ok ? 'check' : 'x'} /><span class="vh">
                {p.ok ? 'Bestanden:' : 'Fehlgeschlagen:'}
              </span>{p.text}
            </li>
          {/each}
        </ul>
      {/if}
      {#if data.befehle.length}
        <h3>Letzte Befehle</h3>
        <ul class="befehle">
          {#each data.befehle as x (x.id)}
            {@const unbekannt = x.status === 'fehler' && x.meldung === UNBEKANNT}
            <li>
              <strong>{BEFEHL_TEXT[x.art]}</strong> ·
              {#if unbekannt}<span class="ton-warn">Nicht unterstützt</span>{:else}{ERGEBNIS_TEXT[
                  x.status
                ]}{/if}
              <span class="sg-meta block">
                {datumZeit(x.erstellt_am)}{#if unbekannt}
                  · der Agent kennt den Befehl nicht – bitte aktualisieren{:else if x.meldung && !selbsttestZeile(x.meldung) && x.art !== 'prozesse'}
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
  }
  .zeitraum a {
    text-decoration: none;
  }
  .zeitraum a[aria-current='page'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .blick h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--type-label-size);
  }
  .blick ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-2);
  }
  .blick li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    overflow-wrap: anywhere;
  }
  .blick li.blick--ok {
    background: var(--success-soft);
  }
  .blick li.blick--warn {
    background: var(--warning-soft);
  }
  .abschnitt {
    border-top: 1px solid var(--line);
    padding: var(--space-3) 0 var(--space-2);
  }
  .abschnitt:first-of-type {
    border-top: 0;
    padding-top: 0;
  }
  .abschnitt h3 {
    margin: 0 0 var(--space-2);
  }
  .abschnitt-kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
  .abschnitt-kopf h3 {
    margin: 0;
  }
  .kurven {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
    gap: 0 var(--space-3);
  }
  .ton-ok {
    color: var(--success);
    font-weight: 600;
  }
  .ton-warn {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .ton-fehlt {
    color: var(--ink-muted);
    font-style: italic;
  }
  .anzahl {
    font-variant-numeric: tabular-nums;
    color: inherit;
  }
  .zahl {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .art {
    display: inline-block;
    padding: 2px var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
    font-size: var(--type-chip-size);
    font-weight: 600;
  }
  .art--fehler {
    background: var(--danger-soft);
    color: var(--danger-ink);
  }
  .art--befehl {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .prozesse {
    width: 100%;
  }
  .prozesse caption {
    text-align: left;
    margin-bottom: var(--space-1);
  }
  .prozesse th[scope='row'] {
    font-weight: 600;
  }
  .pruefungen {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .pruefungen li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .pruefungen li.fehler {
    color: var(--danger-ink);
    font-weight: 600;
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
  .screenshot-rahmen {
    padding: var(--space-4) var(--space-2);
  }
  .screenshot {
    display: block;
    width: 100%;
    height: auto;
    background: var(--preview-ground);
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
