# Soma Ops

`services/soma-ops` 是自包含的 Soma 商业化运营服务端。它提供真实 PostgreSQL 账本、手机号登录、充值/案例订单、微信支付 API v3 webhook、邀请与活动奖励，以及超级管理员运营后台 API 和随服务部署的管理前端。管理前端位于 `admin/`，容器运行时通过 `/admin/` 提供。

当前技术栈：Node.js 24、TypeScript、Fastify 5、PostgreSQL 16、`pg`、Zod、Pino、`@fastify/cookie`、`@fastify/rate-limit`、`@fastify/helmet`。迁移是普通 SQL，不使用 Prisma。

## 快速启动

### 本地 Node 进程

```powershell
cd services/soma-ops
Copy-Item .env.example .env
# 修改 .env 中至少 POSTGRES_PASSWORD、DATABASE_URL、OTP_PEPPER
npm ci
docker compose up -d postgres
npm run db:migrate
npm run db:seed

$env:ADMIN_EMAIL = "admin@example.com"
npm run admin:create
# 终端会要求隐藏输入管理员口令两次；不要把口令写进命令参数。

npm run dev
```

服务默认监听 `http://127.0.0.1:8088`，管理后台在 `http://127.0.0.1:8088/admin/`。PowerShell 进程环境中已有的变量优先于 `.env`。`npm run dev`、`db:*`、`admin:create` 和 `start` 使用 Node 24 的 `--env-file-if-exists=.env`。

### Docker Compose 全栈

```powershell
cd services/soma-ops
Copy-Item .env.example .env
# 修改 POSTGRES_PASSWORD、DATABASE_URL、OTP_PEPPER；生产环境设置 NODE_ENV=production
# 并保持 COOKIE_SECURE 未设置或设为 true（生产环境设置为 false 会拒绝启动）
docker compose up -d --build
docker compose ps

docker compose exec -e ADMIN_EMAIL=admin@example.com `
  -e ADMIN_DISPLAY_NAME="Soma Administrator" `
  soma-ops node dist/scripts/create-admin.js
# 终端会要求隐藏输入管理员口令两次；不要把口令写进命令参数。

Invoke-RestMethod http://127.0.0.1:8088/healthz
```

`soma-ops` 容器启动时依次执行迁移、幂等 seed、API 服务。PostgreSQL 数据保存在命名卷 `soma_ops_pgdata` 中。数据库只 seed 运营配置，不创建用户、余额、订单或支付记录。

## 数据库与迁移

迁移文件按文件名排序并在事务中执行，校验和记录在 `soma_schema_migrations`。已执行迁移被修改会拒绝启动。种子只写入 `trial`、`commerce`、`support`、`announcement`、`customer_service`、`feature_flags`、`site` 七组 `system_settings`；若某组配置尚无版本历史，seed 会把当前真实值写成 version 1 基线，后续运营修改和回滚都可以追溯到它。

上线前必须在目标数据库执行 `npm run db:migrate`。涉及模型待结算、部分退款、欠点冻结、1.4 功能开关、价格版本和日对账的迁移 `033`–`041` 不可跳过，也不要在代码已切换后延迟执行。

```powershell
npm run db:migrate
npm run db:seed
```

核心表：

`users`、`phone_verifications`、`auth_sessions`、`devices`、`credit_accounts`、`credit_ledger`、`model_prices`、`model_price_versions`、`usage_reservations`、`usage_records`、`cost_events`、`credit_packages`、`orders`、`order_refunds`、`payment_events`、`case_products`、`case_entitlements`、`invite_codes`、`invite_redemptions`、`campaigns`、`campaign_rewards`、`admin_users`、`admin_sessions`、`audit_logs`、`system_settings`、`system_setting_versions`、`billing_reconciliation_runs`。

辅助表：`soma_schema_migrations`、`idempotency_keys`。

