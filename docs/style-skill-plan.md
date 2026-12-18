# Snow Town 风格：素材分类 + Skill 规划（草案）

目标：把这几天做出来的「圣诞雪城 · 糖果玩具风」整理成一套可重复用的规则和素材库，
之后不管是加新建筑、新房间、新 UI 面板，都能一次做对风格，不用每次靠截图来回调。

---

## 1. 素材分类（建议）

现在 `assets.ts` 有 144 个 id，`group` 只有 6 种（ground / plants / cabins / characters / interior / games），
有些混在一起（例如道路和地毯都在 ground，路灯和礼物在 kenney 原始分类）。建议改成「用途」两层分类：

| 大类 | 子类 | 现有例子 | 来源 |
|---|---|---|---|
| **A. 地面 Ground** | 道路 / 石板路 | `road-*`, `path-*`, `driveway-*` | Kenney roads |
| | 草地 / 地砖 | `lawn-*`, `floor-*`, `grass-*` | 自制 |
| | 地毯 | `rug-round`, `rug-noot`, `rug-noot-snow` | 自制 |
| **B. 建筑 Buildings** | 可进入的小屋 | `cabin-*`（12 个，含 `cabin-game`） | 自制 |
| | 城市背景楼 | `building-*`, `house-*` | Kenney |
| **C. 节日装饰 Holiday** | 树 / 雪人 / 礼物 / 糖果棒 / 袜子 / 姜饼 | `tree-*`, `snow-*`, `present-*`, `candy-*`, `sock-*`, `gingerbread-*` | Kenney Holiday |
| | 灯光 | `light-*`, `lights-*`, 路灯发光 sprite | Kenney + 自制 |
| **D. 植物 Plants** | 草丛 / 灌木 / 石头 | `grass-*`, `bush-*`, `rocks-*` | 自制 |
| **E. 室内家具 Interior** | 座椅 / 书架 / 壁炉 / 窗 / 壁灯 / 讲台 | `armchair`, `bookshelf`, `fireplace`, `window-night`, `wall-sconce` | 自制 |
| **F. 游戏玩具 Games & toys** | 大型道具 | `giant-die`, `pawn-*`, `giant-card`, `toy-blocks`, `balloon-bunch` | 自制 |
| | 机台 / 桌 | `arcade-machine*`, `claw-machine`, `card-table`, `beanbag-*` | 自制 |
| **G. 角色 Characters** | 玩家部件 | Kenney Mini Characters（发型 × 服装 × 调色） | Kenney |
| | NPC / 吉祥物 | `npc-*`（13 个），Noot | 自制 |
| **H. 2D UI** | 吉祥物图 / favicon / 背景 | `ui/noot*.png`, `favicon-*`, `creator-bg.jpg` | 团队 / 自制 |
| | 海报 / 规则牌 | `public/samples/*.svg` | 自制 |

落地方式（**已完成**）：
1. `assets.ts` 新增 `ASSET_CATEGORIES`（8 类：ground / buildings / street / holiday / plants / interior / games / characters）和 `CATALOG` 表，每个模型一个大类 + 子类 tags；漏填会 type error，`assets.test.ts` 也会检查。
   - 比原规划多了 **Street**（路灯、围栏、长椅、路牌），原本混在节日装饰里。
   - 旧的 `AssetInfo.group` **保留不动**：它会影响摆放高度和地面防闪烁，跟分类是两回事。
2. 后台所有模型下拉选单按 8 类排序分组，搜索框也会搜 tags（例如搜 "rugs"、"toy train"、"lights"）。
3. 资料夹不动（避免已发布的地图坏掉）。
4. `CREDITS.md` 改成按同样大类整理。

---

## 2. 风格规则（Skill 的核心内容）

### 2.1 3D 模型
- **材质**：全部 MeshToonMaterial（3 阶灰度 gradient），不用贴图，颜色靠顶点色 / 材质色；要发光就给 `emissive`（灯泡、屏幕、招牌）。
- **造型**：方块 + 椭球 + 圆锥组合，边角不倒圆；比例「矮胖」，屋顶厚雪（`SNOW`/`ICING`）。
- **单位**：道具用公尺、正面朝 +z；小屋用 1 单位模型 × scale 6–8。
- **每个模型要有一个「记忆点」**：门上招牌、屋顶大道具（骰子、棋子）、角落积木塔、灯泡边框。
- **地面图案**（地毯）用平面多边形叠层，不用贴图；图案从镜头方向（+z 为下）画。
- 生成器：`scripts/make-cabins.mjs`（`box / ellipsoid / cone / beam / flatEllipse / flatStroke / pixelText / die / pawn`）。

