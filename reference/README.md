# 参考成品（reference）

这是“云脊·立体地形图台”的一个可运行参考实现，满足 `input/ACCEPTANCE_INTERFACE.md` 与 `docs/RUBRIC.md` 的全部条件。它是一份“参考成品”，不是唯一实现；答题者的 `solution/` 可以换技术栈。

## 运行

在仓库根目录：

```bash
node tools/serve.mjs
# 或 python -m http.server 4173
# 打开 http://127.0.0.1:4173/reference/
```

页面运行时不需要 `npm install`：three.js r188 已放在 `../vendor/`，页面只请求仓库内的文件。`npm install` 只用于测试与截图（`playwright-core`、`pngjs`）。

文件：

- `index.html`、`styles.css`：静态入口与版式（面板、舞台、HUD、明信片版式）。
- `src/terrain-core.js`：不依赖 DOM 的高程/等高线数学（双线性、分档、marching squares、图例标签）。
- `src/app.js`：three.js 场景、相机、标签、点读、导出与 `window.__YUNJI__`。
- `../vendor/three.module.js`、`three.core.js`：three.js 0.188.0 原始模块 + `THREE-LICENSE.txt`。
- 数据从 `../input/` 读取；不复制、不硬编码高程。

## 已实现

- 129×129 真实网格；8 档高程色带；按西北来光的顶点着色山体阴影（可关）；50/100/200 m 等高线（每 5 条计曲线加深，鞍部规则固定）；米色底座 + 侧壁。
- 相机：左键/单指旋转，右键/Shift/双指平移，滚轮/双指开合缩放；极角 15–85°，距离 1200–15000 m；全景/主峰/溪谷机位与重置（含窄舞台自动拉远）。
- 地标：地图标签（引线+落点，自动避让）、面板列表、选中高亮、点选飞行；标签移出画面或关闭图层时隐藏。
- 点读：射线落点 → 格点 → 双线性高程；0.1 m 读数 + 格点坐标 + 圆环标记；拖动不触发。
- 图层开关、等高距切换、重置（清点读与选择）；键盘（方向键、`+`/`-`、`Home`/`0`）；`aria-pressed`、焦点样式。
- 明信片：当前视角/图层/等高距/题记/标签合成 1600×1000 PNG；题记 ≤24 码点或默认；相同状态导出字节一致；`yunji-postcard.png` 下载；`getPostcardMeta()`。
- 390×844：舞台在上、面板在下可滚动；无横向滚动；地形四角在舞台内；标签避让。
- 验收接口：`getState`、`gridToScreen`、`sampleElevation`、`getPostcardMeta`、`exportPostcard`、`ready`。

## 验证

```bash
npm run verify     # oracle + 生成器 --check + 8 单元 + 浏览器验收
npm run capture    # 重新生成目标图与 evidence 截图
```

本次交付环境：Windows 11、Node 24.14.0、Python 3.14.0、Chromium（无 GPU，SwiftShader）。浏览器验收含鼠标、键盘、CDP 触摸（单指/双指）与移动视口；未在真实手机上测试触屏与字号，也未测试 Firefox/Safari。测试使用本机随机端口的临时静态服务器，不访问外网。结果与截图在 `../evidence/`。

## 已知边界

- 参考实现为了离线与零构建，three.js 以原始模块 vendored；没有打包压缩步骤。
- 相机用自定义球坐标控制器，未做惯性/阻尼动画；这是为了确定性验收，不是缺陷。
- 方位与比例尺是展示级近似（目标点处），不是测绘级投影；页面和题面没有宣称测绘精度。
- 所有数据为虚构合成，不用于真实导航、工程或安全用途。
