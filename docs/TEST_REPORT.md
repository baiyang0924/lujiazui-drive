# 游玩与数据验证记录

## 0.6.0 · 九街坊实物与游玩

- 从首页打开 757 弄，读取游戏中的位置链接，按住前进穿过人行入口。相对于门线，实测从门外 5.2 米走到门内 8.0 米。两处入口各抽验 10 个通行点，四段围界的中点均有碰撞。无人机起飞、返回人物与召车均在街坊内实际操作。[757 弄实机](../artifacts/screenshots/jiufang-757-entrance.jpg)
- 地图在街坊内自动放大，显示门、地块边界和已建围墙，可切回整个金杨街区；点楼能查看外墙及高度依据。[资料覆盖地图](../artifacts/screenshots/jiufang-survey-map.jpg)
- 在阻断外网的浏览器打开 785 弄、杂货店和运动场上空。8 处高架机位可由实拍切入对应桥面驾驶，2 处首末站机位切入地面步行。另在 390 像素宽触屏视口完成高架切换。[中环实拍对照](../artifacts/screenshots/jiufang-highway-comparison.jpg) · [运动场与住宅全景](../artifacts/screenshots/jiufang-parcel-overview.jpg)
- 已运行 Node 测试及 `tools/qa-jiufang-browser.cjs`。757 弄 GLB 的字形和材质均在本地，未配置百度密钥也能打开源站位置链接。针对网页链接的检查只验证目的地和坐标，原作者网页本身需要联网。
- 开发复测时发现高架照片以步行模式打开会被机动车道楼层判定拦下。已改为从对应行驶方向和桥面层直接驾驶，并分别组织两个行驶方向的连拍。

## 0.5.0 · 金杨街面与跨区运行

本版在 Windows 上执行 `npm test`，77 项全部通过。

- 从首页进入金桥路站 2 号口，用 V 打开 2026 年定向实拍，并对照近机位三维。另从游戏入口查看商城、金芝苑入口与金杨路枣庄路公交站。到站门、候车处和商铺的相机保留实际地理位置；墙面取样、街景年份、估计高度在来源页面逐项列出。[站口与原片](../artifacts/screenshots/v5-jinqiao-compare.jpg) · [金杨路公交站牌](../artifacts/screenshots/v5-jinyang-bus.jpg)
- 地铁站前至枣庄路、金杨路路口的连通道路长 1,113.24 米，按半米步距检查 2,237 处位置，均能通过行人碰撞检测。另验证张杨北路和金杨路三条实际河桥。站前中环快速路的估计高差与地面通行分离。
- 在 Windows 的 Chrome 中实际操作标点、步行、上车加速、下车、无人机升高与降落；分别在 1280 × 850 和 390 × 844 触屏视口，从 M 的地图进入全市图、点选静安富民路、飞到标点、落地、召车驾驶，再清除标记并刷新。两个精细区的总览显示约 7.8 公里间距。[精细街区总览](../artifacts/screenshots/travel-area-overview-desktop.jpg)
- 禁止浏览器请求外部域名后，直接从无人机入口进入嘉定，所在瓦片正常读出 1,404 栋建筑及 200 段道路，能落地和召车；再从金杨切回东昌路与原陆家嘴街景。另从全新解压的 Windows 离线副本验证系统 PowerShell 服务、地铁街照、外滩 8K 球图以及青浦楼栋详情。

## 0.4.0 街面、分层道路与全市地图

2026 年 12 月 2 日，在 Windows 的 Chrome 中用正常游玩入口检查。运行 `npm test`，全部 63 项通过，涵盖步行驾驶、实拍文件、位置与楼高来源、路口标线、分层通行、全市离线包索引和附近机位匹配。

