// Version of the app for the footer of the admin UI (only after login: a version number for
// strangers would tell which known weaknesses might fit). Taken from package.json at build time.
import paket from '../../../package.json' with { type: 'json' };

export const APP_VERSION: string = paket.version;
