// 小程序页面运行时的最小复刻：Page() 注册、setData（支持路径写法）、wx.* 桩。
// 仅用 Node 内置模块；wx.request 真实打到本地 mock 服务（127.0.0.1 随机端口）。
// 与真实运行时一致：同一进程内模块只加载一次（跨页共享 store 单例），
// 测试用 setup() 在每个用例开始时清空工作区模块缓存与本地缓存。
'use strict';
const path = require('path');
const http = require('http');

function deepClone(v) {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

function setByPath(target, keyPath, value) {
  // 支持 'form.title' 与 'items[1].read' 两种路径写法
  const parts = String(keyPath).replace(/\[(\d+)\]/g, '.$1').split('.').filter((s) => s !== '');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] === undefined || cur[p] === null || typeof cur[p] !== 'object') {
      cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    }
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function makeWx(port) {
  const rec = {
    requests: [],
    toasts: [],
    modals: [],
    navigations: [],
    storageOps: [],
    chooseCalls: 0,
    tabBar: []
  };
  const chooseQueue = [];
  const storage = {};

  const wx = {
    __rec: rec,
    __chooseQueue: chooseQueue,
    __onChooseMedia: null,
    __modalConfirm: true,
    __seed(obj) {
      // 预置本地缓存（不经过 setStorageSync，避免污染 storageOps 记录）
      for (const k of Object.keys(obj || {})) storage[k] = deepClone(obj[k]);
    },
    __reset() {
      rec.requests.length = 0;
      rec.toasts.length = 0;
      rec.modals.length = 0;
      rec.navigations.length = 0;
      rec.storageOps.length = 0;
      rec.chooseCalls = 0;
      rec.tabBar.length = 0;
      chooseQueue.length = 0;
      wx.__onChooseMedia = null;
      wx.__modalConfirm = true;
      for (const k of Object.keys(storage)) delete storage[k];
    },
    request(opts) {
      const method = (opts.method || 'GET').toUpperCase();
      let u;
      try { u = new URL(opts.url); } catch (e) { u = new URL('http://127.0.0.1' + opts.url); }
      const bodyText = (method === 'GET' || method === 'HEAD' || opts.data === undefined) ? null : JSON.stringify(opts.data);
      rec.requests.push({ method, path: u.pathname + u.search, body: opts.data === undefined ? undefined : deepClone(opts.data), header: deepClone(opts.header || {}) });
      const headers = Object.assign({ 'content-type': 'application/json' }, opts.header || {});
      headers['content-length'] = bodyText ? Buffer.byteLength(bodyText) : 0;

      let settled = false;
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: u.pathname + u.search,
          method,
          headers,
          agent: false
        },
        (res) => {
          let raw = '';
          res.on('data', (c) => { raw += c; });
          res.on('end', () => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            let parsed = raw;
            try { parsed = JSON.parse(raw); } catch (e) { /* keep raw */ }
            if (opts.success) opts.success({ statusCode: res.statusCode, data: parsed, header: res.headers });
          });
        }
      );
      const timer = opts.timeout ? setTimeout(() => {
        if (settled) return;
        settled = true;
        try { req.destroy(); } catch (e) { /* ignore */ }
        if (opts.fail) opts.fail({ errMsg: 'request:fail timeout' });
      }, opts.timeout) : null;
      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (opts.fail) opts.fail(err);
      });
      if (bodyText) req.write(bodyText);
      req.end();
      return { abort() { try { req.destroy(); } catch (e) { /* ignore */ } } };
    },
    showToast(opts) { rec.toasts.push({ title: (opts || {}).title, icon: (opts || {}).icon }); },
    hideToast() {},
    showLoading() {},
    hideLoading() {},
    navigateTo(o) { rec.navigations.push({ type: 'navigateTo', url: o && o.url }); },
    redirectTo(o) { rec.navigations.push({ type: 'redirectTo', url: o && o.url }); },
    reLaunch(o) { rec.navigations.push({ type: 'reLaunch', url: o && o.url }); },
    navigateBack(o) { rec.navigations.push({ type: 'navigateBack', delta: (o && o.delta) || 1 }); },
    stopPullDownRefresh() { rec.navigations.push({ type: 'stopPullDownRefresh' }); },
    setNavigationBarTitle() {},
    setTabBarBadge(o) { rec.tabBar.push({ op: 'set', index: o && o.index, text: o && o.text }); },
    removeTabBarBadge(o) { rec.tabBar.push({ op: 'remove', index: o && o.index }); },
    chooseMedia(opts) {
      rec.chooseCalls += 1;
      let res;
      if (wx.__onChooseMedia) res = wx.__onChooseMedia(opts);
      else res = chooseQueue.shift();
      if (res && res.__fail) { if (opts && opts.fail) opts.fail(res); return; }
      if (opts && opts.success) opts.success(res || { tempFiles: [], errMsg: 'chooseMedia:ok' });
    },
    getStorageSync(k) {
      rec.storageOps.push({ op: 'get', key: k });
      return storage[k] === undefined ? undefined : deepClone(storage[k]);
    },
    setStorageSync(k, v) { rec.storageOps.push({ op: 'set', key: k }); storage[k] = deepClone(v); },
    removeStorageSync(k) { rec.storageOps.push({ op: 'remove', key: k }); delete storage[k]; },
    showModal(o) {
      rec.modals.push({ title: (o || {}).title, content: (o || {}).content });
      if (o && o.success) o.success({ confirm: wx.__modalConfirm !== false, cancel: wx.__modalConfirm === false });
    }
  };
  return wx;
}

