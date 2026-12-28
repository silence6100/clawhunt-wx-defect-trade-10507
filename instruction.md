# 修复校园二手小程序「交易全链路」的缺陷（专家档：8 处缺陷 + 3 项系统级要求）

## 背景

`/workspace` 是一个校园二手交易小程序工程（原生小程序写法，页面逻辑为标准 CommonJS 模块，Node 20 可运行）。工程包含：

- 商品列表页（分页 / 下拉刷新 / 本地缓存 / 收藏标记）
- 商品详情页（详情加载 / 收藏切换）
- 发布页与编辑页（表单 / 图片 / 提交）
- 消息页（消息列表 / 未读计数 / 轮询 / TabBar 红点）
- 登录页、统一请求封装、全局状态（收藏与未读）、列表缓存、金额与校验工具
- 本地 mock 后端 `mocks/server.js`（纯 Node 标准库，内存数据 + REST 接口；不依赖微信开发者工具、AppID 或外网）

近期收到一批用户反馈与线上问题单，覆盖金额、校验、图片、重复提交、加载态、回填、登录态失效、列表竞态、轮询泄漏、跨页状态、失败重试重复创建以及旧版本数据兼容。请定位并修复。

## 运行方式

```bash
# 1) 启动本地 mock 后端（默认 127.0.0.1:3000；也可由测试用随机端口启动）
node mocks/server.js

# 2) 页面是标准 CommonJS 模块，由 Page() 注册；在 Node 里注入 wx 桩即可加载并驱动：
#    - global.wx = { request / showToast / showModal / navigateTo / redirectTo / reLaunch /
#                    navigateBack / stopPullDownRefresh / chooseMedia / showLoading / hideLoading /
#                    getStorageSync / setStorageSync / removeStorageSync /
#                    setTabBarBadge / removeTabBarBadge ... }
#    - global.Page = (def) => { ... } 捕获页面定义
#    - require('./pages/list/index.js') 等
#    同一进程内模块只加载一次（全局状态在页面之间共享，与真实小程序一致）。
```

### mock 后端接口（`mocks/server.js`）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/goods?page=&pageSize=` | 否 | 列表，按 `createdAt` 倒序；返回 `{ code:0, data:{ items,total,page,pageSize } }`（25 件合成商品） |
| GET | `/api/goods/:id` | 否 | 详情；不存在时 404 `{ code:404, message:'商品不存在' }` |
| POST | `/api/goods` | 是 | 新建；请求体可带 `clientRequestId`，同一 `clientRequestId` 重复提交返回同一 `id`（`duplicated:true`） |
| PUT | `/api/goods/:id` | 是 | 更新 |
| POST | `/api/goods/:id/favorite` | 是 | 请求体 `{ on: true/false }`，返回 `{ favorited, favoriteCount }` |
| GET | `/api/favorites` | 是 | 服务端收藏 id 列表 |
| GET | `/api/messages` | 是 | `{ items, unread }`（4 条合成消息，初始 3 条未读） |
| GET | `/api/messages/unread` | 是 | `{ unread }`（轮询用） |
| POST | `/api/messages/read-all` | 是 | 全部标记已读，返回 `{ unread:0 }` |
| POST | `/api/auth/refresh` | 否 | 请求体 `{ refreshToken }`；成功返回 `{ token }`，失败返回 401 `{ code:401, message:'登录已失效' }` |
| POST | `/api/auth/login` | 否 | 返回 `{ token, refreshToken }` |

鉴权方式：请求头 `Authorization: Bearer <token>`。无效 token 返回 `401 { code:401, message:'登录已失效' }`。

后端**不做表单校验**（直接落库），因此所有输入校验必须在客户端完成；后端也不会替客户端防连点或去重（除非请求带了 `clientRequestId`）。

