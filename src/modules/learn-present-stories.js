import { h } from './shared-ui.js';
import { request } from './api-client.js';

export function selectedArticle() {
  return null;
}

function slideHref(item) {
  return item.kind === 'event'
    ? `?view=learn&section=past&event=${encodeURIComponent(item.id)}`
    : `?view=article&id=${encodeURIComponent(item.id)}&returnTo=learn-present`;
}

function isPaperCard(item) {
  return item?.presentation === 'paper_typography' || (item?.channelId === 'research' && !item?.cover?.src);
}

function renderSlide(item, index) {
  const hrefStr = slideHref(item);
  const badge = item.topicBadge || item.channelName || 'AI 资讯';
  const dateStr = String(item.publishedAt || '').slice(0, 10);
  const paper = isPaperCard(item);

  if (paper) {
    return `<div class="learn-banner-slide is-paper" data-learn-story="${h(item.channelId)}" data-banner-slide="${index}">
      <a class="learn-banner-card is-paper" data-route href="${h(hrefStr)}" aria-label="${h(item.title)}">
        <div class="learn-banner-paper-body">
          <div class="learn-banner-meta">
            <span class="learn-banner-badge is-paper">${h(badge)}</span>
            ${dateStr ? `<time class="learn-banner-date is-paper" datetime="${h(item.publishedAt)}">${h(dateStr)}</time>` : ''}
          </div>
          <h2 class="learn-banner-title is-paper">${h(item.title)}</h2>
          ${item.summary ? `<p class="learn-banner-summary is-paper">${h(item.summary)}</p>` : ''}
        </div>
      </a>
    </div>`;
  }

  return `<div class="learn-banner-slide is-image" data-learn-story="${h(item.channelId)}" data-banner-slide="${index}">
    <a class="learn-banner-card is-image" data-route href="${h(hrefStr)}" aria-label="${h(item.title)}">
      <img class="learn-banner-bg" src="${h(item.cover.src)}" alt="${h(item.cover.alt || item.title)}" width="${Number(item.cover.width) || 960}" height="${Number(item.cover.height) || 600}" loading="${index === 0 ? 'eager' : 'lazy'}" decoding="async">
      <div class="learn-banner-scrim" aria-hidden="true"></div>
      <div class="learn-banner-overlay">
        <div class="learn-banner-meta">
          <span class="learn-banner-badge">${h(badge)}</span>
          ${dateStr ? `<time class="learn-banner-date" datetime="${h(item.publishedAt)}">${h(dateStr)}</time>` : ''}
        </div>
        <h2 class="learn-banner-title">${h(item.title)}</h2>
        ${item.summary ? `<p class="learn-banner-summary">${h(item.summary)}</p>` : ''}
      </div>
    </a>
  </div>`;
}

export function renderPresentStories(data = null) {
  const stories = Array.isArray(data?.stories) ? data.stories : [];

  if (!stories.length) {
    return `<section class="learn-now-stories-wrap" data-present-stories-root>
      <div class="learn-banner-empty"><p class="portal-muted">正在获取最新 AI 资讯…</p></div>
    </section>`;
  }

  const slidesHtml = stories.map((item, idx) => renderSlide(item, idx)).join('');
  const dotsHtml = stories.map((item, idx) => {
    const label = item.channelName || item.topicBadge || `主题 ${idx + 1}`;
    return `<button type="button" class="learn-banner-dot" role="tab" data-banner-dot="${idx}" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-label="${h('切换到 ' + label)}">${h(label)}</button>`;
  }).join('');

  return `<section class="learn-now-stories-wrap" data-present-stories-root>
    <div class="learn-banner-carousel" data-banner-carousel aria-roledescription="carousel" aria-label="AI 实时资讯精选轮播" tabindex="0">
      <div class="learn-banner-viewport">
        <div class="learn-banner-track" data-banner-track style="transform:translate3d(0%,0,0)">${slidesHtml}</div>
      </div>
      ${stories.length > 1 ? `<button type="button" class="learn-banner-nav is-prev" data-banner-prev aria-label="上一条">‹</button>
      <button type="button" class="learn-banner-nav is-next" data-banner-next aria-label="下一条">›</button>
      <div class="learn-banner-dots" role="tablist" aria-label="切换资讯主题">${dotsHtml}</div>` : ''}
    </div>
  </section>`;
}

