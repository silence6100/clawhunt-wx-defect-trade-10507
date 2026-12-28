'use strict';
// 消息页黑盒用例：未读与 TabBar 红点、全部已读、轮询生命周期（onShow/onHide/onUnload）、旧未读迁移。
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

function fakeTimers() {
  const origSet = global.setInterval;
  const origClear = global.clearInterval;
  const timers = [];
  let seq = 0;
  global.setInterval = (fn, ms) => {
    const t = { id: ++seq, fn: fn, ms: ms, active: true };
    timers.push(t);
    return t;
  };
  global.clearInterval = (t) => { if (t && typeof t === 'object') t.active = false; };
  return {
    timers: timers,
    active: () => timers.filter((t) => t.active),
    tick: () => timers.filter((t) => t.active).forEach((t) => t.fn()),
    restore: () => { global.setInterval = origSet; global.clearInterval = origClear; }
  };
}

function lastBadge() {
  const list = ctx.wx.__rec.tabBar.filter((b) => b.index === 1);
  return list.length ? list[list.length - 1] : null;
}

function unreadGets() {
  return ctx.wx.__rec.requests.filter((r) => r.method === 'GET' && r.path === '/api/messages/unread');
}

function openMessages() {
  return mini.loadPage(WS, 'pages/messages/index.js');
}

test('M01 消息页加载：4 条消息、3 条未读，TabBar 消息红点显示 3', async () => {
  await boot();
  const page = openMessages();
  await page.onLoad();
  assert.equal(page.data.error, '');
  assert.equal(page.data.messages.length, 4);
  assert.equal(page.data.unreadCount, 3);
  assert.equal(page.data.loading, false);
  const badge = lastBadge();
  assert.ok(badge, '应设置 TabBar 红点');
  assert.equal(badge.op, 'set');
  assert.equal(badge.text, '3');
});

test('M02 全部已读：消息全部 read=true、未读清零、移除红点并同步本地与服务端', async () => {
  await boot();
  const page = openMessages();
  await page.onLoad();
  await page.markAllRead();
  assert.ok(page.data.messages.every((m) => m.read === true));
  assert.equal(page.data.unreadCount, 0);
  assert.equal(ctx.wx.getStorageSync('unread_count'), 0);
  assert.equal(ctx.app.state.messages.filter((m) => !m.read).length, 0, '服务端未读应清零');
  const badge = lastBadge();
  assert.ok(badge, '应有红点操作记录');
  assert.equal(badge.op, 'remove', '未读为 0 应移除红点');
  assert.equal(badge.index, 1);
});

test('M03 轮询启动：onShow 只启动 1 个 15s 定时器，每次到点发 1 次未读请求', async (t) => {
  const fake = fakeTimers();
  t.after(() => fake.restore());
  await boot();
  const page = openMessages();
  await page.onLoad();
  page.onShow();
  assert.equal(fake.active().length, 1, 'onShow 应只有 1 个活动定时器');
  assert.equal(fake.active()[0].ms, 15000);

  const before = unreadGets().length;
  fake.tick();
  await mini.waitFor(() => unreadGets().length === before + 1, { label: '第一次轮询请求' });
  fake.tick();
  await mini.waitFor(() => unreadGets().length === before + 2, { label: '第二次轮询请求' });
});

test('M04 onHide 清理轮询：隐藏后无活动定时器，重复 onShow 也不会叠加定时器', async (t) => {
  const fake = fakeTimers();
  t.after(() => fake.restore());
  await boot();
  const page = openMessages();
  await page.onLoad();
  page.onShow();
  assert.equal(fake.active().length, 1);
  page.onHide();
  assert.equal(fake.active().length, 0, 'onHide 必须清理定时器');

  page.onShow();
  page.onShow();
  assert.equal(fake.active().length, 1, '重复 onShow 只能保留 1 个定时器');
  const before = unreadGets().length;
  fake.tick();
  await mini.waitFor(() => unreadGets().length === before + 1, { label: '隐藏后再显示应恢复轮询' });
  await mini.sleep(40);
  assert.equal(unreadGets().length, before + 1, '一次 tick 只能发 1 次请求');
});

test('M05 onUnload 清理轮询：页面卸载后无活动定时器', async (t) => {
  const fake = fakeTimers();
  t.after(() => fake.restore());
  await boot();
  const page = openMessages();
  await page.onLoad();
  page.onShow();
  page.onUnload();
  assert.equal(fake.active().length, 0, 'onUnload 必须清理定时器');
});

test('M06 轮询更新：服务端未读数变化后，tick 一次即更新页面未读数与红点', async (t) => {
  const fake = fakeTimers();
  t.after(() => fake.restore());
  await boot();
  const page = openMessages();
  await page.onLoad();
  assert.equal(page.data.unreadCount, 3);
  page.onShow();
  ctx.app.state.messages[3].read = false; // 服务端未读 3 -> 4
  fake.tick();
  await mini.waitFor(() => page.data.unreadCount === 4, { label: '轮询更新未读数' });
  const badge = lastBadge();
  assert.ok(badge && badge.op === 'set' && badge.text === '4', '红点应更新为 4');
});

test('M07 旧未读数兼容：只有 unread_msg 时先展示旧值并迁移为 unread_count，网络返回后再更新', async () => {
  await boot({ unread_msg: 4 });
  ctx.app.state.messagesDelays = [120];
  const page = openMessages();
  const p = page.onLoad();
  assert.equal(page.data.unreadCount, 4, '应先用旧字段 unread_msg 的值展示');
  const badge = lastBadge();
  assert.ok(badge && badge.op === 'set' && badge.text === '4', '旧未读数也应显示红点');
  assert.equal(ctx.wx.getStorageSync('unread_count'), 4, '应迁移写入 unread_count');
  await p;
  assert.equal(page.data.unreadCount, 3, '网络返回后以服务端为准');
  const badge2 = lastBadge();
  assert.ok(badge2 && badge2.op === 'set' && badge2.text === '3');
});

test('M08 轮询失败容错：一次未读请求失败不崩溃、定时器保持，下一次轮询恢复并更新红点', async (t) => {
  const fake = fakeTimers();
  t.after(() => fake.restore());
  await boot();
  const page = openMessages();
  await page.onLoad();
  page.onShow();
  ctx.app.state.failNextUnread = 1;
  fake.tick();
  await mini.waitFor(() => unreadGets().length === 1, { label: '失败的那次轮询请求' });
  await mini.sleep(60);
  assert.equal(fake.active().length, 1, '失败后定时器不得被清掉');
  assert.equal(page.data.unreadCount, 3, '失败不应改动未读数');

  ctx.app.state.messages[3].read = false; // 服务端未读 3 -> 4
  fake.tick();
  await mini.waitFor(() => page.data.unreadCount === 4, { label: '下一次轮询恢复' });
  const badge = lastBadge();
  assert.ok(badge && badge.op === 'set' && badge.text === '4');
});