`mocks/server.js` 的 `createServer()` 返回 `state` 控制项（如 `failNextCreate`、`failNextCreateAfterSave`、`dropNextCreateAfterSave`、`failNextUpdate`、`failNextList`、`failNextUnread`、`failNextMessages`、`pageOverlap`、`listDelays`、`messagesDelays`、`refreshOk`、`refreshDelayMs`、`validTokens` 等），用于在自测里复现失败、延迟、响应丢失、分页重叠等场景，详见文件头注释。

## 本地缓存与全局状态键约定（对外契约）

| 键 | 结构 | 说明 |
| --- | --- | --- |
| `token` / `refreshToken` | 字符串 | 登录态；请求头 `Authorization: Bearer <token>`；刷新失败必须清理这两个键 |
| `favorites` | 收藏商品 id 数组（现行）/ 逗号分隔字符串（旧版，如 `"g_001,g_003"`） | 全局收藏集合；读到旧字符串时必须正确解析并迁移为数组写回 |
| `unread_count` | 数字 | 未读消息数；旧版仅存 `unread_msg`（数字），读到旧字段时迁移写入 `unread_count` |
| `goods_list_cache` | v2：`{ version:2, savedAt:<ms>, items:[...] }`；旧版 v1：`{ version:1, list:[{ id, title, price }] }`（`price` 为「元」，可能缺 `images/category/priceCents`） | 列表首屏先展示缓存；旧版缓存（含被 JSON 字符串化的形态）必须降级归一化读取，损坏内容视为无缓存且不得崩溃 |

## 页面数据字段约定（验收会读取这些字段）

- 列表页：`data.items`（每条含 `id,title,priceCents,priceYuan,images,category,favorited`）、`data.page`、`data.pageSize`、`data.total`、`data.finished`、`data.loading`、`data.refreshing`、`data.error`。
- 详情页：`data.goods`（含 `priceYuan` 两位小数字符串）、`data.favorited`、`data.loaded`、`data.loading`、`data.error`。
- 发布页 / 编辑页：`data.form`（`title,description,priceYuan,images,category`）、`data.submitting`；编辑页另有 `data.loaded`、`data.error`。
- 消息页：`data.messages`、`data.unreadCount`、`data.loading`、`data.error`。
- 交互约定：
  - 错误 / 校验失败 / 超限提示可用 `wx.showToast` 或 `wx.showModal`；成功提示文案须包含「成功」。
  - 发布 / 保存成功后调用 `wx.navigateBack()`。
  - 登录态失效后的引导跳转：`wx.reLaunch` / `wx.redirectTo` / `wx.navigateTo` 均可，目标 url 须包含 `/pages/login/index`。
  - 消息 TabBar 红点（TabBar 第 2 项，`index: 1`）：未读 > 0 时 `wx.setTabBarBadge({ index: 1, text: String(unread) })`（>99 可用 `'99+'`），未读为 0 时 `wx.removeTabBarBadge({ index: 1 })`。

## 需要修复的问题（8 处具体缺陷 + 3 项系统级要求，共 11 项）

### D1 金额换算浮点误差
发布/编辑页价格以「元」输入，接口以整数「分」提交。当前 `19.9` 提交后服务端收到 `1989`（偶发少 1 分）。所有合法金额（`0.1`、`0.07`、`1.1`、`1.15`、`19.9`、`19.99`、`100.01`、`1234.56`、`99999.99` 等）换算必须是精确整数分。

### D2 表单校验失效
- 标题只填空格可以发布；标题首尾空格未被忽略（`"  " + 40 个字` 被误判超长）。
- 描述 501 字仍可发布（上限 500 字，允许为空）。
- 价格 `0`、`-5`、`12.345`、`abc`、`100000`、`0.001`、空值等可发出请求（甚至提交 `priceCents: null` / `0`）。
- 期望：校验不通过不发出任何提交请求并提示；提交的 `title`、`description` 为去除首尾空白后的文本。

