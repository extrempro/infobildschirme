// Forms with bound fields (bind:group, bind:checked, bind:value) must not be reset after
// saving: SvelteKit's reset puts the fields back to the state of the page load, and Svelte
// writes that back into the bound state – a radio button or tick then jumps back (0.73.0).
// Use as `use:enhance={behalten}`.
import type { SubmitFunction } from '$app/forms';

export const behalten: SubmitFunction =
  () =>
  async ({ update }) => {
    await update({ reset: false });
  };
