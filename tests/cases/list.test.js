'use strict';
// 列表页黑盒用例：分页、并发、下拉刷新竞态、缓存、旧数据兼容、跨页收藏同步。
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

function listGets() {
  return ctx.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path.indexOf('/api/goods?') === 0);
}

function openList() {
  return mini.loadPage(WS, 'pages/list/index.js');
}

function uniqueCount(items) {
  return new Set(items.map((i) => i.id)).size;
}

test('L01 首屏加载：10 条、total=25、按时间倒序、priceYuan 两位小数、favorited 为布尔', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  const d = page.data;
  assert.equal(d.items.length, 10);
  assert.equal(d.total, 25);
  assert.equal(d.page, 1);
  assert.equal(d.finished, false);
  assert.equal(d.loading, false);
  assert.equal(d.error, '');
  assert.equal(d.items[0].id, 'g_025', '最新商品排在最前');
  assert.equal(uniqueCount(d.items), 10);
  for (const it of d.items) {
    assert.match(it.priceYuan, /^\d+\.\d{2}$/, 'priceYuan 应为两位小数字符串');
    assert.equal(typeof it.favorited, 'boolean');
    assert.ok(Array.isArray(it.images));
  }
});

test('L02 翻页：触底追加到 20 条，再到 25 条 finished=true，之后不再请求', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  await page.onReachBottom();
  assert.equal(page.data.items.length, 20);
  assert.equal(page.data.page, 2);
  assert.equal(page.data.finished, false);
  assert.equal(uniqueCount(page.data.items), 20);

  await page.onReachBottom();
  assert.equal(page.data.items.length, 25);
  assert.equal(page.data.page, 3);
  assert.equal(page.data.finished, true);
  assert.equal(uniqueCount(page.data.items), 25);

  const n = listGets().length;
  assert.equal(n, 3);
  await page.onReachBottom();
  await mini.sleep(40);
  assert.equal(listGets().length, n, '已到底不应再发请求');
});

test('L03 并发翻页：同时触发两次触底只发 1 次分页请求，条目与缓存均无重复', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  await Promise.all([page.onReachBottom(), page.onReachBottom()]);
  await mini.sleep(30);
  assert.equal(listGets().length, 2, '首屏 1 次 + 分页 1 次');
  assert.equal(page.data.items.length, 20);
  assert.equal(uniqueCount(page.data.items), 20, '条目不得重复');
  const cached = ctx.wx.getStorageSync('goods_list_cache');
  assert.ok(cached && cached.version === 2, '缓存应为 v2 结构');
  assert.equal(cached.items.length, 20);
  assert.equal(uniqueCount(cached.items), 20, '缓存条目不得重复');
});

test('L04 分页重叠去重：服务端返回的页与已加载条目重叠时不产生重复条目', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  ctx.app.state.pageOverlap = 2;
  await page.loadMore();
  assert.equal(page.data.page, 2);
  assert.equal(page.data.items.length, 18, '10 条 + 重叠 2 条的下一页应为 18 条');
  assert.equal(uniqueCount(page.data.items), 18);
  assert.equal(page.data.finished, false);
  const cached = ctx.wx.getStorageSync('goods_list_cache');
  assert.equal(cached.items.length, 18);
  assert.equal(uniqueCount(cached.items), 18);
});

test('L05 下拉刷新与在途分页竞态：慢的分页响应回来后不得覆盖/追加到刷新结果', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  ctx.app.state.listDelays = [180, 0]; // 第一个（分页 page=2）慢，第二个（刷新 page=1）快
  const stale = page.loadMore();
  await mini.sleep(15);
  const fresh = page.onPullDownRefresh();
  await Promise.all([stale, fresh]);
  await mini.sleep(30);
  assert.equal(page.data.page, 1, '刷新后页码应为 1');
  assert.equal(page.data.items.length, 10, '过期的分页响应不得追加');
  assert.equal(page.data.items[0].id, 'g_025');
  assert.equal(page.data.finished, false);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.refreshing, false);
  assert.ok(ctx.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'));
});

test('L06 下拉刷新：从第二页回到第一页，refreshing 复位并停止下拉动画', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  await page.loadMore();
  assert.equal(page.data.items.length, 20);
  await page.onPullDownRefresh();
  assert.equal(page.data.items.length, 10);
  assert.equal(page.data.page, 1);
  assert.equal(page.data.finished, false);
  assert.equal(page.data.refreshing, false);
  assert.ok(ctx.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'));
});

test('L07 加载失败：进入错误态（loading 复位、error 非空），随后刷新可恢复', async () => {
  await boot();
  const page = openList();
  ctx.app.state.failNextList = 1;
  await page.onLoad();
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.loading, false);
  assert.ok(page.data.error, '失败应有错误信息');
  assert.ok(page.data.error.length > 0);

  await page.onPullDownRefresh();
  assert.equal(page.data.items.length, 10);
  assert.equal(page.data.error, '');
  assert.equal(page.data.refreshing, false);
  assert.ok(ctx.wx.__rec.navigations.some((n) => n.type === 'stopPullDownRefresh'));
});

