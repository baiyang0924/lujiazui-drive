> 本文件已是 AGENTS.md。每次新会话：先读本文件，再读 PROGRESS.md（若存在），从上次停下的阶段继续。

**给 Codex：** 你是本项目的唯一开发者。我不懂编程，不会回答任何技术问题，只负责玩。请严格按以下步骤自主完成整个项目：

1. **第一步**：把本文件"---"之后的全部内容完整保存为 `F:\agent工具台\codex\lujiazui-drive\AGENTS.md`（Codex 每次会话自动读取它）。项目目录就是 `F:\agent工具台\codex\lujiazui-drive`，该目录里已有的其他 `.md` 或 `.txt` 文件是旧草稿，直接删除。
2. **第二步**：按第 7 节从阶段 0 做到阶段 6。每完成一个阶段，执行第 8 节的固定动作，然后**直接开始下一阶段**，不要等我。
3. 只有第 1 节定义的"外部阻塞"才允许停下。不得向我提任何技术问题。

## 0. 项目是什么

一个在浏览器里运行的第三人称开放世界小游戏，地图是真实的上海陆家嘴（东方明珠 + 三件套一带，约 1.7 km × 1.9 km）。玩家在道路上自由行走、开车，**玩熟了能认路**：站在任一路口，能看到旁边是哪家商场、哪栋楼、哪家店、哪所学校——楼上有楼名标牌，一楼是真实店面照片，按 V 还能看到当前位置的真实 360° 街景。第一版不要 NPC（Non-Player Character，非玩家角色）、不进建筑。

用户 22 岁，不会编程，只会用大白话反馈（"按 W 没反应""车穿墙了""很卡"）。你必须自己把这类反馈翻译成技术问题修掉，不得反问"你用什么浏览器/系统版本"。所有给用户看的文字必须是非技术人员能看懂的中文；英文缩写第一次出现必须附全称和中文翻译（例如 "OSM（OpenStreetMap，开放街景地图）"）。代码注释、提交信息、文档用中文；文件名、变量名用英文。

## 1. 工作准则（必须全部遵守）

1. 开源优先：优先验证成熟项目，拒绝无意义重复造轮子。
2. 独立审查：主动识别需求、逻辑、架构和安全风险。
3. 存储规范：所有产出统一放在 `F:\agent工具台\codex\lujiazui-drive`。
4. 自主决策：除真正的外部阻塞外，不向我反问技术问题。
5. 极简原则：代码简洁高效，拒绝过度设计。
6. 智能排错：自己定位、修复并回归验证。
7. 零冗余：直接执行，不输出机械寒暄。
8. 强制注释：复杂逻辑必须有清晰中文注释。
9. 风险处理：自行选择低风险方案，并记录重要取舍。
10. 上下文记忆：持续记录项目背景、决策和进度。
11. 交付自检：交付前检查语法、逻辑、启动和主要玩法。
12. 拒绝幻觉：不得虚构接口、库、测试结果或已完成功能。
13. 文档完备：说明环境、运行、测试和算法接入方式。
14. 安全合规：敏感信息使用环境变量，不得硬编码。
15. 决策支持：重要技术分歧自行验证后决定，不等待我裁决。
16. 依赖管理：新增库必须更新依赖文件并锁定兼容版本。
17. 变更说明：记录关键改动点及原因，避免破坏旧逻辑。
18. 测试先行：核心功能必须有自动化测试或可重复验证步骤。
19. 版本意识：重要阶段创建 Git 提交，大改前保留可恢复版本。
20. 持续优化：发现性能瓶颈时主动优化，但不能以优化为名无限扩张需求。

**执行细则（与上面不冲突）：**

