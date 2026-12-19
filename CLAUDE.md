# CLAUDE.md

3D 虚拟活动地图（圣诞雪城主题，会议 + 游戏）。完整需求见 [SPEC.md](SPEC.md)，**以 SPEC.md 为准**。

## 技术栈
- **Monorepo**：pnpm workspaces（Node ≥ 22，pnpm 由 corepack 管理）
- `apps/client`：Vite + React + TypeScript + React Three Fiber + drei + @react-three/rapier + zustand
- `apps/server`：Node + Fastify（REST）+ Colyseus 0.18（多人同步）+ Prisma（阶段 7 起）
- `packages/shared`（包名 `@ves/shared`）：共用 types、config、音频规则引擎
- 语音视频：LiveKit（开发用 `livekit-server --dev`，key/secret = `devkey`/`secret`；Windows 没有 Docker 时用官方 exe，放在 `%USERPROFILE%\.local\bin`）
- 数据库：PostgreSQL 16 + Prisma 7（`prisma-client` generator，输出 `apps/server/src/generated/prisma`，用 `@prisma/adapter-pg`）。Windows 没 Docker 时用官方 binaries，放在 `%USERPROFILE%\.local\pgsql`，资料在 `%USERPROFILE%\.local\pgsql-data`（用户/密码/库 = ves/ves/ves，只绑 127.0.0.1）
- **资料存储可切换**：`DATA_BACKEND=postgres`（默认）或 `firebase`。服务器只经 `apps/server/src/data`（`DataStore` 接口：users / codes / maps / settings / uploads）读写；`postgres.ts` 用 Prisma，`firebase.ts` 用 Cloud Firestore，透过 `firestoreRest.ts`（REST + 服务账号 JWT 自己签，无 SDK；`FIRESTORE_EMULATOR_HOST` 可接模拟器）。地图存成 gzip bytes（避开 Firestore 索引上限）。只载入选中的后端。不要在其他地方直接用 `db`。设定步骤和集合说明见 `docs/firebase.md`；`pnpm --filter @ves/server data:copy-to-firebase` 把 Postgres 资料一次搬过去（保留 user id 和地图版本号）。测试在 `data/firebase.test.ts`（内存假 Firestore + REST 格式）；2026-12-19 用官方 Firestore 模拟器跑过完整流程（注册/登录/重设/角色/设定/上传/发布地图）和搬家脚本。
- 上传：storage adapter（`apps/server/src/storage.ts`）：没设 `S3_*` 存本地 `/uploads`，设了存 S3 相容存储（Cloudflare R2），SigV4 自己签（`s3.ts`，无 SDK）

## 常用命令（在项目根目录）
- `pnpm install` — 安装所有依赖
- `pnpm livekit` — 启动本机 LiveKit server（dev 模式，:7880），语音视频需要它；没开时游戏照常，只是 HUD 显示"语音不可用"
- `pnpm db` — 启动本机 PostgreSQL（:5432，前景执行；`PG_BIN`/`PG_DATA`/`PG_PORT` 可覆盖）。**server 启动需要数据库**，没开会直接退出并提示
- `pnpm --filter @ves/server db:migrate` — 改 `prisma/schema.prisma` 后建立新 migration（dev）；`db:deploy` 套用已有 migration；`db:generate` 重新产生 client（`pnpm install` 时会自动跑）
- `pnpm dev` — 同时启动 client（http://localhost:5173）和 server（Colyseus :2567、REST :2568）
- `pnpm share` — 打包 client 并用 vite preview 开在 :4173（给朋友经 cloudflared 测试用，载入快）；不要和 `pnpm dev` 同时开（server 端口冲突）
- `pnpm bot [数量]` — 启动测试机器人绕圈走路（`BOT_URL` 可指定 Colyseus 地址，默认 http://localhost:2567）
- `pnpm dev:client` / `pnpm dev:server` — 只启动其中一个
- `pnpm typecheck` — 所有包的 TypeScript 检查
- `pnpm test` — 所有包的单元测试（Vitest）
- `pnpm build` — 构建所有包
- `docker compose up -d` — 启动 postgres + livekit

