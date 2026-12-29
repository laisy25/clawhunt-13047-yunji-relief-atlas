# 第三方组件

运行时只有一个第三方组件；其余均为开发/测试依赖。

## 运行时

| 组件 | 版本 | 文件 | 来源 | 许可 | 修改 |
| --- | --- | --- | --- | --- | --- |
| three.js | 0.188.0 | `vendor/three.module.js`<br>`vendor/three.core.js` | npm `three@0.188.0` 的 `build/` 原文件 | MIT，全文见 `vendor/THREE-LICENSE.txt` | 无；原样复制 |

SHA-256：

```
39285d39d35cc2200d6f702a4ecdd72289ee905fdc47efee823b3b254221e25d  vendor/three.module.js
d1b39908842386771ba74ea324af1e0e9778f9c3667a95fb2e4bef07038519a7  vendor/three.core.js
8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc  vendor/THREE-LICENSE.txt
```

## 开发/测试（不随运行时加载）

| 组件 | 版本 | 用途 | 许可 |
| --- | --- | --- | --- |
| playwright-core | 1.66.1 | 浏览器验收、截图、触摸/键盘测试 | Apache-2.0 |
| pngjs | 7.0.0 | 白盒像素差检查 | MIT |
| three | 0.188.0 | 与 vendor 同版本的来源锁定（devDependency） | MIT |

这些包只在 `npm install` 后由测试代码使用；参考页面不需要 `node_modules`。版本由 `package.json` 与 `package-lock.json` 固定。

## 其他

- Python 只用标准库（`json`、`math`、`hashlib`、`zlib` 等）；未安装第三方 Python 包。
- 系统字体只按名称引用，不分发字体文件。
- 无外部图片、图标、音频、数据集、字体或网络服务。
