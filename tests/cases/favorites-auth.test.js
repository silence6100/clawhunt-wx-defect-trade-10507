'use strict';
// 详情收藏与登录态黑盒用例：收藏切换、旧收藏迁移、401 单飞刷新、刷新失败引导登录、失效后恢复。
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

function favPosts() {
  return ctx.wx.__rec.requests.filter((r) => r.method === 'POST' && /\/favorite$/.test(r.path));
}

function refreshPosts() {
  return ctx.wx.__rec.requests.filter((r) => r.method === 'POST' && r.path === '/api/auth/refresh');
}

function wentToLogin() {
  return ctx.wx.__rec.navigations.some((n) =>
    (n.type === 'reLaunch' || n.type === 'redirectTo' || n.type === 'navigateTo') &&
    typeof n.url === 'string' && n.url.indexOf('/pages/login/index') >= 0);
}

function loginErrorToasts() {
  return ctx.wx.__rec.toasts.filter((t) => /登录|失效/.test(t.title || ''));
}

async function openDetail(id) {
  const page = mini.loadPage(WS, 'pages/detail/index.js', { id: id });
  await mini.waitFor(() => page.data.loaded === true || !!page.data.error, { label: '详情加载完成 ' + id });
  return page;
}

test('F01 详情加载：商品字段、priceYuan 两位小数、初始收藏态来自本地全局状态', async () => {
  await boot({ favorites: ['g_020'] });
  const target = ctx.app.state.goods.find((g) => g.id === 'g_020');
  const page = await openDetail('g_020');
  assert.equal(page.data.error, '');
  assert.equal(page.data.loaded, true);
  assert.equal(page.data.goods.id, 'g_020');
  assert.equal(page.data.goods.title, target.title);
  assert.equal(page.data.goods.priceYuan, (target.priceCents / 100).toFixed(2));
  assert.equal(page.data.favorited, true, '本地已有收藏应显示已收藏');
});

test('F02 收藏切换：点击收藏发出 on=true，本页、本地缓存、服务端同时生效', async () => {
  await boot();
  const page = await openDetail('g_020');
  assert.equal(page.data.favorited, false);
  await page.toggleFavorite();
  assert.equal(page.data.favorited, true);
  assert.equal(favPosts().length, 1);
  assert.deepEqual(favPosts()[0].body, { on: true });
  assert.ok(ctx.app.state.favorites.has('g_020'), '服务端收藏集合应包含 g_020');
  assert.deepEqual(ctx.wx.getStorageSync('favorites'), ['g_020'], '本地 favorites 应为数组');
});

test('F03 收藏取消：再次点击发出 on=false，三处状态同步移除', async () => {
  await boot({ favorites: ['g_020'] });
  const page = await openDetail('g_020');
  assert.equal(page.data.favorited, true);
  await page.toggleFavorite();
  assert.equal(page.data.favorited, false);
  assert.deepEqual(favPosts()[0].body, { on: false });
  assert.ok(!ctx.app.state.favorites.has('g_020'));
  assert.deepEqual(ctx.wx.getStorageSync('favorites'), []);
});

test('F04 未登录收藏：请求失败不得悬挂，提示登录失效、清理登录态并跳转登录页', async () => {
  await boot({ token: '', refreshToken: '' });
  const page = await openDetail('g_020');
  page.toggleFavorite();
  await mini.waitFor(() => loginErrorToasts().length >= 1, { timeout: 3000, label: '登录失效提示' });
  await mini.waitFor(() => wentToLogin(), { timeout: 1000, label: '跳转登录页' });
  assert.equal(page.data.favorited, false, '失败后收藏态不得改变');
  assert.ok(!ctx.wx.getStorageSync('token'), '应清理本地 token');
  assert.equal(refreshPosts().length, 1, '应尝试刷新一次');
});

test('F05 旧收藏兼容：favorites 为逗号分隔字符串时正确识别并迁移为数组', async () => {
  await boot({ favorites: 'g_001,g_003' });
  const detail = await openDetail('g_003');
  assert.equal(detail.data.favorited, true, '旧字符串收藏应被识别');
  const migrated = ctx.wx.getStorageSync('favorites');
  assert.ok(Array.isArray(migrated), 'favorites 应迁移为数组');
  assert.deepEqual(migrated.slice().sort(), ['g_001', 'g_003']);

  const list = mini.loadPage(WS, 'pages/list/index.js');
  await list.onLoad();
  await list.loadMore();
  await list.loadMore();
  assert.equal(list.data.items.find((i) => i.id === 'g_001').favorited, true);
  assert.equal(list.data.items.find((i) => i.id === 'g_003').favorited, true);
  assert.equal(list.data.items.find((i) => i.id === 'g_002').favorited, false);
});

