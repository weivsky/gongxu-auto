# gongxu-auto

面向深圳市教师教育网公需课的 Codex Skill。提供课程播放与续播、答题弹窗核对、定时检查，以及可在 Edge 后台记录事件的本地扩展。

## 安装

在 Codex 中发送：

> 使用 skill-installer 安装 GitHub 仓库 weivsky/gongxu-auto 中的 gongxu-auto 目录。

按安装器提示重新启动 Codex，然后用 `$gongxu-auto` 调用。也可以从 GitHub 下载源码 ZIP，将其中的 `gongxu-auto` 目录完整放进本机的 Codex 技能目录（通常为 `~/.codex/skills`）。

## 使用

- **课程检查**。在 Edge 打开已登录的课程页，将标签交给 Codex，然后调用技能。定时任务和浏览器操作按用户指令执行。
- **本地监听**。将 [监听器目录](gongxu-auto/tools/gongxu-listener) 作为解压扩展加载到 Edge。默认在本机记录答题、换节和播放结束，无需运行模型。
- **智能体转发**。可选用 Node.js 启动本机桥接，将事件发给已有 Codex 聊天、独立 Codex CLI 或其他智能体。安装、首次启用、权限要求和超时处理见 [桥接文档](gongxu-auto/tools/gongxu-listener/BRIDGE.md)。

Browser monitoring for Shenzhen teacher continuing education, with a local Edge extension and a configurable bridge for Codex or other agents.

