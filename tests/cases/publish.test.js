'use strict';
// 发布页黑盒用例：金额换算、表单校验、图片、连点、失败复位、提交幂等。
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

function openPublish() {
  return mini.loadPage(WS, 'pages/publish/index.js');
}

function fill(page, form) {
  if (form.title !== undefined) page.onInput(mini.inputEvent('title', form.title));
  if (form.description !== undefined) page.onInput(mini.inputEvent('description', form.description));
  if (form.priceYuan !== undefined) page.onInput(mini.inputEvent('priceYuan', form.priceYuan));
  if (form.category !== undefined) page.selectCategory(mini.datasetEvent({ category: form.category }));
}

function choose(page, paths) {
  ctx.wx.__chooseQueue.push({ tempFiles: paths.map((p) => ({ tempFilePath: p })) });
  page.chooseImages();
}

function validForm() {
  return { title: '九成新自行车', description: '骑了半年，无磕碰', priceYuan: '199.9', category: 'sport' };
}

function created() {
  return ctx.wx.__rec.requests.filter((r) => r.method === 'POST' && r.path === '/api/goods');
}

function hasToast() {
  return ctx.wx.__rec.toasts.length > 0 || ctx.wx.__rec.modals.length > 0;
}

test('P01 金额换算：19.9 / 1.15 / 0.07 / 19.99 精确换算为整数分', async () => {
  const cases = [['19.9', 1990], ['1.15', 115], ['0.07', 7], ['19.99', 1999]];
  for (const [yuan, cents] of cases) {
    await boot();
    const page = openPublish();
    fill(page, Object.assign(validForm(), { priceYuan: yuan }));
    await page.submit();
    assert.equal(created().length, 1, '价格 ' + yuan + ' 应发出一次 POST');
    assert.equal(created()[0].body.priceCents, cents, '价格 ' + yuan + ' 应换算为 ' + cents + ' 分');
  }
});

test('P02 金额换算：100.01 / 1234.56 / 99999.99 / 0.1 精确换算为整数分', async () => {
  const cases = [['100.01', 10001], ['1234.56', 123456], ['99999.99', 9999999], ['0.1', 10]];
  for (const [yuan, cents] of cases) {
    await boot();
    const page = openPublish();
    fill(page, Object.assign(validForm(), { priceYuan: yuan }));
    await page.submit();
    assert.equal(created().length, 1, '价格 ' + yuan + ' 应发出一次 POST');
    assert.equal(created()[0].body.priceCents, cents, '价格 ' + yuan + ' 应换算为 ' + cents + ' 分');
  }
});

test('P03 表单校验：全空白标题被拦截，不发出发布请求并提示', async () => {
  await boot();
  const page = openPublish();
  fill(page, Object.assign(validForm(), { title: '   \t  ' }));
  await page.submit();
  assert.equal(created().length, 0, '空白标题不得发出 POST');
  assert.ok(hasToast(), '应给出错误提示');
});

test('P04 标题长度边界：41 字拦截；40 字带首尾空格通过并按 trim 后文本提交', async () => {
  await boot();
  const page = openPublish();
  fill(page, Object.assign(validForm(), { title: '书'.repeat(41) }));
  await page.submit();
  assert.equal(created().length, 0, '41 字标题应被拦截');
  assert.ok(hasToast());

  const exact = '  ' + '书'.repeat(40) + '  ';
  fill(page, Object.assign(validForm(), { title: exact }));
  await page.submit();
  assert.equal(created().length, 1, '40 字标题（首尾空格忽略后）应通过');
  assert.equal(created()[0].body.title, '书'.repeat(40), '提交的标题应为 trim 后文本');
});

