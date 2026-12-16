# 材质与美术来源

建筑、汽车、人物、植被、车站、桥梁和湖岸由本项目的 Three.js 代码生成。摄影和视频只用来比对外观，具体机位见[建模依据](modeling.md)。[Saltline 的地面演示](https://realcodebear.github.io/saltline-fable-5.2/?show=ground&q=medium)用于对照逆光、水洼边缘和湿润表面的表现。本项目独立实现光照与着色，没有引入该演示的游戏资产。

[开源 Blender 样片、单体和材质](blender.md)提供了列车、建筑和石材的颜色、粗糙度及造型对照。对照页单独标出作者、许可、拍摄或渲染类型。Blender 的渲染图没有用作三维游戏的背景、建筑贴面或倒影。

## 飞行、角色与骑行

参考了 Saltline 公开演示中的[前景材质](https://realcodebear.github.io/saltline-fable-5.2/?show=weapon&q=medium)和[接触效果](https://realcodebear.github.io/saltline-fable-5.2/?show=fx&q=medium)。练秋湖场景中的角色、手持装置、运动翼伞、飞机和摩托车均由本项目独立建模。

- [竞速服](../public/runner-suit.js)保留原有 19 个关节，另有独立的腹部骨骼。近、中、远三档网格共享同一套骨骼。第一人称与近距离第三人称共用[极光投影器](../public/field-gear.js)的外壳和晶体。
- [奶泡蛙和蛋黄龙](../public/mascots.js)分别采用小头圆腹、大头短腿的轮廓。眼窝和嘴唇直接塑在头部曲面上，瞳孔、眼皮和牙齿随头部骨骼一起转动。[MJ、RDJ 和犀霸](../public/mascot-outfits.js)沿用宽腰、长袍、宽肩三份设定稿的体型，分别使用红蓝、翡翠绿和紫金配色。服装的[主色、配色和滚边色](../public/characters.js)写入每一档网格的顶点。体态参考了抖音的[小黄龙](https://www.douyin.com/video/7685647967931949987)与[MJ 和 RDJ](https://www.douyin.com/video/7718318884105143423)短片，以及内置 Image Gen 制作的静态三视图。所有表面都由代码生成，没有将视频帧或设定图贴到模型上。
- [大厅](../public/character-picker.js)的试走和场内的移动使用同一套[姿态求解](../public/runner-rig.js)。每一步都会驱动腹部的阻尼弹簧，前腹和侧腰的顶点按权重跟随。长袍下摆随髋部收起，坐车时腹部停止回弹。联机只同步角色 ID 和原有运动状态，细节动画在本地计算。
- [GLB 导出工具](../tools/export-characters.js)将各关节的局部几何转换为统一绑定姿势，在骨骼上方补入一个公共根节点。每个文件包含 `Stand`、`Walk`、`Run`、`WalkStop` 四段动作。前两种步态首尾衔接，走停片段在第 2.4 秒停止迈步，随后腹部逐渐回稳。导出文件使用顶点色和标准材质，场内湿润效果和席位编号由运行时着色器绘制。
- [云梭 07](../public/sky-ferry.js)和[运动翼伞](../public/canopy.js)为虚构飞行道具。座位跟飞机共同转弯。开伞后，13 个分仓逐渐展开，吊带与动画中的手和肩膀连接。
- [澜影 R1](../public/motorcycle.js)是原创电动摩托，外形和车漆为本游戏设计。夜间近景灯光沿铺装起伏投射，路面高光随湿润程度变化。骑手镜头与跟车镜头读取同一组握把位置和车速。

## 新活动

[环湖计时门](../public/race-gate-model.js)和[巡回补给货机与货箱](../public/drop-model.js)均由项目代码生成，使用虚构赛事标志。计时门按[游戏赛道](../public/courses.js)的宽度和坡度设置，桥边会收窄支架。补给信标按地形贴合，机体和货箱按观察距离切换模型。汽车的[车内乘员](../public/car-crew.js)复用角色的服装、配色和骨骼，按车型调整坐姿。

## 实景光照与表面扫描

下表的环境全景和材质来自 Poly Haven，适用其 [CC0 素材许可](https://polyhaven.com/license)。文件均在 [public/materials](../public/materials/) 中本地加载。两张天空使用 2K Radiance HDR。1K 材质以 WebP 存储，颜色贴图使用 sRGB，法线及粗糙度等数据使用线性采样。

| 使用位置 | 资源页 | 本地文件或前缀 |
| --- | --- | --- |
| 日间云层和环境光 | [Kloofendal 48d Partly Cloudy Puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | `sky.hdr` |
| 晨光、黄昏和夜空云层 | [Kloppenheim 06 Puresky](https://polyhaven.com/a/kloppenheim_06_puresky) | `evening.hdr` |
| 红砖外墙 | [Brick Wall 001](https://polyhaven.com/a/brick_wall_001) | `brick_wall_001` |
| 花岗石立面、檐脚及展车台 | [Granite Tile 03](https://polyhaven.com/a/granite_tile_03) | `granite_tile_03` |
| 人行道和桥面 | [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02) | `concrete_pavement_02` |
| 草坪、屋顶花园与园外绿地 | [Grass Ground](https://polyhaven.com/a/grass_ground) | `grass_ground` |
| 车行道 | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | `asphalt_02` |
| 树干 | [Bark Willow](https://polyhaven.com/a/bark_willow) | `bark_willow` |

[材质加载器](../public/surfaces.js)区分漫反射、OpenGL 法线和 ARM 组合贴图。代码使用其中的遮蔽和粗糙度通道。地图距离场负责路缘和标线，着色器叠加石材接缝、颗粒、车辙、水迹和磨损。湖面采用水位下方的镜像相机，低档采用岸边建筑高度近似。中高档积水按相机下方的道路标高投影，拱桥用桥面局部切平面。离开该平面后逐渐回退到环境反光。非连续渲染的校准页在有限像素预算内提高采样密度，减轻细窗框和护栏的锯齿。

[昼夜照明](../public/daylight.js)将全景中最亮区域对准游戏日光方向。时间跟随北京时间，太阳轨迹和天气均作艺术处理，没有采用天文历或气象数据。夜景按楼栋、楼层和相邻开间变化。窗内房间采用视差模拟，实际室内布局未参与建模。流畅画质降低阴影和反射成本，详细效果取决于设备的 WebGL 能力。

## 大厅和早期美术

大厅插画与早期使用的天空图由内置 Image Gen 生成并转成 WebP。大厅表现作品氛围，当前可玩的场景以实时三维画面为准。以下保留对应的生成提示词以便溯源。

## [选角大厅底图](../public/lakeside.webp)

使用内置 Image Gen 编辑原插画，保留湖景，在人物原来的位置展示三维模型。编辑提示词如下。

Edit this existing 16:9 game lobby illustration into an empty lakeside background plate. Remove the single white-suited competitor and all carried equipment completely, filling in the lake, shore, paving and trees behind them. Preserve the framing, autumn colors, architecture, red tram, stone bridge, shaded left side, sunlit ginkgo canopy, blue SUV at the far right and original polished cinematic game-art style. Keep the right foreground clear for a selectable 3D character. No people, lettering, logos or UI.

## [原大厅插画，现用于加载页](../public/lake.webp)

Create a very wide cinematic landscape 16:9 high end AAA action video game key art background. No text or typography of any kind, no logo, no UI, image fills frame. Original Chinese futuristic outdoor esports game set at the autumnal Lianqiu Lake R&D campus in Shanghai, fine warm midmorning sunlight catching gold leaves, saturated teal lake and deep azure sky with bright soft puffy clouds. Beautiful hyperdetailed premium polished cinematic game art, photorealistic materials with slight stylization, filmic color grading, subtle dynamic falling gingko leaves, high clarity. Composition deliberately weighted to the RIGHT. At x=73% y=26% the head of a striking single heroic adult athletic esports competitor, head to mid-thigh large in frame in dynamic confident three-quarter profile looking to left, closed modern white sports combat helmet and seamless mirrored blazing cyan-blue iridescent visor, no face visible, white and dark navy technical outfit with amber-orange racing stripes, slim backpack and black gloves, holding a compact futuristic white and graphite cyan luminous energy blaster diagonally across chest pointing downward to the lower left. No realistic military insignia. To their right a gorgeous well-lit glossy dark midnight-blue with silver top full-size Chinese luxury SUV inspired by Aito M9, continuous light bar, headlight signature, three-quarter front visible cropped at right edge. In middle distance across lake at x=53%, an elegant stone arched bridge carrying a bright vermilion vintage tram, autumn trees, Chicago-inspired terracotta brick research buildings with tall vertical windows and a single iconic tall stepped art-deco cream tower. Foreground is a leafy paved shore. Left 36 percent is a quiet scenic dark shaded area of blue lake water in deep shade cast by an elegant backlit framing tree and slightly out-of-focus dark foliage at top left and left edge for text to be added later; no character or car on the left. Sun from upper right side behind helmet gives warm hairline rim. Natural clean saturated lush world, visual storytelling splash art, painterly cinematography with tactile realism. No title, no lettering, no logos, no watermarks, no explosion, no blood.

## [早期天空全景，当前渲染器未使用](../public/sky.webp)

A production 360 degree equirectangular 2:1 seamless blue sky environment map texture for a 3D game. Correct latlong spherical panorama projection, 360 by 180 degrees, center horizon exactly halfway up. Only nature. Bright clear fresh autumn morning, picturesque realistic large white fluffy billowing fair-weather cumulus clouds dramatically rimmed in warm sunlight against rich bright azure gradient sky, varied cloud clusters with plenty of bright blue openings. Wisps of high cirrus. No visible sun disc, sun is out of frame. Lower horizon fades to a very pale bluish ivory haze. Below halfway is a simple calm faded flat pale blue distant ocean. No ground, buildings, mountains, birds, writing, no UI. The uninterrupted sky is the subject. Photorealistic HDR skydome texture for game environment, fine detail. No logos or text, no borders.