### D3 图片列表超限与重复
一次选择 12 张图片会全部进入 `form.images`；重复路径（同次或跨次）不会被去重。期望：最多 9 张，超出只保留先到的前 9 张并提示；重复路径只保留一次；已达 9 张再次选择直接提示、不新增；`removeImage`（`dataset.index`）保持可用。

### D4 连点重复提交
在发布按钮上同步连点 3 次会发出 3 次 `POST /api/goods`，产生多件商品；编辑页保存同理。期望：提交进行中再次触发 `submit` 必须被忽略（同步连点 3 次只产生 1 次请求）。

### D5 失败后按钮卡死
发布 / 保存请求失败（如 500 或网络中断）后 `data.submitting` 一直是 `true`，按钮保持 loading，无法重试。期望：无论成功失败，请求结束后 `data.submitting` 复位为 `false`；失败给出提示，之后可再次提交并成功。

### D6 编辑页回填丢字段
进入编辑页后只有标题与价格有值，描述、图片、分类为空；直接保存会把这三项清空提交。期望：`onLoad({ id })` 后 `data.form` 五个字段与详情一致（`priceYuan` 为两位小数字符串），`data.loaded === true`；未修改字段保存时原样提交。

### D7 登录态失效：请求悬挂且无全局登出引导
token 过期时，`utils/request.js` 会调用 `/api/auth/refresh` 单飞刷新：刷新成功路径工作正常（并发 401 只刷新一次、用新 token 重放排队请求）；但**刷新失败路径**下，排队中的请求永远不返回（页面 `submitting` / loading 永远不复位、无提示、不跳登录页、本地 token 不清理、刷新标志卡死导致后续请求也全部悬挂）。
期望（刷新失败时）：
- 所有等待中的请求都以失败收场（页面拿到错误、`submitting` 复位、给出错误提示）；
- 清理本地 `token` 与 `refreshToken`，提示登录失效（文案含「登录」或「失效」），并跳转登录页；
- 单飞标志复位：重新登录写入有效 token 后，再次操作必须成功；再次遇到失效也能正常失败而非悬挂。

### D8 列表加载竞态
- 同时触发两次触底（`onReachBottom` / `loadMore`）会发出两次同页请求并把同一页追加两次（条目与缓存出现重复）。
- 服务端分页返回与已加载条目重叠时（`state.pageOverlap > 0`）会产生重复条目。
- 下拉刷新与在途分页并存时：慢的分页响应回来后仍会追加/覆盖刷新结果（页码、条目错乱）。
- 期望：同一时刻只允许一个在途分页请求；追加时按 `id` 去重；刷新必须作废更早发出的分页请求（过期响应一律丢弃）；`refreshing` / `loading` 正确复位，`wx.stopPullDownRefresh()` 被调用；加载失败进入错误态（`error` 非空、`loading === false`），恢复成功后清空 `error`。

### S1 系统级要求·异常恢复与幂等
服务端已落库但响应丢失（返回 500 或连接中断）时，用户重试不得重复创建商品。期望：
- 发布请求体携带非空字符串 `clientRequestId`；同一份表单内容的重试必须复用同一个 `clientRequestId`（失败、网络中断后都不变），成功后清空；
- 修改表单内容（标题/描述/价格/分类/图片）后，幂等键更新为新值；
- 重试命中服务端幂等时按成功处理（提示成功、返回上一页、`submitting === false`）。

### S2 系统级要求·跨页状态一致（收藏 / 未读 / 生命周期）
- 详情页收藏/取消收藏后，必须同步：本页 `data.favorited`、本地 `favorites`（数组）、服务端（POST favorite）、以及**已经加载的列表页条目**（不依赖调用 `onShow` 即时更新）；详情页、列表页的 `onShow` 也要从全局状态读到最新值（多实例共存时互相一致）。
- 消息页加载后未读数与 TabBar 红点一致；`markAllRead` 后消息全部 `read === true`、未读数与 `unread_count` 为 0、红点移除、服务端未读清零；轮询到未读变化时页面未读数与红点同步更新。
- 轮询生命周期：`onShow` 恰好启动 1 个 `pollIntervalMs` 定时器，重复 `onShow` 不得叠加；`onHide` / `onUnload` 必须清理定时器与订阅（`onHide` 后无活动定时器）；再次 `onShow` 可恢复轮询；单次未读请求失败不得崩溃、不得清掉定时器，下一次轮询成功即恢复。
- 页面卸载 / 隐藏后不得继续持有订阅（订阅需可取消）。

