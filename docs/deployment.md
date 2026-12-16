# 部署指南

把雪城放到正式网址给大家用。本文分成：架构 → 选哪个方案 → 一步一步部署 → 部署后检查（含镜头测试）→ 费用比较。

> 价格是 2026 年 12 月查到的公开资料（来源在最后），云服务的价格变动很快，**下单前请到官方价格页确认**。
> `deploy/` 里的 Dockerfile、Caddyfile、docker-compose 是照这份指南写的，**还没有在真的服务器上跑过**（开发机没有 Docker），第一次部署时请照「部署后检查」逐项确认。

## 1. 架构

```
                      ┌──────────────── 一台 Linux VPS ─────────────────┐
浏览器 ──https──▶ Caddy（自动 HTTPS）                                     │
   │              ├─ /            → 打包好的前端（apps/client/dist）       │
   │              ├─ /api/*、/uploads/* → server :2568（Fastify）          │
   │              └─ /colyseus/*（WebSocket）→ server :2567（Colyseus）     │
   │                                   │                                  │
   │                                   ├─▶ PostgreSQL（同机容器，或 Neon）  │
   │                                   └─▶ Cloudflare R2（布告栏图片/PDF） │
   │              └──────────────────────────────────────────────────────┘
   └──wss + WebRTC（UDP）──▶ LiveKit（LiveKit Cloud，或自建在另一台 VPS）
```

- **前端、REST、Colyseus 用同一个网址**（和开发时的 Vite 代理一样的路径），所以不用处理 CORS，一张 HTTPS 证书就够。镜头/麦克风一定要 HTTPS。
- **语音视频不经过 Caddy**：浏览器直接连 LiveKit（`LIVEKIT_PUBLIC_URL`）。媒体走 WebRTC/UDP，不能放在 Cloudflare 代理（橘色云）后面。
- 上传的文件：设定 `S3_*` 就存 R2，否则存在 server 的磁盘（volume）。不管哪种，浏览器都是从本站的 `/uploads/...` 拿（布告栏只接受同源文件），档名随机、永久快取，所以前面有 CDN 时几乎不会回源。
- 地图、活动资料、距离参数都在 PostgreSQL。server 第一次启动、数据库是空的时候，会把 `apps/server/data/map.json` 汇入当第 1 版。

## 2. 选哪个方案

| 情况 | 建议 |
|---|---|
| 先给 20 人左右试玩 | **方案 A**：1 台小 VPS + LiveKit Cloud 免费版 + Neon 免费版 + R2 免费额度 |
| 正式活动，约 100 人同时在线 | **方案 B**：方案 A，LiveKit Cloud 在活动那个月升级到 Ship（$50） |
| 常常办活动、想压低每月费用、有人会维运 | **方案 C**：LiveKit 自建在第二台 VPS（流量含在 VPS 里） |
| 超过 100 人同时在线 | 要先改程序（见第 6 节），目前一个 Colyseus 房间上限 100 人 |

## 3. 部署步骤

### 3.1 准备

1. **域名**：例如 `event.example.com`（约 US$10/年）。建议 DNS 放在 Cloudflare（免费）。
2. **VPS**：Ubuntu 24.04，2 vCPU / 4 GB 就够跑 Caddy + server（+ 同机 PostgreSQL）。例如 Hetzner CX23（欧洲机房含 20 TB 流量；美国机房只含 1 TB，跑 LiveKit 时要注意）。
3. 在 VPS 上装 Docker：`curl -fsSL https://get.docker.com | sh`
4. 防火墙开 TCP 80、443（和 UDP 443 给 HTTP/3）。

### 3.2 数据库（二选一）

- **Neon（托管，免费版够用）**：建立 project → 复制连接字串（结尾要有 `?sslmode=require`）→ 填到 `DATABASE_URL`。数据量很小（地图 JSON + 设定），免费版的 1 GB 绰绰有余。闲置会自动休眠，第一次连线慢一两秒，不影响玩家（server 启动后地图在记忆体里）。
- **同机 PostgreSQL**：启动时加 `--profile db`，`DATABASE_URL=postgresql://ves:<POSTGRES_PASSWORD>@postgres:5432/ves`。要自己做备份（见 3.8）。

数据表的 migration 在 server 每次启动时自动套用（`prisma migrate deploy`）。

