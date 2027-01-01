# Oradraw Web v0.29.3 部署说明

本压缩包是 Oradraw 网页版（PWA）的纯静态站点构建产物，无需 Node.js、数据库或任何后端服务。

## 目录结构

```
index.html               入口（SPA，hash 路由，无需服务端重写规则）
assets/                  页面与引擎 JS / CSS（按路由拆分的懒加载 chunk）
favicon.svg、icons/      PWA 图标
manifest.webmanifest、sw.js   PWA 清单与 Service Worker
fonts/                   得意黑 Smiley Sans（全部主题标题，附 OFL 许可文本 OFL-SmileySans.txt）
tesseract/、tessdata/    离线 OCR：Tesseract Worker、WASM 核心、eng / chi_sim 语言包
ort/                     ONNX Runtime Web WASM 运行时（Transformers.js 使用，约 27 MB）
models/                  AI 模型：onnx-community/ormbg-ONNX（通用主体抠图，约 42 MB）、Xenova/modnet（人像抠图）、Xenova/swin2SR-lightweight-x2-64（2× 超分）
                        另有可选模型包解压后生成的 models/optional/（Real-ESRGAN / LaMa / DDColor + manifest.json）
```

## 部署要求

- 任何静态服务器均可（Nginx / Apache / Caddy / 宝塔 / 对象存储 + CDN）。
- **必须部署在站点根路径 `/`**（构建使用绝对路径 `/assets/...`、`/models/...`）；如需子目录部署，请修改 `apps/web/vite.config.ts` 的 `base` 后重新 `npm run build`。
- 建议开启 **HTTPS**：PWA 安装、Service Worker 离线缓存、剪贴板 API 都要求安全上下文（localhost 例外）。
- 建议为 `.wasm` 配置 `application/wasm` MIME 类型（Nginx 默认已带）。
- `sw.js` 与 `index.html` 建议设置 `Cache-Control: no-cache`，`assets/`（带 hash 文件名）可长期强缓存。

## Nginx 示例

