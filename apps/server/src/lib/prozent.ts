/** Percentage in German with one decimal, rounded down („99,2 %“): 99,96 % stays below 100. */
export function prozentText(anteil: number): string {
  const wert = Math.floor(anteil * 1000) / 10;
  return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}
