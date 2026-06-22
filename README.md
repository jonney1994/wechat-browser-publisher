# WeChat Browser Publisher

微信公众号文章目录导入助手：用 Chrome 扩展在已登录的微信公众号后台页面里选择本地文章目录，解析 `article.md`、封面和正文图片，生成微信安全 HTML，并辅助填入图文编辑页。

这个仓库同时包含 Codex 项目级 Skill，用于让 Codex 在生成、打包和发布公众号文章时按同一套目录格式和验证流程执行。

## What Is Included

```text
wechat-browser-publisher/
  wechat-article-importer-extension/
    manifest.json
    popup.html
    popup.css
    popup.js
    content.js
    README.md
  .codex/
    skills/
      wechat-browser-publisher/
        SKILL.md
        agents/openai.yaml
```

## Install The Chrome Extension

1. Open Chrome and visit `chrome://extensions/`.
2. Enable Developer Mode.
3. Click `加载已解压的扩展程序`.
4. Select:

```text
wechat-article-importer-extension
```

The extension only works on `https://mp.weixin.qq.com/*` pages.

## Article Package Format

Create one local directory per article:

```text
my-article/
  article.md
  cover.png
  images/
    01-inline.png
    02-inline.png
```

Recommended `article.md`:

```markdown
---
title: "文章标题"
author: "站在树上看世界"
digest: "120 UTF-8 bytes 内的摘要"
---

# 文章标题

正文第一段。

![图片说明](images/01-inline.png)
```

Rules:

- Body file priority: `.md` / `.markdown`, then `.html` / `.txt`.
- Cover names should include `cover`, `thumb`, `poster`, `封面`, or `海报`.
- Inline images should use relative Markdown paths.
- Keep the digest within 120 UTF-8 bytes.

## Browser Publishing Workflow

1. Open the WeChat Official Account backend and create or edit an article draft.
2. Click the Chrome extension icon.
3. Choose the local article directory.
4. Check title, author, digest, cover preview, image count, and HTML size.
5. Click `填入当前编辑页`.
6. If auto-fill fails because WeChat changed the editor DOM, click `复制 HTML` and paste manually.
7. For the cover, use `下载封面`, then upload the downloaded image manually in the WeChat cover/material dialog.
8. Preview in the WeChat backend before publishing.

## Codex Skill Usage

The Codex skill is stored at:

```text
.codex/skills/wechat-browser-publisher
```

Use it when asking Codex to create, package, validate, or import a WeChat Official Account article through this browser-plugin workflow.

Typical prompt:

```text
Use $wechat-browser-publisher to create a WeChat article package with article.md, cover.png, images/*, validate the package, and import it through the browser plugin.
```

## Validation

From the repository root:

```bash
node --check wechat-article-importer-extension/popup.js
node --check wechat-article-importer-extension/content.js
python3 -m json.tool wechat-article-importer-extension/manifest.json >/dev/null
python3 /Users/tree/.codex/skills/.system/skill-creator/scripts/quick_validate.py .codex/skills/wechat-browser-publisher
```

If the local Python environment lacks `PyYAML`, install it into a temporary target and set `PYTHONPATH` for the validation command instead of modifying the project.

## Security Boundaries

- The extension does not read `document.cookie`.
- The extension does not store or require AppSecret, access token, or private credentials.
- The extension does not call the WeChat Official Account API.
- Do not commit WeChat credentials, cookies, tokens, private keys, generated access tokens, or article drafts containing private data.

## Known Boundaries

- The extension depends on the WeChat editor DOM and may need selector updates after backend UI changes.
- Cover auto-import is not considered stable; the supported path is `下载封面` followed by manual upload in the WeChat backend.
- Inline images are inserted as `data:image/*` HTML. Always preview and save the draft in the WeChat backend to confirm images render correctly.
