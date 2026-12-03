import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createPinia } from 'pinia';
import { loadComponent } from './helpers/vueView.js';
import {
  yuanToCents,
  centsToYuan,
  formatCents,
  createLedger,
  ensureLedger,
  ratesOf,
  baseCurrencyOf,
  currencyOfExpense,
  setLedgerRate,
  convertExpense,
  addLedgerMember,
  removeLedgerMember,
  splitEven,
  addLedgerExpense,
  updateLedgerExpense,
  removeLedgerExpense,
  expenseShares,
  ledgerBalances,
  suggestedTransfers,
  recordSettlement,
  revokeSettlement,
  settlementCovering,
  reconcileExpenseIds,
  migrateExpenseSources,
  ledgerSummary
} from '../src/utils/ledger.js';
import { registerUser, loginUser, logout } from '../src/services/authService.js';
import { useTravelStore } from '../src/stores/travel.js';

const tripWithMembers = names => {
  const trip = { id: 'r1', title: '账本测试', startDate: '2026-11-20', endDate: '2026-11-22', days: [] };
  trip.ledger = {
    version: 1,
    currency: 'CNY',
    members: names.map((name, index) => ({ id: `m${index}`, name, createdAt: '' })),
    expenses: [],
    settlements: [],
    updatedAt: ''
  };
  return trip;
};

test('money helpers keep integer cents and reject invalid input', () => {
  assert.equal(yuanToCents('12.34'), 1234);
  assert.equal(yuanToCents('0.5'), 50);
  assert.equal(yuanToCents(7), 700);
  assert.equal(yuanToCents('0'), 0);
  assert.equal(centsToYuan(1234), '12.34');
  assert.equal(centsToYuan(0), '0.00');
  assert.equal(formatCents(1234), '¥12.34');
  for (const bad of ['', '-1', '1.234', 'abc', '1,000', ' 1.2.3 ']) assert.throws(() => yuanToCents(bad), /金额/);
  assert.throws(() => centsToYuan(1.5), /整数分/);
});