### 3.3 上传存储：Cloudflare R2

1. Cloudflare 后台 → R2 → 建立 bucket（例如 `ves-uploads`），**保持私有**（不用开公开网址）。
2. R2 → Manage API tokens → 建立 token，权限 **Object Read & Write**，只限这个 bucket。
3. 填到 `.env.production`：
   ```
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_BUCKET=ves-uploads
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   S3_REGION=auto
   S3_PREFIX=uploads/
   ```
   server 启动时会印出 `[api]  uploads: S3-compatible bucket "ves-uploads" at ...`。四个值只填一部分会直接报错，避免默默存到本机。
   （AWS S3、MinIO、Backblaze B2 也能用，换 endpoint 和 region 就好。）

不用 R2 也可以：留空，文件存在 `uploads` volume 里，但要记得一起备份。

### 3.4 语音视频：LiveKit

**LiveKit Cloud（推荐先用这个）**

1. 到 cloud.livekit.io 建立 project。
2. Settings → Keys 建立 API key，复制 URL（`wss://xxx.livekit.cloud`）、key、secret。
3. 填到 `.env.production`：`LIVEKIT_URL`、`LIVEKIT_PUBLIC_URL`（都填 Cloud 的 wss 网址）、`LIVEKIT_API_KEY`、`LIVEKIT_API_SECRET`。

Cloud 已经处理好 TURN、全球节点、穿越公司防火墙，最省事。

**自建（方案 C）**

1. 另开一台 VPS（建议 4 vCPU，**欧洲机房**，流量含 20 TB），装 Docker，把项目放上去。
2. DNS：`livekit.example.com`、`turn.example.com` 指向这台的 IP，**只用 DNS（灰色云），不要开 Cloudflare 代理**。
3. 防火墙开：TCP 443、7881、5349，UDP 3478、50000–60000。
4. 编辑 `deploy/livekit.yaml`：换掉 key/secret（长随机字串）、`turn.domain`，并放 TURN 网域的证书（可用 certbot 取得）。
5. 在这台跑 `docker compose -f deploy/docker-compose.prod.yml --profile livekit up -d livekit`。
6. 前面要有一层 TLS 给 `wss://livekit.example.com`（例如这台再跑一个 Caddy：`livekit.example.com { reverse_proxy localhost:7880 }`）。
7. 主站的 `.env.production`：`LIVEKIT_PUBLIC_URL=wss://livekit.example.com`，key/secret 和 livekit.yaml 一样。

自建省钱，但 TURN、证书更新、监控、升级都要自己负责；公司/学校网路挡 UDP 时没有 TURN 会连不上语音视频。

### 3.5 部署主站

```bash
git clone <你的 repo> ves && cd ves
cp deploy/.env.production.example deploy/.env.production
nano deploy/.env.production     # 填 DOMAIN、DATABASE_URL、JWT_SECRET、ADMIN_EMAILS、SMTP_*、LiveKit、R2
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
# 同机数据库：加 --profile db
```

`JWT_SECRET` 用长随机字串（例如 `openssl rand -base64 32`）；还是预设值时登录会停用。`ADMIN_EMAILS` 填管理员的 Gmail；`SMTP_USER` / `SMTP_PASS` 填 Gmail 和它的 App Password（production 没设 SMTP 就不能注册）。

### 3.6 Cloudflare 设定

- `event.example.com` 的 A 记录指向主站 VPS。可以开代理（橘色云）当 CDN：WebSocket（Colyseus）在免费版也能用。开代理时 SSL/TLS 模式选 **Full (strict)**。
  - 第一次让 Caddy 取得证书时，如果遇到问题，先把代理关掉（灰色云）等证书出来再打开。
- LiveKit / TURN 的网域一律灰色云（见 3.4）。

### 3.7 更新版本

```bash
git pull
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production up -d --build
```

server 重启时在线玩家会断线几秒，HUD 会显示「重新连线」按钮。不要在活动进行中更新；改地图用 `/admin` 发布就好（不用重启）。

### 3.8 备份

- 同机 PostgreSQL：每天 `docker compose ... exec postgres pg_dump -U ves ves > backup-$(date +%F).sql`（放进 cron，备份档复制到别处）。
- Neon：内建时间点还原（免费版保留时间较短），重要活动前也手动 `pg_dump` 一份。
- R2：文件不会被程序删除；没用 R2 的话备份 `uploads` volume。

