import { h, external } from './shared-ui.js';
import { request, queryPath } from './api-client.js';

const CATEGORY_LABELS = {
  all: '全部分类',
  model: '模型',
  'open-source': '开源',
  compute: '算力',
  funding: '融资',
  application: '应用',
  benchmark: '榜单',
  research: '科研'
};

function relativeTime(iso) {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 60) return `${diffMin || 1} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} 天前`;
  return new Date(ms).toISOString().slice(0, 10);
}

export function renderMajorEventsShell() {
  return `<section class="major-events-shell" data-major-events aria-labelledby="major-events-heading">
    <header class="major-events-head">
      <div>
        <h1 id="major-events-heading">AI 大事件</h1>
      </div>
      <a class="secondary-button major-events-rss" href="/feed/major-events.xml" target="_blank" rel="noopener noreferrer">订阅 RSS ↗</a>
    </header>

    <div class="major-events-search-row" hidden>
      <label class="sr-only" for="major-events-search">搜索 AI 大事件</label>
      <input id="major-events-search" type="search" data-events-search maxlength="120" placeholder="搜索大事件、模型、公司或股票代码（如 英伟达 / DeepSeek / NVDA）">
    </div>

    <div class="major-events-bursts" data-events-bursts hidden></div>

    <nav class="major-events-tabs" aria-label="视图切换">
      <button type="button" class="secondary-button" data-events-view="clusters" aria-pressed="false">大事件聚合榜</button>
      <button type="button" class="secondary-button" data-events-view="flash" aria-pressed="false">7×24 实时快讯</button>
      <button type="button" class="secondary-button is-active" data-events-view="history" aria-pressed="true">AI 历史长河</button>
    </nav>

    <div class="major-events-filters" data-events-filters hidden>
      <div class="major-events-filter-group" role="group" aria-label="影响力等级">
        <button type="button" class="text-button is-active" data-events-grade="all">全部等级</button>
        <button type="button" class="text-button" data-events-grade="S">仅 S 级</button>
        <button type="button" class="text-button" data-events-grade="SA">A 级+</button>
      </div>
      <div class="major-events-filter-group" role="group" aria-label="事件类别">
        ${Object.entries(CATEGORY_LABELS).map(([k, label]) => `<button type="button" class="text-button${k === 'all' ? ' is-active' : ''}" data-events-category="${h(k)}">${h(label)}</button>`).join('')}
      </div>
      <div class="major-events-filter-group">
        <button type="button" class="text-button" data-events-official="0" aria-pressed="false">仅一手官方</button>
        <label class="major-events-select-label"><span class="sr-only">时间窗口</span>
          <select data-events-window>
            <option value="all">全部时间</option>
            <option value="24h">近 24 小时</option>
            <option value="7d">近 7 天</option>
            <option value="30d">近 30 天</option>
          </select>
        </label>
        <label class="major-events-select-label"><span class="sr-only">排序方式</span>
          <select data-events-sort>
            <option value="rrf">综合排序</option>
            <option value="hot">当前最热</option>
            <option value="latest">最新发布</option>
            <option value="impact">最高影响力</option>
          </select>
        </label>
      </div>
    </div>

    <p class="portal-muted" data-events-status role="status" aria-live="polite" hidden></p>
    <div class="major-events-list" data-events-list hidden></div>
    <div class="major-events-more" data-events-more hidden>
      <button type="button" class="secondary-button" data-events-load-more>加载更多事件</button>
    </div>
  </section>`;
}

