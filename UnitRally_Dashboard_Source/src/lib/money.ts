/**
 * Money in its own currency (Phase 5). Mirrors the backend's app/money.py
 * format_money: PKR 55,000 · $1,250.50 · £900. No default currency: an amount
 * without one is a plain number, never a guessed PKR.
 */
const SYMBOLS: Record<string, string> = { USD: '$', GBP: '£', EUR: '€', AUD: 'A$', CAD: 'C$', NZD: 'NZ$', INR: '₹', JPY: '¥' };
const NO_DECIMALS = new Set(['JPY', 'KRW']);

export function money(n: number | null | undefined, currency?: string | null): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const code = (currency ?? '').trim().toUpperCase();
  const decimals = NO_DECIMALS.has(code) || Number.isInteger(n) ? 0 : 2;
  const number = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const sign = n < 0 ? '-' : '';
  if (SYMBOLS[code]) return `${sign}${SYMBOLS[code]}${number}`;
  return code ? `${sign}${code} ${number}` : `${sign}${number}`;
}
