# Rubric 自检报告（参考实现）

**范围**：`docs/RUBRIC.md` 的 32 项对 `reference/` 的自检。自动结果见 `unit.txt`、`e2e.txt`、`oracle.txt`、`clean-run.txt`；人工项由出题方对照 `input/reference/*.png` 与 `VISUAL_SPEC.md` 目检。平台验收/查重未出。

| ID | 结果 | 证据 / 说明 |
| --- | --- | --- |
| P1 | 是 | 四部分同仓；README/TRACEABILITY 映射 |
| P2 | 是 | `clean-run.txt`：无 `node_modules` 克隆可启动；`npm ci` 后 `npm run verify` 24/24 |
| P3 | 是 | 32 项；权重 20+24+27+24+5=100；14 门槛 |
| P4 | 是 | `SOURCES_AND_LICENSES.md`、`THIRD_PARTY.md`、`LICENSE*`；AI/虚构披露 |
| P5 | 本包自检是；平台查重待 | `identify.py`、`uniqueness.md`；平台最终确认 |
| V1 | 是 | e2e 初始帧；overview 图；四角在舞台内、覆盖率 >18% |
| V2 | 是 | e2e 图例清点 + 8 档色；人工看 overview 图 |
| V3 | 是 | e2e 层开关像素差 >3%；人工看明暗/西北光 |
| V4 | 是 | 50/100/200 与 oracle 段数/层数一致；overview 图 |
| V5 | 是 | e2e 标签投影/重叠（1440 与 390）；选中/隐藏人工 |
| V6 | 是（人工） | 350 px 面板、纸底、衬线标题、焦点样式；对照 overview 与 CSS |
| V7 | 是 | e2e 尺寸/元数据；人工看 postcard 图（标题/题记/图例/比例尺/数据行） |
| V8 | 是 | e2e 移动视口；mobile 图 |
| F1 | 是 | e2e 启动/网络/错误；`console-network.txt` 全部同源、0 错误 |
| F2 | 是（真实设备未测） | 鼠标/滚轮/键盘 + CDP 单指/双指通过；真实手机/平板未测 |
| F3 | 是 | e2e 三机位目标/距离/ARIA；重置 |
| F4 | 是 | e2e 点读 804.1 m vs oracle；拖动手势不触发；标记人工 |
| F5 | 是 | e2e 三开关/等高距/ARIA/像素差；标签隐藏 |
| F6 | 是 | e2e 标签与列表选择/高亮/飞行；关闭标签后列表仍可用 |
| F7 | 是 | e2e 24 码点/空值回退/纯文本/导出/下载/字节一致 |
| F8 | 是（Tab 顺序人工） | e2e 方向键/`+`/Home；原生按钮与 focus-visible；未做完整 Tab 遍历自动化 |
| F9 | 是 | e2e 移动布局与导出 1600×1000 |
| Q1 | 是 | 单元/oracle：129×129、40 m、268.6/1729.8/760.2、seed 4046、图例首尾 |
| Q2 | 是 | 单元：14 个 oracle 采样点，误差 <0.001 m（容差 0.05） |
| Q3 | 是 | e2e：报告格点、oracle `--at 90 70`=804.100000，读数 804.1 m |
| Q4 | 是 | 50/100/200 段数 7951/3946/2014，计曲线 1694/712/274；单元+e2e |
| Q5 | 是 | 单元：阈值边界、8 色、图例文字 |
| Q6 | 是（方向人工） | e2e：比例尺公式（400 px 内 0.4 px）、标签/ARIA；指北针随相机旋转，方向目检 |
| Q7 | 是 | e2e：1600×1000、PNG 签名、>100 KB、两次相同、异视角像素差、下载与 API 一致 |
| Q8 | 是 | e2e 重复导出字节一致；无随机/时间进入几何；reset/flight 固定 |
| S1 | 是 | 许可/来源/AI 披露/第三方清单；无真实数据 |
| S2 | 本包自检是；平台查重待 | `identify.py` 包指纹；`uniqueness.md`；平台最终确认 |

## 门槛

14 项门槛（P1 P2 P3 P4 V1 V7 F1 F4 F5 F7 Q3 Q4 Q7 S1）均为“是”。总分按权重求和为 100。

## 边界（未验证，不写成已验证）

- 真实手机/平板触屏与系统字体渲染；仅 CDP 触摸模拟与桌面 Chromium。
- Firefox/Safari/WebKit；仅 Chrome for Testing 161（SwiftShader）。
- 读屏软件（NVDA/VoiceOver）、完整 Tab 顺序自动化；代码使用原生按钮/select/input 与 aria-pressed，已人工检查。
- 不同 DPI 的逐像素一致、GPU 帧率基准；参考实现未做这些承诺。
- 平台查重/买家验收；本报告不是平台结论。
