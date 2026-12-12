import type { Sitzung } from '#lib/server/auth/sessions.ts';
import type { Zugriff } from '#lib/server/auth/rights.ts';
import type { Ansicht } from '#lib/server/auth/ansicht.ts';

// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
  namespace App {
    interface Locals {
      sitzung: Sitzung | null;
      zugriff: Zugriff | null;
      sitzungsToken: string | null;
      /** „Ansicht als …“ of the IT (from 0.65.0): zugriff is then the target's. */
      ansicht: Ansicht | null;
    }
    interface Error {
      message: string;
    }
  }
}

export {};