金额使用 `BIGINT` 最小货币单位（分），积分使用 `BIGINT` 点数；所有时间使用 `TIMESTAMPTZ`，不存浮点金额。

## 测试

单元测试不需要数据库：

```powershell
npm run typecheck
npm run test:unit
```

集成测试必须使用专用 PostgreSQL，启动时会执行 `DROP SCHEMA public CASCADE`。绝对不要指向开发或生产库。

```powershell
docker run --name soma-ops-test-postgres `
  -e POSTGRES_USER=soma `
  -e POSTGRES_PASSWORD=soma_test_password `
  -e POSTGRES_DB=soma_ops_test `
  -p 55432:5432 -d postgres:16-alpine

$env:TEST_DATABASE_URL = "postgres://soma:soma_test_password@127.0.0.1:55432/soma_ops_test"
npm run test:integration
npm test
```

覆盖范围包括：OTP 哈希与会话、管理员未授权/角色限制、人工调账审计与幂等、余额不足、账本 append-only、重复及并发支付回调、支付金额不符、点数与付费案例只授予一次、支付建单失败恢复、过期关单与查单补偿、退款先于支付、部分退款累计与重复回调、人工退款跨幂等键重放、欠点冻结/核销、模型预授权、待结算人工处理、上游 usage 缺失或无效、`payment_fee` 成本、免费领取、邀请/活动规则、封禁、运营 CRUD、`sms_not_configured` 与 `payment_not_configured`。

## PostgreSQL 备份与恢复演练

备份使用 PostgreSQL custom format，再用 AES-256-GCM 加密；写入临时文件后原子发布，同时生成 SHA-256 校验文件、元数据清单和成功/失败状态。备份目录使用单实例锁，默认保留最近 30 份且不超过 30 天。口令来自单独权限文件，不写入清单或日志。

宿主机可通过 Docker CLI 在 PostgreSQL 容器内调用 `pg_dump`；生产 compose 也提供独立的 `backup` profile，在备份容器内直接连接 PostgreSQL，不需要把 Docker socket 挂进业务容器。

```powershell
cd services/soma-ops
$env:SOMA_BACKUP_PASSPHRASE_FILE = "D:\secure\soma-backup-passphrase.txt"
npm run db:backup -- --container soma-ops-postgres-1 --database soma_ops --user soma --output D:\secure\soma-backups
```

生产容器方式：

```bash
docker compose build backup
docker compose --profile backup run --rm backup
```

每 4 小时 systemd timer 和安装说明见 `deploy/README.md`。生产已安装 timer 并完成同机恢复、离站推送、离站读回和隔离库恢复；独立 PITR 链由 `deploy/pitr/` 提供，已部署 `pg_receivewal`、加密 WAL 上传、每日基础备份、双通道告警和真实隔离恢复演练。

恢复演练只使用隔离数据库，不触碰 `soma_ops`。脚本会创建源库、写入 1,000 行、备份、恢复到目标库、校验行数并清理：

```powershell
npm run db:backup:drill -- --container soma-ops-test-postgres --user soma --passphrase-file D:\secure\soma-backup-passphrase.txt --report D:\secure\soma-backup-drill.json
```

对真实备份做完整性或恢复校验：

```powershell
npm run db:backup:verify -- --archive D:\secure\soma-backups\<name>.soma-pgbackup --passphrase-file D:\secure\soma-backup-passphrase.txt
npm run db:backup:check -- --output D:\secure\soma-backups --max-age-hours 36
npm run db:backup:restore-verify -- --archive D:\secure\soma-backups\<name>.soma-pgbackup --passphrase-file D:\secure\soma-backup-passphrase.txt
```

`restore-verify` 会把真实备份恢复到同一 PostgreSQL 服务上的临时库，核对 public 表数量，并删除临时库；需要 `DATABASE_URL` 具备建库/删库权限。

证据边界：脚本和本地演练只能证明“备份制品可认证解密并恢复到新数据库”。生产部署还应自行配置离站备份、告警和定期恢复演练。

