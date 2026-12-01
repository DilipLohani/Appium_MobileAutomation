export const APP_ID = (id: string) => `com.androidsample.generalstore:id/${id}`;

export function parseAmount(text: string): number {
  return Number(text.replace(/[^0-9.]/g, ''));
}
