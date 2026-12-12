// Forms with bound fields (bind:group, bind:checked, bind:value) must not be reset after
// saving: SvelteKit's reset puts the fields back to the state of the page load, and Svelte
// writes that back into the bound state – a radio button or tick then jumps back (0.72.1).
// Once the answer is there, the release of the leave guard ends (0.73.0): changes made right
// after saving on the same page ask again before leaving.
// Use as `use:enhance={behalten}`.
import type { SubmitFunction } from '$app/forms';
import { schutz } from './verlassen.svelte.ts';

export const behalten: SubmitFunction =
  () =>
  async ({ update }) => {
    await update({ reset: false });
    schutz.angekommen();
  };