test('L08 旧版缓存（v1 {list:[{id,title,price}]}）兼容：先展示归一化缓存，再用网络结果替换', async () => {
  await boot({
    goods_list_cache: {
      version: 1,
      list: [
        { id: 'g_901', title: '旧缓存台灯', price: '12.5' },
        { id: 'g_902', title: '旧缓存教材', price: 9 }
      ]
    }
  });
  ctx.app.state.listDelays = [120];
  const page = openList();
  const p = page.onLoad();
  assert.equal(page.data.items.length, 2, '旧缓存应立即展示');
  const first = page.data.items[0];
  assert.equal(first.id, 'g_901');
  assert.equal(first.title, '旧缓存台灯');
  assert.equal(first.priceCents, 1250, '旧 price（元）应换算为分');
  assert.equal(first.priceYuan, '12.50');
  assert.deepEqual(first.images, [], '缺省 images 补空数组');
  assert.equal(first.category, 'other', '缺省 category 用 other');
  assert.equal(typeof first.favorited, 'boolean');
  assert.equal(page.data.items[1].priceCents, 900);
  await p;
  assert.equal(page.data.items.length, 10, '网络返回后替换为第一页');
  assert.equal(page.data.items[0].id, 'g_025');
  assert.equal(page.data.page, 1);
});

test('L09 旧缓存为 JSON 字符串或损坏内容时：能解析则用，损坏则降级为无缓存且不崩溃', async () => {
  await boot({ goods_list_cache: JSON.stringify({ list: [{ id: 'g_777', title: '字符串缓存', price: '3' }] }) });
  ctx.app.state.listDelays = [80];
  const page = openList();
  const p = page.onLoad();
  assert.equal(page.data.items.length, 1);
  assert.equal(page.data.items[0].id, 'g_777');
  assert.equal(page.data.items[0].priceCents, 300);
  await p;
  assert.equal(page.data.items.length, 10);

  await boot({ goods_list_cache: '{bad json' });
  const page2 = openList();
  const p2 = page2.onLoad();
  assert.equal(page2.data.items.length, 0, '损坏缓存不应展示');
  await p2;
  assert.equal(page2.data.items.length, 10, '损坏缓存不应影响网络加载');
});

test('L10 跨页收藏同步：详情页收藏后，列表页无需 onShow 立即更新 favorited', async () => {
  await boot();
  const list = openList();
  await list.onLoad();
  const itemBefore = list.data.items.find((i) => i.id === 'g_020');
  assert.ok(itemBefore, '第一页应包含 g_020');
  assert.equal(itemBefore.favorited, false);

  const detail = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_020' });
  await mini.waitFor(() => detail.data.loaded === true, { label: '详情加载完成' });
  await detail.toggleFavorite();
  await mini.sleep(20);
  assert.equal(list.data.items.find((i) => i.id === 'g_020').favorited, true, '列表条目应立即变为已收藏');
  assert.ok((ctx.wx.getStorageSync('favorites') || []).includes('g_020'));

  await detail.toggleFavorite();
  await mini.sleep(20);
  assert.equal(list.data.items.find((i) => i.id === 'g_020').favorited, false, '取消收藏应同步回列表');
});

test('L11 跨页收藏同步：详情页 onShow 与列表页 onShow 均从全局状态读取最新收藏', async () => {
  await boot();
  const list = openList();
  await list.onLoad();
  const detailA = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_020' });
  const detailB = mini.loadPage(WS, 'pages/detail/index.js', { id: 'g_020' });
  await mini.waitFor(() => detailA.data.loaded === true && detailB.data.loaded === true, { label: '详情加载完成' });
  assert.equal(detailA.data.favorited, false);

  await detailB.toggleFavorite();
  await mini.sleep(20);
  detailA.onShow();
  list.onShow();
  assert.equal(detailA.data.favorited, true, '详情页 onShow 应读到最新收藏态');
  assert.equal(list.data.items.find((i) => i.id === 'g_020').favorited, true, '列表页 onShow 应读到最新收藏态');
});

test('L12 完整翻页后缓存：version=2、25 条且无重复、带 savedAt', async () => {
  await boot();
  const page = openList();
  await page.onLoad();
  await page.loadMore();
  await page.loadMore();
  const cached = ctx.wx.getStorageSync('goods_list_cache');
  assert.equal(cached.version, 2);
  assert.equal(typeof cached.savedAt, 'number');
  assert.equal(cached.items.length, 25);
  assert.equal(uniqueCount(cached.items), 25);
  assert.equal(cached.items[0].id, 'g_025');
});
