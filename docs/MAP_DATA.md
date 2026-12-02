# 地图与地点资料

## 离线底图

本版于 2026 年 12 月 2 日从开放街图（OpenStreetMap）官方接口下载陆家嘴地图。范围为东经 121.488° 至 121.508°、北纬 31.233° 至 31.248°，东西约 1.90 公里，南北约 1.66 公里。游戏内向右为东、向前方的负 Z 方向为北，每个单位代表一米。[下载同一范围的最新地图](https://api.openstreetmap.org/api/0.6/map?bbox=121.488,31.233,121.508,31.248)

地图资料 © OpenStreetMap contributors。派生的离线数据库 `public/data/world.json` 采用开放数据库许可（Open Database License，ODbL）1.0。文件内保留来源、署名、许可和原图对象编号。编号开头 n、w、r 分别对应地图上的点、线、关系。[开放街图版权](https://www.openstreetmap.org/copyright) · [许可全文](https://opendatacommons.org/licenses/odbl/1-0/)

| 已纳入游戏的数据 | 当次数量 | 处理方式 |
| --- | ---: | --- |
| 道路与人行道 | 876 段 | 按边界裁剪折线；车道数或道路类别决定宽度。 |
| 普通建筑 | 300 个轮廓 | 处理多边形、庭院及跨边界部分；同一建筑可有多个轮廓。 |
| 高出裙楼的建筑构件 | 53 个 | 分属 29 个普通建筑轮廓，依据原图的构件轮廓及高度或层数生成。 |
| 地标 | 4 座 | 独立保留位置、脚下轮廓与高度；东方明珠的中心取天线所在位置。 |
| 水面 | 6 块 | 按实际岸线裁剪黄浦江及内陆水面。 |
| 公园及绿地 | 78 块 | 公园、花园、草地等带面积的地块。 |
| 具名地点 | 260 条 | 取店铺、商场、医疗、办公、景点等名称，归并相距 10 米内的同名点。 |

普通建筑轮廓有 17 个记录了明确高度，41 个可按层数估高，基础地图对其余楼房按用途估高。0.2.0 另用 2020 年中国建筑高度数据为其中 132 个轮廓取得遥感估值。仅在轮廓内部有至少三个合格的 10 米像元且地图缺少高度或层数时取中位数，保留地图数据以及单体模型的优先级。重建命令为 `python tools/build-building-heights.py`。[Wanben Wu 的原始数据与许可](https://zenodo.org/records/7064268)地图中的商场与门店按地理位置关联。开放街图快照中，正大广场轮廓内可找到餐饮、影院和服饰店等 15 个其他条目，上海国金中心商场内有 6 个其他条目，其中包括地铁出入口。门店、道路通行方式和桥隧现场情况可能随时间变化。

## 重建底图

日常游玩直接使用自带地图。在项目目录下使用 Node.js 24 执行下列命令可更新底图。第一步只安装数据制作工具，第二步下载地图并更新数据。

```powershell
npm ci --prefix tools/maps
node tools/fetch-osm.mjs
```

已下载的原图位于 `data/raw/lujiazui.osm`。离线重建可执行 `node tools/fetch-osm.mjs --input data/raw/lujiazui.osm`。在线下载支持 `--bbox 西,南,东,北`。Windows 下载工具会读取系统代理设置。

## 可选的高德地点与照片

把 `.env.example` 复制为项目目录内的 `.env`，在 `AMAP_KEY=` 后填写高德开放平台申请的 Web 服务密钥。执行 `node tools/fetch-amap-poi.mjs` 后刷新游戏。程序分类型搜索该范围，照片字段保留服务返回的网址。在线照片可能展示场所内部、商品或周边。搜索范围和地点数受接口规则及账户额度影响。[高德地点搜索文档](https://lbs.amap.com/api/webservice/guide/api-advanced/newpoisearch)

高德图层保存在单独的 `public/data/amap.json` 文件内，地点标明高德来源。查询失败会保留上一次成功的图层。没有配置密钥时程序会跳过，随游戏分发的高德图层为空。本版已验证无密钥流程；转换、去重匹配及图片地址读取使用了样例测试，真实授权查询需使用有权限的密钥。

## 工具来源

制作地图时使用 xmldom 解析原始地图文件，使用 polygon-clipping 裁剪边界。经纬度与高德、百度坐标之间的转换使用 gcoord 1.0.8 的本地副本，许可随附在 `public/vendor/gcoord-LICENSE.txt`。[xmldom](https://github.com/xmldom/xmldom) · [polygon-clipping](https://github.com/mfogel/polygon-clipping) · [gcoord](https://github.com/hujiulong/gcoord)
