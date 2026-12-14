// The help side panel (spec 15.5): one per page, opened by the „i“ buttons next to card
// headings. The page stays as it is; Esc or „Schließen“ returns the focus to the button.

class Hilfe {
  thema = $state<string | null>(null);
  #oeffner: HTMLElement | null = null;

  oeffnen(thema: string, oeffner: HTMLElement | null) {
    this.thema = thema;
    this.#oeffner = oeffner;
  }

  schliessen() {
    this.thema = null;
    this.#oeffner?.focus();
    this.#oeffner = null;
  }
}

export const hilfe = new Hilfe();