### 2.2 调色板
| 角色 | 颜色 |
|---|---|
| 圣诞红（主色） | `#c0392b` `#a8322d` `#d8343a` |
| 松绿 | `#2b6b35` `#2f5d46` |
| 金 / 暖黄（点缀、边框） | `#e9b949` `#f2c14e` `#ffcf4a` |
| 木头 / 巧克力（UI 深底） | `#3b2418` `#2e1d14` |
| 夜蓝（UI 深底、天空） | `#1d2a3a` `#1c2440` `#3f74c9` |
| 奶油 / 雪白 | `#fbf7f0` `#fffaf2` `#f4f6fb` |
| 玩具彩色（只用在 Games 区） | 红 `#e2413b` 黄 `#ffcf4a` 蓝 `#3d8bd9` 绿 `#3fae5a` 橘 `#ff8a3c` 紫 `#a557d6` |
| 粉色腮红 | `#ff9fb3` |

规则：一个画面最多一个「高饱和主角」，其余用奶油 / 木头色压住；**地板避免高反差小格子**（会晕，见 arcade 地板的教训：同色系双色、1 m 格子）。

### 2.3 2D UI
- HUD：半透明深色胶囊（`border-radius: 999px`，背景 rgba 深灰 0.6–0.7），白字，阴影 `0 4px 16px rgba(30,50,80,.15)`。
- 卡片：12px 圆角、奶油底、木头色字；强调用圣诞红按钮 + 金边。
- 右侧 dock：方形圆角按钮，图标 + 10px 粗体小字，展开时橘色 `rgba(232,118,58,.92)`。
- 字体：系统 sans（`system-ui, "Segoe UI", "Microsoft YaHei"`）；标题可加粗，不用花俏字体。
- 吉祥物 Noot 出现在：载入画面（跑步两帧，上下跳、不倾斜）、favicon、NPC、地毯。
- 所有玩家看到的文字都是英文。

### 2.4 房间布置清单（新房间照着摆）
1. 主题（`InteriorTheme`）+ 地毯（企鹅）
2. 一面墙放「主角」：大屏幕 / 壁炉 / 街机列（**有屏幕的墙不放柱子**）
3. 四角：圣诞树或大道具
4. 墙上：壁灯 2–3 个、窗、规则牌（布告栏）
5. 留出走道：门口到房间中心 2 m 内不放东西
6. 互动区：座位圈 / 牌桌（座位朝向规则：朝中心 = 角度 + π）

---

## 3. Skill 结构（草案）

```
snow-town-style/
├── SKILL.md                 何时使用、工作流程（下面）、禁止事项
├── references/
│   ├── palette.md           2.2 调色板 + 使用规则
│   ├── assets.md            第 1 节分类表 + 每个 id 的尺寸 / 碰撞 / 建议缩放
│   ├── models.md            2.1 造型规则 + make-cabins 辅助函数说明与范例
│   ├── ui.md                2.3 HUD / 卡片 / dock 的 CSS 片段
│   └── rooms.md             2.4 布置清单 + 座位朝向 + 地图 JSON 范例
└── scripts/
    ├── validate-map.mjs     parseMapDocument 检查（取代临时测试档）
    ├── preview-models.html  模型预览页（今天用过的临时渲染页，正式化）
    └── publish-map.sh       写入 MapRelease + 同步草稿（今天反复用的那段指令）
```

`SKILL.md` 的工作流程：
1. 先读 `references/palette.md` 和对应的 reference（做模型读 models.md，做房间读 rooms.md）。
2. 新模型 → 写进 `make-cabins.mjs` → 用 preview 页看图 → 登记 `assets.ts` + `CREDITS.md`。
3. 改地图 → `validate-map` → `publish-map` → 进游戏截图确认（外观拉远看、室内看全景）。
4. 检查清单：没有高反差小格子、屏幕前没东西挡、建筑离路 ≥ 4 m、门口通道净空、英文 UI。

注意（作业规定）：
- skill 资料夹名称和内容都不能出现 AI 品牌名。
- 若要放进 repo，放在 `tools/snow-town-style/`（**不要**放在名字带品牌的隐藏资料夹里），需要时再复制到个人的 skills 目录。

---

## 4. 建议顺序
1. 先做第 1 节的分类调整（改 `group` + 加 `tags` + admin 下拉分组），约半天。
2. 把今天的临时脚本正式化成 `scripts/`（validate / preview / publish）。
3. 写 `SKILL.md` 和 references，用「再做一个新房间」实际跑一次验证。