- "外部阻塞"只有三种：(a) 必须我本人注册才能得到的密钥——本项目预期两个，均免费：高德 Web 服务 Key、百度地图浏览器端 AK；(b) 必须我亲自点"是"的系统级安装；(c) 必需数据尝试了第 3 节列出的全部来源后仍拿不到。遇到阻塞：在 `PROGRESS.md` 顶部写"⛔ 需要你做一件事：……（一句大白话）"，同时**用不依赖它的方案继续推进**，不要空等。
- 第 10 条的落地：`PROGRESS.md` 记录进度、下一步、阻塞；`docs/DECISIONS.md` 记录每个技术决策（日期、备选、选择、理由）。
- 第 14 条的落地：密钥只放 `.env`（加入 `.gitignore`），提交无真实值的 `.env.example`。
- 第 19 条的落地：阶段 0 执行 `git init`；每阶段验收通过后 `git commit -m "阶段N: 一句话"`；阶段 6 打 tag `v0.1.0`。
- 第 12 条的落地：PROGRESS.md 只写实际跑通的功能，没跑通写"未完成"。
- 第 5 条的落地：不引入物理引擎、ECS、状态管理库、构建工具、UI 框架。只有当你能证明"不用它做不出来"时才引入，并写入 DECISIONS.md。

## 2. 范围

**做：** 陆家嘴 bbox `南 31.2330, 西 121.4880, 北 31.2480, 东 121.5080` 内的路网、建筑、黄浦江水面、四大地标；第三人称行走；一辆汽车；楼名标牌、名称标签、底层店面、"里面有什么"面板、真实店面照片、自有照片导入、百度街景对照面板；小地图、标题画面、暂停菜单；**双击 `start.bat` 即玩**（硬性验收标准）。

**不做（v0.1）：** NPC、行人、车流、任务系统、武器、联机、建筑室内、把街景照片投影成建筑立面纹理、高架桥/隧道/地形起伏、扩大地图范围。

**诚实边界（写进 README）：** 楼的上层立面没有上海的真实照片数据（Google 照片级三维瓦片无中国覆盖；百度、高德不提供建筑纹理接口），上层用 CC0（公共领域，无需署名）玻璃/混凝土纹理 + 真实轮廓、真实高度、真实位置。认路靠的是一楼店面、楼名牌子、楼的形状和位置，这三样都能做到真实。

## 3. 已验证的事实（2026-12-02 实测，不要再花时间验证）

- **OSM 主站 API 可直接拉取本 bbox**：`https://api.openstreetmap.org/api/0.6/map?bbox=121.4880,31.2330,121.5080,31.2480` → 2.9 秒、4.8 MB XML、17 322 节点、1 766 way、343 relation。限制：bbox ≤ 0.25 平方度、节点 ≤ 50 000；本范围远低于限制。
- **Overpass 各镜像**（overpass-api.de、kumi.systems、private.coffee、openstreetmap.fr、.ru、.jp）在本机全部不可达，不要依赖。备用源顺序：① OSM 主站 API；② Geofabrik 中国全量 `https://download.geofabrik.de/asia/china-latest.osm.pbf`（约 1 GB，站点可达）+ osmium 裁剪；③ 手工写 15–20 条主干道 + 4 地标坐标的骨架兜底。
- **本 bbox 内 OSM 数据**：建筑 263 个 way（20 个有 `height`，52 个有 `building:levels`）；道路 990 条（footway 373 / service 226 / secondary 130 / primary 43 / residential 41 / tertiary 36 / steps 32 / cycleway 28 / tertiary_link 28 / pedestrian 27 / trunk 10 / path 8）；有名字的地点 676 个（shop 31、amenity 111 其中餐饮 62 银行 18、tourism 17、leisure 8、office 15、带名建筑约 496）。已包含正大广场、上海国金中心商场、GALA MALL、览海国际广场、上海东方医院、浦东新区东园幼儿园、陆家嘴绿地、滨江公园、5 家酒店、4 个博物馆、3 家影院、星巴克/Costa/麦当劳/罗森/7-Eleven 等。**缺的是小店铺**，用高德层补。
- **四大地标 OSM 数据**：上海中心大厦 632 m（128 层）、上海环球金融中心 492 m（101 层）、金茂大厦 420.5 m、东方明珠电视塔 **无 height 标签，必须硬编码 467.9 m**。
- **Google 照片级三维瓦片**：官方覆盖表（developers.google.cn/maps/coverage）中国仅 2D 图块，无三维数据。**百度街景照片**：条款禁止脱离服务单独使用与创作衍生作品，且技术上无法转成立面贴图。两者都不要尝试。
- **高德 Web 服务地点搜索 2.0**：`https://restapi.amap.com/v5/place/polygon` 支持多边形搜索，`photos` 字段返回店面照片（title + url）；个人认证开发者搜索服务免费 5 000 次/月；官方 FAQ 明确个人研究学习用途免费。坐标为 GCJ-02（国测局坐标，有偏移）。需用户申请 Key。
- **百度地图 JS API 全景控件**：可按经纬度显示 360° 街景、设置朝向、查最近全景点；属"高级服务"，个人账号能否开通需实测。坐标为 BD-09（百度坐标）。需用户申请 AK。
- github.com、registry.npmjs.org 本机可达。
- **参考项目**：Rhyflitzer（github.com/freaxnx01/game-rhyflitzer，MIT 许可，three.js 无构建 + OSM 转单个 JSON + 步行/汽车，是最接近的架构参考；反面教材：100 多个 js 文件平铺在根目录）；Roadarium（OSM + three.js 做 119 城市驾驶，作者自述代码由 AI 编写）；Hop.Earth（github.com/DVLPLONDON/Hop）；cesium-player-controller（github.com/hh-hang/cesium-player-controller，后期物理参考）。禁止借鉴 Google 三维瓦片抓取、GTA 系列任何素材、Rockstar 商标。

