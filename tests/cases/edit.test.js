'use strict';
// 编辑页黑盒用例：回填完整性、原样保存、输入校验、防连点、失败复位、错误态。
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

function puts() {
  return ctx.wx.__rec.requests.filter((r) => r.method === 'PUT' && r.path.indexOf('/api/goods/') === 0);
}

async function openEdit(id) {
  const page = mini.loadPage(WS, 'pages/edit/index.js', id === undefined ? undefined : { id: id });
  if (id === undefined) await page.onLoad(undefined);
  return page;
}

test('E01 编辑回填：form 的 title / description / priceYuan / images / category 与详情一致', async () => {
  await boot();
  const target = ctx.app.state.goods.find((g) => g.id === 'g_010');
  const page = await openEdit('g_010');
  await mini.waitFor(() => page.data.loaded === true || page.data.error, { label: '编辑页加载完成' });
  assert.equal(page.data.error, '');
  assert.equal(page.data.loaded, true);
  assert.equal(page.data.form.title, target.title);
  assert.equal(page.data.form.description, target.description, '描述应完整回填');
  assert.equal(page.data.form.priceYuan, (target.priceCents / 100).toFixed(2), '价格应为两位小数字符串');
  assert.deepEqual(page.data.form.images, target.images, '图片应完整回填');
  assert.equal(page.data.form.category, target.category, '分类应完整回填');
});

test('E02 原样保存：未修改字段必须原样提交，不得被清空', async () => {
  await boot();
  const target = ctx.app.state.goods.find((g) => g.id === 'g_010');
  const page = await openEdit('g_010');
  await mini.waitFor(() => page.data.loaded === true || page.data.error);
  await page.submit();
  assert.equal(puts().length, 1);
  const body = puts()[0].body;
  assert.equal(body.title, target.title);
  assert.equal(body.description, target.description, '描述不得被清空');
  assert.equal(body.priceCents, target.priceCents);
  assert.deepEqual(body.images, target.images, '图片不得被清空');
  assert.equal(body.category, target.category, '分类不得被改掉');
});

test('E03 编辑保存：修改标题/描述/价格后提交 trim 文本与精确整数分', async () => {
  await boot();
  const page = await openEdit('g_010');
  await mini.waitFor(() => page.data.loaded === true || page.data.error);
  page.onInput(mini.inputEvent('title', '  降价出 降噪耳机  '));
  page.onInput(mini.inputEvent('description', '  成色很好  '));
  page.onInput(mini.inputEvent('priceYuan', '88.8'));
  await page.submit();
  assert.equal(puts().length, 1);
  const body = puts()[0].body;
  assert.equal(body.title, '降价出 降噪耳机');
  assert.equal(body.description, '成色很好');
  assert.equal(body.priceCents, 8880);
  assert.equal(page.data.submitting, false);
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')));
  assert.ok(ctx.wx.__rec.navigations.some((n) => n.type === 'navigateBack'));
});

test('E04 编辑校验：空白标题与非法价格不发 PUT 且给出提示', async () => {
  await boot();
  const page = await openEdit('g_010');
  await mini.waitFor(() => page.data.loaded === true || page.data.error);
  page.onInput(mini.inputEvent('title', '   '));
  await page.submit();
  assert.equal(puts().length, 0, '空白标题不得发出 PUT');
  assert.ok(ctx.wx.__rec.toasts.length >= 1);

  page.onInput(mini.inputEvent('title', '合法标题'));
  page.onInput(mini.inputEvent('priceYuan', '12.345'));
  await page.submit();
  assert.equal(puts().length, 0, '三位小数价格不得发出 PUT');
  assert.ok(ctx.wx.__rec.toasts.length >= 2);

  page.onInput(mini.inputEvent('priceYuan', '100000'));
  await page.submit();
  assert.equal(puts().length, 0, '超过 99999.99 元不得发出 PUT');
});

test('E05 编辑防连点：同步连续提交 3 次只产生 1 次 PUT', async () => {
  await boot();
  const page = await openEdit('g_010');
  await mini.waitFor(() => page.data.loaded === true || page.data.error);
  page.onInput(mini.inputEvent('priceYuan', '45.6'));
  const ps = [page.submit(), page.submit(), page.submit()];
  await Promise.all(ps);
  await mini.sleep(30);
  assert.equal(puts().length, 1, '连点 3 次只能有 1 次 PUT');
  assert.equal(page.data.submitting, false);
});

test('E06 编辑保存失败：submitting 复位、可重试成功', async () => {
  await boot();
  const page = await openEdit('g_010');
  await mini.waitFor(() => page.data.loaded === true || page.data.error);
  page.onInput(mini.inputEvent('priceYuan', '66.6'));
  ctx.app.state.failNextUpdate = 1;
  await page.submit();
  assert.equal(page.data.submitting, false, '保存失败后 submitting 必须复位');
  assert.ok(ctx.wx.__rec.toasts.length >= 1);
  assert.equal(ctx.app.state.goods.find((g) => g.id === 'g_010').priceCents, 4910, '失败时未更新');

  await page.submit();
  assert.equal(page.data.submitting, false);
  assert.equal(puts().length, 2);
  assert.equal(ctx.app.state.goods.find((g) => g.id === 'g_010').priceCents, 6660);
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')));
});

test('E07 编辑错误态：缺 id 与商品不存在均进入错误态且不崩溃', async () => {
  await boot();
  const noId = mini.loadPage(WS, 'pages/edit/index.js');
  await noId.onLoad(undefined);
  assert.ok(noId.data.error, '缺 id 应有错误信息');
  assert.equal(noId.data.loaded, false);
  assert.equal(puts().length, 0);

  const missing = mini.loadPage(WS, 'pages/edit/index.js', { id: 'g_999' });
  await mini.waitFor(() => !!missing.data.error || missing.data.loaded === true, { label: '404 进入错误态' });
  assert.ok(missing.data.error, '不存在的商品应有错误信息');
  assert.equal(missing.data.loaded, false);
  assert.equal(missing.data.loading, false);
});
