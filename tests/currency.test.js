import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CURRENCIES, BASE_CURRENCY, MAX_RATE, isCurrencyCode, currencyOf, currencyLabel,
  minorUnitsOf, amountPlaceholder, parseAmount, formatAmount, formatMoney,
  parseRate, convertAmount, readRate, setRate, missingRates, toBaseAmount
} from '../src/utils/currency.js';

test('currency table covers the travel destinations and keeps minor units honest', () => {
  assert.equal(BASE_CURRENCY, 'CNY');
  assert.ok(CURRENCIES.length >= 20);
  const codes = CURRENCIES.map(item => item.code);
  assert.equal(new Set(codes).size, codes.length, '币种代码不能重复');
  for (const code of ['CNY', 'HKD', 'JPY', 'KRW', 'THB', 'USD', 'EUR']) {
    assert.ok(isCurrencyCode(code), `${code} 应该在币种表里`);
  }
  // 日元、韩元、越南盾没有小数位：填 1500.5 円是不存在的金额。
  assert.equal(minorUnitsOf('JPY'), 0);
  assert.equal(minorUnitsOf('KRW'), 0);
  assert.equal(minorUnitsOf('VND'), 0);
  assert.equal(minorUnitsOf('CNY'), 2);
  assert.equal(minorUnitsOf('USD'), 2);
  assert.equal(amountPlaceholder('JPY'), '0');
  assert.equal(amountPlaceholder('CNY'), '0.00');
});

test('unknown currency codes are rejected instead of silently guessed', () => {
  assert.equal(isCurrencyCode('CNY'), true);
  assert.equal(isCurrencyCode('cny'), false);
  assert.equal(isCurrencyCode('XXX'), false);
  assert.equal(isCurrencyCode(''), false);
  assert.equal(isCurrencyCode(null), false);
  assert.equal(currencyOf('XXX'), null, '未知币种返回 null，由调用方决定如何降级');
  assert.equal(currencyOf('JPY').minorUnits, 0);
  assert.equal(currencyLabel('CNY'), '人民币（CNY）');
  assert.equal(currencyLabel('JPY'), '日元（JPY）');
});

test('amount parsing respects each currency precision', () => {
  assert.equal(parseAmount('12.34', 'CNY'), 1234);
  assert.equal(parseAmount('0.5', 'CNY'), 50);
  assert.equal(parseAmount('100', 'CNY'), 10000);
  assert.equal(parseAmount(' 1500 ', 'JPY'), 1500);
  assert.equal(parseAmount('8000', 'KRW'), 8000);
  assert.throws(() => parseAmount('1.5', 'JPY'), /该币种金额需为整数/);
  assert.throws(() => parseAmount('12.345', 'CNY'), /最多 2 位小数/);
  assert.throws(() => parseAmount('-1', 'CNY'), /非负/);
  assert.throws(() => parseAmount('abc', 'CNY'), /非负/);
  assert.throws(() => parseAmount('', 'CNY'), /请输入金额/);
});

test('money formatting keeps currencies distinguishable', () => {
  assert.equal(formatMoney(1234, 'CNY'), '¥12.34');
  // 日元用 JP¥ 前缀，否则会和人民币的 ¥ 混为一谈。
  assert.equal(formatMoney(1500, 'JPY'), 'JP¥1500');
  assert.equal(formatMoney(8000, 'KRW'), '₩8000');
  assert.equal(formatAmount(1500, 'JPY'), '1500');
  assert.equal(formatAmount(1234, 'CNY'), '12.34');
  assert.notEqual(formatMoney(1500, 'JPY'), formatMoney(1500, 'CNY'));
});

test('rates are validated as explicit user input', () => {
  assert.equal(parseRate('0.048'), 0.048);
  assert.equal(parseRate('7'), 7);
  assert.equal(parseRate(0.05), 0.05);
  assert.throws(() => parseRate('0'), /汇率需大于 0/);
  assert.throws(() => parseRate('0.000'), /汇率需大于 0/);
  assert.throws(() => parseRate('-1'), /正数/);
  assert.throws(() => parseRate('abc'), /正数/);
  assert.throws(() => parseRate('0.1234567'), /6 位小数/);
  assert.throws(() => parseRate(String(MAX_RATE + 1)), /超出合理范围/);
});

test('conversion uses integer minor units, never floats', () => {
  assert.equal(convertAmount(1500, 'JPY', 'CNY', '0.048'), 7200);
  assert.equal(convertAmount(1234, 'CNY', 'CNY', '0.048'), 1234, '同币种不按汇率改数');
  assert.equal(convertAmount(100, 'USD', 'CNY', '7.2'), 720);
  assert.equal(convertAmount(2000, 'KRW', 'JPY', '0.11'), 220, '0 位小数币种之间折算也要取整');
  const value = convertAmount(333, 'JPY', 'CNY', '0.048');
  assert.ok(Number.isSafeInteger(value), '折算结果必须仍是整数最小单位');
});

test('rate book reads, writes and reports what is missing', () => {
  const book = setRate({}, 'JPY', '0.048');
  // 汇率按用户填写的原文保存，读回时才校验，界面上不会被改写。
  assert.deepEqual(book, { JPY: '0.048' });
  assert.equal(readRate(book, 'JPY'), 0.048);
  assert.equal(readRate(book, 'THB'), null);
  assert.equal(readRate({}, 'CNY'), null);
  assert.throws(() => setRate({}, 'CNY', '1'), /基准币种不需要汇率/);
  assert.throws(() => setRate({}, 'XXX', '1'), /请选择有效的币种/);

  assert.deepEqual(missingRates({ JPY: '0.048' }, ['JPY', 'THB', 'CNY']), ['THB']);
  assert.deepEqual(missingRates({}, ['CNY']), [], '只用基准币种时永远不缺汇率');
  assert.deepEqual(missingRates({ THB: '0' }, ['THB']), ['THB'], '0 汇率不能当成有效汇率');
});

test('toBaseAmount refuses to fall back to 1:1', () => {
  assert.deepEqual(toBaseAmount(1500, 'JPY', { JPY: '0.048' }), { value: 7200, reason: '' });
  assert.deepEqual(toBaseAmount(1234, 'CNY', {}), { value: 1234, reason: '' });
  const missing = toBaseAmount(1500, 'THB', { JPY: '0.048' });
  assert.equal(missing.value, null);
  assert.match(missing.reason, /缺少 THB → CNY 汇率/);
});