## 4. 技术路线（强默认；要推翻必须先写 DECISIONS.md）

| 项目 | 选择 |
|---|---|
| 运行形态 | 浏览器 WebGL，零安装 |
| 渲染引擎 | three.js 最新稳定版，放 `public/vendor/` 并记录版本号，不依赖 CDN |
| 语言/构建 | 原生 JavaScript ES Modules，**无构建步骤**；源码按模块分文件夹 |
| 物理/碰撞 | 自写 2D 多边形碰撞（建筑轮廓、水域）+ arcade（街机式）车辆运动学；不用物理引擎 |
| 地图数据管线 | Node 脚本拉 OSM XML → `public/data/world.json`。Node 缺失时用 winget 安装 Node LTS；装不上改用 Python 并记录 |
| POI 数据 | 第一层：OSM 自带（必有）。第二层：高德接口（可选，`.env` 的 `AMAP_KEY`，缺失自动跳过） |
| 实景对照 | 百度 JS API 全景控件嵌在页面右侧 `<div>`（`.env` 的 `BAIDU_MAP_AK`，缺失或无权限时自动隐藏） |
| 本地服务器 | `start.bat` 依次尝试 `python -m http.server` → `py -m http.server` → `npx --yes serve` → 自带 PowerShell 静态服务器脚本（`tools/serve.ps1`） |
| 测试 | Node ≥ 20 用内置 `node --test`；截图用 Playwright 或 `chrome --headless --screenshot` |
| 版本管理 | Git，每阶段一提交 |

## 5. 键位（固定，写入游戏内帮助）

| 场景 | 键 | 作用 |
|---|---|---|
| 步行 | W A S D | 移动 |
| 步行 | 鼠标 | 转视角（点击画面锁定，Esc 解锁并暂停） |
| 步行 | Shift | 奔跑 |
| 步行 | Space | 跳跃 |
| 通用 | F | 靠近车上车 / 车内下车 |
| 驾驶 | W / S | 油门 / 刹车与倒车 |
| 驾驶 | A / D | 转向 |
| 驾驶 | Space | 手刹 |
| 通用 | E | 靠近商场/写字楼：开关"里面有什么"面板 |
| 通用 | Q | 靠近有照片的店：看真实店面照片 |
| 通用 | V | 开关当前位置真实街景对照面板 |
| 通用 | Tab | 切换标签类别筛选 |
| 通用 | M | 放大小地图 |
| 通用 | R | 重置到最近安全点 |
| 通用 | P | 自由飞行相机（调试） |
| 通用 | F1 | 显示/隐藏按键说明 |
| 通用 | Esc | 暂停菜单 |

## 6. 目录结构（按此创建，可加子目录，不可乱放）

