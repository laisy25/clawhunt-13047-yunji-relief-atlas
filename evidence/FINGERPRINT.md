# 包指纹

- 题目：云脊·立体地形图台（ClawHunt #13047 / 子项 #04036 / 地形地图 / 3D 场景 / 中等）
- 非 evidence 文件数：**51**（`python identify.py --json`）
- **packageSha256**：`fae59ac9a3e186814736ea2b2361e73c2755b4a4c7df50f0eebac5dd8e04ad10`
  - 计算口径：按相对路径排序，文本统一 LF、二进制按字节，对 `path\0sha256\n` 串接后再 SHA-256；不含 `evidence/`、`node_modules/`、`.git/`。
- 逐文件清单：`evidence/identify.json`（51 条）、`evidence/sha256sums.txt`（51 条，另含 evidence 生成时的哈希）。
- 输入清单：`input/SHA256SUMS`（14 个输入文件）。

## 关键文件

```
0b206c9ee9432f2b47160fbd2326f6532002182318f517f36e9fcd296a93dff9  input/terrain.json
be59b58809d843397208858b6727886df9705ffbe4a3af257d2d24e00b51e4f0  verifier/expected.json
d2d43d5f7f679ce3b4e7653bb1290be44783b2e147a10a123a84e3cff4cd026f  reference/index.html
fd06127d216f2a5d75036076309521ea0b5614bce985bf738f0722c6672ca812  reference/src/app.js
39285d39d35cc2200d6f702a4ecdd72289ee905fdc47efee823b3b254221e25d  vendor/three.module.js
6187978998d435b0dd9b8116ebc674e6dbceb408b218d64a8c31f2937a9fce06  input/reference/postcard-1600.png
```

## 干净复跑

`evidence/clean-run.txt` 记录从 commit `fb89097`（首次提交）克隆、无 `node_modules` 的副本启动、`npm ci` 后 `npm run verify` 24/24 的结果；随后只新增了文档/证据，未改动参考实现、输入数据与测试逻辑。最终 commit 与包指纹关系以仓库 HEAD 为准；包指纹不覆盖 evidence，因此证据文件的追加不改变上面的 packageSha256。

> `packageSha256` 是内容指纹，不是平台查重结论；平台最终以自身题库检索为准。