## 开发规则
1. **一次只做一个阶段**（见 SPEC.md「开发阶段」），做完停下来让用户测试，不要提前做后面阶段的功能。
2. **可调数值放 `packages/shared/src/config.ts`**（距离衰减、移动速度、镜头参数等），不要散落在组件里写死。admin 之后会改这些值。
3. **音频规则只在 `@ves/shared` 的 `getAudibility()` 里实现**，必须是纯函数、有单元测试；客户端只负责把结果套到 LiveKit 轨道和视频元素上。新规则（讲台/座位/建筑）按 SPEC.md 的优先级加在这里并补测试。
4. **client 和 server 之间共用的类型**（玩家状态、地图物体 `MapObject`、消息格式）一律放 `@ves/shared`，不要各自重复定义。
5. **素材只用 CC0**（Kenney、Quaternius、KayKit），每加一个素材就在 `apps/client/public/assets/CREDITS.md` 记录来源和授权。**禁止任何 Pokemon 角色或素材。**
6. 3D 场景每帧逻辑写在 `useFrame` 里，**不要在每帧里 setState**；高频数据（位置、键盘）用 ref 或 zustand 的 `getState()`。
7. 可变的秘密（admin 密码、JWT secret、LiveKit secret、数据库 URL）只放 `.env`，提交 `.env.example`。
8. 改完代码要跑 `pnpm typecheck`（有测试的话跑 `pnpm test`）再交付。
9. 用户界面文字（游戏、后台、地图内容、示例海报/PDF）用英文；与用户沟通用中文；代码、注释、commit 用英文。

## 架构决定
- **建筑室内：同一场景里的独立空间**（不切换场景）。理由：
  - Colyseus 房间和 LiveKit room 本来就是整张地图共用一个，切换场景会让"谁在哪个空间"的同步复杂化；同一场景只需同步一个 `buildingId`。
  - 音频规则「不在同一建筑 → 0」只需比较 `buildingId`，由建筑的触发体积（rapier sensor）决定，简单可测。
  - 没有载入画面，进出门是连续的，体验更像游戏。
  - Admin 地图编辑器只需编辑一份 JSON，室内物体（讲台、座位）就是普通物体，挂在某个 building 下。
  - 性能风险用视锥裁剪 + 室内物体在玩家不在该建筑时隐藏（`visible=false`）解决。
