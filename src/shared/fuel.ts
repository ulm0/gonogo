/** Token amounts as people read and type them: 950, 12.5k, 1.2M. Shared by the server's trip reasons and the client. */

/** Whole tokens as 950, 12.5k or 1.2M. */
export function tokenText(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 1_000_000) return `${+(n / 1000).toFixed(1)}k`;
  return `${+(n / 1_000_000).toFixed(1)}M`;
}

/** What the forms say about an amount that is not one, or that can be read in two ways. */
export const MONEY_HINT = 'Type the dollars like 5.50 or 1000, from 0.01 to 1,000,000.';
export const TOKENS_HINT = 'Type the tokens like 500k, 1.5M or 2000000.';

/**
 * A typed amount and the letter after it. A comma or a point before one or two digits is the decimal mark; a comma or a space (never a point: "1.000") parts
 * the thousands when every group has three digits, and not before a letter ("1,500k"). Anything else is null: a wrong guess would be a limit 100 times too high.
 */
function parseAmount(text: string): { n: number; unit: string } | null {
  const typed = text.trim();
  const grouped = /^[1-9]\d{0,2}(?:(?:,\d{3})+(?:\.\d{1,2})?|(?:[\s_]\d{3})+(?:[.,]\d{1,2})?)$/.test(typed);
  const m = /^(\d+)(?:[.,](\d{1,2}))?\s*([km]?)$/i.exec(grouped ? typed.replace(/[\s_]|,(?=\d{3})/g, '') : typed);
  return m === null ? null : { n: Number(`${m[1]}.${m[2] ?? 0}`), unit: (m[3] ?? '').toLowerCase() };
}

/** "12", "$12.40", "5,50", "1,000", "1.5k" to dollars in whole cents; null when it is not from 0.01 to 1,000,000. */
export function parseMoney(text: string): number | null {
  const amount = parseAmount(text.trim().replace(/^\$/, ''));
  if (amount === null || amount.unit === 'm') return null;
  const usd = Math.round(amount.n * (amount.unit === 'k' ? 1000 : 1) * 100) / 100;
  return usd >= 0.01 && usd <= 1_000_000 ? usd : null;
}

/** "2000000", "2,000,000", "500k", "1.5M" (any case) to whole tokens; null when it is not a positive whole amount. */
export function parseTokens(text: string): number | null {
  const amount = parseAmount(text);
  if (amount === null) return null;
  const n = amount.unit === '' ? amount.n : Math.round(amount.n * (amount.unit === 'k' ? 1e3 : 1e6));
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}
