# 业务域模板（_template）

这是一个**可复制**的业务域骨架。新建域时：

```bash
# 1. 复制模板（PowerShell）
Copy-Item -Recurse src/domains/_template src/domains/<your-domain>
Remove-Item src/domains/<your-domain>/README.md

# 2. 登记域名（必须，架构测试会校验目录与清单一一对应）
#    scripts/arch-rules.mjs → DOMAIN_NAMES

# 3. 验证
npm test
npx eslint src --no-warn-ignored
```

以 `_` 开头的目录不会被架构测试当成业务域，可以放心保留模板本身。

## 目录契约

| 目录 / 文件 | 是否必需 | 用途 |
| --- | --- | --- |
| `index.js` | 必需 | 域的唯一公开出口，外部只 import 它 |
| `views/` | 可选 | 路由级页面组件，由 `src/router/index.js` 懒加载 |
| `components/` | 可选 | 只在本域复用的组件 |
| `composables/` | 可选 | 域内组合式函数 |
| `utils/` | 可选 | 域内纯函数 |
| `data/` | 可选 | 静态数据与演示数据 |
| `api.js` | 可选 | 本域的后端接口封装 |
| `store.js` | 可选 | 本域的 Pinia store |
| `README.md` | 可选 | 域说明（职责、边界、关键不变量） |

## 分层约束（ESLint 强制）

- 域**不能**依赖 `src/views`、`src/components` 等旧结构（`legacy` 类别）。
- 域**不能**依赖路由（`entry` 类别）。
- 域之间**不能**直连：确需复用经 `src/utils`、`src/shared/ui`、`src/services`，
  或对方域的 `index.js`。
- 域**可以**依赖 `src/utils`（纯函数）、`src/shared/ui`（通用组件）、`src/services`（应用服务）、
  `src/stores`、`src/composables`。

违反时 ESLint 报 `boundaries/dependencies`，`npm test` 里的 `tests/architecture.test.js`
也会做目录级复核。