- 镜头：俯视角第三人称，镜头相对角色固定偏移，用指数平滑（lerp）跟随；不使用 OrbitControls。
- 角色移动：rapier dynamic 刚体（锁住旋转），每帧用 `setLinvel` 设水平速度，重力和碰撞交给 rapier；视觉模型（`visual` group）单独转向移动方向。之后需要爬楼梯/斜坡时再评估换成 rapier character controller。
- 雪花粒子：一个跟随玩家的 40m 盒子（`Snowfall.tsx`），不是全图下雪，省性能。
- **地图（阶段 5）**：
  - 地图是一份 JSON（`MapDocument`，`@ves/shared/map.ts`）：`objects[]` 每个有 `id/type/position/rotation/scale/props`，可选 `parent`（= 在该建筑室内，position 相对室内地板中心）。类型：`model`（装饰/道路，`props.asset` 是 `assets.ts` 目录里的 id）、`building`（`door` 门口位置、有 `interior` 才可进入）、`bulletin`（`title/file/fileType`）、`spawn`。**不要在代码里写死地图内容**，改 JSON。
  - Server 启动时读 `apps/server/data/map.json`（`parseMapDocument` 校验，坏了就启动失败），`GET /api/map` 给 client；client 在角色创建画面时就先抓。阶段 7 改成从 PostgreSQL 读、admin 发布时推送新文件（client 端换 `useMapStore` 的 `map` 即可重画）。改了 map.json 要重启 server（dev 下 touch `apps/server/src/map.ts`）。
  - 目前的 map.json 是用一次性生成脚本产生的（不在 repo 里），之后**以 JSON 为准**。
  - 模型目录 `assets.ts`：每个 id 对应 `/assets/kenney/<kit>/<file>.glb`、碰撞类型（box / trunk / none）、建议缩放（城市 kit 是 1 单位一格，用 6；Holiday kit 约 1.6–2）、路灯的发光 sprite。载入后材质统一换成 MeshToonMaterial（`modelCache.ts`）。新增模型：复制 GLB 到对应 kit 文件夹 + 加进 `assets.ts` + 记 CREDITS.md。
  - **室内**：每个可进入建筑的房间放在城市后方（+z）一排（`getInteriorLayouts`，按 JSON 里的顺序，间隔 60m）。走到门口地垫 → 传送进房间；走到房间前墙的蓝色地垫 → 传送回门口外。房间前墙画得很矮（镜头从 +z 看进去），碰撞墙是全高。只画玩家所在的空间（其他的 `visible=false`），室内不下雪。
  - 玩家在哪栋建筑**由位置决定**（`buildingAt`），client 和 server 用同一个函数，server 不信任 client 送的 buildingId；穿门的长距离跳跃由 `isDoorJump()` 放行，其他照样限速。移动范围 = 地面 + 所有室内（`getWorldBounds`）。
  - 布告栏：走近 2.4m 内 HUD 提示，按 E 开全屏查看（图片 / PDF 用 pdf.js 翻页，动态载入），开着时 WASD 不会走动，Esc / E / ✕ 关闭。文件只接受同 origin 路径（`/samples/...`，阶段 7 换成 `/uploads/...`）。
  - **礼堂 / 互动组件（阶段 6）**：地图类型多了 `stage`（舞台平台 + 两侧坡道）、`podium`（讲台，必须在建筑内、每栋最多一个）、`seat`（座位）、`screen`（大屏幕，显示同栋讲台上的人的镜头）。讲台/座位的规则在 `@ves/shared/components.ts`：`getComponents`（世界座标、讲者站位/离开位置）、`checkUse`（一次一人、要够近、同一栋）、`shouldRelease`（走远自动释放）、`podiumSpeaker`。
  - 流程：client 按 E 送 `use {id}` → **server 决定**（`checkUse`，被拒回 `useDenied`）→ 设 `player.usingComponent = "podium:<id>" / "seat:<id>"` 并把位置吸到组件上 → client 透过自己的 schema 变化（`applySelfUsing`）定住位置/坐下。按 E、C 或移动 → `release`；离开讲台会被放到舞台前面。
  - **声音/视频效果全部由 `getAudibility()` 依 `usingComponent` 决定**（讲台 = 同栋 100%；坐着 = 只听讲台、别人听不到你），client 不另外写规则。整合测试在 `components.test.ts` 的 "hall audio scenario"。
  - 坐在有大屏幕的建筑里，镜头切到观众视角（`CameraRig` 的 audience 模式）。观众（同栋、不是讲者本人）在有人上讲台时 HUD 有「Watch full screen」（`ui/ScreenShare.tsx` 的 `SharedScreen`）：分享画面 + 讲者镜头小窗，没分享时讲者镜头全屏，没镜头时名字卡；标题显示讲者麦克风状态（`getStageMedia` 的 `mic` / `speaking`）。`StageScreen` 用一个隐藏 `<video>` + VideoTexture 播讲者的 LiveKit 镜头，没镜头时显示名字卡片。
  - drei `<Html>` 不跟 group 的 `visible`，地图标签用 `SpaceHtml`（只在玩家所在空间挂载）；其他空间的远端玩家也不画（`useSpaceStore`）。
  - dev 模式 `window.__config` 可即时调参数（例如 `__config.camera.offset.y = 32` 拉高镜头看全景），`window.__map` 是地图 store。
- **角色（阶段 2）**：Kenney Mini Characters，13 个变体共用同一副 7 骨骼骨架 → 头部网格 = 发型、身体网格 = 服装款式，可任意混搭（`Character.tsx` 克隆骨架后换 geometry）。
  - 换色：模型颜色来自一张 8×4 色块调色板贴图。`kenneyParts.ts` 记录每个变体哪些色块是皮肤/头发/衣服；载入时写进顶点属性 `aRole`，`createRecolorMaterial()` 的 toon shader 按 role 换成玩家颜色并保留明暗。眼睛与部分发型同色块，用位置规则 `isEyeTriangle()` 排除。
  - 新增/修改变体对照表后，用 `http://localhost:5173/?debug=characters`（只在 dev）检查：绿=皮肤、蓝=头发、洋红=衣服。
  - 动画状态由 `@ves/shared` 的 `getAnimationState()` 决定（idle/walk/run/sit → clip idle/walk/sprint/sit）。
  - 玩家资料用 zustand persist 存在 localStorage `ves.profile`，读取时一律经过 `sanitizeAppearance()` / `validateUsername()`。