test('even split distributes remainder deterministically by id order', () => {
  assert.deepEqual(splitEven(100, ['b', 'a', 'c']), { a: 34, b: 33, c: 33 });
  assert.deepEqual(splitEven(10, ['d', 'c', 'b', 'a']), { a: 3, b: 3, c: 2, d: 2 });
  assert.deepEqual(splitEven(5, ['solo']), { solo: 5 });
  assert.deepEqual(splitEven(0, ['a', 'b']), { a: 0, b: 0 });
  // 重复参与人只计一次。
  assert.deepEqual(splitEven(10, ['a', 'a', 'b']), { a: 5, b: 5 });
  assert.throws(() => splitEven(100, []), /至少一位/);
  for (const total of [1, 2, 7, 99, 100000]) {
    const shares = splitEven(total, ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    assert.equal(Object.values(shares).reduce((sum, value) => sum + value, 0), total);
  }
  // 传入账本成员顺序时，余数给最先加入的同行人。
  assert.deepEqual(splitEven(100, ['c', 'b', 'a'], ['c', 'b', 'a']), { c: 34, b: 33, a: 33 });
  assert.deepEqual(splitEven(100, ['a', 'b', 'c'], ['c', 'b', 'a']), { c: 34, b: 33, a: 33 });
});

test('members are validated and cannot be removed while referenced', () => {
  const trip = tripWithMembers([]);
  const lu = addLedgerMember(trip, '  小 林 ');
  assert.equal(lu.name, '小 林');
  assert.throws(() => addLedgerMember(trip, '小 林'), /已存在/);
  assert.throws(() => addLedgerMember(trip, '   '), /请输入/);
  assert.throws(() => addLedgerMember(trip, 'x'.repeat(21)), /20字以内/);
  const wang = addLedgerMember(trip, '小王');
  removeLedgerMember(trip, wang.id);
  assert.deepEqual(trip.ledger.members.map(member => member.id), [lu.id]);
  assert.throws(() => removeLedgerMember(trip, wang.id), /已不存在/);
});

test('expenses validate payer, participants, custom shares and amounts', () => {
  const trip = tripWithMembers(['张三', '李四', '王五']);
  const expense = addLedgerExpense(trip, {
    title: '海鲜晚餐', amount: '100.00', category: '餐饮', payerId: 'm0',
    participantIds: ['m0', 'm1', 'm2'], date: '2026-11-20'
  });
  assert.equal(expense.amountCents, 10000);
  assert.deepEqual(expense.shares, { m0: 3334, m1: 3333, m2: 3333 });
  assert.equal(expense.splitMode, 'even');
  assert.deepEqual(expenseShares(expense), expense.shares);
  assert.equal(expense.category, '餐饮');

  assert.throws(() => addLedgerExpense(trip, { title: '', amount: '10', payerId: 'm0', participantIds: ['m0'] }), /请输入支出名称/);
  assert.throws(() => addLedgerExpense(trip, { title: 'x', amount: '10', payerId: 'nobody', participantIds: ['m0'] }), /请选择付款人/);
  assert.throws(() => addLedgerExpense(trip, { title: 'x', amount: '10', payerId: 'm0', participantIds: [] }), /至少一位/);
  assert.throws(() => addLedgerExpense(trip, { title: 'x', amount: '0', payerId: 'm0', participantIds: ['m0'] }), /大于 0/);
  assert.throws(() => addLedgerExpense(trip, { title: 'x', amount: '10', payerId: 'm0', participantIds: ['m0'], date: '2026-13-01' }), /有效日期/);

  assert.throws(() => addLedgerExpense(trip, {
    title: '打车', amount: '30.00', payerId: 'm0', participantIds: ['m0', 'm1'], splitMode: 'custom',
    shares: { m0: 1000, m1: 1500 }
  }), /不一致/);
  const custom = addLedgerExpense(trip, {
    title: '打车', amount: '30.00', payerId: 'm0', participantIds: ['m0', 'm1'], splitMode: 'custom',
    shares: { m0: 1000, m1: 2000 }, category: '未知分类'
  });
  assert.deepEqual(custom.shares, { m0: 1000, m1: 2000 });
  assert.equal(custom.category, '其他');

  // 付款人可以不参与分摊（代付）。
  const advance = addLedgerExpense(trip, {
    title: '代付门票', amount: '50.00', payerId: 'm2', participantIds: ['m0', 'm1'], date: '2026-11-21'
  });
  assert.deepEqual(advance.shares, { m0: 2500, m1: 2500 });

  // 同一笔实际支出不能重复入账。
  addLedgerExpense(trip, { title: '重复', amount: '5', payerId: 'm0', participantIds: ['m0'], sourceExpenseId: 'e-1' });
  assert.throws(() => addLedgerExpense(trip, { title: '重复', amount: '5', payerId: 'm0', participantIds: ['m0'], sourceExpenseId: 'e-1' }), /未重复添加|已记入账本/);
});

test('balances conserve to zero and suggested transfers clear all debt', () => {
  const trip = tripWithMembers(['张三', '李四']);
  const dinner = addLedgerExpense(trip, { title: '晚餐', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });
  const balances = ledgerBalances(trip);
  assert.equal(balances.expenseTotal, 10000);
  const zhang = balances.rows.find(row => row.id === 'm0');
  const li = balances.rows.find(row => row.id === 'm1');
  assert.deepEqual({ paid: zhang.paid, share: zhang.share, net: zhang.net, remaining: zhang.remaining }, { paid: 10000, share: 5000, net: 5000, remaining: 5000 });
  assert.deepEqual({ paid: li.paid, share: li.share, net: li.net, remaining: li.remaining }, { paid: 0, share: 5000, net: -5000, remaining: -5000 });
  assert.equal(balances.remainingSum, 0);
  assert.equal(balances.settled, false);

  const transfers = suggestedTransfers(balances);
  assert.deepEqual(transfers, [{ fromId: 'm1', fromName: '李四', toId: 'm0', toName: '张三', amountCents: 5000 }]);

  // 结算登记后余额归零，但只是“已登记”，并非真实支付。
  const settlement = recordSettlement(trip, { fromId: 'm1', toId: 'm0', amountCents: 5000, date: '2026-11-21', note: '微信' });
  assert.deepEqual(settlement.coveredExpenseIds, [dinner.id]);
  const settled = ledgerBalances(trip);
  assert.equal(settled.rows.find(row => row.id === 'm0').remaining, 0);
  assert.equal(settled.rows.find(row => row.id === 'm1').remaining, 0);
  assert.equal(settled.settlementTotal, 5000);
  assert.equal(settled.settled, true);
  assert.equal(suggestedTransfers(settled).length, 0);

  // 已结算支出不能直接修改或删除，撤销后恢复。
  assert.equal(settlementCovering(trip.ledger, dinner.id)?.id, settlement.id);
  assert.throws(() => updateLedgerExpense(trip, dinner.id, { amount: '120.00' }), /撤销/);
  assert.throws(() => removeLedgerExpense(trip, dinner.id), /撤销/);
  assert.throws(() => removeLedgerMember(trip, 'm1'), /不能移除/);
  revokeSettlement(trip, settlement.id);
  assert.equal(ledgerBalances(trip).settled, false);
  const updated = updateLedgerExpense(trip, dinner.id, { amount: '120.00', participantIds: ['m0', 'm1'] });
  assert.deepEqual(updated.shares, { m0: 6000, m1: 6000 });
  assert.throws(() => revokeSettlement(trip, settlement.id), /已不存在/);

  assert.throws(() => recordSettlement(trip, { fromId: 'm0', toId: 'm0', amount: '10' }), /同一个人/);
  assert.throws(() => recordSettlement(trip, { fromId: 'm0', toId: 'm1', amount: '0' }), /大于 0/);
});

test('settlements only cover unsettled expenses and can be followed by new ones', () => {
  const trip = tripWithMembers(['甲', '乙']);
  const first = addLedgerExpense(trip, { title: '第一笔', amount: '10.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });
  const settlement = recordSettlement(trip, { fromId: 'm1', toId: 'm0', amount: '5.00', date: '2026-11-20' });
  assert.deepEqual(settlement.coveredExpenseIds, [first.id]);

  const second = addLedgerExpense(trip, { title: '第二笔', amount: '30.00', payerId: 'm1', participantIds: ['m0', 'm1'], date: '2026-11-21' });
  const balances = ledgerBalances(trip);
  assert.equal(balances.rows.find(row => row.id === 'm0').remaining, -1500);
  assert.equal(balances.rows.find(row => row.id === 'm1').remaining, 1500);
  assert.equal(balances.settled, false);

  const secondSettlement = recordSettlement(trip, { fromId: 'm0', toId: 'm1', amount: '15.00', date: '2026-11-21' });
  assert.deepEqual(secondSettlement.coveredExpenseIds, [second.id]);
  assert.equal(ledgerBalances(trip).settled, true);
  // 已覆盖的第一笔仍受保护，第二笔也同样受保护。
  assert.throws(() => updateLedgerExpense(trip, second.id, { amount: '40.00' }), /撤销/);
  assert.throws(() => updateLedgerExpense(trip, first.id, { title: '不可能' }), /撤销/);
  assert.throws(() => removeLedgerExpense(trip, first.id), /撤销/);
});

test('settlements do not lock unrelated or partially repaid expenses', () => {
  const trip = tripWithMembers(['甲', '乙', '丙']);
  // 甲垫付聚餐 100（三人分摊），丙垫付打车 30（丙、甲分摊）。
  const dinner = addLedgerExpense(trip, { title: '聚餐', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1', 'm2'], date: '2026-11-20' });
  const taxi = addLedgerExpense(trip, { title: '打车', amount: '30.00', payerId: 'm2', participantIds: ['m2', 'm0'], date: '2026-11-20' });

  // 乙 → 甲 全额还款：只应锁定方向一致的聚餐，不能锁住丙垫付的打车。
  const settlement = recordSettlement(trip, { fromId: 'm1', toId: 'm0', amount: '33.34', date: '2026-11-20' });
  assert.deepEqual(settlement.coveredExpenseIds, [dinner.id]);
  assert.equal(settlementCovering(trip.ledger, taxi.id), null);
  assert.doesNotThrow(() => updateLedgerExpense(trip, taxi.id, { amount: '40.00' }));

  // 甲 → 丙 只还一部分时不锁定任何支出（仍可修改），余额照常显示未结清。
  const partial = recordSettlement(trip, { fromId: 'm0', toId: 'm2', amount: '5.00', date: '2026-11-20' });
  assert.deepEqual(partial.coveredExpenseIds, []);
  assert.equal(settlementCovering(trip.ledger, taxi.id), null);
  assert.doesNotThrow(() => updateLedgerExpense(trip, taxi.id, { title: '打车（改）' }));
  // 部分还款后丙仍然应收未结清（余额守恒合计始终为 0，所以检查具体人的剩余）。
  assert.notEqual(ledgerBalances(trip).rows.find(row => row.id === 'm2').remaining, 0);
});

test('legacy index based sources migrate to stable expense ids', () => {
  const trip = tripWithMembers(['甲', '乙']);
  trip.expenses = [
    { title: '酒店', category: '住宿', actual: 80 },
    { title: '门票', category: '门票', actual: 0 }
  ];
  const expense = addLedgerExpense(trip, {
    title: '酒店', amount: '80.00', payerId: 'm0', participantIds: ['m0', 'm1'],
    date: '2026-11-20', sourceExpenseId: '1'
  });
  assert.equal(migrateExpenseSources(trip), true);
  assert.ok(trip.expenses[0].id);
  assert.equal(expense.sourceExpenseId, trip.expenses[1].id);
  assert.equal(migrateExpenseSources(trip), false);
});

test('actual expenses are separate from estimates and source ids reconcile once', () => {
  const trip = tripWithMembers(['甲', '乙']);
  trip.expenses = [
    { title: '酒店', category: '住宿', estimate: 120, actual: 80 },
    { title: '门票', category: '门票', estimate: 60, actual: 0 }
  ];
  assert.equal(ledgerSummary(trip).totalCents, 0);
  assert.equal(ledgerBalances(trip).rows.every(row => row.paid === 0 && row.share === 0), true);

  addLedgerExpense(trip, {
    title: '酒店', amount: '80.00', payerId: 'm0', participantIds: ['m0', 'm1'],
    date: '2026-11-20', sourceExpenseId: 'legacy-index-0'
  });
  const summary = ledgerSummary(trip);
  assert.equal(summary.totalCents, 8000);
  assert.equal(summary.expenseCount, 1);
  assert.deepEqual([...summary.noSourceIds], ['legacy-index-0']);
  assert.equal(summary.hasLedger, true);

  assert.equal(reconcileExpenseIds([{ title: '没有 id' }, { id: 'keep' }]), true);
  const list = [{ title: '没有 id' }, { id: 'keep' }];
  assert.equal(reconcileExpenseIds(list), true);
  assert.ok(list[0].id);
  assert.equal(list[1].id, 'keep');
  assert.equal(reconcileExpenseIds(list), false);
});

test('ledger starts empty and is isolated per account', async () => {
  const original = globalThis.localStorage;
  const storage = new Map();
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  };
  try {
    const empty = createLedger();
    assert.deepEqual(empty.members, []);
    assert.equal(empty.currency, 'CNY');
    assert.equal(ensureLedger(tripWithMembers([])).currency, 'CNY');

    registerUser('13910000001', 'pass-1234');
    loginUser('13910000001', 'pass-1234');
    const travel = useTravelStore(createPinia());
    const saved = travel.saveRoute({
      title: '账本隔离', startDate: '2026-11-20', endDate: '2026-11-21', themes: [], preferences: {},
      days: [{ date: '2026-11-20', activities: [] }]
    });
    addLedgerMember(saved, '甲');
    addLedgerMember(saved, '乙');
    const [a, b] = saved.ledger.members;
    addLedgerExpense(saved, { title: '午餐', amount: '40.00', payerId: a.id, participantIds: [a.id, b.id], date: '2026-11-20' });
    travel.saveRoute(saved);

    const reloaded = travel.routes.find(item => item.id === saved.id);
    assert.equal(reloaded.ledger.members.length, 2);
    assert.equal(reloaded.ledger.expenses.length, 1);
    assert.equal(ledgerBalances(reloaded).expenseTotal, 4000);

    logout();
    registerUser('13910000002', 'pass-1234');
    loginUser('13910000002', 'pass-1234');
    assert.equal(useTravelStore(createPinia()).routes.length, 0);

    logout();
    loginUser('13910000001', 'pass-1234');
    assert.equal(useTravelStore(createPinia()).routes[0].ledger.expenses.length, 1);
  } finally {
    globalThis.localStorage = original;
  }
});

test('ledger component renders balances, transfers and a settlement disclaimer', async () => {
  const component = await loadComponent('components/TravelLedger.vue');
  const trip = tripWithMembers(['张三', '李四']);
  addLedgerExpense(trip, { title: '海鲜晚餐', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });
  const app = createSSRApp({ render: () => h(component, { route: trip }) });
  app.use(createPinia());
  const html = await renderToString(app);
  assert.match(html, /旅行账本与 AA 分账/);
  assert.match(html, /共 1 笔 · ¥100.00/);
  assert.match(html, /不代表真实支付已完成/);
  assert.match(html, /海鲜晚餐/);
  assert.match(html, /张三/);
  assert.match(html, /应收 ¥50.00/);
  assert.match(html, /应付 ¥50.00/);
  assert.match(html, /李四 → 张三/);
  assert.match(html, /登记结算/);
  assert.equal(trip.ledger.expenses.length, 1);
  assert.equal(trip.ledger.expenses[0].amountCents, 10000);
});

test('legacy ledgers without currency fields are read as yuan ledgers', () => {
  // 多币种之前存下来的账本没有 currency / rates，读出来必须仍是人民币，不能报错也不能变成别的币种。
  const trip = { id: 'r1', title: '旧账本', days: [] };
  trip.ledger = {
    version: 1,
    members: [{ id: 'm0', name: '甲' }, { id: 'm1', name: '乙' }],
    expenses: [{
      id: 'e1', title: '旧支出', amountCents: 3000, payerId: 'm0', participantIds: ['m0', 'm1'],
      splitMode: 'even', shares: { m0: 1500, m1: 1500 }, date: '2026-11-20'
    }],
    settlements: []
  };
  assert.equal(baseCurrencyOf(trip.ledger), 'CNY');
  assert.deepEqual(ratesOf(trip.ledger), {});
  assert.equal(currencyOfExpense(trip.ledger.expenses[0], trip.ledger), 'CNY');
  const balances = ledgerBalances(trip);
  assert.equal(balances.base, 'CNY');
  assert.equal(balances.expenseTotal, 3000);
  assert.equal(balances.complete, true);
  assert.equal(balances.missing.length, 0);
  assert.deepEqual(ledgerSummary(trip).byCurrency, [{ code: 'CNY', amountCents: 3000 }]);
  // ensureLedger 只补齐字段，不改写已有金额，也不强行改回人民币。
  const ledger = ensureLedger({ ledger: { ...trip.ledger, currency: 'JPY', rates: {} } });
  assert.equal(ledger.currency, 'JPY');
  assert.equal(ledger.expenses[0].amountCents, 3000);
});

test('mixed currency expenses convert to the base currency for splitting', () => {
  const trip = tripWithMembers(['甲', '乙']);
  // 在日本花了 1500 円（甲垫付，两人均摊），汇率手工填 0.048。
  const yen = addLedgerExpense(trip, {
    title: '拉面', currency: 'JPY', amount: '1500', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20'
  });
  assert.equal(yen.currency, 'JPY');
  assert.equal(yen.amountCents, 1500, '日元按整数保存，不做小数放大');
  assert.deepEqual(yen.shares, { m0: 750, m1: 750 });
  assert.equal(ledgerBalances(trip).complete, false);
  assert.deepEqual(ledgerBalances(trip).missingCodes, ['JPY']);

  setLedgerRate(trip, 'JPY', '0.048');
  const converted = convertExpense(yen, trip.ledger);
  assert.equal(converted.total, 7200);
  assert.deepEqual(converted.shares, { m0: 3600, m1: 3600 });
  assert.equal(converted.missing, false);

  const balances = ledgerBalances(trip);
  assert.equal(balances.base, 'CNY');
  assert.equal(balances.expenseTotal, 7200);
  assert.equal(balances.rows.find(row => row.id === 'm0').paid, 7200);
  assert.equal(balances.rows.find(row => row.id === 'm1').share, 3600);
  assert.equal(balances.rows.find(row => row.id === 'm0').remaining, 3600);
  assert.equal(balances.rows.find(row => row.id === 'm1').remaining, -3600);
  assert.equal(balances.complete, true);
  // 每个人的分摊折算后必须与整笔折算金额严格相等，否则余额会差一两分。
  assert.equal(converted.shares.m0 + converted.shares.m1, converted.total);
});

test('converted shares always add up to the converted amount', () => {
  const trip = tripWithMembers(['甲', '乙', '丙']);
  setLedgerRate(trip, 'JPY', '0.048');
  // 1001 円三人均摊：整笔折算 1001 × 0.048 = 48.048 元 → ¥48.05，三份加起来必须正好是 4805 分。
  const expense = addLedgerExpense(trip, {
    title: '便利店', currency: 'JPY', amount: '1001', payerId: 'm0', participantIds: ['m0', 'm1', 'm2'], date: '2026-11-20'
  });
  const converted = convertExpense(expense, trip.ledger);
  assert.equal(converted.total, 4805);
  assert.equal(Object.values(converted.shares).reduce((sum, value) => sum + value, 0), 4805);
  const balances = ledgerBalances(trip);
  assert.equal(balances.expenseTotal, 4805);
  assert.equal(balances.remainingSum, 0);
  for (const row of balances.rows) {
    assert.equal(row.paid - row.share, row.net);
  }
});

test('expenses without a rate are excluded from balances instead of counted as 1:1', () => {
  const trip = tripWithMembers(['甲', '乙']);
  addLedgerExpense(trip, { title: '午饭', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });
  addLedgerExpense(trip, { title: '泰式按摩', currency: 'THB', amount: '800.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });

  const balances = ledgerBalances(trip);
  assert.equal(balances.complete, false);
  assert.deepEqual(balances.missingCodes, ['THB']);
  assert.equal(balances.missing.length, 1);
  assert.match(balances.missing[0].reason, /缺少 THB → CNY 汇率/);
  // 缺汇率的那一笔完全不参与合计：不会按 1:1 变成 ¥800 混进来。
  assert.equal(balances.expenseTotal, 10000);
  assert.equal(balances.rows.find(row => row.id === 'm0').paid, 10000);
  assert.equal(balances.settled, false);

  // 补上汇率后正常计入。
  setLedgerRate(trip, 'THB', '0.2');
  const after = ledgerBalances(trip);
  assert.equal(after.complete, true);
  assert.deepEqual(after.missingCodes, []);
  assert.equal(after.expenseTotal, 10000 + 16000);
  assert.equal(after.rows.find(row => row.id === 'm0').paid, 26000);
  assert.equal(after.rows.find(row => row.id === 'm0').share, 13000);

  // 删掉汇率后立刻退回「不计入」状态，不会留下按旧汇率算出的数字。
  setLedgerRate(trip, 'THB', '');
  assert.equal(ledgerBalances(trip).expenseTotal, 10000);
});

test('summary keeps currencies separate and never adds them together', () => {
  const trip = tripWithMembers(['甲', '乙']);
  addLedgerExpense(trip, { title: '晚饭', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });
  addLedgerExpense(trip, { title: '饭团', currency: 'JPY', amount: '1500', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-21' });
  addLedgerExpense(trip, { title: '咖啡', currency: 'JPY', amount: '500', payerId: 'm1', participantIds: ['m0', 'm1'], date: '2026-11-21' });

  const summary = ledgerSummary(trip);
  assert.equal(summary.expenseCount, 3);
  // 基准币种排在最前，其余按金额排序；totalCents 只有人民币那一份。
  assert.deepEqual(summary.byCurrency, [
    { code: 'CNY', amountCents: 10000 },
    { code: 'JPY', amountCents: 2000 }
  ]);
  assert.equal(summary.totalCents, 10000);
  assert.equal(summary.base, 'CNY');
});

test('changing an expense currency requires a freshly entered amount', () => {
  const trip = tripWithMembers(['甲', '乙']);
  const expense = addLedgerExpense(trip, { title: '门票', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });

  // 只改币种不给金额：等于把 10000 分当成 10000 円，必须报错。
  assert.throws(() => updateLedgerExpense(trip, expense.id, { currency: 'JPY' }), /更换币种时请重新填写金额/);
  assert.throws(() => updateLedgerExpense(trip, expense.id, { currency: 'JPY', amount: '' }), /更换币种时请重新填写金额/);
  // 日元不接受小数。
  assert.throws(() => updateLedgerExpense(trip, expense.id, { currency: 'JPY', amount: '1500.5' }), /整数/);
  // 金额与币种精度对不上（金额按新币种解析后与 amountCents 不符）也要拒绝。
  assert.throws(() => updateLedgerExpense(trip, expense.id, { currency: 'JPY', amountCents: 1500, amount: '2000' }), /金额与币种不匹配/);

  const updated = updateLedgerExpense(trip, expense.id, { currency: 'JPY', amount: '1500' });
  assert.equal(updated.currency, 'JPY');
  assert.equal(updated.amountCents, 1500);
  assert.deepEqual(updated.shares, { m0: 750, m1: 750 });
  assert.equal(trip.ledger.expenses[0].currency, 'JPY');
});

test('settling a foreign currency expense covers it in base currency', () => {
  const trip = tripWithMembers(['甲', '乙']);
  const yen = addLedgerExpense(trip, {
    title: '民宿', currency: 'JPY', amount: '10000', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20'
  });
  setLedgerRate(trip, 'JPY', '0.05');
  // 10000 円、两人均摊、汇率 0.05：乙欠 5000 円 = ¥250.00。少给 ¥0.01 不锁，给足才锁。
  const partial = recordSettlement(trip, { fromId: 'm1', toId: 'm0', amount: '249.99', date: '2026-11-21' });
  assert.deepEqual(partial.coveredExpenseIds, []);
  revokeSettlement(trip, partial.id);

  const full = recordSettlement(trip, { fromId: 'm1', toId: 'm0', amount: '250.00', date: '2026-11-21' });
  assert.deepEqual(full.coveredExpenseIds, [yen.id]);
  assert.equal(full.currency, 'CNY', '结算记录统一记在基准币种上');
  assert.equal(ledgerBalances(trip).settled, true);
});

test('foreign expenses with a missing rate are never locked by a settlement', () => {
  const trip = tripWithMembers(['甲', '乙']);
  addLedgerExpense(trip, {
    title: '和牛', currency: 'JPY', amount: '8000', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20'
  });
  // 没有汇率时无法判断欠多少，因此不能锁定任何支出。
  const settlement = recordSettlement(trip, { fromId: 'm1', toId: 'm0', amount: '100.00', date: '2026-11-21' });
  assert.deepEqual(settlement.coveredExpenseIds, []);
  assert.equal(ledgerBalances(trip).settled, false);
  assert.equal(ledgerBalances(trip).complete, false);
});

test('base currency cannot have a rate and unknown codes are rejected', () => {
  const trip = tripWithMembers(['甲']);
  assert.throws(() => setLedgerRate(trip, 'CNY', '1'), /基准币种不需要汇率/);
  assert.throws(() => setLedgerRate(trip, 'XXX', '1'), /请选择有效的币种/);
  assert.throws(() => setLedgerRate(trip, 'JPY', '0'), /汇率/);
  assert.throws(() => setLedgerRate(trip, 'JPY', 'abc'), /汇率/);
  setLedgerRate(trip, 'JPY', '0.048');
  assert.deepEqual(ratesOf(trip.ledger), { JPY: '0.048' });
});

test('ledger component shows per-currency totals and missing rate warnings', async () => {
  const component = await loadComponent('components/TravelLedger.vue');
  const trip = tripWithMembers(['张三', '李四']);
  addLedgerExpense(trip, { title: '海鲜晚餐', amount: '100.00', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-20' });
  addLedgerExpense(trip, { title: '拉面', currency: 'JPY', amount: '1500', payerId: 'm0', participantIds: ['m0', 'm1'], date: '2026-11-21' });
  const app = createSSRApp({ render: () => h(component, { route: trip }) });
  app.use(createPinia());
  const html = await renderToString(app);
  // 不同币种分别列出，不合成一个数。
  assert.match(html, /共 2 笔 · ¥100\.00 · JP¥1500/);
  assert.match(html, /汇率由你手工填写/);
  assert.match(html, /未计入余额：缺少 JPY → CNY 汇率/);
  assert.match(html, /1 JPY =/);

  setLedgerRate(trip, 'JPY', '0.048');
  const app2 = createSSRApp({ render: () => h(component, { route: trip }) });
  app2.use(createPinia());
  const html2 = await renderToString(app2);
  assert.match(html2, /≈ ¥72\.00（按手工汇率折算）/);
  assert.doesNotMatch(html2, /未计入余额/);
  // 余额表按基准币种显示：100 + 72 = 172，两人各 86。
  assert.match(html2, /<td>¥172\.00<\/td>/);
  assert.match(html2, /应收 ¥86\.00/);
});