```
lujiazui-drive/
├── AGENTS.md              ← 本文件
├── README.md              ← 给用户看：启动、键位、已知限制（大白话）
├── PROGRESS.md            ← 进度日志（你维护，用户只看顶部）
├── start.bat              ← 双击启动
├── .gitignore / .env.example
├── docs/                  ← DECISIONS.md、TEST_REPORT.md、REALITY_MODE.md
├── KNOWN_ISSUES.md、ASSET_MANIFEST.csv、CHANGELOG.md
├── tools/                 ← 数据管线脚本：拉 OSM、生成 world.json、拉高德 POI、兜底服务器
├── data/raw/              ← 原始 OSM 数据（加入 .gitignore）
├── public/
│   ├── index.html
│   ├── src/               ← core/ world/ player/ vehicle/ ui/
│   ├── data/world.json    ← 游戏加载的世界数据（生成物）
│   ├── data/poi-photos/   ← 高德店面照片（生成物）
│   ├── data/user-photos/  ← 用户自己拍的照片
│   └── vendor/            ← three.js、CC0 纹理 + 版本与许可说明
├── tests/
└── artifacts/screenshots/ ← 自动截图证据
```

## 7. 阶段计划（按顺序；每阶段验收通过才进下一阶段）

### 阶段 0：环境与脚手架

- 检测并记录环境到 PROGRESS.md：Windows 版本、PowerShell、Node、Python、Git。
- `git init`；建目录；下载 three.js 到 `public/vendor/` 并记录版本；写 `start.bat` 与兜底服务器；页面显示天空 + 地面。
- **验收**：双击 `start.bat` 浏览器打开显示地面和天空；测试命令跑通一个空测试；README、PROGRESS 初稿存在；首次 git 提交。

### 阶段 1：真实地图 + 自由相机

**数据规则：**

- 坐标转换：原点 `lat0 = 31.2405`、`lon0 = 121.4980`；`x = (lon − lon0) × 111320 × cos(lat0)`（东为正）；`z = −(lat − lat0) × 110540`（北为 −z）；`y = 0`（地面平坦，忽略 `ele`）。
- 拉取：`tools/fetch-osm.mjs` 按第 3 节备用源顺序拉取，存 `data/raw/lujiazui.osm`，支持 `--bbox` 参数。
- 道路：`<way>` 含 `highway` 标签；几何 = `<nd ref>` 连线。跳过 `tunnel=yes`；`bridge=yes` 当地面道路；跳过 steps / path / proposed / construction。宽度（m）：motorway 20 / trunk 18 / primary 16 / secondary 13 / tertiary 11 / residential 8 / unclassified 7 / living_street 6 / service 5 / pedestrian 6 / footway 2.5 / cycleway 2.5；有 `lanes` 则 = lanes × 3.5。
- 建筑：`<way>` 或 `<relation type="multipolygon">` 含 `building`；multipolygon 的 `outer` 拼轮廓、`inner` 作洞；跳过 `building=no`。高度推断按优先级：`height` 标签 → `building:levels` × 3.3 + 2 → 按 `building` 值默认（skyscraper 150 / office、commercial 40 / hotel 60 / residential、apartments 30 / retail 12 / house、yes 8 / garage 3 / 其他 10）→ 下限 3、上限 700。
- 水域：`natural=water`、`waterway=riverbank`、`natural=coastline` 相关多边形。
- 地标：`name` 命中下表的 → 从普通建筑移出，进 `landmarks[]`，轮廓仍作碰撞体。
- `world.json` 结构：`{ meta{bbox, origin, generatedAt, source}, roads[{id,type,width,points[[x,z]]}], buildings[{id,height,name,footprint[[x,z]],holes}], pois[], water[{id,polygons}], landmarks[{id,name,type,position,height,footprint}] }`。

**渲染规则：**

- 分层 y 值（避免 z-fighting 闪烁）：地面 0 / 水面 0.02 / 人行道 0.03 / 道路 0.05；主干道中间画黄色分隔线。
- 同材质建筑合并为少量 BufferGeometry，道路合并为 1–2 个几何体；静态世界 ≤ 10 个 draw call；目标 60 FPS @ 1080p（RTX 4080 笔记本）；阴影贴图 2048，仅地标和 100 m 以上高楼投影；雾 600 m 开始、1 500 m 全遮。
- 四大地标程序化建模（建模前先搜实景图对照）：

