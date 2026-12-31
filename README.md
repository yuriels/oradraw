# Oradraw

在浏览器本地运行的超级图片工具箱：压缩、调整大小、格式转换、宫格切图、裁剪旋转、社媒尺寸裁剪、水印拼图、图片对比、滤镜调色、马赛克模糊、边框圆角与形状头像、长图切分、直方图分析、美颜、点修、局部调整、自动增强、透视矫正与文档扫描、证件照、背景虚化、电商白底图、改色换色、自由液化、仿色、红眼修复、截图标注、双色调、抠图边缘精修、消除笔、变清晰（超分）、黑白上色、动漫化、老照片修复、曲线与色阶、白平衡、HSL 分色、暗角与颗粒、柔焦与光晕、截图美化、动感模糊、艺术画、像素画、字符画、联系表、水印边框与文字卡片、重复图检测、GIF / SVG / ICO、Base64 / 二维码、选色器、提取配色、OCR、PDF、EXIF、本地 AI 抠图与超分，大多数工具支持参数实时预览。
所有处理都在你的设备上完成——不上传、不登录、可离线（PWA）。

## 功能（P0–P2 · 59 项）

| # | 工具 | 说明 | 开源栈 |
|---|---|---|---|
| 01 | 图片压缩 | 保持原格式或转 JPEG / PNG / WebP / AVIF，可指定目标体积（自动二分寻找最高质量） | jSquash（MozJPEG · OxiPNG · libwebp · libavif） |
| 02 | 调整大小 | 按像素 / 百分比 / 预设缩放，锁定宽高比、重采样滤镜、输出锐化 | pica |
| 03 | 宫格切图 | 1×1 到 6×6 方形切片，拖动取景、留白、圆角、背景、序号，单张或 ZIP 下载 | Canvas · fflate |
| 04 | 裁剪旋转 | 自由 / 固定比例裁剪、旋转 90°、水平与垂直翻转 | Cropper.js |
| 05 | 水印贴图 | 文字 / 图片水印，九宫格定位或平铺，字号、颜色、透明度、旋转、投影 | Canvas 2D |
| 06 | 拼图长图 | 网格拼图（列数、比例、填充方式、圆角、间距、背景）与纵向长图（超高自动等比缩小） | Canvas 2D |
| 07 | 图片对比 | 逐像素对比两张图，阈值 / 抗锯齿选项，统计差异像素与占比，导出差异图 | pixelmatch |
| 08 | 格式转换 | JPEG / PNG / WebP / AVIF / BMP / ICO 输出，支持 SVG 与 HEIC 输入 | jSquash · heic2any · canvg |
| 09 | GIF 工具 | 抽帧降帧率、缩小宽度、精简调色板，重新编码压缩 GIF | gifuct-js · gifenc |
| 10 | SVG 工具 | SVGO 无损压缩 SVG 源码，或按倍率矢量渲染为透明 PNG | SVGO · canvg |
| 11 | ICO / Favicon | 一张图生成 favicon.ico（16/32/48）、6 个 PNG 图标、site.webmanifest 与 HTML 引用片段 | Canvas · ICO |
| 12 | Base64 转换 | 图片转 Data URL / 纯 Base64 文本，Base64 还原为图片（按文件头识别格式） | FileReader · Canvas |
| 13 | 二维码 | 生成二维码（尺寸、纠错等级、码点样式、配色、中心 Logo，导出 PNG / SVG），从图片识别二维码 | qr-code-styling · jsQR |
| 14 | 选色器 | 像素级吸管 + 放大镜、HEX / RGB / HSL / OKLCH、屏幕取色、调色面板、取色历史 | Pickr · color.js |
| 15 | 提取配色 | ColorThief 提取配色板并估算占比，导出 CSS 变量、JSON、1200×630 色卡 PNG | ColorThief · color.js |
| 16 | 文字识别 | 中 / 英 / 中英混合 OCR，导出 TXT；语言包与 WASM 核心自托管 | Tesseract.js |
| 17 | PDF 工具 | 多图合并为 PDF（贴合图片或 A4，自动横竖屏）；PDF 指定页渲染为 PNG / JPEG / WebP | pdf-lib · PDF.js |
| 18 | EXIF 元数据 | 查看相机、时间、GPS 等 EXIF 信息；清除 JPEG / PNG / WebP 元数据 | exifr · piexifjs |
| 19 | AI 智能抠图 | 本地双模型：通用主体 ORMBg（约 42 MB，适合商品 / 动物 / 物体等非人像）与人像 MODNet（约 6.3 MB），可切换，输出透明或纯色背景主体图与灰度蒙版（运行时 27 MB，首次使用按需加载并缓存） | Transformers.js · ONNX Runtime · ORMBg · MODNet |
| 20 | AI 图像超分 | Swin2SR 轻量模型 2× 超分辨率，源图长边 ≤ 640px | Transformers.js · ONNX Runtime · Swin2SR |
| 21 | 滤镜调色 | 8 种调色预设（鲜明 / 暖色 / 冷色 / 胶片 / 褪色 / 黑白等），叠加亮度、对比度、饱和度、色温微调 | Canvas 2D · CSS Filters |
| 22 | 马赛克与模糊 | 在预览图上拖拽框选区域，添加马赛克或高斯模糊，区域外保持原样 | Canvas 2D |
| 23 | 边框与圆角 | 留白、圆角、背景色 / 透明背景、内描边，导出原分辨率或指定格式；内置「形状头像」模式（圆形 / 圆角 / 超椭圆、256–1024px、留白与描边、透明底 PNG） | Canvas 2D |
| 24 | 长图切分 | 按固定高度、份数或重叠区间把长图横向切成多张，自动打包 ZIP | Canvas 2D · fflate |
| 25 | 直方图分析 | RGB / 亮度直方图、平均颜色、亮度范围与透明像素占比，导出 JSON 报告 | Canvas 2D |
| 26 | 美颜 | 肤色识别 + 磨皮、美白、红润、锐化，内置自然 / 加强预设 | Canvas 2D |
| 27 | 点修祛痘 | 在预览图上点击瑕疵位置，按周围像素自动修补并羽化边缘，支持撤销与清空 | Canvas 2D |
| 28 | 局部调整 | 画笔涂抹或擦除蒙版，只对蒙版区域调整亮度、对比度、饱和度与模糊 | Canvas 2D |
| 29 | 自动增强 | 自动色阶 + 自然 / 清晰 / 鲜艳 / 柔和预设，可细调曝光、阴影、高光、清晰度、去雾、鲜艳度 | Canvas 2D |
| 30 | 透视矫正与文档扫描 | 拖动四角校正透视，输出增白、灰度或黑白文档，按四边形自动计算输出尺寸 | Canvas 2D |
| 31 | 证件照 | 一寸 / 二寸 / 小一寸 / 护照等规格或自定义尺寸，纯色换底、10 张排版打印；简易版免下载，AI 模型版复用本地 MODNet | Canvas 2D · MODNet（可选） |
| 32 | 背景虚化 | 简易版点击选择焦点做径向虚化；AI 模型版识别人像后只虚化背景 | Canvas 2D · MODNet（可选） |
| 33 | 电商白底图 | 抠出主体居中留白、纯色背景与底部投影，输出 800 / 1000 / 1200 或自适应正方形；简易版免下载，AI 模型版复用本地 MODNet | Canvas 2D · MODNet（可选） |
| 34 | 改色换色 | 在图片上点选目标颜色（可调容差），拖动色相、饱和度与明度替换，适合衣服、车漆与纯色背景 | Canvas 2D |
| 35 | 自由液化 | 推移 / 放大 / 缩小三种笔刷，拖拽局部微调轮廓与五官，支持撤销 | Canvas 2D |
| 36 | 仿色 | 上传参考图，按 RGB 均值与标准差把当前图片的色彩与对比度对齐参考图风格 | Canvas 2D |
| 37 | 红眼修复 | 点击瞳孔或自动检测红眼区域，还原自然眼神，支持撤销与清空 | Canvas 2D |
| 38 | 截图标注 | 箭头、方框、圆圈、序号、文字、荧光笔高亮、局部模糊与马赛克遮挡，可调颜色与粗细 | Canvas 2D |
| 39 | 双色调 · 渐变映射 | 8 组渐变预设与自定义双色 / 三色色标，支持反相与混合强度 | Canvas 2D |
| 40 | 抠图边缘精修 | 对透明 PNG / WebP 做收缩 / 扩张、羽化与去白边 / 色边处理 | Canvas 2D |
| 41 | 消除笔 | 涂抹杂物、水印或小瑕疵补全背景；简易版用周围纹理 / 扩散填充，AI 模型版使用 LaMa（约 198 MB，可选模型包） | Canvas 2D · LaMa（可选） |
| 42 | 变清晰（超分） | 简易版用 Lanczos3 2× / 4× 放大并锐化；AI 模型版使用 Real-ESRGAN 4×（约 4.6 MB，可选模型包）分块超分 | pica · Real-ESRGAN（可选） |
| 43 | 黑白上色 | 简易版提供 4 组艺术色调渐变映射；AI 模型版使用 DDColor tiny（约 129 MB，可选模型包）自动写实上色，可调上色强度 | Canvas 2D · DDColor（可选） |
| 44 | 动漫化 | 表面平滑 + 赛璐璐明度分阶 + Sobel 描线，内置清新 / 浓郁预设，可调色阶、饱和度与描线强度 | Canvas 2D |
| 45 | 老照片修复 | 自动去偏色与色阶、对比度、去噪、锐化与冷暖调整，缓解老照片发黄、发灰与噪点 | Canvas 2D |
| 46 | 曲线与色阶 | 可拖拽的 RGB 主曲线与 R / G / B 单通道曲线（单调三次插值），配合黑场、白场、伽马与对比 / 提亮 / 褪色 / 胶片预设 | Canvas 2D |
| 47 | 白平衡 | 自动（灰世界）、日光 / 阴天 / 白炽灯 / 荧光灯 / 闪光灯预设、色温 / 色调微调，或在画面上点击中性灰区域取色校正 | Canvas 2D |
| 48 | HSL 分色 | 按红、橙、黄、绿、青、蓝、紫、洋红 8 个色域分别调整色相、饱和度与明度，内置自然增强 / 肤色明亮 / 青橙电影 / 森系预设 | Canvas 2D |
| 49 | 暗角与颗粒 | 自然暗角（强度、范围）与单色胶片颗粒（强度、细腻 / 标准 / 粗颗粒），内置轻胶片 / 复古胶片 / 重暗角 / 夜景颗粒预设 | Canvas 2D |
| 50 | 柔焦与光晕 | 高光光晕（阈值、强度、冷暖色调）与 Orton 式柔焦（Screen 混合），可调模糊半径，内置柔光 / 梦幻 / 逆光暖阳 / 清透预设 | Canvas 2D |
| 51 | 截图美化 | 为截图添加内边距、圆角、纯色 / 渐变 / 透明背景、柔和投影与 macOS 风格窗口标题栏，内置 5 组渐变背景预设 | Canvas 2D |
| 52 | 动感模糊 | 线性方向模糊、径向缩放冲击与旋转模糊，可调强度、方向与中心点，内置微风 / 速度感 / 缩放冲击 / 旋转 / 全景预设 | Canvas 2D |
| 53 | 艺术画 | 油画（Kuwahara 滤波）、水彩（平滑 + 轮廓加深 + 纸张纹理）与铅笔素描（反相模糊 + 颜色减淡），可调笔触与纸张纹理 | Canvas 2D |
| 54 | 像素画 | 像素块平均 + 自适应中位切分调色板 / PICO-8 / 游戏男孩 / 黑白，支持 Floyd–Steinberg 抖动，输出保持原尺寸 | Canvas 2D |
| 55 | 联系表 | 多图排成带序号与文件名的摄影联系表，可调列数、单元格宽度、比例、间距、外边距、背景色与字号，导出 PNG | Canvas 2D |
| 56 | 水印边框 | 边框 / 拍立得 / 底部字幕条 / 画面叠加四种版式，可调配色、留白、圆角、字号、对齐与遮罩；自动读取 EXIF 生成相机型号、拍摄参数与日期文案（手动文字优先，无 EXIF 回退文件名）；内置「文字卡片」模式（1080px 宽，1:1 / 4:5 / 3:4 / 9:16，模糊照片 / 渐变 / 纯色背景，标题自动折行） | Canvas 2D · exifr |
| 57 | 社媒尺寸裁剪 | 小红书 3:4 / 1:1、抖音 9:16、Instagram 4:5、公众号头图 2.35:1、横版 16:9 等平台预设，按目标分辨率铺满裁切，可调焦点与缩放 | Canvas 2D |
| 58 | 字符画 | 把图片转成 ASCII 经典 / 细腻字符画或方块字符画，可调字符列数、字号、反相、原图取色与背景色，导出 PNG | Canvas 2D |
| 59 | 重复图检测 | 用 dHash 感知哈希扫描队列中的相似 / 重复图片并分组展示，可调汉明距离阈值（0–24）并导出 JSON 报告 | dHash · Canvas 2D |

