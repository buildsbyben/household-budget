// Synthetic only; Node timings are not mobile or hosted page-load measurements.
import {historySummaries,balance,summary,savingsAccounts,newestTransactions} from '../src/shared/budget.ts';
import {validateBudget} from '../src/shared/budget-document.ts';
const months=Array.from({length:60},(_,i)=>`${2022+Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')}`);
const lines=Array.from({length:100},(_,i)=>({id:`line${i}`,name:`Item ${i}`,section:i<20?'Savings':'Spending',group:i<20?'Account':'',favorite:false,carryover:true,openingCents:0,startMonth:months[0]}));
const b={schemaVersion:1,currency:'USD',timezone:'UTC',sessionDays:14,activeMonth:months.at(-1),lines,plans:Object.fromEntries(months.map(m=>[m,Object.fromEntries(lines.map(l=>[l.id,10000]))])),transactions:Array.from({length:5000},(_,i)=>({id:`t${i}`,lineId:lines[i%100].id,date:months[i%60]+'-01',amountCents:100,kind:'expense',payee:'',note:''}))};
function bench(label,fn){fn();const a=[];for(let i=0;i<15;i++){let t=performance.now();fn();a.push(performance.now()-t);}a.sort((a,b)=>a-b);console.log(label,JSON.stringify({medianMs:+a[7].toFixed(2),maxMs:+a.at(-1).toFixed(2)}));}
console.log('syntheticBytes',JSON.stringify(b).length);bench('validate+serialize',()=>JSON.stringify(validateBudget(b)));bench('current-month selectors',()=>{lines.map(l=>balance(b,l,b.activeMonth));savingsAccounts(b,b.activeMonth);newestTransactions(b.transactions);summary(b,b.activeMonth);});bench('60-month history summaries',()=>historySummaries(b));