- 一次性按键（C 坐下、之后的 E 互动）用 `useKeyboardControls` 的 subscribe 事件处理，不要在 `useFrame` 里轮询边沿，否则低帧率时会漏按。
- dev 模式下 `window.__localPlayer`、`window.__remote`（远程玩家 store 和快照缓冲）可在 console 查看。
- **多人同步（阶段 3）**：
  - 一个进程两个端口：Colyseus `:2567`（它会接管所挂 HTTP server 的所有请求，不能和 Fastify 共用）、Fastify `:2568`。浏览器只连 Vite 一个 origin：Vite（dev 和 preview）把 `/colyseus/*` 代理到 2567（含 WebSocket，去掉前缀）、`/api/*` 代理到 2568。所以一条 cloudflared 隧道就够。
  - 同步状态 schema 在 `apps/server/src/rooms/schema.ts`（用 `schema({...})`，无装饰器），字段与 `@ves/shared` 的 `NetPlayer` 一一对应；client 用 reflection 解码，不共用 schema class。
  - 移动由 client 权威（client 跑物理），server 用 `sanitizeMove()` 校验并限制每次更新的最大位移。出生点由 server 决定，经 `localPlayer.pendingTeleport` 套用。
  - 频率：client 每秒送 `clientSendHz`(20) 次（有变化才送），server 每秒 patch `serverPatchHz`(30) 次。**server 频率要高于 client**，否则两次更新挤进同一个 patch，远程玩家更新会变少且不均匀（实测 15/20 时只有 13 次/秒）。
  - 远程玩家用快照插值（`@ves/shared/interpolation.ts`，有单元测试）：画在 `now - interpolationDelayMs`(150ms) 的位置，超过最新快照最多外推 250ms，跳超过 6m 视为瞬移直接闪现。
  - 回到换装画面会离开房间，进入时重新加入。断线后 HUD 显示"重新连线"按钮。
  - 同一个浏览器视窗里只有显示中的分页会渲染（背景分页不跑物理）；测试两个玩家同时移动要用两个视窗并排，或用 `pnpm bot`。
- **语音视频（阶段 4）**：
  - 规则全在 `@ves/shared/audio.ts` 的 `getAudibility(listener, speaker, world)`（纯函数，`audio.test.ts` 覆盖距离、讲台、座位、室内外和优先级）。`usingComponent` 编码为 `"<kind>:<id>"`（`formatUsingComponent` / `parseUsingComponent`）。
  - Token：玩家加入 Colyseus 房间后，server（`apps/server/src/livekit.ts`）签一个 LiveKit token 用 `MessageType.livekit` 送给他，**identity = Colyseus sessionId**，所以 client 可以把 LiveKit participant 对应到玩家，也不能冒充别人。
  - Client：`src/av/voice.ts` 管连线和麦克风/镜头开关（zustand `useVoiceStore` 给 HUD 用）；以 `autoSubscribe: false` 连线。`src/av/ProximityAV.tsx` 在 `useFrame` 里对每个远程 participant 算 `getAudibility()` → `setSubscribed()`、`RemoteParticipant.setVolume()`（只在变化时调用），并**直接改 DOM**（视频框 opacity、名牌 `.speaking` 发光），不经过 React state。距离用远程玩家**画面上的插值位置**（`remotePositions`），声音和画面一致。
  - 头上视频框和名牌在 `Nameplate.tsx`（drei Html），用 `avKey` 注册到 `overheads` map；自己的镜头也显示在自己头上（镜像）。
  - LiveKit 信令走同 origin 的 `/livekit`（Vite 代理到 :7880，含 WebSocket）。**媒体本身是 WebRTC（UDP 7882 / TCP 7881）不经过 Vite**，所以经 cloudflared 隧道进来的朋友语音视频连不上（只有移动同步正常），正式部署（阶段 8）要给 LiveKit 公网地址或 TURN。
  - 浏览器挡自动播放时 HUD 显示"点这里开启声音"（`room.startAudio()`）。麦克风/镜头需要 https 或 localhost。
  - Claude 的浏览器面板不能用麦克风/镜头：测试时在另一个分页用 console 把 AudioContext 振荡器 / canvas.captureStream() 当成 microphone / camera `publishTrack`。dev 模式有 `window.__voice`、`window.__appliedVolume` 可查。