通用能力：**实时预览**（工具页头部开关与「预览中…」呼吸指示，调参后自动防抖预览当前图片，可中止过期任务；画布交互类、手动类工具以及 AI 模型模式 / OCR 会明确显示「实时预览 · 手动」不可用状态）；多文件队列与批处理（`Ctrl / ⌘ + Enter` 开始处理、一键清空队列、队列按名称 / 大小排序与逐条上移下移、中途取消当前任务、批处理防重名）、批处理设置（文件名模板 `{name}` / `{index}` / `{date}` / `{tool}` / `{suffix}` / `{part}`、统一导出格式 PNG / JPEG / WebP / AVIF 与质量、设置自动记忆）、全部 59 个工具页参数记忆与「清除本页记忆」、ZIP 打包下载、原图 → 结果体积 / 尺寸对照、处理前后对比滑块、拖拽 / 点击 / 粘贴添加图片、中英文切换、浅色 / 深色 / 液态 / 拟态四主题（默认液态；首页「编辑与美化」小卡片采用与拖放区一致的纸面网格样式（纸面网格底、虚线边框、氦黄断角与白色图标盒，图标线色按墨蓝 / 紫 / 青品牌色循环）；拟态主题以浅冷灰蓝同色系为底，卡片、按钮与输入框呈现左上亮光 + 右下柔影的柔和浮雕质感）、移动端抽屉导航、PWA 离线外壳。

