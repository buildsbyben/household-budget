import { activeBudgetMonth } from './closeout.ts';
import { monthLines, type Budget } from './budget.ts';

export type Tab = 'budget' | 'transactions' | 'history' | 'settings';
export type SettingsPage = 'menu' | 'balances' | 'organization' | 'profile' | 'preferences' | 'export' | 'users' | 'onboarding';
export type Navigation = { tab: Tab; settingsPage: SettingsPage; detailId?: string; detailMonth?: string; archiveMonth?: string };

export function itemLocation(id: string, month: string): string {
  return `#/budget/item/${encodeURIComponent(id)}?month=${encodeURIComponent(month)}`;
}

export function parseNavigation(hash: string, budget: Budget, settingsAccess = true): Navigation {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [destination, page, encodedId] = path.split('/');
  const tab: Tab = ['budget', 'transactions', 'history', 'settings'].includes(destination) ? destination as Tab : 'budget';
  const settingsPage: SettingsPage = tab === 'settings' && ['balances', 'organization', 'profile', 'preferences', 'export', 'users', 'onboarding'].includes(page) ? page as SettingsPage : 'menu';
  // Members keep a reloadable Profile route, never the Settings menu/other pages.
  const navigation: Navigation = { tab, settingsPage: tab === 'settings' && !settingsAccess ? 'profile' : settingsPage };
  const archiveMonth = new URLSearchParams(query).get('archive') ?? '';
  // Retain links from the original History reader as well as Budget links.
  if ((tab === 'budget' || tab === 'history') && /^\d{4}-(0[1-9]|1[0-2])$/.test(archiveMonth) && Object.hasOwn(budget.historicalMonths ?? {}, archiveMonth)) return { ...navigation, tab: 'budget', archiveMonth };
  if (tab !== 'budget' || page !== 'item') return navigation;
  try {
    const id = decodeURIComponent(encodedId ?? '');
    const month = new URLSearchParams(query).get('month') ?? '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return navigation;
    const active = activeBudgetMonth(budget);
    const saved = !!budget.plans[month] || !!budget.monthClosures?.[month] || budget.transactions.some(entry => entry.date.startsWith(month));
    if ((!saved && month !== active) || (active && month > active && !budget.monthClosures?.[month])) return navigation;
    if (!monthLines(budget, month).some(line => line.id === id)) return navigation;
    return { ...navigation, detailId: id, detailMonth: month };
  } catch { return navigation; }
}
