# 双语翻译（Bilingual Translation）

Read foreign-language notes in Obsidian with a Simplified Chinese translation above each original passage. In Reading view, headings, paragraphs, list items and table cells keep their original text and links. The translations appear on screen while the Markdown file stays editable. Requires Obsidian Desktop 1.11.4 or later.

[跳到中文使用说明](#中文使用说明)

## Installation

In Obsidian Desktop, open **Settings → Community plugins → Browse**, search for **Bilingual Translation**, then select **Install → Enable**.

To install manually from GitHub:

1. Download `main.js`, `manifest.json` and `styles.css` from the release assets. [Download the latest release](https://github.com/Dongguzai/bilingual-reading-zh/releases/latest)
2. In the vault's plugins folder, create `bilingual-reading-zh` and place all three files directly inside it. With the default vault settings, the entry file is `.obsidian/plugins/bilingual-reading-zh/main.js`.
3. Reopen the vault and enable **Bilingual Translation** under **Settings → Community plugins**.

## Usage

1. Open the gear icon next to **Bilingual Translation**. Under **翻译范围** (translation scope), select a folder to include it and its subfolders, or choose **整个仓库** for the entire vault.
2. Under **翻译方式** (translation provider), choose **本机已登录的 Codex** to use a locally installed, signed-in Codex CLI, or **兼容 OpenAI 的 API** for a Chat Completions endpoint. For the API, enter the base URL and model ID. If the service requires a key, select it in Obsidian’s secret picker. Remote endpoints require HTTPS. A local server can use a loopback address such as `http://127.0.0.1:8080/v1`.
3. Click **测试** (test) to send the sample sentence “Please open the window.” to your provider. The settings page displays the returned translation.
4. Turn on **自动翻译** (automatic translation), click **保存设置** (save settings), then open a note in the chosen folder in **Reading view**. Try a paragraph containing “Please open the window.” The translation appears above the English. Use the command **暂停或恢复自动翻译** to pause or resume.

## Privacy and permissions

- Automatic translation starts off. When you enable it, the plugin sends eligible passages from open notes in the selected scope to your chosen service. The provider’s data policies and usage fees apply. Local Codex uses the model service associated with your CLI login. For a local API endpoint, onward network access depends on your local server.
- Codex mode uses Node.js filesystem access to locate the installed executable. It starts the CLI directly and passes passages through standard input. After listing the configured MCP servers, it disables them for the translation request. The CLI sends the result back through standard output. The plugin writes only the response schema to its temporary system folder and removes that folder after the request. API mode sends requests directly to the configured endpoint and uses Obsidian’s secret storage for the API key.
- Each vault stores up to 2,000 translated passages with their cache keys in the plugin’s `data.json`. To remove them, pause automatic translation, then click **清空缓存** (clear cache) in the plugin settings.

The custom license permits noncommercial use and prohibits redistribution and sublicensing. You can share the official release link. [License terms](./LICENSE)

## 中文使用说明

在 Obsidian 阅读外语笔记时，每段简体中文译文显示在对应原文上方。标题、正文、列表和表格都可以对照阅读，原有的链接照常可点。译文只出现在阅读视图里，Markdown 原文可继续编辑。

适用于 **Obsidian 桌面端 1.11.4 及以上**。在普通仓库中即可使用，翻译服务由使用者自己选择。

**授权范围**　仅供非商业使用，禁止再分发和再许可。欢迎分享[官方发布页](https://github.com/Dongguzai/bilingual-reading-zh/releases/latest)，让使用者自行下载。

在 Obsidian 桌面端打开 **设置 → 第三方插件 → 浏览**，搜索 **Bilingual Translation**，点击 **安装**，再点击 **启用**。

## 从 GitHub Release 安装

1. 打开 [GitHub 最新发布页](https://github.com/Dongguzai/bilingual-reading-zh/releases/latest)，可直接下载并解压安装包。也可以从 **Assets** 分别下载 `main.js`、`manifest.json` 和 `styles.css` 这三个文件。
2. 在需要使用插件的 Obsidian 仓库打开 **设置 → 第三方插件**，允许使用第三方插件，点击文件夹图标打开插件目录。新建文件夹 `bilingual-reading-zh`，把三个文件直接放进去。使用默认配置目录时，入口文件的位置是 `.obsidian/plugins/bilingual-reading-zh/main.js`。
3. 重新打开仓库，在第三方插件列表中启用 **Bilingual Translation**，点击齿轮进入「双语翻译」中文设置页。

**从「双语翻译」或「双语阅读」旧版升级**时，插件 ID 仍是 `bilingual-reading-zh`。先在 Obsidian 停用旧版，再用新版本的三个文件覆盖同名文件，保留目录里的 `data.json`，即可沿用设置和缓存。重新打开仓库并启用 **Bilingual Translation**。

如果之前装的是 **小红书工作台 · 外语对照**（`xhs-bilingual`），请先停用这款旧翻译插件，再按上面的步骤安装独立版。小红书选题工作台本身可以继续使用。

## 第一次翻译

1. 在 **翻译范围** 中选择希望阅读的文件夹，子文件夹也会生效。希望在所有笔记中使用时，可以选择 **整个仓库**。
2. 在 **翻译方式** 中选择本机 Codex 或兼容 API，按下表完成配置。点击 **测试** 会发送示例句 `Please open the window.`，成功后会显示模型返回的中文。
3. 打开 **自动翻译** 并点击 **保存设置**。在刚选的文件夹里打开一篇外语笔记，切换到 **阅读视图**。也可以新建一篇笔记，将下面两段粘贴进去试读。

   > Please open the window.
   >
   > 窓を開けてください。

需要暂停时，在命令面板中搜索 **暂停或恢复自动翻译**。遇到翻译失败，原文仍可阅读，可以在该段旁点击 **重试**。

如果仓库中已安装「小红书选题工作台」，把 **翻译范围** 设为仓库根目录下的「小红书 AI 自媒体」文件夹或整个仓库，进入 **选题雷达** 或 **爆款素材库**，也能看到卡片标题和摘录的双语对照。

## 选择翻译服务

| 翻译方式 | 配置 | 账号、网络与费用 |
| --- | --- | --- |
| 本机已登录的 Codex | 在这台电脑安装并登录兼容的官方 Codex CLI。macOS 上也会查找 Codex 和 ChatGPT 桌面应用内附的 CLI。 | 插件通过 CLI 将待译文字发送给 Codex 的模型服务，使用当前登录身份及其可用额度。个人配置中的自定义模型网关请用下面的 API 方式连接。 |
| 兼容 OpenAI 的 API | 填写提供方的 API 基础地址和支持 Chat Completions 的模型 ID。需要认证时，在 Obsidian 密钥选择器中创建或选择密钥。 | 待译文字直接发送到填写的服务地址。账号、计费和数据处理取决于该服务商。远程地址须使用 HTTPS。 |
| 已在本机运行的模型 | 同样选择 **兼容 OpenAI 的 API**，填写本机服务给出的地址、端口和模型 ID，例如 `http://127.0.0.1:8080/v1`。无需认证的服务可将密钥留空。 | 插件向本机服务发起请求，回环地址支持 HTTP。是否另行联网取决于本机服务的配置。 |

## 数据与隐私

- **发送范围**由所选文件夹和阅读视图决定。首次安装默认关闭自动翻译。开启并保存后，插件按需提交待译的可见文字；长段落会拆分，同一请求可能包含数段文字。笔记属性、一般代码块、嵌入的其他笔记和媒体文件均跳过。行内代码以占位符发送，译文返回后在本机还原。
- **译文缓存**保存在当前仓库的插件数据中，最多 2,000 段。缓存包括译文和根据原文及服务配置计算出的哈希值。再次阅读时优先使用已有译文。要移除缓存，可先暂停自动翻译并保存，再点击设置中的 **清空缓存**。分享仓库时可将插件的 `data.json` 留在自己的电脑上。
- **API 密钥**由 Obsidian 的密钥管理保存，插件设置只记录所选密钥名称。更换 API 地址后，需要重新选择密钥。
- **仓库外访问**用于 Codex 方式。插件会在本机应用目录和 PATH 中查找 CLI 可执行文件，启动 CLI 获取已配置的 MCP 服务清单，并在翻译调用中禁用这些服务。原文通过标准输入传给 CLI，译文由 CLI 通过标准输出返回。插件的系统临时目录只写入响应格式文件，调用结束后会清理。之后供重复阅读使用的译文缓存保存在当前仓库。登录由 Codex CLI 处理，插件代码不读取登录令牌。

## 构建与测试

开发时，在已安装 Node.js 22 和 npm 的环境中，从仓库根目录运行：

```sh
npm ci
npm test
```

`npm test` 运行阅读视图、翻译服务、缓存和队列的自动化测试，并将构建产物装入临时空仓库，用模拟的 Obsidian 环境和翻译服务验证流程。要检验自己的登录、网络和模型，可在 Obsidian 插件设置中点击 **测试**，再用一篇新笔记验证实际翻译。

构建结果在 `dist/bilingual-reading-zh/`。手动安装只需其中的 `main.js`、`manifest.json` 和 `styles.css`。

## 许可证

从 2.0.3 起采用[非商业使用许可](./LICENSE)。可以为自身的非商业用途安装、使用和本地修改。禁止商用、转发安装包或源码（包括修改版），也禁止把使用权授予第三方。2.0.2 已按 [MIT 许可证](https://github.com/Dongguzai/bilingual-reading-zh/blob/2.0.2/LICENSE)发布，该版本的授权继续有效。各版本的变化见[更新记录](./CHANGELOG.md)，最低 Obsidian 版本见[兼容表](./versions.json)。
