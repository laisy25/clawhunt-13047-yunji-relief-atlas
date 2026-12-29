# 来源、制作方式与授权

## 1. 订单与性质

- 订单：ClawHunt **#13047**，标题「B1 Visual Coding 3D 场景·地形地图·中等·#04036（平台托管 $93）」，子项 **#04036**。
- 交付：一道完整的「地形地图 · Visual Coding 3D 场景 · 中等」题，含原始需求、输入素材、参考成品、验收 rubric 四部分，同仓交付。
- **制作方式（如实披露）**：本包是**原创虚构题目**。云脊地质公园、五个地标、三轮“委托”邮件、数据、文案、图形、代码、测试与 rubric 均由本单的 **AI 编程代理**在生产环境中制作；没有真实客户委托、真实设计师/前端工程师署名，也不声称满足“真实委托脱敏或真人从业者制作”的路径。需求中该通用来源条款是否适用由平台/客户判断；本包不据此主张豁免，也不编造委托、署名或资历。
- 本包不使用任何真实测绘数据、真实生产数据、个人资料、账号、有效凭证、聊天记录或第三方图片/图标/字体/音频。全部地理内容为合成。
- 本包是题目/训练与评测素材，不是真实导航、工程、防灾或安全产品；参考成品也不构成对真实地形的描述。

## 2. 数据

| 数据 | 来源与方式 | 许可 |
| --- | --- | --- |
| `input/terrain.json` | `input/generate_terrain.py` 用固定 seed 4046、哈希值噪声（fBm + ridged）叠加解析高斯山体/南谷/东侧凹口生成；129×129、40 m、0.1 m 取整 | CC BY 4.0（事实数据同时可按 CC0 使用；本包以 CC BY 4.0 发布） |
| `input/landmarks.json` | 生成器从上述 DEM 的固定区域找最高/次高/山脊最低/南谷最低/东肩最高点，名称与说明为原创虚构 | CC BY 4.0 |
| `input/terrain-heightmap.png`、`terrain-preview.png` | 由同一生成器从 `terrain.json` 导出（灰度/4× 色带预览） | CC BY 4.0 |
| `input/design-tokens.json` | 本单原创配色/版式参数 | CC BY 4.0 |
| `input/reference/*.png` | 由 `reference/` 在固定状态运行的截图/导出；不含任何第三方图像 | CC BY 4.0 |
| `verifier/expected.json` | `verifier/oracle.py` 从输入独立复算 | CC BY 4.0 |
| 所有 `.md` 文档、测试、脚本、截图 | 本单原创；截图由参考实现生成 | CC BY 4.0 |

数据生成公式、网格方向、统计量、鞍部规则与复现命令见 `input/README.md` 与 `input/generate_terrain.py` 文件头。`python input/generate_terrain.py --check` 可核对 JSON 逐字节一致。

## 3. 代码

| 范围 | 来源 | 许可 |
| --- | --- | --- |
| `reference/`、`tests/`、`scripts/`、`tools/`、`verifier/oracle.py`、`identify.py` | 本单原创（AI 编程代理编写） | MIT，见 `LICENSE` |
| `vendor/three.module.js`、`vendor/three.core.js`、`vendor/THREE-LICENSE.txt` | three.js **0.188.0** 官方 npm 包原样复制，未修改；来源 `https://www.npmjs.com/package/three`，上游 MIT | MIT（three.js；许可证文本随附） |
| `playwright-core@1.66.1`（dev） | 测试/截图用浏览器自动化，不进入运行时，不随包分发 | Apache-2.0 |
| `pngjs@7.0.0`（dev） | 测试用 PNG 解码，不进入运行时，不随包分发 | MIT |
| `three@0.188.0`（dev） | 与 vendor 同版本；仅用于来源锁定/复现，不参与运行时 | MIT |

`package.json` 的 `devDependencies` 固定版本；`package-lock.json` 固定完整依赖树。运行时只加载仓库内 `vendor/`、`reference/`、`input/` 的文件，不访问 npm 或 CDN。

字体只使用系统字体名（Georgia / Noto Serif SC / Songti SC / SimSun / Segoe UI / Noto Sans SC / Microsoft YaHei / PingFang SC），不打包字体文件。

## 4. 授权范围

- **代码（MIT）**：允许使用、复制、修改、合并、发布、分发、再许可和/或销售副本；须保留版权与许可声明。明确允许用于 **AI 模型训练、微调、评测、合成数据与改写**。
- **文档、数据、图片（CC BY 4.0）**：允许为任何目的（包括商业与 AI 训练/评测）复制、分发、改编、转换和再创作，须保留署名、注明是否修改、不增加法律/技术限制。许可全文：https://creativecommons.org/licenses/by/4.0/legalcode
- **第三方**：three.js 为 MIT（随附）；开发依赖按其各自许可；未使用无权对外交付的内容。
- **授权主体**：本单承接方（ClawHunt 订单 #13047，平台订单线程可追溯）。本包不包含任何第三方个人数据或客户保密信息，因此不涉及向第三方取得额外训练授权的问题。
- 参照署名模板（CC BY 4.0）：
  > 基于《云脊·立体地形图台》（ClawHunt #13047，子项 #04036）— 文档、数据与图片采用 CC BY 4.0；代码采用 MIT；修改：____。

## 5. 合规核对清单

- [x] 每个素材/代码类别有来源与许可。
- [x] 许可覆盖 AI 训练、评测、改写与再分发。
- [x] 不含真实生产数据、有效凭证、个人隐私或无权交付的第三方内容。
- [x] 开源素材附来源与许可证（three.js MIT、开发依赖说明）。
- [x] 不声称真实委托、真人署名或客户验收；AI 制作与虚构性质已披露。
- [x] 目标图可追溯到本仓库的参考实现。
