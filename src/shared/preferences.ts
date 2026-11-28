export const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CAD'] as const;
export type Currency = typeof currencies[number];
export const currencyNames: Record<Currency, string> = {
  USD: 'US Dollar', EUR: 'Euro', GBP: 'British Pound', JPY: 'Japanese Yen', CAD: 'Canadian Dollar',
};

/** Use the browser's IANA list, retaining saved aliases accepted by Intl. */
export function timezoneOptions(current: string): string[] {
  const zones = Intl.supportedValuesOf('timeZone');
  return [...new Set(['UTC', current, ...zones])].sort((a, b) => a.localeCompare(b));
}