function renderClusterCard(item) {
  const gradeCls = item.grade === 'S' ? 'is-s' : item.grade === 'A' ? 'is-a' : 'is-b';
  const catLabel = CATEGORY_LABELS[item.category] || item.category;
  const sourceLabel = item.officialUrl
    ? (item.sourceCount > 1 ? `一手官方 + ${item.sourceCount - 1} 家媒体` : '一手官方')
    : `${item.sourceCount || 1} 家来源`;
  const entitiesHtml = (item.entities || []).slice(0, 5).map((e) =>
    `<button type="button" class="major-event-entity" data-events-entity="${h(e.id)}">${h(e.zh || e.en)}${e.ticker ? ` · ${h(e.ticker)}` : ''}</button>`
  ).join('');

  return `<article class="major-event-card" data-event-id="${h(item.id)}">
    <header class="major-event-meta">
      <span class="major-event-grade ${gradeCls}">${h(item.grade)}级 · ${Math.round(item.impactScore || 0)}分</span>
      <span class="major-event-cat">${h(catLabel)}</span>
      <time datetime="${h(item.latestAt || item.publishedAt)}">${h(relativeTime(item.latestAt || item.publishedAt))}</time>
      ${item.isBurst ? '<span class="major-event-burst">🔥 爆发</span>' : ''}
    </header>
    <h2><button type="button" class="major-event-title-btn" data-events-detail="${h(item.id)}">${h(item.title)}</button></h2>
    <p class="major-event-summary">${h(item.summary)}</p>
    <footer class="major-event-footer">
      <button type="button" class="secondary-button major-event-sources-btn" data-events-detail="${h(item.id)}">${h(sourceLabel)}</button>
      <div class="major-event-entities">${entitiesHtml}</div>
      <button type="button" class="text-button major-event-copy" data-events-copy="${h(item.id)}">复制链接</button>
    </footer>
  </article>`;
}

function renderFlashRow(item) {
  const gradeCls = item.grade === 'S' ? 'is-s' : item.grade === 'A' ? 'is-a' : 'is-b';
  return `<li class="major-flash-row" data-event-id="${h(item.id)}">
    <time datetime="${h(item.latestAt || item.publishedAt)}">${h(relativeTime(item.latestAt || item.publishedAt))}</time>
    <span class="major-event-grade ${gradeCls}">${h(item.grade)}</span>
    <button type="button" class="major-flash-title" data-events-detail="${h(item.id)}">${h(item.title)}</button>
    ${item.officialUrl ? external(item.officialUrl, '官方 ↗') : (item.sources?.[0]?.url ? external(item.sources[0].url, '来源 ↗') : '')}
  </li>`;
}

export function renderMajorEventDetail(item) {
  const b = item.scoreBreakdown || {};
  const bars = [
    ['权威度 (25%)', b.auth ?? 0],
    ['多源共振 (25%)', b.diversity ?? 0],
    ['爆发速度 (20%)', b.velocity ?? 0],
    ['硬事件信号 (30%)', b.signal ?? 0]
  ];
  return `<article class="major-event-detail">
    <header class="major-event-detail-head">
      <span class="major-event-grade">${h(item.grade)}级 · 综合 ${Math.round(item.impactScore || 0)} 分</span>
      <span class="portal-muted">${h(CATEGORY_LABELS[item.category] || item.category)} · ${h(relativeTime(item.latestAt || item.publishedAt))}</span>
      <h2 id="learn-dialog-title">${h(item.title)}</h2>
    </header>
    <p class="rd-prose">${h(item.summary)}</p>
    ${item.officialUrl ? `<p class="major-event-official-link">${external(item.officialUrl, '查看一手官方出处 ↗')}</p>` : ''}
    <section class="major-event-breakdown" aria-label="影响力分项评分">
      <h3>透明影响力评分拆解</h3>
      ${bars.map(([label, val]) => `<div class="major-score-row"><span>${h(label)}</span><progress max="100" value="${Math.min(100, Math.max(0, Number(val) || 0))}"></progress><span>${Math.round(Number(val) || 0)}</span></div>`).join('')}
      ${b.noise ? `<p class="portal-muted">营销/噪音扣分：-${Math.round(b.noise)}</p>` : ''}
    </section>
    <section class="major-event-sources-list" aria-label="关联报道来源">
      <h3>多源佐证（${(item.sources || []).length}）</h3>
      <ul>
        ${(item.sources || []).map((s) => `<li><span class="portal-muted">[T${h(s.tier)} · ${h(s.domain || s.sourceName)}]</span> ${s.url ? external(s.url, s.title || s.sourceName) : h(s.title)}</li>`).join('')}
      </ul>
    </section>
  </article>`;
}

