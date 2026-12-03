# 金杨九街坊周边道路、金桥立交与公交实拍

从游戏内的「街面机位」可直接选择下列位置。按 V 打开原片，在「同向三维对照」中并排看道路弯向、屏障、支架与标志。点「到三维街面」后，高架机位进入相应车道的驾驶座，地面机位进入步行。

| 位置与行驶方向 | 本地启动后从首页打开 | 可辨认的实物 |
| --- | --- | --- |
| 中环东南向，五洲大道与内环高架路预告 | [进入对照](http://127.0.0.1:4173/?view=compare&point=jiufang-wuzhou-preview) | 路线图、锦绣东路 2 km 预告 |
| 中环西北向，民星路与周家嘴路 | [进入对照](http://127.0.0.1:4173/?view=compare&point=jiufang-minxing-board) | 虹桥枢纽、民星路、周家嘴路方向箭头和左侧电子提示 |
| 中环东南向，杨高中路匝道 | [进入对照](http://127.0.0.1:4173/?view=compare&point=jiufang-yanggao-ramp) | 路肩上的杨高中路箭头与 40 匝道限速牌 |
| 金桥立交，锦绣东路分流 | [进入对照](http://127.0.0.1:4173/?view=compare&point=jiufang-jinxiu-fork) | 锦绣东路 1.5 km、杨高中路出口、80 限速及车道上方设备 |
| 金桥立交，浦东机场方向 | [进入对照](http://127.0.0.1:4173/?view=compare&point=jiufang-airport-lanes) | 小型车、大小型车车道，浦东机场、杨高中路方向与限速组合 |
| 九街坊以西，金杨路金口路首末站 | [进入对照](http://127.0.0.1:4173/?view=compare&point=jiufang-terminal-poles) | 长廊东端的三根路线牌、太阳能板、时刻表箱、站前两道黄字与站后铁栏 |

![2018 年民星路方向预告牌与同向驾驶视角](../artifacts/screenshots/jiufang-street-minxing-board.jpg)

![2019 年金杨路金口路首末站与同向行人视角](../artifacts/screenshots/jiufang-street-terminal-poles.jpg)

## 来源与定位精度

中环路使用 KartaView 四次行车记录。牌面按原图四角校正，按照片一侧设置朝向，保留摄于 2018 年 6 月或 9 月的显示内容。8 个高架机位和 2 个地面机位均为定向照片。完整图及所有裁片保留作者、拍摄日和许可证。[逐图署名](../public/data/jiufang-streets/credits.html) · [裁切四角与原始 GPS](../public/data/jiufang-streets/sources.json)

5 处门架沿两条 OSM 车行中心线布置。对每次拍摄，在相邻帧测出同一牌面的像素宽度。由行车记录坐标的沿路移动量和近大远小关系估计固定门架里程，再按牌面边缘向镜头反求航向、俯仰与视角。3 处有不同日期的独立估算，两次结果相差 15.4 米（民星路）、16.4 米（杨高中路匝道）和 8.6 米（锦绣东路）。五洲大道预告与浦东机场分车道只取得同次拍摄的相邻帧。两条桥面的高度沿游戏内 OSM 道路结构插值，驾驶视点高 1.68 米。门架尺寸、屏障接口与灯杆间距为估算，建筑与标志之间的遮挡会随方向改变。[中环西北行](https://www.openstreetmap.org/way/373900041) · [中环东南行](https://www.openstreetmap.org/way/372796436)

中环两条车道在游戏坐标 x 7160–8175 范围内换用本段沥青、水泥防撞墙、左侧横纹实板、右侧通透条带及分流前的中央防眩板。同一屏障上的重复面板与灯杆之间采用估计节距。牌背是支架和金属背板，每个牌面只装在原片所示朝向。[杨高中路匝道原帧](https://kartaview.org/details/1297749/907) · [锦绣东路分流原帧](https://kartaview.org/details/1255873/1908)

## 地面核对

金杨路金口路首末站采用 2019 年 7 月 18 日连续步行照片。三根站牌的线路板和时刻表逐根从源照片取样，前两根可读到 182、723、815、977 和 339、843、961、1052 等当年线路。原片中站前有两排地面黄字、白色分隔线和红白矮桩，候车廊端部有带尖顶的细铁栏和低车棚。黄字从站前实际可见笔画提取。灰白附属小屋的前墙、百叶和退进按照片校正，小屋背面边界沿用 Overture。站牌中心按候车廊东端和站点位置估算，双机位以 3 根太阳能牌和长廊末柱校正，原手机 GPS 仍单独保留。[首末站原片](https://kartaview.org/details/3389277/100) · [站前文字](https://kartaview.org/details/3389277/102) · [首末站 OSM](https://www.openstreetmap.org/node/4923299043) · [建筑轮廓来源](../public/data/jinyang/credits.html)

九街坊周界约 560 米长的金杨路沿线有 16 块经道路边界裁切的人行道网格，采用同一金杨路步行序列中的砖面样本。各门口的实际砖型、色差、坡道尺寸未逐段测量。枣庄路 × 金杨路商业街角的红白矮桩由同序列街口照片和路缘位置估算。九街坊门前一带的「金杨路金桥路」「金杨路枣庄路」双向共 4 个站点来自 OSM；这些点的站名与线路可查看，站亭外形没有逐站实拍资料。[转角实拍](https://kartaview.org/details/3389277/75) · [地面铺装](https://kartaview.org/details/3389277/96) · [沿街站点 1](https://www.openstreetmap.org/node/3041217877) · [沿街站点 2](https://www.openstreetmap.org/node/3041219017) · [沿街站点 3](https://www.openstreetmap.org/node/3063303754) · [沿街站点 4](https://www.openstreetmap.org/node/4992513247)

## 重建与回归

`python tools/build-jiufang-streets.py` 使用 Pillow、NumPy、OpenCV、Shapely，下载原平台已模糊处理过的原片后生成 `public/data/jiufang-streets`。可用环境变量 `JIUFANG_STREET_CACHE` 指定缓存目录。发布时直接使用已生成的本地文件。

`node --test tests/jiufang-streets.test.mjs` 检查门架方向和所在桥层、跨次拍摄误差、实拍原作者和裁切数据、两处地面机位、街具网格、全部材质以及真实运行模块的建模结果。

Windows Chrome 禁用外部网络请求后，桌面逐一打开 10 个机位并点击「到三维街面」，8 个显示「驾驶 · 中环路」，2 个显示「步行 · 金杨路」。390 × 844 视口也从锦绣东路的 80 限速牌对照成功回到高架驾驶。6 张同机位截图位于 `artifacts/screenshots/jiufang-street-*.jpg`。
