<script lang="ts">
  // Fields of a data source (Zabbix): name, address of the frontend, name of the secret, on/off.
  let {
    werte,
    feld,
    fehler,
  }: {
    werte: { name: string; adresse: string; geheimnis: string; aktiv: boolean };
    feld: string | null;
    fehler: string | null;
  } = $props();
  const fehlerAm = (f: string) => (feld === f ? 'true' : undefined);
</script>

<div class="sg-field" class:sg-field--error={feld === 'name'}>
  <label class="sg-field__label" for="name">Name</label>
  <input
    class="sg-field__input"
    id="name"
    name="name"
    required
    maxlength="80"
    value={werte.name}
    aria-invalid={fehlerAm('name')}
    aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
  />
  {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">{fehler}</span>{/if}
</div>
<div class="sg-field" class:sg-field--error={feld === 'adresse'}>
  <label class="sg-field__label" for="adresse">Adresse von Zabbix</label>
  <input
    class="sg-field__input"
    id="adresse"
    name="adresse"
    type="url"
    required
    maxlength="1000"
    placeholder="https://monitoring.example.com/zabbix"
    value={werte.adresse}
    aria-invalid={fehlerAm('adresse')}
    aria-describedby={feld === 'adresse' ? 'fehler-adresse' : 'hilfe-adresse'}
  />
  {#if feld === 'adresse'}<span class="sg-field__hint" id="fehler-adresse">{fehler}</span>
  {:else}<span class="sg-field__hint" id="hilfe-adresse">
      Adresse der Weboberfläche; „api_jsonrpc.php“ hängt der Server selbst an.
    </span>{/if}
</div>
<div class="sg-field" class:sg-field--error={feld === 'geheimnis'}>
  <label class="sg-field__label" for="geheimnis">Name des Secrets</label>
  <input
    class="sg-field__input"
    id="geheimnis"
    name="geheimnis"
    required
    maxlength="64"
    placeholder="zabbix-token"
    value={werte.geheimnis}
    aria-invalid={fehlerAm('geheimnis')}
    aria-describedby={feld === 'geheimnis' ? 'fehler-geheimnis' : 'hilfe-geheimnis'}
  />
  {#if feld === 'geheimnis'}<span class="sg-field__hint" id="fehler-geheimnis">{fehler}</span>
  {:else}<span class="sg-field__hint" id="hilfe-geheimnis">
      Datei mit dem API-Token in <code>deploy/secrets/datenquellen/</code> auf dem Server. Das Token selbst
      gehört nie hierher.
    </span>{/if}
</div>
<label class="haken">
  <input type="checkbox" name="aktiv" value="1" checked={werte.aktiv} />
  Abrufen (jede Minute)
</label>

<style>
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
</style>