## 管理员 MFA

运营后台支持标准 TOTP 二次验证。登录时密码通过后只返回一个 5 分钟挑战，不创建管理员会话；输入正确的 6 位动态码后才创建会话。绑定接口只在确认时展示一次密钥，数据库保存的是 AES-256-GCM 加密信封。生产必须配置独立的 `ADMIN_MFA_ENCRYPTION_KEY`（至少 32 字符），不能用 OTP 或其他用途的密钥代替。

管理员在后台“安全与 MFA”页面开始绑定，将密钥加入任意 TOTP 身份验证器，再输入当前动态码确认。同一动态码不能重复用于登录或禁用操作；验证失败 5 次后挑战失效。

如果管理员丢失身份验证器，可在服务器上使用密码确认后重置 MFA，并立即撤销该管理员的全部会话：

```powershell
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "the-current-admin-password"
$env:ADMIN_MFA_RESET_CONFIRM = "RESET_ADMIN_MFA"
npm run admin:mfa:reset
```

重置命令只清除 MFA 状态和会话，不修改密码；日志只输出事件、邮箱和撤销会话数，不输出密钥或密码。

## API 契约

统一错误格式：

```json
{
  "error": {
    "code": "machine_readable_code",
    "message": "Human-readable message",
    "details": null,
    "requestId": "uuid"
  }
}
```

用户业务写接口使用 `Idempotency-Key` 请求头。相同 key 与相同请求体重放原响应；相同 key 配不同请求返回 `409 idempotency_key_reuse`。免费案例领取使用 `(user_id, case_product_id)` 唯一约束保证幂等。支付 webhook 使用 `(provider, provider_event_id)` 唯一事件保证幂等。

### 公共 / 用户

- `GET /healthz`、`GET /readyz`
- `POST /v1/auth/phone/code`，发送验证码，返回 `202`
- `POST /v1/auth/phone/verify`，校验验证码并创建会话；新建用户按数据库 `trial` 配置发放试用点数
- `GET /v1/auth/session`、`POST /v1/auth/logout`
- `POST /v1/devices/register`
- `GET /v1/me`、`/v1/me/balance`、`/v1/me/ledger`、`/v1/me/orders`、`/v1/me/cases`、`/v1/me/usage`
- `GET /v1/catalog/packages`、`/v1/catalog/cases`、`/v1/catalog/cases/:slug`、`/v1/catalog/campaigns`
- `POST /v1/orders`，创建充值包或付费案例订单；未配置真实支付时返回 `503 payment_not_configured`
- `GET /v1/orders/:id`
- `POST /v1/cases/:id/claim-free`，仅免费案例可领取
- `POST /v1/invites/redeem`，邀请奖励配置来自 `invite_codes`
- `POST /v1/campaigns/:id/claim`，活动规则/预算/奖励配置来自 `campaigns`

用户侧订单与账本只返回公开字段，不回显管理员内部原因或外部退款参考号。

### 内部计费

- `POST /v1/internal/usage-charges`
- 必须提供 `x-internal-token` 和 `Idempotency-Key`
- 价格、缓存输入价、输出价和倍率来自 `model_prices`
- 已交付的调用按真实 usage 记账；余额不足时仍写 `usage_records` 并允许扣成负余额，之后的新请求返回 `402 insufficient_balance`，充值后自动恢复
- 本服务直接代理 OpenAI 兼容的上游模型请求，并在转发前完成鉴权、余额校验、并发限制与熔断

### 支付 webhook

