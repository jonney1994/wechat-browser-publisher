const els = {
  directoryInput: document.querySelector('#directoryInput'),
  status: document.querySelector('#status'),
  titleInput: document.querySelector('#titleInput'),
  authorInput: document.querySelector('#authorInput'),
  digestInput: document.querySelector('#digestInput'),
  coverPreview: document.querySelector('#coverPreview'),
  coverBox: document.querySelector('.coverBox'),
  articleFile: document.querySelector('#articleFile'),
  imageCount: document.querySelector('#imageCount'),
  htmlBytes: document.querySelector('#htmlBytes'),
  fillDraft: document.querySelector('#fillDraft'),
  copyHtml: document.querySelector('#copyHtml'),
  copyText: document.querySelector('#copyText'),
  downloadCover: document.querySelector('#downloadCover'),
  exportHtml: document.querySelector('#exportHtml')
};

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const ARTICLE_EXT_RE = /\.(md|markdown|html?|txt)$/i;

let currentPackage = null;

function setStatus(message, warn = false) {
  els.status.textContent = message;
  els.status.classList.toggle('warn', warn);
}

function enableActions(enabled) {
  [els.fillDraft, els.copyHtml, els.copyText, els.downloadCover, els.exportHtml].forEach((button) => {
    button.disabled = !enabled;
  });
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll('`', '&#96;');
}

function basename(path) {
  return String(path || '').split('/').pop() || path || '';
}

