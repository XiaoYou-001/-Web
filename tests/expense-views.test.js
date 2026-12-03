import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { loadComponent } from './helpers/vueView.js';

// 渲染真实 SFC，确认页面确实调用了 expenseStats，而不是只有工具函数测试通过。
async function render(route) {
  const component = await loadComponent('components/TravelExpenses.vue');
  const app = createSSRApp({ render: () => h(component, { route }) });
  return renderToString(app);
}

const trip = (expenses, extra = {}) => ({ id: 'trip', title: '花费分析', expenses, ...extra });

test('花费分析展示分类构成、每日花销与预算余量', async () => {
  const html = await render(trip([
    { title: '住宿', category: '住宿', estimate: 600, actual: 580, date: '2031-06-01' },
    { title: '门票', category: '门票', estimate: 100, actual: null, date: '2031-06-02' }
  ], { startDate: '2031-06-01', endDate: '2031-06-02', budget: 1000 }));
  assert.match(html, /花费分析/);
  assert.match(html, /¥700\.00/);   // 预计合计
  assert.match(html, /¥580\.00/);   // 实际合计
  assert.match(html, /¥1000\.00/);  // 预算上限
  assert.match(html, /预计还可用 ¥300\.00/);
  assert.match(html, /2031-06-01/);
  assert.match(html, /2031-06-02/);
  assert.match(html, /未计入|还未|已填写/); // 口径提示
});

test('超预算时明确显示超出金额，不把超出部分藏起来', async () => {
  const html = await render(trip([
    { title: '住宿', category: '住宿', estimate: 1350, date: '2031-06-01' }
  ], { startDate: '2031-06-01', endDate: '2031-06-01', budget: 1000 }));
  assert.match(html, /预计已超出 ¥350\.00/);
  assert.match(html, /class="over fill"/);
  assert.match(html, /135%/);
});

test('未填预算时显示待填写，而不是当作 0 元预算', async () => {
  const html = await render(trip([{ title: '住宿', category: '住宿', estimate: 600 }]));
  assert.match(html, /待填写/);
  assert.match(html, /留空不等于零预算/);
  assert.doesNotMatch(html, /预计已超出/);
});

test('没有费用记录时提示先录入，不编造金额', async () => {
  const html = await render(trip([]));
  assert.match(html, /还没有费用记录/);
  assert.doesNotMatch(html, /¥0\.00/);
});

test('待确认与无日期记录在口径提示里说明，不静默丢弃', async () => {
  const html = await render(trip([
    { title: '待补', category: '交通', estimate: null, actual: null },
    { title: '无日期', category: '住宿', estimate: 300 }
  ], { startDate: '2031-06-01', endDate: '2031-06-01' }));
  assert.match(html, /条记录没有预计费用/);
  assert.match(html, /条记录没有有效日期/);
});
