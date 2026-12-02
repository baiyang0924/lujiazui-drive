# 陆家嘴建筑模型

游戏中有 26 座来自公开模型库的建筑单体。与这座城区相符的模型在离线制作时对齐地图，按米参与同一街景渲染。四座标志性建筑另按 467.9、632、492 和 420.5 米校正总高。数据包及索引随程序提供，运行时从本机读取。

## 建筑作者及修改

- **上海中心和上海环球金融中心**。采用 NanoRay 的两份单体模型。保留旋转的幕墙、分段设备层、塔冠开口及塔身切面。按开放街图轮廓配准方位和宽度，调整日光玻璃、天光反射和近处窗格。署名 4.0。[上海中心](https://sketchfab.com/3d-models/shanghai-tower-e24fd5a66bbb4faaa7a8e26d3e7478fa) · [环球金融中心](https://sketchfab.com/3d-models/shanghai-wfc-ce4389da68b54732b216fc04f765d4db)
- **东方明珠**。从 jingjing-haili 发布、说明中署名张祥的《陆家嘴金融区》分离塔身、框架和圆形基座。重新匹配天线位置、米制总高和观景层高度，并调整红色玻璃、斜撑及观察廊材质。署名 4.0。[原作](https://sketchfab.com/3d-models/the-lujiazui-financial-district-5b886f70b79e497ebe1834017866472e) · [署名 4.0 许可](https://creativecommons.org/licenses/by/4.0/)
- **金茂、国金中心双塔及周围写字楼**。FlightGear 的上海地景包含 Julien Nguyen 制作的独立建筑网格和相应的外墙图集。本次采用 22 份源模型，国金中心原始文件内有两个可分别配准的塔体，游戏中共显示 23 座单体。依照开放街图校正位置与朝向，招商银行大厦切除拆分收录的低层附楼，保留原有纹理坐标并调整日光材质。以通用公共许可证第 2 版分发。逐栋记录了文件地址及原始作者页面。[金茂原模型](https://scenery.flightgear.org/models/2085) · [官方地景许可](https://wiki.flightgear.org/Howto:Make_an_airport) · [逐栋来源](../public/data/city-models/credits.json)
- Sketchfab 模型通过 Allen Institute for AI 发布的 Objaverse 存档取得。导入前核对模型文件内的署名、授权、作者账户和公开展示页。[Objaverse 数据集](https://huggingface.co/datasets/allenai/objaverse)
- 浏览器使用 three.js 0.187.0 随库的 glTF 加载器、骨架工具和几何工具。三份文件的导入路径调整为项目内的副本。[three.js](https://github.com/mrdoob/three.js) · [MIT 许可](../public/vendor/three-LICENSE.txt)

## 配准与局限

对每个 FlightGear 物体比较其水平投影轮廓与对应主建筑、裙房或高层构件的凸包，保留匹配的轮廓、旋转量及尺度。原始朝向协助消除对称立面的歧义。23 个放置单体的凸包交并比中位数为 0.878，最小值为 0.613。这个数值只描述平面凸轮廓对齐程度，不能据此推断玻璃、门窗或楼层出入口的实测误差。[逐栋配准记录](../public/data/city-models/alignment.json)

原作者模型的精细程度有所不同。三座创作者单体合计约 20.9 万个三角面；FlightGear 项目面向飞行模拟，部分楼外墙使用低分辨率图集。近处的窗框、反射和部分颜色是渲染细节。重大改建后的立面及街面入口仍需对照实拍画面。

## 重新制作

1. 展开 FlightGear 的随附[源文件包](../public/data/city-models/flightgear-source.zip)，其中含原始 AC3D 网格与纹理。几何制作保留的地景放置记录和转换脚本也在压缩包内。
2. 按[来源索引](../public/data/city-models/credits.json)的 file 地址获取三份署名模型，分别保存为 `e24fd.glb`（上海中心）、`ce438.glb`（环球）、`5b886.glb`（包含东方明珠的陆家嘴金融区），与解出的文件放在同一目录。
3. 使用安装了 NumPy、Pillow 和 Shapely 的 Python，在游戏目录执行 `python tools/rebuild-city-models.py 原始文件目录`。转换结果位于 `public/data/city-models`。游玩无需执行此步骤。

[GPL 2.0 全文](../public/data/city-models/GPL-2.0.txt) · [CC BY 4.0 全文](../public/data/city-models/CC-BY-4.0.txt)

## 东方明珠城市广场

六处低层商业建筑的橱窗与石材使用已打包的通用照片材质。橱窗以约 8 米为一组绕楼体连续展开，弧形商业翼的端墙及檐口使用石板图像。画面中的窗框、门与玻璃倒影用于表现近景材质，具体门店的立面和入口位置仍为近似。[街区外墙素材及许可](../public/data/facades/credits.html)

广场铺地沿用 OSM 步行区 40040197 的边界。弧形商铺 1211163026、1211163027 有 `building=retail` 和 `layer=1`，保留商业建筑轮廓。邻近窄楼 166125926、沿街小亭 1211163028 和 965004729 也保留原占地。实景重建把这五处的屋面估为 3.9–5.3 米。原场景给其中两处套用了 33.9 米和 34.2 米的栅格高度。第六处 965004728 有明确的屋顶卡丁场兴趣点，屋面取 4.2 米。展示柱、广场台阶和桥面各有独立几何。[OSM 广场及周边](https://www.openstreetmap.org/way/40040197) · [东方明珠运营方介绍 4.2 米城市环廊](https://m.opg.cn/en/newsCenter/newsInfo/1769538053256994816.html)

九根展示柱中，西侧六根以 2016 年天桥两处照片中的同一柱顶交会定位。东侧三根以第二处观察方位与商业翼中线相交定位。西侧坐标由两个机位推算，机位配准自身仍有数度角误差。仅柱面贴图使用开放照片，来自 © Grab and KartaView Contributors 的第 1188117113 张，依 CC BY-SA 4.0 分发。原图上的四角依左上、左下、右下、右上为 (295,1772)、(298,2008)、(372,2014)、(372,1776)。透视矫正输出 84 × 245，增加 10% 对比度。现场展示内容属于拍摄当天。[第一机位](https://kartaview.org/details/3278921/0) · [第二机位](https://kartaview.org/details/3278921/1) · [改编图像及许可](../public/data/city-models/credits.html)

中央台阶从广场地面升至 4.2 米环廊。几何参照白天现场照片中的两组石滑道与种植槽、环形钢网架雨篷、红色“上海欢迎您”字牌。拍摄日期不同，2016 年夜景中的活动投影屏幕与白天开放的雨篷分别可在实景和重建中看到。儿童滑道、柱面、雨篷、布旗、字牌与各级踏面的细部尺度均为照片估算。运营方活动图和 2019 年实地照片只作目视参考。[2019 年现场照片](https://sisy1017.pixnet.net/blog/posts/7119457094) · [2025 年运营方活动现场](https://msmgpictures.opg.cn/en/newsCenter/newsInfo/1883714901846740992.html) · [文旅局关于户外大屏的资料](https://whlyj.sh.gov.cn/zhbgg/20240729/afda41f0d9484e58bacc66e643a2f010.html)

东方明珠原作者模型的三根斜撑与 OSM 的 524195837、524195857、524195877 三处低层节点对位。原模型在 12.3 米层的斜撑中心距塔轴约 58 米，原始方位约为 17°、137°、258°，方位以南为 0° 朝东为正。三个地图节点距塔轴约 49 米，方位约为 42°、158°、278°。模型整体旋转 22°，下部半径系数约为 0.84，向 82 米层渐变至 1，并剔除广场入口范围内与新台阶、雨篷重叠的原作低层构件。[斜撑节点示例](https://www.openstreetmap.org/way/524195837)

## 国金中心、中银大厦与浦东海关

国金双塔原始贴图为 64 × 128，中银大厦为 64 × 256，浦东海关为 64 × 64。游戏在这四栋楼的对应立面上叠加分别采自该楼的照片材质。国金和中银图集各为 1024 × 2048，海关图集为 1024 × 1024。国金幕墙保留水平层间带与设备层格栅，中银按浅石竖肋和蓝玻璃间的 V 形分界调整外观，海关使用棕色石板、窄窗与竖向玻璃带。中银和海关沿街的部分大面改用米制纹理坐标，避免原始飞行模拟器的低面数网格将单扇窗拉至数层高。幕墙照片作为可重复的取样，窗户、倒影及单个办公室的数量与状态会有差异。图集保持独立文件，屋顶等区域继续使用模型自带的原图。[国金建筑师 Pelli Clarke & Partners](https://pcparch.com/work/shanghai-ifc) · [四张原片及授权、拍摄日期、派生图对应表](../public/data/city-models/civic-photo-sources.json)

国金商场西北的弧形主门厅沿 OSM 526005642 在两座塔脚间的六段边缘贴合。门厅正立面、对角支撑参考了 2025 年 11 月 26 日的现场照片。Apple 浦东玻璃筒取 OSM 地下商店与圆形步行区的中心坐标，玻璃筒半径 5 米、高 13 米，由 12 片曲面玻璃围合。入口下的旋梯以视点相关的图像表现纵深，可步行范围止于地面。2024 年前庭改建后，新场地设有 10 株铁冬青，成对植入 5 组花岗石与柚木座椅。树冠由同一场地实拍分离，树位角度、树高、座椅轮廓和铺装细部为照片估算。游戏碰撞保留了玻璃筒面向广场的开口。[玻璃结构工程师资料](https://www.eocengineers.com/projects/apple-pudong-109/) · [曲面玻璃供货方资料](https://www.trosifol.com/zh/projects/laminated-glass-news/technology-retail-store-in-shanghai-china) · [WAA+ 前庭改建项目](https://www.waa-ap.com/projects/apple-store-shanghai-ifc-plaza)

照片图集可用 [制备脚本](../tools/prepare-civic-facades.py)重建。将来源表中的四张原图存入同一目录，文件名以底线替换空格，运行 `python tools/prepare-civic-facades.py <原图目录>`。脚本根据图像实际宽度换算角点坐标，处理透视、拼接与透明背景。[照片与模型许可](../public/data/city-models/credits.html)
