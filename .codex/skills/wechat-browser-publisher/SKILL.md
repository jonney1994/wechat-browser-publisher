---
name: wechat-browser-publisher
description: Use when creating, packaging, publishing, or importing a WeChat Official Account article from a local directory through the Chrome browser importer plugin, especially when the user asks for publisher/plugin/page-based publishing, article.md plus cover/inline images, imagegen-generated article images, or a workflow that avoids AppSecret/access_token and unstable API IP whitelist issues.
---

# WeChat Browser Publisher

Use the local Chrome extension `wechat-article-importer-extension/` as the fallback publishing path when the official WeChat draft API is inconvenient or blocked by IP whitelist changes.

## Decision

1. If the user explicitly asks to publish via API draft box and API credentials/IP whitelist are expected to work, use the existing API/YouMind publishing workflow.
2. If the user mentions unstable IP, IP whitelist, browser plugin, page script, manual backend publishing, or "选目录导入", use this browser plugin workflow.
3. If the article has not been written yet, first use the appropriate writing skill to create the article, cover, and inline images, then return to this workflow for publishing.

Do not put AppSecret, access token, cookies, or generated private credentials into Skill files, memory, Git, or front-end code.

## Required Artifact Shape

Prepare one local directory per article:

```text
article-folder/
  article.md
  cover.png
  images/
    01-inline.png
    02-inline.png
```

This structure is mandatory unless the user explicitly asks for a fallback format. Do not replace it with `article.html`, `source.txt`, loose image files, or generated preview files inside the article directory.

Markdown may include frontmatter:

```markdown
---
title: 文章标题
author: 站在树上看世界
digest: 这是一句摘要
---

# 文章标题

正文段落。

![图片说明](images/01-inline.png)
```

Rules:

- Prefer `.md` / `.markdown` for the body. `.html` and `.txt` are fallback formats.
- Name the cover with `cover`, `thumb`, `poster`, `封面`, or `海报`.
- Use relative paths for inline Markdown images when possible.
- Keep the digest within 120 UTF-8 bytes; the plugin also truncates auto-generated digests to this limit.
- Keep generated article HTML and images in the same article directory so the directory picker can read them together.
- Keep exported preview HTML, screenshots, and validation artifacts outside the article directory, preferably under `/tmp`, so the plugin does not accidentally pick the wrong body or cover.

## Article Package Rules

When generating a new article package, write `article.md` with frontmatter, one H1, blank lines between paragraphs, `##` section headings, and relative Markdown image references. Avoid long unbroken paragraphs. Do not collapse the article into one paragraph or one plaintext block.

Use this minimum shape:

```markdown
---
title: "文章标题"
author: "站在树上看世界"
digest: "120 UTF-8 bytes 内的摘要"
---

# 文章标题

第一段正文。

## 第一件事：小标题

正文段落。

![正文图说明](images/01-inline.png)
```

If the user gives exact wording, preserve it exactly in headings and body. For example, if the user revises wording from “让关注我的人可以留言交流” to “与关注我的人留言交流”, use the revised phrase everywhere.

## WeChat Article Quality Rules

When creating or polishing a WeChat Official Account article, especially for an AI tools or tech-news account under 1,000 followers, optimize for share-worthiness before packaging. Treat absolute read count as secondary; opening rate, share rate, completion rate, and comments are better early-stage signals.

Content pillars:

- Prefer a stable mix: about 60% tutorials/tool reviews, 30% opinion/insight, and 10% timely news response.
- For tutorials and tool reviews, make the value concrete: real screenshots, scored experience, use cases, copied prompts/templates, before/after results, or a workflow readers can use immediately.
- Avoid writing tool introductions like product manuals. Explain what the author actually used the tool to accomplish and when it is worth using.
- Narrow broad topics. For example, prefer “设计师必备的 3 个 AI 插件” over generic “AI 工具推荐”.

Title rules:

- Draft at least 5 title candidates before choosing one.
- Keep titles within 28 Chinese characters when possible so they survive WeChat Moments forwarding.
- Prefer a hook: number plus suspense, comparison/conflict, direct pain point, result proof, contrarian angle, or clear tutorial promise.
- Avoid flat descriptive titles such as “AI工具推荐” unless the user explicitly requires them.

Structure rules:

- Do not open with “大家好，今天我们来聊聊...”. Start with a scene, pain point, conflict, surprising result, or concrete discovery.
- Match structure to article type:
  - Tutorial: use SCQA, from scene to complication to question to answer.
  - Tool review: use PREP, from verdict to reasons to examples to final fit.
  - Opinion: put the core claim first, then layer arguments and cases.
- Keep one clear takeaway per section. If the article becomes a list, add comparison, selection criteria, or personal judgment.

Mobile reading rules:

- Keep paragraphs short; split any paragraph that would become a phone-screen text wall.
- Put at least one visual element every screen or major section when the article is long: screenshot, comparison table, diagram, divider, or inline image.
- Bold only the information a skimming reader must retain.
- Use 14-15px body text and about 1.75 line-height when generating HTML/CSS for mobile WeChat reading.
- Make the cover image legible at small size with strong contrast and a clear title or visual result.
- Write the digest/forwarding summary as a curiosity hook, not just a duplicated title.

Interaction and distribution notes:

