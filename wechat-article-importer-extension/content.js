(() => {
  const MESSAGE_TYPE = 'WECHAT_ARTICLE_IMPORTER_FILL';

  function textOf(node) {
    return (node?.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function visibleEnough(node) {
    if (!isHTMLElement(node)) return false;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 20 && rect.height > 12 && style.visibility !== 'hidden' && style.display !== 'none';
  }

  function isHTMLElement(node) {
    const view = node?.ownerDocument?.defaultView || window;
    return Boolean(node && node instanceof view.HTMLElement);
  }

  function editableMode(node) {
    const attr = String(node?.getAttribute?.('contenteditable') || '').toLowerCase();
    return attr === 'plaintext-only' ? 'plain' : 'rich';
  }

  function dispatchInput(node) {
    node.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: node.value || node.textContent || '' }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setNativeValue(node, value) {
    const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    descriptor?.set?.call(node, value);
    dispatchInput(node);
  }

  function labelsNear(node) {
    const chunks = [];
    chunks.push(node.placeholder || '', node.name || '', node.id || '', node.getAttribute('aria-label') || '');

    if (node.id) {
      document.querySelectorAll(`label[for="${CSS.escape(node.id)}"]`).forEach((label) => chunks.push(textOf(label)));
    }

    const wrappingLabel = node.closest('label');
    if (wrappingLabel) {
      chunks.push(textOf(wrappingLabel).replace(textOf(node), '').slice(0, 80));
    }

    let current = node.parentElement;
    for (let depth = 0; current && depth < 3; depth += 1, current = current.parentElement) {
      if (current === document.body) break;
      const directText = Array.from(current.childNodes)
        .filter((child) => child.nodeType === Node.TEXT_NODE)
        .map((child) => child.textContent)
        .join(' ');
      chunks.push(directText.slice(0, 80), current.getAttribute('aria-label') || '', current.className || '', current.id || '');
    }

    return chunks.join(' ');
  }

  function inputCandidates() {
    return Array.from(document.querySelectorAll('input, textarea')).filter((node) => {
      if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) return false;
      if (node.type && /hidden|file|checkbox|radio|submit|button/i.test(node.type)) return false;
      return visibleEnough(node);
    });
  }

  function editableCandidates() {
    return Array.from(document.querySelectorAll('[contenteditable="true"], [contenteditable="plaintext-only"]'))
      .filter((node) => isHTMLElement(node) && visibleEnough(node))
      .map((node) => ({ node, label: labelsNear(node), rect: node.getBoundingClientRect() }));
  }

  function setEditableText(node, value) {
    node.focus();
    try {
      const doc = node.ownerDocument;
      const selection = doc.getSelection();
      const range = doc.createRange();
      range.selectNodeContents(node);
      selection.removeAllRanges();
      selection.addRange(range);
      const ok = doc.execCommand('insertText', false, value);
      if (ok) {
        dispatchInput(node);
        return true;
      }
    } catch {
      // Fall back below.
    }
    node.textContent = value;
    dispatchInput(node);
    return true;
  }

  function fillField(patterns, value, usedNodes) {
    if (!value) return false;
    const inputMatches = inputCandidates()
      .filter((node) => !usedNodes.has(node))
      .map((node) => ({ node, label: labelsNear(node) }))
      .filter((item) => patterns.some((pattern) => pattern.test(item.label)));
    const inputTarget = inputMatches.sort((a, b) => scoreField(b.label, patterns) - scoreField(a.label, patterns))[0]?.node;
    if (inputTarget) {
      inputTarget.focus();
      setNativeValue(inputTarget, value);
      usedNodes.add(inputTarget);
      return true;
    }

    const editableMatches = editableCandidates()
      .filter((item) => !usedNodes.has(item.node))
      .filter((item) => item.rect.height <= 180)
      .filter((item) => patterns.some((pattern) => pattern.test(item.label)));
    const editableTarget = editableMatches.sort((a, b) => scoreField(b.label, patterns) - scoreField(a.label, patterns))[0]?.node;
    if (!editableTarget) return false;
    setEditableText(editableTarget, value);
    usedNodes.add(editableTarget);
    return true;
  }

  function scoreField(label, patterns) {
    return patterns.reduce((score, pattern) => score + (pattern.test(label) ? 1 : 0), 0);
  }

  function findEditableInDocument(doc, usedNodes = new WeakSet()) {
    const editables = Array.from(doc.querySelectorAll('[contenteditable="true"], [contenteditable="plaintext-only"]'))
      .filter((node) => visibleEnough(node))
      .filter((node) => !usedNodes.has(node))
      .map((node) => ({
        node,
        rect: node.getBoundingClientRect(),
        label: labelsNear(node),
        mode: editableMode(node)
      }))
      .filter((item) => item.rect.width > 320 && item.rect.height > 160);

    return editables
      .filter((item) => !/标题|作者|摘要|封面|备注/.test(item.label))
      .sort((a, b) => {
        if (a.mode !== b.mode) return a.mode === 'rich' ? -1 : 1;
        return b.rect.height * b.rect.width - a.rect.height * a.rect.width;
      })[0]?.node || null;
  }

  function findIframeEditor(usedNodes = new WeakSet()) {
    for (const iframe of Array.from(document.querySelectorAll('iframe'))) {
      try {
        const doc = iframe.contentDocument;
        if (!doc) continue;
        const body = doc.body;
        if (body?.isContentEditable && !usedNodes.has(body)) return body;
        const editable = findEditableInDocument(doc, usedNodes);
        if (editable) return editable;
      } catch {
        // Cross-origin iframe. Ignore it.
      }
    }
    return null;
  }

  function findEditor(usedNodes = new WeakSet()) {
    return findEditableInDocument(document, usedNodes) || findIframeEditor(usedNodes);
  }

  function fillEditor(html, usedNodes) {
    const editor = findEditor(usedNodes);
    if (!editor) return false;
    if (editableMode(editor) === 'plain') return false;
    editor.focus();
    if (pasteRichHtml(editor, html)) return true;
    try {
      const doc = editor.ownerDocument;
      const selection = doc.getSelection();
      const range = doc.createRange();
      range.selectNodeContents(editor);
      selection.removeAllRanges();
      selection.addRange(range);
      const ok = doc.execCommand('insertHTML', false, html);
      if (ok && editorKeepsRichHtml(editor)) {
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertHTML', data: null }));
        editor.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    } catch {
      // Fall back to direct HTML replacement below.
    }
    editor.innerHTML = html;
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertHTML', data: null }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return editorKeepsRichHtml(editor);
  }

  function pasteRichHtml(editor, html) {
    try {
      const doc = editor.ownerDocument;
      const selection = doc.getSelection();
      const range = doc.createRange();
      range.selectNodeContents(editor);
      selection.removeAllRanges();
      selection.addRange(range);
      doc.execCommand('delete', false);

      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/html', html);
      dataTransfer.setData('text/plain', htmlToPlainText(html));
      editor.dispatchEvent(new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dataTransfer
      }));
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: null }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));
      return editorKeepsRichHtml(editor);
    } catch {
      return false;
    }
  }

  function htmlToPlainText(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim();
  }

  function editorKeepsRichHtml(editor) {
    const html = editor.innerHTML || '';
    return /<(section|p|img|strong|br)\b/i.test(html) && !/^<br\s*\/?>$/i.test(html.trim());
  }

  function dataUrlToFile(dataUrl, name) {
    const match = String(dataUrl || '').match(/^data:([^;,]+)(;base64)?,(.*)$/);
    if (!match) return null;
    const mime = match[1] || 'image/png';
    const raw = match[2] ? atob(match[3]) : decodeURIComponent(match[3]);
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
    return new File([bytes], name || 'cover.png', { type: mime });
  }

  function inputLooksLikeCover(input) {
    const accept = input.getAttribute('accept') || '';
    if (accept && !/image|\.(png|jpe?g|webp)/i.test(accept)) return false;
    const label = labelsNear(input);
    return /封面|题图|图片|上传|cover|image/i.test(label);
  }

  function tryAttachCover(cover) {
    if (!cover?.dataUrl) return { ok: false, reason: '未提供封面图' };
    const file = dataUrlToFile(cover.dataUrl, cover.name);
    if (!file) return { ok: false, reason: '封面 data URL 无法解析' };

    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]')).filter((input) => {
      const accept = input.getAttribute('accept') || '';
      return !accept || /image|\.(png|jpe?g|webp|gif)/i.test(accept);
    });
    const inputs = fileInputs.filter(inputLooksLikeCover);
    if (!inputs.length && fileInputs.length === 1) inputs.push(fileInputs[0]);
    for (const input of inputs) {
      try {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        input.files = dataTransfer.files;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, reason: '已尝试写入图片上传控件' };
      } catch {
        // Continue trying other file inputs.
      }
    }
    return { ok: false, reason: '当前页面没有找到可写入的封面上传控件；请用插件里的“下载封面”后在微信后台手动上传' };
  }

  async function fillArticle(article) {
    const usedNodes = new WeakSet();
    const filled = {
      title: fillField([/标题/, /题目/, /title/i], article.title, usedNodes),
      author: fillField([/作者/, /author/i], article.author, usedNodes),
      digest: fillField([/摘要/, /简介/, /digest|summary/i], article.digest, usedNodes),
      editor: fillEditor(article.html, usedNodes)
    };
    const coverResult = tryAttachCover(article.cover);
    const missing = Object.entries(filled)
      .filter(([, ok]) => !ok)
      .map(([key]) => key);

    const hasLocalImages = /data:image\//i.test(article.html);
    const warnings = [];
    if (missing.length) warnings.push(`未自动填入：${missing.join(', ')}`);
    if (!coverResult.ok) warnings.push(coverResult.reason);
    if (hasLocalImages) warnings.push('正文含本地 data 图片，发布前请在微信后台确认图片已上传成功');

    return {
      ok: true,
      warning: warnings.length > 0,
      message: warnings.length
        ? `已尽力填入正文。${warnings.join('；')}。`
        : '标题、作者、摘要、正文和封面已尝试填入当前编辑页。'
    };
  }

  if (!window.__WECHAT_ARTICLE_IMPORTER_BOUND__) {
    window.__WECHAT_ARTICLE_IMPORTER_BOUND__ = true;
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message?.type !== MESSAGE_TYPE) return false;
      fillArticle(message.article)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
      return true;
    });
  }
})();