## 4. 部署后检查

在**两台不同的电脑或手机网路**上测（不要两个分页在同一台，背景分页不会跑画面）：

1. `https://event.example.com` 打开有锁头、出现角色创建画面和活动名称。
2. `https://event.example.com/api/settings` 回传 JSON。
3. 进入雪城，两个人互相看得到、走动顺畅；右上角显示在线人数。
4. **镜头 / 麦克风**（开发环境测不到真的镜头，这一步一定要在正式网址做）：
   - 按「镜头开」→ 浏览器询问权限 → 允许 → 自己头上出现画面、对方走近看得到、越远越透明。
   - 麦克风同理：靠近听得到、2 m 内最大声、15 m 外听不到。
   - 故意按「封锁」→ 应该出现说明卡片（怎么到网址列重新允许），按钮变成「⛔ 被封锁」；允许后卡片自动关掉。
   - 用公司或学校的网路试一次（常常挡 UDP）：LiveKit Cloud 或有 TURN 的自建应该还是连得上。
5. 礼堂：一人站讲台、另一人坐座位 → 座位上的人只听得到讲台，大屏幕显示讲者镜头。
6. `/admin` 登录 → 上传一张图片到布告栏 → 发布 → 另一台电脑不用重新整理就看到更新。
7. 网址加 `?stats` 看 FPS 和 draw calls（见第 7 节）。

## 5. 费用比较

### 5.1 各服务价格（2026 年 12 月）

| 服务 | 免费额度 | 付费 |
|---|---|---|
| **LiveKit Cloud** Build | 每月 5,000 参与者分钟、50 GB 下行流量 | — |
| LiveKit Cloud Ship | — | $50/月，含 150,000 分钟、250 GB；超过 $0.0005/分钟、$0.12/GB |
| LiveKit Cloud Scale | — | $500/月，含 1,500,000 分钟、3 TB；超过 $0.0004/分钟、$0.10/GB |
| **Hetzner Cloud** CX23（2 vCPU / 4 GB） | — | 约 €5.49 + €0.50（IPv4）/月，欧洲含 20 TB 流量（2026 年涨过两次价，部分机型常缺货） |
| Hetzner 4 vCPU 级（给自建 LiveKit） | — | 依机型约 €10–36/月（CPX32 涨价后 €35.49），下单前确认 |
| **Fly.io**（server 的替代） | — | shared-cpu-1x 1 GB 约 $6.70/月，流量 $0.02/GB（北美/欧洲） |
| **Neon** PostgreSQL | 1 GB 存储、每 project 100 CU 小时/月，闲置休眠 | Launch 按用量：$0.106/CU 小时、$0.35/GB 月 |
| **Cloudflare R2** | 每月 10 GB、100 万次写入、1,000 万次读取 | $0.015/GB 月；写 $4.50/百万次；读 $0.36/百万次；**流量免费** |
| Cloudflare DNS / CDN 代理 | 免费 | — |
| 域名 | — | 约 $10/年 |

### 5.2 用量估算（怎么算出来的）

- **LiveKit 参与者分钟** = 人数 × 在线分钟。100 人 × 3 小时 = 18,000 分钟。
- **LiveKit 下行流量**：每个人只订阅附近的人（超过 18 m 不收），视频框很小（adaptiveStream 只收小解析度），而且**同时最多显示 6 个视频**（阶段 8 的上限）。估计每人约 1 Mbps 以下，**约 0.4–0.7 GB/人·小时**。100 人 × 3 小时 ≈ 120–210 GB。
- **Colyseus 流量**：100 人同时在线时每人约 0.25 Mbps，整场 3 小时约 30 GB，在 VPS 的流量额度里可以忽略。
- **数据库 / R2**：地图和设定只有几 MB；布告栏文件通常 < 1 GB → 都在免费额度内。

### 5.3 每月总费用