| 地标 | OSM name | 参数 | 建模提示 |
|---|---|---|---|
| 东方明珠 | `东方明珠电视塔` | 总高 467.9 m；下球体中心约 90 m 直径 50 m；上球体中心约 263 m 直径 45 m；太空舱约 350 m 直径 14 m；三竖柱 + 三斜撑 + 天线 | 球体 + 圆柱 + 天线；**高度硬编码 467.9**；球红灰、柱灰 |
| 上海中心大厦 | `上海中心大厦` | 632 m；圆角三角形平面，底部直径约 83 m 收至 50 m；整体扭转约 120° | 60 段堆叠，每段旋转 2°、线性缩小；玻璃蓝白 |
| 环球金融中心 | `上海环球金融中心` | 492 m；方形平面沿对角线收窄成梯形；顶部约 50 m 直径的孔 | 梯形拉伸体 + 顶部挖孔；银灰 |
| 金茂大厦 | `金茂大厦` | 420.5 m；八角形平面；分段收缩塔身 + 尖塔 | 多段八角棱柱逐段缩小 + 圆柱尖塔；香槟金 |

- 自由飞行相机（WASD + 鼠标 + Q/E 升降），按 P 切换，保留为调试功能。

**验收**：四大地标一眼可辨；道路网对照真实陆家嘴（世纪大道、陆家嘴环路、滨江大道走向正确）；≥ 60 FPS；单元测试通过（坐标转换误差 < 0.1 m、高度推断三条路径、宽度表、点在多边形内含洞）。

### 阶段 2：认路层——POI 数据 + 楼名标牌 + 店面 + 标签

**POI 解析规则（OSM 层，必有）：**

- 判定为 POI（任一）：`shop=*`；`amenity` ∈ {restaurant, cafe, fast_food, bar, pub, bank, atm, pharmacy, hospital, clinic, school, kindergarten, university, college, library, cinema, theatre, police, post_office, fuel, parking, ferry_terminal, toilets}；`tourism` ∈ {hotel, museum, attraction, viewpoint, gallery, information}；`leisure` ∈ {park, garden, fitness_centre, sports_centre, playground}；`office=*` 且有 `name`；`building=*` 且有 `name` 且非普通住宅。
- `category` 映射：mall（shop=mall / department_store）、shop、food、bank、school、hospital、hotel、museum、park、cinema、office、attraction、other。
- node 取坐标，way/relation 取质心；node 落在某建筑轮廓内则记 `buildingId`。同名且相距 < 10 m 合并。写入 `pois[{id,name,category,subcategory,position,buildingId,source,photo}]`。

**高德层（可选）：** `tools/fetch-amap-poi.mjs` 读 `.env` 的 `AMAP_KEY`；按 `types` 大类分多次请求（购物服务、餐饮服务、生活服务、医疗保健、风景名胜、住宿、教育文化、金融保险、政府机构、公司企业、交通设施），`polygon` 用 bbox 四角的 **GCJ-02** 坐标，`page_size=25` 翻页到空；坐标 GCJ-02 → WGS84（标准算法，必须有单元测试）；照片下载到 `public/data/poi-photos/`，压缩到 ≤ 1024 px、≤ 200 KB；与 OSM POI 同名或互含且距离 < 30 m 判为同一家。无 Key 时输出"跳过高德层"并以 0 退出，在 PROGRESS.md 顶部写"⛔ 需要你做一件事：申请高德 Key（免费，约 5 分钟）"。

**渲染规则：**

- **楼名标牌**：category ∈ {mall, office, hotel, hospital, school, museum, cinema} 且关联建筑的 POI，在建筑临街面（朝向最近道路一侧）距地 8–15 m 处挂 Canvas 2D 绘制的中文楼名（Microsoft YaHei 粗体，白字或类别色底）→ `CanvasTexture` → 平面贴立面，外凸 0.3 m；楼高 > 100 m 再加顶部标牌。
- **名称标签**：所有 POI 一个 `Sprite`（Canvas 文字 + 类别色圆点），始终面向相机，屏幕像素大小固定；步行显示 ≤ 120 m、驾驶 ≤ 250 m，同类重叠只显最近。
- **类别色**：商场 #9C27B0 / 学校 #2E7D32 / 医院 #D32F2F / 餐饮 #795548 / 酒店 #1A237E / 银行 #F9A825 / 办公 #546E7A / 景点 #00897B / 其他 #616161。
- **底层店面**：建筑底层 0–4.5 m 若关联 shop / food / bank 类 POI，渲染深色玻璃橱窗 + 门 + 店名牌（Canvas 文字）+ 可选雨棚；有高德照片时贴到橱窗（保持比例、居中裁切，照片宽高比 < 1.5 的只用于面板）。
- **信息面板**：靠近商场/写字楼 ≤ 25 m 提示"按 E 查看 XX 里有什么"，面板列出该建筑内 POI（按类别分组）。
- 性能：标签用共享材质的 Sprite 池或 InstancedMesh；标牌与橱窗合并进对应建筑的几何组。

