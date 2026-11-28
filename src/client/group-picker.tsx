import { AppSelect } from './app-select.tsx';
import React, { useState } from 'react';
import type { Budget, Section } from '../shared/budget.ts';
/** Existing choices are scoped to the current bucket; new groups are explicit. */
export function GroupPicker({ budget, section, initialGroup = '', label = 'Group', onChange }: { budget: Budget; section: Section; initialGroup?: string; label?: string; onChange?: (group: string) => void }) {
  const account = section === 'Savings' || section === 'Future Expenses';
  const pickerLabel = account && label === 'Group' ? section === 'Savings' ? 'Savings account' : 'Account label' : label;
  const groups = [...new Set(budget.lines.filter(line => !line.deletedFromMonth && (account ? line.section === 'Savings' || line.section === 'Future Expenses' : line.section === section)).map(line => line.group).filter(Boolean))];
  const [selection, setSelection] = useState(initialGroup ? groups.includes(initialGroup) ? `existing:${initialGroup}` : 'new' : '');
  const [draft, setDraft] = useState(groups.includes(initialGroup) ? '' : initialGroup);
  const group = selection === 'new' ? draft : selection.startsWith('existing:') ? selection.slice(9) : '';
  return <div className="group-picker"><input type="hidden" name="group" value={group} /><label>{pickerLabel}<AppSelect aria-label={pickerLabel} value={selection} onValueChange={nextValue => {
    const next = nextValue; setSelection(next); onChange?.(next === 'new' ? draft : next.startsWith('existing:') ? next.slice(9) : '');
  }}><option value="">{account ? 'No account assigned' : 'No group'}</option>{groups.map(name => <option key={name} value={`existing:${name}`}>{name}</option>)}<option value="new">{account ? 'Create new account…' : 'Create new group…'}</option></AppSelect></label>{selection === 'new' && <label>{account ? 'New account name' : 'New group name'}<input name="newGroupName" value={draft} maxLength={80} pattern=".*\S.*" required onChange={event => { setDraft(event.target.value); onChange?.(event.target.value); }} /></label>}</div>;
}
