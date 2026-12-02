# 本地三维引擎

three.js 版本 0.187.0，取自官方 npm 软件包。浏览器直接加载同目录的 three.module.js 和 three.core.js。

上游项目为 [three.js](https://github.com/mrdoob/three.js)，授权全文保存在 [three-LICENSE.txt](three-LICENSE.txt)。

城市模型用与引擎同版的 GLTFLoader 和辅助模块解析。水面采用同版 Water 扩展并调整水体散射与反射。三维场景使用 Greg Zaal 及 Jarod Guest 的真实天空影像作为背景及玻璃反射环境，已转为离线 WebP。[建筑模型与许可](../data/city-models/credits.html) · [Water 源码](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/objects/Water.js) · [天空原作与 CC0 许可](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky)

本地球形实拍播放器采用 Pannellum 2.5.7。[项目](https://github.com/mpetroff/pannellum) · [MIT 许可](pannellum/LICENSE.txt)

街面材质使用 Poly Haven 发布的 [Asphalt 04](https://polyhaven.com/a/asphalt_04)、[Concrete Pavement](https://polyhaven.com/a/concrete_pavement) 与 [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock)。已将各自的灰度细节合并到 textures/ground-surfaces.jpg 的红、绿、蓝三个通道。三份素材均由作者以 [CC0 公共领域贡献协议](https://polyhaven.com/license) 发布。
