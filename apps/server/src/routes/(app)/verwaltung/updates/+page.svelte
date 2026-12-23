<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { schutz } from '#lib/verlassen.svelte.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  // Image updates (spec 6.6): upload with progress, check, release by ring, and the state of
  // every screen – live over Server-Sent Events (decision 12/2026).
  import { invalidateAll } from '$app/navigation';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { onDestroy, onMount, tick, untrack, type ComponentProps } from 'svelte';
  import Pruefsumme from '#lib/components/Pruefsumme.svelte';
  import { lage } from '#lib/lage.ts';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import {
    aelter,
    andereVersion,
    anzeigeZustand,
    fortschrittText,
    groesseText,
    inArbeit,
    istAgentPaket,
    istReleaseVersion,
    istProblem,
    prozent,
    rang,
    rate,
    versionAusName,
    versionFehler,
    zaehlen,
    zeigtMeldezeit,
    zielVersion,
  } from '#lib/update-live.ts';
  import { bauVorschlag } from '#lib/versionen.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  type Chip = ComponentProps<typeof StatusChip>['status'];
  const PRUEFUNG: Record<string, { status: Chip; text: string }> = {
    pruefen: { status: 'nie_verbunden', text: 'Wird geprüft' },
    ok: { status: 'online', text: 'Geprüft' },
    fehler: { status: 'offline', text: 'Fehler' },
  };
  const STAND: Record<string, { status: Chip; text: string }> = {
    wartet: { status: 'nie_verbunden', text: 'Wartet' },
    laedt: { status: 'laeuft', text: 'Lädt' },
    bereit: { status: 'laeuft', text: 'Bereit' },
    einspielen: { status: 'warnung', text: 'Spielt ein' },
    pruefung: { status: 'laeuft', text: 'Wird geprüft' },
    aktuell: { status: 'online', text: 'Aktuell' },
    noetig: { status: 'warnung', text: 'Update nötig' },
    fehler: { status: 'offline', text: 'Fehler' },
    zurueckgesetzt: { status: 'offline', text: 'Zurückgesetzt' },
  };
  const RING: Record<number, string> = {
    0: 'Ring 0 (Staging)',
    1: 'Ring 1 (Pilot)',
    2: 'Ring 2 (alle)',
  };
  const zahl = new Intl.NumberFormat('de-DE');

  // Release dialog: effect and warning follow the chosen ring.
  let freigabeWahl = $state<Record<string, string>>({});
  type Art = PageData['updates'][number]['art'];
  /** Same version as image and as agent package: both have their own release. */
  const schluessel = (u: { art: Art; version: string }) => `${u.art}-${u.version}`;
  /** „0.136.0“ or „Agent 0.136.0“ */
  const nameVon = (u: { art: Art; version: string }) =>
    u.art === 'agent' ? `Agent ${u.version}` : u.version;
  const wahlVon = (u: { art: Art; version: string; ring: number | null }) =>
    freigabeWahl[schluessel(u)] ?? (u.ring === null ? 'zurueck' : String(u.ring));
  const NUR_AGENT = ' Nur der Agent startet neu, nicht das Gerät.';
  function freigabeWirkung(wahl: string, art: Art): string {
    if (wahl === 'zurueck')
      return 'Player, die das Update noch nicht haben, laden es nicht mehr; eingespielte bleiben.';
    const r = Number(wahl);
    const wer = r === 0 ? RING[0] : `Ring 0 bis ${r}`;
    return `Die Player in ${wer} laden das Update und spielen es im Nacht-Fenster ein.${art === 'agent' ? NUR_AGENT : ''}`;
  }
  function freigabeWarnung(
    u: { ring: number | null; warnungen: Partial<Record<number, string>> },
    wahl: string,
  ): string | undefined {
    if (wahl === 'zurueck') return undefined;
    const bis = Number(wahl);
    const texte: string[] = [];
    for (let r = (u.ring ?? -1) + 1; r <= bis; r++) {
      const w = u.warnungen[r];
      if (w) texte.push(`Für ${RING[r]}: ${w}`);
    }
    return texte.length ? texte.join(' ') : undefined;
  }

  // Live state: the page data, replaced by every event of the server.
  type Stand = Pick<PageData, 'pruefungen' | 'updates' | 'bildschirme'>;
  let live = $state<Stand | null>(null);
  const d = $derived(live ?? data);
  let verbindung = $state<'verbindet' | 'live' | 'getrennt'>('verbindet');
  type Bildschirm = Stand['bildschirme'][number];
  type UpdateStand = Bildschirm['agent'];
  /** Last progress per screen, for the speed (not shown, so not reactive). */
  const vorher: Record<string, { bytes: number; zeit: number }> = {};
  let raten = $state<Record<string, number | null>>({});

  function uebernehmen(neu: Stand) {
    const r: Record<string, number | null> = {};
    const staende = neu.bildschirme.flatMap((b) => [
      { id: b.id, s: b as UpdateStand },
      { id: `${b.id}-agent`, s: b.agent },
    ]);
    for (const { id, s } of staende) {
      if (s.zustand !== 'laedt' || s.bytes === null || !s.seit) {
        delete vorher[id];
        continue;
      }
      const jetzt = { bytes: s.bytes, zeit: Date.parse(s.seit) };
      const alt = vorher[id];
      if (alt && alt.zeit === jetzt.zeit) {
        r[id] = raten[id] ?? null;
        continue;
      }
      r[id] = rate(alt, jetzt) ?? raten[id] ?? null;
      vorher[id] = jetzt;
    }
    raten = r;
    live = neu;
  }

  let quelle: EventSource | null = null;
  onMount(() => {
    quelle = new EventSource('/verwaltung/updates/ereignisse');
    quelle.onopen = () => (verbindung = 'live');
    quelle.onerror = () => (verbindung = 'getrennt');
    quelle.addEventListener('stand', (e) => {
      verbindung = 'live';
      uebernehmen(JSON.parse((e as MessageEvent<string>).data) as Stand);
    });
    return () => quelle?.close();
  });
  // Actions (release, ring) reload the page data: the live state follows the next event.
  $effect(() => {
    void data;
    live = null;
  });

  // Build from the admin UI: refresh every 5 s while a build waits or runs.
  const bauOffen = $derived(
    data.bau.auftraege.find((b) => b.status === 'wartet' || b.status === 'laeuft') ?? null,
  );
  const bauFertig = $derived(
    data.bau.auftraege.filter((b) => b.status === 'fertig' || b.status === 'fehler').slice(0, 3),
  );
  const gebaut = (art: Art) =>
    data.updates.some((u) => u.art === art && u.version === data.bau.version);
  // Build as a panel like the upload; a build that waits or runs is always shown. Open for an
  // hour after a build with a stick or an error, so that is not missed, and when coming back from the login.
  let bauOffenGeklickt = $state(
    untrack(
      () =>
        page.url.searchParams.get('stick') === 'anmelden' ||
        data.bau.auftraege.some(
          (b) =>
            (b.status === 'fehler' || b.installerDatei) &&
            b.beendetAm &&
            Date.now() - new Date(b.beendetAm).getTime() < 60 * 60_000,
        ),
    ),
  );
  $effect(() => {
    if (bauOffen) bauOffenGeklickt = true;
  });
  const bauZeigen = $derived(bauOffenGeklickt || bauOffen !== null);
  onMount(() => {
    if (location.hash !== '#bau-titel') return;
    bauOffenGeklickt = true;
    void tick().then(() => document.getElementById('bau-titel')?.scrollIntoView());
  });
  const updateDa = $derived(gebaut('image'));
  const agentDa = $derived(gebaut('agent'));
  /** Ticked in the build form: only what the players lack. */
  const vorschlag = $derived(bauVorschlag(data.updates, data.mindest));
  const stickHinweis = $derived(page.url.searchParams.get('stick') === 'anmelden');
  // The stick needs a login from the last 15 minutes. The page counts down and switches to
  // „Neu anmelden zum Herunterladen“ a little early, so no click runs into a refusal (0.133.3).
  let stickAbgelaufen = $state(false);
  let stickBis = $state<Date | null>(null);
  $effect(() => {
    // 10 s early: a slightly fast or slow clock on this computer must not lead into a refusal
    const bis = new Date(data.bau.frischBis).getTime() - 10_000;
    const rest = bis - Date.now();
    stickAbgelaufen = !data.bau.frisch || rest <= 0;
    stickBis = stickAbgelaufen ? null : new Date(bis);
    if (stickAbgelaufen) return;
    const t = setTimeout(() => {
      stickAbgelaufen = true;
      stickBis = null;
    }, rest);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (!bauOffen) return;
    const t = setInterval(() => void invalidateAll(), 5000);
    return () => clearInterval(t);
  });
  const aufzaehlung = new Intl.ListFormat('de-DE');
  const uhrzeitFmt = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  });
  const uhrzeit = (d: Date | null) => (d ? uhrzeitFmt.format(new Date(d)) : '–');
  const gb = (b: number | null) =>
    b === null
      ? '–'
      : b >= 1e9
        ? `${(b / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB`
        : `${Math.max(1, Math.round(b / 1e6)).toLocaleString('de-DE')} MB`;

  // Upload (raw body, like media); the worker checks afterwards.
  let datei = $state<File | null>(null);
  let fortschritt = $state<{ bytes: number; gesamt: number; rate: number | null } | null>(null);
  $effect(() =>
    schutz.hinzufuegen(() =>
      fortschritt
        ? `Das Paket wird noch hochgeladen (${prozent(fortschritt.bytes, fortschritt.gesamt)} %). Beim Verlassen bricht der Upload ab.`
        : null,
    ),
  );
  let fehler = $state<string | null>(null);
  let zieht = $state(false);
  /** Checksum of the package just uploaded: its check is shown as steps. */
  let hochgeladen = $state<string | null>(null);
  let eingabe = $state<HTMLInputElement>();
  let anfrage: XMLHttpRequest | null = null;

  const version = $derived(datei ? versionAusName(datei.name) : null);
  const dateiArt = $derived<Art>(datei && istAgentPaket(datei.name) ? 'agent' : 'image');
  const vorhanden = $derived(
    version ? d.updates.some((u) => u.art === dateiArt && u.version === version) : false,
  );
  const juengste = $derived(
    d.updates.find((u) => u.art === dateiArt && u.ring !== null)?.version ?? null,
  );

  function waehlen(f: File | null) {
    datei = f;
    const v = f && versionAusName(f.name);
    fehler = null;
    hochgeladen = null;
    if (f && !f.name.toLowerCase().endsWith('.tar')) {
      fehler =
        'Das Paket heißt infobildschirme-update_<Version>.tar oder infobildschirme-agent_<Version>.tar.';
    } else if (v && !istReleaseVersion(v)) {
      fehler = versionFehler(v);
    } else if (f && f.size > data.grenzeMb * 1048576) {
      fehler = `Das Paket ist größer als ${zahl.format(data.grenzeMb)} MB.`;
    }
  }
  function fallen(ev: DragEvent) {
    ev.preventDefault();
    zieht = false;
    if (fortschritt) return;
    const f = ev.dataTransfer?.files;
    if (f && f.length > 1) {
      fehler = 'Lade ein Paket nach dem anderen hoch.';
      return;
    }
    waehlen(f?.[0] ?? null);
  }

  function hochladen(e: SubmitEvent) {
    e.preventDefault();
    if (!datei) {
      fehler = 'Wähle das Paket aus dem Bau aus.';
      return;
    }
    if (fehler) return;
    const f = datei;
    const xhr = new XMLHttpRequest();
    anfrage = xhr;
    let letzte = { bytes: 0, zeit: performance.now() };
    xhr.open('POST', `/verwaltung/updates/hochladen?${new URLSearchParams({ name: f.name })}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable) return;
      const jetzt = { bytes: ev.loaded, zeit: performance.now() };
      const r =
        jetzt.zeit - letzte.zeit >= 1000 ? rate(letzte, jetzt) : (fortschritt?.rate ?? null);
      if (jetzt.zeit - letzte.zeit >= 1000) letzte = jetzt;
      fortschritt = { bytes: ev.loaded, gesamt: ev.total, rate: r };
    };
    xhr.onload = async () => {
      fortschritt = null;
      anfrage = null;
      if (xhr.status === 202) {
        try {
          hochgeladen = (JSON.parse(xhr.responseText) as { sha256?: string }).sha256 ?? null;
        } catch {
          hochgeladen = null;
        }
        datei = null;
        if (eingabe) eingabe.value = '';
        toast.show('Hochgeladen. Das Paket wird jetzt geprüft.');
        await invalidateAll();
      } else {
        let meldung = 'Hochladen fehlgeschlagen. Versuche es noch einmal.';
        try {
          meldung = (JSON.parse(xhr.responseText) as { fehler?: string }).fehler ?? meldung;
        } catch {
          if (xhr.status === 413) meldung = 'Das Paket ist zu groß.';
        }
        fehler = meldung;
      }
    };
    xhr.onerror = () => {
      fortschritt = null;
      anfrage = null;
      fehler = 'Keine Verbindung zum Server. Versuche es noch einmal.';
    };
    fortschritt = { bytes: 0, gesamt: f.size, rate: null };
    xhr.send(f);
  }
  function abbrechen() {
    anfrage?.abort();
    anfrage = null;
    fortschritt = null;
  }
  onDestroy(() => anfrage?.abort());

  /** The check of the package just uploaded, as steps. */
  const pruefung = $derived(
    hochgeladen ? (d.pruefungen.find((p) => p.sha256 === hochgeladen) ?? null) : null,
  );

  // Upload as a panel that opens on „Paket hochladen“; open while working on it.
  let hochladenOffen = $state(untrack(() => data.updates.length === 0));
  $effect(() => {
    if (datei || fortschritt || hochgeladen) hochladenOffen = true;
  });

  // The version in rollout: the youngest released one, per ring screens and stages, live.
  const rollout = $derived(d.updates.find((u) => u.art === 'image' && u.ring !== null) ?? null);
  // The agent package in rollout, unless the released image brings an equally new agent anyway.
  const agentRollout = $derived.by(() => {
    const a = d.updates.find((u) => u.art === 'agent' && u.ring !== null);
    if (!a) return null;
    const imImage = d.updates.some(
      (u) =>
        u.art === 'image' && u.ring !== null && u.ring >= a.ring! && !aelter(u.version, a.version),
    );
    return imImage ? null : a;
  });
  const rollouts = $derived([rollout, agentRollout].filter((u) => u !== null));
  /** Checked packages waiting for their first release. */
  const neue = $derived(d.updates.filter((u) => u.neu));
  type Rollout = Stand['updates'][number];
  const standVon = (b: Bildschirm, art: Art): UpdateStand => (art === 'agent' ? b.agent : b);
  function ringeVon(rollout: Rollout) {
    return ([0, 1, 2] as const).map((r) => {
      const liste = d.bildschirme.filter((b) => b.ring === r).map((b) => standVon(b, rollout.art));
      const v = rollout.version;
      const zahlen: Record<string, number> = {};
      for (const b of liste) {
        const z =
          b.update_version === v
            ? (b.zustand ?? 'wartet')
            : b.player_version === v ||
                (rollout.art === 'agent' && b.player_version && aelter(v, b.player_version))
              ? 'aktuell'
              : 'wartet';
        zahlen[z] = (zahlen[z] ?? 0) + 1;
      }
      const laden = liste.filter(
        (b) => b.update_version === v && b.zustand === 'laedt' && b.gesamt,
      );
      const geladen = laden.reduce((s, b) => s + (b.bytes ?? 0), 0);
      const gesamtBytes = laden.reduce((s, b) => s + (b.gesamt ?? 0), 0);
      const n = liste.length || 1;
      let x = 0;
      const teile = (
        [
          'aktuell',
          'pruefung',
          'bereit',
          'einspielen',
          'laedt',
          'fehler',
          'zurueckgesetzt',
        ] as const
      )
        .filter((art) => zahlen[art])
        .map((art) => {
          const breite = ((zahlen[art] ?? 0) / n) * 100;
          const t = { art, lage: { links: x, breite } };
          x += breite;
          return t;
        });
      const frei = rollout.ring !== null && rollout.ring >= r;
      const text = !frei
        ? 'noch nicht freigegeben'
        : Object.entries(zahlen)
            // the number above says how many are current
            .filter(([z]) => z !== 'aktuell')
            .map(([z, k]) =>
              z === 'laedt' && gesamtBytes > 0
                ? `${k} lädt (${prozent(geladen, gesamtBytes)} %)`
                : `${k} ${z === 'wartet' && k > 1 ? 'warten' : (STAND[z]?.text ?? z).toLowerCase()}`,
            )
            .join(' · ') || (liste.length ? '' : 'keine Bildschirme');
      return {
        ring: r,
        gesamt: liste.length,
        aktuell: zahlen.aktuell ?? 0,
        frei,
        fertig: frei && liste.length > 0 && (zahlen.aktuell ?? 0) === liste.length,
        naechster: rollout.ring !== null && r === rollout.ring + 1,
        teile,
        text,
      };
    });
  }
  const probleme = $derived(
    d.bildschirme.filter((b) =>
      rollouts.some((u) => {
        const s = standVon(b, u.art);
        return s.update_version === u.version && istProblem(s);
      }),
    ),
  );

  // Card „Versionsstände“: per part how many screens are current, and the next step if not.
  const teile = $derived(
    (['image', 'agent'] as const).map((art) => {
      const mindest = data.mindest[art];
      // an image brings the agent, too
      const pakete = d.updates.filter(
        (u) => (u.art === art || u.art === 'image') && !aelter(u.version, mindest),
      );
      const paket = pakete.find((u) => u.ring === 2) ?? pakete[0];
      return {
        art,
        mindest,
        ...zaehlen(
          d.bildschirme.map((b) => standVon(b, art)),
          mindest,
        ),
        schritt: !paket
          ? `${art === 'image' ? 'Update-Paket (Image)' : 'Agent-Paket'} bauen, dann in Ringen freigeben.`
          : paket.ring === 2
            ? 'Freigegeben, die Player laden es im Nacht-Fenster.'
            : `${paket.art === 'agent' ? 'Agent-Paket' : 'Image'} ${paket.version} in der Karte „Rollout“ oder unter „Versionen“ freigeben.`,
      };
    }),
  );

  // Filter and selection of „Stand je Bildschirm“
  const FILTER = [
    { wert: 'alle', text: 'Alle' },
    { wert: 'probleme', text: 'Probleme' },
    { wert: 'arbeit', text: 'In Arbeit' },
    { wert: 'ring0', text: 'Ring 0' },
    { wert: 'ring1', text: 'Ring 1' },
    { wert: 'ring2', text: 'Ring 2' },
  ] as const;
  let filter = $state<string>('alle');
  let gewaehlt = $state<string[]>([]);
  function passt(b: (typeof d.bildschirme)[number], f: string): boolean {
    if (f === 'alle') return true;
    if (f.startsWith('ring')) return b.ring === Number(f.slice(4));
    if (f === 'arbeit') return inArbeit(b) || inArbeit(b.agent);
    return istProblem(b) || istProblem(b.agent);
  }
  const anzahl = (f: string) => d.bildschirme.filter((b) => passt(b, f)).length;
  // Problems first. The order comes from loading the page, not from live events: a row must not
  // jump away under the mouse or while its dialog is open.
  const reihenfolge = $derived(
    new Map(
      data.bildschirme
        .map((b, i) => ({ id: b.id, r: rang(b, data.mindest), i }))
        .sort((a, b) => a.r - b.r || a.i - b.i)
        .map((x, i) => [x.id, i]),
    ),
  );
  const platz = (id: string) => reihenfolge.get(id) ?? reihenfolge.size;
  const sichtbar = $derived(
    d.bildschirme.filter((b) => passt(b, filter)).sort((a, b) => platz(a.id) - platz(b.id)),
  );
  // For „gemeldet …“ of a screen that seems stuck
  let uhr = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (uhr = Date.now()), 30_000);
    return () => clearInterval(t);
  });
  /** Version with open details (checksum, Secure Boot, release, delete). */
  let details = $state<string | null>(null);
  // after saving the ring the selection is done
  $effect(() => {
    if (form && 'toast' in form && form.toast?.startsWith('Ring')) gewaehlt = [];
  });

  function standText(s: Record<string, number>): string {
    const teile = Object.entries(s)
      .filter(([z]) => z !== 'aktuell')
      .map(([z, n]) => `${STAND[z]?.text ?? z}: ${n}`);
    return teile.length ? teile.join(', ') : '–';
  }
</script>

<svelte:head>
  <title>Updates – Verwaltung – Infobildschirme</title>
</svelte:head>

{#snippet rolloutZeile(u: Rollout)}
  <tr data-testid={u.art === 'agent' ? 'rollout-agent' : 'rollout'}>
    <th scope="row">
      {u.art === 'agent' ? 'Agent' : 'Image'}
      {u.version}
      <span class="sg-meta block">
        {u.art === 'agent' ? 'Agent und Anzeige, ohne Neustart' : 'ganzes System, mit Neustart'}
      </span>
    </th>
    {#each ringeVon(u) as r (r.ring)}
      <td data-label={RING[r.ring]}>
        {#if r.frei}
          <span class="ring__zahl">{r.aktuell} / {r.gesamt}</span>
          <span class="sg-meta">aktuell</span>
          <span class="leiste-teile" aria-hidden="true">
            {#each r.teile as t (t.art)}<span class={`teil teil--${t.art}`} use:lage={t.lage}
              ></span>{/each}
          </span>
          {#if !r.fertig}<span class="sg-meta block">{r.text}</span>{/if}
        {:else}
          <span class="sg-meta block">
            {r.naechster ? 'noch nicht freigegeben' : `erst nach Ring ${r.ring - 1}`}
          </span>
          {#if r.naechster}
            <Bestaetigen
              knopf={`Für Ring ${r.ring} freigeben`}
              titel={`${nameVon(u)} für ${RING[r.ring]} freigeben?`}
              text={`Die Player dieses Rings laden das Update und spielen es im Nacht-Fenster ein.${u.art === 'agent' ? NUR_AGENT : ''}`}
              warnung={u.warnungen[r.ring]}
              bestaetigen={u.warnungen[r.ring] ? 'Trotzdem freigeben' : 'Freigeben'}
              art="normal"
              action="?/freigeben"
            >
              <input type="hidden" name="art" value={u.art} />
              <input type="hidden" name="version" value={u.version} />
              <input type="hidden" name="ring" value={String(r.ring)} />
            </Bestaetigen>
          {/if}
        {/if}
      </td>
    {/each}
  </tr>
{/snippet}

{#snippet standZelle(b: Bildschirm, s: UpdateStand, art: Art)}
  {@const id = art === 'agent' ? `${b.id}-agent` : b.id}
  {@const zustand = anzeigeZustand(s, data.mindest[art])}
  {@const ziel = zielVersion(s)}
  {@const andere = andereVersion(s)}
  {@const laedt = zustand === 'laedt' && s.bytes !== null && s.gesamt ? s.gesamt : null}
  <div data-testid={`stand-${art}-${b.kuerzel}`}>
    <div class="stand">
      <span class="stand__version">
        {s.player_version ?? '–'}{#if ziel}<span class="pfeil" aria-hidden="true">→</span><span
            class="vh"
          >
            wird
          </span><strong>{ziel}</strong>{/if}
      </span>
      {#if zustand}
        <StatusChip
          status={STAND[zustand]?.status ?? 'nie_verbunden'}
          text={`${STAND[zustand]?.text ?? zustand}${laedt ? ` ${prozent(s.bytes ?? 0, laedt)} %` : ''}`}
        />
      {/if}
    </div>
    {#if laedt}
      <progress
        max={laedt}
        value={s.bytes ?? 0}
        aria-label={`${art === 'agent' ? 'Agent-Paket' : 'Image'} auf ${b.name} laden`}
      ></progress>
      <span class="sg-meta block">
        {fortschrittText(s.bytes ?? 0, laedt, raten[id] ?? null)}
      </span>
    {/if}
    {#if andere}<span class="sg-meta block">betrifft {andere}</span>{/if}
    {#if zustand !== 'aktuell' && s.meldung}<span class="sg-meta block">{s.meldung}</span>{/if}
    {#if zeigtMeldezeit(s, uhr)}
      <span class="sg-meta block">gemeldet {datumZeit(s.seit!)}</span>
    {/if}
    {#if zustand === 'noetig'}
      <span class="sg-meta block">nötig ab {data.mindest[art]}</span>
    {:else if zustand === 'aktuell' && art === 'agent' && s.player_version === b.player_version}
      <span class="sg-meta block">wie Image</span>
    {/if}
  </div>
{/snippet}

{#snippet standAktion(b: Bildschirm, s: UpdateStand, art: Art)}
  {@const wer = `${b.name} (${b.kuerzel})`}
  {#if s.jetzt}
    <Bestaetigen
      knopf="Jetzt einspielen"
      titel={`Update ${nameVon({ art, version: s.jetzt })} jetzt einspielen?`}
      text={art === 'agent'
        ? `${wer} lädt das Agent-Paket jetzt statt nachts und spielt es ein. Das Gerät startet nicht neu, das Bild setzt nur kurz aus. Läuft der neue Agent nicht, geht das Gerät von selbst auf den vorigen zurück.`
        : `${wer} lädt das Update jetzt statt nachts, spielt es ein und startet neu. Der Bildschirm ist dabei einige Minuten aus. Startet die neue Version nicht, geht das Gerät von selbst auf die vorige zurück.`}
      bestaetigen="Jetzt einspielen"
      action="?/jetzt"
    >
      <input type="hidden" name="bildschirm" value={b.id} />
    </Bestaetigen>
  {/if}
  {#if s.erneut}
    <Bestaetigen
      knopf="Erneut versuchen"
      titel={`Update ${nameVon({ art, version: s.erneut })} erneut versuchen?`}
      text={`${wer} vergisst den Fehler mit ${s.erneut} und versucht das Update im nächsten Nacht-Fenster noch einmal. Danach kannst du es auch mit „Jetzt einspielen“ sofort holen. Schlägt es wieder fehl, geht das Gerät wie gewohnt auf die vorige Version zurück.`}
      bestaetigen="Erneut versuchen"
      action="?/erneut"
    >
      <input type="hidden" name="bildschirm" value={b.id} />
    </Bestaetigen>
  {/if}
{/snippet}

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Updates</h1>
    <Hilfe thema="verwaltung.updates" name="Updates" />
  </div>
  <div class="sg-titel-knoepfe">
    <button
      type="button"
      class="sg-btn sg-btn--primary"
      aria-expanded={bauZeigen}
      aria-controls="bauen"
      disabled={bauOffen !== null}
      onclick={() => (bauOffenGeklickt = !bauOffenGeklickt)}
    >
      <Icon fuer="Paket bauen" />Paket bauen
    </button>
    {#if data.eingerichtet}
      <button
        type="button"
        class="sg-btn sg-btn--secondary"
        aria-expanded={hochladenOffen}
        aria-controls="hochladen"
        onclick={() => (hochladenOffen = !hochladenOffen)}
      >
        <Icon fuer="Paket hochladen" />Paket hochladen
      </button>
    {/if}
  </div>
</div>
<p class="einleitung">
  Images und Agent-Pakete in Ringen ausrollen: Staging → Pilot → alle. Die Player laden und spielen
  nachts ein; startet eine Version nicht, gehen sie von selbst auf die vorige zurück.
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if data.eingerichtet && data.secureBoot}
  {@const sb = data.secureBoot}
  <div class="sg-notice sg-notice--warn abstand" role="status" data-testid="secure-boot-hinweis">
    <span>
      {`Das Secure-Boot-Zertifikat von ${sb.version} ${sb.abgelaufen ? 'ist am' : 'läuft am'} ${datum(sb.gueltig_bis)} ${sb.abgelaufen ? 'abgelaufen' : 'ab'}. Die Player starten auch danach weiter. Ob du ein neues brauchst, steht in der Hilfe zu dieser Seite.`}
    </span>
  </div>
{/if}

<section
  class="karte"
  id="hochladen"
  aria-labelledby="hochladen-titel"
  hidden={!hochladenOffen && data.eingerichtet}
>
  <h2 id="hochladen-titel">Paket hochladen</h2>
  {#if !data.eingerichtet}
    <div class="sg-notice sg-notice--warn">
      <span>Die Medienablage ist nicht eingerichtet (<code>MEDIEN_PFAD</code>).</span>
    </div>
  {:else}
    <form onsubmit={hochladen} novalidate>
      <div
        class="ablage"
        class:zieht
        role="group"
        aria-labelledby="ablage-text"
        ondragenter={(ev) => {
          ev.preventDefault();
          if (!fortschritt) zieht = true;
        }}
        ondragover={(ev) => ev.preventDefault()}
        ondragleave={(ev) => {
          if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node | null))
            zieht = false;
        }}
        ondrop={fallen}
      >
        <svg class="ablage-symbol" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5" />
          <path d="M12 12v9M9 15l3-3 3 3" />
        </svg>
        <p class="ablage-titel" id="ablage-text">Paket hierher ziehen</p>
        <p class="sg-meta" id="paket-hinweis">
          <code>infobildschirme-update_&lt;Version&gt;.tar</code> oder
          <code>infobildschirme-agent_&lt;Version&gt;.tar</code> aus <code>build.sh</code>, bis
          {zahl.format(data.grenzeMb)} MB
        </p>
        <input
          class="vh datei-feld"
          id="paket"
          type="file"
          accept=".tar,application/x-tar"
          bind:this={eingabe}
          onchange={(e) => waehlen((e.currentTarget as HTMLInputElement).files?.[0] ?? null)}
          aria-invalid={fehler ? 'true' : undefined}
          aria-describedby={fehler ? 'paket-hinweis paket-fehler' : 'paket-hinweis'}
          disabled={fortschritt !== null}
        />
        <label class="sg-btn sg-btn--secondary datei-knopf" for="paket">Datei auswählen</label>
      </div>

      {#if fehler}
        <div class="sg-notice sg-notice--error oben" role="alert" id="paket-fehler">
          <span>{fehler}</span>
        </div>
      {/if}

      {#if datei}
        <div class="paket" data-testid="paket">
          <svg class="paket-symbol" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10" />
          </svg>
          <div class="paket-text">
            <p class="paket-name">{datei.name}</p>
            <p class="sg-meta">
              {groesseText(datei.size)}
              {#if version}· {dateiArt === 'agent' ? 'Agent-Paket, ' : ''}Version {version}{:else}·
                Version im Namen nicht erkannt{/if}
            </p>
            {#if vorhanden}
              <p class="warnung">Version {version} ist schon hochgeladen.</p>
            {:else if version && juengste && aelter(version, juengste)}
              <p class="warnung">Älter als die freigegebene Version {juengste}.</p>
            {/if}
          </div>
          {#if fortschritt === null}
            <button class="sg-btn sg-btn--primary"><Icon fuer="Hochladen" /> Hochladen</button>
          {:else}
            <button type="button" class="sg-btn sg-btn--secondary" onclick={abbrechen}>
              <Icon fuer="Abbrechen" />Abbrechen
            </button>
          {/if}
        </div>
      {/if}
    </form>

    {#if fortschritt}
      <div class="fortschritt" data-testid="hochladen-fortschritt">
        <label for="fortschritt">
          Hochladen: {prozent(fortschritt.bytes, fortschritt.gesamt)} %
          <span class="sg-meta">
            · {fortschrittText(fortschritt.bytes, fortschritt.gesamt, fortschritt.rate)}
          </span>
        </label>
        <progress id="fortschritt" max={fortschritt.gesamt} value={fortschritt.bytes}></progress>
      </div>
    {/if}

    {#if pruefung}
      {@const ok = pruefung.status === 'ok'}
      {@const fehlgeschlagen = pruefung.status === 'fehler'}
      <ol
        class="schritte oben"
        aria-label={`Prüfung von ${pruefung.dateiname}`}
        data-testid="pruefung-schritte"
      >
        <li class="erledigt">Hochgeladen</li>
        <li class={ok ? 'erledigt' : fehlgeschlagen ? 'fehler' : 'aktiv'}>
          Prüfsumme und Signatur{fehlgeschlagen ? ': Fehler' : ''}
        </li>
        <li class={ok ? 'erledigt' : 'offen'}>
          {ok ? `Bereit zur Freigabe (Version ${pruefung.version})` : 'Bereit zur Freigabe'}
        </li>
      </ol>
      {#if fehlgeschlagen && pruefung.meldung}
        <p class="sg-meta">{pruefung.meldung}</p>
      {/if}
    {/if}
  {/if}

  {#if d.pruefungen.length > 0}
    <h3>Zuletzt hochgeladen</h3>
    <p class="hinweis">Die Prüfsumme mit der Ausgabe des Baus vergleichen.</p>
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Hochgeladene Pakete mit Prüfsumme und Ergebnis der Prüfung</caption>
        <thead>
          <tr>
            <th scope="col">Paket</th>
            <th scope="col">Prüfsumme (SHA-256)</th>
            <th scope="col">Prüfung</th>
            <th scope="col">Hochgeladen</th>
          </tr>
        </thead>
        <tbody>
          {#each d.pruefungen as p (p.id)}
            <tr>
              <th scope="row">
                {p.dateiname}
                <span class="sg-meta block">{groesseText(Number(p.groesse))}</span>
              </th>
              <td data-label="Prüfsumme"><Pruefsumme wert={p.sha256} /></td>
              <td data-label="Prüfung">
                <StatusChip status={PRUEFUNG[p.status]!.status} text={PRUEFUNG[p.status]!.text} />
                {#if p.version}<span class="sg-meta block">Version {p.version}</span>{/if}
                {#if p.meldung}<span class="sg-meta block">{p.meldung}</span>{/if}
              </td>
              <td data-label="Hochgeladen">
                {datumZeit(p.erstellt_am)}
                {#if p.erstellt_von_name}<span class="sg-meta block">
                    {p.erstellt_von_name}
                  </span>{/if}
                {#if p.status === 'fehler'}
                  <Bestaetigen
                    knopf="Löschen"
                    titel="Eintrag löschen?"
                    text={`Die fehlgeschlagene Prüfung von „${p.dateiname}“ verschwindet aus der Liste; im Protokoll bleibt sie.`}
                    bestaetigen="Löschen"
                    action="?/pruefung_loeschen"
                  >
                    <input type="hidden" name="pruefung" value={p.id} />
                  </Bestaetigen>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<section class="karte" id="bauen" aria-labelledby="bau-titel" hidden={!bauZeigen}>
  <h2 id="bau-titel">Paket bauen</h2>
  <p class="sg-meta">
    Baut Pakete und Installations-Stick für die Version dieses Servers ({data.bau.version}) mit
    euren Einstellungen. Die Pakete landen geprüft und signiert unter „Versionen“ – noch nicht
    freigegeben.
  </p>
  {#if !data.bau.eingerichtet}
    <div class="sg-notice sg-notice--info">
      <span>
        Der Bau-Dienst ist nicht eingerichtet (<code>BAU_TOKEN</code>, <code>BAU_AUSGABE</code>,
        siehe Inbetriebnahme).
      </span>
    </div>
  {:else}
    {#if bauOffen}
      <div class="bau-laeuft" role="status">
        <p>
          <strong>
            {bauOffen.status === 'wartet'
              ? 'Wartet auf den Bau-Dienst …'
              : `Baut ${bauOffen.version} seit ${uhrzeit(bauOffen.gestartetAm)} Uhr …`}
          </strong>
          <span class="sg-meta">
            {aufzaehlung.format([
              ...(bauOffen.agent ? ['Agent-Paket'] : []),
              ...(bauOffen.update ? ['Update-Paket'] : []),
              ...(bauOffen.installer ? ['Installations-Stick'] : []),
            ])} · gestartet von {bauOffen.von}
          </span>
        </p>
        <Bestaetigen
          knopf="Bau abbrechen"
          titel="Bau abbrechen?"
          text={bauOffen.status === 'wartet'
            ? 'Der Bau ist noch nicht gestartet und wird verworfen.'
            : 'Der Bau-Dienst hält in wenigen Sekunden an und verwirft, was bisher gebaut ist. Danach kannst du neu bauen.'}
          bestaetigen="Bau abbrechen"
          action="?/bau_abbrechen"
        >
          <input type="hidden" name="auftrag" value={bauOffen.id} />
        </Bestaetigen>
      </div>
      {#if bauOffen.zeilen.length}
        <details open>
          <summary>Protokoll</summary>
          <pre class="bau-log">{bauOffen.zeilen.join('\n')}</pre>
        </details>
      {/if}
    {:else}
      <form method="POST" action="?/bauen" class="bau-form" use:enhance data-ohne-schutz>
        <fieldset>
          <legend class="sg-field__label">Was soll gebaut werden?</legend>
          {#if vorschlag === null}
            <p class="sg-meta">
              Für die Player ist nichts zu bauen: Das letzte geänderte Image ({data.mindest.image})
              und der letzte geänderte Agent ({data.mindest.agent}) sind da.
            </p>
          {/if}
          <label class="wahl">
            <input type="checkbox" name="agent" value="ja" checked={vorschlag === 'agent'} />
            <span>
              Agent-Paket
              <span class="sg-meta block">
                {agentDa
                  ? `${data.bau.version} gibt es unter „Versionen“ schon.`
                  : 'Nur Agent und Anzeige: schnell gebaut, der Player startet dafür nicht neu.'}
              </span>
            </span>
          </label>
          <label class="wahl">
            <input type="checkbox" name="update" value="ja" checked={vorschlag === 'image'} />
            <span>
              Update-Paket (Image)
              <span class="sg-meta block">
                {updateDa
                  ? `${data.bau.version} gibt es unter „Versionen“ schon.`
                  : 'Das ganze System mit Agent, für die Verteilung über die Ringe.'}
              </span>
            </span>
          </label>
          <label class="wahl">
            <input type="checkbox" name="installer" value="ja" />
            <span>
              Installations-Stick
              <span class="sg-meta block">
                Zum Herunterladen, {data.bau.stunden} Stunden lang. Enthält VPN- und WLAN-Schlüssel.
              </span>
            </span>
          </label>
        </fieldset>
        <button class="sg-btn sg-btn--primary">
          <Icon fuer="Bauen" />{data.bau.version} bauen
        </button>
      </form>
    {/if}
    {#if bauFertig.length}
      <h3 class="bau-unter">Letzte Bauten</h3>
      {#if stickHinweis && stickAbgelaufen}
        <div class="sg-notice sg-notice--warn" role="status">
          <span>Zum Herunterladen des Sticks meldest du dich bitte neu an.</span>
        </div>
      {/if}
      <ul class="bau-liste">
        {#each bauFertig as b (b.id)}
          <li>
            <div>
              <strong>{b.version}</strong>
              <span class={`sg-chip ${b.status === 'fertig' ? 'sg-chip--ok' : 'sg-chip--off'}`}>
                {b.status === 'fertig' ? 'Fertig' : 'Fehler'}
              </span>
              <span class="sg-meta block">
                {datumZeit(b.beendetAm ?? b.erstelltAm)} · {b.von}{#if b.meldung}
                  · {b.meldung}{/if}
              </span>
            </div>
            {#if b.installerDatei && b.installerBis}
              {#if !stickAbgelaufen}
                <!-- no `download` attribute: the server sends the file as an attachment anyway,
                     and a refusal (redirect, error) must show as a page, not be saved as a file -->
                <a
                  class="sg-btn sg-btn--secondary"
                  href={`/verwaltung/updates/bau/${b.id}/installer`}
                  data-sveltekit-reload
                >
                  <Icon fuer="Herunterladen" />Stick herunterladen ({gb(b.installerGroesse)})
                </a>
                {#if stickBis}<span class="sg-meta">
                    mit dieser Anmeldung bis {uhrzeit(stickBis)}
                  </span>{/if}
              {:else}
                <form method="POST" action="/abmelden">
                  <input type="hidden" name="weiter" value="/verwaltung/updates#bau-titel" />
                  <button class="sg-btn sg-btn--secondary">
                    <Icon fuer="Neu anmelden" />Neu anmelden zum Herunterladen
                  </button>
                </form>
              {/if}
              <span class="sg-meta">Stick bis {datumZeit(b.installerBis)}</span>
            {/if}
            {#if b.status === 'fehler' && b.zeilen.length}
              <details>
                <summary>Protokoll</summary>
                <pre class="bau-log">{b.zeilen.join('\n')}</pre>
              </details>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<section class="karte" aria-labelledby="teile-titel">
  <h2 id="teile-titel">Versionsstände</h2>
  <p class="hinweis">
    {#if data.betrifft}{data.version} betrifft: {data.betrifft}.{/if} Eine ältere Nummer ist in Ordnung,
    solange sich an diesem Teil seitdem nichts geändert hat.
  </p>
  <table class="rollout">
    <caption class="vh">Server, Image und Agent mit Version und Stand</caption>
    <thead>
      <tr>
        <th scope="col">Teil</th>
        <th scope="col">Version</th>
        <th scope="col">Stand</th>
      </tr>
    </thead>
    <tbody>
      <tr data-testid="teil-server">
        <th scope="row">Server</th>
        <td data-label="Version">{data.version}</td>
        <td data-label="Stand">diese Verwaltung</td>
      </tr>
      {#each teile as t (t.art)}
        <tr data-testid={`teil-${t.art}`}>
          <th scope="row">{t.art === 'agent' ? 'Agent' : 'Image'}</th>
          <td data-label="Version">nötig ab {t.mindest}</td>
          <td data-label="Stand">
            <div class="stand">
              {#if t.noetig > 0}
                <StatusChip status="warnung" text={`Update nötig: ${zahl.format(t.noetig)}`} />
              {/if}
              {#if t.pruefung > 0}
                <StatusChip status="laeuft" text={`Wird geprüft: ${zahl.format(t.pruefung)}`} />
              {/if}
              {#if t.aktuell > 0}
                <StatusChip status="online" text={`Aktuell: ${zahl.format(t.aktuell)}`} />
              {/if}
              {#if t.aktuell + t.noetig + t.pruefung === 0}
                <span class="sg-meta">noch kein Gerät</span>
              {/if}
            </div>
            {#if t.noetig > 0}<span class="sg-meta block">{t.schritt}</span>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<section class="karte" aria-labelledby="rollout-titel">
  <div class="karten-kopf">
    <h2 id="rollout-titel">Rollout</h2>
    <p class="live" role="status" data-testid="live">
      <span class={`punkt ${verbindung}`} aria-hidden="true"></span>
      {verbindung === 'live'
        ? 'Live: Änderungen erscheinen sofort.'
        : verbindung === 'verbindet'
          ? 'Verbindung wird aufgebaut …'
          : 'Verbindung unterbrochen – wird neu aufgebaut.'}
    </p>
  </div>
  {#each neue as u (schluessel(u))}
    <div class="neu" data-testid={`neu-${u.art}`}>
      <div>
        <strong>{u.art === 'agent' ? 'Agent-Paket' : 'Image'} {u.version}</strong> ist geprüft und
        bereit zur Freigabe.
        <span class="sg-meta block">seit {datumZeit(u.erstellt_am)}</span>
        {#if u.secure_boot_anders_als}
          <span class="warnung block">
            Anderes Zertifikat als {u.secure_boot_anders_als} – Geräte mit dem alten Eintrag starten diese
            Version nicht.
          </span>
        {/if}
      </div>
      <Bestaetigen
        knopf="Für Ring 0 freigeben"
        titel={`${nameVon(u)} für ${RING[0]} freigeben?`}
        text={freigabeWirkung('0', u.art)}
        warnung={u.secure_boot_anders_als
          ? `Anderes Zertifikat als ${u.secure_boot_anders_als} – Geräte mit dem alten Eintrag starten diese Version nicht.`
          : undefined}
        bestaetigen={u.secure_boot_anders_als ? 'Trotzdem freigeben' : 'Freigeben'}
        art="normal"
        action="?/freigeben"
      >
        <input type="hidden" name="art" value={u.art} />
        <input type="hidden" name="version" value={u.version} />
        <input type="hidden" name="ring" value="0" />
      </Bestaetigen>
    </div>
  {/each}
  {#if rollouts.length === 0}
    <p class="sg-meta">Noch keine Version freigegeben.</p>
  {:else}
    <table class="rollout">
      <caption class="vh">Freigegebene Pakete mit Stand je Ring</caption>
      <thead>
        <tr>
          <th scope="col">Paket</th>
          {#each [0, 1, 2] as r (r)}<th scope="col">{RING[r]}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rollouts as u (schluessel(u))}{@render rolloutZeile(u)}{/each}
      </tbody>
    </table>
  {/if}
  {#if probleme.length > 0}
    <div class="sg-notice sg-notice--warn oben" role="status">
      <span>
        {probleme.length === 1
          ? 'Ein Bildschirm braucht'
          : `${probleme.length} Bildschirme brauchen`}
        Aufmerksamkeit:
        {#each probleme as b, i (b.id)}{i > 0 ? ', ' : ''}<a href={`/bildschirme/${b.id}`}>
            {b.name}
          </a>{/each}
      </span>
    </div>
  {/if}
</section>

<section class="karte" aria-labelledby="bildschirme-titel">
  <div class="karten-kopf">
    <h2 id="bildschirme-titel">Stand je Bildschirm</h2>
    {#if gewaehlt.length > 0}
      <Bestaetigen
        knopf={`Ring ändern (${gewaehlt.length})`}
        titel={gewaehlt.length === 1
          ? 'Ring ändern?'
          : `Ring für ${gewaehlt.length} Bildschirme ändern?`}
        text="Die Bildschirme bekommen künftig die Updates, die für diesen Ring freigegeben sind."
        bestaetigen="Speichern"
        art="normal"
        action="?/ring"
      >
        {#each gewaehlt as id (id)}<input type="hidden" name="bildschirm" value={id} />{/each}
        <div class="sg-field">
          <label class="sg-field__label" for="ring-neu">Neuer Ring</label>
          <select class="sg-field__input" id="ring-neu" name="ring">
            {#each [0, 1, 2] as r (r)}<option value={String(r)}>{RING[r]}</option>{/each}
          </select>
        </div>
      </Bestaetigen>
    {:else if d.bildschirme.length > 0}
      <span class="sg-meta">Bildschirme anhaken, um den Ring zu ändern.</span>
    {/if}
  </div>
  {#if d.bildschirme.length === 0}
    <div class="sg-notice sg-notice--info"><span>Noch keine Bildschirme.</span></div>
  {:else}
    <div class="filter" role="group" aria-label="Bildschirme filtern">
      {#each FILTER as f (f.wert)}
        <button
          type="button"
          class="sg-pill"
          aria-pressed={filter === f.wert}
          onclick={() => (filter = f.wert)}
        >
          {f.text} <span class="anzahl">({zahl.format(anzahl(f.wert))})</span>
        </button>
      {/each}
    </div>
    <div class="tabelle-rahmen breit">
      <table class="staende" use:zeilenLinks>
        <caption class="vh">Bildschirme mit Ring und Stand von Image und Agent</caption>
        <thead>
          <tr>
            <th scope="col"><span class="vh">Auswahl</span></th>
            <th scope="col">Bildschirm</th>
            <th scope="col">Image</th>
            <th scope="col">Agent</th>
            <th scope="col"><span class="vh">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {#each sichtbar as b (b.id)}
            <tr>
              <td class="auswahl">
                <input
                  type="checkbox"
                  value={b.id}
                  bind:group={gewaehlt}
                  aria-label={`${b.name} auswählen`}
                />
              </td>
              <th scope="row">
                <a class="sg-link--objekt" href={`/bildschirme/${b.id}`}>{b.name}</a>
                <span class="sg-meta block" data-testid={`ring-${b.kuerzel}`}>
                  {b.kuerzel} · Ring {b.ring}
                </span>
              </th>
              <td data-label="Image">{@render standZelle(b, b, 'image')}</td>
              <td data-label="Agent">{@render standZelle(b, b.agent, 'agent')}</td>
              <td class="aktion">
                {#if b.jetzt || b.erneut || b.agent.jetzt || b.agent.erneut}
                  <div class="zeilen-knoepfe">
                    {@render standAktion(b, b, 'image')}
                    {@render standAktion(b, b.agent, 'agent')}
                  </div>
                {/if}
              </td>
            </tr>
          {:else}
            <tr><td colspan="5" class="sg-meta">Kein Bildschirm passt zum Filter.</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<section class="karte" aria-labelledby="updates-titel">
  <h2 id="updates-titel">Versionen</h2>
  {#if d.updates.length === 0}
    <div class="sg-notice sg-notice--info"><span>Noch keine Updates.</span></div>
  {:else}
    <div class="tabelle-rahmen">
      <table>
        <caption class="vh">Updates mit Freigabe und Stand der Bildschirme</caption>
        <thead>
          <tr>
            <th scope="col">Version</th>
            <th scope="col">Freigabe</th>
            <th scope="col">Bildschirme</th>
            <th scope="col"><span class="vh">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {#each d.updates as u (schluessel(u))}
            {@const aktuell = u.staende.aktuell ?? 0}
            <tr>
              <th scope="row">
                {u.version}
                <span class="sg-meta block">{u.art === 'agent' ? 'Agent-Paket' : 'Image'}</span>
                <span class="sg-meta block">hochgeladen {datumZeit(u.erstellt_am)}</span>
                {#if u.gebaut_am}<span class="sg-meta block">gebaut {datum(u.gebaut_am)}</span>{/if}
                {#if u.secure_boot_anders_als}
                  <span class="warnung block">
                    Anderes Zertifikat als {u.secure_boot_anders_als} – Geräte mit dem alten Eintrag starten
                    diese Version nicht.
                  </span>
                {/if}
              </th>
              <td data-label="Freigabe">
                {u.ring === null ? 'nicht freigegeben' : `bis ${RING[u.ring]}`}
                {#if u.freigegeben_am}<span class="sg-meta block">
                    seit {datumZeit(u.freigegeben_am)}
                  </span>{/if}
              </td>
              <td data-label="Bildschirme">
                läuft auf {aktuell} von {zahl.format(d.bildschirme.length)}
                <span class="balken" aria-hidden="true">
                  <span
                    use:lage={{
                      links: 0,
                      breite: d.bildschirme.length ? (aktuell / d.bildschirme.length) * 100 : 0,
                    }}
                  ></span>
                </span>
                {#if Object.keys(u.staende).some((k) => k !== 'aktuell')}
                  <span class="sg-meta block">{standText(u.staende)}</span>
                {/if}
              </td>
              <td>
                <button
                  type="button"
                  class="sg-btn sg-btn--ghost"
                  aria-expanded={details === schluessel(u)}
                  aria-controls={`details-${schluessel(u)}`}
                  onclick={() => (details = details === schluessel(u) ? null : schluessel(u))}
                >
                  <Icon fuer="Details" />Details<span class="vh"> zu {nameVon(u)}</span>
                </button>
              </td>
            </tr>
            <tr
              class="details"
              id={`details-${schluessel(u)}`}
              data-testid={`details-${schluessel(u)}`}
              hidden={details !== schluessel(u)}
            >
              <td colspan="4">
                <div class="details__inhalt">
                  <div>
                    Prüfsumme:
                    {#if u.paket_sha256}<Pruefsumme wert={u.paket_sha256} />{:else}–{/if}
                    {#if u.art === 'image'}<span class="sg-meta block" data-testid="secure-boot">
                        {#if u.secure_boot}
                          Secure Boot bis {datum(u.secure_boot.gueltig_bis)} · Fingerabdruck
                          <Pruefsumme wert={u.secure_boot.fingerabdruck} />
                        {:else}
                          Secure Boot: kein Zertifikat im Paket
                        {/if}
                      </span>{/if}
                  </div>
                  <div class="zeilen-knoepfe">
                    {#if u.loeschbar}
                      <Bestaetigen
                        knopf="Löschen"
                        titel={`Update ${nameVon(u)} löschen?`}
                        text="Das Update und seine Dateien werden gelöscht. Es ist nicht freigegeben und läuft auf keinem Bildschirm. Das lässt sich nicht rückgängig machen; zum Wiederherstellen das Paket neu hochladen."
                        bestaetigen="Löschen"
                        action="?/loeschen"
                      >
                        <input type="hidden" name="art" value={u.art} />
                        <input type="hidden" name="version" value={u.version} />
                      </Bestaetigen>
                    {/if}
                    <Bestaetigen
                      knopf="Freigabe ändern"
                      titel={`Freigabe von ${nameVon(u)} ändern?`}
                      text="Wähle, bis zu welchem Ring das Update freigegeben ist."
                      bestaetigen={freigabeWarnung(u, wahlVon(u))
                        ? 'Trotzdem speichern'
                        : 'Speichern'}
                      art="normal"
                      warnung={freigabeWarnung(u, wahlVon(u))}
                      action="?/freigeben"
                    >
                      <input type="hidden" name="art" value={u.art} />
                      <input type="hidden" name="version" value={u.version} />
                      <div class="sg-field">
                        <label class="sg-field__label" for={`ring-${schluessel(u)}`}>
                          Freigeben für
                        </label>
                        <select
                          class="sg-field__input"
                          id={`ring-${schluessel(u)}`}
                          name="ring"
                          aria-describedby={`ring-${schluessel(u)}-wirkung`}
                          onchange={(e) => (freigabeWahl[schluessel(u)] = e.currentTarget.value)}
                        >
                          {#each [0, 1, 2] as r (r)}
                            <option value={String(r)} selected={wahlVon(u) === String(r)}>
                              bis {RING[r]}
                            </option>
                          {/each}
                          <option value="zurueck" selected={wahlVon(u) === 'zurueck'}>
                            nicht freigeben
                          </option>
                        </select>
                        <span class="sg-meta" id={`ring-${schluessel(u)}-wirkung`}>
                          {freigabeWirkung(wahlVon(u), u.art)}
                        </span>
                      </div>
                    </Bestaetigen>
                  </div>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
  }
  .karten-kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-3);
  }
  .karten-kopf h2 {
    margin: 0;
  }
  .karten-kopf .live {
    margin: 0;
  }
  .ring__zahl {
    font-family: var(--type-card-title-family);
    font-size: var(--type-section-title-size);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .leiste-teile,
  .balken {
    position: relative;
    display: block;
    height: 0.5rem;
    border-radius: 999px;
    background: var(--surface-subtle);
    overflow: hidden;
  }
  .leiste-teile {
    margin: var(--space-1) 0;
  }
  .neu {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--accent-line);
    border-radius: var(--radius-md);
    background: var(--accent-soft);
  }
  /* Fixed columns: a longer text in one row must not move the bars of the others. */
  .rollout,
  .staende {
    table-layout: fixed;
  }
  .rollout td,
  .staende td {
    padding-right: var(--space-4);
  }
  .staende th:first-child,
  .staende .auswahl {
    width: 40px;
  }
  .staende thead th:nth-child(2) {
    width: 22%;
  }
  .staende thead th:last-child {
    width: 14rem;
  }
  .stand {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
  }
  .stand__version {
    font-variant-numeric: tabular-nums;
  }
  .staende progress {
    display: block;
    width: 100%;
    margin: var(--space-2) 0 var(--space-1);
  }
  tbody th .sg-meta {
    font-weight: 400;
  }
  .staende .aktion {
    padding-right: var(--space-2);
  }
  /* The card layout on phones sets rows to block, which would undo `hidden`. */
  .details[hidden] {
    display: none;
  }
  tr:has(+ .details[hidden]:last-child) > * {
    border-bottom: 0;
  }
  .details > td {
    background: var(--surface-subtle);
  }
  .details__inhalt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  @media (max-width: 900px) {
    .staende .auswahl,
    .staende th:first-child {
      width: auto;
    }
    .staende .aktion:empty {
      display: none;
    }
  }
  /* The rollout table stands in a card, not in a table frame: rows become blocks here. */
  @media (max-width: 720px) {
    .rollout thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .rollout tr,
    .rollout th,
    .rollout td {
      display: block;
    }
    .rollout th,
    .rollout td {
      padding: var(--space-1) 0;
      border: 0;
    }
    .rollout tr {
      padding: var(--space-3) 0;
      border-bottom: 1px solid var(--line);
    }
    .rollout tr:last-child {
      border-bottom: 0;
    }
    .rollout td::before {
      display: block;
      content: attr(data-label);
      color: var(--ink-muted);
      font-weight: 600;
    }
  }
  .balken {
    max-width: 10rem;
    margin-top: var(--space-1);
  }
  .leiste-teile > span,
  .balken > span {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--success);
  }
  .balken > span {
    background: var(--accent);
  }
  .teil--laedt,
  .teil--bereit,
  .teil--einspielen,
  .teil--pruefung {
    background: var(--accent) !important;
  }
  .teil--fehler,
  .teil--zurueckgesetzt {
    background: var(--danger) !important;
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .filter [aria-pressed='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  /* No fading: on the grey filter pill it must keep 4,5:1 (0.132.0). */
  .anzahl {
    font-variant-numeric: tabular-nums;
  }
  .auswahl input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .pfeil {
    margin: 0 var(--space-1);
    color: var(--ink-muted);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .oben {
    margin-top: var(--space-3);
  }
  /* Drop zone as for media: the real file field stays (visually hidden, focusable). */
  .ablage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-5) var(--space-4);
    text-align: center;
    border: 2px dashed var(--line-control);
    border-radius: var(--radius-lg);
    background: var(--surface-subtle);
  }
  .ablage.zieht {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .ablage p {
    margin: 0;
  }
  .ablage-symbol,
  .paket-symbol {
    width: 2rem;
    height: 2rem;
    flex: none;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ablage-titel {
    font-weight: 600;
  }
  .datei-knopf {
    margin-top: var(--space-2);
    cursor: pointer;
  }
  .datei-feld:focus-visible + .datei-knopf {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
  .datei-feld:disabled + .datei-knopf {
    cursor: not-allowed;
  }
  .paket {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }
  .paket-text {
    flex: 1 1 14rem;
    min-width: 0;
  }
  .paket-text p {
    margin: 0;
  }
  .paket-name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .warnung {
    color: var(--warning);
    font-weight: 600;
  }
  .live {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    color: var(--ink-secondary);
  }
  .punkt {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--line-field);
  }
  .punkt.live {
    background: var(--success);
  }
  .punkt.getrennt {
    background: var(--warning);
  }
  /* Steps of a process: text says the state, the mark only repeats it. */
  .schritte {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin: 0;
    padding: 0;
  }
  .schritte li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--ink-muted);
  }
  .schritte li::before {
    content: '○';
  }
  .schritte .erledigt {
    color: var(--success);
  }
  .schritte .erledigt::before {
    content: '✓';
  }
  .schritte .aktiv {
    color: var(--accent-strong);
    font-weight: 600;
  }
  .schritte .aktiv::before {
    content: '●';
  }
  .schritte .fehler {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .schritte .fehler::before {
    content: '✕';
  }
  .fortschritt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }
  progress {
    flex: 1 1 200px;
    height: var(--space-2);
    accent-color: var(--accent);
  }
  h3 {
    margin: var(--space-5) 0 var(--space-1);
  }
  .hinweis {
    margin: 0 0 var(--space-3);
    color: var(--ink-secondary);
  }
  .umbruch {
    overflow-wrap: anywhere;
  }
  .ring-form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .bau-laeuft p {
    margin: 0 0 var(--space-2);
  }
  .bau-log {
    max-height: 18rem;
    overflow: auto;
    margin: var(--space-2) 0 0;
    padding: var(--space-2) var(--space-3);
    background: var(--surface-subtle);
    border-radius: var(--radius-md);
    font-family: var(--type-log-family);
    font-size: var(--type-log-size);
    line-height: var(--type-log-line);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .bau-form fieldset {
    border: 0;
    margin: 0 0 var(--space-3);
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .wahl {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .wahl input {
    width: 20px;
    height: 20px;
    margin-top: 2px;
  }
  .bau-unter {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--type-label-size);
  }
  .bau-liste {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .bau-liste li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .bau-liste li > div {
    flex: 1 1 16rem;
  }
  .bau-liste details {
    flex-basis: 100%;
  }
  .zeilen-knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