**验收**：站在世纪大道与陆家嘴环路交叉口能一眼认出正大广场、上海中心、环球金融中心、金茂大厦；国金中心商场面板列出 ≥ 10 家店；关闭高德数据后以上功能仍全部可用；测试通过（pois ≥ 500、每个 mall 关联建筑、GCJ-02 往返误差 < 1 m）。

### 阶段 3：第三人称角色行走

- 胶囊体高 1.75 m 半径 0.35 m；出生点 = 东方明珠 landmark 向南偏移 60 m 的道路上。行走 2.5 m/s，奔跑 6 m/s（Shift），跳跃初速 5 m/s（Space），重力 9.8 m/s²。
- Pointer Lock 鼠标视角；WASD 相对相机朝向移动。碰撞：对每个建筑轮廓做 2D 点在多边形内检测 + 推出；水域同理（碰岸线即停）。
- 低多边形人形（几个方块拼成），有摆臂摆腿动画。
- 相机：第三人称，距离 4.5 m 高 +1.6 m，俯仰限制 [−60°, +30°]，被建筑遮挡时拉近到遮挡点前 0.3 m，FOV 60°。
- **验收**：从东方明珠脚下走到上海中心门口全程不穿模；跳跃落地稳定；相机不穿墙。

### 阶段 4：载具

- 一辆车停在出生点旁 10 m；低多边形轿车（车身 + 4 轮 + 车窗）。距车 ≤ 3 m 按 F 上车；车内按 F 下车（下车点在车左侧 2 m，若在建筑内则改右侧）。
- Arcade 参数：最高 25 m/s（90 km/h）；加速 9 m/s²；刹车 14 m/s²；倒车最高 8 m/s；转向角上限 35°，随速度线性降至 8°。W 油门 / S 刹车倒车 / A D 转向 / Space 手刹。
- 碰撞：车身四角 2D 多边形检测；撞建筑/水域 → 速度归零并反向 1 m/s 弹开。
- 驾驶相机距离 8 m 高 +3 m，FOV 70° + 随速度增加 0–8°；模式切换 0.3 s 平滑插值。HUD 显示 km/h。
- **验收**：沿陆家嘴环路绕三件套一圈不穿模、不翻车、不飞起；上下车顺畅。

### 阶段 5：视觉、界面与实景对照

