# Security Policy

## Supported Versions

仅最新发布版本（当前为 0.29.x）接收安全更新。

## Reporting a Vulnerability

请通过 GitHub 仓库的 **Security → Report a vulnerability** 私下提交报告，不要先在公开 issue 中披露细节。报告时请尽量附上受影响版本、复现步骤与影响说明。

## Scope

- 网页版 / PWA（浏览器内的本地图片处理与 Service Worker 缓存）
- Windows 桌面版（Electron 外壳、本地静态服务、另存为 IPC 与原生菜单）
- 构建脚本与发布包

图片处理完全在本地完成，项目不提供上传接口；若发现可导致本地文件越权读写、远程内容执行或发布包被篡改的问题，请优先私下报告。