- End with one low-friction open question, such as “你用过最好用的 AI 工具是什么？”.
- For tutorials, include a natural like/save prompt only after value has been delivered.
- If the article includes downloadable prompts/templates/resources, mention the exact keyword reply flow.
- After publishing, prepare a separate WeChat Moments forwarding caption with personal evaluation or effort proof instead of copying the title.
- For multi-platform reuse, publish partial or adapted versions elsewhere and point readers back to the Official Account for the full version or resource pack.

## Image Rules

When the user asks for images with text produced by imagegen, the text must be generated by the image model itself. Do not create or repair the image by drawing text locally with PIL, canvas, SVG, HTML/CSS screenshots, or any other post-processing text overlay.

For project-bound generated images:

1. Use the built-in `image_gen` tool for the cover and each inline image.
2. Save the actual generated bitmap into the article directory: `cover.png` at the root, inline images under `images/`.
3. If the built-in image result is only present in the session as base64, decode that original `image_generation_call.result` into the target PNG. This is acceptable because it preserves the model-generated image; adding local text is not.
4. Verify every referenced image with `file`, dimensions such as `sips -g pixelWidth -g pixelHeight`, and a visual check before referencing it in `article.md`.
5. Insert Markdown image references only after the corresponding files exist.

Cover images are normally not referenced in the Markdown body. Let the plugin detect root-level `cover.png`; use body references only for inline images.

## Hard Failure Modes To Avoid

- Do not deliver a package where the plugin reports `未识别到封面` if a cover was requested.
- Do not deliver a package where `imageCount` is `0` if an inline image was requested.
- Do not put only generated images in temporary/session paths; workspace article packages must contain the final image files.
- Do not use local text overlays when the user explicitly asks imagegen to generate text inside the image.
- Do not validate only the popup preview. Also validate that page filling preserves rich HTML instead of degrading the article into one continuous plaintext block.

## Browser Plugin Workflow

1. Confirm the extension directory exists:

```text
/Users/tree/Documents/WX/wechat-article-importer-extension
```

2. If the user has not installed it, tell them to load it in Chrome:

```text
chrome://extensions/
```

Then enable developer mode, choose "加载已解压的扩展程序", and select:

```text
/Users/tree/Documents/WX/wechat-article-importer-extension
```

3. Ask the user to open WeChat Official Account backend in Chrome and create or edit a draft article page.
4. In the extension popup, choose the local article directory.
5. Check the detected title, author, digest, cover preview, image count, and HTML size.
6. Click "填入当前编辑页".
7. If auto-fill fails because WeChat changed its DOM, use "复制 HTML" and paste into the body editor manually.
8. Handle the cover manually: use "下载封面" in the popup and upload that file in the WeChat cover/material dialog.
9. Before publishing, the user must preview the draft in WeChat backend and confirm:
   - title and digest are correct,
   - cover is uploaded and cropped correctly,
   - inline images render after saving,
   - mobile preview has no text overlap, low contrast, or broken images,
   - old duplicate drafts are not accidentally selected.

## Validation Checklist

Before saying the workflow is ready, run:

```bash
cd /Users/tree/Documents/WX
node --check wechat-article-importer-extension/popup.js
node --check wechat-article-importer-extension/content.js
python3 -m json.tool wechat-article-importer-extension/manifest.json >/dev/null
```

For a real article directory, validate at least once with the plugin or with browser automation that:

- the directory picker recognizes the article file,
- cover preview appears,
- actions become enabled,
- digest byte length is at most 120 UTF-8 bytes.
- the detected article file is `article.md`,
- the detected cover is `cover.png` when a cover exists,
- `imageCount` matches the number of Markdown inline image references.
- the article has passed the WeChat article quality rules above: hooked title, strong opening, mobile-readable paragraphing, useful visual rhythm, intentional digest, and a closing interaction prompt when appropriate.

For page filling, a simulated editor test is acceptable for code validation, but it does not replace a real WeChat backend preview. The simulated test must include both a large `contenteditable="plaintext-only"` candidate and a rich `contenteditable="true"` editor; success means the plugin fills the rich editor and preserves `<section>`, `<p>`, and `<img>` structure. If a real WeChat screenshot shows images inserted but the text collapsed into one long paragraph, suspect a plaintext editor target or failed rich HTML insertion first.

## Known Boundaries

- The extension does not call WeChat official APIs and does not bypass platform permissions.
- The extension does not read `document.cookie`, AppSecret, access token, or WeChat developer Token.
- Title/author/digest auto-fill supports normal inputs and small `contenteditable` fields, but real WeChat editor DOM changes may still require selector updates.
- Cover auto-import is not a success requirement. The verified stable flow is to use the popup "下载封面" button and upload the cover manually in WeChat backend.
- Inline images are inserted as `data:image/*` HTML. WeChat may or may not auto-transfer them into its own media storage; always verify after saving the draft.
- If text formatting collapses in the real WeChat editor while the popup preview looks correct, reload the latest extension version in `chrome://extensions/`, clear the broken draft body, and fill again. Do not keep editing a draft that already contains the collapsed plaintext body.
- The workflow depends on `mp.weixin.qq.com` editor DOM. If WeChat changes the editor structure, update `wechat-article-importer-extension/content.js` selectors and rerun validation.

## Output When Done

Report:

- the article directory used,
- the final artifact tree, including `article.md`, `cover.png`, and `images/*`,
- whether plugin static validation passed,
- whether popup directory recognition passed, including article file, cover file, image count, title, and digest bytes,
- whether real or simulated browser fill validation passed and rich HTML structure was preserved,
- what still needs manual WeChat backend preview,
- any images or cover items that require manual upload.
