// 本地 mock 后端（评测/联调共用）：内存数据 + REST 接口，零第三方依赖。
//
// 公开接口：
//   GET  /api/health
//   GET  /api/goods?page=&pageSize=        -> { code:0, data:{ items,total,page,pageSize } }
//   GET  /api/goods/:id                    -> { code:0, data:goods }；不存在 404
// 需要登录（Authorization: Bearer <token>）的接口，token 失效返回 401 { code:401, message:'登录已失效' }：
//   POST /api/goods                        -> { code:0, data:{ id, duplicated? } }
//        请求体可带 clientRequestId；同一 clientRequestId 重复提交返回同一 id（幂等）
//   PUT  /api/goods/:id                    -> { code:0, data:{ id } }
//   POST /api/goods/:id/favorite { on }    -> { code:0, data:{ favorited, favoriteCount } }
//   GET  /api/favorites                    -> { code:0, data:{ ids } }
//   GET  /api/messages                     -> { code:0, data:{ items, unread } }
//   GET  /api/messages/unread              -> { code:0, data:{ unread } }
//   POST /api/messages/read-all            -> { code:0, data:{ unread:0 } }
// 认证：
//   POST /api/auth/refresh { refreshToken } -> { code:0, data:{ token } } 或 401
//   POST /api/auth/login                    -> { code:0, data:{ token, refreshToken } }
//
// 测试控制项（直接改 createServer() 返回的 state，仅测试/自测使用）：
//   state.validTokens            有效 token 集合（默认含 tk_valid）
//   state.refreshOk              刷新 token 是否成功（默认 true，且只认 refreshToken === 'rt_valid'）
//   state.refreshDelayMs         刷新接口延迟毫秒（拉长可稳定复现并发 401）
//   state.failNextCreate         N 次 POST /api/goods 返回 500 且不落库
//   state.failNextCreateAfterSave N 次 POST /api/goods 先落库再返回 500
//   state.dropNextCreateAfterSave N 次 POST /api/goods 先落库再直接断开连接（模拟响应丢失）
//   state.failNextUpdate         N 次 PUT /api/goods/:id 返回 500
//   state.failNextList           N 次 GET /api/goods 返回 500
//   state.pageOverlap            分页重叠条数（>0 时第 N 页起点前移，用于验证去重）
//   state.listDelays/detailDelays/messagesDelays/unreadDelays/favoriteDelays/refreshDelays
//                                 FIFO 延迟队列（毫秒），按请求到达顺序消费
//   state.failNextUnread         N 次 GET /api/messages/unread 返回 500
//   state.failNextMessages       N 次 GET /api/messages 返回 500
//   state.favorites              服务端收藏集合（Set<goodsId>）
//   state.idem                   clientRequestId -> goodsId 映射（Map）
'use strict';
const http = require('http');

const CATS = ['book', 'digital', 'sport', 'life'];
const TITLES = [
  '高等数学 同济第七版 上册', '线性代数 工程数学', '概率论与数理统计', '离散数学及其应用',
  '数据结构 C语言版', '算法导论 第三版', '计算机网络 自顶向下', '操作系统 概念与实现',
  '蓝牙耳机 半入耳式', '降噪耳机 头戴式', '机械键盘 87 键', '罗技无线鼠标 M590',
  '二手显示器 24 寸', '充电宝 20000mAh', '智能手表 运动款', '平板电脑 10.5 寸',
  '公路自行车 铝合金车架', '羽毛球拍 碳素一副', '篮球 标准 7 号', '跑步鞋 缓震款',
  '台灯 护眼可调光', '电风扇 落地静音', '小电饭煲 2L', '收纳箱 折叠布艺', '行李箱 20 寸登机箱'
];

function seedGoods() {
  const items = [];
  for (let i = 1; i <= 25; i++) {
    items.push({
      id: 'g_' + String(i).padStart(3, '0'),
      title: TITLES[i - 1],
      description: '九成新二手闲置：' + TITLES[i - 1] + '，功能正常，凭学生证当面交易。编号 ' + i,
      priceCents: 1200 + i * 371,
      images: ['https://cdn.local/goods/' + i + '-1.jpg'],
      category: CATS[i % CATS.length],
      createdAt: 1766900000000 + i * 60000
    });
  }
  return items;
}