- **Admin 后台（阶段 7）**：`/admin`（client 依 pathname 动态载入 `src/admin/AdminApp`，独立 chunk，不进游戏包）。
  - 登录：见下面「Accounts & roles」（旧的 `ADMIN_PASSWORD` 已不用）。
  - 资料表（`apps/server/prisma/schema.prisma`）：`MapDraft`（id "main"，编辑中的草稿）、`MapRelease`（每次发布一版，最新的生效）、`Setting`（"event" 活动资料、"proximity" 距离参数）、`Upload`。资料库是空的时 server 把 `apps/server/data/map.json`（或 `MAP_FILE`）汇入当第 1 版。
  - API（`apps/server/src/admin/routes.ts`，前缀 `/api/admin`，Bearer）：`GET /map`、`PUT /map/draft`、`POST /map/publish`（`parseMapDocument` 不过 → 400 + details）、`POST /map/revert`、`GET /settings`、`PUT /settings/event`、`PUT /settings/proximity`、`POST /uploads`、`GET /uploads`。公开的 `GET /api/settings` 给游戏用，`/api/map` 带 `x-map-version`。
  - 上传：`StorageAdapter`（`apps/server/src/storage.ts`，目前 `LocalStorage` → `UPLOAD_DIR` 或 `apps/server/uploads`），**用内容 magic bytes 判断**，只收 PNG/JPG/GIF/WebP/PDF（SVG 不收，可以带 script），最大 20MB，随机档名，`GET /uploads/:key` 带 nosniff + immutable cache。Vite 代理 `/uploads`。
  - **即时更新**：发布 → `mapEvents.emit("published", next, prev)` → `EventRoom` 用 `@ves/shared` 的 `relocateAfterMapChange`（random 固定 0.5，client 算出一样的结果）把所在建筑被移走/删掉的玩家放到新位置，释放已不存在的讲台/座位，广播 `mapUpdated` → client `reloadMap()` 重新抓地图、套用同样的搬移、显示「地图已更新」。之后 3 秒内 server 忽略被搬移玩家的旧位置（避免被速度限制挡住）。设定改了广播 `settingsUpdated` → client `loadSettings()`；`ProximityAV` 每帧读 `useSettingsStore` 的距离参数。
  - 地图物体的 React key = id + 内容 hash（`objectKey`），改过的物体会重新挂载（rapier fixed body 建好后不跟 props 变）。
  - 编辑器（`src/admin/`）：`adminStore.ts`（草稿、`History` 撤销/重做 100 步、800ms 自动储存草稿）、`EditorCanvas.tsx`（俯视正交镜头 / 3D 透视、在地面平面上拖动、吸附格子、Shift 多选、`<Physics paused>` 重用 `MapObjectView`）、`PropertiesPanel.tsx`、`SeatGenerator.tsx`（`generateSeatRows`）、`SettingsPages.tsx`。纯逻辑（snap、uniqueId、generateSeatRows、removeObjects、History、relocate）在 `@ves/shared/admin.ts`，有单元测试。
