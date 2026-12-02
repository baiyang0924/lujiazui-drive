# 游玩与数据验证记录

## 验证环境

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

## 画面与性能

[开场全景](../artifacts/screenshots/overview.jpg) · [四塔外形](../artifacts/screenshots/landmarks.jpg) · [步行](../artifacts/screenshots/walking.jpg) · [驾驶](../artifacts/screenshots/driving.jpg) · [商场门面](../artifacts/screenshots/storefront.jpg) · [地标实拍图鉴](../artifacts/screenshots/photo-atlas.jpg) · [路线地图](../artifacts/screenshots/guided-map.jpg) · [练习抵达](../artifacts/screenshots/arrival.jpg) · [窄屏](../artifacts/screenshots/mobile.jpg)

在 1920 × 1080、单倍像素的无头 Chrome 中，图形接口报告实际使用 NVIDIA GeForce RTX 4080 Laptop GPU、Direct3D 11。在出生点静止时去掉预热帧，连续 120 个浏览器动画回调的平均间隔为 4.17 毫秒。另外从正常游戏入口持续按 W，步行和驾驶分别预热 30 帧、采样 240 帧，平均回调间隔为 4.167 和 4.184 毫秒，驾驶样本达到 35 公里/小时。以上读数覆盖本机短时间场景和浏览器回调。

另用 Chrome 的 SwiftShader 纯软件渲染完成画面回归。1440 × 900 的城市俯视短测约每秒 6.7 至 8 帧。用本机浏览器游玩应开启图形加速。