test('F06 登录失效（刷新失败）：编辑保存的请求必须收尾——submitting 复位、提示、清理 token、跳转登录页', async () => {
  await boot({ token: 'tk_expired', refreshToken: 'rt_bad' });
  ctx.app.state.refreshOk = false;
  const page = mini.loadPage(WS, 'pages/edit/index.js', { id: 'g_010' });
  await mini.waitFor(() => page.data.loaded === true, { label: '编辑页加载' });
  page.onInput(mini.inputEvent('priceYuan', '88.8'));
  page.submit();
  await mini.waitFor(() => loginErrorToasts().length >= 1, { timeout: 3000, label: '登录失效提示' });
  await mini.waitFor(() => page.data.submitting === false, { timeout: 1000, label: 'submitting 复位' });
  assert.equal(refreshPosts().length, 1, '应只刷新一次');
  assert.ok(!ctx.wx.getStorageSync('token'), '应清理本地 token');
  assert.ok(!ctx.wx.getStorageSync('refreshToken'), '应清理本地 refreshToken');
  assert.ok(wentToLogin(), '应跳转登录页');
  assert.equal(ctx.app.state.updated.length, 1, '只发过一次 PUT（未成功）');
});

test('F07 失效后恢复：重新登录写入有效 token，再次保存成功', async () => {
  await boot({ token: 'tk_expired', refreshToken: 'rt_bad' });
  ctx.app.state.refreshOk = false;
  const page = mini.loadPage(WS, 'pages/edit/index.js', { id: 'g_010' });
  await mini.waitFor(() => page.data.loaded === true, { label: '编辑页加载' });
  page.onInput(mini.inputEvent('priceYuan', '88.8'));
  page.submit();
  await mini.waitFor(() => page.data.submitting === false, { timeout: 3000, label: '首次失败收尾' });

  ctx.wx.__seed({ token: 'tk_valid', refreshToken: 'rt_valid' });
  ctx.app.state.refreshOk = true;
  await page.submit();
  assert.equal(page.data.submitting, false);
  assert.equal(ctx.app.state.updated.length, 2);
  assert.equal(ctx.app.state.updated[1].body.priceCents, 8880, '重新登录后应保存成功');
  assert.equal(ctx.app.state.goods.find((g) => g.id === 'g_010').priceCents, 8880);
  assert.ok(ctx.wx.__rec.toasts.some((t) => /成功/.test(t.title || '')));
});

test('F08 并发 401 单飞刷新：刷新成功时只调用一次 refresh，两个排队请求都用新 token 重放成功', async () => {
  await boot({ token: 'tk_expired', refreshToken: 'rt_valid' });
  ctx.app.state.refreshOk = true;
  ctx.app.state.refreshDelayMs = 40;
  const d1 = await openDetail('g_020');
  const d2 = await openDetail('g_021');
  const p1 = d1.toggleFavorite();
  const p2 = d2.toggleFavorite();
  await Promise.all([p1, p2]);
  await mini.sleep(40);
  assert.equal(refreshPosts().length, 1, '并发 401 只应刷新一次');
  assert.equal(d1.data.favorited, true);
  assert.equal(d2.data.favorited, true);
  assert.ok(ctx.app.state.favorites.has('g_020') && ctx.app.state.favorites.has('g_021'));
  assert.match(String(ctx.wx.getStorageSync('token')), /^tk_refreshed_/, '应写入刷新后的新 token');
  assert.deepEqual((ctx.wx.getStorageSync('favorites') || []).slice().sort(), ['g_020', 'g_021']);
});

test('F09 并发 401 刷新失败：两个排队请求都失败不悬挂，登录态清理后重试可恢复', async () => {
  await boot({ token: 'tk_expired', refreshToken: 'rt_bad' });
  ctx.app.state.refreshOk = false;
  ctx.app.state.refreshDelayMs = 30;
  const d1 = await openDetail('g_020');
  const d2 = await openDetail('g_021');
  d1.toggleFavorite();
  d2.toggleFavorite();
  await mini.waitFor(() => loginErrorToasts().length >= 1, { timeout: 3000, label: '登录失效提示' });
  await mini.sleep(60);
  assert.equal(refreshPosts().length, 1, '并发 401 只应刷新一次');
  assert.equal(d1.data.favorited, false, '失败不得改变收藏态');
  assert.equal(d2.data.favorited, false);
  assert.ok(!ctx.wx.getStorageSync('token'), '应清理本地 token');
  assert.ok(wentToLogin(), '应跳转登录页');

  ctx.wx.__seed({ token: 'tk_valid', refreshToken: 'rt_valid' });
  ctx.app.state.refreshOk = true;
  ctx.app.state.refreshDelayMs = 0;
  await d1.toggleFavorite();
  assert.equal(d1.data.favorited, true, '重新登录后收藏应成功');
  assert.ok(ctx.app.state.favorites.has('g_020'));
});