function normalizePath(path) {
  return decodeURIComponent(String(path || '').replaceAll('\\', '/')).replace(/^\.?\//, '');
}

function stripRoot(path) {
  const parts = normalizePath(path).split('/');
  return parts.length > 1 ? parts.slice(1).join('/') : parts[0];
}

function readFileAsText(file) {
  return file.text();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function parseFrontmatter(raw) {
  const text = raw.replace(/^\uFEFF/, '');
  if (!text.startsWith('---')) return { attrs: {}, body: text };
  const end = text.indexOf('\n---', 3);
  if (end === -1) return { attrs: {}, body: text };
  const attrs = {};
  const block = text.slice(3, end).split(/\r?\n/);
  for (const line of block) {
    const match = line.match(/^([^:#]+):\s*(.+)$/);
    if (!match) continue;
    attrs[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return { attrs, body: text.slice(end + 4).replace(/^\r?\n/, '') };
}

function inlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code style="padding:1px 4px;border-radius:4px;background:#f1f5f9;color:#334155;">$1</code>');
}

function paragraph(text) {
  return `<p style="margin:0 0 17px 0;color:#2f3d46;font-size:16px;line-height:1.92;letter-spacing:0;">${inlineMarkdown(text)}</p>`;
}

function heading(text, level) {
  if (level <= 2) {
    return [
      '<section style="margin:34px 0 15px 0;">',
      '<section style="display:inline-block;padding:5px 13px;border-radius:999px;background:#e9fbf7;color:#0f766e;font-size:15px;line-height:1.7;font-weight:700;">',
      escapeHtml(text),
      '</section></section>'
    ].join('');
  }
  return `<p style="margin:24px 0 12px 0;color:#1f2937;font-size:17px;line-height:1.8;font-weight:700;">${escapeHtml(text)}</p>`;
}

function imageBlock(src, alt, localName) {
  const safeAlt = escapeHtml(alt || localName || '');
  const localHint = localName
    ? `<p style="margin:8px 0 0 0;color:#94a3b8;font-size:12px;line-height:1.6;text-align:center;">本地图片：${escapeHtml(localName)}</p>`
    : '';
  return [
    `<section style="margin:24px 0 30px 0;text-align:center;" data-local-image="${escapeAttr(localName || '')}">`,
    `<img src="${escapeAttr(src)}" alt="${safeAlt}" style="max-width:100%;border-radius:10px;display:block;margin:0 auto;" />`,
    localHint,
    '</section>'
  ].join('');
}

function callout(text) {
  return [
    '<section style="margin:22px 0 24px 0;padding:18px 17px;border-radius:14px;background:#f8fafc;border-left:4px solid #14b8a6;">',
    `<p style="margin:0;color:#1e293b;font-size:17px;line-height:1.85;font-weight:700;">${inlineMarkdown(text)}</p>`,
    '</section>'
  ].join('');
}

function htmlToPlainText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim();
}

function resolveImage(path, imageMap) {
  const normalized = normalizePath(path).replace(/^\.?\//, '');
  return (
    imageMap.get(normalized) ||
    imageMap.get(stripRoot(normalized)) ||
    imageMap.get(basename(normalized)) ||
    null
  );
}

function extractTitleFromMarkdown(body) {
  const line = body.split(/\r?\n/).find((item) => /^#\s+/.test(item.trim()));
  return line ? line.replace(/^#\s+/, '').trim() : '';
}

function removeTitleLine(body) {
  return body
    .split(/\r?\n/)
    .filter((line, index) => !(index < 8 && /^#\s+/.test(line.trim())))
    .join('\n');
}

function digestFromText(text) {
  const normalized = text
    .replace(/!\[[^\]]*]\([^)]+\)/g, '')
    .replace(/[#>*`_\-[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return truncateUtf8Bytes(normalized, 120);
}

function truncateUtf8Bytes(value, maxBytes) {
  let out = '';
  let bytes = 0;
  for (const char of value) {
    const size = new TextEncoder().encode(char).length;
    if (bytes + size > maxBytes) break;
    out += char;
    bytes += size;
  }
  return out;
}

function parseMarkdown(body, imageMap) {
  const lines = removeTitleLine(body).split(/\r?\n/);
  const blocks = [];
  let paragraphLines = [];
  const usedImages = [];

  const flushParagraph = () => {
    const text = paragraphLines.join(' ').trim();
    if (!text) return;
    if (/^(第一，|第二，|第三，|首先|其次|最后|一句话)/.test(text)) {
      blocks.push(callout(text));
    } else {
      blocks.push(paragraph(text));
    }
    paragraphLines = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const imageMatch = line.match(/^!\[([^\]]*)]\(([^)]+)\)$/);
    if (imageMatch) {
      flushParagraph();
      const image = resolveImage(imageMatch[2], imageMap);
      if (image) {
        usedImages.push(image.name);
        blocks.push(imageBlock(image.dataUrl, imageMatch[1], image.name));
      } else {
        blocks.push(callout(`图片未找到：${imageMatch[2]}`));
      }
      continue;
    }

    const headingMatch = line.match(/^(#{2,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      blocks.push(heading(headingMatch[2], headingMatch[1].length));
      continue;
    }

    if (/^>\s+/.test(line)) {
      flushParagraph();
      blocks.push(callout(line.replace(/^>\s+/, '')));
      continue;
    }

    paragraphLines.push(line.replace(/^[-*]\s+/, ''));
  }
  flushParagraph();

  return { html: blocks.join('\n'), usedImages };
}

function parseHtmlArticle(raw) {
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  const title = doc.querySelector('h1')?.textContent?.trim() || doc.title || '';
  doc.querySelector('h1')?.remove();
  const body = doc.body.innerHTML || raw;
  const html = `<section style="max-width:100%;margin:0 auto;padding:4px 0 0 0;">${body}</section>`;
  return { title, html, digest: digestFromText(doc.body.textContent || '') };
}

async function buildPackage(files) {
  const all = Array.from(files);
  const articleFiles = all
    .filter((file) => ARTICLE_EXT_RE.test(file.name))
    .sort((a, b) => scoreArticleFile(b) - scoreArticleFile(a));
  if (!articleFiles.length) throw new Error('目录里没有找到 .md / .html / .txt 正文文件');

  const imageFiles = all.filter((file) => IMAGE_EXT_RE.test(file.name));
  const imageEntries = await Promise.all(imageFiles.map(async (file) => ({
    file,
    name: file.name,
    relativePath: stripRoot(file.webkitRelativePath || file.name),
    dataUrl: await readFileAsDataUrl(file)
  })));
  const imageMap = new Map();
  for (const image of imageEntries) {
    imageMap.set(image.relativePath, image);
    imageMap.set(basename(image.relativePath), image);
  }

  const cover = imageEntries
    .slice()
    .sort((a, b) => scoreCoverImage(b) - scoreCoverImage(a))[0] || null;

  const articleFile = articleFiles[0];
  const raw = await readFileAsText(articleFile);
  const isHtml = /\.html?$/i.test(articleFile.name);
  let title = '';
  let digest = '';
  let htmlBody = '';
  let usedImages = [];
  let attrs = {};

  if (isHtml) {
    const parsed = parseHtmlArticle(raw);
    title = parsed.title;
    digest = parsed.digest;
    htmlBody = parsed.html;
  } else {
    const parsedFrontmatter = parseFrontmatter(raw);
    attrs = parsedFrontmatter.attrs;
    title = attrs.title || attrs.标题 || extractTitleFromMarkdown(parsedFrontmatter.body) || articleFile.name.replace(ARTICLE_EXT_RE, '');
    const parsed = parseMarkdown(parsedFrontmatter.body, imageMap);
    htmlBody = `<section style="max-width:100%;margin:0 auto;padding:4px 0 0 0;">${parsed.html}</section>`;
    usedImages = parsed.usedImages;
    digest = attrs.digest || attrs.摘要 || digestFromText(parsedFrontmatter.body);
  }

  const author = attrs.author || attrs.作者 || '站在树上看世界';
  const html = htmlBody;
  return {
    articleFile: articleFile.name,
    title,
    author,
    digest,
    html,
    plainText: htmlToPlainText(html),
    cover: cover ? { name: cover.name, dataUrl: cover.dataUrl } : null,
    imageCount: usedImages.length,
    htmlBytes: new TextEncoder().encode(html).length
  };
}

function scoreArticleFile(file) {
  const name = file.name.toLowerCase();
  let score = 0;
  if (/\.md$|\.markdown$/.test(name)) score += 20;
  if (/article|正文|wechat|公众号|draft/.test(name)) score += 10;
  if (/readme/.test(name)) score -= 20;
  return score;
}

function scoreCoverImage(image) {
  const name = `${image.relativePath}/${image.name}`.toLowerCase();
  let score = 0;
  if (/cover|thumb|poster|封面|海报/.test(name)) score += 40;
  if (/share|square|body|flow|inline|正文/.test(name)) score -= 10;
  return score;
}

function renderPackage(pkg) {
  currentPackage = pkg;
  els.titleInput.value = pkg.title;
  els.authorInput.value = pkg.author;
  els.digestInput.value = pkg.digest;
  els.articleFile.textContent = pkg.articleFile;
  els.imageCount.textContent = String(pkg.imageCount);
  els.htmlBytes.textContent = String(pkg.htmlBytes);

  if (pkg.cover) {
    els.coverPreview.src = pkg.cover.dataUrl;
    els.coverBox.classList.add('hasImage');
  } else {
    els.coverPreview.removeAttribute('src');
    els.coverBox.classList.remove('hasImage');
  }

  enableActions(true);
  const coverText = pkg.cover ? `，封面：${pkg.cover.name}` : '，未识别到封面';
  setStatus(`已导入 ${pkg.articleFile}${coverText}。`);
}

function packageWithEdits() {
  if (!currentPackage) return null;
  return {
    ...currentPackage,
    title: els.titleInput.value.trim() || currentPackage.title,
    author: els.authorInput.value.trim() || currentPackage.author,
    digest: els.digestInput.value.trim() || currentPackage.digest
  };
}

async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('没有找到当前标签页');
  if (!tab.url?.startsWith('https://mp.weixin.qq.com/')) {
    throw new Error('请先打开微信公众号后台的图文编辑页面');
  }
  return tab;
}

async function fillDraft() {
  const pkg = packageWithEdits();
  if (!pkg) return;
  const tab = await currentTab();
  const payload = {
    type: 'WECHAT_ARTICLE_IMPORTER_FILL',
    article: {
      title: pkg.title,
      author: pkg.author,
      digest: pkg.digest,
      html: pkg.html,
      cover: pkg.cover
    }
  };

  try {
    const response = await chrome.tabs.sendMessage(tab.id, payload);
    if (!response?.ok) throw new Error(response?.error || '页面脚本没有返回数据');
    setStatus(response.message, Boolean(response.warning));
  } catch (error) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    const response = await chrome.tabs.sendMessage(tab.id, payload);
    if (!response?.ok) throw new Error(response?.error || error.message);
    setStatus(response.message, Boolean(response.warning));
  }
}

async function copyHtml() {
  const pkg = packageWithEdits();
  if (!pkg) return;
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([pkg.html], { type: 'text/html' }),
      'text/plain': new Blob([pkg.plainText], { type: 'text/plain' })
    })
  ]);
  setStatus('HTML 已复制。若一键填入失败，可在公众号编辑器正文区直接粘贴。');
}

async function copyText() {
  const pkg = packageWithEdits();
  if (!pkg) return;
  await navigator.clipboard.writeText(pkg.plainText);
  setStatus('纯文本已复制。');
}

function downloadCover() {
  const pkg = packageWithEdits();
  if (!pkg?.cover?.dataUrl) {
    setStatus('当前目录没有识别到封面图。', true);
    return;
  }
  const link = document.createElement('a');
  link.href = pkg.cover.dataUrl;
  link.download = pkg.cover.name || 'cover.png';
  link.click();
  setStatus('封面已下载。若微信后台封面不能自动填入，请在素材/封面上传弹窗里手动选择这张图。');
}

function exportHtml() {
  const pkg = packageWithEdits();
  if (!pkg) return;
  const doc = `<!doctype html><meta charset="utf-8"><title>${escapeHtml(pkg.title)}</title>${pkg.html}`;
  const url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${pkg.title || 'wechat-article'}.html`.replace(/[\\/:*?"<>|]/g, '_');
  link.click();
  URL.revokeObjectURL(url);
  setStatus('HTML 预览文件已导出。');
}

async function guarded(action) {
  try {
    await action();
  } catch (error) {
    setStatus(error?.message || String(error), true);
  }
}

els.directoryInput.addEventListener('change', () => guarded(async () => {
  enableActions(false);
  setStatus('正在读取目录...');
  const pkg = await buildPackage(els.directoryInput.files);
  renderPackage(pkg);
}));

els.fillDraft.addEventListener('click', () => guarded(fillDraft));
els.copyHtml.addEventListener('click', () => guarded(copyHtml));
els.copyText.addEventListener('click', () => guarded(copyText));
els.downloadCover.addEventListener('click', downloadCover);
els.exportHtml.addEventListener('click', exportHtml);
