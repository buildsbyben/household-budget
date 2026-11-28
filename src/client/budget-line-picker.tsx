import React, { useEffect, useId, useRef, useState } from 'react';
import type { Line } from '../shared/budget.ts';
import { DropdownChevron } from './dropdown-chevron.tsx';

const label = (line: Line) => `${line.section} · ${line.group ? `${line.group} · ` : ''}${line.name}`;
export function BudgetLinePicker({ lines, selected, onChange, name, autoFocus = false }: { lines: Line[]; selected: string; onChange: (id: string) => void; name?: string; autoFocus?: boolean }) {
  const selectedLabel = () => { const line = lines.find(line => line.id === selected); return line ? label(line) : ''; };
  const [query, setQuery] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const terms = query === selectedLabel() && selected ? [] : query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = lines.filter(line => terms.every(term => label(line).toLowerCase().includes(term)));
  useEffect(() => {
    const container = list.current, option = container?.children[active];
    if (!open || !container || !option) return;
    // Keep keyboard navigation inside the results without scrolling the modal.
    const top = option.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    const bottom = top + option.getBoundingClientRect().height;
    if (top < container.scrollTop) container.scrollTop = top;
    else if (bottom > container.scrollTop + container.clientHeight) container.scrollTop = bottom - container.clientHeight;
  }, [open, active, query]);
  useEffect(() => { input.current?.setCustomValidity(selected ? '' : 'Choose a budget item from the list.'); }, [selected]);
  function close() { setOpen(false); setQuery(selectedLabel()); }
  function show() { setActive(Math.max(0, lines.findIndex(line => line.id === selected))); setOpen(true); }
  function choose(line: Line) { onChange(line.id); setQuery(label(line)); setOpen(false); }
  return <div className="timezone-picker budget-line-picker" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    {name && <input type="hidden" name={name} value={selected} />}
    <label htmlFor={id}>Budget line</label>
    <div className="timezone-input-row">
      <input ref={input} id={id} aria-label="Budget line" role="combobox" autoComplete="off" spellCheck={false}
        aria-autocomplete="list" aria-expanded={open} aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && matches[active] ? `${id}-option-${active}` : undefined}
        autoFocus={autoFocus} required value={query} placeholder="Search budget items…"
        onFocus={event => { event.currentTarget.select(); if (!selected) show(); }} onClick={() => { if (!open) { input.current?.select(); show(); } }}
        onChange={event => { setQuery(event.target.value); onChange(''); setActive(0); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(); }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) show(); else setActive(value => Math.max(0, Math.min(matches.length - 1, value + (event.key === 'ArrowDown' ? 1 : -1))));
          }
          if (open && (event.key === 'Home' || event.key === 'End')) { event.preventDefault(); setActive(event.key === 'Home' ? 0 : Math.max(0, matches.length - 1)); }
          if (event.key === 'Enter' && open) { event.preventDefault(); if (matches[active]) choose(matches[active]); }
        }} />
      <button type="button" className="timezone-toggle" aria-label={open ? 'Close budget items' : 'Show budget items'}
        aria-expanded={open} onMouseDown={event => event.preventDefault()}
        onClick={() => { input.current?.focus(); if (open) close(); else show(); }}><DropdownChevron /></button>
    </div>
    {open && <div className="timezone-results">
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Budget items">
        {matches.map((line, index) => <li key={line.id} id={`${id}-option-${index}`} role="option" aria-selected={line.id === selected}
          className={index === active ? 'is-active' : ''} onMouseDown={event => event.preventDefault()}
          onMouseMove={() => setActive(index)} onClick={() => choose(line)}>{label(line)}</li>)}
      </ul>
      {!matches.length && <p role="status">No matching budget items. Try another name or category.</p>}
    </div>}
  </div>;
}
