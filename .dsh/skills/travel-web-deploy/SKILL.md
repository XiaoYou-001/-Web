---
name: travel-web-deploy
description: 把本项目（Vue3 + Node API + Go chat 三镜像）更新部署到已有的 Linux 服务器，含构建、跨机传镜像、重建容器、公网验收与回滚。当用户说「部署」「发布上线」「更新线上」「推一个新版本上去」「线上出问题了要回滚」时使用。不适用于首次建机、DNS/证书首次签发、云安全组与网络策略变更。
---

# 更新部署 SOP

一套已经跑通并验证过的流程。核心思路只有三条，先记住它们再动手：

1. **镜像在本机构建，宿主机只 load**。服务器上不编译、不 `git pull`、不跑 `npm ci`，避免架构/网络/依赖漂移。
2. **改文件用 `up --force-recreate`，别 `docker cp`**。`/etc/caddy/Caddyfile` 是 bind mount 的只读文件，容器内替换必失败。
3. **每个有风险的动作先留回滚点**。打 `rollback-<时间戳>` tag、备份配置到 releases 目录，再动线上。

所有具体地址、IP、密码、密钥都不写在这里。取值来源见第 0 步。

## 0. 参数来源（每次开始前先解析，不要猜也不要在回复里复述）

按下表解析本次目标环境的值。**任何值都只从下面这些位置读，禁止从对话记忆或上一次日志抄**——历史上就因为凭记忆复述口令导致用户登录失败。

| 变量 | 来源 | 备注 |
| --- | --- | --- |
| `SSH_TARGET` | 用户的部署约定 / 本机 `~/.ssh/config` 的 host 别名 | 需要 root 或具备 docker 权限的用户 |
| `REMOTE_DIR` | 同上，默认 `/opt/travel` | 服务器上的项目根目录 |
| `COMPOSE_PROJECT` | `compose.yaml` 顶部的 `name:` | 与仓库保持一致，换名会看不到旧数据卷 |
| `SITE_ADDRESS` | 服务器 `deploy/settings.env` | 域名或公网 IPv4，不带 scheme |
| `SITE_USER` / `SITE_PASSWORD` | `settings.env` 的 `SITE_PASSWORD_HASH` 与 `deploy/entry/password.env`（若有） | 验收必须用**实际 hash 对应的明文**；拿不准就逐个实测，见第 6 步 |

```powershell
# 一次性读出服务器上的入口配置（只看键名和状态，避免把密钥打印到聊天里）
$s = @'
set -e
cd /opt/travel
grep -E '^(SITE_|CADDY_CONFIG_FILE|WEB_BIND|WEB_HTTP_PORT|WEB_HTTPS_PORT)' deploy/settings.env
echo "--- entry files ---"; ls -l deploy/entry 2>/dev/null || true
echo "--- images ---"; docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep travel-web
echo "--- releases ---"; ls -1 releases 2>/dev/null || true
'@
$p = Join-Path $env:TEMP 'sop_read.sh'
$s -replace "`r`n","`n" | Set-Content $p -Encoding ascii -NoNewline
Start-Process ssh -ArgumentList '<SSH_TARGET>','bash -s' -RedirectStandardInput $p -NoNewWindow -Wait `
  -RedirectStandardOutput (Join-Path $env:TEMP 'sop_read.out')
Get-Content (Join-Path $env:TEMP 'sop_read.out') -Raw
```

> 口令对不上时不要重发口令，直接告诉用户「我需要重新核对」，然后按第 6 步实测哪个明文能通。

## 1. 环境与前置检查（本机，Windows PowerShell 5.1）

```powershell
docker info --format '{{.ServerVersion}} {{.OSType}} {{.NCPU}} {{.MemTotal}}'   # 必须 linux 引擎
docker compose version
git status --short          # 确认待部署改动的范围
```

Docker 没起来就 `docker desktop start`，然后轮询 `docker info` 直到成功，不要盲等固定秒数。

同时确认这几个**不显眼但会导致线上挂掉**的点：

