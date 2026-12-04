# RelayDock 官方插件仓库

RelayDock 主控从 `catalog.json` 读取市场目录。插件源码位于以插件 ID 命名的目录，构建产物位于 `packages/`。WebSSH 是创始管理员使用的浏览器终端插件。Agent 提供宿主机终端，主控负责校验权限和转发 WebSocket。

在终端选中文字后右键可复制。没有选中文字时右键可粘贴，浏览器可能会要求允许读取剪贴板。

## 构建 WebSSH

```sh
npm ci
npm run build
```

构建会更新目录和安装包的 SHA-256。主控在安装前校验包的摘要、版本及运行能力。新版本使用新的文件名，并纳入主控信任列表。
