# wx-defect-trade — 校园二手小程序「交易全链路缺陷修复」Harbor 题包（专家档）

对应 ClawHunt 任务 `[客户代发] B5 缺陷修复·微信小程序·专家·#10507（平台托管 $117）`。
一单交一件完整、可复现、可判分的题目：任务说明 + 初始 workspace + 参考解 + 黑盒 verifier + 第二实现 + 自测矩阵 + 复核文档。

## 规格一览

| 项目 | 内容 |
| --- | --- |
| 缺陷数 | **11 项** = 8 处具体缺陷（D1–D8）+ 3 项系统级要求（S1 异常恢复与幂等 / S2 跨页状态一致与生命周期 / S3 旧数据兼容） |
| 页面 | 列表、详情、发布、编辑、消息、登录（6 页）；`utils/`（format、validators、request、cache、store）、`services/goods.js` |
| 黑盒用例 | **56 条**（publish 15 / edit 7 / list 12 / favorites-auth 9 / messages 8 / regression 5） |
| 回退变异 | **21 项**（M01–M21），逐项回退到缺陷实现，全部 reward=0 |
| 自测矩阵 | 空提交 0（56 条中 41 条失败）· 参考解 1（56/56）· M01–M21 全 0 · 第二实现 1（56/56）→ `ALL_OK=True` |
| 运行依赖 | Node 20+，零第三方依赖，无外网；单次全量约 1.5–2.5s（空提交因等待 401 超时约 13s） |

## 目录结构（Harbor 风格）

```
task.toml                    任务元数据（difficulty=expert，timeout 300s）
instruction.md               给解题者的任务说明（现象、接口/缓存/字段契约、期望行为 A–K、约束）
environment/
  Dockerfile                 node:20-alpine，COPY workspace 到 /workspace
  workspace/                 初始缺陷工程（完整小程序工程 + mock 后端 + README）
    app.js/app.json/config.js/package.json
    mocks/server.js          本地 mock 后端（内存数据 + REST + 测试控制项）
    services/goods.js        商品接口封装
    utils/format.js          金额换算（D1 缺陷）
    utils/validators.js      表单校验（D2 缺陷）
    utils/request.js         统一请求 / 401 单飞刷新（D7 缺陷）
    utils/cache.js           列表缓存（S3 缺陷）
    utils/store.js           全局收藏与未读（S2/S3 缺陷）
    pages/list|detail|publish|edit|messages|login/
solution/
  solve.sh                   参考解：把 fixed/ 下 10 个文件覆盖进工作区
  fixed/                     参考解（utils×5 + pages×5，完整文件）
tests/
  test.sh                    入口：node tests/run.js，结果写 REWARD_FILE（默认 /logs/verifier/reward.txt）：1/0
  run.js                     聚合用例、写 reward、打印结果
  harness/mini.js            运行时最小复刻：Page 注册、setData 路径、wx.* 桩（含请求头/超时/reLaunch/TabBar/假定时器配合）、跨页共享模块
  harness/mock_server.js     评测侧独立的 mock 后端副本（不依赖工作区可被提交改动的文件）
  cases/publish.test.js      15 条：金额、校验、图片、连点、失败复位、幂等、载荷
  cases/edit.test.js         7 条：回填、原样保存、修改、校验、连点、失败复位、错误态
  cases/list.test.js         12 条：首屏、翻页、并发、重叠去重、刷新竞态、刷新、错误恢复、v1 缓存、字符串/损坏缓存、跨页收藏×2、缓存 v2
  cases/favorites-auth.test.js 9 条：详情、收藏/取消、未登录失效、旧收藏迁移、刷新失败收尾、失效后恢复、单飞成功、并发失效队列
  cases/messages.test.js     8 条：加载与红点、全部已读、轮询启动、onHide、onUnload、轮询更新、旧未读迁移、轮询失败容错
  cases/regression.test.js   5 条：详情错误态×2、输入绑定、列表到底、消息加载失败重试
alternate/                   第二实现（独立写法，10 个文件）：async/await、Map/Set 去重、不同事件名与错误文案、redirectTo 登录、Math.round 校验金额
selftest/
  mutation.py                自测矩阵脚本：空提交 / 参考解 / 21 变异 / 第二实现，并生成 SELFTEST.md
  selftest_result.json       最近一次矩阵结果
README.md                    本文件
REVIEW.md                    verifier 独立复核清单（AC→用例映射、反规避、变异对照、局限）
SELFTEST.md                  自测与变异矩阵记录（三段式证据链，由脚本生成）
LICENSE                      MIT
```

## 怎么跑

```bash
# 1) 空提交（原始缺陷工程）——应 reward=0
REWARD_FILE=/tmp/r.txt bash tests/test.sh

# 2) 参考解——应 reward=1
cp -r environment/workspace /tmp/ws && WORKSPACE=/tmp/ws bash solution/solve.sh
WORKSPACE=/tmp/ws REWARD_FILE=/tmp/r.txt bash tests/test.sh

# 3) 一键自测矩阵（空提交 / 参考解 / 21 变异 / 第二实现），并重新生成 SELFTEST.md
python selftest/mutation.py
```

容器内：`docker build -t wx-defect-trade environment/`，镜像内 `/workspace` 为初始工程；把 `tests/` 挂到 `/tests`、`solution/` 挂到 `/solution`，`bash /tests/test.sh` 即写出 `/logs/verifier/reward.txt`。

## 设计要点

- **黑盒断言**：所有用例只通过公开面判断——页面 `data` 字段、`wx.*` 桩调用序列（toast/modal/navigateBack/stopPullDownRefresh/reLaunch/TabBar 红点）、本地缓存键约定（`token/favorites/unread_count/goods_list_cache`）、以及 mock 服务实际收到的 HTTP 请求（方法/路径/请求头/请求体/落库条数）。不读内部函数名、变量名、模块划分或事件名（第二实现使用不同事件名与文案仍全部通过）。
- **缺陷可观察且稳定**：mock 后端按场景控制（落库后返回 500、落库后断开连接、分页重叠、FIFO 响应延迟、刷新延迟/失败、未读失败等），竞态类缺陷通过受控延迟确定性复现，不依赖随机 sleep 赌时序。
- **运行时复刻真实语义**：同一进程内工作区模块只加载一次（`store` 单例跨页共享，页面 `onLoad` 重新执行），模拟真实小程序页面栈；每个用例 `setup()` 清空模块缓存并新建 mock 服务与 `wx` 桩，保证隔离。
- **反规避**：verifier 自带 mock 服务副本与运行时桩，提交改 `mocks/server.js` 或页面桩无法影响判分；断言检查真实 HTTP 请求次数/请求头/请求体与服务端落库（例如幂等要求服务端只保留 1 条、刷新失败要求只 refresh 一次），写死页面 data 或绕过请求无法通过。
- **第二实现校验**：`alternate/` 用完全不同的写法重写 10 个文件（async/await、Map 去重、Set 订阅、不同事件名 `fav-changed`/`unread-changed`、不同错误文案、`redirectTo` 登录、`Math.round` 金额），56/56 通过，证明 verifier 不绑定参考解内部实现。

## 来源与授权

- 代码为本单独立原创（页面、工具、mock 后端、harness、用例、变异脚本全部新写），MIT 许可。
- 数据全部程序合成：25 件商品、4 条消息、少量示例图片路径，无真实用户数据、订单、凭证或个人信息；不依赖任何第三方素材或开源仓库。
- 题面与验收契约中涉及的接口、缓存键、字段名均为本工程自定义约定，可追溯至 `instruction.md` 与 `environment/workspace/README.md`。