- `deploy/Dockerfile` 的 `api` 阶段必须整体 `COPY src/utils ./src/utils`。`server/` 与 `src/utils/` 互相引用（如 `ledger.js` 引用 `currency.js`），只复制个别文件会让 API 容器启动即 `ERR_MODULE_NOT_FOUND`。
- `deploy/${CADDY_CONFIG_FILE}` 必须存在：域名/本机用 `Caddyfile`，IP + HTTPS 必须用 `Caddyfile.ip`（额外需要 `default_sni` + ACME `profile shortlived`，否则 IP 证书签不下来）。
- `Web` 镜像的 `VITE_AMAP_KEY` 是**构建参数**，改了浏览器端 Key 必须重建 web 镜像，只改 env 无效。
- `src/router/index.js` 是 `createWebHistory()`，Caddyfile 必须有 `try_files {path} /index.html`，否则深链刷新 404。

## 2. 构建（本机）

```powershell
cd <项目根>
npm run lint -- --max-warnings 0
npm run build                     # 内含 scripts/check-bundle.mjs 体积预算校验
docker compose -p travel-accept --env-file deploy/settings.env config --quiet
docker build -q --target web -t travel-web-frontend:local --build-arg VITE_AMAP_KEY=$env:VITE_AMAP_KEY -f deploy/Dockerfile .
docker build -q --target api -t travel-web-api:local  -f deploy/Dockerfile .
docker build -q --target chat -t travel-web-chat:local -f deploy/Dockerfile .
```

- 三个 target 共用一个 Dockerfile、同一个 context，缓存能跨 target 复用。
- 只想快速出 web 时单独 build `--target web`。
- 用 `docker build` 显式带 `-t`，不要依赖 compose 的隐式命名，后面打 tag / 存档都以这名字为准。
- 看完 `docker build` 的输出后立刻给镜像打版本 tag 和回滚 tag（第 5 步），别拖到后面。

## 3. 传镜像

不要用 scp + gzip + tar 那套：本机常见缺 `scp`/`zstd`，Windows 的 OpenSSH **控制台 stdin 是文本模式**，二进制 `0x0A` 会被改写，压缩包到对面就坏了。

稳妥做法是**不压缩的原始 tar，用文件重定向喂 stdin**：

```powershell
# 1) 存档
docker save travel-web-frontend:local travel-web-api:local travel-web-chat:local `
  -o $env:TEMP\travel-images.tar
(Get-FileHash $env:TEMP\travel-images.tar -Algorithm SHA256).Hash.ToLower()

# 2) 走 ssh 流式写入（Start-Process -RedirectStandardInput 以文件句柄喂，二进制安全）
Start-Process ssh -ArgumentList '<SSH_TARGET>','cat > /root/.travel-images.tar' -NoNewWindow -Wait `
  -RedirectStandardInput $env:TEMP\travel-images.tar

# 3) 对面校验 hash，必须与本机一致
ssh <SSH_TARGET> "sha256sum /root/.travel-images.tar"
```

hash 不一致时**不要试图修复或续传**，删掉重传。一致才继续 —— 但注意 `docker load` 会把 `:local` 指向新镜像，**所以要先把第 5 步的 rollback tag 打完，再 load**：

```bash
# 先按第 5 步打 rollback-<TS>（此时 :local 仍是线上旧版本）
ssh <SSH_TARGET> 'docker load -i /root/.travel-images.tar && rm -f /root/.travel-images.tar'
```

体积参考：前端 ~137 MB、API ~677 MB、chat ~22 MB，合计 tar 约 160 MB；一次传完即可。

## 4. 同步配置

只同步真正需要的几个文件，**不要整目录 rsync**（`deploy/` 下有本机测试记录、旧 tar 包）。

```powershell
# 建议用重定向而不是命令行内联，避免 PowerShell 对引号/括号的二次解析
$files = 'compose.yaml','compose.override.yaml','deploy/Caddyfile.ip','deploy/settings.env'
```

