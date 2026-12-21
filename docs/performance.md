# 练秋湖浏览器性能验证

## 启动与发布

使用 Node.js 22 或更高版本，执行 `npm ci`、`npm start`。开发入口 `npm run dev` 也会生成地表数据。直接调用 `node server/index.js` 前需执行一次 `npm run build:world`。修改道路、建筑、障碍物或贴图算法后应重新生成，并刷新浏览器。生成文件在 `public/generated/`，无需提交。

Docker 在构建阶段用同一脚本生成资源，运行时文件系统可以保持只读。资源、浏览器脚本和地图数据随同一版本发布与回退。在运行中的服务器上执行 `node tools/verify-world.js http://127.0.0.1:4173`，检查资源可读、压缩、格式、缓存协商及非公开路径。

[生成器](../tools/build-world.js)复用 [paving.js](../public/paving.js) 和真实世界数据，输出道路、车道、地表接触三张 RGBA8 数值贴图。服务器将 `/generated/paving.bin` 作为 gzip 压缩的二进制数据返回。保留 HTTP 的 `Content-Encoding`，避免代理重复压缩。浏览器解压后，[解码器](../public/paving-pack.js)校验版本、尺寸、地图标记与总长度，直接用原缓冲区创建三个视图。改变格式或生成规则时同步更新格式版本。静态数据不替代碰撞检测或服务端模拟。

## 运行时边界

- 大厅只初始化菜单、设置和选角。角色材质通过共享状态读取光照和湿润度。点击进入时同步解锁音频，按需加载联机逻辑和地图。看景不创建 WebSocket。
- 浏览器在模块 Worker 中生成两块高度场，传回高度和建筑基面数组。服务端、测试和禁用 Worker 的环境运行同一算法。高度场按页面复用。
- [场景加载](../public/scene.js)在建模、纹理上传、环境反射和首次绘制之间让出主线程。12 ms 是检查是否让出执行权的预算，单次建模或驱动调用仍可能更长。编译使用与实际绘制一致的输出目标。预热成功后才开始联机。
- [加载任务](../public/startup.js)独占画布。返回大厅时取消尚未完成的任务，完成后重进复用场景。构建失败会清理已登记的资源，迟到的材质不写入新场景。实际发生上下文丢失时，游戏返回大厅，恢复后下次进入会重建场景。
- 物体位置、姿态和父子关系确定后，主画面与反射相机共用同一帧的世界变换。每个相机仍单独裁剪和绘制。树冠保留原距离和高空全景规则，按区块复用实例数据。视野越宽，分区可能增加绘制调用，要结合帧间隔和上传量判断收益。

## 手动采样

打开[带统计的大厅](http://127.0.0.1:4173/?stats=1)。开发者工具控制台中的 `window.lakeStats.summary()` 返回当前统计，`window.lakeStats.resetWindow()` 清空滚动样本，保留阶段标记。只有带 `stats` 时才会采样。`?stats=1&fixed=1` 仅用于对照测试，固定当前画质的初始渲染比例。正式游戏仍按原规则调整分辨率。

| 数据 | 解释 |
| --- | --- |
| `marks.menu`、`character` | 导航开始至菜单绑定完成、角色首次绘制提交的毫秒数。不能代替真实点击验证。 |
| `launch`、`stageNN`、`snapshot`、`ready` | 进入、各加载阶段、收到首个有效玩家快照、首次游玩或看景绘制完成。用 `ready - launch` 计算进场时间。复用场景不会重写建设阶段的标记。 |
| `metrics.frame` | 前台主动渲染的原始帧间隔，单位 ms。单列后台、让帧和上下文丢失，避免套用游戏逻辑的时间截断。 |
| `longTask` | 浏览器报告的主线程长任务，覆盖页面入口和建场。缺少该 API 时不报告。 |
| `transforms`、`road`、`worldIncludingLake`、`lake`、`post` | CPU 侧各段提交耗时，单位 ms。湖面绘制嵌套在世界绘制中，不能重复加总。 |
| `gpu` | 设备支持计时扩展时，异步抽样世界与反射的 GPU 时间，单位 ms。它和 CPU 工作存在重叠，不能直接相加。 |
| `vegetationBytes` | 每次更新单条动态植被数据流时申请上传的字节数。固定区块初次分配不计入。 |
| `resources` | 当前画布实际绘制尺寸、比例和世界渲染器记录的纹理、几何数量，以及世界绘制阶段的调用次数、三角形数。资源计数不等同于显存字节数。 |

每个指标最多保留最近 4096 条记录。`n` 为当前窗口保留的样本数，`total` 为重置后累计次数。帧间隔的 P95 表示 95% 的帧间隔不超过该值。浏览器完全无响应时另记测试进程的超时与最后一条加载日志，不要只汇总成功样本。

## Windows 核显回归

使用空闲的本机测试服，测试会实际进入游戏。另开终端，安装可选的 Playwright 驱动，默认调用已安装的 Chrome。游戏服务和镜像均无需该依赖。下面的命令使用 PowerShell。

```powershell
npm install --no-save --package-lock=false playwright@1.57.0
$env:BROWSER = "chrome"
$env:HEADED = "1"
node tools/browser-smoke.cjs http://127.0.0.1:4173
node tools/benchmark.cjs http://127.0.0.1:4173 dist/play play 3 5
node tools/benchmark.cjs http://127.0.0.1:4173 dist/bridge bridge 60 5
node tools/benchmark.cjs http://127.0.0.1:4173 dist/flight flight 60 5
$env:STEADY = "1"
node tools/benchmark.cjs http://127.0.0.1:4173 dist/long flight 1800 1
```

如使用已安装的 Edge，把 `BROWSER` 设为 `msedge`。使用 `$env:FIXED = "1"` 做固定渲染比例的对照，另测正式行为。测试后用 `Remove-Item Env:STEADY,Env:FIXED,Env:BROWSER,Env:HEADED -ErrorAction SilentlyContinue` 清除临时设置。

[浏览器回归脚本](../tools/browser-smoke.cjs)检查大厅依赖、五个头像、损坏贴图、加载中取消、组队重试、连续十次重进、WebGL 上下文丢失和恢复。[测量脚本](../tools/benchmark.cjs)依次接受服务器地址、输出目录、路线、采样秒数、轮数。每轮写出 JSON 和截图。不同版本请使用不同的输出目录。

- `play` 在新浏览器上下文打开大厅并进入世界，然后在同一上下文的新页面重复。两次分别标记 cold 和 warm，不代表清除了系统或驱动缓存。该测试以启动为主，联机位置由服务器时钟决定。
- `bridge` 固定为雨后夜间桥面，`flight` 循环演示日间跳伞。长测设置 `STEADY` 后每分钟独立汇总，比较首尾各五分钟。另用真实联机检查跳伞、行走转向、上下车、多人同步和重连。
- 记录 Windows、浏览器、核显和驱动版本、硬件加速、供电模式、缩放、窗口和实际绘制尺寸。一次只运行一个测试窗口，避免后台限帧和同源窗口让帧。截图应在相同光照、天气、镜头与动作时刻比较。
- 对每条路线单独比较各轮中位数、波动范围、P95、P99、超过 100 ms 的帧数、卡死和失败率。若原版无法完成，用完成率和最后成功阶段评价，保留失败记录。显存还需结合 GPU 进程和系统工具判断。