- `POST /v1/webhooks/wechat/pay`
- 微信 API v3 请求头验签：`wechatpay-timestamp`、`wechatpay-nonce`、`wechatpay-signature`、`wechatpay-serial`
- 使用 AES-256-GCM API v3 key 解密 resource
- 校验商户号、AppID、签名时间窗和订单金额
- 支付成功重复或并发回调只入账一次
- 只信任签名 `REFUND.SUCCESS` 回调中的 `refund_id`、`out_refund_no` 与该笔 `amount.refund`；按退款单号幂等登记，支持多次部分退款累计
- 微信商户订单号查单接口不提供可靠的逐笔退款身份，查单只接受支付成功/关闭；查单结果出现退款状态或退款字段时不做自动冲正
- 缺少退款金额或退款身份的退款回调进入 `refund_review`，由管理员核对后登记；本服务不调用微信退款 API
- 支付成功时按 `commerce.paymentFeeBps` 记录一次 `payment_fee` 成本事件，重复回调不会重复计提

### 管理端

登录与会话：

- `POST /v1/admin/auth/login`，5 次/15 分钟限流
- `GET /v1/admin/auth/session`
- `POST /v1/admin/auth/logout`

读取（`super_admin`、`operator`、`read_only` 均可）：

- `GET /v1/admin/dashboard`，返回 `{ metrics, runtime }`；`metrics` 只包含真实聚合且无数据为 `0`，`runtime` 只暴露短信、支付、模型网关和双通道告警的配置状态，不返回密钥、地址或端点
- `GET /v1/admin/users`、`GET /v1/admin/users/:id`
- `GET /v1/admin/orders`、`GET /v1/admin/orders/:id`
- `GET /v1/admin/payment-events`
- `GET /v1/admin/payment-events/:id`（只读详情，带关联订单摘要）
- `GET /v1/admin/growth-stats?from=&to=&bucket=day|week|month`（活动与邀请真实聚合）
- `GET /v1/admin/audit-logs`
- `GET /v1/admin/usage-records`
- `GET /v1/admin/ledger`
- `GET /v1/admin/settlements?limit=&offset=`，模型调用待结算队列与缺失 usage 状态
- `GET /v1/admin/model-economics`，收入、成本、毛利覆盖、待结算和最近 7 次计费对账
- 模型价格、充值包、案例商品、邀请码、活动、系统设置的列表/详情读取接口
- `GET /v1/admin/model-prices/:id/versions`（价格只增不改的完整版本历史）
- `GET /v1/admin/settings/:key/versions`（配置不可变版本历史）

写入（仅 `super_admin`，全部要求 `Idempotency-Key` 并写 `audit_logs`）：

- `POST /v1/admin/users/:id/ban`、`POST /v1/admin/users/:id/unban`
- `POST /v1/admin/users/:id/credit-adjustments`，原因必填；不会允许扣成负余额
- `POST /v1/admin/users/:id/billing-hold/write-off`，核销退款欠点并解除模型访问冻结
- `POST /v1/admin/users/:id/case-entitlements`
- `POST /v1/admin/users/:id/case-entitlements/:caseProductId/revoke`
- `POST /v1/admin/orders/:id/manual-refund`，需原因与外部退款参考号；可传 `refundAmountCents` 做部分退款
- `POST /v1/admin/settlements/:id/settle`，人工补录真实 usage 并结算
- `POST /v1/admin/settlements/:id/write-off`，人工核销无法结算的预授权
- `POST /v1/admin/billing-reconciliation/run`，手工执行一次计费对账并持久化结果
- `/v1/admin/model-prices` 的 POST/PATCH/DELETE
- `/v1/admin/credit-packages` 的 POST/PATCH/DELETE
- `/v1/admin/case-products` 的 POST/PATCH/DELETE
- `/v1/admin/invite-codes` 的 POST/PATCH/DELETE
- `/v1/admin/campaigns` 的 POST/PATCH/DELETE
- `/v1/admin/settings/:key` 的 PUT/DELETE
- `POST /v1/admin/settings/:key/rollback`，只能回滚到真实历史版本，并写入审计

