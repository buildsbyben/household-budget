import { AppSelect } from './app-select.tsx';
import { matchesBudgetSearch } from './budget-search.ts';
import { deleteBudgetItem, itemDeletionProblem } from '../shared/delete-item.ts';
import { HistoricalMonthView } from './historical-month.tsx';
import { historicalAllocationBudget } from '../shared/historical-imports.ts';
import { BudgetHistory } from './budget-history.tsx';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { isSavingsFund, activity, addTransaction, newestTransactions, removeTransaction, assertMonthEditable, balance, cents, money as formatMoney, dateInZone, monthInZone, monthLabel, nextMonth, sections, orderedSections, monthLines, summary, type Budget, type Line, type Section, type Transaction, type DeficitChoice } from '../shared/budget.ts';
import { activeBudgetMonth, nextBudgetMonth, closeoutPreview, closeBudgetMonth, startBudgetMonth, reopenLastBudgetMonth } from '../shared/closeout.ts';
import { lineProgress } from '../shared/progress.ts';
import { AllocationChart, CompactAllocation, useCompactAllocation, useMobileLayout } from './allocation-chart.tsx';
import { singlePaymentStatus, setSinglePayment, singlePaymentEntry, recordSinglePayment, undoSinglePayment } from '../shared/single-payment.ts';
import { editBudgetItem } from '../shared/organization.ts';
import { lazyScreen } from './lazy-screen.tsx';
const BudgetOrganization = lazyScreen(async () => { const module = await import('./organization.tsx'); return { default: module.BudgetOrganization }; });
import './style.css';
const OnboardingPreview = lazyScreen(async () => { const module = await import('./onboarding.tsx'); return { default: module.OnboardingPreview }; });
const UserManagement = lazyScreen(async () => { const module = await import('./user-management.tsx'); return { default: module.UserManagement }; });
const SavedBudgetVersions = lazyScreen(async () => { const module = await import('./saved-budget-versions.tsx'); return { default: module.SavedBudgetVersions }; });
import { AccountBalances } from './account-balances.tsx';
import { BudgetPreferences } from './preferences.tsx';
import { setItemType } from '../shared/item-type.ts';
import { BudgetLinePicker } from './budget-line-picker.tsx';
import { GroupPicker } from './group-picker.tsx';
import { MoneyInput } from './money-input.tsx';
import { PlannedAmount } from './planned-amount.tsx';
import { SharedBudgetGate, useSharedBudget } from './shared-budget.tsx';
import { AccountGate, AccountProfile, useAccounts } from './accounts.tsx';

