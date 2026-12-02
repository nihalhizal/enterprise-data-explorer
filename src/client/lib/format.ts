const LOCALE = 'en-US';

const currency = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const wholeCurrency = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
// Dataset dates are calendar days in UTC; format them in UTC so they never shift a day.
const date = new Intl.DateTimeFormat(LOCALE, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export const formatCurrency = (value: number): string => currency.format(value);
/** Drops the cents of whole amounts only: "$5,000", but "$9,000.50". */
export const formatCurrencyCompact = (value: number): string =>
  Number.isInteger(value) ? wholeCurrency.format(value) : currency.format(value);
export const formatInteger = (value: number): string => integer.format(value);
export const formatDate = (isoDate: string): string =>
  date.format(new Date(`${isoDate}T00:00:00Z`));

/** `in_transit` → `In transit` */
export const formatEnumLabel = (value: string): string => {
  const words = value.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};
