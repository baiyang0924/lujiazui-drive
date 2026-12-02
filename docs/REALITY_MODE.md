# 对照真实街景

从街面打开街景后，人物和汽车停在原地。程序用你在游戏中的位置和镜头朝向查找周围 80 米内最近的百度街景。拖动画面能观察路口、门牌和楼体。拍摄点与你相距超过 30 米时，面板会显示大约距离。照片反映拍摄当时的街道。

## 开启街景

1. 在百度地图开放平台创建浏览器端应用，获得浏览器访问密钥。把启动页面使用的本机地址加入应用允许的来源，并确认账户已开通全景地图高级服务。[百度开放平台控制台](https://lbs.baidu.com/apiconsole/key) · [百度全景服务说明](https://lbsyun.baidu.com/docs/jsapi?title=jsapi4/guide/maplayer/pano)
2. 将项目根目录里的 `.env.example` 复制成 `.env`，把密钥填在 `BAIDU_MAP_AK=` 后面，保存并重新启动游戏。
3. 进入街道，按 **V** 或使用街景按钮。普通道路、建筑、驾驶和认路练习可以独立离线使用。街景需要联网，并受账户权限和当地拍摄覆盖限制。

## 实现与核验

游戏按地图原点将米制坐标还原成经纬度，经国测局坐标转换为百度坐标。全景接口按北为零、顺时针为正的角度接收当前镜头方向。程序使用百度网页地图 4.0 的官方控件在线展示影像。关闭面板会销毁控件并丢弃尚未完成的查询。[百度坐标系](https://lbsyun.baidu.com/docs/jsapi?title=jsapi4/guide/concept/coord) · [拍摄点检索](https://lbs.baidu.com/jsapi/refdoc/v4/classes/BMap.PanoramaService.html) · [全景控件](https://lbs.baidu.com/jsapi/refdoc/v4/classes/BMap.Panorama.html)

未配置密钥时，街景入口隐藏。本次开发未使用具备全景权限的个人账号，陆家嘴具体拍摄点的返回情况和照片加载仍需用具备权限的密钥实测。遇到空结果可沿主路移动一段再试。出现权限或连接提示时可直接关闭面板继续游戏。