test('P05 描述长度：501 字拦截；500 字带首尾空格通过并提交 trim 后文本', async () => {
  await boot();
  const page = openPublish();
  fill(page, Object.assign(validForm(), { description: '描'.repeat(501) }));
  await page.submit();
  assert.equal(created().length, 0, '501 字描述应被拦截');
  assert.ok(hasToast());

  fill(page, Object.assign(validForm(), { description: '  ' + '描'.repeat(500) + '  ' }));
  await page.submit();
  assert.equal(created().length, 1, '500 字描述（首尾空格忽略后）应通过');
  assert.equal(created()[0].body.description, '描'.repeat(500), '提交的描述应为 trim 后文本');
});

test('P06 非法价格全部拦截：0 / -5 / 12.345 / abc / 100000 / 0.001 / 空', async () => {
  await boot();
  const page = openPublish();
  const bad = ['0', '-5', '12.345', 'abc', '100000', '0.001', ''];
  for (const price of bad) {
    fill(page, Object.assign(validForm(), { priceYuan: price }));
    await page.submit();
    assert.equal(created().length, 0, '非法价格 ' + JSON.stringify(price) + ' 不得发出 POST');
    assert.ok(hasToast(), '非法价格 ' + JSON.stringify(price) + ' 应有提示');
  }
});

test('P07 价格边界：0.01 元 = 1 分，99999.99 元 = 9999999 分', async () => {
  await boot();
  let page = openPublish();
  fill(page, Object.assign(validForm(), { priceYuan: '0.01' }));
  await page.submit();
  assert.equal(created().length, 1);
  assert.equal(created()[0].body.priceCents, 1);

  await boot();
  page = openPublish();
  fill(page, Object.assign(validForm(), { priceYuan: '99999.99' }));
  await page.submit();
  assert.equal(created().length, 1);
  assert.equal(created()[0].body.priceCents, 9999999);
});

test('P08 图片上限：一次选 12 张只保留前 9 张并提示；已满 9 张再选不新增且提示', async () => {
  await boot();
  const page = openPublish();
  const paths = Array.from({ length: 12 }, (_, i) => '/tmp/img_' + (i + 1) + '.jpg');
  choose(page, paths);
  assert.deepEqual(page.data.form.images, paths.slice(0, 9), '应只保留前 9 张');
  assert.ok(hasToast(), '超限应有提示');

  const before = ctx.wx.__rec.toasts.length;
  choose(page, ['/tmp/extra_1.jpg', '/tmp/extra_2.jpg']);
  assert.deepEqual(page.data.form.images, paths.slice(0, 9), '已满 9 张不得新增');
  assert.ok(ctx.wx.__rec.toasts.length > before, '已满再次选择应有提示');
});

test('P09 图片去重：同次选择与跨次选择中的重复路径只保留一次', async () => {
  await boot();
  const page = openPublish();
  choose(page, ['/tmp/a.jpg', '/tmp/b.jpg', '/tmp/a.jpg']);
  assert.deepEqual(page.data.form.images, ['/tmp/a.jpg', '/tmp/b.jpg']);

  choose(page, ['/tmp/b.jpg', '/tmp/c.jpg']);
  assert.deepEqual(page.data.form.images, ['/tmp/a.jpg', '/tmp/b.jpg', '/tmp/c.jpg']);
});

test('P10 删除图片：removeImage 按 dataset.index 删除对应图片', async () => {
  await boot();
  const page = openPublish();
  choose(page, ['/tmp/a.jpg', '/tmp/b.jpg', '/tmp/c.jpg']);
  page.removeImage(mini.datasetEvent({ index: 1 }));
  assert.deepEqual(page.data.form.images, ['/tmp/a.jpg', '/tmp/c.jpg']);
});

