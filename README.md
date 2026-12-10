# 资源拆包站

登记模块拆包记录，核对分片前后的加载体积与下载耗时变化。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 模块登记 | `module` | 模块登记 | 模块路径、导出符号、依赖数量 |
| 拆分策略 | `split` | 拆分策略 | 策略名称、分割依据、产出数量 |
| 导入图谱 | `imports` | 导入图谱 | 源模块、目标模块、导入方式 |
| 公共抽离 | `shared` | 公共抽离 | 抽离模块、复用次数、抽离体积 |
| 供应商库 | `vendor` | 供应商库 | 库名、版号、按需状态 |
| 入口清单 | `entry` | 入口清单 | 入口路径、挂载路由、首次加载 |
| 动态导入 | `dynamic` | 动态导入 | 目标模块、导入条件、触发方式 |
| 体积统计 | `size` | 体积统计 | 分片编号、压缩前、压缩后 |
| 死码检测 | `dead` | 死码检测 | 文件路径、函数名、引用链 |
| 循环依赖 | `cycled` | 循环依赖 | 起始模块、循环路径、依赖长度 |
| CSS抽离 | `extract` | CSS抽离 | 样式文件、提取规则、生成路径 |
| 文件名哈希 | `hashes` | 文件名哈希 | 原始路径、哈希算法、指纹字符 |
| 运行时块 | `runtime` | 运行时块 | 块标识、包含清单、更新标记 |
| 异步分块 | `async_chunk` | 异步分块 | 分块名称、触发路由、预加载标记 |
| 源码映射 | `sourcemap` | 源码映射 | 源映射文件、映射类型、覆盖模块 |
| 拆包报告 | `report2` | 拆包报告 | 报告标题、分析版本、改善建议 |
| 版本对比 | `compare2` | 版本对比 | 基准版本、对比版本、体积差异 |
| 压缩实验 | `brotli` | 压缩实验 | 算法名称、原体积、压缩体积 |

## 闭环核查工作台（导入图谱 × 循环依赖 × 拆分策略）

「可见依赖范围」的闭环核查职责收拢在三个生产页面里，通用登记表格与既有动作（模块登记、
拆分策略的分割依据、循环依赖的确认/提交/撤回）保持不变：

- **导入图谱 `/imports`** 与 **循环依赖 `/cycled`** 内嵌同一个「可见依赖范围 · 闭环核查」面板：
  - 提供两组复查数据：`载入 4 条闭环数据`（一条 4 节点环）与 `载入 1800 条两两成环数据`
    （900 对模块 alpha↔beta，共 1800 条已确认、生效版本 `2.3.0` 的边）。载入只替换
    `imports` 边，循环依赖页的 5 条 `cycled` 登记始终不变，因此导入表生成 1800 行时循环依赖仍为 5 行。
  - 按「外层分量（弱连通分量）」选择分量，列出分量内闭环，点「打开原环」查看有序路径、
    逐边版本与状态；`选中该环 · 向拆分策略发起确认请求` 会生成查验单 `CHK-####`，
    并固化发起时刻同版本的**完整旧版关系快照**（localStorage 键
    `chunk-station:cycle-verifications:v1`）。
- **拆分策略 `/split`** 内嵌「闭环处置核查」收件箱：默认锁定闭环版本对应的旧版原策略
  （4/1800 数据均对应 `SPLI-0001 路由级分割 · 2.3.0`），点「提交处置核查（按旧版原策略）」
  执行真实复查并产出回执：
  - 原环各边在旧版下仍有效 → 回执为「旧报告按已选择的闭环直接办结」（状态 `已办结`）；
  - 任一原边被「撤回记录」撤回 → 回执转为「因撤回…需要复查的待办」（状态 `待复查`），
    列出撤回边；生效版本严格新于旧版的边（如下一版 `2.5.0`）只登记为隔离的下一版边，
    **不会用于旧版处置补环**。
- 回执与每张查验单的「复查」弹窗提供版本切换（旧版查验快照 / 下一版当前登记）、
  外层分量选择与「打开原环」，并始终展示确认采用的版本与路径；两个标签共享同一
  localStorage，撤回/新增通过 `storage` 事件与数据总线实时同步。

核查逻辑集中在 `frontend/src/domain/cycle-scope.ts`（分量/环枚举、版本比较、处置判定），
编排与持久化在 `frontend/src/api/cycle-check.ts`、`frontend/src/data/cycle-verifications.ts`、
`frontend/src/data/cycle-datasets.ts`，界面为 `src/components/CycleScopePanel.vue`、
`CycleBrowser.vue`、`CycleRecheckModal.vue`、`VerificationInbox.vue`。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `chunk-station:entries` 这一项，或调用 `resetModule(模块)`。
