# 公众号文章目录导入助手 Chrome 扩展

这个扩展用于绕开微信公众号官方 API 的公网 IP 白名单不稳定问题：在你已经登录 `mp.weixin.qq.com` 的图文编辑页时，手动选择本地文章目录，扩展在浏览器里解析正文、封面和正文图片，生成微信安全 HTML，并尝试填入当前编辑页。

它不读取 AppSecret，不读取 `document.cookie`，不调用微信官方 API，也不会把文章或图片上传到外部服务。

## 安装

1. 打开 Chrome：`chrome://extensions/`
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择目录：

```text
/Users/tree/Documents/WX/wechat-article-importer-extension
```

## 推荐目录格式

```text
my-article/
  article.md
  cover.png
  images/
    01-flow.png
    02-card.png
```

Markdown 支持简单 frontmatter：

```markdown
---
title: 文章标题
author: 站在树上看世界
digest: 这是一句摘要
---

# 文章标题

正文第一段。

![流程图](images/01-flow.png)
```

识别规则：

- 正文文件优先级：`.md` / `.markdown` > `.html` / `.txt`
- 封面图优先匹配文件名：`cover`、`thumb`、`poster`、`封面`、`海报`
- 标题优先级：frontmatter `title` > Markdown H1 > 文件名
- 摘要优先级：frontmatter `digest` / `摘要` > 正文前 120 UTF-8 bytes

## 使用

1. 打开微信公众号后台，新建或编辑图文。
2. 点击 Chrome 右上角「公众号文章目录导入助手」。
3. 点击「选择文章目录」。
4. 检查标题、作者、摘要、封面预览和 HTML 大小。
5. 点击「填入当前编辑页」。
6. 如果微信后台改版导致正文自动填充失败，点击「复制 HTML」，再手动粘贴到正文编辑区。
7. 封面按手动流程处理：点击「下载封面」，再在微信后台封面/素材上传弹窗里手动选择这张图。

## 边界

- 正文会转成微信安全的内联样式 HTML。
- 标题、作者、摘要会优先写入普通输入框；标题等字段如果是 `contenteditable` 小编辑框，也会尝试写入。
- 正文填入会优先选择富文本编辑器，并校验 `<section>` / `<p>` / `<img>` 等结构是否保留；如果微信后台只暴露纯文本编辑框，插件会提示未自动填入正文，避免把排版降级成一整段文字。
- 封面图在插件里只做识别、预览和下载；真实微信后台封面/素材上传由用户手动完成，这是当前已验证的稳定流程。
- 正文图片会以 `data:image/*` 形式进入预览/HTML。微信后台是否自动转存取决于编辑器行为；发布前必须人工预览确认图片已经在微信后台显示并可保存。
- 这个方案依赖微信公众号后台 DOM，微信后台改版后可能需要调整选择器。

## 验证命令

```bash
cd /Users/tree/Documents/WX
node --check wechat-article-importer-extension/popup.js
node --check wechat-article-importer-extension/content.js
python3 -m json.tool wechat-article-importer-extension/manifest.json >/dev/null
```
