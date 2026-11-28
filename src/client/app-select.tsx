import React, { useEffect, useId, useRef, useState } from 'react';
import { DropdownChevron } from './dropdown-chevron.tsx';

type Choice = { value: string; label: string; group?: string; disabled?: boolean };
function text(node: React.ReactNode): string {
  return React.Children.toArray(node).map(child => React.isValidElement<{ children?: React.ReactNode }>(child) ? text(child.props.children) : String(child)).join('');
}
function choices(children: React.ReactNode, group?: string, disabled = false): Choice[] {
  return React.Children.toArray(children).flatMap(child => {
    if (!React.isValidElement<{ value?: string; label?: string; disabled?: boolean; children?: React.ReactNode }>(child)) return [];
    if (child.type === 'optgroup') return choices(child.props.children, child.props.label, disabled || child.props.disabled);
    if (child.type !== 'option') return [];
    const label = text(child.props.children);
    return [{ value: String(child.props.value ?? label), label, group, disabled: disabled || child.props.disabled }];
  });
}

type Props = {
  children: React.ReactNode; 'aria-label': string; 'aria-describedby'?: string;
  name?: string; value?: string; defaultValue?: string; required?: boolean; disabled?: boolean;
  onValueChange?: (value: string) => void; searchable?: boolean;
  placeholder?: string; searchPlaceholder?: string; autoFocus?: boolean;
};
/** Shared in-app choices. Longer lists gain search; submitted values remain stable identities. */
export function AppSelect({ children, 'aria-label': label, 'aria-describedby': describedBy, name, value, defaultValue,
  required = false, disabled = false, onValueChange, searchable, placeholder, searchPlaceholder, autoFocus }: Props) {
  const options = choices(children), enabled = options.filter(option => !option.disabled);
  const [internal, setInternal] = useState(defaultValue ?? enabled[0]?.value ?? '');
  const selected = value ?? internal;
  const selectedLabel = options.find(option => option.value === selected && !option.disabled)?.label ?? '';
  const canSearch = searchable ?? enabled.length > 6;
  const [query, setQuery] = useState(selectedLabel), [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  const typing = useRef({ text: '', time: 0 });
  const id = useId();
  const terms = dirty ? query.toLowerCase().replaceAll('_', ' ').trim().split(/\s+/).filter(Boolean) : [];
  const matches = enabled.filter(option => terms.every(term => `${option.label} ${option.group ?? ''}`.toLowerCase().replaceAll('_', ' ').includes(term)));
  useEffect(() => { if (!dirty) setQuery(selectedLabel); }, [selectedLabel, dirty]);
  useEffect(() => {
    input.current?.setCustomValidity(dirty || (required && (!selected || !enabled.some(option => option.value === selected))) ? 'Choose an option from the list.' : '');
  }, [dirty, required, selected, children]);
  useEffect(() => {
    const container = list.current, option = container?.querySelectorAll<HTMLElement>('[role=option]')[active];
    if (!open || !container || !option) return;
    const top = option.offsetTop, bottom = top + option.offsetHeight;
    if (top < container.scrollTop) container.scrollTop = top;
    else if (bottom > container.scrollTop + container.clientHeight) container.scrollTop = bottom - container.clientHeight;
  }, [open, active, query]);
  function show() { setActive(Math.max(0, matches.findIndex(option => option.value === selected))); setOpen(true); }
  function cancel() { setDirty(false); setQuery(selectedLabel); setOpen(false); }
  function choose(option: Choice) {
    if (value === undefined) setInternal(option.value);
    onValueChange?.(option.value); setDirty(false); setQuery(option.label); setOpen(false);
  }
  return <div className="app-select timezone-picker budget-line-picker" onKeyDown={event => {
    if (event.key === 'Escape' && (open || dirty)) { event.preventDefault(); event.stopPropagation(); cancel(); input.current?.focus(); }
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    {name && <input type="hidden" name={name} value={selected} disabled={disabled} />}
    {/* Read-only triggers do not participate in native validation. Keep required short choices guarded too. */}
    {!canSearch && required && !disabled && (!selected || !enabled.some(option => option.value === selected)) && <input
      className="select-validity" aria-hidden="true" tabIndex={-1} required value="" onChange={() => {}}
      onInvalid={event => { event.preventDefault(); input.current?.focus(); }} />}

    <div className="timezone-input-row">
      <input ref={input} id={id} role="combobox" aria-label={label} aria-describedby={describedBy}
        aria-autocomplete={canSearch ? 'list' : 'none'} aria-expanded={open} aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && matches[active] ? `${id}-option-${active}` : undefined}
        autoComplete="off" spellCheck={false} autoFocus={autoFocus} readOnly={!canSearch} disabled={disabled} required={required}
        value={dirty ? query : selectedLabel} placeholder={placeholder ?? options.find(option => option.disabled && option.value === '')?.label ?? (canSearch ? searchPlaceholder ?? 'Search choices…' : 'Choose an option')}
        onFocus={event => { if (canSearch) event.currentTarget.select(); }}
        onClick={() => { if (!open) { if (canSearch) input.current?.select(); show(); } }}
        onChange={event => { setQuery(event.target.value); setDirty(true); setActive(0); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && (open || dirty)) { event.preventDefault(); event.stopPropagation(); cancel(); return; }
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && (open || event.key.startsWith('Arrow'))) {
            event.preventDefault();
            if (!open) show(); else setActive(current => event.key === 'Home' ? 0 : event.key === 'End' ? Math.max(0, matches.length - 1) : Math.max(0, Math.min(matches.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))));
          }
          if (event.key === 'Enter' || (!canSearch && event.key === ' ')) {
            event.preventDefault(); if (open && matches[active]) choose(matches[active]); else show();
          }
          if (!canSearch && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault(); const now = performance.now();
            typing.current = { text: now - typing.current.time < 700 ? typing.current.text + event.key.toLowerCase() : event.key.toLowerCase(), time: now };
            const found = enabled.findIndex(option => option.label.toLowerCase().startsWith(typing.current.text));
            if (found >= 0) { setActive(found); setOpen(true); }
          }
        }} />
      <button type="button" className="timezone-toggle" disabled={disabled} aria-label={`${open ? 'Close' : 'Show'} ${label.toLowerCase()} choices`}
        aria-expanded={open} onMouseDown={event => event.preventDefault()} onClick={() => { input.current?.focus(); if (open) cancel(); else show(); }}><DropdownChevron /></button>
    </div>
    {open && <div className="timezone-results">
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label={`${label} choices`}>
        {matches.map((option, index) => <React.Fragment key={option.value}>
          {option.group && option.group !== matches[index - 1]?.group && <li role="presentation" className="select-group">{option.group}</li>}
          <li id={`${id}-option-${index}`} role="option" aria-selected={option.value === selected} data-value={option.value}
            className={index === active ? 'is-active' : ''} onMouseDown={event => event.preventDefault()}
            onMouseMove={() => setActive(index)} onClick={event => { event.preventDefault(); choose(option); }}>{option.label}</li>
        </React.Fragment>)}
      </ul>
      {!matches.length && <p role="status">No matching choices. Try another search.</p>}
    </div>}
  </div>;
}
