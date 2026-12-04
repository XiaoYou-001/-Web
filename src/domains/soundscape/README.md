# 声音足迹（soundprint）

本域存什么、键长什么样、为什么这样设计。

## 职责

城市声景引擎与"声音地图"体验：合成声景参数、把多个城市串成一条听觉路线、把路线画成分享图，
以及把访客听到的声景记录成"声音足迹"。

## 文件

| 文件 | 职责 |
| --- | --- |
| `soundscape.js` | 声景参数模型（`CONTROLS`）、`SoundscapeEngine`（Web Audio 合成） |
| `soundscapes.js` | 城市预置（`CITY_PRESETS`）与查找 |
| `soundRoute.js` | 路线构建、时长、进度推进、时间线（纯函数） |
| `soundShareCard.js` | 分享卡布局与 Canvas 绘制（纯函数 + 一次绘制调用） |
| `soundprintService.js` | 声音足迹的账号隔离持久化 |
| `SoundscapeView.vue` / `SoundRouteView.vue` | 路由页面 |

## 存储约定

- 键：`soundprint:v1:<encodeURIComponent(账号ID)>`，每个账号一份，永不跨账号读取。
- 写入前必须经 `src/utils/accountScope.js` 的 `requireAccount()`：未登录抛错，账号切换抛错。
- 单账号上限 `MAX_PRINTS = 200`，超出丢最旧的一条。

## 边界

- 本域不依赖 `src/views`、`src/components`、`src/router`（ESLint 强制）。
- 其它域或页面想用声景能力，只 import `src/domains/soundscape/index.js`。
- Web Audio 只在 `SoundscapeEngine` 内部访问，纯函数模块（`soundRoute.js`、`soundShareCard.js`）
  不触碰 `window`，因此可在 Node 里直接测试。
