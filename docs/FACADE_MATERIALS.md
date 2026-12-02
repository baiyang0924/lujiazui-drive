# 普通建筑立面的覆盖

陆家嘴的每个普通楼座和单独的建筑构件，都会使用离线图像绘制竖向墙面。外墙的横向取样沿占地轮廓累计，在弯墙上继续同一组窗格。纵向按地图层数或楼高安排，办公和商用建筑分别处理首层与上部。屋顶用平面坐标取样，开洞保留内院。

## 照片覆盖

正大广场、国金商场、海洋水族馆、浦东美术馆有按实际墙段配准的实拍。可从「街面机位」直接到楼旁观察，或在靠近楼外墙时打开「附近地点」查看实拍来源。碰到树、雕像、路人等遮挡时，仅取用可辨认的墙面区域。连续街墙的材质补齐、原照片年份及覆盖范围见[照片与许可](../public/data/facades/credits.html)和[投影记录](../public/data/photo-fronts/index.json)。

汤臣一品使用住宅组团本身的临江照片提取阳台和上部塔冠。两种部位分别按楼层重复布置，临江方向的阳台另有外挑厚度。照片中未展开的侧背面沿用同组团纹理。四座主体依照开发方公布的 40 至 44 层和建筑数据库中的高低两组尺寸布置，建筑数据库对较低一组的高度为楼层推估。地下附属空间、住户内部及逐扇窗的状态未测量。[摄影原件](https://commons.wikimedia.org/wiki/File:Shanghai,_China,_December_2015_-_040.JPG) · [开发方楼层资料](https://www.tomson.com.hk/file/announcement/eng/E_Ann_20060703.pdf) · [组团高度资料](https://www.skyscrapercenter.com/complex/1910)

## 材质参考

开放街图的住宅地块将楼座关联到东昌新村、东园、仁恒滨江园、汤臣一品等小区。缺少本楼影像时，同一住宅组团优先采用相同窗墙体系。选材会使用已标注的楼层、墙体材料和用途。商业、医院、低层住宅和玻璃办公楼分别使用适合的墙面图案。它们描述建筑类型，临街颜色、店面开口和各户阳台仍需对照现场。

Scouser 的城市立面图集提供不同窗格、阳台、混凝土窗带与临街玻璃，图像按原比例转换。ambientCG 的五套幕墙使用 2K 颜色图和离线法线、粗糙度、金属度图，在日光和环境反射中参与着色。两组原件均按 CC0 使用。[城市立面图集](https://opengameart.org/content/free-urban-textures-buildings-apartments-shop-fronts) · [幕墙材质示例](https://ambientcg.com/a/Facade019A) · [许可](https://docs.ambientcg.com/license/)

开发者可在有原始开放街图的项目目录运行 `python tools/build-district-facades.py --fetch` 重建通用图库、汤臣一品采样与 OSM 组团属性。需要 Python、Pillow 和 NumPy。已打包的游戏无需执行下载与重建。
