# 追溯表

## 1. 客户验收原文 → 本包交付物

| 客户验收 | 本包对应 | 证据 |
| --- | --- | --- |
| 1. 一道完整的「地形地图·Visual Coding 3D 场景·中等」题，四部分齐全，一个目录/仓库 | `task/TASK.md` + `task/feedback/round-1..3.md`（原始需求）；`input/`（DEM、地标、tokens、规范、目标图）；`reference/`（可运行代码+说明）；`docs/RUBRIC.md`（32 项是/否） | 目录树、README、`evidence/` |
| 2. 参考成品干净环境启动、逐条对应、可交付水准 | 零构建静态页 + `tools/serve.mjs`；`npm run verify`（oracle、8 单元、15 项浏览器子测试）；`evidence/clean-run.txt` | `evidence/e2e.txt`、`evidence/screenshots/` |
| 3. rubric 视觉/功能/定量各有可判定（是/否）条件 | `docs/RUBRIC.md`：V1–V8、F1–F9、Q1–Q8、P1–P5、S1–S2；每项有权重、条件、复验；14 项门槛 | 权重和 100；每条指向测试或人工图 |
| 4. 素材来源与授权覆盖训练并允许改写 | `SOURCES_AND_LICENSES.md`、`LICENSE`（MIT）、`LICENSE-DOCS.md`（CC BY 4.0）、`THIRD_PARTY.md`；数据生成器与 seed；AI 制作披露 | `identify.py`、`evidence/sha256sums.txt` |
| 5. 属指定场景与题型，不与其他单重复 | 场地/地名/数据/代码为本题新建；主题“云脊地质公园”，功能为等高线整饰 + 立体地图明信片；无剖面/坡度/淹没/选线 | `DESIGN_NOTES.md`、`identify.py`、平台查重（待平台） |

## 2. 三轮需求 → 实现 → 可用检查

| 需求 | 实现位置 | 自动检查 | 人工检查 |
| --- | --- | --- | --- |
| R1：3D 地形、8 档色带、图例、山体阴影、等高线、指北针、比例尺、相机操作、离线 | `reference/src/app.js`、`terrain-core.js`；vendored three.js | 启动/初始帧、层开关、等高距、机位 | overview/probe 截图、阴影方向 |
| R2：地标标签+列表、点读、机位、图层开关、键盘/触屏、标签避让 | 同左 | 标签投影、点读、机位、层、键盘、触摸 | 触屏真机未测；标签/选中态目检 |
| R3：明信片 1600×1000、题记 24 码点、图例/指北针/比例尺/数据行、移动版、验收接口 | `drawPostcard`、`exportPostcard`、`window.__YUNJI__` | 题记、导出规格/确定性、下载、移动 | postcard 排版、移动截图 |

## 3. rubric → 测试/证据

| 范围 | 自动证据 | 人工/平台证据 |
| --- | --- | --- |
| P1–P4 | 目录、运行命令、权重求和 | 文档审阅 |
| P5 | `identify.py` | 平台查重 |
| V1–V5 | `tests/e2e.test.mjs`：初始帧、图例清点、层像素差、等高距、标签投影/重叠、移动 | overview/probe/peak/mobile 截图 |
| V6–V8 | `tests/e2e.test.mjs` 移动与导出 | 版式/字体/明信片目检 |
| F1–F9 | 启动、网络、错误、鼠标、触摸、键盘、机位、点读、层、地标、题记、导出、移动 | 触屏真机、焦点流程、标记圆环 |
| Q1–Q8 | `tests/unit.test.mjs`（Q1/Q2/Q4/Q5）、`tests/e2e.test.mjs`（Q3/Q6/Q7/Q8）、`verifier/oracle.py` | 指北针指向、比例尺含义 |
| S1–S2 | `identify.py`、哈希、许可文件 | 来源/披露审阅、平台查重 |

## 4. 独立复算（oracle）要点

`verifier/oracle.py` 只读 `input/*.json` 与 tokens，用 Python 标准库重新实现：

- DEM 统计：129×129、40 m、min 268.6、max 1729.8、mean 760.2。
- 14 个固定格点的双线性高程。
- 50/100/200 m 的 marching squares 段数、levels、indexLevels；鞍部规则写在文件头。
- 8 档图例文字与排序。

输出固定为 `verifier/expected.json`。`tests/unit.test.mjs` 将 JS 核心与 expected 逐项比较；`tests/e2e.test.mjs` 将页面状态与 expected 比较；`--at i j` 供浏览器点读测试实时独立复算。

## 5. 验证环境

- Windows 11；Node 24.14.0；npm 11.9.0；Python 3.14.0；Chromium（Playwright 缓存版，SwiftShader 软件 WebGL）。
- 1440×900 与 390×844；无外网；本地随机端口静态服务器。
- 未测：Firefox/Safari/WebKit、真实手机触屏、真实读屏软件、不同 DPI 的逐像素一致、GPU 性能基准。这些不作为承诺。