删除商品、价格、邀请码和活动使用停用/结束语义，保留历史引用。退款按累计退款比例冲回订单已授予且当前仍存在的点数，不制造负余额；无法冲回的部分进入账户 `outstandingPoints`，冻结模型访问，并由管理员核销后解冻。只有全额退款才撤销案例权益。相同渠道退款号/外部退款单号只冲正一次。

### 活动自动审核

人工审核活动可在后台选择 `autoReviewMode`：

- `off`：保持原有行为，所有投稿进入人工队列。
- `shadow`：只计算并记录建议，不改变投稿状态、不发奖，用于观察规则准确率。
- `enforce`：只执行规则明确的结果；不确定、分档奖励、案例权益奖励、同一用户重复提交和自动发奖失败都会转人工。

自动通过必须同时满足：证据完整、风险分为 0、没有命中硬性复用信号、奖励点数不超过 `autoApproveMaxPoints`、证据说明不少于 20 个字符。只有硬性复用信号（链接、截图、已发奖设备）和缺证据会直接自动驳回；其他任何风险信号一律转人工，避免新账号或共享网络被机器误伤。自动通过仍走 `claimCampaignReward` 的预算、限额、账本和幂等校验，不会绕过任何发奖约束；系统审核写入 `system` 审计并把 `reviewed_by` 保持为空。

## 数据不变量

- `credit_ledger`、`audit_logs`、`payment_events`、`system_setting_versions`、`model_price_versions` 由数据库触发器禁止 UPDATE/DELETE；`system_setting_versions` 与 `model_price_versions` 同时禁止 TRUNCATE。
- 每次系统配置创建、更新、删除都会生成不可变版本；回滚会生成新版本并写审计，不能用默认值覆盖历史。
- 每个模型价格的创建、修改和停用都会追加完整 `model_price_versions`；扣费快照同时记录价格版本与 revision，历史扣费可解释、不可改写。
- 余额更新与账本插入在同一 PostgreSQL 事务中，并通过 `FOR UPDATE` 串行化同一账户。
- 支付成功、活动领取、邀请兑换和内部计费均通过唯一键或幂等键防止重复授予。
- 订单退款记录保存在 `order_refunds`，渠道退款号、渠道事件号、人工外部参考号分别有唯一约束；部分退款累计金额不得超过订单金额。
- 模型调用采用预付钱包语义：余额大于 0 即放行，请求前不预扣、不冻结任何点数。调用完成后按真实 usage 结算，扣费上限为当前可用余额，余额最低到 0，不足的尾差由平台核销（记录在 `usage_records.price_snapshot.meteredPoints` / `unbilledPoints`），不会出现负数或欠费。余额为 0 时下一次调用返回 402。并发上限仍由 `MODEL_GATEWAY_MAX_ACTIVE_RESERVATIONS_PER_USER`（默认 16）约束。
- 余额低于或等于 `MODEL_GATEWAY_LOW_BALANCE_THRESHOLD_POINTS`（默认 1,000 点）时，同一用户只允许 1 个在途模型请求；第二个请求返回可重试的 `429 low_balance_concurrency_limit`，不冻结、不预扣，当前请求结算后即可继续。余额高于阈值时仍按 `MODEL_GATEWAY_MAX_ACTIVE_RESERVATIONS_PER_USER` 放行。
- 上游已开始但本地 usage 缺失、响应损坏或结算失败时保留为 `pending_settlement` 等待重试，不把已完成的调用静默释放。没有记录到任何 usage 的待结算记录在 `MODEL_GATEWAY_ORPHANED_SETTLEMENT_GRACE_SECONDS`（默认 600 秒）后自动释放并写入 `orphaned_pending_settlement_without_usage` 原因。
- 点数按整笔请求向上取整一次（`ceil_per_request`），不按 token 分类分别取整。
- 每日计费对账检查账户余额与账本、用量扣点与账本、预占与结算、已付订单与充值、退款冲正与回收、挂账点数、卡住结算、缺供应商成本及负余额账户；差异写入 `billing_reconciliation_runs` 并进入告警。
- 退款欠点大于零时账户进入 `account_billing_hold`，模型调用返回 `403`，直到管理员完成核销或欠点归零。
- 订单状态由领域状态机约束：`pending_payment`、`payment_created`、`paid`、`cancelled`、`expired`、`payment_failed`、`refund_review`、`refunded`。
- 已验证的支付成功优先于乱序到达的关闭事件；退款状态不回退，也不会因后到支付再次发放权益。
- 金额不符、未知订单、无退款金额/身份的退款回调进入可查询事件/人工复核，不静默发放或冲正。

