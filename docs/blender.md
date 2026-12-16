# 练秋湖 Blender 素材与游戏取景

[打开游戏对照页](http://localhost:4173/compare.html?shot=blender01)可以比较实时游戏画面和开源工程的离线渲染。点「滑动对照」可拖动分隔线。参考图按原比例展示，游戏保持自己的三维几何、光照和场景时间。切换「实拍」可回到另一组来源，查看原站时间点和轮廓读数。

## 上游工程

本次核对 [zizifreya/lianqiu-lake-blender 的 cba465d 版本](https://github.com/zizifreya/lianqiu-lake-blender/tree/cba465d76555a09891ebca90a61df47d94755348)。作者将它定位为外景重建和影片工程，使用 Blender 4.5 LTS、Cycles 和 Git LFS。浏览器使用游戏自己的模型和着色器。下载模型时要取 Git LFS 实体，可以用[原仓库清单](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/assets.sha256)校验。

| 原始资料 | 本次核对 | 游戏中的应用 |
| --- | --- | --- |
| [全景场景](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/models/campus.blend) | 用 Blender 5.2.5 关闭自动运行脚本后读取，包含 13,621 个网格对象、40 个相机对象、85 盏灯和 129 个材质。按对象累加原始网格三角形约 1,168 万，包含复用的网格和分场景物件。 | 对照建筑层次、站台和湖岸。对象数与三角形合计不代表单帧开销。游戏首屏不加载 Blender 文件。 |
| [104 条建筑清单](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/data/buildings.csv) | 已核对清单对象名与网格。87 项按设计类型或局部推定，17 项有特征照片或航拍依据。工作编号和实际楼号分开。 | [逐栋清单](http://localhost:4173/register.html?lot=35)可查 BL:G23 或游戏 #035。位置对应时仍优先采用实拍可见的建筑形制。 |
| [相机表](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/data/cameras.csv)和[站点表](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/data/stations.csv) | 校验 39 张园区渲染原图，从中选取 10 张。多个帧号可能共用同一台相机。 | [参考画幅和游戏机位](../public/studio-views.js)保存了样片编号、镜头、季节和帧号。游戏时间单独按列车位置对齐。 |
| [材质库](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/materials/lianqiu-materials.blend) | 15 个标记为资产的样板，另有两种展台辅助材质。已读取 Principled BSDF 的粗糙度、金属度和清漆等参数。 | [点选材质样板](http://localhost:4173/compare.html?materials=1)可查看原库数值和相关机位。材质节点与 WebGL 光照模型不同，游戏参数须在场景中复核。 |

## 逐栋看四个方向

[同向对照](http://localhost:4173/register.html?lot=35&view=pair&side=1)左侧为游戏里的建筑和周围街区，右侧为开源对象的单独渲染。选择「东南侧」「西南侧」「西北侧」「东北侧」会同时切换两边。底座在原场景里可能埋入地形，不计入楼层。游戏自动抬高相机避让遮挡，两个视图的方向对应，比例和俯角可能不同。点击工作编号下拉框能查看全部 104 个对象，包括无独立游戏对应的模型。

[四向图](../public/elevations/)由上述 CC BY 4.0 全景场景派生。保留每个选中对象的网格、原始朝向和材质，在新摄影台上独立布光，使用 Cycles 和 AgX 重新渲染。每张图按两行两列排列四个 640 × 480 的画幅，共计 416 格。只在单体对照模式按需载入所选编号。游戏本体不读取这些图片作为贴图。B14 在独立比对后追加为游戏 #120 的候选，IS1 和 IS2 对应另行建模的湖心岛景观。B13 的长翼与图示绿台差异很大，保留为近似关联。

[重建脚本](../tools/render-library.py)以原库的目录为输入，需要 Blender、ImageMagick 和 cwebp。示例只重建 G23、H06 和 D06，去掉 `--only` 及其后的编号可重建全部。SOURCE 应含上游的 data/buildings.csv 与 Git LFS 实体 models/campus.blend。可选用 `--cpu` 指定处理器渲染。

```sh
blender -b --factory-startup --disable-autoexec -t 4 --python-exit-code 1 \
  --python tools/render-library.py -- SOURCE OUTPUT --only G23 H06 D06
```

## 对应关系与误差

按导览图的图形索引、邻接关系和轮廓匹配，游戏 121 个主轮廓中，89 个可以追至同一独立图形，19 个共用组团网格，10 个近似对应，3 个没有独立库项。共用组团为 E03 两翼、B02 两翼和 B15 的 15 栋木屋。湖心岛另由专门模块建模。两套作品都用过同一张导览图，不能把两者的重合程度当成第二份实测证据。

采用 89 组中心点在两套场景的局部平面作仿射拟合。逐栋留出后中心距离均方根为 27.16 个场景米，整区留出为 30.84 个场景米。全园鸟瞰按该变换定位，近景按桥顶、站台和目标建筑重新取景。透视相机以 36 毫米水平传感器、焦距和画幅换算垂直视场角。车头、孔桥站等近景再按主体边界拟合。实际游戏图像未作平面拉伸。

- G23 的金色横向腰线和 G25 的深色带窗同时参考[开源长焦样片](http://localhost:4173/compare.html?shot=blender17)和[访客拍摄的双桥画面](https://www.bilibili.com/video/BV1phU3YwEQF/?t=7)。高度仍属视觉估计。
- A9 的图形在开源库里按普通柱列楼处理。游戏保留[上海建筑设计研究院介绍](https://www.sohu.com/a/917539392_121123902)公布的 77.5 米塔楼高度。导览图图标、塔冠与周边裙楼没有完全一致的平面中心。
- 车厢屏幕读取游戏线路时刻和八站进度。近景模型有扶杆、座椅、玻璃与站牌，远处按镜头距离切换简模。外部参考工程只用于目视和数值比照，没有导入其场景网格或执行其工具代码。

## 来源和署名

[《华为上海练秋湖园区建模》](https://github.com/zizifreya/lianqiu-lake-blender)和《练秋湖 · 材质样板》，© 2026 Lianqiu Lake Blender contributors。上游有权授权的自有作品采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，[许可全文](CC-BY-4.0.txt)。地图数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，适用 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。第三方商标、建筑设计、导览图、现场照片和视频的权利不包含在上游授权中。详见[原作者的署名文件](https://github.com/zizifreya/lianqiu-lake-blender/blob/cba465d76555a09891ebca90a61df47d94755348/NOTICE.md)。本项目与原作者及华为均无官方隶属或背书关系。

[本地对照资源](../public/reference/)保留上游 renders/campus 中的 01、03、04、07、09、10、13、17、19、28 号 JPG 和 docs/images/materials.png 的原始字节。只在对照页按需读取。游戏按本项目的地形和轨道调整取景，参照样板调整车漆、茶色玻璃、木料、石材和黄铜材质，独立生成几何、重新布光。清单提取并整理了工作编号，材质页整理了数值。游戏没有打包上游的 OSM 数据库、第三方实拍或视频。
