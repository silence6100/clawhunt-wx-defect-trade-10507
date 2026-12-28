# 校园二手交易小程序（初始工程）

原生小程序写法，页面逻辑为标准 CommonJS 模块，可在 Node 20+ 直接加载与自测；内置本地 mock 后端（纯 Node 标准库），不依赖微信开发者工具、AppID 或外网。

## 目录

```
app.js / app.json / config.js / package.json
mocks/server.js            本地 mock 后端（内存数据 + REST + 测试控制项，详见文件头注释）
services/goods.js          商品接口封装（列表/详情/新建/更新）
utils/format.js            金额换算：元 <-> 分
utils/validators.js        发布/编辑表单校验
utils/request.js           统一请求封装：注入 token、解包 { code, data }、401 单飞刷新
utils/cache.js             列表本地缓存（键 goods_list_cache）
utils/store.js             全局状态：收藏集合 + 未读消息数 + TabBar 红点
pages/list/                商品列表（分页 / 下拉刷新 / 缓存展示 / 收藏标记）
pages/detail/              商品详情（详情加载 / 收藏切换）
pages/publish/             发布商品（表单 / 图片 / 提交）
pages/edit/                编辑商品（回填 / 保存）
pages/messages/            消息（列表 / 未读 / 轮询 / 全部已读）
pages/login/               登录
```

## 本地运行

```bash
node mocks/server.js        # 启动 mock 后端，默认 http://127.0.0.1:3000
node -e "const c=require('./config.js');console.log(c)"   # 查看运行配置
```

在 Node 中加载页面自测的最小示例：

```js
const path = require('path');
const http = require('http');
const { createServer } = require('./mocks/server.js');

(async () => {
  const app = createServer();
  const port = await app.start(0);
  const storage = {};
  global.wx = {
    request(o) {
      const u = new URL(o.url);
      const body = o.data === undefined ? null : JSON.stringify(o.data);
      const req = http.request({ host: '127.0.0.1', port, path: u.pathname + u.search, method: o.method || 'GET',
        headers: Object.assign({ 'content-type': 'application/json' }, o.header || {}) }, (res) => {
        let raw = ''; res.on('data', (c) => { raw += c; });
        res.on('end', () => o.success && o.success({ statusCode: res.statusCode, data: JSON.parse(raw) }));
      });
      req.on('error', (e) => o.fail && o.fail(e));
      if (body) req.write(body);
      req.end();
    },
    showToast(o) { console.log('[toast]', o && o.title); },
    showModal(o) { o && o.success && o.success({ confirm: true }); },
    navigateTo() {}, redirectTo() {}, reLaunch() {}, navigateBack() {}, stopPullDownRefresh() {},
    setTabBarBadge(o) { console.log('[badge]', o && o.text); }, removeTabBarBadge() {},
    chooseMedia(o) { o && o.success && o.success({ tempFiles: [] }); },
    getStorageSync(k) { return storage[k]; }, setStorageSync(k, v) { storage[k] = v; }, removeStorageSync(k) { delete storage[k]; }
  };
  global.Page = (def) => { global.__page = def; console.log('page registered, data keys:', Object.keys(def.data || {})); };
  require(path.resolve('./pages/list/index.js'));
  // 用 global.__page 组装实例（补 setData）后即可调用 onLoad / onReachBottom / onPullDownRefresh
  await app.close();
})();
```

## mock 后端要点

- 公开读：`GET /api/goods?page=&pageSize=`、`GET /api/goods/:id`；其余写接口与消息接口需要 `Authorization: Bearer <token>`（默认有效 token：`tk_valid`；`POST /api/auth/refresh` 只认 `refreshToken: 'rt_valid'`，成功返回 `tk_refreshed_N`）。
- 写接口：
  - `POST /api/goods`：带 `clientRequestId` 时同一键幂等（返回同一 `id` 且 `duplicated: true`）；不带则每次都新建。
  - `PUT /api/goods/:id`、`POST /api/goods/:id/favorite`、`POST /api/messages/read-all`。
- 测试控制项（`createServer()` 返回的 `state`）：`failNextCreate`（500 不落库）、`failNextCreateAfterSave`（先落库再 500）、`dropNextCreateAfterSave`（先落库再断开连接）、`failNextUpdate`、`failNextList`、`failNextUnread`、`failNextMessages`、`pageOverlap`、`listDelays/detailDelays/messagesDelays/unreadDelays/favoriteDelays/refreshDelays`（FIFO 延迟毫秒）、`refreshOk`、`refreshDelayMs`、`validTokens`、`favorites`、`messages`、`goods`、`created`、`updated`。
- 数据：25 件合成商品（`g_001`–`g_025`，按 `createdAt` 倒序分页，`pageSize=10` → 3 页）、4 条合成消息（初始 3 条未读）。

## 已知待修复问题

见题面 `instruction.md`：8 处具体缺陷（D1–D8）+ 3 项系统级要求（S1–S3）。本工程中的 `TODO` 注释标出了部分缺陷位置，但并非全部——请以用户反馈现象与验收契约为准，自行定位根因。
