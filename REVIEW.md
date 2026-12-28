# REVIEW — verifier 独立复核清单（wx-defect-trade · 专家档）

本清单用于复核「验收标准 → 用例 → 反例/变异 → 第二实现」的闭环。所有结论均可由 `selftest/mutation.py` 复跑验证（`ALL_OK=True`，56 条用例，21 项变异，2 个正确实现）。

## 1. 验收标准 → 用例映射

| 验收标准（instruction） | 对应缺陷 | 用例（文件:编号） | 回退变异 |
| --- | --- | --- | --- |
| A 金额换算精确整数分 | D1 | publish:P01、P02、P15；edit:E03；edit 失败用例亦含金额 | M01 → E06 等 2 条失败 |
| B 表单校验（trim、长度、价格格式与范围、不通过不发请求） | D2 | publish:P03、P04、P05、P06、P07；edit:E04 | M02→E04；M03→P05；M04→E04 |
| C 图片 ≤9、截断提示、去重、满额提示、删除 | D3 | publish:P08、P09、P10 | M05→P09；M06→P08 |
| D 连点 1 次请求、失败/成功后 submitting 复位、成功提示与返回 | D4/D5 | publish:P11、P12；edit:E05、E06 | M07→P11；M10→E05；M08→P11；M11→E03 |
| E 编辑回填五字段、未修改字段原样保存 | D6 | edit:E01、E02 | M09→E01、E02 |
| F 登录失效收尾与恢复；刷新成功单飞与重放 | D7 | favorites-auth:F04、F06、F07、F08、F09 | M12→F04 等 4 条 |
| G 列表分页去重、并发保护、刷新作废旧请求、错误恢复、缓存 v2 | D8/S3 | list:L01–L07、L12 | M13→L02；M14→L04；M15→L05 |
| H 跨页收藏同步、未读与红点、轮询生命周期 | S2 | list:L10、L11；favorites-auth:F02、F03；messages:M01、M02、M04、M05、M06、M08 | M17→F02 等 5 条；M18→M04 |
| I 失败/断连重试复用 clientRequestId，不重复创建 | S1 | publish:P13、P14 | M16→P13、P14 |
| J 旧缓存 v1、字符串收藏、unread_msg 兼容与迁移 | S3 | list:L08、L09；favorites-auth:F05；messages:M07 | M19→L08；M20→F05；M21→M07 |
| K 不回归（错误态、输入绑定、到底不再请求、消息失败重试） | — | regression:R01–R05；list:L02 后半 | 回归用例在空提交下全部通过（15 条通过项主要为回归与基础加载） |

> 说明：`favorites-auth` 文件覆盖「详情收藏 + 登录态」两块，其中 F04/F06/F07/F09 用 `waitFor` 断言「必须收尾/跳转/清理」——缺陷实现下请求悬挂，用例以超时失败而非挂死进程。

## 2. 黑盒性与反规避

1. **不读内部实现**：用例不 `require` `utils/*`、`services/*`，只 `loadPage` 页面并观察 `data`、`wx.__rec`（requests/toasts/modals/navigations/tabBar/storageOps）、真实 `wx.getStorageSync` 结果、`app.state`（服务端收到的请求体、落库商品、updated、favorites、messages）。第二实现换了事件名、错误文案、登录跳转 API、金额算法、去重数据结构，56/56 通过。
2. **独立 mock 与桩**：`tests/harness/mock_server.js` 是 `environment/workspace/mocks/server.js` 的独立副本；提交修改工作区 mock 不影响评测。`mini.js` 的 `wx.request` 真实发起 HTTP 并转发 `header`，页面无法伪造「已发请求 / 已带 token」。
3. **请求级断言**：连点（POST/PUT 次数）、幂等（`created` 记录请求体、`clientRequestId` 相等、`state.goods.length` 仍为 26）、401（`/api/auth/refresh` 仅 1 次、token 被清理、跳转登录页）、令牌（刷新后 `tk_refreshed_*` 且在重放中生效）均落在真实 HTTP 层。
4. **时序确定性**：竞态用例通过 `state.listDelays=[180,0]`、`state.pageOverlap=2`、`state.refreshDelayMs=40`、`state.failNextCreateAfterSave/dropNextCreateAfterSave` 构造，不依赖随机延迟；消息轮询用可控假定时器（替换 `setInterval/clearInterval`）驱动 tick，断言「活动定时器数量」与「tick 触发的请求数」。
5. **写死数据不可行**：列表 25 条、详情价格、分页重叠、消息未读均在 mock 服务端动态计算；用例跨页组合（详情收藏 → 列表事件更新；消息全部已读 → 红点移除 + 服务端未读清零）要求真实状态流转。
6. **空提交与变异**：空提交 41/56 失败（reward=0）；21 个单点回退变异全部 reward=0，每个缺陷至少 1 个变异、每个变异至少 1 条用例失败（见 SELFTEST.md 第 2 节）。

## 3. 边界与反例覆盖

- 金额：`0.1 / 0.07 / 1.15 / 19.9 / 19.99 / 100.01 / 1234.56 / 99999.99`（浮点误差高发值）与边界 `0.01 → 1`、`99999.99 → 9999999`。
- 校验：空白标题（含 `\t`）、41 字与 40 字带首尾空格、501 字与 500 字带首尾空格、7 种非法价格（`0/-5/12.345/abc/100000/0.001/空`）。
- 图片：一次 12 张、满额再选、同次/跨次重复、删除中间项。
- 登录失效：无 token 无 refreshToken（F04）；过期 token + 错误 refreshToken（F06/F07/F09）；并发 401 成功单飞（F08）与失败队列全部收尾（F09）；刷新失败后再次遇到失效能再次失败且在重新登录后恢复。
- 列表：并发触底、重叠页、刷新 vs 慢分页、加载失败恢复、v1 缓存/字符串缓存/损坏缓存、缓存 v2 去重、翻页到底不再请求。
- 消息：未读 3→0（全部已读）、3→4（轮询）、旧字段 4→3（迁移 + 服务端覆盖）、轮询单次失败恢复、onShow 重复不叠加、onHide/onUnload 清理。
- 幂等：落库后 500、落库后断连（`req.socket.destroy()`）两种「响应丢失」场景；表单内容修改后换键（固定实现 `_requestId = null` 于输入/分类/图片/删除变更）。

## 4. 局限与假设

- 运行时是 Node 下的小程序页面复刻（`Page`/`setData`/`wx.*` 桩），不启动微信开发者工具，不校验 wxml 渲染与样式；但页面数据、事件方法、请求头、缓存与 TabBar 红点等行为面均被覆盖。
- 轮询间隔固定读 `config.pollIntervalMs`（默认 15000ms），用例通过假定时器验证注册/清理与单次 tick 行为，不做真实 15s 等待。
- 页面状态同步假定同一 JS 运行时内模块单例共享（与真实小程序一致）；`setup()` 在每个用例开始时清空模块缓存以隔离。
- `mocks/server.js` 为单用户模型（收藏集合全局唯一），足够支撑跨页一致性验证；不模拟多用户并发下单。
- 容器构建依赖 `node:20-alpine` 基础镜像；本地实测 Node v22.23.4 通过。

## 5. 复核结论

- 验收标准 A–J 均有对应正向用例与反例/变异；K（不回归）由 5 条回归用例与既有行为断言保障。
- 空提交 0 / 参考解 1 / 21 变异全 0 / 第二实现 1：`ALL_OK=True`（`selftest/selftest_result.json`）。
- verifier 对内部实现无绑定；对常见规避（改 mock、写死 data、少发请求、跳过头/幂等键）均有对应断言拦截。