| 方案 | 组成 | 每月约 |
|---|---|---|
| **A 小型试玩**（≤ 25 人、一场 3 小时） | CX23 + LiveKit Build（5,000 分钟 ≈ 27 人 × 3 小时）+ Neon Free + R2 免费 | **≈ €6** |
| **B 100 人活动**（LiveKit Cloud） | CX23 + LiveKit Ship（18,000 分钟、约 120–210 GB，都在额度内）+ Neon Free + R2 | **≈ €6 + $50**（只有办活动的月份需要 Ship，其他月份降回 Build） |
| **C 100 人活动**（自建 LiveKit） | CX23 + 4 vCPU VPS（流量含 20 TB） | **≈ €16–42**（另加维运时间） |
| 一整月不停开放、每天 100 人 × 2 小时（Cloud） | 360,000 分钟、约 2.4–4.2 TB → Ship：$50 + 分钟超额 $105 + 流量超额 $258–474；或 Scale：$500 + 流量超额 $0–120 | **≈ $410–630**；这种用量**自建明显划算**（≈ €16–42） |

结论：

- 偶尔办活动 → **LiveKit Cloud**（不办活动的月份 $0，省掉 TURN/维运）。
- 长期开放、常常有很多人 → **自建 LiveKit 在欧洲机房 VPS**（流量几乎免费），但要有人顾。
- 数据库用 Neon 免费版、上传用 R2，在这个规模几乎都是 $0。

## 6. 规模上限与之后可以做的事

- **一个 Colyseus 房间最多 100 人**（`maxPlayersPerRoom`），所有人在同一个房间、同一个 LiveKit room。超过要做：多个房间（分流）或 Colyseus 多进程 + Redis presence，地图发布也要广播到每个进程。
- 单一 server 进程：发布地图的即时更新只在这个进程里广播。
- 前端也可以放 Cloudflare Pages，但目前前端用同源路径连 `/api`、`/colyseus`，要先改成可设定的网址（加环境变量）才能前后端分开放。

## 7. 性能（阶段 8 已做的优化）

- **Instancing**：同一个空间里重复出现 3 次以上的模型（路、路灯、树、礼物…）和所有座位，用 GPU instancing 画；再按 24 m 格子分组，看不到的格子整组被剔除。路灯光晕合并成 Points。实测：广场 254 → 155 draw calls、礼堂 ≈ 58。
- **LOD（距离分级）**：格子离玩家 > 40 m 不投影子、> 80 m 不画；远处的玩家（> 45 m）不画、> 28 m 不挂名牌和视频框（讲台上的人永远显示）。
- **同时最多 6 个视频**（`performance.maxVisibleVideos`）：讲台上的人优先，其次最近的；其他人的视频不订阅（省流量和解码），名牌上显示 📷。
- **自动画质**：FPS 一直偏低时自动降画质（解析度、影子、雪花数量），有余裕时再升回来。手机/平板一开始就用中画质。网址加 `?quality=low|medium|high` 可以固定画质，`?stats` 显示 FPS / draw calls。

---

来源（2026 年 12 月查询）：

- LiveKit 价格：[livekit.io/pricing](https://livekit.io/pricing/calculator)、[LiveKit quotas & limits](https://docs.livekit.io/deploy/admin/quotas-and-limits/)、[LiveKit pricing model blog](https://blog.livekit.io/towards-a-future-aligned-pricing-model/)
- LiveKit 自建：[Deployment](https://docs.livekit.io/transport/self-hosting/deployment/)、[Ports & firewall](https://docs.livekit.io/transport/self-hosting/ports-firewall/)、[Virtual machines](https://docs.livekit.io/transport/self-hosting/vm.md)
- Cloudflare R2：[R2 pricing](https://developers.cloudflare.com/r2/pricing)
- Cloudflare Pages / Workers：[Pages limits](https://developers.cloudflare.com/pages/platform/limits)、[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/index.md)
- Hetzner：[cloudtally.eu Hetzner prices](https://cloudtally.eu/hetzner-cloud-prices)、[trackvps Hetzner pricing](https://trackvps.com/hetzner-cloud-pricing)、[Hetzner price increase 2026](https://trackvps.com/hetzner-price-increase)、[bitdoze CX23](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/)
- Neon：[neon.com/pricing](https://neon.com/pricing)、[Free plan](https://neon.com/docs/introduction/free-plan)
- Fly.io：[Fly.io pricing](https://fly.io/docs/about/pricing/)、[2026 pricing update](https://fly.io/pricing-update/)