## 快速开始

```powershell
npm install
npm run prepare:assets  # 复制自托管资源：OCR（tesseract worker / core / 语言包）与 ONNX Runtime WASM
npm run prepare:ai      # 下载 AI 模型到 apps/web/public/models（需网络；可设 HTTPS_PROXY 走代理；模型已随仓库/发布包提供时跳过）
npm run prepare:optional  # 下载可选模型包模型（Real-ESRGAN / LaMa / DDColor，约 332 MB）到 apps/web/public/models/optional 并生成 manifest.json
npm run dev             # 开发：http://localhost:5178
npm run build           # 类型检查 + 生产构建
npm run preview         # 预览构建产物：http://localhost:8162
npm test                # core 引擎单元测试
npm run typecheck       # 全量类型检查
npm run smoke           # 构建产物冒烟校验（资源、体积、版本与本地 HTTP 响应；需先 build）
npm run e2e             # 浏览器 E2E 冒烟（系统 Chrome / Edge headless；需先 build）
npm run verify          # typecheck + test + build + smoke + e2e 一键校验
npm run desktop:start   # 启动桌面版（需先 npm run build；Electron 加载本地构建产物）
npm run desktop:smoke   # 桌面版无界面冒烟（校验页面、路由、实时预览、桌面布局/原生菜单、滚动条显隐与原生保存 IPC）
npm run desktop:build   # 构建 Web 后打 Windows 桌面版（NSIS 安装包 + 便携版）
```

