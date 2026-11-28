import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { formatInputCents, formatMoneyKeystroke, formatMoneyPaste } from '../shared/money-input.ts';
/** Controlled cents-first input; submitted form values are always exact decimal strings. */
export function MoneyInput({ name, label, initialCents = 0, readOnly = false, required = false, allowNegative = false, onAmountChange, resetKey }: { name: string; label: string; initialCents?: number; readOnly?: boolean; required?: boolean; allowNegative?: boolean; onAmountChange?: (cents: number) => void; resetKey?: string }) {
  const [value, setValue] = useState(() => (initialCents < 0 && allowNegative ? '-' : '') + formatInputCents(Math.abs(initialCents)));
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null); const helpId = useId();
  const previousReset = useRef(resetKey);
  useLayoutEffect(() => {
    if (previousReset.current === resetKey) return;
    previousReset.current = resetKey;
    // Mode changes reset the value without replacing the focused DOM input.
    const next = (initialCents < 0 && allowNegative ? '-' : '') + formatInputCents(Math.abs(initialCents));
    setValue(next); setError('');
    if (input.current) { input.current.value = next; input.current.select(); }
  }, [resetKey, initialCents, allowNegative]);
  const formatSigned = (raw: string, paste = false) => {
    const negative = allowNegative && raw.trim().startsWith('-');
    const formatted = (paste ? formatMoneyPaste : formatMoneyKeystroke)(negative ? raw.trim().slice(1) : raw);
    return formatted === null ? null : (negative ? '-' : '') + formatted;
  };
  const end = () => { const element = input.current; if (element && !readOnly) element.setSelectionRange(element.value.length, element.value.length); };
  function update(formatted: string | null) {
    if (formatted === null) { setError('Use digits, or paste an amount with no more than two decimal places.'); if (input.current) input.current.value = value; }
    else { onAmountChange?.(Math.round(Number(formatted) * 100)); setValue(formatted); setError(''); if (input.current) input.current.value = formatted; }
    end();
  }
  return <><input ref={input} name={name} aria-label={label} type="text" inputMode={allowNegative ? "text" : "numeric"} autoComplete="off" spellCheck={false} value={value} readOnly={readOnly} required={required} pattern={allowNegative ? "-?[0-9]+\\.[0-9]{2}" : "[0-9]+\\.[0-9]{2}"} aria-describedby={helpId}
    onFocus={event => { if (!readOnly) event.currentTarget.select(); }}
    onSelect={event => { const element = event.currentTarget; if (!readOnly && element.selectionStart === element.selectionEnd && element.selectionEnd !== element.value.length) end(); }}
    onChange={event => update(formatSigned(event.currentTarget.value))}
    onPaste={event => { if (readOnly) return; event.preventDefault(); update(formatSigned(event.clipboardData.getData('text'), true)); }}
    onKeyDown={event => {
      if (readOnly || event.ctrlKey || event.metaKey || event.altKey) return;
      if (allowNegative && event.key === '-') { event.preventDefault(); setValue(value.startsWith('-') ? value.slice(1) : '-' + value); return; }
      if (event.key === 'Decimal' || event.key === '.' || event.key === ',') { event.preventDefault(); end(); }
      // Delete and Backspace both remove one minor-unit digit at a collapsed caret.
      if ((event.key === 'Delete' || event.key === 'Backspace') && input.current?.selectionStart === input.current?.selectionEnd) {
        event.preventDefault(); update(formatSigned(value.replace('.', '').slice(0, -1)));
      }
    }} /><span id={helpId} aria-hidden="true" className={error ? 'money-input-error' : 'sr-only'}>{error || 'Enter digits as cents. For example, 100 becomes 1.00.'}</span></>;
}
