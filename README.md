# ❄️ Snow Town — 3D 线上活动地图

圣诞雪城主题的 3D 虚拟活动：大家用自己的角色在城里走动、靠近就能语音视频、进建筑看讲台和大屏幕、看布告栏海报。

- `apps/client` — 游戏和后台网页（Vite + React + React Three Fiber）
- `apps/server` — API + 多人同步（Fastify + Colyseus + Prisma/PostgreSQL）
- `packages/shared` — 两边共用的规则和类型
- 完整需求见 [SPEC.md](SPEC.md)，架构和开发规则见 [CLAUDE.md](CLAUDE.md)，部署见 [docs/deployment.md](docs/deployment.md)

---

## 我要做什么？

| 想做的事 | 需要什么 | 在哪里做 |
|---|---|---|
| 摆放地图物体（树、草坪、建筑、布告栏、座位…）、上传海报 | 网站上的 **Co-admin** 身份（请 Admin 在后台 Users 页设定） | 部署好的网站 → 右上角名字 → ⚙️ Admin panel → Map editor |
| 加新的 3D 模型种类、改网页样子、加功能 | 这个 GitHub repo | 自己电脑改代码 → Pull Request |
| 改正式服务器的密码/设定 | 服务器权限（只给少数人） | 服务器上的 `deploy/.env.production` |

> 地图存在数据库里，不在这个 repo。**在网站上设计地图不用碰代码**，改完按 Publish 所有人立刻看到。
> 草稿只有一份、最后存的会盖掉前面的：**两个人不要同时开地图编辑器**，先说好谁在改。

---

## 设计地图（Co-admin）

1. 在活动网站用 Gmail 注册（收验证码 → 设密码），请 Admin 把你设成 Co-admin
2. 进游戏 → 右上角名字 → **⚙️ Admin panel**
3. 编辑器右边有一步一步的说明，重点：
   - **拖地图** = 移动视角，**滚轮** = 缩放
   - **双击**物体 = 选取（Shift + 点 = 多选），选了之后才能拖动
   - 上方 **Add** 选单挑模型（鼠标指着选项，地图上会先预览），按 Decoration 放下去
   - **Scatter** = 一次撒一堆（草丛、雪堆、树、石头…）
   - 草坪 / 石板地选中后可以直接改 Width / Depth（米）
   - `Ctrl+Z` 复原、`Delete` 删除、`Q`/`E` 旋转
4. 满意了按 **🚀 Publish**

---

## 一键启动（Windows）

装好 Node 和 PostgreSQL、填好 `.env` 后，**双击 `run.bat`**：它会自动安装套件、启动数据库和 LiveKit（最小化的视窗）、更新资料表、打包网站，然后打开 http://localhost:4173 。关掉 run.bat 的视窗（和 "Snow Town - …" 视窗）就停止。

`git pull` 拿到别人改过的 `apps/server/data/map.json` 后，下次启动会自动把它发布成新版本（地图没变就不会动你在编辑器发布的版本）。

## 在自己电脑跑起来（写代码的队友）

需要：Node ≥ 22、pnpm（`corepack enable`）、PostgreSQL 16、（要语音视频的话）LiveKit server。

```bash
pnpm install
cp .env.example .env        # 然后编辑 .env，填你自己的本地设定
```

`.env` 至少要填：
- `DATABASE_URL` — 本地 PostgreSQL
- `JWT_SECRET` — 随便一串 32 个字以上的乱码
- `ADMIN_EMAILS` — **你自己的** Gmail（注册后就是本地的 Admin）
- `SMTP_USER` / `SMTP_PASS` — 可以先空着：验证码会印在 server 的终端里

```bash
pnpm db             # 启动本地 PostgreSQL（或 docker compose up -d）
pnpm --filter @ves/server db:deploy   # 建资料表
pnpm livekit        # 可选：语音视频
pnpm dev            # http://localhost:5173 （后台在 /admin）
```

改完代码一定要跑：

```bash
pnpm typecheck
pnpm test
```

---

## 加新的 3D 模型（element）

1. **只能用 CC0 免费素材**（Kenney、Quaternius、KayKit）。**禁止 Pokemon 或任何有版权的角色/素材**
2. GLB 文件放进 `apps/client/public/assets/kenney/<kit>/`
3. 在 `packages/shared/src/assets.ts` 加一行（id、路径、碰撞类型、缩放）
4. 在 `apps/client/public/assets/CREDITS.md` 记录来源和授权
5. 部署后，编辑器的 Add 选单就会出现

## 改网页

- 游戏画面：`apps/client/src/ui/`、3D 场景：`apps/client/src/scene/`
- 后台：`apps/client/src/admin/`、登录注册：`apps/client/src/auth/`
- 可调的数值（移动速度、镜头、声音距离、草地颜色…）放 `packages/shared/src/config.ts`，不要写死在组件里
- 网页上给玩家看的文字用**英文**

---

## 规则

- **绝对不要 commit `.env`** 或任何密码、App Password、API key（`.gitignore` 已经挡住 `.env`，但 commit 前还是看一下）
- 每个人开自己的 branch，改完开 Pull Request，不要直接 push 到 `main`
- 秘密要分享用密码管理器，不要贴在群组或代码里