要求 Node 20+（开发时使用 Node 26 / npm 11）。桌面版额外需要 Node 与 Electron（`npm install` 已包含，首次安装会下载 Electron 运行时）。

## 桌面版（Windows）

桌面版位于 `apps/desktop/`，使用 **Electron 43** 封装现有的 `apps/web/dist`，不修改图片引擎，全部功能与 Web 版一致：

- **本地静态服务**：主进程在 `127.0.0.1:47821` 托管构建产物（端口被占用时自动回退随机端口）；固定端口让主题、参数记忆、批处理设置与 AI 缓存跨启动保留。
- **原生保存**：`downloadBlob` 检测到桌面桥接后，通过 IPC 弹出系统「另存为」对话框并写入文件，替代浏览器下载；取消保存不会报错。
- **无 Service Worker**：桌面端由本地服务直接提供资源，跳过 Service Worker 注册，升级应用即可获得新版本；`window.open` 外链交给系统浏览器，许可证文本在应用内新窗口打开。
- **桌面界面**：根节点自动加上 `is-desktop` 标记，采用统一的 **Oradraw Clean** 视觉系统（通过 `html.is-desktop` 作用域下的 CSS 设计令牌与组件覆盖实现，网页端视觉不受影响）：主色 `#3563E9`、辅助青绿 `#0F9D92`、琥珀 `#E7A23B`、浅灰蓝背景 `#F4F6FB` 与深色正文 `#182234`；桌面端不显示网页导航栏与顶栏，内容区直接铺满窗口，导航、语言切换与主题切换统一使用系统标题栏 + 原生菜单栏（`文件(F) / 编辑(E) / 导航(N) / 视图(V) / 主题(T) / 语言(L) / 设置(S) / 帮助(H)`）；「导航」菜单内含工具台与 8 个分类、全部 59 项工具，「主题」菜单提供浅色 / 深色 / 液态 / 拟态，「帮助」菜单提供「关于」与「开源许可」。按钮、输入框、分段控件、标签、提示条、卡片、通知条统一圆角与柔和阴影；首页卡片采用 12 列 Bento 圆角卡片布局，拖放区、工具磁贴、行列表、标签云、通知条、本地模型管理卡与统计卡风格一致，本地模型管理改为双列紧凑列表并与同排卡片等高；工具页为三栏独立圆角面板；关于页与开源许可页统一为 Clean 列表 / 卡片。首页不显示「开箱即用，开源好用」标题区、说明文字与下方分割线，直接进入拖放与工具卡片；页脚（版本、关于 / 开源许可链接与开源组件列表）在桌面端隐藏并移到「关于」页底部，底部开源致谢段落仅在 Web 版显示。首页原跑马灯改为通知栏：检测到新版本时显示更新公告与「查看更新」，已是最新版本时显示「Oradraw 基于开源项目构建，感谢所有作者与贡献者；完整列表与许可证见「开源许可」页面。」并提供「查看开源许可」入口；原深色统计卡改为「本地模型管理」，列出内置 / 可选 AI 模型状态、体积与就绪数量，可重新检测、清除本地模型缓存或前往管理可选模型。**关于页**（`#/about`）在网页版介绍项目定位、功能亮点、技术概览与开源说明，并提供更新检测（04）；桌面端隐藏页面描述、统计摘要、项目简介与功能亮点区块，只保留技术概览（01）、更新检测（02）与底部信息（版本、关于 / 开源许可链接与开源组件），且每个工具页头部提供返回工具台的图标按钮（`#/`）。网页版与桌面版均可检测更新：填入 GitHub 仓库链接即可读取最新 Release（或退回到最新 Tag），也支持 GitHub 上 `update.json` 的 blob / raw 链接或任意 JSON 更新清单地址；网页版通过浏览器直接请求，默认填入官方仓库 `https://github.com/yuriels/oradraw`，API 不可达或限流时回退读取仓库内 `apps/desktop/electron/update.json`。更新源保存在本地 `oradraw.updateSource` 并同步给首页通知栏；桌面默认更新源仍可在 `apps/desktop/electron/update.json` 的 `feedUrl` 或环境变量 `ORADRAW_UPDATE_URL` 配置（`ORADRAW_UPDATE_JSON` 可用于本地模拟）。同时隐藏「工具索引 · TOOL INDEX」、卡片英文编号 / 副标题、工具页技术栈标签等网页装饰；侧栏版本、页脚、工具页徽标与说明文案改为「本机离线处理 / 本机运行」等桌面表述。四套主题（浅色 / 深色 / 液态 / 拟态）均保留：浅色为纯白卡片浅灰背景，深色为深夜蓝底 `#0F1624` 配亮蓝主色 `#7DA2FF`，液态为半透明玻璃卡片叠加柔和背景，拟态为浅冷灰蓝浮雕卡片（左上亮光 + 右下柔影，无径向渐变）。滚动条默认自动隐藏（轨道透明，滑块在滚动或指针移到右侧边缘时淡入，静止约 0.9 秒后淡出）；桌面端可在「设置(S) → 其他 → 滚动条」中选择「隐藏（默认）」或「显示」，选择保存在本地 `oradraw.scrollbar`；「设置(S) → 其他 → 跑马灯底色」可选「深色（默认）」或「白色底色」（`oradraw.marquee`），白色底色同时作用于网页端首页跑马灯与桌面端通知栏；「设置(S) → 文件保存位置」可选择固定保存目录（默认每次询问，选择后保存自动写入该目录并自动避让重名，设置存于 `oradraw-settings.json`）。
- **窗口**：默认 1440×920、最小 1080×700，单实例运行，显示原生菜单栏；主题切换会同步系统标题栏与菜单明暗。
- **构建产物**：`release/desktop/Oradraw-0.29.1-Setup.exe`（NSIS 安装版，约 158 MB，可选安装目录、创建桌面与开始菜单快捷方式）与 `release/desktop/Oradraw-0.29.1-Portable.exe`（便携版，约 146 MB；若旧版正在运行导致文件被占用，新版依次输出为 `Oradraw-0.29.1-Portable-new.exe` / `-new2.exe` / `-new3.exe` 等）。
- **可选模型包**：安装包不内置 332 MB 的可选模型；需要 AI 模型模式时，把 `oradraw-models-0.29.1.zip` 解压到安装目录的 `resources\web\`（生成 `resources\web\models\optional\`）即可，便携版由于运行时解压到临时目录，仅建议使用简易版功能。
- 桌面版安装包未做代码签名，Windows 可能显示 SmartScreen 提示；可选「更多信息 → 仍要运行」。
- 当前仅提供 Windows x64 构建；macOS / Linux 可在对应系统执行同一套 Electron 工程，或后续迁移到 Tauri 2。

## 目录结构

```
oradraw/
├─ apps/web/                 # Web / PWA（Vite + React + TypeScript）
│  ├─ public/                # manifest、sw.js、图标、得意黑字体、tesseract / tessdata、ort（ORT WASM）、models（随主包分发的 ONNX 模型）
│  │  └─ models/optional/    # 可选模型包（Real-ESRGAN / LaMa / DDColor），不进入主发布包，单独打成 oradraw-models 包
│  └─ src/
│     ├─ components/         # 队列、对比滑块、宫格取景框、表单控件等
│     ├─ pages/              # 首页 + 59 个工具页（按路由懒加载）
│     ├─ lib/                # 队列 Hook、运行器、实时预览事件总线、批处理设置、参数记忆、WASM Worker 客户端、像素滤镜 Worker 调度、OCR / PDF / AI / 可选模型封装
│     ├─ workers/            # codec.worker.ts（MozJPEG / WebP / AVIF 编码）、filter.worker.ts（艺术画 / 动感模糊 / 像素画 / 曲线 / 白平衡 / HSL / 暗角颗粒）
│     └─ styles/             # 溯风设计令牌与样式
├─ apps/desktop/             # Electron 桌面端（Windows 打包配置、主进程与 preload）
│  ├─ electron/              # main.cjs（本地静态服务 / 原生另存为 IPC / 窗口）、preload.cjs
│  └─ build/icon.png         # 桌面图标
├─ packages/core/            # @oradraw/core：与 UI 无关的图片引擎
│  └─ src/                   # 编解码、压缩、缩放、转换、裁剪、宫格、水印、拼图、滤镜、马赛克、边框、头像、文字卡片、社媒裁剪、字符画、重复图检测、切分、直方图、修图美化（美颜、点修、局部调整、增强、透视、证件照、虚化、白底图、改色、液化、仿色、红眼、标注、双色调、抠图边缘、消除笔、变清晰、上色、动漫化、老照片修复、曲线、白平衡、HSL、暗角颗粒、柔焦光晕）、创意工坊（截图美化、动感模糊、艺术画、像素画、联系表、水印边框）、EXIF、GIF、SVG、ICO、对比、PDF、取色、ZIP
├─ scripts/generate-icons.mjs
├─ scripts/copy-ocr-assets.mjs
├─ scripts/copy-ai-assets.mjs    # 复制 ONNX Runtime WASM 到 public/ort
├─ scripts/fetch-ai-models.mjs   # 下载随主包分发的 AI 模型到 public/models
├─ scripts/prepare-optional-models.mjs  # 下载可选模型包模型并生成 manifest.json
├─ scripts/smoke.mjs             # 构建产物冒烟校验（npm run smoke）
├─ scripts/e2e.mjs               # 浏览器 E2E 冒烟（npm run e2e）
├─ THIRD_PARTY_NOTICES.md
└─ README.md
```

## 架构要点

- **引擎与界面分离**：所有图片处理都在 `@oradraw/core` 的纯函数里，输入 `Blob + 参数`、输出 `ProcessOutput`。Web 端只是第一个宿主，后续 Tauri 桌面端 / Capacitor 移动端可直接复用同一套引擎。
- **按需加载**：每个工具页、每种 WASM 编解码器都是独立的动态 chunk；首页只加载外壳。构建时把核心引擎（`oradraw-core`）与 React 运行时拆为独立缓存 chunk，主入口与各 chunk 均在 1600 kB 警告线以内。AVIF 编码器（约 3.5 MB）、HEIC 解码器（约 1.3 MB）、AI 运行时（27 MB）与模型（约 6–7 MB）只在用到时才下载。
- **不阻塞界面**：MozJPEG / libwebp / libavif 编码运行在独立 Web Worker；艺术画（Kuwahara / 水彩 / 素描）、动感模糊、像素画、曲线与色阶、白平衡、HSL 分色、暗角与颗粒通过 `filter.worker.ts` 以 Transferable 像素数组离屏计算（Worker 不可用时自动回退主线程，取消任务时终止 Worker 中止当前单图计算）；pica 自带 Worker 池；OCR 运行在 Tesseract Worker；大图有 8000 万像素 / 16384 px 上限保护。
- **本地优先**：没有任何上传接口；生产构建注册 Service Worker（导航网络优先、静态资源缓存优先），可离线使用；WASM、字体、Tesseract 核心与语言包、ONNX Runtime 与 AI 模型全部自托管，不访问外部 CDN（无 COOP/COEP 跨源隔离时 AI 以 WASM 单线程运行）。桌面端通过 Electron 主进程的 `127.0.0.1` 本地服务加载同一套构建产物，并用 preload 暴露原生另存为 IPC。
- **可选模型包**：Real-ESRGAN（4.6 MB）、LaMa（198 MB）、DDColor（129 MB）等大体积模型放在 `/models/optional/`，由单独的 `oradraw-models-*.zip` 部署，主站发布包不含这些权重；未安装时所有工具的简易版照常工作，另可在「开源许可」页面的模型管理面板查看安装 / 缓存状态并清除本地缓存。加载模型时会按 `manifest.json` 校验文件字节数，文件不完整或损坏时给出独立提示。
- **队列模型**：所有工具共享同一套图片队列、顺序运行器与批处理设置；支持按名称 / 大小排序与逐条上移下移、文件名模板（`buildOutputFileName` 纯函数，含 `{name}` / `{index}` / `{date}` / `{tool}` / `{suffix}` / `{part}`）、统一导出格式 PNG / JPEG / WebP / AVIF（按需重编码，JPEG 自动铺白底）、批处理防重名（`uniqueOutputName` 自动追加 `-2`、`-3`）与 AbortSignal 中途取消当前单图任务。
- **实时预览**：`livePreview.ts` 用轻量事件总线广播参数面板交互（按钮点击、输入、颜色与曲线拖动，避免点选输入框造成无意义重算），`useToolRunner` 监听后以防抖任务自动处理当前图片并更新对比预览；新参数到来会中止上一次预览（Worker 任务直接终止），与「处理全部」互斥且不占用批处理进度。工具页头部开关带运行指示（`Previewing…` / 呼吸点），开关状态保存在 `oradraw.livePreview`。点修、红眼、标注、局部调整、液化、消除笔、马赛克、透视、白平衡、改色、背景虚化等画布交互工具，无参数面板的取色 / 拼图 / 对比 / 文档类工具，以及 AI 模型模式、AI 抠图 / 超分与 OCR 会在头部显示禁用的「实时预览 · 手动」并给出原因，防止自动处理把编辑层替换成对比图。
- **参数记忆**：`usePersistedState` 将各工具参数写入 `localStorage`（`oradraw.memory.<工具>.*`），已覆盖全部 59 个工具页的参数状态（文件、结果与画笔笔迹等会话数据不持久化）；工具页头部提供「清除本页记忆」按钮，最新工具页读取时还会通过参数收敛函数做范围校验。
- **特殊输入**：HEIC 由 heic2any 本地转码，SVG 由 canvg 光栅化；浏览器无法直接预览的输入会自动解码出 PNG 预览后再进入取景 / 裁剪 UI。

## 开源与许可

本项目以 [MIT License](LICENSE) 开源。

图片能力全部来自成熟开源项目，许可证逐一核对，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
主程序只直接集成 MIT / Apache-2.0 / BSD / ISC 许可的依赖；AGPL / GPL 项目（如 background-removal-js、Upscayl、Caesium）以及非商用模型权重（RMBG-1.4 / RMBG-2.0）不作为依赖或资源引入。

字体：全部主题的界面标题统一使用 **得意黑 Smiley Sans**（SIL OFL 1.1，`apps/web/public/fonts/SmileySans-Oblique.woff2`，许可文本 `OFL-SmileySans.txt`）；其余字体只作为系统回退，不随站点分发。完整字体许可核对见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，网页内也有专门的「开源许可」页面（`#/license`），侧栏底部与页脚另有「关于」页面（`#/about`，介绍项目、技术概览与更新检测）。