### S3 系统级要求·旧数据兼容
- 列表首屏先展示本地缓存（同步完成，再发起网络请求）：读到 v1 `{ list:[{ id, title, price }] }` 缓存（对象或 JSON 字符串）时，必须归一化为 `{ id,title,description,priceCents,priceYuan,images,category,favorited,... }`（`price` 元→分、缺 `images` 补 `[]`、缺 `category` 用 `'other'`），网络返回后替换为第一页；缓存内容损坏（无法解析 / 无有效条目）时视为无缓存且不得崩溃。
- `favorites` 为逗号分隔字符串时：详情页正确显示已收藏、列表条目正确标记；并在初始化时迁移写回为数组。
- 仅有旧键 `unread_msg` 时：消息页先展示旧未读值并同步红点，迁移写入 `unread_count`；网络返回后以服务端为准。
- 列表缓存写入统一为 v2：`{ version:2, savedAt:<number>, items:[...] }`，条目与写入内容不得重复。

## 验收契约（摘要）

- **A 金额**：所有合法金额精确换算为整数分（0.01 元 = 1 分，99999.99 元 = 9999999 分）。
- **B 校验**：标题 trim 后 1–40 字；描述 trim 后 0–500 字；价格必填、最多两位小数的正数、范围 0.01–99999.99 元；不通过不发请求并提示；提交文本为 trim 后文本。
- **C 图片**：总数 ≤ 9，超限截断并提示，重复路径去重，满 9 提示，删除可用。
- **D 提交**：连点只发 1 次；成功/失败后 `submitting` 复位；成功提示含「成功」并 `navigateBack`；失败可重试。
- **E 回填**：编辑页五字段完整回填，未修改字段原样保存。
- **F 登录失效**：见 D7；刷新成功路径保持单飞（并发 401 仅一次 refresh）与重放成功。
- **G 列表**：分页去重、并发保护、刷新作废旧请求、缓存 v2 去重、错误态与恢复、旧缓存兼容。
- **H 跨页**：收藏 / 未读 / 红点 / 详情与列表同步；轮询生命周期清理。
- **I 幂等**：失败 / 断连重试复用 `clientRequestId`，服务端只保留一条。
- **J 旧数据**：v1 缓存、字符串收藏、`unread_msg` 全部兼容并迁移。
- **K 不回归**：详情缺 id / 404 错误态、发布页输入与分类绑定、列表到底不再请求、消息加载失败可重试。

## 约束

- 只修改 `/workspace` 下的生产代码（`pages/`、`utils/`、`services/`、`config.js` 如需）；不要依赖或修改 mock 服务来「绕过」缺陷——评测侧使用独立副本的 mock 服务与运行时桩，只观察页面 `data`、`wx.*` 调用序列、本地缓存与 mock 服务的真实请求 / 数据。
- 不得引入第三方 npm 依赖；仅用 Node 内置能力与现有工程结构。
- 不得写死测试数据或针对特定商品 id / 文案做特判；同一套实现需要能通过另一套独立编写的等价实现（`alternate/`）。
- 代码需保持可读：关键修复点附简短注释说明根因。

## 完成标准

评测入口为 `tests/test.sh`（容器内 `bash /tests/test.sh`，结果写 `/logs/verifier/reward.txt`；本地运行见 README）。修复后全部通过（reward=1）；空提交（原始缺陷工程）失败；任意单点回退的变异版本失败；独立编写的第二实现同样全部通过。