export function mountPresentStories(root) {
  const container = root?.querySelector('[data-present-stories-root]');
  if (!container) return () => {};

  const controller = new AbortController();
  const { signal } = controller;
  const win = container.ownerDocument?.defaultView || globalThis;
  const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let lastSignature = '';
  let currentIndex = 0;
  let paused = false;
  let refreshTimer = null;
  let autoTimer = null;
  let touchStartX = null;
  let touchStartY = null;

  function slideCount() {
    return container.querySelectorAll('[data-banner-slide]').length;
  }

  function applySlide(index) {
    const count = slideCount();
    if (!count) return;
    currentIndex = ((index % count) + count) % count;
    const track = container.querySelector('[data-banner-track]');
    if (track) track.style.transform = `translate3d(-${currentIndex * 100}%,0,0)`;
    for (const dot of container.querySelectorAll('[data-banner-dot]')) {
      const active = Number(dot.dataset.bannerDot) === currentIndex;
      dot.setAttribute('aria-selected', String(active));
    }
  }

  function stopAuto() {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
  }

  function startAuto() {
    stopAuto();
    if (reducedMotion || paused || slideCount() <= 1 || document.hidden) return;
    autoTimer = setInterval(() => {
      if (signal.aborted || document.hidden || paused || !container.isConnected) return;
      applySlide(currentIndex + 1);
    }, 6000);
  }

  function step(delta) {
    applySlide(currentIndex + delta);
    startAuto();
  }

  container.addEventListener('click', (event) => {
    const prev = event.target.closest('[data-banner-prev]');
    if (prev) {
      event.preventDefault();
      step(-1);
      return;
    }
    const next = event.target.closest('[data-banner-next]');
    if (next) {
      event.preventDefault();
      step(1);
      return;
    }
    const dot = event.target.closest('[data-banner-dot]');
    if (dot) {
      event.preventDefault();
      applySlide(Number(dot.dataset.bannerDot) || 0);
      startAuto();
    }
  }, { signal });

  container.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    }
  }, { signal });

  container.addEventListener('mouseenter', () => {
    paused = true;
    stopAuto();
  }, { signal });

  container.addEventListener('mouseleave', () => {
    paused = false;
    startAuto();
  }, { signal });

  container.addEventListener('focusin', () => {
    paused = true;
    stopAuto();
  }, { signal });

  container.addEventListener('focusout', (event) => {
    if (!container.contains(event.relatedTarget)) {
      paused = false;
      startAuto();
    }
  }, { signal });

  container.addEventListener('touchstart', (event) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    paused = true;
    stopAuto();
  }, { signal, passive: true });

  container.addEventListener('touchend', (event) => {
    const touch = event.changedTouches?.[0];
    if (touch && touchStartX !== null && touchStartY !== null) {
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        applySlide(currentIndex + (dx < 0 ? 1 : -1));
      }
    }
    touchStartX = null;
    touchStartY = null;
    paused = false;
    startAuto();
  }, { signal, passive: true });

  async function refresh() {
    if (signal.aborted || document.hidden || !container.isConnected) return;
    try {
      const data = await request('/api/public/present-stories', { signal });
      if (signal.aborted || !container.isConnected) return;
      const sig = JSON.stringify({
        s: (data.stories || []).map((x) => `${x.id}:${x.presentation || ''}:${x.cover?.src || ''}`)
      });
      if (sig === lastSignature) return;
      lastSignature = sig;
      const tpl = document.createElement('template');
      tpl.innerHTML = renderPresentStories(data);
      const next = tpl.content.querySelector('[data-present-stories-root]');
      if (next) {
        container.innerHTML = next.innerHTML;
        applySlide(currentIndex);
        startAuto();
      }
    } catch {
      // Keep existing UI on transient network error
    }
  }

  refresh();
  refreshTimer = setInterval(refresh, 5 * 60 * 1000);
  const onVis = () => {
    if (document.hidden) {
      stopAuto();
    } else {
      refresh();
      startAuto();
    }
  };
  document.addEventListener('visibilitychange', onVis, { signal });

  return () => {
    controller.abort();
    clearInterval(refreshTimer);
    stopAuto();
  };
}
