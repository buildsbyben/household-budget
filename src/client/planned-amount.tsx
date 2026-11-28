import React, { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { cents } from '../shared/budget.ts';
import { MoneyInput } from './money-input.tsx';
import { calculateBalancedPlan, calculatePlannedAmount, type PlanOperation } from '../shared/plan-adjustment.ts';

/** An inline plan edit uses the same money keypad and shared save path as item editing. */
export function PlannedAmount({ name, amount, formatted, formatAmount, balanceAdjustment, onSave }: { name: string; amount: number; formatted: string; balanceAdjustment: number; formatAmount: (amount: number) => string; onSave: (amount: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [operation, setOperation] = useState<PlanOperation>('set');
  const [entered, setEntered] = useState(amount);
  const [error, setError] = useState('');
  const [inputReset, setInputReset] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const finished = useRef(false);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (editing) form.current?.querySelector('input')?.focus();
    else if (restoreFocus.current) { restoreFocus.current = false; button.current?.focus(); }
  }, [editing, operation, inputReset]);
  function open() {
    finished.current = false; setError(''); setOperation('set'); setEntered(amount); setEditing(true);
  }
  function chooseOperation(next: PlanOperation) {
    if (next === operation) return;
    setOperation(next); setEntered(next === 'set' ? amount : 0); setError('');
  }
  let balancedPlan: number | undefined;
  let balanceError = '';
  try { balancedPlan = calculateBalancedPlan(amount, balanceAdjustment); }
  catch (cause) { balanceError = (cause as Error).message; }
  const adjustmentLabel = `${balanceAdjustment < 0 ? '−' : '+'} ${formatAmount(Math.abs(balanceAdjustment))}`;
  const balanceTitle = balanceAdjustment === 0 ? 'Budget already balanced' : balanceError || `Balance budget: ${balanceAdjustment < 0 ? 'remove' : 'add'} ${formatAmount(Math.abs(balanceAdjustment))} ${balanceAdjustment < 0 ? 'from' : 'to'} this plan`;
  function useBalance() {
    if (balancedPlan === undefined || balanceAdjustment === 0) return;
    setOperation('set'); setEntered(balancedPlan); setError(''); setInputReset(current => current + 1);
  }
  let preview: number | undefined;
  let previewError = '';
  try { preview = calculatePlannedAmount(amount, entered, operation); }
  catch (cause) { previewError = (cause as Error).message; }
  function commit() {
    if (finished.current || !form.current) return;
    if (!form.current.reportValidity()) return;
    try {
      const next = calculatePlannedAmount(amount, cents(String(new FormData(form.current).get('planned'))), operation);
      if (next !== amount) onSave(next);
      finished.current = true;
      setEditing(false);
    } catch (cause) { setError((cause as Error).message); }
  }
  if (!editing) return <button ref={button} className="line-amount planned-trigger" aria-label={`Edit ${name} plan`} onPointerDown={event => {
    if (!event.isPrimary || event.button !== 0) return;
    if (event.pointerType !== 'mouse') {
      // Keep an existing editor from collapsing this target before tap-up.
      // Opening waits for click, so a vertical pan never begins an edit.
      event.preventDefault(); return;
    }
    // Open and focus within the trusted gesture, before the old editor's blur
    // collapses its row and moves this target away from the pending click.
    event.preventDefault(); flushSync(open);
  }} onClick={open}>{formatted}</button>;
  return <form ref={form} className="inline-plan" aria-label={`Edit ${name} plan`} onSubmit={event => { event.preventDefault(); restoreFocus.current = true; commit(); }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) commit(); }} onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finished.current = true; restoreFocus.current = true; setEditing(false); }
  }}>
    <div className="inline-plan-operations" role="group" aria-label={`Adjust ${name} plan`}>
      {(['set', 'subtract', 'add'] as const).map(value => <button key={value} type="button" aria-label={value === 'set' ? 'Set total' : value === 'add' ? 'Add amount' : 'Subtract amount'} title={value === 'set' ? 'Set total' : value === 'add' ? 'Add amount' : 'Subtract amount'} aria-pressed={operation === value} onPointerDown={event => event.preventDefault()} onClick={() => chooseOperation(value)}>{value === 'set' ? 'Set' : value === 'add' ? '+' : '−'}</button>)}
      <button type="button" className={`inline-plan-balance ${balanceAdjustment > 0 ? 'is-add' : balanceAdjustment < 0 ? 'is-remove' : ''}`} aria-label={balanceTitle} title={balanceTitle} disabled={balanceAdjustment === 0 || balancedPlan === undefined} onPointerDown={event => event.preventDefault()} onClick={useBalance}>{balanceAdjustment === 0 ? formatAmount(0) : adjustmentLabel}</button>
    </div>
    {balanceError && balanceAdjustment !== 0 && <span className="inline-plan-balance-note">{balanceError} Choose another item to balance the budget.</span>}
    <div className="inline-plan-entry">
      <span className="inline-plan-preview" aria-live="polite">{preview === undefined ? 'Check amount' : <>New plan<strong>{formatAmount(preview)}</strong></>}</span>
      <MoneyInput resetKey={`${operation}:${inputReset}`} name="planned" label={operation === 'set' ? `${name} planned amount` : `${name} amount to ${operation}`} initialCents={entered} onAmountChange={value => { setEntered(value); setError(''); }} required />
    </div>
    {(previewError || error) && <span className="inline-plan-error" role="alert">{previewError || error}</span>}
  </form>;
}