- 服务器上 `deploy/settings.env` 是**权威凭据来源**，本机同名文件通常不含生产口令。除非明确要改某个值，否则**不要覆盖**。
- `compose.override.yaml`（例如给容器加 `extra_hosts`）优先保留服务器现有版本。
- 交付前删掉 `deploy/*.local`：里面的 `access.local` / `share-smoke.local` 曾含明文入口口令和分享令牌。

## 5. 回滚点（动线上之前）

```bash
TS=$(date +%Y%m%d-%H%M%S)
REL=/opt/travel/releases/$TS
mkdir -p $REL && chmod 700 $REL
cd /opt/travel
cp compose.yaml compose.override.yaml deploy/Caddyfile.ip deploy/settings.env $REL/ 2>/dev/null || true
cp deploy/*.tar $REL/ 2>/dev/null || true     # 顺手把上一次的镜像 tar 归到历史 release 里
echo $REL > $REL/release-path

# 前提：此刻 travel-web-*:local 仍指向【线上正在跑的旧版本】
for s in frontend api chat; do
  docker tag travel-web-$s:local travel-web-$s:rollback-$TS
  docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep "travel-web-$s:\(local\|rollback-\)"
done
```

关键顺序：**打 rollback tag 必须在「把新镜像 tag 成 `local`」之前**。检查输出里 `rollback-<TS>` 与 `local` 应为同一个 ID（都指向旧版本）；若两者不同、且 `local` 已是新版，说明顺序做反了，回滚目标丢失，只能从更早的 `releases/` 里重新 `docker load`。

本机构建后镜像名就是 `travel-web-<svc>:local`，传到服务器 `docker load` 会直接覆盖 `local` 指向 —— **所以 `docker load` 之前必须先完成上面这段打 tag**，顺序是：传完先打 rollback tag → 再 `docker load` → 再 `up -d --no-build`。

## 6. 上线与验收

```bash
cd /opt/travel
docker compose -p travel-web --env-file deploy/settings.env up -d --no-build --wait
docker compose -p travel-web --env-file deploy/settings.env images      # 核对：每个服务的 IMAGE ID 必须等于本次新镜像
docker compose -p travel-web --env-file deploy/settings.env ps
```

`--wait` 会等 healthcheck。**不要用 `down -v`**：`shares`、`collaboration`、`chat_history`、`caddy_data`、`caddy_config` 都是命名卷，清掉等于删数据；普通 `down` 会保留。

### 坑：`up -d` 可能不重建服务（已实际踩到）

容器上带着 `com.docker.compose.image` 标签，记录的是**镜像 ID**。`docker load` 同名 tag 后镜像 ID 变了，但 Compose 判断「配置没变」时会输出 `Container ... Running` 并跳过重建，于是容器继续跑旧 ID，而 `images` 里已经显示新的。

- 症状：`up -d` 顺利结束，`ps` 三服务都是 Up，但 `compose images` 的 IMAGE ID 与容器实际 `docker inspect <c> --format '{{.Image}}'` 不一致。
- 本次 web 因为 Caddyfile/端口等变化被正常重建，**api 和 chat 没被重建**，看起来「部署成功」实际跑的还是旧镜像。
- 对策：部署前就预期到这一点，`up -d` 之后**必须先跑 `compose images` 并与新镜像 ID 逐项对比**；不一致时补一次

```bash
docker compose -p travel-web --env-file deploy/settings.env up -d --no-build --force-recreate --no-deps --wait api chat
```

保险做法是镜像有更新时直接带 `--force-recreate`。注意它会连带重启没变的服务，`--no-deps` + 只点名变更的服务可以缩小影响面。

以下是**必须逐条实测**的验收（全部本机执行，`$U`/`$P` 用第 0 步解析出的真实值，别回显到聊天）：

```powershell
$U = 'guest'; $P = '<实际能通的明文>'
$base = 'https://<SITE_ADDRESS>'

# a) 入口可用（先确认口令本身对不对，再谈别的）
curl.exe -s -o NUL -w "auth  page=%{http_code}`n" -u "$U:$P" "$base/"
curl.exe -s -o NUL -w "auth  api =%{http_code}`n" -u "$U:$P" "$base/api/health"

