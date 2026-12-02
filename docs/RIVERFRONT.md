# 黄浦江、滨江步道与外滩

## 地理数据

旧底图在陆家嘴边界处裁断了黄浦江，且浦西建筑群大半位于边界外。本版在原始开放街图快照旁额外读取四块地图片区，将同一对象的点、线和关系按原始编号合并，再提取完整黄浦江轮廓、支流、码头、浦西与北外滩街廓。背景层含 1,831 个建筑轮廓及分体。主城区的步行与车辆碰撞仍使用原范围，以免将背景街区误作可游玩地区。

数据文件 `public/data/riverfront.json` 保留查询范围和来源，采用开放数据库许可 1.0。重建用 `node tools/maps/build-river.mjs --fetch`，需先按地图文档安装数据工具并具备原始陆家嘴快照。原始文件齐全时，去掉 `--fetch` 即可离线重建。[开放街图署名及许可](https://www.openstreetmap.org/copyright)

## 水面与岸上识别

- 水面延用 three.js 0.187.0 官方 Water 扩展的镜像相机和裁剪面。两片短波纹理取自 Gary Todd 在浦东岸拍摄的日间江水，透视校正后提取反光的相对明暗。着色器依据距岸距离、栈桥位置、河道方向、视线倾角合成悬沙水色、风纹和散开的建筑倒影。河道方向来自 OSM 中心线 47088277。岸顶至水面约 2.4 米，风速、水位和悬沙变化采用场景取值。[Three.js Water 源码](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/objects/Water.js) · [上游许可](../public/vendor/three-LICENSE.txt) · [江面原片与本地全景](../public/data/river-water/views.html)
- 滨江铺装、防汛墙和栏杆沿实际水陆边线生成，码头另取开放街图中的栈桥。座椅、栏杆款式与灯具为识别步道空间而建模，具体安装位置是近似值。
- 渡船沿已测绘的东金线和泰公线水上航段往返。船尾约 110 米内的航迹用于生成随航线弯曲的螺旋桨扰流与两侧波列。船体参考 2012 年的双层渡轮，东昌路的两条登船栈桥、浮动趸船及带深色护舷的临水面按地图与 2017 年照片重建。航速、班次和波形为场景演示。[轮渡与码头摄影署名](../public/data/river-photos/credits.html)
- 海关钟楼、原汇丰银行大楼圆顶、和平饭店绿顶、外滩中心花冠、人民英雄纪念塔及外白渡桥采用独立构件。基本楼座来自开放街图，局部轮廓按实拍资料和历史建筑记录建模。和平饭店北楼 77 米的总高度和铜制方锥顶取自上海市国资委的历史建筑介绍。[和平饭店资料](https://www.gzw.sh.gov.cn/shgzw_zxzx_gqdt/20231201/6378815e44444373a1cc37f70ff88c34.html) · [上海市房屋管理局历史建筑清单](https://fgj.sh.gov.cn/yxlsjz/20200331/fe7b4d6f35774b708a2c5122849065bd.html)

## 浦东平视外滩

为使临江视角能辨认钟面、石柱、檐线和铜绿塔顶，工程采用 Gary Todd 于 2015 年 10 月 22 日在浦东拍摄的 5,184 × 3,456 原照。三张临江楼面图从同一原照提取并作透视校正。另保留江岸近排与城市后排的分层图；在浦东江边低视角内，根据外滩真实楼座及岸线对齐近排，后排作视差近似。侧移后原本被前排挡住的少量区域，使用同一照片的后排纹理补足。实际可见范围以原始取景为限。临江照片不等同于整座建筑的全方位测绘纹理，升高或从浦西方向观察会显示三维楼座。

源照片采用 CC0 1.0，随游戏提供的派生文件经过裁切、去除天空与水面、分层、色调调整及 WebP 转码。[Gary Todd 原图与授权](https://commons.wikimedia.org/wiki/File:The_Bund,_Shanghai_(22219366730).jpg) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

画幅北侧的中国银行大楼和周边历史建筑采用 J. Patrick Fischer 于 2012 年 1 月 4 日拍摄的 23,053 × 2,824 外滩全景补足。`bund-north.webp` 为裁切、去背景、调整色调并转码后的衍生图，仍按原照指定的 CC BY 3.0 署名许可提供。两张源照片的年份和站位不同，衔接属于地标识别用的近似配准。[J. Patrick Fischer 原图](https://commons.wikimedia.org/wiki/File:2012_Bund_Shanghai.jpg) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

## 浏览器核验

使用 Windows Chrome、Direct3D 11，在正常游戏中从滨江步道靠近护栏、从东金线渡口观察行船，再从俯瞰模式跟看船尾。22 秒录像保留游戏控件和完整画面。固定视角取相隔 1 秒的两帧，江面指定区域有 43.27% 的像素在至少一个色彩通道变化超过 3 级，同帧天空采样区域为 0%。江面区域采用画宽的 13%–67%、画高的 54%–71.2%，天空采用画宽的 20%–38%、画高的 13%–26%。[游戏录像](../artifacts/video/huangpu-water.mp4) · [同机位改版前后](../artifacts/screenshots/huangpu-water-comparison.jpg) · [主航道尾迹](../artifacts/screenshots/huangpu-ferry-wake.jpg)
