# 云脊 · 立体地形图台

> **ClawHunt #13047** · 子项 **#04036** · **地形地图** · Visual Coding **3D 场景** · **中等**
> 一道完整的 3D 地形地图题：原始需求、输入素材、可运行参考成品、验收 rubric 四部分同仓。

**一句话**：给云脊地质公园访客中心做一块离线触摸屏——把 129×129 合成高程变成可旋转、可点读、可切换等高距的立体地形图，并按当前视角导出 1600×1000 的立体地形明信片。

本仓库是**投标/交付用完整题包**，不是单一应用。题目场景与全部地理数据均为**原创虚构**；制作方式为 **AI 编程代理**，没有真实客户委托或真人设计师署名；如实披露见 `SOURCES_AND_LICENSES.md`。本包自测已完成，平台验收与查重结论未出。

![overview](input/reference/overview-1440.png)

## 60 秒运行参考成品

运行页面本身不需要 `npm install`：three.js r188 已放在 `vendor/`，只加载本仓库文件。

```bash
node tools/serve.mjs
# 或：python -m http.server 4173
# 打开 http://127.0.0.1:4173/reference/
```

完整验证（需要 Node 20+、Python 3.10+、本机 Chrome/Edge/Chromium；`CHROME_PATH` 可指定）：

```bash
npm ci
npm run verify      # oracle + 数据复现 + 8 单元测试 + 15 项浏览器子测试
npm run capture     # 重新生成目标图与 evidence 截图
```

本次交付环境：Windows 11、Node 24.14.0、Python 3.14.0、Chrome for Testing 161（SwiftShader 软件 WebGL）。
`npm test` 报告 **24 tests / 24 pass**（1 个浏览器测试父项 + 15 个子测试 + 8 个单元测试）；`verifier/oracle.py` 与 JS 三档等高线/14 个采样点/图例逐项一致。

## 四部分在哪里

| 客户要求的四部分 | 位置 | 内容 |
| --- | --- | --- |
| 1. 原始需求（可含多轮演进） | `task/TASK.md`、`task/feedback/round-1..3.md` | 三轮虚构委托邮件 + 合并后的最终任务书 |
| 2. 输入素材 | `input/` | 129×129 DEM、5 个地标、tokens、视觉规范、验收接口、目标图、确定性生成器、哈希清单 |
| 3. 参考成品（可运行代码 + 构建说明） | `reference/`、`vendor/` | 零构建静态页 + 源码 + 运行说明；three.js 0.188.0 vendored |
| 4. 验收 rubric | `docs/RUBRIC.md` | 32 项是/否条件（视觉 8、功能 9、定量 8、题包 5、来源 2）；14 项门槛；权重和 100 |

> 门槛清单见 `docs/BLOCKING_CRITERIA.md`；需求→实现→检查的映射见 `docs/TRACEABILITY.md`。

## 这道题考什么

中等难度的复杂度来自**同一份 DEM 在四处同时自洽**：

1. **地形渲染**：129×129 网格、8 档高程色带、西北来光的山体阴影、米色底座与侧壁。
2. **等高线几何**：50/100/200 m 三档 marching squares；每 5 条计曲线；鞍部规则固定并与独立 Python oracle 逐段对照（100 m 时 3946 段 / 712 计曲线段）。
3. **交互与投影**：旋转/平移/缩放、三机位、重置、点读（射线→格点→双线性）、5 个地标标签随相机投影并避让。
4. **导出**：题记 ≤24 码点；当前视角/图层/等高距/标签合成 1600×1000 PNG；相同状态字节一致；下载名 `yunji-postcard.png`。

**范围外**：坡度/坡向、剖面、淹没、汇流、路径选线、日照、真实 GIS/测绘精度、后端/账号/云存储。这些不要求，避免把中等题膨胀成专家题。详见 `DESIGN_NOTES.md`。

## 目录

```
.
├── README.md                    本文件
├── task/
│   ├── TASK.md                  合并后的最终任务书（发给做题者）
│   └── feedback/round-1..3.md   三轮原始委托
├── input/                       题目输入（DEM、地标、tokens、规范、目标图）
│   ├── README.md               数据字典与复现
│   ├── VISUAL_SPEC.md          版式/文案/明信片规格
│   ├── ACCEPTANCE_INTERFACE.md DOM 选择器 + window.__YUNJI__
│   ├── generate_terrain.py     确定性生成器（seed 4046）
│   ├── reference/*.png         五张目标图
│   └── SHA256SUMS
├── reference/                   参考成品（零构建）
│   ├── index.html, styles.css
│   ├── src/terrain-core.js      双线性/分档/等高线/图例
│   ├── src/app.js               场景/相机/标签/导出/API
│   └── README.md
├── vendor/                      three.js 0.188.0（MIT，原样）
├── docs/
│   ├── RUBRIC.md                32 项是/否 rubric
│   ├── BLOCKING_CRITERIA.md     14 项门槛
│   └── TRACEABILITY.md          需求→实现→证据
├── tests/                       unit.test.mjs（8）+ e2e.test.mjs（15 个子测试）
├── verifier/oracle.py + expected.json   独立 Python 复算
├── tools/server.mjs, serve.mjs  零依赖静态服务器
├── scripts/                     capture / collect / hash-inputs
├── evidence/                    oracle、测试、截图、环境、指纹、干净复跑
├── SOURCES_AND_LICENSES.md      来源、制作方式、授权
├── THIRD_PARTY.md, LICENSE, LICENSE-DOCS.md
├── DESIGN_NOTES.md
└── identify.py                  包指纹/查重辅助
```

