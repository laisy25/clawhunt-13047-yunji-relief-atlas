# 验收接口与 DOM 契约

本文件是题目的一部分。自动化验收按这里的选择器、状态字段和数值口径执行；参考实现（`reference/`）已按此实现。答题者可以在 `solution/` 中使用任何技术，但上述接口必须一致。

## 1. 启动与就绪

- 站点从仓库根目录的静态服务器访问；参考实现为 `npm start` 后打开 `/reference/`。
- 页面在数据加载完成、首帧渲染后，设置 `window.__YUNJI__` 并把 `ready` 设为 `true`，同时派发 `yunji:ready` 事件（`window.dispatchEvent(new CustomEvent("yunji:ready"))`）。
- 页面加载与交互期间不得有外部 HTTP(S) 请求，不得有未捕获异常或 `console.error`。
- 运行环境：近期 Chrome/Edge/Chromium，桌面 1440×900 与移动 390×844。允许无 GPU 的软件 WebGL（验收机使用 SwiftShader）。

## 2. 选择器

| 用途 | 选择器 / 属性 |
| --- | --- |
| 舞台与画布 | `#stage`、`#terrain-canvas`（必须是 WebGL 画布） |
| 地标标签层 | `#labels`；每个地标 `#labels .landmark[data-landmark="<id>"]`，对应落点 `#labels .landmark-dot[data-landmark="<id>"]` |
| 地标列表 | `#landmark-list .landmark-item[data-landmark="<id>"]` |
| 地标选中态 | 标签与列表项均有 `.is-selected`，并有 `aria-pressed="true"` |
| 视角预设 | `.preset[data-preset="overview"]`、`.preset[data-preset="peak"]`、`.preset[data-preset="valley"]`；激活时 `.is-active` 且 `aria-pressed="true"` |
| 重置 | `#btn-reset` |
| 图层开关 | `#toggle-contours`、`#toggle-hillshade`、`#toggle-labels`；`aria-pressed` 反映开关状态 |
| 等高距 | `#contour-interval`（`select`，值为 50/100/200） |
| 高程读数 | `#readout-value`（如 `804.1 m`）、`#readout-grid`（如 `格点 90.0 / 70.0`） |
| 指北针 / 比例尺 | `#north-arrow`（可带 CSS transform）、`#scale-line`（宽度即比例尺条像素）、`#scale-label`（如 `1 km`） |
| 图例 | `#legend .legend-item`，每项含 `.swatch` 与文字；共 8 项 |
| 明信片输入 | `#caption`（`input`），`#btn-export`（按钮），`#export-status`（状态文本） |
| 面板 / 版面 | `.app`、`.panel`、`.stage`、`.masthead`、`h1` |

地标 id 与名字：`wanghai` 望海顶、`baishi` 白石梁、`fengkou` 风口鞍、`dieshi` 叠石沟、`qiyun` 栖云台。

## 3. `window.__YUNJI__`

```ts
interface YunjiApi {
  version: "1.0.0";
  ready: true;
  getState(): {
    version: string;
    view: {
      target: [number, number, number]; // 世界坐标，米：x 向东、y 高程、z 向南
      azimuthDeg: number;               // 相机相对目标的方位角，正南为 0、向正东为正
      polarDeg: number;                 // 与 +y 的夹角
      distance: number;                 // 米
    };
    viewPreset: "overview" | "peak" | "valley" | null; // 点地标后为 null
    layers: { contours: boolean; hillshade: boolean; labels: boolean };
    contourInterval: 50 | 100 | 200;
    contours: null | {
      levels: number[];        // 有线段的高程线（米），升序
      indexLevels: number[];   // 其中计曲线
      levelsCount: number;
      segments: number;        // 普通 + 计曲线的总段数
      indexSegments: number;   // 计曲线段数
    };
    selectedLandmark: string | null;
    probe: null | { grid: [number, number]; elevation: number };
    caption: string;           // 已 trim；空串回退到默认题记
    landmarks: number;         // 5
    scaleBar: null | { meters: number; pixels: number; label: string };
    northAngleDeg: number;     // 自屏幕上方顺时针到世界北(-z)的投影方向
  };
  gridToScreen(i: number, j: number): { x: number; y: number; visible: boolean };
  sampleElevation(i: number, j: number): number;
  getPostcardMeta(): {
    width: 1600; height: 1000;
    title: string; subtitle: string; caption: string;
    contourInterval: number;
    landmarkCount: number;
    legend: Array<{ label: string; color: string }>;
    selectedLandmark: string | null;
    viewPreset: "overview" | "peak" | "valley" | null;
    layers: { contours: boolean; hillshade: boolean; labels: boolean };
  };
  exportPostcard(): string; // 同步返回 data:image/png;base64,...，1600×1000
}
```

