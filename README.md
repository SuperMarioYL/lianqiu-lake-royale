# 练秋湖 · 精英

一款基于 Three.js 和 WebSocket 的多人开放世界竞技游戏。以华为公开导览图、设计方航拍和访客视频为依据，重建练秋湖的水系、组团、曲线街道和环湖小火车。尺寸和外观含估算，不能用于实际导航。作品与华为、鸿蒙智行没有官方关联。

## 本地运行

需要 Node.js 22 及以上版本，浏览器需要支持 WebGL 2。

```sh
npm ci
npm start
```

打开 [游戏大厅](http://localhost:4173/)，左上角可以修改昵称。点击「进入世界」后会自动分配席位。`npm start` 和 `npm run dev` 会在启动前生成地表数据。选角时无需加载世界，首次进入后浏览器分批构建园区并准备反射和着色器。详见[性能验证与资源构建](docs/performance.md)。

在大厅点头像选择奶泡蛙、蛋黄龙、MJ、RDJ 或犀霸。左右拖动模型可以旋转，点一下可转身。点「试走」从侧面看步态和腹部起伏，点「站立」看停步后的回弹。浏览器会记住选择。单人进入和好友组队都会带上所选外观，允许多人选同一角色，近看可用背部的席位号区分。角色的移动速度、碰撞和生命值相同。

要在步行时看到自己的角色，点「进入世界」上方的视角按钮切到「第三人称」，也可以落地后按 **V** 或点触屏视角键。换角色需先返回大厅。

- 邀请朋友时，保持同一个服务进程运行。大厅的「好友组队」提供局域网候选地址。多网卡、公司网络或访客网络可能限制互访。朋友需要打开能到达本机的地址。
- 默认监听所有本地 IPv4 接口的 4173 端口。仅限本机时使用 `HOST=127.0.0.1 npm start`（不显示局域网二维码），改端口时使用 `PORT=8080 npm start`。
- 当前服务用于可信网络内试玩。没有账号、永久存档、公共匹配服务或多服同步。服务器重启会重建世界。未部署公网。
- `npm test` 运行 Node 单元和集成测试。网络测试只在本机回环地址的随机空闲端口启动临时服务。
- 运行 `node tools/export-characters.js` 可将五个带骨骼的 GLB 模型导出到 `dist/characters/`。每个文件包含站姿、走路、跑步、走后停步四段原地动作。导出时不附带载具、手持设备或联机编号。

## GitHub 镜像与 Helm 部署

[GitHub Actions 工作流](.github/workflows/package.yml)在 PR 上运行测试、检查 Chart 并验证容器启停。推送到 `main`、推送 `v1.2.3` 形式的标签或在 Actions 中手动运行时，验证通过后发布到 GHCR。工作流使用仓库的 `GITHUB_TOKEN`，需要允许写入 Packages。

发布时会检查 Linux amd64 和 arm64 的镜像清单，用拉回的 amd64 镜像导出五个带动作的 GLB，再推送并拉回 OCI Chart。工作流逐字节核对 Chart，并检查渲染出的 Deployment 是否指向本次镜像。[运行记录](https://github.com/SuperMarioYL/lianqiu-lake-royale/actions/workflows/package.yml)中可下载 `helm-<版本>` 和 `characters-<版本>` 两个产物。

| 触发方式 | 镜像标签 | Chart 版本 |
| --- | --- | --- |
| `main` 或手动运行分支 | `sha-<完整提交 SHA>`，仅 `main` 同时更新 `latest` | `0.0.0-dev.<运行序号>.<尝试次数>` |
| Git 标签 `v1.2.3` | `1.2.3` | `1.2.3` |

### 从 GitHub 安装

每个 Chart 已写入对应的镜像地址和版本。可复制 Actions 运行摘要中的安装命令，或将下面的示例版本替换为本次发布的 Chart 版本。私有包需要先用有读取权限的账号执行 `helm registry login ghcr.io`。集群也要有拉取镜像的权限。

```sh
repo=ghcr.io/supermarioyl/lianqiu-lake-royale
helm upgrade --install lake "oci://$repo/charts/lianqiu-lake-royale" \
  --version 0.0.0-dev.1.2 -n game --create-namespace --wait
kubectl -n game port-forward service/lake 4173:80
```

保持端口转发运行，打开 [游戏大厅](http://localhost:4173/) 或 [服务状态](http://localhost:4173/status)。也可以下载该次运行的 `helm-<版本>` 产物，解压后用其中的 `.tgz` 路径替换 OCI 地址，省略 `--version`。

如果 `game` 命名空间已有名为 `ghcr` 的镜像拉取 Secret，安装时加上 `--set 'imagePullSecrets[0].name=ghcr'`。

### 本地打包与部署

从源码打包时，[Chart](charts/lianqiu-lake-royale/values.yaml) 默认使用 `lianqiu-lake-royale:0.1.0`。以下示例使用已有的本地 kind 集群。

```sh
docker build -t lianqiu-lake-royale:0.1.0 .
kind load docker-image lianqiu-lake-royale:0.1.0
mkdir -p dist
helm package charts/lianqiu-lake-royale --destination dist
helm upgrade --install lake dist/lianqiu-lake-royale-0.1.0.tgz -n game --create-namespace --wait
```

已有离线镜像包时，可用 `kind load image-archive dist/lianqiu-lake-royale-0.1.0.tar` 代替前两步。在其他集群部署时，将镜像推送到节点可访问的仓库，安装时通过 `--set image.repository=registry.example.com/games/lake --set-string image.tag=0.1.0` 指定镜像。

### 联机与升级

- Service 默认使用 `ClusterIP`。局域网可以设置 `--set service.type=NodePort`，或用 `--set ingress.enabled=true,ingress.host=lake.example.com,ingress.className=internal,ingress.tlsSecretName=lake-tls` 对接已有的内网 Ingress 控制器和 TLS Secret。
- 入口需从域名根路径 `/` 转发，保留浏览器的 `Host` 并支持 `/ws` 的 WebSocket 升级。邀请好友时使用双方都能访问的域名或节点地址。服务没有账号认证，请限制在可信网络内。
- 世界状态保存在进程内。Chart 固定单副本并使用 `Recreate`，避免玩家进入不同的世界。替换 Pod 时会短暂中断服务并重置世界。

## 如何玩

所有玩家共享同一个世界，最多 16 名真人。空闲席位由 AI 补足。新玩家登上正在园区上空巡航的「云梭 07」，各自选择跳伞时机。落地后可步行、涉水、收集补给、开车、骑摩托和参与竞技。没有缩圈、开局等待或强制结束。倒地后 5 秒复活，落地或复活后有 3 秒保护，主动发射会解除保护。北京时间每小时的整点和半点更新积分、挑战和赛道纪录。小队、车辆、补给状态与正在进行的计时赛会保留。断线后同一浏览器标签页有 15 秒恢复期。主动返回大厅会释放角色。

| 操作 | 键鼠 |
| --- | --- |
| 机上选点、离舱 | M 打开地图标点，空格或 F 跳伞 |
| 自由落体、开伞 | 鼠标或方向键转向，WASD 控制飞行方向，空格或 F 提前开伞 |
| 翼伞滑翔 | W 前推，A/D 侧移，S 减速，Shift 加速 |
| 小队、机上等候与跟跳 | P 打开小队，登机后 B 等候或跟跳 |
| 集合、队友支援 | G 共享当前位置，E 为受伤的队友使用医疗包 |
| 挑战与赛道 | T 选赛道、看纪录、定位最近的空投 |
| 补给图鉴 | L 查看各档收益，定位需要的地面物资或空投 |
| 步行、冲刺、跳跃、滑步 | WASD、Shift、空格、C |
| 转向、发射、聚焦 | 鼠标移动、左键、右键 |
| 回充、使用医疗包 | R、Q |
| 切换视角 | V 切换机外与后舱、远近跟随、步行第一与第三人称，或骑手与跟车视角 |
| 上下车、骑乘摩托 | F |
| 驾驶 | W 前进，S 制动或倒车，A/D 转向，Shift 加速 |
| 查看地图、战绩、菜单 | M、Tab、Esc |

默认登机约 18 秒后自动离舱。自由落体时，系统在接近地面或障碍上方约 58 米时自动开伞。提前开伞能争取更长的滑翔时间。靠近水面、建筑、车辆或拥挤落点时，系统会辅助移向空地。标点只指示方向和水平距离，玩家仍需自己操控。

地图里有 8 辆汽车和 4 辆原创电动摩托「澜影 R1」。摩托初始停在月亮桥、H 区经典轴线、E 区森林小镇和 B 区水镇附近。车会被其他玩家开走，按 M 查看当前位置，点选两轮车图标即可标记。

如果浏览器无法锁定鼠标，可以拖动视角，也可用方向键和回车。触屏点击「跳伞」「开伞」执行动作，左侧摇杆控制移动，右侧滑动转向。放大地图后可拖动，点击空车可标出车型、方向和直线距离。设置菜单不会暂停在线世界。

### 三档补给

步行靠近即可领取。按 L 或在地图中点「补给图鉴」，选择地面物资或巡回空投，再点对应的距离按钮导航。地面只推荐当前能用上的补给。地图上有白色角框的是空投，目标被领走或轮换后标记会消失。

| 档位 | 地面数量与刷新间隔 | 地面收益 | 空投领取者 | 25 米内每位队友 |
| --- | --- | --- | --- | --- |
| 青蓝 · 终端 | 286 处，45–70 秒 | 看图案获得护盾 +30、医疗包 +1 或疾行 18 秒中的一项 | 40 分、护盾 +30 | 15 分、护盾 +10 |
| 紫色 · 昇腾 | 102 处，75–100 秒 | 护盾 +30、医疗包 +1、疾行 18 秒 | 80 分、满盾、医疗包 +1、疾行 18 秒 | 30 分、护盾 +20 |
| 金橙 · 数存 | 20 处，120–150 秒 | 满盾、补满医疗包、疾行 30 秒、护盾备份 | 160 分和同档全部物资 | 60 分、护盾 +30 |

护盾上限 50，医疗包上限 3 个。**数存专属的护盾备份**在护盾被击破且角色仍存活时自动恢复 25 点护盾，随后消耗。最多保留一份，倒地时清空。计分榜更新、短暂断线后恢复角色都会保留备份。较短的疾行不会覆盖更长的剩余时间。没有可用收益时，地面补给留在原处。

地面补给由一至三层悬浮模块组成，宽约 0.79、1.01、1.37 米。三档空投箱含侧舱的宽度约为 1.07、1.37、2.23 米。大厅点「补给图鉴 → 查看三档实物」可在同一机位并排比较，也可切换地面和空投、单独查看各款。

### 和朋友一起玩

1. 大厅点「好友组队」再点「创建小队并进入」。也可以先进入世界，按 P 创建或加入小队。最多 4 人一队。小队与其他玩家处于同一个开放世界。
2. 第一位在机上的队员按 B 可以把登机后的总等候时间延长至 90 秒。按 P 复制六位小队码或邀请链接，交给能访问同一服务器的朋友。也可点「二维码」，让同一网络的好友直接扫码。多网卡时可以选地址。二维码在浏览器内生成，邀请链接的片段只带小队码，好友点「进入世界」就会尝试入队。最后一名成员离开后小队码失效。
3. 其他机上队员按 B 开启跟跳。领跳者按空格，跟跳者同步离舱，随后各自转向、开伞。跟跳者也能按 B 取消，或随时按空格先跳。
4. 点队友名字跟随位置。按 G 或在 M 地图上标点，队内共享 30 秒。队友之间的脉冲不会扣血。靠近受伤且步行的队友，按 E 消耗一个医疗包，最多恢复 45 点生命。倒地 5 秒后，系统优先在步行队友附近的空地安排复活。
5. 靠近同队汽车按 F 合乘。汽车可坐 4 人，摩托限 1 人。司机离车、倒地或正式离开时，优先由最先上车的在线乘客接管。司机短暂断线时车辆停车留座，乘客仍可按 F 下车。

### 环湖挑战

- **计时赛**覆盖 A–H 区，共 18 条路线和 103 道计时门。按 T 选择赛道，或在 M 地图上点方格旗。自由探索时直接穿过起点也能开始计时。3 分钟内按次序通过全部门，途中乘过车就计入载具组。完赛得 75 分，首次完赛或刷新个人纪录再得 25 分。同车同成绩可以并列。刚完赛按 T 会优先显示该赛道，点「最近赛道」可继续探索。
- **巡回空投**按服务器时钟每两分钟投放终端、昇腾、数存各一箱，三个区域每轮轮换档位。第 12 秒落地，第一位步行靠近的玩家领取，附近已落地且在线的存活队友一起受益。同一箱全服只发放一次。
- **三个目标**分别是拾取 3 份任意档位的地面补给、驾乘累计 300 米、完成一次计时赛。每个目标在当前半小时内奖励一次，分别为 30、50、60 分。
- **移动与积分**　按 C 沿当前移动方向滑步，静止时向前，冷却 5 秒。滑步遵守地形和碰撞，在车上、空中、涉水或聚焦时不可用。按 Tab 看实时积分榜。击败得 100 分，助攻得 40 分。连续击败从第二次起每次递增 10 分，单次额外最多 40 分。支援队友按实际恢复量给分，每次最多 20 分。

## 实拍与模型对照

- [实拍机位](http://localhost:4173/compare.html?shot=station&marks=1)提供 20 处实拍参照，其中 15 处有手工读点。可核对来源、时间、视场角和像素偏差。点击某个点的读数可单独高亮。左右方向键切换机位，F 放大，Esc 恢复。「相近视角」只对照构造，没有可靠点位分数。外站视频可能限制嵌入或要求登录，原片入口始终保留。本机图片或视频仅在本地查看。
- [开源样片](http://localhost:4173/compare.html?shot=blender01)可分屏或滑动对照。十张渲染和[十五种材质样板](http://localhost:4173/compare.html?materials=1)来自 [Lianqiu Lake Blender](https://github.com/zizifreya/lianqiu-lake-blender)，© 2026 Lianqiu Lake Blender contributors，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。地图数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。[来源与改动](docs/blender.md)列出对应机位及材质调整。
- [逐栋逐路](http://localhost:4173/register.html?road=0)可筛选 121 个建筑轮廓与 229 条道路记录。点「对照单体」可将[游戏 G23 与开源模型](http://localhost:4173/register.html?lot=35&view=pair)同向排在一起，四向切换。按游戏索引、导览图楼号或 Blender 工作编号搜索，例如 #035、G23 或 BL:G23。选择「看实景模型」后可绕楼查看或沿道路正反向移动。偏差只代表参考图像与游戏的差异。

## 看景和车辆

「园区看景」与游戏共用同一套三维场景，不占在线席位。用左右方向键或右上角菜单切换 83 个机位。拖动画面环顾，滚轮变焦，双击重置。按 H 隐藏界面，点画面或再按 H 恢复。相机按钮可将当前画面保存为 JPEG，保存取决于浏览器下载权限。

在看景模式按 M 或点「全园俯瞰」打开三维总图。点 A 到 H 定位组团，可拖动平移，用滚轮、双指或加减按钮缩放。「标注」控制地名显示，四角图标重置视图，再按 M 返回先前机位。游戏中的 M 则打开能标记车辆和位置的战术地图。

| 想看什么 | 直接打开本机画面 |
| --- | --- |
| 新活动 | [小队竞速](http://localhost:4173/?tour=81&light=day) · [货机投送](http://localhost:4173/?tour=82&light=golden) · [三档补给对比](http://localhost:4173/?tour=83&light=day) |
| 云梭 07 | [巡航](http://localhost:4173/?tour=68&light=golden) · [机舱](http://localhost:4173/?tour=74&light=day) · [前窗近景](http://localhost:4173/?tour=80&light=day) |
| 空降与角色 | [离舱到着陆](http://localhost:4173/?tour=69&light=day) · [翼伞转向](http://localhost:4173/?tour=75&light=golden) · [飞行员](http://localhost:4173/?tour=72&light=golden) · [湖面脉冲慢放](http://localhost:4173/?tour=73&light=night) |
| 环路骑行 | [跟车](http://localhost:4173/?tour=71&light=day) · [骑手视角](http://localhost:4173/?tour=79&light=night&weather=wet) |
| 澜影 R1 | [珍珠白](http://localhost:4173/?tour=70&light=day) · [孔雀蓝](http://localhost:4173/?tour=76&light=day) · [珊瑚橙](http://localhost:4173/?tour=77&light=day) · [松石绿](http://localhost:4173/?tour=78&light=day) |
| 总图和天际线 | [全园俯瞰](http://localhost:4173/?tour=24&light=day) · [湖面远眺](http://localhost:4173/?tour=31&light=night) · [航拍东湖](http://localhost:4173/?tour=29&light=day) |
| 车厢和沿线 | [窗边](http://localhost:4173/?tour=58&light=day) · [车厢内](http://localhost:4173/?tour=59&light=golden) · [孔桥站](http://localhost:4173/?tour=60&light=night) · [列车近景](http://localhost:4173/?tour=61&light=day) |
| 湖区与雨景 | [沿路看雨后桥面](http://localhost:4173/register.html?road=1&view=3d&eye=1&night=1&wet=1) · [桥面反射](http://localhost:4173/?tour=62&light=night&weather=wet) · [林间晨雨](http://localhost:4173/?tour=63&light=golden&weather=rain) · [湖滨夜航](http://localhost:4173/?tour=64&light=night) |
| 地面材质和光线 | [雨后彩虹桥](http://localhost:4173/?tour=38&light=golden&weather=wet) · [晨雨环路](http://localhost:4173/?tour=41&light=golden&weather=rain) · [玻璃檐口](http://localhost:4173/?tour=42&light=golden&weather=wet) |
| 三座主桥与临湖地标 | [月亮桥](http://localhost:4173/?tour=2&light=night) · [彩虹桥](http://localhost:4173/?tour=3&light=night) · [连拱桥](http://localhost:4173/?tour=15&light=night) · [胶囊会议中心](http://localhost:4173/?tour=4&light=day) · [贝壳厅](http://localhost:4173/?tour=25&light=day) |
| 环湖小火车 | [前窗展望](http://localhost:4173/?tour=65&light=day) · [随车看园区](http://localhost:4173/?tour=28&light=day) · [春笋站夜景](http://localhost:4173/?tour=6&light=night) · [春笋站广场](http://localhost:4173/?tour=57&light=day) · [中央站](http://localhost:4173/?tour=51&light=day) |
| 建筑与庭院 | [水镇青石巷](http://localhost:4173/?tour=43&light=golden) · [A9 钟楼](http://localhost:4173/?tour=22&light=day) · [叠水庭院](http://localhost:4173/?tour=35&light=golden) · [湖心岛石廊](http://localhost:4173/?tour=46&light=day) · [弧顶玻璃厅](http://localhost:4173/?tour=55&light=day) · [峰塔](http://localhost:4173/?tour=56&light=day) |
| 四种汽车 | [问界 M9](http://localhost:4173/?tour=10&light=day) · [智界 S7](http://localhost:4173/?tour=12&light=day) · [尊界 S800](http://localhost:4173/?tour=13&light=day) · [智界 V9](http://localhost:4173/?tour=14&light=day) |

时间默认跟随北京时间，只有看景模式能将光照固定在晨光、日景、蓝调或夜景。看景时切换机位、时间和天气会更新网页地址，便于分享相同条件。拖动展台画面能绕角色或车身旋转。跳伞、骑行和新活动机位是自动演示，需要手动操控时请返回大厅点「进入世界」。

天气效果默认晴天。在设置或取景栏可以切换雨后、小雨和时段变化。选择时段变化时，每小时第 28 分钟左右开始下雨，第 38 分钟左右停雨，路面逐渐变干。游戏端按服务器时钟同步这个过程。天气只改变观感，不改变路况判定，也未接入实况气象服务。

车厢和前窗使用实际车节的位置与旋转，经过弯道时镜头随车转动。想检查近景的出站和桥下遮挡，可从[孔桥站进站](http://localhost:4173/?tour=66&light=day)或[贝壳站前跨线桥](http://localhost:4173/?tour=67&light=day)开始。画幅标定页固定列车时刻，游戏中持续运行。

## 实现与边界

- [地图数据](public/districts.js)保存游戏坐标系中的轮廓和线形。[道路](public/paths.js)、[水岸](public/lake.js)、[地形](public/terrain.js)和[场景碰撞](public/world.js)由渲染器、地图、导航、客户端预测和服务端共同使用。
- [服务器](server/index.js)按 30 Hz 更新世界，按 15 Hz 发送快照。客户端提交输入，[角色与补给](server/match.js)、[车辆](public/driving.js)和[训练机器人](server/bots.js)由服务端更新。无连接且无待恢复角色时暂停模拟，真实时钟和战绩周期继续。
- [联机](public/connection.js)会检查状态流和往返信号。断线后保留角色 15 秒，原标签页自动尝试恢复。重连期间先停止输入，超过保留期会以新角色入场。复制标签页不会接管正在使用的角色。普通同服地址和小队码只适合可信网络，不提供账号认证。
- [快照编解码](public/snapshot-codec.js)支持新客户端增量同步和旧客户端的完整状态。首次连接、恢复连接、主动重同步时发送完整快照，正常运行时分席位错开定期完整帧。[本地预测](public/prediction.js)按服务端确认的输入序号纠偏，[远端时间轴](public/timeline.js)按到包抖动调整缓冲，司机和乘员共用同一车辆位置。
- 同一浏览器从相同地址打开第二个游戏窗口时，首个窗口若无人操作，会在对方准备场景时短暂降低绘制频率。按键、移动指针或触屏会恢复正常绘制。联机、输入发送和服务器模拟保持原频率。
- [飞行模拟](public/airborne.js)共用服务端时钟，每个座位独立倒计时。角色出舱后由服务端更新位置，客户端只做短时预测。近地避让考虑桥面高度、翼尖净空和其他玩家的落点。
- [极光脉冲](public/pulse-path.js)是虚构的能量效果。服务端分别发送发出与接触事件，光迹抵达时再判定角色状态。画面从投影器的动画发光点生成光带，按护盾、能量场、水面和硬质表面分别呈现反馈。
- [渲染器](public/scene.js)按区域和材质合并几何，植被、路灯、栏杆等复用实例。均衡和精细画质在支持浮点渲染的设备上提供环境遮蔽、体积光、泛光、湖面与路面积水反射。流畅画质使用简化倒影。画质切换可能触发着色器编译。用 [带统计的入口](http://localhost:4173/?stats=1) 查看当前帧率、绘制次数和加载日志。
- [建模依据与误差](docs/modeling.md)逐项说明了可验证内容和估计项。[材质与美术来源](docs/art.md)记录外部材质授权、大气照明和大厅插画。游戏运行所需资源均从本机服务加载，外站原片仅在对照页主动点开时访问。
