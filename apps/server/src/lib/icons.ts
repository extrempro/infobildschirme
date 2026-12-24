// One icon set for buttons and menus (decision 12/2026): line icons on a 24 grid,
// stroke in the text colour. One icon per meaning, everywhere the same. Drawn here, no
// external icon set or font.
export const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z"/><path d="M4 19a2 2 0 0 1 2-2h13M9 7h6"/>',
  minus: '<path d="M5 12h14"/>',
  griff:
    '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  maximize: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  minimize: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  save: '<path d="M5 3h11l3 3v15H5V3Z"/><path d="M8 3v5h8M8 21v-7h8v7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17v.5"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 5.3M20 4v7h-7"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.4.7 4 2.8 4 6"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7-7-1Z"/>',
  arrowleft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  arrowright: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowup: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowdown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M10 10v10"/>',
  signpost: '<path d="M12 3v18M6 6h11l3 3-3 3H6V6ZM18 14H8l-3 3 3 3h10v-6Z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  template:
    '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="14" y="13" width="7" height="8" rx="1.5"/>',
  megaphone: '<path d="M3 10v4h4l9 5V5L7 10H3Z"/><path d="M19 9a4 4 0 0 1 0 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  server:
    '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  // finger on a display: operating a terminal
  touch:
    '<path d="M9 12V5a2 2 0 0 1 4 0v6l5 1.5a2 2 0 0 1 1.4 2.3L18.5 21H10l-4.5-5.5a1.6 1.6 0 0 1 2.4-2.1L9 14.5"/>',
  target:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v12H4V8Z"/><circle cx="12" cy="13" r="3.5"/>',
  power: '<path d="M12 3v8M7 6.3a7 7 0 1 0 10 0"/>',
  file: '<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  login: '<path d="M10 17l5-5-5-5M15 12H3M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5"/>',
  logout: '<path d="M14 17l5-5-5-5M19 12H8M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  play: '<path d="M7 4v16l13-8L7 4Z"/>',
  pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/>',
  database:
    '<ellipse cx="12" cy="5.5" rx="8" ry="2.5"/><path d="M4 5.5v13c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5v-13M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5"/>',
  mappin:
    '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  palette:
    '<path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.4-1.2-1.7-1.2-3 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 21h4"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5M8 9h8M8 12h5"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  // alignment of text and the foot strip
  alignleft: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  aligncenter: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignright: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  aligntop: '<path d="M4 4h16"/><rect x="7" y="7" width="10" height="7" rx="1"/>',
  alignmiddle: '<path d="M4 12h3M17 12h3"/><rect x="7" y="8.5" width="10" height="7" rx="1"/>',
  alignbottom: '<path d="M4 20h16"/><rect x="7" y="10" width="10" height="7" rx="1"/>',
  // foot strip of a playlist
  fussleiste:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15h18M6 17.5h3M11 17.5h7"/>',
  // screen format: the shape of the screen
  formatquer: '<rect x="3" y="6.5" width="18" height="11" rx="2"/>',
  formathoch: '<rect x="6.5" y="3" width="11" height="18" rx="2"/>',
  formatbeides:
    '<rect x="2.5" y="9" width="14" height="9" rx="1.6"/><rect x="13" y="3" width="8.5" height="14" rx="1.6"/>',
  formatgedreht:
    '<rect x="4" y="6" width="9" height="15" rx="1.6"/><path d="M15.5 4.5a5 5 0 0 1 4.5 5M20 9.5l1.3-2.2M20 9.5l-2.4-.8"/>',
  aligndistribute:
    '<path d="M4 4v16M20 4v16"/><rect x="7" y="9" width="3" height="6" rx="0.5"/><rect x="14" y="9" width="3" height="6" rx="0.5"/>',
} as const;

export type IconName = keyof typeof ICONS;

/** Rules: first matching word in the label decides (lower case). */
const REGELN: [RegExp, IconName][] = [
  [/^hilfe/, 'info'],
  [/handbuch/, 'book'],
  [/vollbild beenden/, 'minimize'],
  [/vollbild/, 'maximize'],
  [/beenden/, 'x'],
  [/hinweis zeigen|erneut zeigen/, 'send'],
  [/hinweis schreiben/, 'plus'],
  [/schließen/, 'x'],
  [/abwählen/, 'x'],
  [/wählen$/, 'filter'],
  [/aufklappen/, 'arrowright'],
  [/zuklappen/, 'arrowdown'],
  [/notfall/, 'alert'],
  [/^bedienung/, 'touch'],
  [/display prüfen/, 'activity'],
  [/zabbix/, 'activity'],
  [/ausschalten|display an|display aus/, 'power'],
  [/sperren/, 'lock'],
  [/einspielen/, 'download'],
  [/freigeben|freigabe/, 'check'],
  [/ausblenden/, 'minus'],
  [/einblenden/, 'eye'],
  [/überspringen/, 'arrowdown'],
  [/wieder aufnehmen/, 'refresh'],
  [/abbrechen|verwerfen/, 'x'],
  [
    /zur[uü]cksetzen|neu laden|neu starten|neu anmelden|angleichen|jetzt abrufen|wieder aktivieren|erneut versuchen/,
    'refresh',
  ],
  [/löschen|entfernen|widerrufen/, 'trash'],
  [/archivieren|ausmustern/, 'archive'],
  [/speichern|eintragen|jetzt sichern/, 'save'],
  [/hochladen/, 'upload'],
  [/export|herunterladen/, 'download'],
  [/kopieren/, 'copy'],
  [/verschieben/, 'arrowright'],
  [/veröffentlichen|verteilung|senden/, 'send'],
  [/einladen/, 'mail'],
  [/passkey|authenticator|einrichten/, 'key'],
  [/bestätigen|fertig/, 'check'],
  [/anmelden|anmeldung/, 'login'],
  [/verlassen/, 'logout'],
  [/bleiben/, 'pencil'],
  [/bearbeiten|aufbau/, 'pencil'],
  [/koppeln|gerät tauschen|verbinden/, 'link'],
  [/suchen/, 'search'],
  [/identifizieren/, 'target'],
  [/selbsttest/, 'activity'],
  [/prozesse/, 'list'],
  [/^(paket )?bauen$/, 'server'],
  [/^details/, 'list'],
  [/testbild/, 'image'],
  [/screenshot/, 'camera'],
  [/logs/, 'file'],
  [/zuweisen|zeitplan/, 'calendar'],
  [/nach oben/, 'arrowup'],
  [/nach unten/, 'arrowdown'],
  [/anhalten/, 'pause'],
  [/automatisch weiter/, 'play'],
  [/anlegen|hinzufügen|übernehmen/, 'plus'],
  [/großansicht|anzeigen|vorschau/, 'eye'],
  [/zurück|vorherige|voriger|ältere|‹/, 'arrowleft'],
  [/weiter|nächste|neuere|›|öffnen|^zur /, 'arrowright'],
];

/** Icon for a button label; „check“ when nothing fits. */
export function iconFuer(text: string): IconName {
  const t = text.toLowerCase().trim();
  return REGELN.find(([r]) => r.test(t))?.[1] ?? 'check';
}