## 运营配置

价格、充值包、案例免费/付费属性、模型倍率、试用、邀请和活动奖励都存储在数据库中，通过管理 API 维护。配置的每次变更都有版本记录，后台可查询并回滚。seed 仅提供起始配置：

```json
{
  "trial": {
    "enabled": true,
    "durationDays": 3,
    "points": 10000,
    "eligibleModelKeys": ["deepseek-chat"]
  },
  "commerce": {
    "pointsPerYuan": 1000,
    "currency": "CNY",
    "orderExpiryMinutes": 30
  },
  "support": {
    "email": null,
    "responseWindowHours": 24,
    "refundPolicy": "manual_review"
  }
}
```

`trial`、`commerce`、`support`、`announcement`、`customer_service`、`feature_flags`、`site` 在管理端写入时会做 Zod 结构校验，避免破坏订单与计费流程。未知配置键返回 `400 unknown_setting`，不会写入无人消费的任意 JSON。

`customer_service` 中的 `wechatGroupQrUrl` 供桌面端「加入群聊」弹窗展示微信群二维码，运营在后台填写二维码图片的 HTTPS 地址；`wechatGroupName` 与 `wechatGroupNote` 可选。未配置 `wechatGroupQrUrl` 时，客户端仍显示该入口，点击后提示二维码暂未配置。微信群二维码通常 7 天有效，群满或过期后需要运营更换；更换时请使用新的文件名或带版本参数的 URL，避免客户端缓存旧图。执行 `settings:apply` 时，后台已配置的 `wechatGroupQrUrl` / `wechatGroupName` / `wechatGroupNote` 一律保留，不会被 JSON 覆盖；JSON 中的值只在该字段从未配置时作为初始默认值写入。

## 模型网关容量与并发

网关在创建积分预授权之前先做容量准入，默认每个进程最多 `64` 个活跃调用、`128` 个排队请求，单账户最多 `8` 个活跃调用和 `8` 个排队请求，排队超过 `15s` 返回可重试的 `503 model_gateway_saturated`；单账户排队满时返回 `429 model_gateway_user_limit`。这些限制分别由以下变量控制：

- `MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS` / `MODEL_GATEWAY_MAX_QUEUED_REQUESTS` / `MODEL_GATEWAY_QUEUE_TIMEOUT_MS`
- `MODEL_GATEWAY_MAX_CONCURRENT_REQUESTS_PER_USER` / `MODEL_GATEWAY_MAX_QUEUED_REQUESTS_PER_USER`
- `MODEL_GATEWAY_RATE_LIMIT_MAX`（每个登录用户每分钟请求数）与 `MODEL_GATEWAY_IP_RATE_LIMIT_MAX`（同一来源 IP 的保护上限）

每个上游还可以在 `MODEL_GATEWAY_UPSTREAMS` 中设置 `maxConcurrentRequests`。为了让任意上游接住完整的主流量，进程有效总并发取“全局上限”和“所有上游上限”中的最小值。例如 DeepSeek 套餐只允许 32 并发时，应把主上游设为 32，而不是只把全局值设成 64 后再让厂商返回 429。`429` 携带的 `Retry-After` 会立即让该上游退避；其他临时性 HTTP 错误和确定未建立的连接才允许切换备用上游。请求超时、已收到 `2xx` 后响应损坏或流中断都不会重放到备用上游，避免同一任务被上游重复处理、重复计费。响应体默认限制 `16 MiB`，慢客户端在 `30s` 内不能消费流时会被断开；两者分别由 `MODEL_GATEWAY_MAX_RESPONSE_BYTES` 和 `MODEL_GATEWAY_STREAM_DRAIN_TIMEOUT_MS` 控制。

