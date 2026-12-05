import type { Sitzung } from '#lib/server/auth/sessions.ts';
import type { Zugriff } from '#lib/server/auth/rights.ts';

// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
  namespace App {
    interface Locals {
      sitzung: Sitzung | null;
      zugriff: Zugriff | null;
      sitzungsToken: string | null;
    }
    interface Error {
      message: string;
    }
  }
}

export {};