- **性能与部署（阶段 8）**：数值都在 `config.ts` 的 `performance`。
  - Instancing：`map/InstancedObjects.tsx` + `instancing.ts`。同空间同 asset ≥ `instanceMinCount` 次的 model 和所有 seat 改用 InstancedMesh（按 `cellSize` 格子分组 → 整格 frustum culling），碰撞体仍是每个物体一个（`MapModel visual={false}`）。路灯光晕合并成 `Points`。编辑器（/admin）不用 instancing（要能点选单一物体）。
  - LOD：格子 > `shadowDistance` 不投影子、> `hideDistance` 隐藏（每帧直接改 three 物体，不经 React）；远端玩家 > `nameplateDistance`（至少 unsubscribe + 4 m）卸载名牌、> `playerHideDistance` 不画，讲台上的人例外。名牌是否挂载用 zustand `useNearStore`，只在变化时 set。
  - 视频上限：`@ves/shared/video.ts` 的 `pickVisibleVideos`（讲台优先、最近优先、1.5 m 迟滞）；`ProximityAV` 只订阅被选中的人的 camera track，其他人名牌显示 📷（`.cam-capped`）。
  - 画质：`game/quality.ts`（high/medium/low，drei `PerformanceMonitor` 自动升降，触控装置预设 medium）；`?quality=` 固定、`?stats` 显示 FPS/draw calls（`scene/PerfStats.tsx`，注意 useFrame 不能用正 priority，否则 R3F 停止自动 render）。
  - 载入画面 `ui/LoadingScreen.tsx`（drei `useProgress`，地图一载入就 `preloadAssets`）；`ui/ErrorBoundary.tsx`（WebGL 检查、render 错误、context lost）。镜头/麦克风失败分类在 `voice.ts` 的 `classifyDeviceError`，说明卡片 `ui/DeviceHelp.tsx`，`navigator.permissions` 监听权限变化。
  - **拆开部署（网页 Vercel + 服务器 Railway）**：见 `docs/deploy-vercel-railway.md`。client 所有请求经 `src/net/server.ts`（`serverUrl` / `fileUrl` / `colyseusEndpoint`），build 时设 `VITE_SERVER_URL` 就直连服务器，没设就同 origin（本机照旧）。服务器 API 端口也转发 `/colyseus/*`（含 WebSocket，`colyseusProxy.ts` 用 Fastify `serverFactory`）；有 `PORT` 时 API 听 `PORT`、Colyseus 只绑 127.0.0.1。`CLIENT_ORIGIN` 可逗号分隔多个。Firebase key 可用 `FIREBASE_SERVICE_ACCOUNT_JSON`（`data/firebaseKey.ts`）。Railway 用根目录 `railway.json` → `deploy/railway.Dockerfile`；Vercel 用 `apps/client/vercel.json`（Root Directory = `apps/client`，SPA fallback）。2026-12-19 本机模拟过：单端口 + key 环境变量 + 跨 origin 网页 + bot 经 /colyseus 连线、干净副本跑过 Vercel 与 Railway 的 install/build/start。**还没在真的 Vercel/Railway 上部署过。**
  - 部署：见 `docs/deployment.md`；`deploy/`（Dockerfile 两个 target：server / web(Caddy)、Caddyfile、docker-compose.prod.yml、livekit.yaml、.env.production.example）。**这些还没在真服务器上验证过。**