`GET /v1/model-gateway/status` 会返回当前进程的 `admission`、每用户上限、上游熔断状态、每个上游的并发上限，以及最近 `512` 次上游调用的 `latencyP50Ms` / `latencyP95Ms` / `latencyP99Ms`（`averageLatencyMs` 仍为进程启动以来的累计平均值），且不会泄露密钥。`processLocal: true` 明确表示这些计数不是跨实例共享的。

并发控制能保证系统在过载时“有限排队、快速失败、保护其他用户”，但不能凭空保证几十或几百人同时使用时都保持某个响应时间。真实能承诺的 p95/p99 取决于上游套餐的并发/RPM/TPM、单次输入输出长度、服务器 CPU/内存/带宽、客户端消费速度以及实例数量。粗略容量公式是 `平均并发 ≈ 每分钟请求数 × 平均任务时长（分钟）`：例如 100 个用户每分钟各发起一次、每次平均持续 30 秒，平均并发约为 50；若上游只给 32 并发，就会排队或失败。上线前必须用真实上游做压测，并按实测结果设置上游并发、全局并发、队列和超时；如果部署多个进程，总并发会是“实例数 × 单进程上限”，需要外部共享限流或统一网关才能得到全局上限。

## 安全设计

- OTP 使用 HMAC-SHA256（带 pepper），数据库只存哈希；验证码有有效期、重发冷却和尝试次数上限。
- 用户 token 与管理员 token 均为高熵随机值，数据库只保存 SHA-256 哈希。
- 管理员密码使用 Node `scrypt`，登录对不存在账号也执行等价密码校验，降低账号枚举风险。
- Cookie 为 `HttpOnly`、`SameSite=Strict`、生产默认 `Secure`；管理员 Cookie 限制到 `/v1/admin`。
- 全局和敏感路由限流；手机验证码与管理员登录有更严格限制。
- 参数化 SQL；错误响应不包含数据库错误、密钥或堆栈。
- Pino 结构化日志并遮盖 authorization、cookie、OTP、密码、token 与哈希字段。
- 所有管理写操作执行角色检查、事务、幂等记录和 append-only 审计。

## 外部依赖与上线阻塞

以下能力需要真实外部资源，未配置时服务会明确拒绝，不会伪造成功：

- 短信：供应商账号、签名、模板审批、HTTP 网关 URL 与 token；未配置返回 `503 sms_not_configured`。
- 微信支付：商户号、AppID、商户证书序列号、商户私钥、API v3 key、微信平台证书及序列号；未配置返回 `503 payment_not_configured`。
- HTTPS 回调域名、反向代理/TLS、生产域名与备案等部署资源。
- 上游模型账号与密钥：通过 `MODEL_GATEWAY_UPSTREAM_API_KEY` 或 `MODEL_GATEWAY_UPSTREAMS` 配置；未配置时模型接口返回 `503 model_gateway_not_configured`。
- 真实微信退款：只消费签名退款回调，不调用微信退款 API；缺少逐笔退款身份或金额时进入人工复核，不伪造退款。
- 微信平台证书轮换：当前通过配置更新证书文件并重启；自动下载/轮换未实现。

单实例限流、准入队列、上游并发和熔断状态都使用进程内存；多实例部署时这些上限会在每个实例各算一份，必须由外部共享限流或统一网关收口，不能把单进程的 `64` 直接当成集群总容量。项目包含管理前端与模型调用代理，不包含桌面客户端改动。
