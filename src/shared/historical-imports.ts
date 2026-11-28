import { z } from 'zod';
import type { Budget } from './budget.ts';
const text = (max: number) => z.string().max(max).refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { try { return new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value; } catch { return false; } });
const period = z.string().regex(/^(19|20|21|22)\d{2}-(0[1-9]|1[0-2])$/);
const signed = z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000);
const positive = signed.nonnegative();
const allocationSchema = z.object({ id: text(200).min(1), transactionId: text(200), date, amountCents: signed, payee: text(300).nullable(), note: text(1000), whole: z.boolean() }).strict();
export const historicalMonthSchema = z.object({
  source: z.literal('EveryDollar'), sourceId: text(100).min(1), month: period,
  sourceStatus: z.enum(['OPEN','CLOSED']), importedAt: z.string().datetime(),
  items: z.array(z.object({ id: text(200).min(1), name: text(80).min(1), group: text(80), section: z.enum(['Income','Savings','Spending','Giving','Debt']),
    type: z.enum(['income','expense','sinking_fund','debt']), plannedCents: positive, carriedInCents: signed, startingBalanceCents: signed,
    targetCents: positive.nullable(), note: text(5000), allocations: z.array(allocationSchema).max(5000),
  }).strict()).max(1000),
}).strict();
export type HistoricalMonth = z.infer<typeof historicalMonthSchema>;
export type HistoricalItem = HistoricalMonth['items'][number];
export function historicalItemBalance(item: HistoricalItem) {
  const signedActivity = item.allocations.reduce((sum, entry) => sum + entry.amountCents, 0);
  const income = item.section === 'Income';
  return { planned: item.plannedCents, actual: income ? signedActivity : -signedActivity,
    remaining: income ? item.plannedCents - signedActivity : item.carriedInCents + item.plannedCents + signedActivity };
}
export function historicalSummary(archive: HistoricalMonth) {
  let income=0, allocated=0, received=0, used=0;
  for (const item of archive.items) { const values=historicalItemBalance(item); if(item.section==='Income'){income+=values.planned;received+=values.actual;}else{allocated+=values.planned;used+=values.actual;} }
  return {income,allocated,received,used,left:income-allocated};
}
// Display-only monthly plan for the existing allocation chart. Never save this
// projection or feed its empty ledger into historical balance calculations.
export function historicalAllocationBudget(archive: HistoricalMonth, settings: Pick<Budget, 'currency' | 'timezone'>): Budget {
  return { schemaVersion: 1, currency: settings.currency, timezone: settings.timezone, sessionDays: 14,
    lines: archive.items.map(item => ({ id: item.id, name: item.name, section: item.section, group: item.group,
      favorite: false, carryover: false, openingCents: 0, startMonth: archive.month })),
    plans: { [archive.month]: Object.fromEntries(archive.items.map(item => [item.id, item.plannedCents])) }, transactions: [] };
}
export function validateHistoricalMonths(budget: Budget) {
  if(Object.keys(budget.historicalMonths??{}).length>1200)throw new Error('Too many imported periods.');
  let itemCount=0,allocationCount=0,total=0;
  for(const [month,archive] of Object.entries(budget.historicalMonths??{})) {
    if(month!==archive.month || month>=archive.importedAt.slice(0,7)) throw new Error('Historical imports must match their month and exclude the current/future months.');
    if(budget.plans[month] || budget.monthClosures?.[month] || budget.transactions.some(entry=>entry.date.startsWith(month))) throw new Error('Imported history cannot replace an existing budget month.');
    const ids=archive.items.map(item=>item.id),allocations=archive.items.flatMap(item=>item.allocations);
    if(new Set(ids).size!==ids.length || new Set(allocations.map(entry=>entry.id)).size!==allocations.length) throw new Error('Historical item and allocation identities must be unique within each month.');
    for(const item of archive.items) {
      if((item.type==='income')!==(item.section==='Income'))throw new Error('Historical income classification does not match its source.');
      total+=Math.abs(item.plannedCents)+Math.abs(item.carriedInCents)+Math.abs(item.startingBalanceCents)+(item.targetCents??0)+item.allocations.reduce((sum,entry)=>sum+Math.abs(entry.amountCents),0);
    }
    itemCount+=ids.length;allocationCount+=allocations.length;
  }
  if(itemCount>10000 || allocationCount>5000 || !Number.isSafeInteger(total) || total>1_000_000_000_000_000) throw new Error('Imported history exceeds the supported limits.');
}
/** Read-only source snapshots never participate in the current fund ledger. */
export function addHistoricalMonths(budget: Budget, months: HistoricalMonth[], excludedFromMonth: string): Budget {
  if(!period.safeParse(excludedFromMonth).success || !months.length)throw new Error('Choose historical months and a current-month exclusion.');
  const historicalMonths={...budget.historicalMonths};
  for(const candidate of months) {
    const archive=historicalMonthSchema.parse(candidate);
    if(archive.month>=excludedFromMonth)throw new Error('The current and future months are excluded from this import.');
    if(archive.items.some(item=>item.allocations.some(entry=>entry.date.slice(0,7)>=excludedFromMonth)))throw new Error('Current/future dated activity is excluded from this import.');
    if(historicalMonths[archive.month])throw new Error('That historical month is already imported; nothing was overwritten.');
    historicalMonths[archive.month]=archive;
  }
  const next={...budget,historicalMonths};validateHistoricalMonths(next);return next;
}
const rawItem = z.object({ id:text(200),label:text(80),type:z.enum(['income','expense','sinking_fund','debt']),amountBudgeted:positive,carryOverBalance:signed,originalStartingBalance:signed,targetAmount:positive.nullable(),note:text(5000),allocations:z.array(z.object({id:text(200),transactionId:text(200),date,amount:signed,merchant:text(300).nullable(),label:text(1000),whole:z.boolean()})) });
const rawBudget = z.object({id:text(100),date,bufferAmountCents:signed.optional(),oldIncomeAmountCents:signed.optional(),lifecycleStatus:z.enum(['OPEN','CLOSED']),groups:z.array(z.object({label:text(80),type:z.enum(['income','giving','savings','expense','debt']),budgetItems:z.array(rawItem)}))});
export function normalizeEveryDollarMonth(value: unknown, importedAt: string): HistoricalMonth {
  const source=rawBudget.parse(value);
  if(source.bufferAmountCents || source.oldIncomeAmountCents)throw new Error('This source month contains legacy income or buffer amounts that require separate review.');
  return historicalMonthSchema.parse({source:'EveryDollar',sourceId:source.id,month:source.date.slice(0,7),sourceStatus:source.lifecycleStatus,importedAt,
    items:source.groups.flatMap(group=>group.budgetItems.map(item=>({id:item.id,name:item.label,group:group.label,
      section:({income:'Income',giving:'Giving',savings:'Savings',expense:'Spending',debt:'Debt'} as const)[group.type],type:item.type,
      plannedCents:item.amountBudgeted,carriedInCents:item.carryOverBalance,startingBalanceCents:item.originalStartingBalance,targetCents:item.targetAmount,note:item.note,
      allocations:item.allocations.map(entry=>({id:entry.id,transactionId:entry.transactionId,date:entry.date,amountCents:entry.amount,payee:entry.merchant,note:entry.label,whole:entry.whole})),
    }))),
  });
}
