export const APP_ID = (id: string) => `com.androidsample.generalstore:id/${id}`;

/** "$ 448.91" / "$120.0" → number. */
export function parseAmount(text: string): number {
  return Number(text.replace(/[^0-9.]/g, ''));
}

/** Product names compare exactly, ignoring surrounding whitespace ("LeBron Soldier 12 " has a trailing space in the app). */
export function sameName(a: string, b: string): boolean {
  return a.trim() === b.trim();
}