function resolveWorkspace() {
  if (process.env.WORKSPACE) return process.env.WORKSPACE;
  const fs = require('fs');
  const local = path.resolve(__dirname, '..', '..', 'environment', 'workspace');
  if (fs.existsSync(local)) return local;
  return '/workspace';
}

function clearModules(workspace) {
  const root = path.resolve(workspace);
  for (const k of Object.keys(require.cache)) {
    if (k.startsWith(root)) delete require.cache[k];
  }
}

// 加载页面模块并实例化：返回 { data, ...methods }。global.wx 必须已就绪。
function loadPage(workspace, rel, query) {
  const abs = path.join(workspace, rel);
  try { delete require.cache[require.resolve(abs)]; } catch (e) { /* ignore */ }
  let def = null;
  const prevPage = global.Page;
  const prevApp = global.App;
  global.Page = (d) => { def = d; };
  global.App = (d) => { if (d && typeof d.onLaunch === 'function') d.onLaunch(); };
  try {
    require(abs);
  } finally {
    global.Page = prevPage;
    global.App = prevApp;
  }
  if (!def) throw new Error('Page() was not called by ' + rel);
  const inst = { data: deepClone(def.data || {}), __def: def };
  for (const k of Object.keys(def)) {
    if (k === 'data') continue;
    inst[k] = typeof def[k] === 'function' ? def[k].bind(inst) : deepClone(def[k]);
  }
  inst.setData = function setData(patch) {
    for (const key of Object.keys(patch || {})) setByPath(inst.data, key, deepClone(patch[key]));
  };
  if (query !== undefined && typeof inst.onLoad === 'function') {
    const r = inst.onLoad(query);
    inst.__onLoadResult = r;
  }
  return inst;
}

// 事件对象构造
function inputEvent(field, value) {
  return { currentTarget: { dataset: { field } }, detail: { value } };
}
function datasetEvent(dataset) {
  return { currentTarget: { dataset: dataset || {} }, detail: {} };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(predicate, opts) {
  const timeout = (opts && opts.timeout) || 3000;
  const step = (opts && opts.step) || 5;
  const label = (opts && opts.label) || 'condition';
  const deadline = Date.now() + timeout;
  for (;;) {
    let ok = false;
    try { ok = !!predicate(); } catch (e) { ok = false; }
    if (ok) return true;
    if (Date.now() > deadline) throw new Error('waitFor timeout: ' + label);
    await sleep(step);
  }
}

// 每个用例开始：新 mock 服务 + 新 wx 桩 + 清空工作区模块缓存 + 预置本地缓存。
async function setup(opts) {
  const { createServer } = require('./mock_server.js');
  const app = createServer();
  const port = await app.start(0);
  const wx = makeWx(port);
  global.wx = wx;
  clearModules(resolveWorkspace());
  if (opts && opts.seed) wx.__seed(opts.seed);
  return { app, port, wx, close: () => app.close() };
}

// 兼容旧写法
async function createEnv() {
  const { createServer } = require('./mock_server.js');
  const app = createServer();
  const port = await app.start(0);
  const wx = makeWx(port);
  global.wx = wx;
  return { app, port, wx };
}

module.exports = {
  deepClone,
  setByPath,
  makeWx,
  loadPage,
  inputEvent,
  datasetEvent,
  sleep,
  waitFor,
  createEnv,
  setup,
  clearModules,
  resolveWorkspace
};
