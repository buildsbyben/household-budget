import test from 'node:test';
import assert from 'node:assert/strict';
import { cents } from '../src/shared/budget.ts';
import { formatInputCents, formatMoneyKeystroke, formatMoneyPaste } from '../src/shared/money-input.ts';
test('cents-first entry always has two decimal places and preserves integer money', () => {
  for (const [digits, expected] of [['1','0.01'],['10','0.10'],['100','1.00'],['569','5.69'],['000569','5.69'],['','0.00'],['0.0022','0.22']]) assert.equal(formatMoneyKeystroke(digits), expected);
  for (const digits of ['100','569','124999','999999999999','1000000000000']) assert.equal(cents(formatMoneyKeystroke(digits)!), Number(digits));
  let displayed='0.00'; for (const digit of '569') displayed=formatMoneyKeystroke(displayed+digit)!; assert.equal(displayed,'5.69');
  assert.equal(formatMoneyKeystroke(displayed.replace('.','').slice(0,-1)),'0.56');
});
test('pasted decimal dollar values remain exact; bare digits are cents, invalid/unsafe values are rejected', () => {
  for (const [input, expected] of [['100','1.00'],['569','5.69'],['5.69','5.69'],['5.6','5.60'],['$1,234.56','1234.56'],['$100','100.00'],['1,000','1000.00']]) assert.equal(formatMoneyPaste(input),expected);
  for (const input of ['-5.69','5.699','1e3','12,34.56','abc569','NaN','1000000000001']) assert.equal(formatMoneyPaste(input),null);
  for (const input of ['-569','abc','1e3','1000000000001']) assert.equal(formatMoneyKeystroke(input),null);
  assert.equal(formatInputCents(569),'5.69'); assert.throws(()=>formatInputCents(1.1)); assert.throws(()=>formatInputCents(-1));
});