export function mountMajorEvents(root, { signal, openDialog } = {}) {
  const shell = root.querySelector('[data-major-events]');
  if (!shell) return;
  const historyPanel = root.querySelector('[data-events-history-panel]');
  const listEl = shell.querySelector('[data-events-list]');
  const statusEl = shell.querySelector('[data-events-status]');
  const burstsEl = shell.querySelector('[data-events-bursts]');
  const filtersEl = shell.querySelector('[data-events-filters]');
  const searchRow = shell.querySelector('.major-events-search-row');
  const moreWrap = shell.querySelector('[data-events-more]');
  const searchInput = shell.querySelector('[data-events-search]');

  const state = {
    view: 'history',
    q: '',
    grade: 'all',
    category: 'all',
    officialOnly: '0',
    window: 'all',
    sort: 'rrf',
    entity: '',
    offset: 0,
    limit: 20,
    items: []
  };

  let debounceTimer = null;
  let fetchSeq = 0;

  async function fetchAndRender({ append = false } = {}) {
    const isHistory = state.view === 'history';
    if (historyPanel) historyPanel.hidden = !isHistory;
    if (listEl) listEl.hidden = isHistory;
    if (searchRow) searchRow.hidden = isHistory;
    if (filtersEl) filtersEl.hidden = isHistory;
    if (isHistory) {
      if (burstsEl) burstsEl.hidden = true;
      if (moreWrap) moreWrap.hidden = true;
      if (statusEl) {
        statusEl.hidden = true;
        statusEl.textContent = '';
      }
      return;
    }
    if (statusEl) statusEl.hidden = false;

    const seq = ++fetchSeq;
    if (!append) state.offset = 0;
    if (statusEl) statusEl.textContent = '正在检索最新事件…';

    try {
      const data = await request(queryPath('/api/public/events', {
        view: state.view,
        q: state.q || undefined,
        grade: state.grade === 'all' ? undefined : state.grade,
        category: state.category === 'all' ? undefined : state.category,
        officialOnly: state.officialOnly === '1' ? '1' : undefined,
        window: state.window === 'all' ? undefined : state.window,
        sort: state.sort,
        entity: state.entity || undefined,
        limit: state.limit,
        offset: state.offset
      }), { signal });

      if (seq !== fetchSeq || signal?.aborted) return;

      state.items = append ? [...state.items, ...(data.items || [])] : (data.items || []);

      if (burstsEl) {
        const bursts = data.burstTerms || [];
        if (bursts.length) {
          burstsEl.hidden = false;
          burstsEl.innerHTML = `<span class="portal-muted">🔥 正在爆发：</span>` +
            bursts.map((b) => `<button type="button" class="text-button major-burst-pill" data-burst-term="${h(b.term)}">${h(b.term)}</button>`).join('');
        } else {
          burstsEl.hidden = true;
        }
      }

      if (!state.items.length) {
        listEl.innerHTML = `<div class="rd-empty"><p>当前筛选条件下暂无大事件。</p>${state.entity || state.q ? '<button type="button" class="secondary-button" data-events-reset>清除筛选</button>' : ''}</div>`;
      } else if (state.view === 'flash') {
        listEl.innerHTML = `<ul class="major-flash-list">${state.items.map(renderFlashRow).join('')}</ul>`;
      } else {
        listEl.innerHTML = `<div class="major-event-cards">${state.items.map(renderClusterCard).join('')}</div>`;
      }

      if (moreWrap) moreWrap.hidden = state.items.length >= Number(data.total || 0);
      if (statusEl) {
        statusEl.textContent = `共 ${data.total || 0} 条${state.entity ? ` · 已按实体筛选` : ''}${data.lastRefreshedAt ? ` · 最近刷新 ${relativeTime(data.lastRefreshedAt)}` : ''}`;
      }
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      if (statusEl) statusEl.textContent = '事件读取失败，请稍后重试。';
    }
  }

  searchInput?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      state.q = searchInput.value.trim();
      fetchAndRender();
    }, 250);
  }, { signal });

  shell.addEventListener('change', (e) => {
    if (e.target.matches('[data-events-window]')) {
      state.window = e.target.value;
      fetchAndRender();
    } else if (e.target.matches('[data-events-sort]')) {
      state.sort = e.target.value;
      fetchAndRender();
    }
  }, { signal });

  shell.addEventListener('click', async (e) => {
    const viewBtn = e.target.closest('[data-events-view]');
    if (viewBtn) {
      state.view = viewBtn.dataset.eventsView;
      for (const b of shell.querySelectorAll('[data-events-view]')) {
        const active = b === viewBtn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      fetchAndRender();
      return;
    }
    const gradeBtn = e.target.closest('[data-events-grade]');
    if (gradeBtn) {
      state.grade = gradeBtn.dataset.eventsGrade;
      for (const b of shell.querySelectorAll('[data-events-grade]')) b.classList.toggle('is-active', b === gradeBtn);
      fetchAndRender();
      return;
    }
    const catBtn = e.target.closest('[data-events-category]');
    if (catBtn) {
      state.category = catBtn.dataset.eventsCategory;
      for (const b of shell.querySelectorAll('[data-events-category]')) b.classList.toggle('is-active', b === catBtn);
      fetchAndRender();
      return;
    }
    const offBtn = e.target.closest('[data-events-official]');
    if (offBtn) {
      state.officialOnly = state.officialOnly === '1' ? '0' : '1';
      offBtn.classList.toggle('is-active', state.officialOnly === '1');
      offBtn.setAttribute('aria-pressed', state.officialOnly === '1' ? 'true' : 'false');
      fetchAndRender();
      return;
    }
    const burstBtn = e.target.closest('[data-burst-term]');
    if (burstBtn) {
      state.q = burstBtn.dataset.burstTerm;
      if (searchInput) searchInput.value = state.q;
      fetchAndRender();
      return;
    }
    const entityBtn = e.target.closest('[data-events-entity]');
    if (entityBtn) {
      state.entity = state.entity === entityBtn.dataset.eventsEntity ? '' : entityBtn.dataset.eventsEntity;
      fetchAndRender();
      return;
    }
    if (e.target.closest('[data-events-reset]')) {
      state.q = '';
      state.entity = '';
      if (searchInput) searchInput.value = '';
      fetchAndRender();
      return;
    }
    if (e.target.closest('[data-events-load-more]')) {
      state.offset = state.items.length;
      fetchAndRender({ append: true });
      return;
    }
    const copyBtn = e.target.closest('[data-events-copy]');
    if (copyBtn) {
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('view', 'learn');
      url.searchParams.set('section', 'past');
      url.searchParams.set('event', copyBtn.dataset.eventsCopy);
      try {
        await navigator.clipboard.writeText(url.href);
        copyBtn.textContent = '已复制';
        setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = '复制链接'; }, 1500);
      } catch {}
      return;
    }
    const detailBtn = e.target.closest('[data-events-detail]');
    if (detailBtn && openDialog) {
      const id = detailBtn.dataset.eventsDetail;
      const cached = state.items.find((x) => x.id === id);
      if (cached) openDialog(renderMajorEventDetail(cached), detailBtn);
      try {
        const res = await request(`/api/public/events/${encodeURIComponent(id)}`, { signal });
        if (res?.item && !signal?.aborted) openDialog(renderMajorEventDetail(res.item), detailBtn);
      } catch {}
    }
  }, { signal });

  fetchAndRender();

  const deepEventId = new URLSearchParams(location.search).get('event');
  if (deepEventId && openDialog) {
    request(`/api/public/events/${encodeURIComponent(deepEventId)}`, { signal })
      .then((res) => {
        if (res?.item && !signal?.aborted) openDialog(renderMajorEventDetail(res.item), shell);
      })
      .catch(() => {});
  }
}
