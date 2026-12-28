'use strict';
// 回归用例：列表翻页到底、详情错误态、发布页输入绑定、消息页加载失败重试（原有行为不得被破坏）。
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mini = require('../harness/mini.js');

const WS = mini.resolveWorkspace();
const BASE_SEED = { token: 'tk_valid', refreshToken: 'rt_valid' };
let ctx = null;

async function boot(extra) {
  if (ctx) { try { await ctx.app.close(); } catch (e) { /* ignore */ } ctx = null; }
  ctx = await mini.setup({ seed: Object.assign({}, BASE_SEED, extra || {}) });
  return ctx;
}

afterEach(async () => {
  if (ctx) { try { await ctx.app.close(); } catch (e) { /* ignore */ } ctx = null; }
});

test('R01 详情页缺 id：进入错误态且不发任何详情请求', async () => {
  await boot();
  const page = mini.loadPage(WS, 'pages/detail/index.js');
  await page.onLoad(undefined);
  assert.ok(page.data.error, '缺 id 应有错误信息');
  assert.equal(page.data.loaded, false);
  assert.equal(page.data.loading, false);
  const gets = ctx.wx.__rec.requests.filter((r) => r.path.indexOf('/api/goods/') === 0);
  assert.equal(gets.length, 0, '缺 id 不应请求详情接口');
});

test('R02 详情页商品不存在：进入错误态（error 非空、loading/loaded 复位）', async () => {
  await boot();
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_999' });
  await mini.waitFor(() => !!page.data.error || page.data.loaded === true, { label: '进入错误态' });
  assert.ok(page.data.error);
  assert.equal(page.data.loaded, false);
  assert.equal(page.data.loading, false);
});

test('R03 发布页输入绑定：onInput 与 selectCategory 正确更新 form', async () => {
  await boot();
  const page = mini.loadPage(WS, 'pages/publish/index.js');
  page.onInput(mini.inputEvent('title', '测试标题'));
  page.onInput(mini.inputEvent('description', '测试描述'));
  page.onInput(mini.inputEvent('priceYuan', '12.5'));
  page.selectCategory(mini.datasetEvent({ category: 'digital' }));
  assert.equal(page.data.form.title, '测试标题');
  assert.equal(page.data.form.description, '测试描述');
  assert.equal(page.data.form.priceYuan, '12.5');
  assert.equal(page.data.form.category, 'digital');
});

test('R04 列表页翻页到底：加载完 25 条后 finished=true，继续触底不再请求', async () => {
  await boot();
  const page = mini.loadPage(WS, 'pages/list/index.js');
  await page.onLoad();
  await page.loadMore();
  await page.loadMore();
  await mini.waitFor(() => page.data.finished === true, { label: '到底标记' });
  assert.equal(page.data.items.length, 25);
  const n = ctx.wx.__rec.requests.filter((r) => r.path.indexOf('/api/goods?') === 0).length;
  await page.loadMore();
  await page.onReachBottom();
  await mini.sleep(40);
  const m = ctx.wx.__rec.requests.filter((r) => r.path.indexOf('/api/goods?') === 0).length;
  assert.equal(m, n, '到底后不得再分页请求');
});

test('R05 消息页加载失败：进入错误态（error 非空、loading=false），重新加载可恢复', async () => {
  await boot();
  const page = mini.loadPage(WS, 'pages/messages/index.js');
  ctx.app.state.failNextMessages = 1;
  await page.onLoad();
  assert.ok(page.data.error, '失败应有错误信息');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.messages.length, 0);

  await page.onLoad();
  assert.equal(page.data.error, '');
  assert.equal(page.data.messages.length, 4);
  assert.equal(page.data.unreadCount, 3);
});