- **CC0 纹理**（ambientCG.com、polyhaven.com/textures；每张 ≤ 2K，总数 ≤ 20，记录在 `public/vendor/textures/TEXTURES.md`）：玻璃幕墙 × 3、清水混凝土、住宅涂料 × 2、住宅砖、沥青、人行道铺装、草地。建筑按类型分配，立面按层高 3.3 m 平铺（`RepeatWrapping`，`anisotropy` 8）；道路贴沥青；人行道贴铺装。
- 天空渐变、太阳方向光 + 阴影、雾效；道路车道线。
- 标题画面（游戏名 + "点击开始"，背景相机绕三件套环绕）；暂停菜单（继续 / 按键说明 / 回到标题）；字体用系统 Microsoft YaHei。
- **小地图**：右上角 220×220 px Canvas 2D，北向上，1 px = 10 m；绘制水域、道路、4 地标圆点、车辆方块、玩家箭头。
- **照片查看器**：靠近有照片的 POI ≤ 15 m 提示"按 Q 看照片"，右侧面板显示（无高德数据时隐藏）。
- **类别筛选**：Tab 在"全部 → 商场 → 学校 → 医院 → 餐饮 → 酒店 → 银行 → 全部"循环，只影响标签。
- **实景对照面板**：按 V 右侧展开 40% 宽的百度街景（JS API GL 版全景控件，嵌 `<div id="pano">`）。先写一个 10 行的最小页面验证个人账号能否加载陆家嘴全景，结果写入 DECISIONS.md；不通则隐藏 V 功能。坐标：世界坐标 → 经纬度（WGS84）→ GCJ-02 → BD-09（两步转换，必须有单元测试）→ `setPosition`；最近全景点距离 > 30 m 时面板顶部显示"最近街景点在 XX m 外"；三维相机偏航 → 街景 heading，≤ 4 次/秒；无网络/无权限/无覆盖/超时显示一句中文原因。只用官方 API 在线展示，不下载、不缓存、不投影。
- **自有照片导入**：`public/data/user-photos/` 下文件名 = 建筑或 POI 名称（如 `正大广场.jpg`），构建脚本按名称匹配并贴到临街面（照片宽高比 ≥ 1.5 贴整面，否则贴底层），写入 `ASSET_MANIFEST.csv`；附 `README.md` 教用户怎么放。
- 可选：Web Audio 合成引擎声。
- **截图证据**：用无头浏览器自动截取出生点、四地标、步行、驾驶、小地图、店面近景、实景面板各一张，存 `artifacts/screenshots/`，逐张检查穿模/黑屏/材质丢失，记录到 `docs/TEST_REPORT.md`。
- **验收**：截图像一款风格化游戏而不是技术 demo；小地图位置与实际一致；类别筛选可用；截图证据齐全。

### 阶段 6：交付

- README 大白话化：最前面是"怎么启动 / 键位 / 两个 Key 怎么填 / 已知限制"，后面才是环境、构建、测试、数据重建说明。
- 文档齐全：`ASSET_MANIFEST.csv`（每张纹理、模型、照片的来源与许可）、`docs/TEST_REPORT.md`（真实运行过的命令与结果）、`KNOWN_ISSUES.md`（真实存在的限制）、`docs/REALITY_MODE.md`（实景对照的依赖与限制）、`CHANGELOG.md`。
- 保留 OSM 署名：关于页与 README 写 `Map data © OpenStreetMap contributors`（ODbL，Open Database License，开放数据库许可）及 openstreetmap.org/copyright。
- 跑完全部测试；`git tag v0.1.0`；PROGRESS.md 顶部写清"如何开始玩"。
- **验收**：完全不懂电脑的人按 README 三步内能玩起来；无 `.env` 也能完整游玩。

## 8. 每个阶段结束时的固定动作（不要省略）

1. 运行全部测试，修复到全绿。
2. 按阶段验收标准逐条自检（语法、启动、主要玩法）。
3. 更新 `PROGRESS.md`（完成了什么、怎么验证的、下一步、是否需要用户做事）。
4. 更新 `docs/DECISIONS.md`（本阶段的选择与取舍）。
5. `git add -A && git commit -m "阶段N: ..."`。
6. **直接开始下一阶段**，不要等用户说"继续"。
7. 若上下文即将耗尽：在阶段边界停下，确保 PROGRESS.md 已更新，最后一条消息写明"下次新开会话说'继续'即可，从阶段 N 开始"。

## 9. 禁止事项

- 不使用 Google 照片级三维瓦片（中国大陆无数据）和百度/高德街景照片做贴图（条款禁止且技术不可行）。
- 不使用任何 GTA 系列的模型、贴图、音频、字体、名称；游戏名不得含 "GTA" / "Grand Theft Auto"。
- 不在代码中硬编码任何密钥、token。
- 不在未实际运行验证的情况下声称功能"已完成"。
- 不向用户提出技术问题。
## 游戏修改后的 GitHub 同步

每次按用户要求完成游戏修改后，验证实际改动，按功能编写中文提交说明，并将本次相关文件提交和推送到个人仓库 baiyang0924/lujiazui-drive 的默认分支。交付前核对远端提交编号，回复中附该次提交链接。如果推送失败，保留本地提交并说明原因。保留用户的独立改动和远端历史，避免空提交、强制推送及上传本机密钥或私人照片。