# b) 拒绝匿名（页面/API/聊天历史都应为 401）
curl.exe -s -o NUL -w "anon  page=%{http_code}`n" "$base/"
curl.exe -s -o NUL -w "anon  api =%{http_code}`n" "$base/api/health"

# c) 深链刷新（SPA fallback）
foreach ($r in '/tickets','/attractions','/soundscape','/login','/timel','/offline.html','/favicon.svg') {
  curl.exe -s -o NUL -w "$r %{http_code}`n" -u "$U:$P" "$base$r"
}

# d) 静态资源指纹与体积（与 dist 对照，确认是新构建）
curl.exe -s -u "$U:$P" "$base/" | Select-String -Pattern 'assets/index-[A-Za-z0-9_-]+\.js'
curl.exe -s -o NUL -w "js %{http_code} %{size_download}`n" -u "$U:$P" "$base/assets/<上一步的js>"
```

```powershell
# e) 服务端契约
$body = '{"message":"ping","model":"deepseek-chat","stream":false}'
$f = Join-Path $env:TEMP 'probe.json'; [IO.File]::WriteAllText($f, $body)
curl.exe -s -o NUL -w "ai-ok      =%{http_code}`n" -u "$U:$P" -H 'Content-Type: application/json' --data-binary "@$f" "$base/api/ai/chat"
$body = '{"message":""}'                       # 空串触发 1..2000 长度校验
[IO.File]::WriteAllText($f, $body)
curl.exe -s -o NUL -w "ai-validate=%{http_code}`n" -u "$U:$P" -H 'Content-Type: application/json' --data-binary "@$f" "$base/api/ai/chat"
curl.exe -s -o NUL -w "share-404  =%{http_code}`n" -u "$U:$P" "$base/api/shares/nonexistent"
curl.exe -s -o NUL -w "history    =%{http_code}`n" -u "$U:$P" "$base/history?room=general"
```

- `/api/ai/chat` 的入参是 `{ message, model, systemPrompt, structured, stream }`，**不是** OpenAI 的 `messages` 数组；客户端传错形状只会拿到 400，看起来像「接口坏了」。
- 期望：`ai-validate=400`（校验生效）、`ai-ok=200`（上游可达）、`share-404=404`、`history=400`（缺鉴权参数，说明请求确实打到了 Go 服务）。`ai-ok` 若为 504，按第 8 步的连通性排查走，别改代码。
- `/ws` 带升级头返回 **401** 是正常：聊天 token 由 Node 在登录后签发，裸 basic_auth 不算鉴权。判断标准是「打到 chat 服务并返回 401」，不是 200。
- `curl.exe` 传中文 JSON 用 `-d` 会被转码，一律 `--data-binary @file`。
- 验收结论里**不要贴出通行的判定口令**。用户问口令时，从 `deploy/entry/password.env` 或让用户自定后重设。

### 入口口令不一致时的处理

`SITE_PASSWORD_HASH` 与 `entry/password.env` 的明文是两次独立生成的产物，极易对不上。正确做法：

1. 用 `curl -u user:候选明文` 逐个实测，**以 200 的那个为准**。
2. 若要统一：让用户给明文 → `docker run --rm -it caddy:2-alpine caddy hash-password` 生成 hash（**单引号**包裹写入 `settings.env`，否则 `$` 被 Compose 展开）→ 同步写 `entry/password.env`（`chmod 600`）→ 重建 web。
3. 重建 web 时若报 `device or resource busy`：说明在替换 bind mount 文件，改用 `docker compose up -d --no-build --force-recreate --no-deps --wait web`。

## 7. 回滚

```bash
cd /opt/travel
for s in frontend api chat; do docker tag travel-web-$s:rollback-<TS> travel-web-$s:local; done
# 需要时再从 releases/<TS>/ 恢复 compose.yaml / compose.override.yaml / Caddyfile.ip / settings.env
docker compose -p travel-web --env-file deploy/settings.env up -d --no-build --wait
```

只回滚单个服务也一样，把对应 `travel-web-<svc>:local` 指回去即可。

## 8. 常见故障对照

| 现象 | 原因 | 处置 |
| --- | --- | --- |
| api 容器一直 restart，日志 `ERR_MODULE_NOT_FOUND` | Dockerfile api 阶段没整体复制 `src/utils` | 改 Dockerfile 后重建 api，重传重载 |
| 页面 401 但用户确信口令对 | 复述了错误的明文 | 按第 6 步实测选 200 的那个 |
| 深链 404 / 白屏 | 少了 SPA `try_files`，或 `CADDY_CONFIG_FILE` 指错文件 | 检查 Caddyfile 与 env |
| 证书签发失败 / 浏览器不认 | 用 IP 但配置指向域名版 `Caddyfile`，或缺 `default_sni` | 换 `Caddyfile.ip` 并重建 web |
| 替换 Caddyfile 报 `device or resource busy` | 在容器内替换 bind mount | 用 `--force-recreate` 重建 web |
| AI 接口 504 / `UND_ERR_CONNECT_TIMEOUT` | 从**容器内**探测上游，确认是出网被拦还是应用 bug | 见下 |
| 入口出现意料之外的账号仍可登录 | Caddyfile 里被塞了硬编码 `basic_auth` 条目 | 用仓库版本覆盖并重建 web，然后逐个账号验证 |
| `up -d` 后 `ps` 全 Up，但 `compose images` 的 ID 与容器不一致 | Compose 认为配置没变，跳过重建，容器仍在旧镜像 ID 上 | 见第 6 步「坑：`up -d` 可能不重建服务」，补 `--force-recreate --no-deps` |

AI/地图上游排障（从 api 容器内探测，不暴露密钥）：

```bash
docker compose -p travel-web --env-file deploy/settings.env exec -T api node -e "for (const u of [process.env.AI_API_ENDPOINT,'https://webapi.amap.com/maps','https://restapi.amap.com/v3/log/init']) fetch(u,{signal:AbortSignal.timeout(8000)}).then(r=>console.log(new URL(u).host,r.status)).catch(e=>console.log(new URL(u).host,e.cause?.code||e.name))"
```

容器内与宿主机 `curl` 都超时、而开发机能通 → 是服务器出网被安全组/NAT/ACL 拦截，**属于云控制台操作，代码层面无解**，如实上报给用户去放行。401/405 说明链路通，问题在鉴权或应用。容器的 healthcheck 只证明进程活着，不能证明上游可用。

## 9. 安全红线

- `deploy/settings.env`、`deploy/entry/*`、`deploy/*.local` **永远不进仓库、不进交付包**；`.gitignore` 已覆盖 `deploy/settings.env` 与 `deploy/*.tar`。
- 每次上线前抽查 git 历史是否混入过密钥：`git log -S'<密钥片段>' --oneline`，以及 `git ls-files deploy`。
- 服务器上 `deploy/` 与 `releases/` 权限 700，口令文件 600。
- 换入口口令后，旧 hash 备份改名（如 `settings.env.before-entry-reset`）留在 release 目录，**不要**再写进任何对外文档。
- 交付材料里不出现真实地址/口令：需要示例就用 `SITE_ADDRESS`、`<明文>` 这类占位符。

## 10. 收尾清单

- [ ] 本地 `npm run lint`、`npm run build`、`node scripts/check-imports.mjs` 通过
- [ ] 三个镜像已在服务器 load，`docker images` 里 `:local` 指向新 ID
- [ ] 旧镜像已打 `rollback-<TS>` tag，配置已备份到 `releases/<TS>/`
- [ ] `compose ps` 三服务 Up，api healthy
- [ ] 第 6 步验收 a–e 全部符合预期
- [ ] 仓库里的部署相关改动已提交（`deploy/Dockerfile`、`deploy/Caddyfile.ip` 等），或因用户明确要求而未提交并已告知
- [ ] 本机临时产物（`$env:TEMP\*.tar`、临时 `.sh`）已清理
- [ ] 向用户汇报：结论、实际入口（地址从用户处确认后再给）、仍待处理的外部依赖（如出网策略）