```nginx
server {
    listen 80;
    server_name example.com;
    root /www/wwwroot/oradraw;
    index index.html;

    location = /sw.js {
        add_header Cache-Control "no-cache";
    }
    location = /index.html {
        add_header Cache-Control "no-cache";
    }
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

## 说明

- 图片处理均在浏览器内完成，站点本身不提供任何后端接口，也不接收上传的图片。
- 滚动条为全站统一的自动隐藏细条：轨道透明，滑块默认隐藏，滚动或指针移到右侧边缘时淡入，静止约 0.9 秒后淡出；桌面端可在「设置(S) → 其他 → 滚动条」中选择「隐藏（默认）」或「显示」，选择保存在本地 `oradraw.scrollbar`；Firefox 等不支持 webkit 滚动条伪元素的浏览器退回到细滚动条。
- 默认主题为「液态」；顶栏右上角主题按钮与桌面端「主题(T)」菜单可切换「浅色 / 深色 / 液态 / 拟态」，选择会保存在本地（`oradraw.theme`）。桌面端四套主题统一在 **Oradraw Clean** 视觉系统下呈现（`html.is-desktop` 作用域内的 CSS 设计令牌与组件覆盖，网页端保持原有溯风样式）：浅色使用纯白卡片与浅灰蓝背景，深色为深夜蓝底配亮蓝主色，液态为半透明模糊玻璃卡片，拟态为浅冷灰蓝同色系浮雕（左上亮光 + 右下柔影、无径向渐变），按钮、输入框、卡片与三栏工具页在四套主题下结构一致。网页端首页「编辑与美化」小卡片仍保留原纸面网格样式（随主题令牌变化）：纸面网格底、虚线边框、氦黄断角装饰与白色图标盒（氦黄错位投影，图标线色按墨蓝 / 紫 / 青品牌色循环），悬停轻微上浮。
- 桌面端「设置(S) → 其他 → 跑马灯底色」可选「深色（默认）」或「白色底色」，选择保存在本地 `oradraw.marquee`；白色底色同时作用于网页端首页跑马灯与桌面端通知栏（`html.is-marquee-light`）。
- 桌面端「设置(S) → 文件保存位置」默认「每次询问（默认）」（弹出另存为对话框），可选择「选择文件夹…」固定默认保存目录；选择后保存文件会自动写入该目录（重名自动追加序号），设置保存在用户数据目录的 `oradraw-settings.json`，菜单中可更换文件夹、查看当前路径、打开保存文件夹或切回每次询问。
- 调整大小、图片压缩、滤镜调色、马赛克、边框与圆角的结果区会显示「原图 → 结果」的体积 / 尺寸 / 格式对照与增减比例，并可直接下载当前结果；压缩与调整大小在参数面板顶部实时展示原图体积、目标尺寸或目标体积。
- 队列右上角提供清空按钮；在工具页按 `Ctrl + Enter`（macOS 为 `⌘ + Enter`）可快速开始处理全部。
- 侧栏底部与页脚有「关于」（`#/about`）与「开源许可」（`#/license`）入口。网页版「关于」页介绍项目定位、功能亮点、技术概览与开源说明，并提供更新检测（04）与开源许可入口；桌面端「关于」页隐藏页面描述、统计摘要、项目简介与功能亮点区块，只保留技术概览（01）、更新检测（02）与底部信息；「开源许可」列出所有随站点分发的开源组件、字体及其许可证；`fonts/OFL-SmileySans.txt` 为得意黑的完整 OFL 许可文本。
- 网页版与桌面版「关于」页均提供更新检测。填入 GitHub 仓库链接（如 `https://github.com/owner/repo`）会读取该仓库最新 Release（没有 Release 时退回到最新 Tag）并与当前版本比较；也支持 GitHub 上 `update.json` 的 blob / raw 链接或返回 JSON（`version` / `latest` / `announcement` / `url`）的更新清单地址。网页版默认填入官方仓库 `https://github.com/yuriels/oradraw`，由浏览器直接请求 GitHub API，API 不可达或限流时自动回退读取仓库内 `apps/desktop/electron/update.json`；输入的链接保存在本地 `oradraw.updateSource`，首页通知栏会同步使用该更新源。
- 左侧工具栏默认收起，点击顶栏左上角菜单按钮打开抽屉（点击遮罩或按 Esc 关闭）。
- 首页为 12 列 Bento 卡片网格：拖放卡、跑马灯、图片压缩、AI 处理、尺寸与裁剪、编辑与美化、格式、颜色、识别与文档、修图美化、工具统计共 11 个区块，所有 59 项工具均可从首页进入；底部以紧凑小字列出代表开源项目与致谢说明，完整列表与许可证见「查看开源许可」页面。
- 「编辑与美化」分类共 15 项工具：水印贴图、拼图长图、图片对比、滤镜调色、马赛克与模糊、边框与圆角（含 v0.28 并入的「形状头像」模式：圆形 / 圆角 / 超椭圆、256–1024px、留白、外圈描边、透明底 PNG）、创意工坊的截图美化（内边距、圆角、纯色 / 渐变 / 透明背景、阴影、窗口标题栏）、动感模糊（线性 / 径向 / 旋转）、艺术画（油画 Kuwahara / 水彩 / 铅笔素描）、像素画（像素块 + 自动 / PICO-8 / 游戏男孩 / 黑白调色板 + 抖动）、联系表（多图带文件名编号网格）、水印边框（经典白边 / 暗色边框 / 拍立得 / 电影遮幅 / 字幕条预设，边框、拍立得、底部字幕条、画面叠加四种版式，自动读取 EXIF 相机型号、焦距 / 光圈 / 快门 / ISO 与拍摄时间；v0.28 并入「文字卡片」模式：1080px 宽，1:1 / 4:5 / 3:4 / 9:16，模糊照片 / 渐变 / 纯色背景，标题与副标题自动折行）、社媒尺寸裁剪（小红书 3:4 / 1:1、抖音 9:16、Instagram 4:5、公众号头图 2.35:1、横版 16:9，焦点与缩放可调）、字符画（经典 / 细腻 / 方块字符集、列数、字号、反相、原图取色）与重复图检测（dHash 感知哈希、汉明距离阈值、相似分组与 JSON 报告）；均为纯 Canvas 2D、免下载。
- 「修图美化」分类共 25 项工具：第一批的美颜、点修祛痘、局部调整、自动增强、透视矫正与文档扫描（纯 Canvas 2D，无需下载）与双模式的证件照、背景虚化、电商白底图（默认「简易版 · 免下载」，可切换复用本地 MODNet 的「AI 模型版」，未识别到主体时自动回退并标注）；第二批新增改色换色、自由液化、仿色、红眼修复、截图标注、双色调 · 渐变映射、抠图边缘精修与消除笔（简易版）；第三批新增变清晰（Lanczos 2×/4× + 锐化，AI 模型版为 Real-ESRGAN 4×）、黑白上色（艺术色调映射，AI 模型版为 DDColor）、动漫化（平滑 + 赛璐璐色块 + 描线，免下载简易版）与老照片修复（去偏色、自动色阶、降噪、锐化，免下载简易版）；第四批新增曲线与色阶（RGB / 单通道曲线编辑器 + 色阶、伽马）、白平衡（自动 / 预设 / 色温色调 / 点击画面中性色取色）、HSL 分色（8 个色域分别调整色相、饱和度、明度）、暗角与颗粒、柔焦与光晕（高光光晕 + Orton 柔焦），均为纯 Canvas 2D、免下载。
- **可选模型包**：Real-ESRGAN（约 4.6 MB）、LaMa（约 198 MB）、DDColor（约 129 MB）不随主站发布包分发，放在单独的 `oradraw-models-0.29.3.zip`（解压到站点根目录，生成 `models/optional/` 与 `manifest.json`）。不安装时所有工具的简易版照常工作，模型模式会提示安装模型包；加载模型时会按 `manifest.json` 校验文件字节数，解压不完整或文件损坏时会提示重新解压。安装后可在「开源许可」页面（`#/license`）查看每个模型的安装 / 本地缓存状态，并一键清除浏览器本地缓存。模型推理直接使用 `assets/ort-wasm-simd-threaded-*.{mjs,wasm}`（约 14 MB，已随主包分发并在首次使用时缓存），与 Transformers.js 使用的 asyncify 运行时互不冲突。
- 艺术画、动感模糊、像素画、曲线与色阶、白平衡、HSL 分色、暗角与颗粒在独立 Web Worker（`assets/filter.worker-*.js`）中计算，不阻塞界面；Worker 不可用时自动回退主线程；处理中点击「取消」会立即中止当前单图任务。构建将核心引擎与 React 运行时拆为独立缓存 chunk，主入口约 206 kB。
- 队列面板新增「批处理设置」：可用 `{name}` / `{index}` / `{date}` / `{tool}` / `{suffix}` / `{part}` 自定义输出文件名模板，统一导出为 PNG / JPEG / WebP / AVIF（可调质量），按名称或大小排序队列，并通过每条队列项的上移 / 下移按钮手动调整顺序；同一批输出自动防重名（追加 `-2`、`-3`）。命名与格式在工具产出后统一套用，队列单项下载、结果区文件名与「打包下载」ZIP 内名称保持一致，设置自动记忆在浏览器本地。
- **实时预览**：工具页头部提供「实时预览」开关（默认开启，状态保存在 `oradraw.livePreview`）；在参数面板调整滑块、预设、颜色或文字后，约 320ms 防抖自动用最新参数处理并更新当前图片的对比预览，不需要点击「处理全部」，处理期间按钮显示「预览中…」与呼吸指示。新参数会中止上一轮未完成的预览（Worker 滤镜直接终止）；与批处理互斥，不占用批处理进度。点修、红眼、标注、局部调整、液化、消除笔、马赛克、透视、白平衡、改色、背景虚化等画布交互工具，取色 / 拼图 / 对比 / 文档等无参数面板工具，以及 AI 模型模式、AI 抠图 / 超分与 OCR 会在头部显示禁用的「实时预览 · 手动」并说明原因，避免自动处理切换掉编辑层；关闭开关后恢复手动处理。
- 全部 59 个工具页都会记住上次使用的参数（`localStorage` 的 `oradraw.memory.<工具>.*`），文件、结果与画笔笔迹等会话数据不持久化；各页「重置」恢复默认参数，工具页头部的「清除本页记忆」可删除本工具已保存的记忆（下次打开恢复默认）。
- 质量校验：`npm run typecheck`、`npm test`（core 69 项）、`npm run build`、`npm run smoke`（构建产物资源、体积、版本与本地 HTTP 响应）、`npm run e2e`（系统 Chrome / Edge headless 驱动构建产物，覆盖批处理排序 / 手动移动 / 命名模板 / 格式统一、参数记忆与清除、实时预览与交互工具保护、Worker 滤镜、中途取消与移动端溢出），也可直接运行 `npm run verify`。
- 首次打开 AI 工具（抠图 / 超分 / 修图美化的 AI 模型版）时会按需下载 ONNX Runtime（约 27 MB）与对应模型（ORMBg 通用抠图约 42 MB、MODNet 人像抠图约 6.3 MB、Swin2SR 超分约 6.8 MB），之后由 Service Worker 缓存以便离线复用。
- 体积较大的文件（ort、models、tessdata、字体）仅在对应功能被使用时加载，不影响首页首屏。
- 开源许可与致谢见项目仓库 `THIRD_PARTY_NOTICES.md`。

