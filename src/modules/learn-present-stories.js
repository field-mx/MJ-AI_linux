import { h, link } from './shared-ui.js';
import { request } from './api-client.js';

export function selectedArticle() {
  return null;
}

export function renderPresentStories(data = null) {
  const breaking = data?.breakingEvents || [];
  const stories = data?.stories || [];

  const breakingHtml = breaking.length
    ? `<div class="present-breaking-bar" aria-label="今日 AI 大事件">
        <span class="present-breaking-label">今日 AI 大事件</span>
        <div class="present-breaking-items">
          ${breaking.map((e) => `<a data-route class="present-breaking-item" href="?view=learn&amp;section=past&amp;event=${encodeURIComponent(e.id)}"><span class="major-event-grade ${e.grade === 'S' ? 'is-s' : 'is-a'}">${h(e.grade)}</span><span>${h(e.title)}</span></a>`).join('')}
        </div>
      </div>`
    : '';

  const cardsHtml = stories.length
    ? stories.map((item) => {
        const cover = item.cover?.src
          ? `<img src="${h(item.cover.src)}" alt="${h(item.cover.alt || item.title)}" width="${Number(item.cover.width) || 800}" height="${Number(item.cover.height) || 600}" loading="lazy" decoding="async">`
          : '';
        const hrefStr = item.kind === 'event'
          ? `?view=learn&section=past&event=${encodeURIComponent(item.id)}`
          : `?view=article&id=${encodeURIComponent(item.id)}&returnTo=learn-present`;
        return `<section class="learn-story" data-learn-story="${h(item.channelId)}">
          <p class="learn-story-topic">${h(item.channelName)}</p>
          <article>
            ${cover ? `<a class="learn-story-cover" data-route href="${h(hrefStr)}" aria-label="阅读：${h(item.title)}">${cover}</a>` : ''}
            <h2>${link(item.title, item.target)}</h2>
            <p>${h(item.summary)}</p>
            <footer><span>${h(item.sourceName || '公开来源')} · <time datetime="${h(item.publishedAt)}">${h(String(item.publishedAt || '').slice(0, 10))}</time></span></footer>
          </article>
        </section>`;
      }).join('')
    : '<p class="portal-muted">正在获取最新 AI 资讯…</p>';

  return `<section class="learn-now-stories-wrap" data-present-stories-root>
    ${breakingHtml}
    <div class="learn-now-stories" aria-label="三栏实时 AI 资讯">${cardsHtml}</div>
  </section>`;
}

export function mountPresentStories(root) {
  const container = root?.querySelector('[data-present-stories-root]');
  if (!container) return () => {};

  const controller = new AbortController();
  let lastSignature = '';
  let timer = null;

  async function refresh() {
    if (controller.signal.aborted || document.hidden || !container.isConnected) return;
    try {
      const data = await request('/api/public/present-stories', { signal: controller.signal });
      if (controller.signal.aborted || !container.isConnected) return;
      const sig = JSON.stringify({ s: (data.stories || []).map((x) => x.id), b: (data.breakingEvents || []).map((x) => x.id) });
      if (sig === lastSignature) return;
      lastSignature = sig;
      const tpl = document.createElement('template');
      tpl.innerHTML = renderPresentStories(data);
      const next = tpl.content.querySelector('[data-present-stories-root]');
      if (next) container.innerHTML = next.innerHTML;
    } catch {
      // Keep existing UI on transient network error
    }
  }

  refresh();
  timer = setInterval(refresh, 5 * 60 * 1000);
  const onVis = () => { if (!document.hidden) refresh(); };
  document.addEventListener('visibilitychange', onVis, { signal: controller.signal });

  return () => {
    controller.abort();
    clearInterval(timer);
  };
}