function seedMessages() {
  return [
    { id: 'm_1', type: 'trade', title: '买家已下单', content: '买家拍下了「蓝牙耳机 半入耳式」，请尽快确认交易方式。', read: false, createdAt: 1766900100000 },
    { id: 'm_2', type: 'chat', title: '卖家回复了你', content: '「还有货吗？」——「有的，今晚可当面看货。」', read: false, createdAt: 1766900200000 },
    { id: 'm_3', type: 'system', title: '交易提醒', content: '线下交易请选择公共场所，确认商品后再付款。', read: false, createdAt: 1766900300000 },
    { id: 'm_4', type: 'system', title: '平台公告', content: '校园二手交易区已上线',
      read: true, createdAt: 1766900400000 }
  ];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createServer() {
  const state = {
    goods: seedGoods(),
    nextGoodsId: 100,
    messages: seedMessages(),
    favorites: new Set(),
    validTokens: new Set(['tk_valid']),
    refreshOk: true,
    refreshDelayMs: 0,
    refreshSeq: 0,
    idem: new Map(),
    created: [],
    updated: [],
    failNextCreate: 0,
    failNextCreateAfterSave: 0,
    dropNextCreateAfterSave: 0,
    failNextUpdate: 0,
    failNextList: 0,
    failNextUnread: 0,
    failNextMessages: 0,
    pageOverlap: 0,
    listDelays: [],
    detailDelays: [],
    messagesDelays: [],
    unreadDelays: [],
    favoriteDelays: [],
    refreshDelays: []
  };

  function send(res, status, body) {
    if (res.writableEnded || res.destroyed) return;
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({ __invalid: true, raw }); }
      });
    });
  }

  function tokenOf(req) {
    const h = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(h);
    return m ? m[1].trim() : '';
  }

  function authed(req) {
    return state.validTokens.has(tokenOf(req));
  }

  function takeDelay(arr) {
    if (!arr || !arr.length) return 0;
    const ms = Number(arr.shift()) || 0;
    return ms > 0 ? ms : 0;
  }

  function unreadCount() {
    return state.messages.filter((m) => !m.read).length;
  }

  function deny(res) {
    return send(res, 401, { code: 401, message: '登录已失效' });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    const method = req.method.toUpperCase();

    if (method === 'GET' && path === '/api/health') return send(res, 200, { code: 0, data: { ok: true } });

    // ---------- goods 公开读 ----------
    if (method === 'GET' && path === '/api/goods') {
      const d = takeDelay(state.listDelays);
      if (d) await sleep(d);
      if (state.failNextList > 0) {
        state.failNextList -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
      const pageSize = Math.max(1, Math.min(50, parseInt(url.searchParams.get('pageSize') || '10', 10) || 10));
      const all = state.goods.slice().sort((a, b) => b.createdAt - a.createdAt);
      const start = Math.max(0, (page - 1) * pageSize - state.pageOverlap);
      return send(res, 200, { code: 0, data: { items: all.slice(start, start + pageSize), total: all.length, page, pageSize } });
    }

    let m = path.match(/^\/api\/goods\/([^/]+)$/);
    if (m && method === 'GET') {
      const d = takeDelay(state.detailDelays);
      if (d) await sleep(d);
      const g = state.goods.find((x) => x.id === decodeURIComponent(m[1]));
      if (!g) return send(res, 404, { code: 404, message: '商品不存在' });
      return send(res, 200, { code: 0, data: g });
    }

    // ---------- goods 写 ----------
    if (method === 'POST' && path === '/api/goods') {
      const body = await readBody(req);
      state.created.push(body);
      if (!authed(req)) return deny(res);
      if (state.failNextCreate > 0) {
        state.failNextCreate -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      if (body && typeof body.clientRequestId === 'string' && state.idem.has(body.clientRequestId)) {
        return send(res, 200, { code: 0, data: { id: state.idem.get(body.clientRequestId), duplicated: true } });
      }
      const id = 'g_' + (state.nextGoodsId++);
      const g = Object.assign({}, body, { id: id, createdAt: Date.now() });
      state.goods.push(g);
      if (body && typeof body.clientRequestId === 'string' && body.clientRequestId) state.idem.set(body.clientRequestId, id);
      if (state.failNextCreateAfterSave > 0) {
        state.failNextCreateAfterSave -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      if (state.dropNextCreateAfterSave > 0) {
        state.dropNextCreateAfterSave -= 1;
        try { req.socket.destroy(); } catch (e) { /* ignore */ }
        return;
      }
      return send(res, 200, { code: 0, data: { id: id } });
    }

    m = path.match(/^\/api\/goods\/([^/]+)\/favorite$/);
    if (m && method === 'POST') {
      const body = await readBody(req);
      const d = takeDelay(state.favoriteDelays);
      if (d) await sleep(d);
      if (!authed(req)) return deny(res);
      const id = decodeURIComponent(m[1]);
      if (!state.goods.some((x) => x.id === id)) return send(res, 404, { code: 404, message: '商品不存在' });
      const on = !!(body && body.on);
      if (on) state.favorites.add(id); else state.favorites.delete(id);
      return send(res, 200, { code: 0, data: { favorited: on, favoriteCount: state.favorites.size } });
    }

    if (method === 'GET' && path === '/api/favorites') {
      if (!authed(req)) return deny(res);
      return send(res, 200, { code: 0, data: { ids: Array.from(state.favorites) } });
    }

    m = path.match(/^\/api\/goods\/([^/]+)$/);
    if (m && method === 'PUT') {
      const body = await readBody(req);
      const id = decodeURIComponent(m[1]);
      state.updated.push({ id: id, body: body });
      if (!authed(req)) return deny(res);
      if (state.failNextUpdate > 0) {
        state.failNextUpdate -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      const idx = state.goods.findIndex((x) => x.id === id);
      if (idx < 0) return send(res, 404, { code: 404, message: '商品不存在' });
      state.goods[idx] = Object.assign({}, state.goods[idx], body, { id: id });
      return send(res, 200, { code: 0, data: { id: id } });
    }

    // ---------- 认证 ----------
    if (method === 'POST' && path === '/api/auth/refresh') {
      const body = await readBody(req);
      const d = state.refreshDelayMs + takeDelay(state.refreshDelays);
      if (d) await sleep(d);
      if (state.refreshOk && body && body.refreshToken === 'rt_valid') {
        state.refreshSeq += 1;
        const token = 'tk_refreshed_' + state.refreshSeq;
        state.validTokens.add(token);
        return send(res, 200, { code: 0, data: { token: token } });
      }
      return send(res, 401, { code: 401, message: '登录已失效' });
    }

    if (method === 'POST' && path === '/api/auth/login') {
      return send(res, 200, { code: 0, data: { token: 'tk_valid', refreshToken: 'rt_valid' } });
    }

    // ---------- 消息 ----------
    if (method === 'GET' && path === '/api/messages') {
      const d = takeDelay(state.messagesDelays);
      if (d) await sleep(d);
      if (!authed(req)) return deny(res);
      if (state.failNextMessages > 0) {
        state.failNextMessages -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      return send(res, 200, { code: 0, data: { items: state.messages, unread: unreadCount() } });
    }

    if (method === 'GET' && path === '/api/messages/unread') {
      const d = takeDelay(state.unreadDelays);
      if (d) await sleep(d);
      if (!authed(req)) return deny(res);
      if (state.failNextUnread > 0) {
        state.failNextUnread -= 1;
        return send(res, 500, { code: 500, message: '服务繁忙，请稍后再试' });
      }
      return send(res, 200, { code: 0, data: { unread: unreadCount() } });
    }

    if (method === 'POST' && path === '/api/messages/read-all') {
      if (!authed(req)) return deny(res);
      state.messages.forEach((x) => { x.read = true; });
      return send(res, 200, { code: 0, data: { unread: 0 } });
    }

    return send(res, 404, { code: 404, message: 'not found' });
  });

  return {
    server: server,
    state: state,
    start(port) {
      return new Promise((resolve) => server.listen(port || 0, '127.0.0.1', () => resolve(server.address().port)));
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
    reset() {
      state.goods = seedGoods();
      state.nextGoodsId = 100;
      state.messages = seedMessages();
      state.favorites = new Set();
      state.validTokens = new Set(['tk_valid']);
      state.refreshOk = true;
      state.refreshDelayMs = 0;
      state.refreshSeq = 0;
      state.idem = new Map();
      state.created = [];
      state.updated = [];
      state.failNextCreate = 0;
      state.failNextCreateAfterSave = 0;
      state.dropNextCreateAfterSave = 0;
      state.failNextUpdate = 0;
      state.failNextList = 0;
      state.failNextUnread = 0;
      state.failNextMessages = 0;
      state.pageOverlap = 0;
      state.listDelays = [];
      state.detailDelays = [];
      state.messagesDelays = [];
      state.unreadDelays = [];
      state.favoriteDelays = [];
      state.refreshDelays = [];
    }
  };
}

module.exports = { createServer, seedGoods, seedMessages };

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createServer();
  app.start(port).then((p) => {
    console.log('mock server listening on http://127.0.0.1:' + p);
  });
}