## 桌面版（Windows · Electron）

`release/desktop/` 提供 Windows x64 桌面版构建，由 `apps/desktop/` 使用 Electron 43 包装同一份 `apps/web/dist`（不重复实现图片功能）：

- `Oradraw-0.29.3-Setup.exe`（约 158 MB）：NSIS 安装版，可选安装目录，创建桌面与开始菜单快捷方式。
- `Oradraw-0.29.3-Portable.exe`（约 146 MB）：便携版，单文件直接运行。
- 主进程在 `127.0.0.1:47821` 提供本地静态服务（端口占用时自动回退随机端口），固定端口保证主题、参数记忆、批处理设置与 AI 缓存跨启动保留；桌面端不注册 Service Worker。
- 浏览器内下载按钮在桌面端改为系统「另存为」对话框并通过 IPC 写入文件；外部链接交给系统浏览器，许可证文本在应用内新窗口打开。
- 桌面端界面采用统一的 Clean 视觉系统：不显示网页导航栏与顶栏，内容区直接铺满窗口，保留系统标题栏 + 原生菜单栏（`文件(F) / 编辑(E) / 导航(N) / 视图(V) / 主题(T) / 语言(L) / 设置(S) / 帮助(H)`），全部工具分组、语言与主题切换统一走原生菜单；「设置」菜单的「滚动条」子菜单提供「隐藏（默认）」「显示」两个单选项（`oradraw.scrollbar`）；「帮助」菜单提供「关于」与「开源许可」；首页移除「开箱即用，开源好用」标题区、说明文字及下方分割线，底部开源致谢段落隐藏，页脚（版本、关于 / 开源许可链接与开源组件列表）也隐藏并移到「关于」页底部；每个工具页头部提供返回工具台的图标按钮（`#/`）。跑马灯改为通知栏：有新版本时展示更新公告，否则显示开源致谢并提供「查看开源许可」链接；深色统计卡改为「本地模型管理」，以双列紧凑列表展示 6 个内置 / 可选模型的体积与就绪状态，支持重新检测与清除本地缓存。同时隐藏「工具索引 · TOOL INDEX」、卡片英文编号与副标题、工具页技术栈标签等网页装饰，版本 / 页脚 / 工具页徽标与说明统一为本机表述；滚动条为自动隐藏细条，滚动或指针移至右侧边缘时淡入，静止约 0.9 秒后淡出（Web 端同样生效）。桌面端「关于」页（`#/about`）隐藏页面描述、统计摘要、项目简介与功能亮点区块，只保留技术概览（01）、更新检测（02，可按上文填写 GitHub 仓库链接检测更新）与底部信息；`apps/desktop/electron/update.json` 的 `feedUrl` 或环境变量 `ORADRAW_UPDATE_URL` 用作未填写链接时的默认更新源（`ORADRAW_UPDATE_JSON` 可本地模拟公告）。
- 桌面安装包不内置 332 MB 的可选模型包：需要 AI 模型模式时，把 `oradraw-models-0.29.3.zip` 解压到安装目录的 `resources\web\` 下生成 `resources\web\models\optional\`；便携版建议只使用简易版。
- 安装包未做代码签名，Windows SmartScreen 可能提示，可选择「更多信息 → 仍要运行」。
- 重新构建：在仓库根目录执行 `npm run desktop:build`（需 Node 20+ 与网络下载 Electron / NSIS 工具链）；桌面端冒烟：`npm run desktop:smoke`，构建产物冒烟：`release\desktop\win-unpacked\Oradraw.exe --smoke-test`（可设 `ORADRAW_SMOKE_SAVE_DIR` 输出 `smoke-result.json`）。