- **普通住宅街面**。从首页到东昌路，在大鼓米线、佳佳米线前用玩家眼高对照 2019 年第 77 帧。三段实拍墙面分别为 63.53、50.66 和 60.11 米。照片的门头及相对先后可逐段核对，遮挡物和高楼层有推估。[近机位对照](../artifacts/screenshots/dongchang-comparison.jpg) · [位置及误差](DONGCHANG_FRONTS.md)
- **地面、桥上与地下**。在陆家嘴东路检查路口分流和实际道路铺装。在世纪大道连廊检查桥体与梯段，由陆家嘴站 1 号口步行到 2 号口，驾车通过银城中路地道。检查南浦大桥约 2.89 公里的螺旋引桥与主跨跟拍，并验证同一平面坐标的上下层高度分别连续。延安东路立交用龙柱位置及尺寸校核承托桥面。[沿街标牌](../artifacts/screenshots/grade-gantry-comparison.jpg) · [跨江与立交](../artifacts/screenshots/bridge-structures-comparison.jpg)
- **上海全市与附近街景**。逐一打开 16 个区，在全市图点选楼栋并查看高度来源。隔离外部请求后，上海中心附近的本地定向照和明珠环球图均能打开。嘉定的独立联网测试返回两个机位，显示距所选楼栋 93 米、摄于 2017 年 6 月 27 日的街道照片。500 米内缺图时页面会显示无结果。[嘉定街景](../artifacts/screenshots/shanghai-atlas-jiading-photo.jpg) · [本地球图](../artifacts/screenshots/shanghai-atlas-offline-photo.jpg)
- **Windows 与手机入口**。分别通过 `tests/windows-node-launch.py` 与 `tests/windows-fallback.py` 验证启动、端口冲突和实例复用。在只有系统 PowerShell 的路径下，用 GET 和 HEAD 读取地图分包、桥墩剖面及市界文件，内容与磁盘一致。在 Chrome 触屏模拟器以 390 × 844、360 × 640、740 × 360 三种视口操作首页、地图楼栋、定向照与球图。14 个来源页引用的 51 个本地目标与 310 份本地街景影像均可读取。[东昌路手机画面](../artifacts/screenshots/phone-dongchang.jpg) · [地图里的街景](../artifacts/screenshots/phone-atlas-photo.jpg)
- **黄浦江**。在滨江以固定视角比较间隔 1 秒的两帧，并在渡轮后方观察尾流随航线转动。水面、渡船及对岸建筑能在同一画面观看。[22 秒实机录像](../artifacts/video/huangpu-water.mp4) · [江水取样与测量](RIVERFRONT.md)

## 离线街景扩展实测

- **文件与轨迹。** 在本地逐张完整解码 306 个机位的主图及 4 张球图兼容版本，图像尺寸与清单一致。用 `node --test` 验证逐张署名、采集次序、相邻机位的方向与间距、四张球图及桥面校准。此次整套 43 项测试通过。
- **沿街认路。** 从游戏的实景入口进入东昌路，点下一站、跳到「东泰路路名牌」、点照片再按方向键前进，最后从路牌机位进入三维。390 × 844 窄屏下，跳到「富城路路名牌」再前进、后退，页面与播放器都没有横向溢出。[东昌路桌面截图](../artifacts/screenshots/street-residential-shops.jpg) · [富城路手机截图](../artifacts/screenshots/street-fucheng-mobile.jpg)
- **两岸球图。** 在外滩机位打开三维对照并转向陆家嘴三件套。两侧宽度相差 1 像素，能看见东方明珠和三件套。以机位为起点的射线沿明珠、上海中心塔身方向分别在约 898 米、1,592 米处命中对应模型。转身朝西仍可见真实位置上的外滩建筑。再切回环桥球图，方向路标仍可用。模拟全景播放器下载失败时，环桥及外滩均回退到本地宽 4,096 像素的展开图。[外滩球图与三维实机截图](../artifacts/screenshots/street-bund-sphere.jpg) · [角度与高程依据](STREETVIEW.md)

## 0.2.0 实测

在 Windows 上使用本机启动入口和开启 Direct3D 11 的 Chrome 复核。项目用 `node --test` 检查三维资产、离线照片、层级碰撞和完整示范路线，31 项均通过。Windows 主启动器与仅有系统 PowerShell 的后备启动器均实测通过，包括模型、实拍、播放器及开源模型压缩包的读取。

- **环岛认路。** 从首页进入实拍，打开同向三维对照，在东方明珠和国金中心两侧视线之间切换。依次沿全景方向路标 1 → 2 → 3 → 2 → 1 行进，换站前后的朝向保持到测试记录的千分之一度，俯仰和视场保持一致。此项检查衡量程序切换是否连续。摄影机相对现实地标的估计残差另见[校准记录](STREETVIEW.md)。
- **步行。** 从三个全景进入三维后均落到 7.2 米的环桥步行层。用玩家前进键沿三条实际梯段从地面到桥上再下楼，另从桥下穿行、向桥缘走，并登上东方明珠广场的 4.2 米环廊。南侧楼梯在跳转后仍然可走。建筑内通道未纳入步行范围。
- **江面。** 用上一版和本版在完全相同的位置、朝向、高度及视场拍摄，浦东岸能看见外滩楼群及江面反射。固定相机推进场景时钟后，水面区域的颜色随波纹改变。两条渡船航线上检查的坐标都位于河道内。[同机位对比](../artifacts/screenshots/river-comparison.jpg) · [5.6 秒实时录制](../artifacts/screenshots/river-motion.mp4) · [江岸测量方法](RIVERFRONT.md)
- **正常游玩入口。** 验证滨江和渡口机位、V 键开关实拍、城区地图、回到标题和进入驾驶。390 × 844 窄屏下可进入滨江实拍，没有横向溢出。用真实控制器逐点走完从丰和路到花园石桥路约一公里的示范路线并检查碰撞。
- **资料。** 对该版本全部 26 个建筑部件检查离线模型解析、地标总高及来源，并核对当时所有机位的尺寸、日期及许可。23 个由地图匹配的建筑单体，配准计算及误差含义见[模型记录](CITY_MODELS.md)。