## 浏览器支持

最新版 Chrome / Edge / Firefox / Safari（需要 WebAssembly、Canvas、ES2022）。屏幕取色（EyeDropper API）仅 Chromium 内核支持，其余浏览器会隐藏该按钮。

## 路线图

- **P1**：已完成（见上表 05–07、09–13、16–18）
- **P2**：已完成首批（19–20）：本地 AI 智能抠图（通用主体 ORMBg 约 42 MB + 人像 MODNet 约 6.3 MB 双模型）与 2× 超分（Swin2SR lightweight）
- **增量工具（21–25）**：滤镜调色、马赛克与模糊、边框与圆角、长图切分、直方图分析，全部基于 Canvas 2D，无新增第三方依赖
- **修图美化（26–33）**：美颜、点修祛痘、局部调整、自动增强、透视矫正与文档扫描为纯 Canvas 2D；证件照、背景虚化、电商白底图提供「简易版 · 免下载」与「AI 模型版」（复用本地 MODNet），模型未识别到主体时自动回退到简易版
- **修图美化第二批（34–41）**：改色换色、自由液化、仿色、红眼修复、截图标注、双色调 · 渐变映射、抠图边缘精修、消除笔（简易版）全部为纯 Canvas 2D，无新增第三方依赖
- **修图美化第三批（42–45）**：变清晰（简易版 + Real-ESRGAN 可选模型）、黑白上色（简易版 + DDColor 可选模型）、消除笔接入 LaMa 可选模型；动漫化与老照片修复为免下载简易版（AnimeGAN 权重非商用、GFPGAN 人脸修复需约 300 MB 模型与人脸对齐，暂未内置）
- **修图美化第四批（46–50）**：曲线与色阶、白平衡、HSL 分色、暗角与颗粒、柔焦与光晕，全部为纯 Canvas 2D、无新增第三方依赖
- **编辑与美化 · 创意工坊（51–55）**：截图美化、动感模糊、艺术画、像素画、联系表，全部为纯 Canvas 2D、无新增第三方依赖
- **v0.25 质量加固与新增工具（56）**：新增 56 水印边框（复用已有 exifr 读取 EXIF，无新增依赖）；艺术画 / 动感模糊 / 像素画迁移到 Web Worker；可选模型包增加下载字节数校验；构建拆分为核心引擎与 React 运行时 chunk，消除主包体积警告
- **v0.26 批处理体验与回归测试**：批处理设置（命名模板、统一导出格式、队列排序）、10 个最新工具页参数记忆、曲线 / 白平衡 / HSL / 暗角颗粒迁移到 Worker 并支持中途取消、`npm run smoke` 构建产物冒烟与 `npm run verify` 一键校验
- **v0.27 体验收尾**：参数记忆覆盖全部 56 个工具页并支持「清除本页记忆」；批处理增加队列逐条上移下移、AVIF 统一导出与防重名；新增 `npm run e2e`（Chrome / Edge headless CDP，覆盖批处理、命名、记忆、Worker 滤镜、中途取消与移动端溢出）并接入 `npm run verify`
- **v0.28 最终新工具批次与实时预览**：新增 57 社媒尺寸裁剪、58 字符画、59 重复图检测；把头像工坊并入「边框与圆角」、文字卡片并入「水印边框」，避免继续膨胀独立入口；全局上线实时预览开关与防抖预览；此后阶段暂不新增工具，聚焦体验打磨、实时预览覆盖与后续多端
- **v0.29 体验打磨**：实时预览增加「预览中…」呼吸指示与精确事件触发（只响应按钮、输入与拖动）；点修 / 红眼 / 标注 / 局部调整 / 液化 / 消除笔 / 马赛克 / 透视 / 白平衡 / 改色 / 背景虚化以及无参数面板工具、AI / OCR 明确标记为「实时预览 · 手动」，修复自动预览导致编辑层被对比图替换的问题；滑块补齐 `aria-label` / `aria-valuetext`；E2E 扩展到交互工具保护与移动端禁用状态校验
- **多端**：Windows 桌面版已基于 Electron 43 构建（`apps/desktop/`，NSIS 安装包 + 便携版，固定本地端口与原生另存为）；macOS / Linux 可复用同一工程，Tauri 2 轻量壳与 Capacitor 移动端列入后续计划