test('P11 防连点：同步连续提交 3 次只产生 1 次 POST，完成后 submitting=false', async () => {
  await boot();
  const page = openPublish();
  fill(page, validForm());
  const p1 = page.submit();
  const p2 = page.submit();
  const p3 = page.submit();
  assert.equal(page.data.submitting, true, '提交进行中应处于 submitting 状态');
  await Promise.all([p1, p2, p3]);
  await mini.sleep(30);
  assert.equal(created().length, 1, '连点 3 次只能有 1 次 POST');
  assert.equal(ctx.app.state.goods.length, 26, '只能新增 1 件商品');
  assert.equal(page.data.submitting, false, '完成后 submitting 应复位');
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')), '成功应有提示');
  assert.ok(ctx.wx.__rec.navigations.some((n) => n.type === 'navigateBack'), '成功后应返回上一页');
});

test('P12 发布失败：submitting 复位、有错误提示，随后可重试成功', async () => {
  await boot();
  const page = openPublish();
  fill(page, validForm());
  ctx.app.state.failNextCreate = 1;
  await page.submit();
  assert.equal(page.data.submitting, false, '失败后 submitting 必须复位');
  assert.ok(hasToast(), '失败应有提示');
  assert.ok(!ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')), '失败不得提示成功');
  assert.equal(ctx.app.state.goods.length, 25, '失败时未落库');

  await page.submit();
  assert.equal(page.data.submitting, false);
  assert.equal(ctx.app.state.goods.length, 26, '重试成功应新增 1 件');
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')));
});

test('P13 提交幂等：服务端已落库但返回 500，同一内容重试复用幂等键且不重复创建', async () => {
  await boot();
  const page = openPublish();
  fill(page, validForm());
  ctx.app.state.failNextCreateAfterSave = 1;
  await page.submit();
  assert.equal(page.data.submitting, false);
  assert.equal(ctx.app.state.goods.length, 26, '第一次请求服务端实际已保存');
  assert.equal(created().length, 1);
  assert.equal(typeof created()[0].body.clientRequestId, 'string', '提交必须携带 clientRequestId');
  assert.ok(created()[0].body.clientRequestId.length > 0);

  await page.submit();
  assert.equal(page.data.submitting, false);
  assert.equal(created().length, 2, '重试应再次发出 POST');
  assert.equal(created()[0].body.clientRequestId, created()[1].body.clientRequestId, '重试必须复用同一 clientRequestId');
  assert.equal(ctx.app.state.goods.length, 26, '重试不得重复创建');
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')), '幂等重放应视为成功');
});

test('P14 提交幂等：响应丢失（连接中断）后重试不重复创建', async () => {
  await boot();
  const page = openPublish();
  fill(page, validForm());
  ctx.app.state.dropNextCreateAfterSave = 1;
  await page.submit();
  assert.equal(page.data.submitting, false, '网络中断后 submitting 应复位');
  assert.ok(hasToast(), '网络中断应有提示');
  assert.equal(ctx.app.state.goods.length, 26, '第一次请求服务端已保存');

  await page.submit();
  assert.equal(page.data.submitting, false);
  assert.equal(created().length, 2);
  assert.equal(created()[0].body.clientRequestId, created()[1].body.clientRequestId, '重试必须复用同一 clientRequestId');
  assert.equal(ctx.app.state.goods.length, 26, '重试不得重复创建');
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')));
});

test('P15 提交载荷：文本 trim、金额整数分、图片与分类原样、clientRequestId 非空', async () => {
  await boot();
  const page = openPublish();
  fill(page, { title: '  九成新自行车  ', description: '  骑了半年，无磕碰  ', priceYuan: '199.9', category: 'sport' });
  choose(page, ['/tmp/x1.jpg', '/tmp/x2.jpg']);
  await page.submit();
  assert.equal(created().length, 1);
  const body = created()[0].body;
  assert.equal(body.title, '九成新自行车');
  assert.equal(body.description, '骑了半年，无磕碰');
  assert.equal(body.priceCents, 19990);
  assert.deepEqual(body.images, ['/tmp/x1.jpg', '/tmp/x2.jpg']);
  assert.equal(body.category, 'sport');
  assert.equal(typeof body.clientRequestId, 'string');
  assert.ok(body.clientRequestId.length > 0);
  assert.equal(page.data.submitting, false);
});
