import { h } from './shared-ui.js';

let shareController = null;

function wrapCanvasText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = '';
  for (const ch of String(text || '')) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && String(text || '').length > lines.join('').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return lines;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('load failed'));
    img.src = src;
  });
}

async function generateShareCardDataUrl(item) {
  const canvas = document.createElement('canvas');
  canvas.width = 750;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#fbfaf8';
  ctx.fillRect(0, 0, 750, 1000);

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#e5e0d8';
  ctx.lineWidth = 2;
  ctx.fillRect(36, 36, 678, 928);
  ctx.strokeRect(36, 36, 678, 928);

  let y = 76;
  ctx.fillStyle = '#215b44';
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`觅解 AI · 社区精选 · ${item.topicName || '经验分享'}`, 64, y);
  y += 32;

  const cover = item.images?.[0];
  if (cover?.url) {
    try {
      const img = await loadImage(cover.url);
      const boxW = 622;
      const boxH = 340;
      const scale = Math.min(boxW / img.width, boxH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.fillStyle = '#f3f1ec';
      ctx.fillRect(64, y, boxW, boxH);
      ctx.drawImage(img, 64 + (boxW - drawW) / 2, y + (boxH - drawH) / 2, drawW, drawH);
      y += boxH + 36;
    } catch {
      y += 12;
    }
  } else {
    y += 16;
  }

  ctx.fillStyle = '#1f2328';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  for (const line of wrapCanvasText(ctx, item.title || '', 622, 3)) {
    ctx.fillText(line, 64, y);
    y += 46;
  }
  y += 12;

  ctx.fillStyle = '#4b5563';
  ctx.font = '24px system-ui, -apple-system, sans-serif';
  const snippet = String(item.body || item.excerpt || '').replace(/\s+/g, ' ').trim();
  for (const line of wrapCanvasText(ctx, snippet, 622, cover?.url ? 5 : 11)) {
    ctx.fillText(line, 64, y);
    y += 36;
  }

  const tags = (item.tags || []).slice(0, 4).map((t) => `#${t}`).join('  ');
  if (tags) {
    ctx.fillStyle = '#215b44';
    ctx.font = '22px system-ui, -apple-system, sans-serif';
    ctx.fillText(tags, 64, 854);
  }

  ctx.strokeStyle = '#ece7df';
  ctx.beginPath();
  ctx.moveTo(64, 886);
  ctx.lineTo(686, 886);
  ctx.stroke();

  ctx.fillStyle = '#6b7280';
  ctx.font = '21px system-ui, -apple-system, sans-serif';
  ctx.fillText(`作者：${item.author?.name || '社区用户'}`, 64, 922);
  ctx.fillText(`赞 ${item.likeCount || 0} · 藏 ${item.bookmarkCount || 0}`, 520, 922);
  ctx.fillStyle = '#9ca3af';
  ctx.font = '18px system-ui, -apple-system, sans-serif';
  ctx.fillText('mijie.work', 64, 950);

  return canvas.toDataURL('image/png');
}

export function formatShareText(item, url) {
  const tags = (item.tags || []).map((t) => `#${t}`).join(' ');
  const excerpt = String(item.body || item.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `【${item.title}】\n${excerpt}${excerpt.length >= 120 ? '…' : ''}\n${tags ? `${tags}\n` : ''}原文链接：${url}`;
}

export function openCommunityShareDialog(item, { c, url }) {
  if (!c?.showDialog) return;
  shareController?.abort();
  shareController = new AbortController();
  const { signal } = shareController;

  const shareText = formatShareText(item, url);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  c.showDialog('分享笔记', `<div class="community-share-box">
    <p class="portal-muted">选择分享方式，可复制链接、生成分享文案或导出分享图卡。</p>
    <div class="community-share-actions">
      <button type="button" class="secondary-button" data-share-action="copy-link">复制链接</button>
      <button type="button" class="secondary-button" data-share-action="copy-text">复制分享文案</button>
      <button type="button" class="primary-button" data-share-action="save-card">下载分享图卡 (PNG)</button>
      ${canNativeShare ? '<button type="button" class="text-button" data-share-action="native">系统分享</button>' : ''}
    </div>
    <label class="community-share-preview-label">分享文案预览
      <textarea class="community-share-preview" rows="4" readonly>${h(shareText)}</textarea>
    </label>
    <p class="community-feedback portal-muted" data-share-status aria-live="polite"></p>
  </div>`);

  const dialog = document.querySelector('dialog[open]');
  const status = dialog?.querySelector('[data-share-status]');
  const setStatus = (msg) => { if (status) status.textContent = msg; };

  dialog?.addEventListener('close', () => {
    shareController?.abort();
  }, { signal, once: true });

  dialog?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-share-action]');
    if (!btn) return;
    const action = btn.dataset.shareAction;
    if (action === 'copy-link') {
      try {
        await navigator.clipboard.writeText(url);
        setStatus('链接已复制到剪贴板');
      } catch {
        setStatus('当前环境不支持自动复制，请手动复制上方链接');
      }
    } else if (action === 'copy-text') {
      try {
        await navigator.clipboard.writeText(shareText);
        setStatus('分享文案已复制');
      } catch {
        setStatus('请全选上方文本框手动复制');
      }
    } else if (action === 'native' && canNativeShare) {
      try {
        await navigator.share({ title: item.title, text: shareText, url });
        setStatus('已唤起系统分享');
      } catch {
        setStatus('分享已取消');
      }
    } else if (action === 'save-card') {
      btn.disabled = true;
      setStatus('正在生成图卡…');
      try {
        const dataUrl = await generateShareCardDataUrl(item);
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `mijie-note-${String(item.id || 'share').slice(0, 12)}.png`;
        document.body.append(a);
        a.click();
        a.remove();
        setStatus('分享图卡已下载');
      } catch {
        setStatus('图卡生成失败，请稍后重试');
      } finally {
        btn.disabled = false;
      }
    }
  }, { signal });
}