## 验收对应（5 条原文）

| 客户验收 | 本包 |
| --- | --- |
| 1. 四部分齐全，一个目录/仓库 | 上表四部分同仓；`task/TASK.md`、`input/`、`reference/`、`docs/RUBRIC.md` |
| 2. 干净环境启动、逐条对应、可交付 | 零构建静态页；`npm ci && npm run verify`；`evidence/clean-run.txt`；`npm test` 24/24 通过（浏览器父项 1 + 子测试 15 + 单元测试 8） |
| 3. 视觉/功能/定量均有是/否条件 | `docs/RUBRIC.md`：V1–V8、F1–F9、Q1–Q8；每条有权重、条件、复验；14 项门槛 |
| 4. 来源与授权覆盖训练/改写 | MIT（代码）+ CC BY 4.0（文档/数据/图）+ three.js MIT；`SOURCES_AND_LICENSES.md`、`THIRD_PARTY.md` |
| 5. 指定场景与题型、不重复 | 场景/难度/子项匹配；主题与功能为本题新建；`identify.py`；平台最终查重 |

> 注：`npm test` 的 24 条包含浏览器父项 1 条、子测试 15 条、单元测试 8 条；自测结果不代替平台/买家验收。

## 验证与证据

- **独立 oracle**：`verifier/oracle.py` 用 Python 标准库从 `terrain.json` 重写统计、双线性、marching squares（含鞍部规则）与图例；`verifier/expected.json` 固定期望值。`--at i j` 可实时复算任意格点。
- **单元**：`tests/unit.test.mjs` 8 项，对照 oracle 与数据不变量。
- **浏览器**：`tests/e2e.test.mjs` 15 个子测试：启动/离线、初始帧、色带、标签投影与重叠、点读、鼠标、触摸（CDP 单指/双指）、键盘、机位、地标、图层像素差、等高距、题记、导出/下载一致性、移动版、无外链/无错误。
- **截图**：`evidence/screenshots/`（overview/probe/peak/valley/postcard/mobile），`input/reference/` 为同一批目标图。
- **干净复跑**：`evidence/clean-run.txt`。
- **范围/边界**：未测 Firefox/Safari/WebKit、真实手机/平板触屏、读屏软件、不同 DPI 的逐像素一致、GPU 性能；不把这些写成已验证。参考实现为展示级近似（比例尺按目标点、相机无惯性），不是测绘产品。

## 来源、制作与许可

- 全部文本、数据、图形、代码、测试与 rubric 由本单 AI 编程代理为 #13047 新建；地形由 `input/generate_terrain.py`（seed 4046）合成；不含真实数据、PII、凭证或第三方图片/字体/音频。
- 运行时唯一第三方是 **three.js 0.188.0（MIT）**，原始模块与许可证随附；开发依赖（playwright-core、pngjs、three dev）不进入运行时。
- 代码 **MIT**；文档、数据、图片 **CC BY 4.0**；两者均允许 AI 训练、评测、改写与再分发；署名模板见 `SOURCES_AND_LICENSES.md`。
- 本包不是真实客户委托，不声称满足“真实委托/真人从业者制作”的路径；该通用来源条款的适用性由平台/客户判断，本包已如实披露制作方式与全部来源。

## 相关团队公开作品（结构参考，非本包内容）

以下为团队 AI 辅助制作、已提交但**未核实验收**的公开 B1 题包；仅作为“四部分 + 独立 oracle/测试 + 来源许可”的交付结构参考，本包未复用其代码/数据/素材：

- [Eaves Post · 平台跳跃题包](https://github.com/laisy25/clawhunt-9836-eaves-post)
- [Voice Dashboard · 舆情监测题包](https://github.com/laisy25/clawhunt-10718-voice-dashboard)

本包自身的题材、DEM、地标、界面、测试与 rubric 均为本单新建。

---

*ClawHunt #13047 · 云脊 · 立体地形图台 · 地形地图 · 3D 场景 · 中等 · 子项 #04036*