## UI language & editor picking (after stage 8)
- All player/admin UI, map names and sample content are English.
- Map editor picking: **double-click selects** (roads too); Shift+click adds/removes; only an already-selected object drags; any other drag pans. "Lock roads" (`lockGround`, off by default) makes `road-*` / `tile-*` unpickable.
- "Building" is always in the Add row: it switches to Outdoors if needed and places the building on the nearest free spot (`findFreeSpot` / `footprintRadius` in `@ves/shared/admin.ts`), then pans there (`focusView`, delayed so a camera remount doesn't tilt the view).
- The draft is one row, last save wins: two admin tabs editing at once overwrite each other.
- Ground look: `scene/Ground.tsx` colours each triangle with `groundColor()` (snow shades + grass peeking through), tuned by `defaultConfig.ground` (`grass` 0–1, `patchSize`, colours). Flat ground decorations live in the "Ground & paths" group (`AssetInfo.group = "ground"`, placed at y 0.04). Editor "Scatter" presets (`SCATTER` in `MapEditor.tsx`) sprinkle models with `scatterSpots()` (`@ves/shared/admin.ts`), clear of other objects; Ctrl+Z undoes.
- Admin dropdowns are `admin/Dropdown.tsx` (not `<select>`): stays open after a pick, search box when long, `onPreview` on hover. Previews go through `adminStore.preview` (`previewObjects` / `previewExtra` / `clearPreview`; `withPreview` in `EditorCanvas`), are never saved, and `commit()` clears them. Scatter is seeded so the hover preview equals what the button adds. Each editor object has its own `<Suspense>` so previewing an unloaded model doesn't blank the map.
- Grass/bush models (`grass-*`, `bush-*`, group "plants") are generated by `node scripts/make-grass.mjs` into `public/assets/custom/` (double-sided; `modelCache` keeps `side`).
- Character creator options are pictures: `ui/CharacterThumbs.tsx` renders each look once in a hidden 112px canvas (`preserveDrawingBuffer`, waits ~0.45 s for the idle pose) and caches data URLs by look; hovering an option/swatch previews it on the turntable.

## Accounts & roles
- Everyone (game and /admin) logs in with email + password; sign-up = email → 6-digit code by email → code + password + confirm. Shared rules in `@ves/shared/auth.ts` (`validateEmail/validatePassword`, roles `user`/`coadmin`/`admin`, `can()`); server in `apps/server/src/accounts.ts` (`/api/auth/*`, `requirePermission`), crypto in `admin/auth.ts` (scrypt passwords, HMAC-hashed codes, HS256 token with `tokenVersion`), tables `User` / `EmailCode`.
- Admins = `ADMIN_EMAILS` in `.env` (after they sign up). Co-admins are set in /admin → Users (admin only) and can only edit/publish the map. Roles are read from the DB on every request.
- `ALLOWED_EMAIL_DOMAINS` (default `gmail.com`, `*` = any). SMTP in `mail.ts` (no dependency; Gmail = smtp.gmail.com:465 + App Password in `SMTP_PASS`). Without SMTP in dev, codes are printed in the server log; in production sign-up is refused.
- Client: `src/auth/` (`authStore` persisted as `ves.auth`, `AuthScreen`); the Colyseus room's `onAuth` requires the token; one game tab per account (older one gets code 4001). `pnpm bot` signs a dev-only `bot:` token with `JWT_SECRET`.
- Flat tiles (`AssetInfo.tile`: lawns, floors) show Width/Depth in metres in the editor instead of Scale.

## Party games (game rooms)
- A map room with `game` (`RoomGameKind`: `"draw-guess" | "two-truths" | "story-relay" | "would-you-rather"`, set in the room editor → Game) is a game room: everyone inside plays together. Game House rooms 5–8 (`game-sketch`, `game-truths`, `game-story`, `game-rather`) are the defaults.
- Would You Rather: no points; `RATHER_BANK` (light questions first, then deeper ones; `ratherSet`), 15 s vote (auto-closes when everyone voted), results with faces, host "spotlight" invites someone to share why, manual Next, end summary.
- Rules engine (pure, tested): `@ves/shared/minigames.ts` — `createSession`, `syncMembers`, `tick`, `handleAction`, `viewFor` (per-player view: the host's list, other people's lies, the next keyword and other drawings stay on the server until revealed), `drawingsFor`. Timings in `defaultConfig.minigames`.
- Server: `apps/server/src/rooms/minigames.ts` (`MiniGames`, one session per room, membership from `buildingId` every 250 ms; messages `game` / `gameState` / `gameDrawings` / `gameError`). Drawings are image data URLs (≤ 48 KB), so the Colyseus transport `maxPayload` is 64 KB.
- Client: `game/minigame.ts` (store, `gameAction`), `ui/minigames/*` (panel opens on entering; Esc minimises; walking is paused while it's open). Host = first one in, or "Become host" when nobody hosts. Penguin mascot is an SVG in `ui/minigames/common.tsx`.
- Dev preview without a server or login: `http://localhost:5173/?debug=minigames` (`debug/MiniGameDebug.tsx`).
- **Table games** (team games, `TableGameKind`, now only `"connect-clues"`): a `model` with `props.game` (editor → Table game) is a game table. Seats within `minigames.connectClues.tableRadius` (2.4 m) of it get `ComponentInfo.table` (`getComponents`); whoever sits in them is that table's team (server `placeOf()`: table if seated at one, else the room). The session id / message `room` is the table's object id. `getAudibility` rule 2: two people seated at the same table hear each other at 100% (other seats stay private). Game House lobby (26 m deep) has 6 tables: `gh-cards-1/2` (4 seats) and `gh-clue-table-3..6` (6 seats).
- Connect the Clues: cases in `@ves/shared/clueCases.ts` (6 cases; each 4 suspects, 4 motives, 6 key + 4 misleading/alibi cards, 3 hints, timeline). Key cards are dealt first round-robin so everyone holds one; a player who stands up mid-case leaves their cards on the board. Only `publicCard()` fields reach clients before the reveal. Scoring in `defaultConfig.minigames.connectClues.points`.
