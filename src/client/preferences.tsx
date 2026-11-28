import { AppSelect } from './app-select.tsx';
import React from 'react';
import { type Budget } from '../shared/budget.ts';
import { validateBudget } from '../shared/budget-document.ts';
import { currencies, currencyNames } from '../shared/preferences.ts';
import { TimezonePicker } from './timezone-picker.tsx';

export function BudgetPreferences({ budget, onSave, onError }: { budget: Budget; onSave: (next: Budget) => void; onError: (message: string) => void }) {
  return <><form className="budget-preferences" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const next = validateBudget({ ...budget, currency: String(data.get('currency')), timezone: String(data.get('timezone')) });
      onSave(next); onError('');
    } catch { onError('Choose a supported currency and timezone.'); }
  }}>
    <label>Currency<span className="preference-select-row"><AppSelect aria-label="Currency" name="currency" defaultValue={budget.currency} required aria-describedby="currency-help">
      {currencies.map(code => <option key={code} value={code}>{code} — {currencyNames[code]}</option>)}
    </AppSelect></span></label>
    <p id="currency-help" className="muted">Changes formatting only. Existing amounts are not converted.</p>
    <TimezonePicker initialTimezone={budget.timezone} />
    <p id="timezone-help" className="muted">Used for today’s date and new transactions. Recorded dates stay unchanged.</p>
    <button className="primary full" type="submit">Save preferences</button>
  </form></>;
}
