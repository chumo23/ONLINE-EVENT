# 产品规格：3D 虚拟活动地图（Virtual Event Space）

网页版的 3D 虚拟活动地图，结合 conference meeting 和游戏。

## 风格
- 低多边形（low-poly）、卡通着色（toon shading）的 3D，俯视角度的第三人称跟随镜头，类似 Pokemon 新作的视觉感觉，但**不能使用任何 Pokemon 的角色或素材**
- 主题：圣诞节、冰天雪地的城市。下雪粒子、积雪地面、圣诞树、灯饰、雪人、路灯暖光
- 素材使用 CC0 免费资源：Kenney.nl（City Kit / Holiday Kit）、Quaternius 或 KayKit 角色。在 `/public/assets/CREDITS.md` 记录来源

## 玩家
- 进入时有角色创建画面：选外观（至少：体型/肤色/发型/衣服颜色几种组合）、填 username
- username 以名牌显示在角色头上（drei 的 Html 或 Text，永远面向镜头）
- WASD 走路，Shift 跑步，有走路/待机动画，镜头平滑跟随
- 画面上有按钮可以开关镜头和麦克风
- 别的玩家的镜头画面显示在他角色头上方的小视频框（billboard）

## 距离沟通（proximity chat）
- 只有在一定距离内才能听到别人说话、看到别人的镜头
- 距离越远，音量越小、视频越透明，模拟现实：
  - 0–2m：音量 100%，视频不透明度 100%
  - 2–15m：线性递减到 0
  - 超过 18m：取消订阅该用户的音视频轨道（省带宽）
- 这些数值放在共用的 config 文件里，admin 之后可以调
- 用 LiveKit：所有人加入同一个 LiveKit room，客户端每帧根据距离调 `RemoteAudioTrack.setVolume()` 和视频元素 opacity，超出范围就 `setSubscribed(false)`
- 必须先写一个独立、可单元测试的"音频规则引擎" `getAudibility(listener, speaker, world) → { volume, videoOpacity, subscribed }`，后面的讲台、座位、建筑规则都加在这里

## 地图：城市
- 一个圣诞城市，有多栋建筑，玩家可以走进去（门口进入，室内是同一场景里的独立空间，或进门时切换场景——评估后选一个并说明理由，见 CLAUDE.md）
- 城市里有很多布告栏（bulletin board），admin 可以上传图片或 PDF 介绍活动详情；玩家走近按 E 打开全屏查看（PDF 可翻页）

## 建筑 1：Hall（礼堂）
- 用来办活动或开幕典礼
- 有舞台，舞台旁边有讲台（podium）
- 台下有多排观众座位

## 互动组件（component）
地图上的物体分两种：可互动组件和不可互动装饰品。玩家靠近可互动组件时显示提示"按 E 使用"。
1. **讲台 Podium**：玩家站上去后，他的麦克风声音和镜头整栋建筑里的人都能听到、看到，没有距离衰减（音量 100%）。同一时间只能一个人使用讲台。他的镜头同时显示在舞台大屏幕上
2. **座位 Seat**：玩家坐下后进入私人空间：听不到也看不到任何其他人，只能听到讲台；其他人也听不到他。按 E 或 WASD 站起来离开。一个座位只能坐一人
3. **装饰品**：圣诞树、雪人、路灯、长椅等，只有碰撞、不能互动

规则优先级（写进音频规则引擎）：
1. 讲台上的人 → 同一建筑内所有人：100%
2. 听者坐在座位上 → 只能听到讲台，其他全部 0
3. 说话者坐在座位上 → 别人听不到他
4. 不在同一建筑（一个在室内一个在室外）→ 0
5. 其他情况 → 距离衰减

## Admin 后台（/admin）
- 登录保护（先用环境变量里的 admin 密码 + JWT，之后可以升级）
- 地图编辑器：俯视 2D/3D 编辑画面，可以拖放、旋转、删除：建筑、布告栏、讲台、座位、装饰品；可以批量生成一排排座位
- 每个布告栏可以上传图片/PDF、设定标题
- 设定活动资料（活动名称、时间、介绍）
- 可调整距离衰减参数
- 按"发布"后，在线玩家会实时收到新地图（不用重新整理页面）
- 地图布局存成 JSON（每个物体：id、type、position、rotation、scale、props），存在 PostgreSQL

## 技术栈
- Monorepo（pnpm workspaces）：
  - `apps/client`：Vite + React + TS + React Three Fiber + drei + @react-three/rapier + zustand
  - `apps/server`：Node + Colyseus + Fastify REST + Prisma
  - `packages/shared`：共用 types、config、音频规则引擎
- 多人同步：Colyseus 同步位置、旋转、动画状态、外观、username、所在建筑、正在使用的组件
- 语音视频：LiveKit（开发用 Docker 跑 `livekit-server --dev`），server 负责签发 LiveKit token
- 数据库：PostgreSQL（Docker）+ Prisma
- 上传：开发阶段存本地 `/uploads`，写成可替换的 storage adapter，之后换 S3/R2
- `docker-compose.yml` 一键启动 postgres + livekit

## 开发阶段
1. 项目骨架：monorepo、docker-compose、一个有雪地地面和下雪效果的 3D 场景、一个方块角色可以 WASD 走、镜头跟随
2. 角色系统：角色创建画面、换装、动画、头上名牌
3. 多人同步：Colyseus 房间，看到其他玩家移动
4. 语音视频 + 距离衰减（音频规则引擎 + 单元测试）
5. 圣诞城市地图 + 建筑可进入 + 布告栏
6. Hall 礼堂 + 讲台 + 座位 + 舞台大屏
7. Admin 后台 + 地图编辑器 + 上传 + 实时发布
8. 优化与部署（性能、手机提示、cloudflared 测试、部署说明）
