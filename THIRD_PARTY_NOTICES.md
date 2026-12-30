# Third-Party Notices

Oradraw 的图片能力建立在以下开源项目之上。Star 数与许可证核对日期：2026-12-29（GitHub API）。
许可证文本以各项目仓库中的 `LICENSE` 为准。

## 运行时依赖

| 项目 | 用途 | 许可证 | 备注 |
|---|---|---|---|
| [jSquash](https://github.com/jamsinclair/jSquash)（`@jsquash/jpeg`、`@jsquash/webp`、`@jsquash/avif`、`@jsquash/oxipng`） | JPEG / WebP / AVIF 编码，PNG 无损优化 | Apache-2.0 | Squoosh 编解码器的社区维护 WASM 移植版。底层编解码器：MozJPEG（IJG / BSD 风格）、libwebp（BSD-3-Clause）、libavif（BSD-2-Clause）、oxipng（MIT） |
| [pica](https://github.com/nodeca/pica) | 高质量重采样缩放 | MIT | ★4.2k |
| [ColorThief](https://github.com/lokesh/color-thief)（`colorthief`） | MMCQ 主色 / 配色板提取 | MIT | ★13.7k |
| [color.js](https://github.com/color-js/color.js)（`colorjs.io`） | HEX / RGB / HSL / OKLCH 换算 | MIT | ★2.3k |
| [Cropper.js](https://github.com/fengyuanchen/cropperjs)（1.6.2） | 裁剪 / 旋转 / 翻转 | MIT | ★13.9k |
| [Pickr](https://github.com/simonwep/pickr)（`@simonwep/pickr`） | 调色面板 | MIT | ★4.5k |
| [fflate](https://github.com/101arrowz/fflate) | ZIP 打包 | MIT | ★3.2k |
| [heic2any](https://github.com/alexcorvi/heic2any) | HEIC / HEIF 本地解码 | MIT | ★899；包内以 WASM 形式包含 libheif（LGPL-3.0） |
| [canvg](https://github.com/canvg/canvg) | SVG 光栅化 | MIT | ★3.8k |
| [SVGO](https://github.com/svg/svgo) | SVG 无损优化 | MIT | ★15k |
| [exifr](https://github.com/MikeKovarik/exifr) | EXIF / GPS 元数据读取 | MIT | ★1.2k |
| [piexifjs](https://github.com/hMatoba/piexifjs) | JPEG EXIF 移除 | MIT | ★1k |
| [gifuct-js](https://github.com/matt-way/gifuct-js) | GIF 逐帧解码 | MIT | ★900 |
| [gifenc](https://github.com/mattdesl/gifenc) | GIF 量化与编码 | MIT | ★500 |
| [pixelmatch](https://github.com/mapbox/pixelmatch) | 逐像素图片对比 | ISC | ★7k |
| [qr-code-styling](https://github.com/kozakdenys/qr-code-styling) | 二维码生成与样式 | MIT | ★4.6k |
| [jsQR](https://github.com/cozmo/jsQR) | 二维码识别 | Apache-2.0 | ★4.2k |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | 图片生成 PDF | MIT | ★9k |
| [PDF.js](https://github.com/mozilla/pdf.js)（`pdfjs-dist`） | PDF 页面渲染 | Apache-2.0 | ★52k |
| [Tesseract.js](https://github.com/naptha/tesseract.js) | 本地 OCR（含 `tesseract.js-core` WASM、`@tesseract.js-data/eng`、`@tesseract.js-data/chi_sim` 语言包） | Apache-2.0 | ★39k；语言包为 tessdata_best（Apache-2.0），已复制到 `apps/web/public/tessdata` 自托管 |
| [Transformers.js](https://github.com/huggingface/transformers.js)（`@huggingface/transformers`） | 本地 AI 推理管线（背景移除、图像到图像） | Apache-2.0 | 运行时按需加载，仅用于 AI 工具页 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime)（`onnxruntime-web`，随 Transformers.js 引入） | 浏览器 WASM 推理运行时 | MIT | `ort-wasm-simd-threaded.asyncify.{mjs,wasm}`（约 27 MB）复制到 `apps/web/public/ort` 自托管，首次使用 AI 工具时加载；可选模型包推理另外直接导入 `onnxruntime-web/wasm`，使用经 Vite 打包的 `ort-wasm-simd-threaded.{mjs,wasm}`（约 14 MB，位于 `assets/`） |
| [ORMbg](https://github.com/schirrmacher/ormbg)（权重：[onnx-community/ormbg-ONNX](https://huggingface.co/onnx-community/ormbg-ONNX)） | 通用主体抠图模型（商品、动物、物体等，AI 智能抠图默认模型） | Apache-2.0 | q8 量化权重约 42 MB，位于 `apps/web/public/models/onnx-community/ormbg-ONNX` |
| [MODNet](https://github.com/ZHKKKe/MODNet)（权重：[Xenova/modnet](https://huggingface.co/Xenova/modnet)） | 人像抠图模型 | Apache-2.0 | q8 量化权重约 6.3 MB，位于 `apps/web/public/models/Xenova/modnet` |
| [Swin2SR](https://github.com/mv-lab/swin2sr)（权重：[Xenova/swin2SR-lightweight-x2-64](https://huggingface.co/Xenova/swin2SR-lightweight-x2-64)） | 2× 超分辨率模型（lightweight） | Apache-2.0 | q8 量化权重约 6.8 MB，位于 `apps/web/public/models/Xenova/swin2SR-lightweight-x2-64`；HF 模型卡未标注许可，以上游仓库 Apache-2.0 为准 |
| [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN)（ONNX 权重：[Heliosoph/realesrgan-onnx](https://huggingface.co/Heliosoph/realesrgan-onnx) 的 `realesr-general-x4v3.onnx`） | 4× 超分辨率（「变清晰」AI 模型版） | BSD-3-Clause | 权重约 4.6 MB，位于可选模型包 `models/optional/realesr/`；分块推理，源图长边超过 1024 时先缩小 | 
| [LaMa](https://github.com/advimman/lama)（ONNX 权重：[Carve/LaMa-ONNX](https://huggingface.co/Carve/LaMa-ONNX) 的 `lama_fp32.onnx`） | 图像修复 / 消除笔（「消除笔」AI 模型版） | Apache-2.0 | 权重约 198 MB，位于可选模型包 `models/optional/lama/` |
| [DDColor](https://github.com/piddnad/DDColor)（ONNX 权重：[animateoldphotosai/ddcolor-tiny-onnx](https://huggingface.co/animateoldphotosai/ddcolor-tiny-onnx) 的 `model.onnx`） | 黑白照片自动上色（「黑白上色」AI 模型版） | Apache-2.0 | 权重约 129 MB，位于可选模型包 `models/optional/ddcolor/` |
| [React](https://github.com/facebook/react) | 界面框架 | MIT | |
| [wasm-feature-detect](https://github.com/GoogleChromeLabs/wasm-feature-detect) | jSquash 的传递依赖 | Apache-2.0 | |

## 开发依赖

| 项目 | 许可证 |
|---|---|
| Vite、@vitejs/plugin-react | MIT |
| TypeScript | Apache-2.0 |
| Vitest | MIT |

## 字体

### 随站点打包的字体

| 字体 | 用途 | 许可证 | 说明 |
|---|---|---|---|
| [得意黑 Smiley Sans](https://github.com/atelier-anchor/smiley-sans) 2.0.0（Oblique） | 全部主题（浅色 / 深色 / 液态 / 拟态）的界面标题 | SIL Open Font License 1.1 | 版权归 atelierAnchor 所有，保留字体名 Smiley / 得意黑。文件 `apps/web/public/fonts/SmileySans-Oblique.woff2`（未修改原字体），许可全文随包放在 `apps/web/public/fonts/OFL-SmileySans.txt`；允许免费商用、修改与随软件再分发 |

站点只分发这一款许可完整的开源字体。此前使用过的抖音美好体（仅免费商用授权、非开源许可）与非开源回退字体 HarmonyOS Sans SC 已全部移除。

### 仅作为回退、不随站点打包的字体

以下字体只写在 CSS `font-family` 回退栈中，站点不附带字体文件，实际使用本机系统已安装字体或对应的开源字体族：

| 字体 | 许可证 |
|---|---|
| Inter、Noto Sans SC、JetBrains Mono、Cascadia Code、Liberation Mono | SIL Open Font License 1.1 |
| PingFang SC、SFMono-Regular、system-ui（Apple 平台） | 系统内置字体，不随站点分发 |
| Microsoft YaHei、Segoe UI、Consolas（Windows 平台） | 系统内置字体，不随站点分发 |
| Helvetica Neue、Arial、sans-serif、monospace | 系统内置 / 通用字体族 |

Canvas 导出功能（水印、色卡、宫格序号）同样只调用系统字体栈（PingFang SC / Microsoft YaHei / Noto Sans SC / Helvetica Neue / Arial），不携带字体文件；PDF 导出由 pdf-lib 使用标准字体度量，不嵌入自定义字库。

网页端内置「开源许可」页面（`#/license`，由侧栏底部与页脚进入），以可视化方式列出上述全部组件、字体与许可证；本文件为仓库内的完整声明。

## 评估后未采用

| 项目 | 许可证 | 原因 |
|---|---|---|
| [imgly/background-removal-js](https://github.com/imgly/background-removal-js) | AGPL-3.0 | 与主程序分发不兼容 |
| [Upscayl](https://github.com/upscayl/upscayl) | AGPL-3.0 | 不引入代码；桌面端超分将调用 Real-ESRGAN（BSD-3-Clause） |
| [caesium-image-compressor](https://github.com/Lymphatus/caesium-image-compressor) | GPL-3.0 | 仅作参考 |
| [node-vibrant](https://github.com/Vibrant-Colors/node-vibrant) | 仓库未声明 | 配色提取改用 ColorThief |
| [Toast UI Image Editor](https://github.com/nhn/tui.image-editor) | MIT | 仓库已归档 |
| [iro.js](https://github.com/jaames/iro.js) | MPL-2.0 | 调色面板改用 MIT 的 Pickr |
| [gif.js](https://github.com/jnordberg/gif.js) | MIT | GIF 编码改用更轻量的 gifenc |
| [BiRefNet_lite](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX) | MIT | 通用显著性抠图效果不错，但 fp32 权重 214 MB / fp16 109 MB，体积过大；通用抠图改用更轻量的 ORMBg（Apache-2.0，q8 约 42 MB） |
| [RMBG-1.4 / RMBG-2.0](https://huggingface.co/briaai/RMBG-1.4) | 非商用许可（bria-rmbg） | 权重许可不允许商用分发，不采用 |
| [AnimeGANv2](https://github.com/bryandlee/animegan2-pytorch) | 上游 README 声明仅限非商业用途 | 权重许可不符合项目策略，不内置模型；「动漫化」只提供免下载的 Canvas 2D 简易版 |
| GFPGAN / CodeFormer | Apache-2.0 / 非商用（CodeFormer） | 「老照片修复」暂未内置人脸修复模型：GFPGAN 约 300 MB 且推理前需人脸检测与对齐，收益与体积不匹配，当前只提供免下载的简易版 |

## 本地 AI 模型的取舍

- **抠图**提供双模型（均随站点自托管）：通用主体采用 ORMBg（Apache-2.0，q8 约 42 MB，基于 IS-Net 架构），对商品、动物、物体等非人像主体效果良好，也可处理人像；人像采用 MODNet（Apache-2.0，q8 约 6.3 MB），体积小、加载快，适合证件照等人物场景。AI 智能抠图默认使用通用主体模型，可在参数面板切换为人像模型。
- **超分**随主包提供 Swin2SR lightweight ×2（Apache-2.0，q8 约 6.8 MB）：只处理长边 ≤ 640px 的小图（单线程 WASM 下 256×256 约 8–15 秒），更大的图片建议先用「调整大小」缩小或使用传统重采样（pica）。
- **可选模型包**：Real-ESRGAN（BSD-3-Clause，4.6 MB）、LaMa（Apache-2.0，198 MB）、DDColor（Apache-2.0，129 MB）合计约 332 MB，不随主站发布包分发，单独生成 `oradraw-models-*.zip`；未安装时对应工具仍可只用免下载的简易版。
- **未内置的模型**：动漫化没有内置 AnimeGAN（权重 README 明确仅非商用）；老照片修复没有内置 GFPGAN / CodeFormer（前者约 300 MB 且需人脸检测对齐，后者为非商用许可），两者目前均为纯 Canvas 2D 简易版。
- ONNX Runtime WASM 运行时（约 27 MB）与主包模型均为自托管静态资源，不访问 Hugging Face 或任何外部 CDN；仅在首次打开 AI 工具时才下载，并被 Service Worker 缓存以便离线复用。可选模型同样自托管在 `models/optional/`，首次运行模型版时按需下载并缓存。
