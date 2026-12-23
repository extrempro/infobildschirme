<script lang="ts">
  // Design system „StatusChip“: colour plus text, never colour alone.
  type Status = 'online' | 'warnung' | 'offline' | 'nie_verbunden' | 'gesperrt' | 'laeuft';
  let { status, text }: { status: Status; text: string } = $props();
  const KLASSE: Record<Status, string> = {
    online: 'sg-chip--ok',
    warnung: 'sg-chip--warn',
    offline: 'sg-chip--off',
    nie_verbunden: 'sg-chip--idle',
    gesperrt: 'sg-chip--off',
    laeuft: 'sg-chip--plan',
  };
</script>

<span class={`sg-chip ${KLASSE[status]}`}>{text}</span>
