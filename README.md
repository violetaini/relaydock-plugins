# RelayDock 官方插件仓库

RelayDock 主控从 `catalog.json` 读取市场目录。插件源码位于以插件 ID 命名的目录，构建产物位于 `packages/`。WebSSH 是独立的浏览器终端插件。主控与 Agent 提供两步验证、WebSocket 转发及低权限 PTY。

## 构建 WebSSH

```sh
npm ci
npm run build
```

构建会更新目录和安装包的 SHA-256。主控在安装前校验包的摘要、版本及运行能力。新版本使用新的文件名，并纳入主控信任列表。
