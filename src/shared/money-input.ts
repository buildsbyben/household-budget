export const maximumInputCents = 1_000_000_000_000;
/** Format minor units without introducing floating-point arithmetic. */
export function formatInputCents(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > maximumInputCents) throw new Error('Amount is outside the supported range.');
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
/** A money keypad is a minor-unit register: each digit shifts in from the right. */
export function formatMoneyKeystroke(raw: string): string | null {
  if (!/^[\d.,\s]*$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '') || '0';
  if (digits.length > 13) return null;
  const value = Number(digits);
  return value <= maximumInputCents ? formatInputCents(value) : null;
}
/** Bare pasted digits are cents; explicit decimal dollar amounts retain their value. */
export function formatMoneyPaste(raw: string): string | null {
  const value = raw.trim();
  if (/^\d+$/.test(value)) return formatMoneyKeystroke(value);
  // Accept an explicit USD amount, with correctly grouped optional thousands.
  const match = /^\$?((?:\d{1,3}(?:,\d{3})+|\d+))(?:\.(\d{1,2}))?$/.exec(value);
  if (!match || (!value.includes('.') && !value.startsWith('$') && !value.includes(','))) return null;
  const digits = (match[1].replaceAll(',', '') + (match[2] ?? '').padEnd(2, '0')).replace(/^0+/, '') || '0';
  if (digits.length > 13 || Number(digits) > maximumInputCents) return null;
  return formatInputCents(Number(digits));
}