// Reload-restored and programmatic focus should not look like keyboard navigation.
// Keep focus itself (and existing traps/return targets), changing only its visual ring.
document.documentElement.dataset.inputMethod = 'pointer';
document.addEventListener('pointerdown', () => { document.documentElement.dataset.inputMethod = 'pointer'; }, true);
document.addEventListener('keydown', event => {
  if (['Tab', 'Enter', ' ', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    document.documentElement.dataset.inputMethod = 'keyboard';
  }
}, true);

import { itemLocation, parseNavigation, type Tab, type SettingsPage, type Navigation } from '../shared/navigation.ts';

const settingsTitles: Record<SettingsPage, string> = { menu: 'Settings', balances: 'Account balances', organization: 'Budget organization', profile: 'Profile', preferences: 'Budget preferences', export: 'Export data', users: 'Household users', onboarding: 'Onboarding preview' };
const shortMonthFormat = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
function NavIcon({ name }: { name: 'budget' | 'transactions' | 'profile' | 'settings' | 'plus' | 'history' }) {
  const paths = { settings: 'M10 2h4l.5 2.3 2 1.2 2.3-.7 2 3.4-1.8 1.6v2.4l1.8 1.6-2 3.4-2.3-.7-2 1.2L14 20h-4l-.5-2.3-2-1.2-2.3.7-2-3.4L5 12.2V9.8L3.2 8.2l2-3.4 2.3.7 2-1.2L10 2ZM16 11a4 4 0 1 1-8 0 4 4 0 0 1 8 0', budget: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z', transactions: 'M5 4h14v16H5ZM8 8h8M8 12h8M8 16h5', profile: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0', plus: 'M12 5v14M5 12h14', history: 'M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7M12 7v5l3 2' };
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
// Material Symbols Outlined, Google (Apache-2.0); local SVGs, no font request.
function SettingsIcon({ name }: { name: 'list_alt' | 'group' | 'export_notes' }) {
  const paths = {"list_alt": "M320-280q17 0 28.5-11.5T360-320q0-17-11.5-28.5T320-360q-17 0-28.5 11.5T280-320q0 17 11.5 28.5T320-280Zm0-160q17 0 28.5-11.5T360-480q0-17-11.5-28.5T320-520q-17 0-28.5 11.5T280-480q0 17 11.5 28.5T320-440Zm0-160q17 0 28.5-11.5T360-640q0-17-11.5-28.5T320-680q-17 0-28.5 11.5T280-640q0 17 11.5 28.5T320-600Zm120 320h240v-80H440v80Zm0-160h240v-80H440v80Zm0-160h240v-80H440v80ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z", "group": "M40-160v-112q0-34 17.5-62.5T104-378q62-31 126-46.5T360-440q66 0 130 15.5T616-378q29 15 46.5 43.5T680-272v112H40Zm720 0v-120q0-44-24.5-84.5T666-434q51 6 96 20.5t84 35.5q36 20 55 44.5t19 53.5v120H760ZM360-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47Zm400-160q0 66-47 113t-113 47q-11 0-28-2.5t-28-5.5q27-32 41.5-71t14.5-81q0-42-14.5-81T544-792q14-5 28-6.5t28-1.5q66 0 113 47t47 113ZM120-240h480v-32q0-11-5.5-20T580-306q-54-27-109-40.5T360-360q-56 0-111 13.5T140-306q-9 5-14.5 14t-5.5 20v32Zm240-320q33 0 56.5-23.5T440-640q0-33-23.5-56.5T360-720q-33 0-56.5 23.5T280-640q0 33 23.5 56.5T360-560Zm0 320Zm0-400Z", "export_notes": "m648-140 112-112v92h40v-160H640v40h92L620-168l28 28Zm-448 20q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v268q-19-9-39-15.5t-41-9.5v-243H200v560h242q3 22 9.5 42t15.5 38H200Zm0-120v40-560 243-3 280Zm80-40h163q3-21 9.5-41t14.5-39H280v80Zm0-160h244q32-30 71.5-50t84.5-27v-3H280v80Zm0-160h400v-80H280v80ZM720-40q-83 0-141.5-58.5T520-240q0-83 58.5-141.5T720-440q83 0 141.5 58.5T920-240q0 83-58.5 141.5T720-40Z"};
  return <svg viewBox="0 -960 960 960" width="24" height="24" fill="currentColor" aria-hidden="true"><path d={paths[name]} /></svg>;
}
// Material Symbols Outlined edit_square, Google (Apache-2.0); local SVG, no font request.
function EditItemIcon() {
  return <svg viewBox="0 -960 960 960" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h357l-80 80H200v560h560v-278l80-80v358q0 33-23.5 56.5T760-120H200Zm280-360ZM360-360v-170l367-367q12-12 27-18t30-6q16 0 30.5 6t26.5 18l56 57q11 12 17 26.5t6 29.5q0 15-5.5 29.5T897-728L530-360H360Zm481-424-56-56 56 56ZM440-440h56l232-232-28-28-29-28-231 231v57Zm260-260-29-28 29 28 28 28-28-28Z" /></svg>;
}
// Material Symbols Outlined calendar_today weight 300, Google (Apache-2.0); local SVG.
function ActivityCalendarIcon() {
  return <svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M212.31-100Q182-100 161-121q-21-21-21-51.31v-535.38Q140-738 161-759q21-21 51.31-21h55.38v-84.61h61.54V-780h303.08v-84.61h60V-780h55.38Q778-780 799-759q21 21 21 51.31v535.38Q820-142 799-121q-21 21-51.31 21H212.31Zm0-60h535.38q4.62 0 8.46-3.85 3.85-3.84 3.85-8.46v-375.38H200v375.38q0 4.62 3.85 8.46 3.84 3.85 8.46 3.85ZM200-607.69h560v-100q0-4.62-3.85-8.46-3.84-3.85-8.46-3.85H212.31q-4.62 0-8.46 3.85-3.85 3.84-3.85 8.46v100Zm0 0V-720v112.31Z" /></svg>;
}
function paymentDateLabel(value: string) {
  const date = new Date(`${value}T12:00:00Z`), day = date.getUTCDate();
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] ?? 'th');
  return `${shortMonthFormat.format(date)} ${day}${suffix}`;
}
function AmountViewIcon({ view }: { view: 'planned' | 'spent' | 'remaining' }) {
  const paths = { planned: 'M8 4H5v17h14V4h-3M9 2h6v5H9ZM8 11h8M8 15h5', spent: 'M5 3h14v18l-3-2-4 2-4-2-3 2ZM8 7h8M8 11h8M8 15h4', remaining: 'M3 6h16v14H3ZM3 6V4h13v2M15 11h6v5h-6ZM17 13.5h1' };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[view]} /></svg>;
}
// Material Symbols Outlined, Google (Apache-2.0); kept inline to avoid remote font requests.
function FundTypeIcon({ savings, future = false }: { savings: boolean; future?: boolean }) {
  const label = future ? 'Future expense fund' : savings ? 'Savings fund' : 'Carryover item';
  const paths = {"currency_exchange": "M480-40q-112 0-206-51T120-227v107H40v-240h240v80h-99q48 72 126.5 116T480-120q75 0 140.5-28.5t114-77q48.5-48.5 77-114T840-480h80q0 91-34.5 171T791-169q-60 60-140 94.5T480-40Zm-36-160v-52q-47-11-76.5-40.5T324-370l66-26q12 41 37.5 61.5T486-314q33 0 56.5-15.5T566-378q0-29-24.5-47T454-466q-59-21-86.5-50T340-592q0-41 28.5-74.5T446-710v-50h70v50q36 3 65.5 29t40.5 61l-64 26q-8-23-26-38.5T482-648q-35 0-53.5 15T410-592q0 26 23 41t83 35q72 26 96 61t24 77q0 29-10 51t-26.5 37.5Q583-274 561-264.5T514-250v50h-70ZM40-480q0-91 34.5-171T169-791q60-60 140-94.5T480-920q112 0 206 51t154 136v-107h80v240H680v-80h99q-48-72-126.5-116T480-840q-75 0-140.5 28.5t-114 77q-48.5 48.5-77 114T120-480H40Z", "savings": "M640-520q17 0 28.5-11.5T680-560q0-17-11.5-28.5T640-600q-17 0-28.5 11.5T600-560q0 17 11.5 28.5T640-520Zm-320-80h200v-80H320v80ZM180-120q-34-114-67-227.5T80-580q0-92 64-156t156-64h200q29-38 70.5-59t89.5-21q25 0 42.5 17.5T720-820q0 6-1.5 12t-3.5 11q-4 11-7.5 22.5T702-751l91 91h87v279l-113 37-67 224H480v-80h-80v80H180Zm60-80h80v-80h240v80h80l62-206 98-33v-141h-40L620-720q0-20 2.5-38.5T630-796q-29 8-51 27.5T547-720H300q-58 0-99 41t-41 99q0 98 27 191.5T240-200Zm240-298Z"};
  return <svg className="fund-type-icon" viewBox="0 -960 960 960" fill="currentColor" role="img" aria-label={label}><title>{label}</title><path d={paths[savings ? 'savings' : 'currency_exchange']} /></svg>;
}
function FundLineName({ line }: { line: Line }) {
  if (!line.carryover) return <>{line.name}</>;
  const parts = line.name.match(/^(.*\s)?(\S+)$/u);
  return <>{parts?.[1]}<span className="fund-name-end"><span>{parts?.[2] ?? line.name}</span><FundTypeIcon savings={isSavingsFund(line)} future={line.section === 'Future Expenses'} /></span></>;
}
// Material Symbols Outlined, Google (Apache-2.0); local SVGs, no remote font.
function BudgetHeaderIcon({ name }: { name: 'calendar_add_on' | 'search' }) {
  const paths = {"calendar_add_on": "M680-80v-120H560v-80h120v-120h80v120h120v80H760v120h-80Zm-480-80q-33 0-56.5-23.5T120-240v-480q0-33 23.5-56.5T200-800h40v-80h80v80h240v-80h80v80h40q33 0 56.5 23.5T760-720v244q-20-3-40-3t-40 3v-84H200v320h280q0 20 3 40t11 40H200Zm0-480h480v-80H200v80Zm0 0v-80 80Z", "search": "M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z"};
  return <svg viewBox="0 -960 960 960" width="24" height="24" fill="currentColor" aria-hidden="true"><path d={paths[name]} /></svg>;
}
function App() {
  const accounts = useAccounts();
  const settingsAccess = accounts.demo || accounts.user?.role === 'admin';
  const mobile = useMobileLayout();
  const { budget, save: saveShared, saving } = useSharedBudget();
  const money = (value: number) => formatMoney(value, budget.currency);
  const [month, setMonth] = useState(() => parseNavigation(window.location.hash, budget, settingsAccess).detailMonth ?? activeBudgetMonth(budget) ?? Object.keys(budget.monthClosures ?? {}).sort().at(-1) ?? monthInZone(budget.timezone));
  const [navigation, setNavigation] = useState<Navigation>(() => parseNavigation(window.location.hash, budget, settingsAccess));
  const { tab, settingsPage } = navigation;
  const archive = navigation.archiveMonth ? budget.historicalMonths?.[navigation.archiveMonth] : undefined;
  const displayMonth = archive?.month ?? month;
  const previousNavigation = useRef(navigation);
  const [modal, setModal] = useState<'entry' | 'payment' | 'line' | 'details' | 'close' | 'close-required' | 'start' | null>(() => navigation.detailId ? 'details' : null);
  const [closeFund, setCloseFund] = useState('');
  const [closeFundName, setCloseFundName] = useState('');
  const [closeReviewed, setCloseReviewed] = useState(false);
  const [closeAction, setCloseAction] = useState<'transaction' | 'savings' | 'contribute' | null>(null);
  const [returnToCloseout, setReturnToCloseout] = useState(false);
  const [closeUnspent, setCloseUnspent] = useState<Record<string, number>>({});
  const [closeChoices, setCloseChoices] = useState<Record<string, DeficitChoice>>({});
  const [closeBasis, setCloseBasis] = useState<'received' | 'planned'>('received');
  const [startTarget, setStartTarget] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [budgetQuery, setBudgetQuery] = useState('');
  const [transactionQuery, setTransactionQuery] = useState('');
  const transactionSearchInput = useRef<HTMLInputElement>(null);
  useEffect(() => { setTransactionQuery(''); }, [tab, month]);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => { setSearchOpen(false); setBudgetQuery(''); }, [tab, displayMonth]);
  function closeSearch() { setBudgetQuery(''); setSearchOpen(false); searchToggle.current?.focus({ preventScroll: true }); }

  const [amountView, setAmountView] = useState<'planned' | 'spent' | 'remaining'>('remaining');
  const [detailLine, setDetailLine] = useState(navigation.detailId ?? '');
  const [returnToDetails, setReturnToDetails] = useState(false);
  const [editing, setEditing] = useState<Line | null>(null);
  const [lineCarryover, setLineCarryover] = useState(false);
  const [lineKind, setLineKind] = useState<'fund' | 'spending'>('spending');
  const [section, setSection] = useState<Section>('Spending');
  const [entryLine, setEntryLine] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const entryId = useRef('');
  const entryOpener = useRef<HTMLElement | null>(null);
  const [paymentLineId, setPaymentLineId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [remainderChoice, setRemainderChoice] = useState('keep');
  const [remainderTarget, setRemainderTarget] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const dialog = useRef<HTMLElement>(null);
  const inlineDetails = !mobile && tab === 'budget' && !!navigation.detailId;
  const mobileDetails = mobile && tab === 'budget' && !!navigation.detailId;
  const scrolledAllocation = useCompactAllocation(mobile && tab === 'budget' && !mobileDetails, displayMonth);
  const compactAllocation = mobile && tab === 'budget' && !mobileDetails && (searchOpen || scrolledAllocation);
  const allocationBudget = useMemo(() => archive ? historicalAllocationBudget(archive, budget) : budget, [archive, budget]);
  const modalOpen = Boolean(modal && !((inlineDetails || mobileDetails) && modal === 'details'));
  const detailPanel = useRef<HTMLElement>(null);
  const detailOpener = useRef<HTMLElement | null>(null);
  function navigate(destination: Tab, page: SettingsPage = 'menu', replace = false) {
    if (destination === 'settings' && !settingsAccess) page = 'profile';
    const hash = `#/${destination}${destination === 'settings' && page !== 'menu' ? `/${page}` : ''}`;
    if (window.location.hash !== hash) {
      const state = { settingsParent: destination === 'settings' && page !== 'menu' && tab === 'settings' && settingsPage === 'menu' };
      if (replace) window.history.replaceState(state, '', hash); else window.history.pushState(state, '', hash);
    }
    setNavigation({ tab: destination, settingsPage: page }); setError(''); setNotice(''); setModal(null); setReturnToDetails(false);
  }
  function backToSettings() {
    if (window.history.state?.settingsParent) window.history.back(); else navigate('settings', 'menu', true);
  }
  useEffect(() => {
    const restore = () => {
      const next = parseNavigation(window.location.hash, budget, settingsAccess);
      if (next.tab === 'settings' && !settingsAccess && window.location.hash !== '#/settings/profile') window.history.replaceState(null, '', '#/settings/profile');
      setNavigation(next); setDetailLine(next.detailId ?? '');
      if (next.detailMonth) setMonth(next.detailMonth);
      setModal(next.detailId ? 'details' : null); setReturnToDetails(false); setError(''); setNotice('');
      if (window.location.hash.startsWith('#/budget/item/') && !next.detailId) window.history.replaceState(null, '', '#/budget');
    };
    window.addEventListener('popstate', restore); window.addEventListener('hashchange', restore);
    return () => { window.removeEventListener('popstate', restore); window.removeEventListener('hashchange', restore); };
  }, [budget, settingsAccess]);
  useEffect(() => {
    if (!settingsAccess && navigation.tab === 'settings' && (navigation.settingsPage !== 'profile' || window.location.hash !== '#/settings/profile')) navigate('settings', 'profile', true);
  }, [settingsAccess, navigation]);
  useEffect(() => {
    // Read the live URL: a hash change can arrive before mount effects attach listeners.
    const current = parseNavigation(window.location.hash, budget, settingsAccess);
    if (current.detailId) {
      setNavigation(current); setDetailLine(current.detailId); setMonth(current.detailMonth!); setModal('details');
    } else if (window.location.hash.startsWith('#/budget/item/')) window.history.replaceState(null, '', '#/budget');
  }, []);
  useEffect(() => {
    const previous = previousNavigation.current; previousNavigation.current = navigation;
    if (previous.tab === tab && previous.settingsPage === settingsPage) return;
    window.scrollTo(0, 0);
    if (tab === 'settings' && settingsPage === 'menu' && previous.tab === 'settings' && previous.settingsPage !== 'menu') document.querySelector<HTMLButtonElement>(`[data-settings-page="${previous.settingsPage}"]`)?.focus();
    else document.getElementById('page-title')?.focus();
  }, [navigation, tab, settingsPage]);
  function closeModal() { setError(''); if (returnToCloseout && modal === 'entry') { setReturnToCloseout(false); setModal('close'); } else if (returnToDetails && (modal === 'entry' || modal === 'line' || modal === 'payment')) { setReturnToDetails(false); setModal('details'); } else if (navigation.detailId) { if (window.history.state?.detailParent) window.history.back(); else navigate('budget', 'menu', true); } else setModal(null); }
  // Detail pages use document scrolling so the browser can pull to refresh.
  // Only actual entry/edit dialogs should lock the page behind them.
  const bodyLocked = modalOpen;
  useEffect(() => {
    if (!bodyLocked) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [bodyLocked]);
  useEffect(() => {
    if (!mobileDetails) return;
    detailPanel.current?.focus({ preventScroll: true });
  }, [mobileDetails, detailLine]);
  useEffect(() => {
    if (!modalOpen) return;
    const previous = entryOpener.current ?? document.activeElement as HTMLElement | null;
    return () => { entryOpener.current = null; previous?.focus({ preventScroll: true }); };
  }, [modalOpen]);
  useEffect(() => {
    if (!modalOpen) return;
    const focusable = () => [...(dialog.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, [tabindex="0"]') ?? [])].filter(el => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
    focusable()[0]?.focus();
    dialog.current?.scrollTo(0, 0);
    function trap(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); closeModal(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable(), first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener('keydown', trap);
    return () => document.removeEventListener('keydown', trap);
  }, [modal, returnToDetails, returnToCloseout, modalOpen]);
  // Mobile keyboards can shrink and pan the visual viewport without resizing
  // the layout viewport. Keep item/transaction actions in that visible area.
  useEffect(() => {
    if ((modal !== 'line' && modal !== 'entry' && modal !== 'close' && modal !== 'start') || !modalOpen) return;
    const viewport = window.visualViewport;
    const backdrop = dialog.current?.parentElement;
    if (!viewport || !backdrop) return;
    const update = () => {
      backdrop.style.setProperty('--item-viewport-height', `${viewport.height}px`);
      backdrop.style.setProperty('--item-viewport-top', `${viewport.offsetTop}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      backdrop.style.removeProperty('--item-viewport-height');
      backdrop.style.removeProperty('--item-viewport-top');
    };
  }, [modal, modalOpen]);
  useEffect(() => {
    if (mobileDetails) window.scrollTo(0, 0);
    else detailPanel.current?.scrollTo(0, 0);
  }, [detailLine, month, mobileDetails]);
  useEffect(() => {
    if (!(inlineDetails || mobileDetails) || modal !== 'details') return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); closeModal(); } };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [inlineDetails, mobileDetails, modal, navigation]);
  useEffect(() => {
    if (!navigation.detailId && detailOpener.current) { detailOpener.current.focus(); detailOpener.current = null; }
  }, [navigation.detailId]);
  const visible = useMemo(() => monthLines(budget, month), [budget, month]);
  const filteredLines = useMemo(() => visible.filter(line => matchesBudgetSearch(line, budgetQuery)), [visible, budgetQuery]);
  const balances = useMemo(() => new Map(visible.map(line => [line.id, balance(budget, line, month)])), [budget, visible, month]);
  const accountBalances = useMemo(() => {
    const accounts = new Map<string, number>();
    for (const line of visible) if (line.section === 'Savings' || line.section === 'Future Expenses') accounts.set(line.group, (accounts.get(line.group) ?? 0) + balances.get(line.id)!.remaining);
    return accounts;
  }, [visible, balances]);
  // Item details share this list with Transactions, including breakdown totals.
  const needsEntries = tab === 'transactions' || Boolean(navigation.detailId);
  const entries = useMemo(() => needsEntries ? newestTransactions(budget.transactions.filter(t => t.date.startsWith(month))) : [], [budget.transactions, month, needsEntries]);
  // Search all recorded months without widening the item-detail activity source.
  const transactionRows = useMemo(() => {
    if (tab !== 'transactions') return [];
    const terms = transactionQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const linesByMonth = new Map<string, Map<string, Line>>();
    return (terms.length ? newestTransactions(budget.transactions) : entries).flatMap(entry => {
      const entryMonth = entry.date.slice(0, 7);
      if (!linesByMonth.has(entryMonth)) linesByMonth.set(entryMonth, new Map(monthLines(budget, entryMonth).map(line => [line.id, line])));
      const name = linesByMonth.get(entryMonth)?.get(entry.lineId)?.name || 'Transaction';
      const searchable = terms.length ? [entry.payee, entry.note, name, entry.date, monthLabel(entryMonth), formatMoney(entry.amountCents, budget.currency), (entry.amountCents / 100).toFixed(2)].join(' ').toLocaleLowerCase() : '';
      return terms.every(term => searchable.includes(term)) ? [{ entry, name, readOnly: !!budget.monthClosures?.[entryMonth] || (budget.activeMonth !== undefined && budget.activeMonth !== entryMonth) }] : [];
    });
  }, [tab, transactionQuery, budget, entries]);
  function save(next: Budget, message = 'Saved') { saveShared(next); setNotice(accounts.demo ? message : ''); }
  function deleteEntry(entry: Transaction) {
    if (!confirm('Delete this transaction? This also updates the budget line balance.')) return;
    try { save(removeTransaction(budget, entry.id), 'Transaction removed.'); }
    catch (e) { setError((e as Error).message); }
  }
  function openLine(item?: Line, target: Section = 'Spending', fromDetails = false) { setReturnToDetails(fromDetails); setEditing(item ?? null); setLineCarryover(item?.carryover ?? (target === 'Savings' || target === 'Future Expenses')); setLineKind(item ? isSavingsFund(item) ? 'fund' : 'spending' : target === 'Savings' || target === 'Future Expenses' ? 'fund' : 'spending'); setSection(item?.section ?? target); setError(''); setModal('line'); }
  const deleteProblem = editing ? itemDeletionProblem(budget, editing.id, month) : null;
  function deleteEditingItem() {
    if (!editing || saving || readOnly) return;
    const problem = itemDeletionProblem(budget, editing.id, month);
    if (problem) { setError(problem); return; }
    if (!confirm(`Delete “${editing.name}” from ${monthLabel(month)} and future budgets? Its planned amount will be removed. Past closed months stay unchanged. Add it again as a new item if you need it later.`)) return;
    try { save(deleteBudgetItem(budget, editing.id, month)); setEditing(null); setDetailLine(''); navigate('budget', 'menu', true); window.scrollTo(0, 0); requestAnimationFrame(() => document.querySelector<HTMLElement>('#page-title')?.focus({ preventScroll: true })); }
    catch (error) { setError((error as Error).message); }
  }
  function openEntry(lineId = '', fromDetails = false, opener = document.activeElement as HTMLElement | null) {
    if (!modalOpen) entryOpener.current = opener;
    setReturnToDetails(fromDetails); setEntryLine(lineId); setEntryDate(dateInZone(budget.timezone));
    entryId.current = crypto.randomUUID(); setError(''); setModal('entry');
  }
  function openDetails(line: Line) {
    const hash = itemLocation(line.id, month);
    detailOpener.current = document.activeElement as HTMLElement | null;
    if (window.location.hash !== hash) {
      if (inlineDetails) window.history.replaceState(window.history.state, '', hash);
      else window.history.pushState({ detailParent: true }, '', hash);
    }
    setNavigation({ tab: 'budget', settingsPage: 'menu', detailId: line.id, detailMonth: month });
    setDetailLine(line.id); setError(''); setReturnToDetails(false); setModal('details');
  }
  const activeMonth = activeBudgetMonth(budget);
  const previousActiveMonth = useRef(activeMonth);
  useEffect(() => {
    const previous = previousActiveMonth.current; previousActiveMonth.current = activeMonth;
    if (activeMonth && activeMonth !== previous && (month === previous || (!budget.plans[month] && !budget.monthClosures?.[month]))) {
      setMonth(activeMonth);
      if (navigation.detailId) navigate('budget', 'menu', true);
    }
  }, [activeMonth]);
  const readOnly = !!archive || month !== activeMonth || !!budget.monthClosures?.[month];
  const plannedRemainder = useMemo(() => summary(budget, month).left, [budget, month]);
  const closing = useMemo(() => closeoutPreview(budget, month, closeBasis, closeChoices, closeUnspent), [budget, month, closeBasis, closeChoices, closeUnspent]);
  const unspentChoiceIncomplete = closing.availableUnspent > 0 && (!closeAction || closeAction === 'transaction' || (closeAction === 'contribute' && closing.allocatedUnspent === 0));
  const overspentItems = [...closing.unused.filter(item => item.amountCents < 0).map(item => ({ ...item, amountCents: -item.amountCents })), ...closing.deficits];
  const overspentTotal = overspentItems.reduce((sum, item) => sum + item.amountCents, 0);
  const closeDestinationIncomplete = closing.surplus > 0 && (!closeFund || (closeFund === '__new__' && !closeFundName.trim()));
  const closeReady = closeReviewed && !unspentChoiceIncomplete && !closeDestinationIncomplete && closing.issues.length === 0;
  const selectedLine = visible.find(line => line.id === detailLine);
  const selectedBalance = selectedLine ? balances.get(selectedLine.id)! : null;
  const selectedEntries = entries.filter(entry => entry.lineId === detailLine);
  const singleStatus = selectedLine?.singlePayment ? singlePaymentStatus(budget, selectedLine, month) : null;
  const shortcutEntry = selectedLine ? singlePaymentEntry(budget, selectedLine.id, month) : undefined;
  const paymentDate = shortcutEntry?.date ?? selectedEntries.find(entry => entry.kind !== 'refund')?.date;
  const paymentLine = visible.find(line => line.id === paymentLineId);
  const paymentStatus = paymentLine?.singlePayment ? singlePaymentStatus(budget, paymentLine, month) : null;
  function openPayment(line: Line, fromDetails = false, opener = document.activeElement as HTMLElement | null) {
    if (readOnly || saving) return;
    if (!modalOpen) entryOpener.current = opener;
    setPaymentLineId(line.id); setPaymentAmount(singlePaymentStatus(budget, line, month).remaining);
    setEntryDate(dateInZone(budget.timezone)); setRemainderChoice('keep'); setRemainderTarget('');
    entryId.current = crypto.randomUUID(); setError(''); setReturnToDetails(fromDetails); setModal('payment');
  }
  function toggleSinglePayment() {
    if (!selectedLine || !singleStatus || readOnly || saving) return;
    try {
      setError('');
      if (singleStatus.complete) { save(undoSinglePayment(budget, selectedLine.id, month)); return; }
      openPayment(selectedLine, true);
    } catch (e) { setError((e as Error).message); }
  }
  const paymentRemainder = paymentLine?.section !== 'Income' && paymentStatus ? Math.max(0, paymentStatus.remaining - paymentAmount) : 0;
  function submitPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentLine || !paymentStatus || readOnly || saving || paymentStatus.complete || paymentStatus.remaining <= 0) return;
    try {
      const data = new FormData(event.currentTarget), amountCents = cents(String(data.get('amount')));
      const remainder = paymentLine.section !== 'Income' ? Math.max(0, paymentStatus.remaining - amountCents) : 0;
      if (remainder && remainderChoice === 'move' && !remainderTarget) throw new Error('Choose a budget item for the remainder.');
      const actor = accounts.user ? { id: accounts.user.id, name: accounts.user.name, username: accounts.user.username } : undefined;
      save(recordSinglePayment(budget, paymentLine.id, month, entryId.current, String(data.get('date')), actor, { amountCents, ...(remainder && remainderChoice === 'move' ? { remainderTargetId: remainderTarget } : {}) }));
      closeModal();
    } catch (e) { setError((e as Error).message); }
  }
  const detailProgress = selectedLine && selectedBalance ? lineProgress(selectedLine, selectedBalance) : null;
  function displayedAmount(line: Line) { const item = balances.get(line.id)!; return amountView === 'planned' ? item.planned : amountView === 'spent' ? item.actual : item.remaining; }
  function amountLabel(income = false) { return amountView === 'planned' ? 'Planned' : amountView === 'spent' ? income ? 'Received' : 'Spent' : income ? 'To receive' : 'Remaining'; }
  function submitLine(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    try {
      assertMonthEditable(budget, month);
      const name = String(data.get('name') ?? '').trim(); if (!name) throw new Error('Give this line a name.');
      const planned = cents(String(data.get('planned')));
      const carryover = section !== 'Income' && data.get('itemType') !== 'monthly';
      const inputOpening = String(data.get('opening') || '0');
      const enteredOpening = carryover ? (inputOpening.startsWith('-') ? -cents(inputOpening.slice(1)) : cents(inputOpening)) : 0;
      const openingCents = editing?.openingCents ?? enteredOpening;
      const rolloverKind = carryover ? lineKind : undefined;
      const targetCents = carryover && rolloverKind === 'fund' ? cents(String(data.get('target') || '0')) : 0;
      const line: Line = { id: editing?.id ?? crypto.randomUUID(), name, section, group: String(data.get('group') ?? '').trim(), favorite: editing?.favorite ?? false, carryover, ...(rolloverKind ? { rolloverKind } : {}), openingCents, ...(targetCents ? { targetCents } : {}), startMonth: editing?.startMonth ?? month };
      const base = editing ? editBudgetItem(budget, editing.id, line.name, line.section, line.group) : budget;
      const lines = editing ? base.lines.map(l => l.id === line.id ? line : l) : [...base.lines, line];
      const typed = editing ? setItemType(base, line.id, month, carryover ? lineKind : 'monthly', enteredOpening, targetCents) : { ...base, lines };
      const configured = setSinglePayment(typed, line.id, month, data.get('singlePayment') === 'on');
      const next = { ...configured, plans: { ...budget.plans, [month]: { ...budget.plans[month], [line.id]: planned } } };
      save(next); closeModal();
    } catch (e) { setError((e as Error).message); }
  }
  function submitEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    try {
      const line = budget.lines.find(l => l.id === data.get('line')); if (!line) throw new Error('Choose a budget line.');
      const entry: Transaction = { id: entryId.current, lineId: line.id, amountCents: cents(String(data.get('amount'))), kind: line.section === 'Income' ? 'income' : data.get('refund') === 'on' ? 'refund' : 'expense', date: String(data.get('date')), payee: '', note: String(data.get('note') ?? '').trim(), ...(accounts.user ? { addedBy: { id: accounts.user.id, name: accounts.user.name, username: accounts.user.username } } : {}) };
      save(addTransaction(budget, entry)); closeModal();
    } catch (e) { setError((e as Error).message); }
  }
  function selectMonth(target: string) {
    setBudgetQuery(''); setSearchOpen(false); setError(''); setReturnToDetails(false);
    if (budget.historicalMonths?.[target]) { window.location.hash = `#/budget?archive=${target}`; return; }
    if (archive) navigate('budget');
    if (target === activeMonth || budget.monthClosures?.[target]) { setMonth(target); if (navigation.detailId) navigate('budget', 'menu', true); return; }
    if (activeMonth && target > activeMonth) { setMonth(activeMonth); setStartTarget(nextMonth(activeMonth, 1)); setCloseBasis('received'); setCloseAction(null); setReturnToCloseout(false); setCloseFund(''); setModal('close-required'); return; }
    if (!activeMonth && target === nextBudgetMonth(budget)) { setStartTarget(target); setModal('start'); return; }
    setNotice(activeMonth ? `No open budget for ${monthLabel(target)}. Close ${monthLabel(activeMonth)} before starting the next month.` : `The next month to start is ${monthLabel(nextBudgetMonth(budget))}.`);
  }
  function openCloseout() { setError(''); setReturnToDetails(false); setCloseBasis('received'); setCloseAction(null); setReturnToCloseout(false); setCloseFund(''); setCloseFundName(''); setCloseReviewed(false); setCloseChoices({}); setCloseUnspent({}); setStartTarget(nextMonth(month, 1)); setModal('close'); }
  function submitCloseout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    try {
      if (unspentChoiceIncomplete) throw new Error('Choose how to handle unspent money before closing.');
      if (data.get('reviewed') !== 'on') throw new Error('Confirm the month’s income and activity have been reviewed.');
      const fund = String(data.get('fund') ?? '');
      const target = fund === '__new__' ? { id: crypto.randomUUID(), name: String(data.get('fundName') ?? '') } : fund || null;
      const next = closeBudgetMonth(budget, month, closeBasis, target, new Date().toISOString(), closeChoices, closeUnspent);
      save(next, `${monthLabel(month)} closed. Your next month is ready to start.`); setModal('start');
    } catch (e) { setError((e as Error).message); }
  }
  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(budget, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `household-budget-${month}.json`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function renderLine(line: Line, favoriteView = false) {
    const item = balances.get(line.id)!;
    const progress = lineProgress(line, item).fraction * 100;
    return <div className={`line ${inlineDetails && detailLine === line.id ? 'is-selected' : ''}`} key={`${favoriteView ? 'fav' : 'line'}-${line.id}`}>
      <div className="line-main"><button className="line-name" aria-current={inlineDetails && detailLine === line.id ? 'true' : undefined} onClick={() => openDetails(line)} aria-label={`View ${line.name} details`}><span className="line-title"><FundLineName line={line} /></span></button></div>
      {amountView === 'planned' && !readOnly ? <PlannedAmount key={month} name={line.name} amount={item.planned} formatted={money(item.planned)} formatAmount={money} balanceAdjustment={line.section === 'Income' ? -plannedRemainder : plannedRemainder} onSave={planned => {
        assertMonthEditable(budget, month);
        save({ ...budget, plans: { ...budget.plans, [month]: { ...budget.plans[month], [line.id]: planned } } });
      }} /> : <button className={`line-amount ${amountView === 'remaining' ? 'remaining-trigger' : ''} ${displayedAmount(line) < 0 ? 'negative' : ''}`} aria-label={`${amountView === 'remaining' && !readOnly ? `${line.singlePayment ? 'Confirm single payment for' : 'Add transaction for'} ${line.name}` : `View ${line.name} details`}: ${amountLabel(line.section === 'Income')} ${money(displayedAmount(line))}`} onClick={event => amountView === 'remaining' && !readOnly ? (line.singlePayment ? openPayment(line, false, event.currentTarget) : openEntry(line.id, false, event.currentTarget)) : openDetails(line)}>{money(displayedAmount(line))}</button>}
      <div className={`progress ${line.section !== 'Income' && item.remaining < 0 ? 'overdrawn' : ''}`} aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
    </div>;
  }
  const pageTitle = tab === 'transactions' ? 'Transactions' : tab === 'history' ? 'History' : settingsTitles[settingsPage];
  const itemDetails = selectedLine && selectedBalance ? <>
        {!inlineDetails && <div className="detail-toolbar"><button className="detail-back" aria-label="Close dialog" onClick={closeModal}><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 4-8 8 8 8" /></svg></button><span>{monthLabel(month)}</span></div>}
        <header className="item-detail-header">{inlineDetails && <button className="detail-back inline-detail-close" aria-label="Close item details" onClick={closeModal}><span aria-hidden="true">×</span></button>}<div className="detail-summary"><div className="detail-identity"><h2 id="item-detail-title"><FundLineName line={selectedLine} /></h2><p className="detail-category">{selectedLine.section}{selectedLine.group ? ` · ${selectedLine.group}` : ''}{readOnly ? ' · Closed month' : ''}</p></div><div className={`detail-remaining ${selectedBalance.remaining < 0 ? 'negative' : ''}`}><span>{selectedLine.section === 'Income' ? 'To receive' : selectedLine.carryover ? 'Available' : 'Remaining'}</span><strong>{money(selectedBalance.remaining)}</strong></div></div>
        <div className="detail-progress" role="progressbar" aria-label={detailProgress?.saved ? 'Fund target saved' : selectedLine.section === 'Income' ? 'Plan received' : 'Budget remaining'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((detailProgress?.fraction ?? 0) * 100)} aria-valuetext={detailProgress?.saved ? detailProgress.total > 0 ? `${money(detailProgress.amount)} saved of ${money(detailProgress.total)} target` : `${money(detailProgress.amount)} available; no target set` : `${money(detailProgress?.amount ?? 0)} ${selectedLine.section === 'Income' ? 'received' : 'remaining'} of ${money(detailProgress?.total ?? selectedBalance.planned)} ${selectedLine.section === 'Income' ? 'planned' : 'allowance'}`}><span style={{ width: `${(detailProgress?.fraction ?? 0) * 100}%` }} /></div></header>
        <div className="item-detail-content">
          <p className="detail-plan-summary">{detailProgress?.saved ? <><strong className={detailProgress.amount < 0 ? 'negative' : undefined}>{money(detailProgress.amount)}</strong> {detailProgress.total > 0 ? <>saved of <button disabled={readOnly} onClick={() => openLine(selectedLine, selectedLine.section, true)} aria-label="Edit fund target">{money(detailProgress.total)}</button> target</> : <>available · <button disabled={readOnly} onClick={() => openLine(selectedLine, selectedLine.section, true)} aria-label="Set fund target">Set a target</button></>}</> : <><strong className={(detailProgress?.amount ?? 0) < 0 ? 'negative' : undefined}>{money(detailProgress?.amount ?? 0)}</strong> {selectedLine.section === 'Income' ? 'received' : 'remaining'} of <button disabled={readOnly} onClick={() => openLine(selectedLine, selectedLine.section, true)} aria-label="Edit planned amount">{money(detailProgress?.total ?? selectedBalance.planned)}</button>{selectedLine.carryover ? ' available this month' : ''}</>}</p>
          {singleStatus && <section className="single-payment-action" aria-label="Single payment"><button className={`${singleStatus.complete ? 'secondary' : 'primary'} full`} disabled={readOnly || saving || (singleStatus.complete ? !shortcutEntry : singleStatus.remaining <= 0)} title={singleStatus.complete && shortcutEntry ? 'Undo last single payment' : undefined} onClick={toggleSinglePayment}>{singleStatus.complete ? <>{selectedLine.section === 'Income' ? 'Received' : 'Paid'}{paymentDate && <> <time dateTime={paymentDate}>{paymentDateLabel(paymentDate)}</time></>}</> : selectedLine.section === 'Income' ? 'Mark received' : 'Mark paid'}</button>{!singleStatus.planned && <p className="form-note">Set a planned amount in Edit item to use Single payment.</p>}</section>}
          <div className="detail-options">
            <button className="detail-option" disabled={readOnly} onClick={() => openLine(selectedLine, selectedLine.section, true)}><span className="detail-option-icon" aria-hidden="true"><EditItemIcon /></span><strong>Edit item</strong><span className="detail-option-value">{money(selectedBalance.planned)}</span><span className="detail-chevron" aria-hidden="true">›</span></button>
            <details className="detail-fund"><summary className="detail-option"><span className="detail-option-icon" aria-hidden="true"><NavIcon name="transactions" /></span><strong>Monthly breakdown</strong><span className="detail-option-value">{selectedLine.carryover ? 'Carryover' : ''}</span><span className="detail-chevron" aria-hidden="true">›</span></summary><section className="detail-section detail-fund-content" aria-label="Balance breakdown"><dl className="balance-breakdown">
            {(selectedLine.section === 'Savings' || selectedLine.section === 'Future Expenses') && <><dt>Account label</dt><dd>{selectedLine.group || 'Not assigned'}</dd></>}
            {selectedLine.carryover && <><dt>Carried into this month</dt><dd className={selectedBalance.opening < 0 ? 'negative' : undefined}>{money(selectedBalance.opening)}</dd>{!readOnly && <><dt>{isSavingsFund(selectedLine) ? 'Balance & target' : 'Carryover balance'}</dt><dd><button className="text-button" onClick={() => openLine(selectedLine, selectedLine.section, true)}>{isSavingsFund(selectedLine) ? 'Edit fund' : 'Edit carryover item'}</button></dd></>}{isSavingsFund(selectedLine) && !!selectedLine.targetCents && <><dt>Target amount</dt><dd>{money(selectedLine.targetCents)}</dd><dt>Still to target</dt><dd>{money(Math.max(0, selectedLine.targetCents - selectedBalance.remaining))}</dd></>}</>}
            <dt>{isSavingsFund(selectedLine) ? 'Planned contribution' : 'Planned this month'}</dt><dd>{money(selectedBalance.planned)}</dd>
            {selectedLine.section === 'Income' ? <><dt>Received this month</dt><dd>{money(selectedBalance.actual)}</dd></> : <><dt>Expenses this month</dt><dd>{money(selectedEntries.filter(t => t.kind === 'expense').reduce((sum, t) => sum + t.amountCents, 0))}</dd><dt>Refunds this month</dt><dd>{money(selectedEntries.filter(t => t.kind === 'refund').reduce((sum, t) => sum + t.amountCents, 0))}</dd></>}
            {selectedBalance.transferred !== 0 && <><dt>Closeout transfer</dt><dd>{selectedBalance.transferred > 0 ? '+' : ''}{money(selectedBalance.transferred)}</dd></>}<dt className="balance-result">{selectedLine.section === 'Income' ? 'Still to receive' : 'Available after activity'}</dt><dd className={`balance-result ${selectedBalance.remaining < 0 ? 'negative' : ''}`}>{money(selectedBalance.remaining)}</dd>
            </dl>{selectedLine.carryover && <p className="form-note">{selectedLine.section === 'Future Expenses' ? 'Money set aside for expected bills and planned purchases. Contributions count toward Spending, not long-term savings. Unused money rolls forward.' : isSavingsFund(selectedLine) ? 'Money reserved for a savings goal, such as an emergency fund, down payment or car. Progress measures savings toward the full target.' : 'Unused spending money rolls into next month, such as fun money, clothing or hobbies. No savings target is needed.'} This month’s plan is included in the available balance; no bank transfer is recorded.</p>}</section></details>
            <button className="detail-option detail-favorite" role="switch" aria-checked={selectedLine.favorite} aria-label="Favorite" onClick={() => save({ ...budget, lines: budget.lines.map(line => line.id === selectedLine.id ? { ...line, favorite: !line.favorite } : line) })}><span className="detail-option-icon favorite-icon" aria-hidden="true">★</span><strong>Favorite</strong><span className="detail-switch" aria-hidden="true"><span /></span></button>
          </div>
          <label className="detail-note"><span className="sr-only">Note for {selectedLine.name} in {monthLabel(month)}</span><textarea aria-label="Item note" placeholder="Add a note" maxLength={500} rows={2} readOnly={readOnly} value={budget.lineNotes?.[month]?.[selectedLine.id] ?? ''} onChange={event => save({ ...budget, lineNotes: { ...budget.lineNotes, [month]: { ...budget.lineNotes?.[month], [selectedLine.id]: event.target.value } } })} /></label>
          <section className="detail-section detail-activity-card"><h3>Activity this month</h3>{selectedEntries.length ? <ul className="detail-activity">{selectedEntries.map(t => { const date = new Date(`${t.date}T12:00:00Z`); return <li key={t.id}><time className="detail-date" dateTime={t.date}><ActivityCalendarIcon /><span>{shortMonthFormat.format(date)}</span><strong>{date.getUTCDate()}</strong></time><div><strong>{t.payee || (t.kind === 'refund' ? 'Refund' : selectedLine.name)}</strong>{t.note && <small>{t.note}</small>}<small className="transaction-author">Added by {t.addedBy?.name || t.addedBy?.username || 'Not recorded'}</small></div><div className="detail-activity-actions"><span className={t.kind === 'expense' ? 'negative' : undefined}>{t.kind === 'expense' ? '−' : '+'}{money(t.amountCents)}</span>{!readOnly && <button className="text-button" aria-label={`Remove ${t.payee || 'transaction'} on ${t.date}`} onClick={() => deleteEntry(t)}>Remove</button>}</div></li>; })}</ul> : <p className="detail-empty">No transactions for this item this month.</p>}</section>
          {!inlineDetails && <div className="detail-add-anchor"><button className="detail-add" disabled={readOnly} aria-label={selectedLine.section === 'Income' ? 'Record income' : 'Add transaction for this item'} onClick={() => openEntry(selectedLine.id, true)}><NavIcon name="plus" /></button></div>}
        </div>
      </> : null;
  return <>
    <header className={`month-header ${compactAllocation ? 'has-compact-allocation' : ''}`} hidden={mobileDetails} inert={mobileDetails} aria-hidden={mobileDetails || undefined}><div className={tab === 'budget' ? 'budget-header-layout' : undefined}><div className="budget-header-controls"><div className={`month-heading ${settingsAccess && tab === 'settings' && settingsPage !== 'menu' ? 'settings-child-header' : ''}`}>{settingsAccess && tab === 'settings' && settingsPage !== 'menu' && <button className="settings-back" aria-label="Back to Settings" onClick={backToSettings}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>}{tab === 'budget' ? <><button className="budget-header-action calendar-add" aria-label={`Create ${monthLabel(nextBudgetMonth(budget))} budget`} title={`Create ${monthLabel(nextBudgetMonth(budget))} budget`} disabled={saving} onClick={() => selectMonth(nextBudgetMonth(budget))}><BudgetHeaderIcon name="calendar_add_on" /></button><h1 tabIndex={-1} id="page-title" className="page-title budget-month-label">{monthLabel(displayMonth)}</h1><div className={`budget-search-inline ${searchOpen && !mobile ? 'is-open' : ''}`}> <button ref={searchToggle} className="budget-header-action budget-search-toggle" aria-label="Search budget" aria-expanded={searchOpen} aria-controls="budget-search-panel" onClick={() => { if (searchOpen) closeSearch(); else { flushSync(() => setSearchOpen(true)); searchInput.current?.focus(); } }}><BudgetHeaderIcon name="search" /></button>{!mobile && searchOpen && <div id="budget-search-panel" className="budget-search-inline-input"><input ref={searchInput} type="search" aria-label="Search budget items" placeholder="Search budget" value={budgetQuery} onChange={event => setBudgetQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); closeSearch(); } }} /><button type="button" aria-label="Clear budget search" onClick={() => { setBudgetQuery(''); searchInput.current?.focus(); }}>×</button></div>}</div></> : <h1 tabIndex={-1} id="page-title" className="page-title">{pageTitle}</h1>}</div>{tab === 'budget' && <div className="header-amounts"><div className="amount-switch" role="group" aria-label="Budget amounts">{(['planned', 'spent', 'remaining'] as const).map(view => <button key={view} aria-pressed={amountView === view} onClick={() => setAmountView(view)}><AmountViewIcon view={view} /><span>{view[0].toUpperCase() + view.slice(1)}</span></button>)}</div></div>}{tab === 'budget' && mobile && searchOpen && <div id="budget-search-panel" className="budget-search-panel"><div className="budget-search-inner"><div className="budget-search-field"><BudgetHeaderIcon name="search" /><input ref={searchInput} type="search" aria-label="Search budget items" placeholder="Search budget" value={budgetQuery} onChange={event => setBudgetQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); closeSearch(); } }} /><button type="button" aria-label="Clear budget search" onClick={() => { setBudgetQuery(''); searchInput.current?.focus(); }}>×</button></div></div></div>}{tab === 'transactions' && <div className="transaction-search-row"><div className="transaction-search-field"><BudgetHeaderIcon name="search" /><input ref={transactionSearchInput} type="search" aria-label="Search transactions" aria-describedby="transactions-context" placeholder="Search all months" value={transactionQuery} onChange={event => setTransactionQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setTransactionQuery(''); } }} />{transactionQuery && <button type="button" aria-label="Clear transaction search" onClick={() => { setTransactionQuery(''); transactionSearchInput.current?.focus(); }}>×</button>}</div></div>}</div></div>{compactAllocation && mobile && <CompactAllocation budget={allocationBudget} month={displayMonth} />}</header>
    <main className={tab === 'settings' ? 'settings-main' : tab === 'budget' ? [compactAllocation && 'allocation-is-compact', searchOpen && 'budget-searching'].filter(Boolean).join(' ') : undefined} hidden={mobileDetails} inert={mobileDetails} aria-hidden={mobileDetails || undefined}>
      {notice && tab !== 'budget' && <p className={"save-status"} role="status">{notice}</p>}
      {tab === 'history' ? <BudgetHistory budget={budget} onOpen={target => { selectMonth(target); navigate('budget'); window.scrollTo(0, 0); }} /> : tab === 'settings' ? settingsPage === 'organization' ? <BudgetOrganization budget={budget} onSave={next => save(next, 'Budget organization saved')} /> : settingsPage === 'menu' ? <section className="card settings-panel" aria-labelledby="page-title">
        <button className="settings-action" data-settings-page="balances" onClick={() => navigate('settings', 'balances')}><NavIcon name="budget" /><span>Account balances<small>Expected totals and reserved money by item</small></span><span aria-hidden="true">›</span></button>
        <button className="settings-action" data-settings-page="organization" onClick={() => navigate('settings', 'organization')}><SettingsIcon name="list_alt" /><span>Budget organization<small>Rename, reorder, and move budget items</small></span><span aria-hidden="true">›</span></button>
        <button className="settings-action" data-settings-page="profile" onClick={() => navigate('settings', 'profile')}><NavIcon name="profile" /><span>Profile<small>Account, sign-in, and theme</small></span><span aria-hidden="true">›</span></button>
        {accounts.user?.role === 'admin' && <button className="settings-action" data-settings-page="users" onClick={() => navigate('settings', 'users')}><SettingsIcon name="group" /><span>Household users<small>Add users and manage account access</small></span><span aria-hidden="true">›</span></button>}
        <button className="settings-action" data-settings-page="preferences" onClick={() => navigate('settings', 'preferences')}><NavIcon name="settings" /><span>Budget preferences<small>Currency and timezone</small></span><span aria-hidden="true">›</span></button>
        <button className="settings-action" data-settings-page="export" onClick={() => navigate('settings', 'export')}><SettingsIcon name="export_notes" /><span>Export data<small>Download your saved budget data</small></span><span aria-hidden="true">›</span></button>
        <section className="settings-about" aria-labelledby="settings-about-title">
          <h2 id="settings-about-title">About</h2>
          <p><strong>Household Budget</strong><span>Version {import.meta.env.VITE_APP_VERSION}</span></p>
          <a href="https://github.com/buildsbyben/household-budget" target="_blank" rel="noopener noreferrer">View on GitHub<span className="sr-only"> (opens in a new tab)</span></a>
        </section>
      </section> : <section className={settingsPage === 'balances' ? 'settings-balances' : 'card settings-detail'} key={settingsPage} aria-labelledby="page-title">
        {error && <p role="alert" className="error">{error}</p>}
        {settingsPage === 'balances' && <AccountBalances budget={budget} />}
        {settingsPage === 'profile' && <AccountProfile />}
        {settingsPage === 'onboarding' && (accounts.user?.role === 'admin' ? <OnboardingPreview budget={budget} /> : <p>Only the household admin can review onboarding.</p>)}
        {settingsPage === 'users' && <UserManagement />}
        {settingsPage === 'preferences' && <BudgetPreferences budget={budget} onSave={next => save(next, 'Budget preferences saved')} onError={setError} />}
        {settingsPage === 'export' && <><p>Download a JSON copy of your current budget, including plans, transactions, funds, and notes.</p><button className="primary full" onClick={exportData}>Download data</button><SavedBudgetVersions /></>}
      </section> : tab === 'budget' && archive ? <HistoricalMonthView key={archive.month} archive={archive} currency={budget.currency} amountView={amountView} query={budgetQuery} overview={<AllocationChart budget={allocationBudget} month={archive.month} />} onBack={() => navigate('history')} /> : tab === 'budget' ? <div className="budget-grid"><aside className="budget-sidebar"><section className="overview" aria-label="Monthly overview"><AllocationChart budget={budget} month={month} /></section>{inlineDetails && (modal === 'details' || returnToDetails) && <section ref={detailPanel} key={detailLine} className="item-details inline-item-details" aria-labelledby="item-detail-title">{itemDetails}</section>}</aside><div className="budget-main">
        {!budgetQuery.trim() && filteredLines.some(l => l.favorite) && <section className="card favorites"><div className="card-heading"><div><h2><span className="favorites-star" aria-hidden="true">★</span>Favorites</h2></div></div>{filteredLines.filter(l => l.favorite).map(l => renderLine(l, true))}</section>}
        {orderedSections(budget, month).map(target => {
          const lines = filteredLines.filter(l => l.section === target);
          if (budgetQuery.trim() && !lines.length) return null;
          const groups = [...new Set(lines.map(l => l.group))];
          const sectionAmount = visible.filter(l => l.section === target).reduce((sum, l) => sum + (target === 'Savings' || target === 'Future Expenses' ? (budget.plans[month]?.[l.id] ?? 0) : displayedAmount(l)), 0);
          return <section className="card" key={target}><div className="card-heading"><div><h2>{target}</h2></div><div aria-label={target === 'Savings' ? 'Budgeted for savings this month' : target === 'Future Expenses' ? 'Budgeted for future expenses this month' : undefined} className={`section-total ${sectionAmount < 0 ? 'negative' : ''}`}>{money(sectionAmount)}</div></div><div>
          {groups.map(group => <React.Fragment key={group}>{target === 'Savings' || target === 'Future Expenses' ? <h3 className="group-heading savings-account-heading" data-savings-account={group}><span>{group || 'No account assigned'}</span>{group && <strong className={`savings-account-total ${(accountBalances.get(group) ?? 0) < 0 ? 'negative' : ''}`} title="Sum of assigned items’ available balances">{money(accountBalances.get(group) ?? 0)}</strong>}</h3> : group && <h3 className="group-heading">{group}</h3>}{lines.filter(l => l.group === group).map(l => renderLine(l))}</React.Fragment>)}
          {!budgetQuery.trim() && <button className="add-line" disabled={readOnly} onClick={() => openLine(undefined, target)}>+ Add {target === 'Income' ? 'income' : 'item'}</button>}</div></section>;
        })}
        {budgetQuery.trim() && !filteredLines.length && <p className="empty" role="status">No budget items match “{budgetQuery}”.</p>}
      </div></div> : <section className="card transactions" aria-labelledby="page-title"><p id="transactions-context" className="transactions-month" role="status">{transactionQuery.trim() ? `All months · ${transactionRows.length} ${transactionRows.length === 1 ? 'transaction' : 'transactions'} found` : monthLabel(month)}</p>{transactionRows.length ? transactionRows.map(({ entry: t, name, readOnly: entryReadOnly }) => <div className="transaction" key={t.id}><div><strong>{t.payee || name}</strong><small className="transaction-meta">{t.date}{t.note ? ` · ${t.note}` : ''}</small><small className="transaction-author">Added by {t.addedBy?.name || t.addedBy?.username || 'Not recorded'}</small></div><span className={t.kind === 'expense' ? 'negative' : undefined}>{t.kind === 'income' || t.kind === 'refund' ? '+' : '−'}{money(t.amountCents)}</span><button className="icon-button" disabled={entryReadOnly} aria-label={`Delete ${t.payee || name}`} onClick={() => deleteEntry(t)}>×</button></div>) : <p className="empty">{transactionQuery.trim() ? 'No transactions match your search.' : 'No transactions yet. Add one when you’re ready.'}</p>}</section>}
      {tab === 'budget' && !archive && (!readOnly || !activeMonth) && <div className="budget-month-end" aria-label="Month-end actions">
        {!readOnly && <button className="primary" disabled={saving} onClick={openCloseout}>Close this month</button>}
        {!activeMonth && <button className="primary" disabled={saving} onClick={() => { setStartTarget(nextBudgetMonth(budget)); setError(''); setModal('start'); }}>Start {monthLabel(nextBudgetMonth(budget))}</button>}
        {!activeMonth && budget.monthClosures?.[month] && month === Object.keys(budget.monthClosures).sort().at(-1) && <button className="text-button" disabled={saving} onClick={() => { try { save(reopenLastBudgetMonth(budget, month), 'Month reopened. Closeout allocations reverted; recorded transactions are unchanged.'); } catch (e) { setNotice((e as Error).message); } }}>Reopen month</button>}
      </div>}
    </main>
    <nav className="bottom-nav" aria-label="Main navigation"><div className="bottom-nav-inner">
      <button className="nav-item" aria-current={tab === 'budget' ? 'page' : undefined} onClick={() => { setBudgetQuery(''); setSearchOpen(false); setMonth(activeBudgetMonth(budget) ?? Object.keys(budget.monthClosures ?? {}).sort().at(-1) ?? monthInZone(budget.timezone)); navigate('budget'); }}><NavIcon name="budget" /><span>Budget</span></button>
      <button className="nav-item" aria-current={tab === 'transactions' ? 'page' : undefined} onClick={() => navigate('transactions')}><NavIcon name="transactions" /><span>Transactions</span></button>
      <button className="add-transaction" disabled={readOnly} aria-label="Add transaction" onClick={() => selectedLine && modal === 'details' ? openEntry(selectedLine.id, true) : openEntry()}><NavIcon name="plus" /></button>
      <button className="nav-item" aria-current={tab === 'history' ? 'page' : undefined} onClick={() => navigate('history')}><NavIcon name="history" /><span>History</span></button>
      <button className="nav-item" aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => navigate('settings', settingsAccess ? 'menu' : 'profile')}><NavIcon name={settingsAccess ? 'settings' : 'profile'} /><span>{settingsAccess ? 'Settings' : 'Profile'}</span></button>
    </div></nav>
    {mobileDetails && <section ref={detailPanel} className="mobile-item-details item-details" tabIndex={-1} aria-labelledby="item-detail-title" inert={modalOpen}>{itemDetails}</section>}
    {modalOpen && <div className={`modal-backdrop${modal === 'line' || modal === 'entry' || modal === 'close' || modal === 'start' ? ' item-form-backdrop' : ''}`} onClick={e => { if (e.target === e.currentTarget) closeModal(); }}><section ref={dialog} className={`modal ${modal === 'close' || modal === 'start' ? 'item-form-modal closeout-modal' : modal === 'close-required' ? 'closeout-modal' : modal === 'payment' ? 'payment-modal' : modal === 'details' ? 'item-details' : modal === 'line' || modal === 'entry' ? 'item-form-modal' : ''}`} role="dialog" aria-modal="true" aria-labelledby={modal === 'details' ? 'item-detail-title' : 'modal-title'}>{modal === 'line' ? <div className="item-form-heading"><button type="button" className="icon-button" aria-label="Close dialog" onClick={closeModal}>×</button><h2 id="modal-title">{editing ? 'Edit Item' : 'New Item'}</h2><button className="primary" type="submit" form="item-form" disabled={saving}>{editing ? 'Save' : 'Add'}</button></div> : modal === 'entry' ? <div className="item-form-heading transaction-form-heading"><button type="button" className="icon-button" aria-label={returnToCloseout ? 'Back to closeout' : returnToDetails ? 'Back to item details' : 'Close dialog'} onClick={closeModal}>{returnToDetails || returnToCloseout ? '‹' : '×'}</button><h2 id="modal-title">Add transaction</h2><button className="primary" type="submit" form="transaction-form" aria-label="Save transaction" disabled={saving}>Save</button></div> : modal === 'close' || modal === 'start' ? <div className="item-form-heading transaction-form-heading"><button type="button" className="icon-button" aria-label="Close dialog" onClick={closeModal}>×</button><h2 id="modal-title">{modal === 'close' ? 'Close month' : 'Start month'}</h2><button className="primary" type="submit" form={modal === 'close' ? 'closeout-form' : 'month-start-form'} aria-label={modal === 'close' ? 'Close month & continue' : `Open ${monthLabel(startTarget)}`} disabled={saving || (modal === 'close' ? !closeReady : !!activeMonth)}>{modal === 'close' ? 'Close month' : 'Open'}</button></div> : modal !== 'details' && <div className="modal-heading"><h2 id="modal-title">{modal === 'close-required' ? 'Close this month first' : modal === 'payment' ? (paymentLine?.section === 'Income' ? 'Confirm receipt' : 'Confirm payment') : 'Household settings'}</h2><button className="icon-button" aria-label={returnToDetails ? 'Back to item details' : 'Close dialog'} onClick={closeModal}>{returnToDetails ? '‹' : '×'}</button></div>}
      {error && <p role="alert" className="error">{error}</p>}
      {modal === 'close-required' && <div className="close-required"><p>Close {monthLabel(month)} to start {monthLabel(startTarget)}.</p><button className="primary full" onClick={openCloseout}>Close this month</button><button className="text-button full" onClick={closeModal}>Not now</button></div>}
      {modal === 'close' && <form id="closeout-form" className="closeout-review" onSubmit={submitCloseout}>
        <p className="closeout-month">{monthLabel(month)}</p>
        {closing.availableUnspent !== 0 && <section className="closeout-unspent" aria-labelledby="closeout-unspent-title">
          <div className="closeout-section-heading closeout-result"><h3 id="closeout-unspent-title">Unspent</h3><strong className={closing.availableUnspent < 0 ? 'negative' : ''}>{money(Math.abs(closing.availableUnspent))}</strong></div>
          <p className="closeout-summary-note">{closing.availableUnspent < 0 ? 'Monthly shortfall' : 'Available to contribute or save'}{closeBasis === 'planned' && <small>Using planned income</small>}</p>
          <dl className="balance-breakdown closeout-unspent-items">{closing.unused.filter(item => item.amountCents > 0).map(item => <React.Fragment key={item.id}><dt>{item.name}</dt><dd>{money(item.amountCents)}</dd></React.Fragment>)}{closing.unallocated !== 0 && <><dt>{closing.unallocated < 0 ? 'Overallocated income' : 'Unallocated income'}</dt><dd className={closing.unallocated < 0 ? 'negative' : ''}>{money(closing.unallocated)}</dd></>}</dl>
          {closing.availableUnspent > 0 && <fieldset className="closeout-options"><legend>What should happen to unspent money?</legend>{([['transaction', 'Log transaction'], ['savings', 'Move to savings'], ...(closing.deficits.length > 0 ? [['contribute', 'Contribute to overspent item']] : [])] as const).map(([value, label]) => <label className="check" key={value}><input type="radio" name="unspentAction" value={value} checked={closeAction === value} onChange={() => { setCloseAction(value as 'transaction' | 'savings' | 'contribute'); setCloseUnspent({}); setCloseFund(''); setCloseFundName(''); setError(''); }} />{label}</label>)}</fieldset>}
          {closeAction === 'transaction' && closing.availableUnspent > 0 && <div className="closeout-transaction"><button type="button" className="primary" onClick={() => { openEntry(); setCloseReviewed(false); setReturnToCloseout(true); setEntryDate(dateInZone(budget.timezone).startsWith(month) ? dateInZone(budget.timezone) : `${month}-01`); }}>Add transaction</button></div>}
          {closeAction === 'contribute' && closing.availableUnspent > 0 && closing.deficits.length > 0 && <div className="closeout-contributions"><h4>Contribute to overspent items</h4>{closing.deficits.map(item => <label key={item.id}><span>{item.name}<small>Up to {money(Math.min(item.amountCents, Math.max(0, closing.availableUnspent)))}</small></span><MoneyInput name={`unspent-${item.id}`} label={`Contribute unspent to ${item.name}`} initialCents={closeUnspent[item.id] ?? 0} onAmountChange={amount => setCloseUnspent(current => { const next = { ...current }; if (amount > 0) next[item.id] = amount; else delete next[item.id]; return next; })} /></label>)}</div>}
          {(closeAction === 'savings' || (closeAction === 'contribute' && closing.allocatedUnspent > 0)) && <>
            {closing.surplus >= 0 && <div className="closeout-save-total"><span>Remaining to save</span><strong>{money(closing.surplus)}</strong></div>}
            {closing.surplus > 0 && <><label>Save to account / savings item<AppSelect aria-label="Save leftover budget to" name="fund" required value={closeFund} onValueChange={nextValue => setCloseFund(nextValue)}><option value="" disabled>Choose a savings item and account</option>{visible.filter(line => line.section === 'Savings' && isSavingsFund(line)).map(line => <option key={line.id} value={line.id}>{line.name} · {line.group || 'Unassigned account'}</option>)}<option value="__new__">Create a new savings fund</option></AppSelect></label>{closeFund === '__new__' && <label>New savings fund name<input name="fundName" maxLength={80} required value={closeFundName} onChange={event => setCloseFundName(event.target.value)} /></label>}</>}
          </>}
        </section>}
        <details className="closeout-calculation"><summary>See calculation</summary>
          <label>Income to use for closeout<AppSelect aria-label="Income to use for closeout" value={closeBasis} onValueChange={nextValue => setCloseBasis(nextValue as 'received' | 'planned')}><option value="received">Recorded income received</option><option value="planned">Planned income</option></AppSelect></label>
          <dl className="balance-breakdown closeout-totals"><dt>Income</dt><dd>{money(closing.income)}</dd><dt>Regular spending</dt><dd>−{money(closing.expenses)}</dd><dt>Reserved contributions</dt><dd>−{money(closing.contributions)}</dd><dt>Available unspent</dt><dd>{money(closing.availableUnspent)}</dd><dt>Contributed to overspent items</dt><dd>−{money(closing.allocatedUnspent)}</dd><dt>Remaining to save</dt><dd>{money(closing.surplus)}</dd></dl><h3 className="closeout-breakdown-title">Where it comes from</h3><dl className="balance-breakdown closeout-origins"><dt>Unallocated income</dt><dd>{money(closing.unallocated)}</dd>{closing.unused.map(item => <React.Fragment key={item.id}><dt>{item.name} · {item.amountCents < 0 ? 'over plan' : 'unspent'}</dt><dd className={item.amountCents < 0 ? 'negative' : ''}>{money(item.amountCents)}</dd></React.Fragment>)}</dl>
          <p className="form-note">Regular monthly overspending already reduces the available unspent amount. Existing carried money stays reserved. Saving assigns money to an item’s account; it does not make a bank transfer.</p>
        </details>
        {overspentItems.length > 0 && <section className="closeout-deficits" aria-labelledby="closeout-overspent-title"><div className="closeout-section-heading"><h3 id="closeout-overspent-title">Overspent</h3>{overspentItems.length > 1 && <strong className="negative closeout-overspent-total">−{money(overspentTotal)}</strong>}</div>
          {closing.unused.filter(item => item.amountCents < 0).map(item => <div className="closeout-covered" key={item.id}><span>{item.name}<strong className="negative">−{money(-item.amountCents)}</strong></span><small>Included in monthly spending; already deducted above.</small></div>)}
          {closing.deficits.map(item => { const choice = closeChoices[item.id], contributed = closeUnspent[item.id] ?? 0, remaining = Math.max(0, item.amountCents - contributed); return <div className="closeout-deficit-item" key={item.id}><div className="closeout-deficit-name"><span>{item.name}</span><strong className="negative">−{money(item.amountCents)}</strong></div>{contributed > 0 && <small>{money(contributed)} from unspent · {money(remaining)} left to cover</small>}{remaining > 0 ? <label><span>Cover the remaining {money(remaining)}</span><AppSelect aria-label={`Handle ${item.name}`} required value={choice?.mode === 'carry' ? '__carry__' : choice?.mode === 'savings' ? choice.fundId : ''} onValueChange={nextValue => { const value = nextValue; setCloseChoices(current => ({ ...current, [item.id]: value === '__carry__' ? { mode: 'carry' } : { mode: 'savings', fundId: value } })); }}><option value="" disabled>Choose what happens</option><option value="__carry__">Carry negative into {monthLabel(nextMonth(month, 1))}</option><optgroup label="Cover from savings">{visible.filter(line => line.section === 'Savings' && isSavingsFund(line) && line.id !== item.id).map(line => <option value={line.id} key={line.id}>{line.name}{line.group ? ` · ${line.group}` : ''} ({money(balance(budget, line, month).remaining)})</option>)}</optgroup></AppSelect>{choice?.mode === 'carry' && <small>Next month starts at −{money(remaining)}.</small>}{choice?.mode === 'savings' && <small>{money(remaining)} moves from savings; this item starts at {money(0)}.</small>}</label> : <small>Covered by unspent money.</small>}</div>; })}
        </section>}
        {closing.issues.filter(issue => !issue.startsWith('Choose how to handle')).length > 0 && <div className="error" role="alert">{closing.issues.filter(issue => !issue.startsWith('Choose how to handle')).map(issue => <p key={issue}>{issue}</p>)}</div>}
        <label className="check closeout-review-check"><input name="reviewed" type="checkbox" required checked={closeReviewed} onChange={event => setCloseReviewed(event.target.checked)} /> Ready to close this month</label>
      </form>}
      {modal === 'start' && <form id="month-start-form" onSubmit={event => { event.preventDefault(); try { const mode = String(new FormData(event.currentTarget).get('mode')) as 'blank' | 'previous' | 'existing'; const next = startBudgetMonth(budget, startTarget, mode); save(next, `${monthLabel(startTarget)} opened.`); setMonth(startTarget); setModal(null); navigate('budget'); } catch (e) { setError((e as Error).message); } }}>
        <p className="closeout-month">{monthLabel(startTarget)}</p>
        {Object.keys(budget.plans[startTarget] ?? {}).length > 0 || budget.transactions.some(entry => entry.date.startsWith(startTarget)) ? <><input type="hidden" name="mode" value="existing" /><p>This month already has saved data. Its existing plan and transactions will be preserved.</p></> : <><label className="check"><input type="radio" name="mode" value="previous" aria-label="Use the previous month’s starting plan" defaultChecked={!!budget.monthClosures?.[nextMonth(startTarget, -1)]} disabled={!budget.monthClosures?.[nextMonth(startTarget, -1)]} /> Copy last month’s plan</label><label className="check"><input type="radio" name="mode" value="blank" aria-label="Start with a blank plan" defaultChecked={!budget.monthClosures?.[nextMonth(startTarget, -1)]} /> Start blank</label></>}
      </form>}

      {modal === 'details' && itemDetails}
      {modal === 'payment' && paymentLine && paymentStatus && <form className="payment-confirm" onSubmit={submitPayment}>
        <p className="form-note">{paymentLine.name}</p>
        {paymentStatus.complete ? <p className="form-note">Already marked {paymentLine.section === 'Income' ? 'received' : 'paid'} this month.</p> : paymentStatus.remaining <= 0 && <p className="form-note">Set a planned amount before recording a single payment.</p>}
        <div className="field-pair"><label>Amount ({budget.currency})<MoneyInput name="amount" label={`Amount (${budget.currency})`} initialCents={paymentStatus.remaining} required onAmountChange={setPaymentAmount} /></label><label>Date<input name="date" type="date" defaultValue={entryDate} min={`${month}-01`} max={`${month}-${new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()}`} required /></label></div>
        {paymentStatus.remaining !== paymentStatus.planned && <p className="form-note">Defaults to the remaining budget after recorded activity.</p>}
        {paymentRemainder > 0 && <fieldset className="payment-remainder"><legend>{money(paymentRemainder)} remaining</legend>
          <p className="form-note">The remaining balance stays in this item unless you transfer it.</p>
          <label className="check item-single-payment"><input type="checkbox" role="switch" checked={remainderChoice === 'move'} onChange={event => { setRemainderChoice(event.target.checked ? 'move' : 'keep'); setRemainderTarget(''); }} /> Transfer remaining balance</label>
          {remainderChoice === 'move' && <BudgetLinePicker lines={visible.filter(line => line.id !== paymentLine.id && line.section !== 'Income')} selected={remainderTarget} onChange={setRemainderTarget} />}
        </fieldset>}
        <div className="payment-confirm-actions"><button type="button" className="secondary" onClick={closeModal}>Cancel</button><button type="submit" className="primary" disabled={saving || paymentStatus.complete || paymentStatus.remaining <= 0}>{paymentLine.section === 'Income' ? 'Confirm receipt' : 'Confirm payment'}</button></div>
      </form>}
      {modal === 'entry' && <form id="transaction-form" onSubmit={submitEntry}><BudgetLinePicker lines={visible} selected={entryLine} onChange={setEntryLine} name="line" autoFocus /><div className="field-pair"><label>Amount ({budget.currency})<MoneyInput name="amount" label={`Amount (${budget.currency})`} initialCents={0} required /></label><label>Date<input name="date" type="date" defaultValue={entryDate} required /></label></div><label>Note<input name="note" maxLength={300} placeholder="Optional" /></label>{budget.lines.find(l => l.id === entryLine)?.section !== 'Income' && <label className="check"><input name="refund" type="checkbox" /> This is a refund</label>}</form>}
      {modal === 'line' && <form id="item-form" onSubmit={submitLine}><label>Name<input name="name" defaultValue={editing?.name ?? ''} required autoFocus maxLength={80} /></label>{(section === 'Spending' || section === 'Savings' || section === 'Investing' || section === 'Future Expenses') && <GroupPicker key={`${editing?.id ?? "new"}:${section}`} budget={budget} section={section} initialGroup={editing?.group ?? ''} label={section === 'Investing' ? 'Investment group' : section === 'Savings' ? 'Savings account' : section === 'Future Expenses' ? 'Account label' : 'Spending group'} />}<label className="check item-single-payment"><input type="checkbox" role="switch" name="singlePayment" defaultChecked={editing?.singlePayment ?? false} /> Single payment</label><label>Planned for {monthLabel(month)}<MoneyInput name="planned" label={`Planned for ${monthLabel(month)}`} initialCents={editing ? budget.plans[month]?.[editing.id] ?? 0 : 0} required /></label>{section !== 'Income' && <><label>Item type<AppSelect aria-label="Item type" name="itemType" value={lineCarryover ? lineKind : 'monthly'} onValueChange={nextValue => { const value = nextValue; setLineCarryover(value !== 'monthly'); if (value !== 'monthly') setLineKind(value as 'fund' | 'spending'); }}><option value="monthly">Monthly item</option><option value="spending">Carryover item</option><option value="fund">{section === 'Investing' ? 'Investment fund' : section === 'Future Expenses' ? 'Future expense fund' : 'Savings fund'}</option></AppSelect></label><p className="form-note">{lineCarryover ? lineKind === 'fund' ? section === 'Future Expenses' ? 'Set aside money for expected costs; your balance rolls forward.' : 'Save toward a goal; your balance rolls forward.' : 'Unused money rolls into next month.' : 'Starts fresh each month; no rollover.'}</p><div className="item-carryover-fields" hidden={!lineCarryover}><label>{editing ? `Carryover into ${monthLabel(month)} (${budget.currency})` : `Starting balance (${budget.currency})`}<MoneyInput name="opening" label={editing ? `Carryover amount (${budget.currency})` : `Starting balance (${budget.currency})`} allowNegative={!!editing} initialCents={editing ? balance(budget, editing, month).opening : 0} /></label><div className="item-carryover-fields" hidden={lineKind !== 'fund'}><label>Target amount ({budget.currency}) — optional<MoneyInput name="target" label={`Target amount (${budget.currency})`} initialCents={editing?.targetCents ?? 0} /></label><p className="form-note">A target tracks your goal; it doesn’t move money.</p></div></div></>}{editing && <div className="item-delete-section"><button type="button" className="delete-item" disabled={saving || readOnly || !!deleteProblem} aria-describedby="item-delete-description" onClick={deleteEditingItem}>Delete item</button><p id="item-delete-description" className="form-note">{deleteProblem || 'Removes this item and its planned amount from this month and future budgets. Past closed months stay unchanged.'}</p></div>}</form>}

    </section></div>}
  </>;
}
createRoot(document.getElementById('root')!).render(<AccountGate><SharedBudgetGate><App /></SharedBudgetGate></AccountGate>);
