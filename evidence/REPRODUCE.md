# 复现表

环境：Windows 11、Node 24.14.0、npm 11.9.0、Python 3.14.0、Chrome for Testing 161（SwiftShader）。命令都从仓库根目录执行。

| 步骤 | 命令 | 预期 |
| --- | --- | --- |
| 1. 安装开发依赖 | `npm ci` | 安装 playwright-core 1.66.1、pngjs 7.0.0、three 0.188.0；不下载浏览器 |
| 2. 独立 oracle | `npm run oracle` | 输出 `min=268.6 max=1729.8 mean=760.2`；50/100/200 m 段数 7951/3946/2014，index 1694/712/274；写 `verifier/expected.json` |
| 3. 数据复现 | `npm run check:data` | `OK: terrain.json and landmarks.json verified (129x129, 268.6..1729.8 m)` |
| 4. 单元 | `npm run test:unit` | 8 tests / 8 pass |
| 5. 浏览器 | `npm run test:e2e`（`CHROME_PATH` 可指定） | `tests 16 / pass 16`（父项 + 15 子测试） |
| 6. 全量 | `npm run verify` | 以上 2–5 顺序执行，零失败 |
| 7. 生成目标图 | `npm run capture` | 写 `input/reference/*.png` 与 `evidence/screenshots/*.png`；`console-network.txt` 0 错误 |
| 8. 输入哈希 | `npm run hashes` | 写 `input/SHA256SUMS`（14 个文件） |
| 9. 指纹 | `python identify.py --json` | 输出文件数、逐文件 SHA-256、`packageSha256` |
| 10. 启动页面 | `node tools/serve.mjs` | 输出 `Open: http://127.0.0.1:4173/reference/`；页面可旋转/点读/导出 |
| 11. 干净副本 | 复制仓库（排除 `node_modules`）后 `npm ci && npm run verify` | 同 6；见 `clean-run.txt` |

## 关键期望值

- DEM：`129×129`、`cellSize=40`、`min=268.6`、`max=1729.8`、`mean=760.2`、`seed=4046`。
- 采样：`sampleElevation(90,70)=804.100`（oracle `--at 90 70` 输出 `804.100000`）；点读界面 `804.1 m` / `格点 90.0 / 70.0`。
- 等高线 100 m：levels 300…1700 共 15 条；index levels 500/1000/1500；总段数 3946，其中计曲线 712。
- 等高线 50 m：29 条，7951 段（计曲线 1694）；200 m：7 条，2014 段（计曲线 274）。
- 图例：`269–500 m`、`500–700 m`、…、`1650–1730 m`。
- 机位：全景 target [0,850,0] / 25° / 55° / 10000 m（桌面宽幅）；主峰 [-1000,1729.8,-840] / 42° / 58° / 2800 m；溪谷 [-960,310,2240] / -28° / 66° / 2600 m。
- 明信片：1600×1000 PNG；全景同状态两次导出字节相等；下载文件名 `yunji-postcard.png`。
- 移动：390×844 无横向溢出；舞台约 456 px 高；全景自动拉远到约 13095 m。

## 常见问题

- **`npm run test:e2e` 找不到浏览器**：设置 `CHROME_PATH`（或 `CHROME_BIN`）为本机 `chrome.exe` / `msedge.exe` / Chromium 可执行文件。
- **无 GPU 机器上 WebGL 失败**：测试默认带 `--enable-unsafe-swiftshader --use-angle=swiftshader`；本机验收用的就是 SwiftShader。
- **`python` 不在 PATH**：设置 `PYTHON` 指向 Python 3.10+ 可执行文件。
- **端口占用**：`PORT=8043 node tools/serve.mjs`；测试用随机端口，不依赖 4173。