口径说明：

- **相机**：`camera.position = target + distance × (sin φ·sin θ, cos φ, sin φ·cos θ)`，φ=`polarDeg`，θ=`azimuthDeg` 转弧度。初始全景 `target=[0,850,0]`、θ=25°、φ=55°、distance=10000；当 `stageWidth/stageHeight < 1.12` 时，全景距离乘 `1.12 / (stageWidth/stageHeight)`。主峰/溪谷预设按 tokens。
- **`gridToScreen(i,j)`**：i,j 可为小数；高程用双线性采样；返回相对 `#stage` 左上角的 CSS 像素和是否在舞台内。标签圆点与它应对齐。
- **`sampleElevation(i,j)`**：对 `terrain.json` 双线性采样，越界时夹到 [0,128]；不乘垂直夸张，不读像素。
- **点读**：只在地形上单击（拖动 <4 px 才算单击）触发；`probe.grid` 是射线落点换算出的格点坐标，`probe.elevation` 是在该格点上双线性采样的高程（单位 m），界面上四舍五入到 0.1 m。点读不会在拖动、双指或点标签时触发。
- **等高线**：等距线严格位于数据最小/最大之间（如 100 m 间隔为 300…1700）；鞍部规则与 `verifier/oracle.py` 一致；`contours.segments` 是普通线与计曲线之和。切换等高距后立即重建。
- **重置**：`#btn-reset` 回到全景（按当前舞台比例拉远），清除 `selectedLandmark`、`probe` 与画布上的点读圆环，读数回到“点击地形读取高程”；不改图层、等高距、题记。
- **预设/地标**：点视角预设会清除地标选择；点地标会把 `viewPreset` 设为 `null`。点读状态在视角变化中保留。
- **题记**：按 Unicode 码点最多 24 个；输入事件后截断。`state.caption` 为 trim 后的值，空则默认“把山脊寄给远方”。`#caption` 的原始值可以保留用户输入（含空格），但导出用 `state.caption`。
- **`exportPostcard()`**：使用调用瞬间的视角、图层、等高距、题记、地标选择，离线合成 1600×1000 PNG；不触发下载。相同状态连续调用应返回完全相同的字节。`#btn-export` 用它的结果触发 `yunji-postcard.png` 下载。
- **`getPostcardMeta()`**：与当前状态一致；`legend` 为 8 项，`label` 形如 `269–500 m`，`color` 为 tokens 中的十六进制色。
- **比例尺**：`scaleBar.pixels = meters / (2 × distance × tan(fov/2) / stageHeight)`；`meters` 从 `[4000,2000,1000,500,200,100,50,20]` 中取第一个像素宽度落在 48–170 的值，否则取最接近 100 px 的候选。`#scale-line` 的边框宽度等于 `pixels`。

## 4. 数据和容差

- `terrain.json` 的 `min`/`max`/`mean` 必须与按 `heights` 复算一致（round 到 0.1）。
- 高程采样与独立 oracle 的容差：API 采样 ±0.05 m（浮点误差），点读 ±0.3 m（射线落点可产生亚格点偏差，界面按报告格点复算）。
- 等高线 levels / indexLevels / segments / indexSegments 期望与 `verifier/expected.json` 完全相等。
- 图例标签与 `verifier/expected.json` 的 `legend` 完全一致；颜色与 `design-tokens.json` 一致（十六进制不区分大小写）。
- 明信片尺寸必须 1600×1000；题记最长 24 码点且不得被截断；下载名固定。

## 5. 自检命令

```bash
npm install                 # 仅测试/截图用的开发依赖
npm run verify              # oracle + 数据复现 + 单元测试 + 浏览器验收
npm run capture             # 重新生成 evidence/screenshots 与 input/reference 目标图
```

`CHROME_PATH`（或 `CHROME_BIN`）可指向本机 Chrome/Edge/Chromium；测试会自动探测常见路径。验收机没有外网时，只需提前安装开发依赖；参考页运行本身不需要 `npm install`，由 vendored three.js 与 Node 静态服务器驱动。
