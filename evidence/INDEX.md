# 证据索引

| 文件 | 生成方式 | 内容 |
| --- | --- | --- |
| `oracle.txt` | `python verifier/oracle.py` | 独立复算：DEM 统计、14 个采样点、50/100/200 m 等高线 levels/指数/段数、图例 |
| `generator-check.txt` | `python input/generate_terrain.py --check` | 输入与确定性生成器逐字节一致 |
| `hash-inputs.txt` | `python scripts/hash-inputs.py` | 重写 `input/SHA256SUMS` |
| `unit.txt` | `node --test tests/unit.test.mjs` | 8 项单元测试 |
| `e2e.txt` | `node --test tests/e2e.test.mjs` | 1 个父项 + 15 项浏览器子测试；`tests 16 / pass 16` |
| `capture.txt` | `node scripts/capture-screenshots.mjs` | 目标图与截图的重生成记录 |
| `console-network.txt` | capture 脚本 | 桌面端请求清单（全部同源）与 0 错误 |
| `identify.json` / `identify.txt` | `python identify.py` | 文件清单、逐文件 SHA-256、包指纹 |
| `sha256sums.txt` | collect 脚本 | 除 evidence 外的跟踪文件 SHA-256 |
| `env.txt` | collect 脚本 | OS、Node、npm、Python、Chrome 与环境变量 |
| `screenshots/overview-1440.png` | capture | 初始全景 |
| `screenshots/probe-1440.png` | capture | 点读 804.1 m |
| `screenshots/peak-1440.png` | capture | 主峰机位 |
| `screenshots/valley-1440.png` | capture | 溪谷机位 |
| `screenshots/postcard-1600.png` | capture | 全景明信片导出 |
| `screenshots/mobile-390.png` | capture | 390×844 初始状态 |
| `clean-run.txt` | 干净副本 `npm ci && npm run verify` | 不含 `node_modules` 的副本复跑 |
| `rubric-report.md` | 人工汇总 | 32 项 rubric 的参考自检状态与证据 |
| `uniqueness.md` | 人工汇总 | 主题/功能差异、指纹与查重边界 |
| `REPRODUCE.md` | 人工汇总 | 命令—预期结果表 |

> 这些是出题方自测。平台/买家在干净环境的复跑与最终验收未出。
