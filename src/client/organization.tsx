import { AppSelect } from './app-select.tsx';
import { canonical } from '../shared/budget-document.ts';
import { GroupPicker } from './group-picker.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { DragDropProvider, useDroppable } from '@dnd-kit/react';
import { useSortable, isSortable } from '@dnd-kit/react/sortable';
import { orderedSections, sections, type Budget, type Line, type Section } from '../shared/budget.ts';
import { editBudgetItem, groupedLines, moveBudgetGroup, moveBudgetItem, renameBudgetGroup, reorderBucket, restoreOrganization, separateFutureExpenses } from '../shared/organization.ts';

type Editor = { kind: 'item'; id: string } | { kind: 'group'; section: Section; group: string };
type Change = (next: Budget) => void;
const Grip = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="8" cy="5" r="1.5"/><circle cx="16" cy="5" r="1.5"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="8" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></svg>;
function SortableItem({ line, index, onEdit }: { line: Line; index: number; onEdit: () => void }) {
  const { ref, handleRef, isDragSource, isDropTarget } = useSortable({ id: line.id, index, group: `items:${line.section}`, type: line.section === 'Income' ? 'income-item' : 'budget-item', accept: line.section === 'Income' ? 'income-item' : 'budget-item', collisionPriority: 2, data: { kind: 'item', section: line.section } });
  return <div className={`org-item ${isDragSource ? 'is-dragging' : ''} ${isDropTarget ? 'is-drop-target' : ''}`} ref={ref} data-item={line.id}>
    <button className="org-grip" ref={handleRef} aria-label={`Drag ${line.name}`}><Grip /></button><button className="org-item-name" onClick={onEdit} aria-label={`Edit or move ${line.name}`}>{line.name}{line.carryover && <small>Carryover fund</small>}</button>
  </div>;
}
function SortableGroup({ section, group, index, onEdit, children }: { section: Section; group: string; index: number; onEdit: () => void; children: React.ReactNode }) {
  const { ref, targetRef, handleRef, isDragSource, isDropTarget } = useSortable({ id: `group:${section}:${group}`, index, group: `groups:${section}`, type: `group:${section}`, accept: `group:${section}`, collisionPriority: 1, data: { kind: 'group', section, group } });
  return <div ref={ref} className={`org-group ${isDragSource ? 'is-dragging' : ''} ${isDropTarget ? 'is-drop-target' : ''}`} data-group={group}><div ref={targetRef} className="org-group-heading"><button ref={handleRef} className="org-grip" aria-label={`Drag ${section} group ${group || 'Ungrouped'}`}><Grip /></button><button className="org-group-name" aria-label={`Rename ${section} group ${group || 'Ungrouped'}`} onClick={onEdit}>{group || (section === 'Savings' ? 'No account assigned' : 'Ungrouped')} <span aria-hidden="true">✎</span></button></div>{children}</div>;
}
function SortableBucket({ section, index, budget, expanded, onToggle, onEdit }: { section: Section; index: number; budget: Budget; expanded: boolean; onToggle: () => void; onEdit: (edit: Editor) => void }) {
  const { ref, handleRef, isDragSource, isDropTarget } = useSortable({ id: `bucket:${section}`, index, group: 'buckets', type: 'bucket', accept: 'bucket', collisionPriority: 0, data: { kind: 'bucket', section } });
  const { ref: dropRef, isDropTarget: isItemTarget } = useDroppable({ id: `destination:${section}`, accept: section === 'Income' ? 'income-item' : 'budget-item', collisionPriority: 1, data: { kind: 'bucket', section } });
  const items = groupedLines(budget.lines, section), groups = [...new Set(items.map(line => line.group))];
  return <section ref={ref} data-bucket={section} className={`org-bucket ${isDragSource ? 'is-dragging' : ''} ${isDropTarget || isItemTarget ? 'is-drop-target' : ''}`}>
    <div ref={dropRef}><div className="org-bucket-heading"><button ref={handleRef} className="org-grip" aria-label={`Drag ${section} bucket`}><Grip /></button><button className="org-bucket-toggle" aria-expanded={expanded} aria-controls={`org-${section}`} onClick={onToggle}><strong>{section}</strong><span>{items.length} {items.length === 1 ? 'item' : 'items'}</span><svg className="org-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: expanded ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg></button></div>
    <div id={`org-${section}`} hidden={!expanded}>{groups.map((group, groupIndex) => <SortableGroup key={group} section={section} group={group} index={groupIndex} onEdit={() => onEdit({ kind: 'group', section, group })}>
      {items.filter(line => line.group === group).map(line => <SortableItem key={line.id} line={line} index={items.indexOf(line)} onEdit={() => onEdit({ kind: 'item', id: line.id })} />)}
    </SortableGroup>)}{!items.length && <p className="org-empty">Drop items here to move them into this bucket.</p>}</div></div>
  </section>;
}
export function BudgetOrganization({ budget, onSave }: { budget: Budget; onSave: Change }) {
  const [expanded, setExpanded] = useState<Set<Section>>(new Set()), [undo, setUndo] = useState<Budget | null>(null), [editing, setEditing] = useState<Editor | null>(null), [error, setError] = useState('');
  const [reviewFuture, setReviewFuture] = useState(false), [futureIds, setFutureIds] = useState<Set<string>>(new Set());
  const [editorSection, setEditorSection] = useState<Section>('Spending'), [editorGroup, setEditorGroup] = useState('');
  const ownCommit = useRef(budget), editor = useRef<HTMLDialogElement>(null), focusAfterSave = useRef<Editor | null>(null);
  useEffect(() => { if (budget !== ownCommit.current && canonical(budget) !== canonical(ownCommit.current)) setUndo(null); }, [budget]);
  useEffect(() => {
    if (editing) { editor.current?.showModal(); editor.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus(); }
    else if (focusAfterSave.current) {
      const target = focusAfterSave.current;
      if (target.kind === 'item') document.querySelector<HTMLButtonElement>(`[data-item="${target.id}"] .org-item-name`)?.focus();
      else Array.from(document.querySelectorAll<HTMLElement>(`[data-bucket="${target.section}"] [data-group]`)).find(element => element.dataset.group === target.group)?.querySelector<HTMLButtonElement>('.org-group-name')?.focus();
      focusAfterSave.current = null;
    }
  }, [editing]);
  function commit(next: Budget) { setUndo(budget); ownCommit.current = next; onSave(next); setError(''); }
  function edit(value: Editor) { setError(''); setEditing(value); if (value.kind === 'item') { const line = budget.lines.find(line => line.id === value.id)!; setEditorSection(line.section); setEditorGroup(line.group); } }
  const item = editing?.kind === 'item' ? budget.lines.find(line => line.id === editing.id) : null;
  return <section className="organization-panel" aria-labelledby="page-title"><div className="organization-heading"><button className="text-button" disabled={!undo} onClick={() => { if (undo) { const next = restoreOrganization(budget, undo); ownCommit.current = next; onSave(next); setUndo(null); } }}>Undo</button></div>
    {error && !editing && <p className="error" role="alert">{error}</p>}
    {budget.activeMonth && <section className="card future-expense-review"><h2>Savings &amp; future expenses</h2><p>Keep emergency reserves and long-term goals in Savings. Use Future Expenses for annual bills, subscriptions and planned purchases.</p>
      {!reviewFuture ? <button className="text-button" onClick={() => setReviewFuture(true)}>Separate future expenses</button> : <form onSubmit={event => { event.preventDefault(); try { commit(separateFutureExpenses(budget, [...futureIds])); setFutureIds(new Set()); setReviewFuture(false); setExpanded(previous => new Set([...previous, 'Future Expenses'])); } catch (e) { setError((e as Error).message); } }}>
        <p>Choose items to move from Savings. Amounts, balances, targets, account labels and closed history stay unchanged.</p>
        {budget.lines.filter(line => !line.deletedFromMonth && line.section === 'Savings' && line.startMonth <= budget.activeMonth!).map(line => <label className="check" key={line.id}><input type="checkbox" checked={futureIds.has(line.id)} onChange={event => setFutureIds(previous => { const next = new Set(previous); if (event.target.checked) next.add(line.id); else next.delete(line.id); return next; })} />{line.name}</label>)}
        <button type="submit" className="primary full" disabled={!futureIds.size}>Move {futureIds.size || 'selected'} to Future Expenses</button><button type="button" className="text-button full" onClick={() => { setReviewFuture(false); setFutureIds(new Set()); }}>Cancel</button>
      </form>}
    </section>}

    <DragDropProvider onDragOver={event => {
      // React owns item placement across nested group parents. Prevent the library's
      // optimistic DOM reparenting; commit the highlighted destination only on drop.
      if (['item', 'group'].includes(event.operation.source?.data.kind)) event.preventDefault();
    }} onDragEnd={event => {
      if (event.canceled) return;
      const { source, target } = event.operation; if (!source || !target) return;
      try {
        if (source.data.kind === 'bucket' && isSortable(source)) { const order = orderedSections(budget); const section = source.data.section as Section, destination = order[source.index]; if (destination && section !== destination) commit(reorderBucket(budget, section, destination)); }
        else if (source.data.kind === 'group' && target.data.kind === 'group' && source.id !== target.id) {
          const section = source.data.section as Section, groups = [...new Set(groupedLines(budget.lines, section).map(line => line.group))];
          const originalIndex = groups.indexOf(source.data.group as string), destinationIndex = groups.indexOf(target.data.group as string);
          if (originalIndex !== destinationIndex && destinationIndex >= 0 && destinationIndex < groups.length) {
            const remaining = groups.filter(group => group !== source.data.group);
            commit(moveBudgetGroup(budget, section, source.data.group as string, remaining[destinationIndex]));
          }
        }
        else if (source.data.kind === 'item' && source.id !== target.id) {
          const destination = target.data.section as Section;
          if (!sections.includes(destination)) return;
          const candidates = groupedLines(budget.lines.filter(line => line.id !== source.id), destination);
          const targetLine = budget.lines.find(line => line.id === target.id);
          const before = target.data.kind === 'bucket' ? undefined : candidates[isSortable(target) ? target.index : candidates.findIndex(line => line.id === target.id)]?.id;
          commit(moveBudgetItem(budget, String(source.id), destination, before, target.data.kind === 'bucket' ? '' : targetLine?.group));
          setExpanded(previous => new Set([...previous, destination]));
        }
      } catch (e) { setError((e as Error).message); }
    }}>
      {orderedSections(budget).map((section, index) => <SortableBucket key={section} section={section} index={index} budget={budget} expanded={expanded.has(section)} onToggle={() => setExpanded(previous => { const next = new Set(previous); if (next.has(section)) next.delete(section); else next.add(section); return next; })} onEdit={edit} />)}
    </DragDropProvider>
    {editing && <dialog ref={editor} className="modal organization-editor" aria-labelledby="organization-editor-title" onClose={() => setEditing(null)}><div className="modal-heading"><h2 id="organization-editor-title">{editing.kind === 'group' ? editing.section === 'Savings' ? 'Rename savings account' : 'Rename group' : 'Edit budget item'}</h2><button className="icon-button" aria-label="Close editor" onClick={() => editor.current?.close()}>×</button></div>{error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); try { commit(editing.kind === 'group' ? renameBudgetGroup(budget, editing.section, editing.group, String(data.get('name'))) : editBudgetItem(budget, editing.id, String(data.get('name')), editorSection, editorGroup)); if (editing.kind === 'item') { setExpanded(previous => new Set([...previous, editorSection])); focusAfterSave.current = editing; } else focusAfterSave.current = { ...editing, group: String(data.get('name')).trim() }; editor.current?.close(); } catch (e) { setError((e as Error).message); } }}>
        <label>{editing.kind === 'group' ? editing.section === 'Savings' ? 'Account name' : 'Group name' : 'Item name'}<input name="name" defaultValue={editing.kind === 'group' ? editing.group : item?.name} maxLength={80} required /></label>
        {editing.kind === 'item' && item && <><label>Bucket<AppSelect aria-label="Bucket" value={editorSection} onValueChange={nextValue => { setEditorSection(nextValue as Section); setEditorGroup(''); }}>{(item.section === 'Income' ? ['Income'] : sections.filter(section => section !== 'Income')).map(section => <option key={section} value={section}>{section}</option>)}</AppSelect></label><GroupPicker key={`${item.id}:${editorSection}`} budget={budget} section={editorSection} initialGroup={editorGroup} onChange={setEditorGroup} />{item.section === 'Income' && <p className="form-note">Income items stay in Income.</p>}</>}
        <button className="primary full" type="submit">Save changes</button><button className="text-button full" type="button" onClick={() => editor.current?.close()}>Cancel</button>
      </form>
    </dialog>}
  </section>;
}
