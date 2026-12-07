# 可靠性与 AI 规划深化

这次改动覆盖 P0～P4。原有文件模式仍支持本地演示；设置 `DATABASE_URL` 后启用 PostgreSQL 事务和聊天持久化确认。生产 Compose 使用数据库模式。不能在数据库不可用时自动退回文件模式，否则会产生两份不一致的数据。

## 实现与边界

| 项目 | 实现 | 明确边界 |
|---|---|---|
| P0 故障实验 | 两个独立 Node 进程、100 并发幂等请求、提交后响应截断、进程终止重启、事务回滚 | 本机实验，不代表公网容量 |
| P1 协作事务 | 账号与会话关系表、旅行 JSONB、账本唯一键；事务内鉴权、行程锁、版本校验；提交后释放 HTTP 响应与撤权通知 | 旅行内成员、任务仍为聚合 JSONB；账号操作使用共享/独占事务锁，尚未追求大规模账号吞吐 |
| P2 聊天恢复 | 房间序列号在事务提交顺序内生成；唯一键跨重启去重；提交后回执；4 个持久化 worker、有界队列、分页补收 | 单个 Go 实例负责实时广播；多个 Go 实例没有跨实例广播总线；固定公共房间仍为演示身份 |
| P3 AI 约束 | 专用服务端接口、结构校验、未知值标记、确定性顺延、最多两轮模型修复、小规模精确顺序优化器 | 交通/票价/开放时间来自模型或调用方估算，不是已核实的实时事实；不自动覆盖用户行程 |
| P4 质量闭环 | 内部指标、隔离账号业务探测、过期检测、数据库集成测试、Go race、核心浏览器验收 CI | 同机探测不能覆盖整机失联；生产外部探测需另选主机部署 |

聊天室 `durable=true` 表示数据库已提交，页面显示“服务器已保存”；不是其他成员已读。客户端可以重试，数据库去重实现持久化幂等，不声称网络端到端 exactly-once。当前数据库消息不自动删除，去重记录随消息保存；应按实际容量制定保留政策后再开启清理。超过客户端一次补收上限（100 页）会明确报错，不悄悄截断。

成员移除后的 Go 通知在协作事务提交后发送，仍为尽力通知；失败时旧令牌最多在原有 15 分钟有效期内可用。内存黑名单不会因本次数据库消息迁移而自动持久化。

## 本机验证

```powershell
docker compose -f compose.reliability.yaml up -d --wait
$env:DATABASE_URL='postgres://travel:local-test-only@127.0.0.1:55432/travel_test?sslmode=disable'
npm run test:integration
npm run test:reliability
npm run evaluate:itinerary
npm test
npm run lint -- --max-warnings 0
npm run build
python -m unittest discover -s monitoring -p 'test_*.py'
```

真实聊天进程测试还需要先构建 Go 可执行文件，并将绝对路径放入 `CHAT_BINARY`；未配置会明确跳过这项测试。Go 数据库测试需设置 `TEST_DATABASE_URL`，在 `go-chat-server` 下运行 `go test -race ./...` 和 `go vet ./...`。CI 已配置这些环境，不能将本地测试通过视为远程 CI 已通过。

`logs/reliability/latest.json` 保存 SHA、工作区是否有未提交改动、机器、并发耗时、P95 和测试输出。`itinerary.json` 是 50 个固定场景的规则实验，不是线上模型评测；原始、修复后、优化后各自的可用样本分母不同，不可把拒绝不可行方案解释为成功率提高。

## 迁移和恢复

1. 暂停旧 Node/Go 服务写入，备份协作 JSON 目录、聊天 JSONL 目录及当前构建版本。原目录不删除。
2. 启动 PostgreSQL，设置 `DATABASE_URL`。目标数据库必须为空，禁止对现有业务数据库直接导入。
3. 执行 `npm run migrate:collaboration -- <旧协作目录>`。全部协作数据在一个事务内导入；重复执行会拒绝覆盖非空目标。
4. 设置 `CHAT_HISTORY_DIR` 指向旧聊天目录，执行聊天可执行文件 `--import-history`。逐条幂等导入，保留原时间；遇到损坏记录停止，修复后可重试。导入过程不启动监听端口。
5. 核对账号、会话、旅行、成员、版本和账本金额，再将新服务切到数据库。先用隔离账号运行业务探测和双浏览器验收。
6. 用 `pg_dump` 导出新数据库，再向一个独立空数据库恢复，比较行数与账本金额。恢复演练不能指向正在运行的数据库。

切换后若已有新写入，不能简单回滚到旧 JSON：那会丢失新数据。需要暂停写入，恢复相应数据库备份并使用兼容数据库的版本，或先完成显式反向迁移。迁移脚本不会实施生产切换。

## AI 接口

- `POST /api/ai/itinerary`：接收目的地、日期、总预算、人数、偏好、节奏。服务端拥有提示词；返回 `days`、`validation`、`generation`。无法消解的硬冲突返回 422，格式失败返回 502，整个多轮过程共用超时与取消信号。
- `POST /api/ai/optimize-day`：接收 `activities` 和完整整数分钟 `matrix`；支持 2～20 项活动（8 项以内精确搜索，较大规模使用有界启发式），首站不变，尊重锁定时间和开放区间，返回待确认的 `proposal`，不可行时返回空方案。交通矩阵由调用方提供，不推测地理距离。
- `validation.unknown` 记录缺失信息；零硬冲突不代表实地可执行。模型提供的信息统一标记 `estimated=true`，不接受模型伪造的核实来源。
- 模型计量返回实际上游 token 计数。费用需要结合实际提供商账单单价核算，代码不虚构费用。

## 业务监控

使用隔离账号配置 `SYNTHETIC_PHONE`、`SYNTHETIC_PASSWORD`，运行 `docker compose --profile monitoring ... up -d`。探测服务每 5 分钟完成协作留言写入回读和删除、账本幂等回放、两个 WebSocket 连接的持久化消息收发。消息保存在专用房间，不混入用户空间。

监控服务配置 `SYNTHETIC_URL=http://synthetic:8091/`（同 Compose 网络）后显示业务探测结果。超过 11 分钟未更新会判为失败。`SYNTHETIC_AI=1` 才开启真实 AI 探测，每进程每天最多一次（包括失败）；重启会重置计时，因此不要把此开关用于严格的费用配额控制。

Node 指标为 `/api/internal/metrics`，要求至少 16 字节的 `MONITOR_SECRET` 和 `X-Monitor-Secret` 请求头。只包含计数和耗时桶，不包含账号、令牌或消息内容。该接口及探测状态端口应保持内网访问。

Go 指标为 `/internal/metrics`，使用 `X-Chat-Admin-Secret`：持久化确认数、写入失败、队列拒绝、历史读取失败和确认耗时总量。业务探测失败会标明认证、协作、账本、聊天或 AI 阶段。