[东方明珠广场入口近景](../artifacts/screenshots/plaza-entrance.jpg) · [本版街区鸟瞰](../artifacts/screenshots/v2-overview.jpg) · [东方明珠实拍对照](../artifacts/screenshots/v2-compare-pearl.jpg) · [国金中心实拍对照](../artifacts/screenshots/v2-compare-ifc.jpg) · [手机版实拍](../artifacts/screenshots/v2-mobile-real.jpg) · [渡船](../artifacts/screenshots/river-ferry.jpg)

## 0.1.0 历史验证环境

2026 年 12 月 2 日，Windows 11 家庭中文版。Node.js 24.21.0，Python 3.14.7，PowerShell 7.6.9，Git 2.52.0，Chrome 160。另用 Windows 自带的 Windows PowerShell 验证启动回退。

## 用户入口

- 执行 `python -X utf8 tests/windows-node-launch.py`。通过真实的 `start.bat` 启动三次，验证同一项目复用原地址、其他服务占用端口时换端口，以及端口记录丢失后仍能找到已有实例。
- 执行 `python -X utf8 tests/windows-fallback.py`。将可执行搜索路径限制为 Windows 系统工具，从 `start.bat` 启动，核对返回的首页、脚本、三维引擎和地图与磁盘一致。验证本地配置、端口冲突及缺失文件响应。
- 执行 `node --test`。15 项通过，覆盖路网、四个地标及终点、照片文件与授权、坐标往返、碰撞、起跳、转向、上下车、安全重置、辅助街景接口和完整路线。
- 通过 `node tools/fetch-osm.mjs` 从开放街图官方来源实际获取数据，并用当前快照重建世界。执行 `node tools/fetch-amap-poi.mjs`，无密钥时正常跳过，现有地图不受影响。

## 浏览器内实玩

1. 在 Chrome 打开本机服务，载入实际三维城区。通过按钮从全景进入丰和路，按 F 上车，持续按 W 加速。车速与位置均变化。
2. 通过 M 查看放大地图，E 查看附近真实地点，Esc 暂停并回到标题。实际加载四座地标图鉴中的本地照片，并检查独立练习起步时关闭小地图。
3. 用实际游戏控制器的前进、奔跑和转向输入，沿 64 个真实路网拐点从东方明珠附近走至上海中心。路线约 1,002 米，每一步均检查建筑和水体碰撞。浏览器端走完触发「找到上海中心了」，独立抵达次数写入本机存储。自动化使用加快时钟推进的方式验证，不代表步行所需的现实时间。
4. 从图鉴启动带提示的上海中心练习，检查完整地图上的线路和街名。通过 P 从街面切到俯瞰并返回。切换到 390 × 844 的窄屏，验证标题、帮助、开始与附近地点按钮。
5. 在正大广场的店面视角检查楼名、商户标牌与街面展示。按建筑归属推断店招摆位，其实际楼层和门面朝向可能不同。本机测试照片注入后可在建筑上显示，原图保持比例。
6. 未配置个人服务密钥。街景控件的朝向、坐标、无覆盖、关闭和延迟回调均使用模拟服务验证。高德实况照片和百度现场全景尚未通过真实账户测通。

## 0.1.0 画面与性能

[开场全景](../artifacts/screenshots/overview.jpg) · [四塔外形](../artifacts/screenshots/landmarks.jpg) · [步行](../artifacts/screenshots/walking.jpg) · [驾驶](../artifacts/screenshots/driving.jpg) · [商场门面](../artifacts/screenshots/storefront.jpg) · [地标实拍图鉴](../artifacts/screenshots/photo-atlas.jpg) · [路线地图](../artifacts/screenshots/guided-map.jpg) · [练习抵达](../artifacts/screenshots/arrival.jpg) · [窄屏](../artifacts/screenshots/mobile.jpg)

在 1920 × 1080、单倍像素的无头 Chrome 中，图形接口报告实际使用 NVIDIA GeForce RTX 4080 Laptop GPU、Direct3D 11。在出生点静止时去掉预热帧，连续 120 个浏览器动画回调的平均间隔为 4.17 毫秒。另外从正常游戏入口持续按 W，步行和驾驶分别预热 30 帧、采样 240 帧，平均回调间隔为 4.167 和 4.184 毫秒，驾驶样本达到 35 公里/小时。以上读数覆盖本机短时间场景和浏览器回调。

另用 Chrome 的 SwiftShader 纯软件渲染完成画面回归。1440 × 900 的城市俯视短测约每秒 6.7 至 8 帧。用本机浏览器游玩应开启图形加速。
