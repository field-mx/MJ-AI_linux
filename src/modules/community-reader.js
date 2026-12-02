import { request } from './api-client.js';
import { communityAvatar, hideBrokenCommunityAvatar } from './community-avatar.js';
import { communityReturnRoute } from './community-data.js';
import { openCommunityShareDialog } from './community-share.js';
import { h } from './shared-ui.js';

export function mountCommunityReader(root, c, route, signal) {
  let follows;
  let loading;
  let busy = false;

  function paintFollows() {
    const button = root.querySelector('[data-community-follow]');
    const list = root.querySelector('[data-community-follows]');
    if (!button || !list) return;
    button.hidden = button.dataset.communityFollow === c.user?.id || Boolean(c.user?.isDemo);
    button.disabled = busy || Boolean(c.user && !follows);
    const following = Boolean(follows?.some(person => person.id === button.dataset.communityFollow));
    button.textContent = following ? '取消关注' : '关注';
    list.hidden = !c.user || Boolean(c.user.isDemo);
    const region = list.querySelector('[data-community-follow-items]');
    region.innerHTML = !follows
      ? '<p>暂未读取关注状态。</p><button type="button" class="text-button" data-community-follow-retry>重试</button>'
      : follows.length
        ? '<ul>' + follows.map(person => '<li>' + communityAvatar(person) + '<span>' + h(person.name) + '</span></li>').join('') + '</ul>'
        : '<p>你还没有关注作者。</p>';
  }

  async function loadFollows() {
    if (!root.querySelector('[data-community-follow]') || !c.user || c.user.isDemo || loading || signal.aborted) return;
    loading = true;
    try {
      const data = await request('/api/me/community/follows', { signal });
      if (!Array.isArray(data.items) || !data.items.every(person => person && typeof person.id === 'string' && typeof person.name === 'string')) throw Error('关注列表读取失败');
      follows = data.items;
    } catch { /* The retry control remains available. */ }
    finally {
      loading = false;
      if (!signal.aborted) paintFollows();
    }
  }

  async function changeFollow(event) {
    if (event.target.closest('[data-community-follow-retry]')) { loadFollows(); return; }
    const button = event.target.closest('[data-community-follow]');
    if (!button || busy) return;
    if (!c.user) { c.communityAuthenticate(route, null); return; }
    if (!follows) return;
    const id = button.dataset.communityFollow;
    const following = !follows.some(person => person.id === id);
    busy = true;
    button.disabled = true;
    try {
      await request('/api/me/community/follows/' + encodeURIComponent(id), {
        method: 'PUT', body: JSON.stringify({ following }), signal
      });
      follows = undefined;
      await loadFollows();
      if (!signal.aborted) c.toast(following ? '已关注作者' : '已取消关注');
    } catch (error) {
      if (!signal.aborted) c.toast(error.message || '暂时无法更新关注状态');
    } finally {
      busy = false;
      if (!signal.aborted) paintFollows();
    }
  }

  let selectedImage = c.communityOverlay?.postId === route.id ? c.communityOverlay.imageId : null;
  let lightboxIndex = 0;
  function galleryImages(gallery) {
    return [...(gallery?.querySelectorAll('[data-gallery-slide] img') || [])].map(img => ({ src: img.currentSrc || img.getAttribute('src'), alt: img.getAttribute('alt') || '' }));
  }
  function paintLightbox(gallery) {
    const dialog = gallery?.querySelector('[data-community-lightbox]');
    const imgs = galleryImages(gallery);
    if (!dialog || !imgs.length) return;
    lightboxIndex = (lightboxIndex + imgs.length) % imgs.length;
    const imgEl = dialog.querySelector('[data-lightbox-img]');
    const countEl = dialog.querySelector('[data-lightbox-count]');
    if (imgEl) { imgEl.src = imgs[lightboxIndex].src; imgEl.alt = imgs[lightboxIndex].alt; }
    if (countEl) countEl.textContent = `${lightboxIndex + 1} / ${imgs.length}`;
  }
  function showSlide(gallery, change = 0) {
    const slides = [...gallery.querySelectorAll('[data-gallery-slide]')].filter(slide => slide.querySelector('[data-community-image-id]'));
    if (!slides.length) return;
    const existing = slides.findIndex(slide => slide.querySelector('[data-community-image-id]')?.dataset.communityImageId === selectedImage);
    const index = (Math.max(0, existing) + change + slides.length) % slides.length;
    selectedImage = slides[index].querySelector('[data-community-image-id]')?.dataset.communityImageId || null;
    if(c.communityOverlay)Object.assign(c.communityOverlay,{postId:route.id,imageId:selectedImage});
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
    const counter = gallery.querySelector('[data-gallery-count]');
    if (counter) counter.textContent = (index + 1) + ' / ' + slides.length;
  }

  async function toggleReaction(btn, kind) {
    const id = kind === 'like' ? btn.dataset.communityLike : btn.dataset.communityBookmark;
    if (!id || btn.disabled) return;
    if (!c.user || c.user.isDemo) { c.communityAuthenticate(route, null); return; }
    const wasActive = btn.getAttribute('aria-pressed') === 'true';
    const next = !wasActive;
    const countEl = btn.querySelector(kind === 'like' ? '[data-like-count]' : '[data-bookmark-count]');
    const prevCount = Number(countEl?.textContent || 0);
    const paint = (active, count) => {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (kind === 'like') btn.innerHTML = `${active ? '♥ 已赞' : '♡ 点赞'} <span data-like-count>${count}</span>`;
      else btn.innerHTML = `${active ? '★ 已收藏' : '☆ 收藏'} <span data-bookmark-count>${count}</span>`;
    };
    paint(next, Math.max(0, prevCount + (next ? 1 : -1)));
    btn.disabled = true;
    try {
      const res = await request(`/api/me/community/posts/${encodeURIComponent(id)}/${kind}`, {
        method: 'PUT',
        body: JSON.stringify(kind === 'like' ? { liked: next } : { bookmarked: next }),
        signal
      });
      if (!signal.aborted) {
        const active = kind === 'like' ? Boolean(res.liked) : Boolean(res.bookmarked);
        const count = kind === 'like' ? res.likeCount : res.bookmarkCount;
        paint(active, count ?? Math.max(0, prevCount + (next ? 1 : -1)));
        if (c.discussionSnapshot?.payload?.item?.id === id) {
          if (kind === 'like') { c.discussionSnapshot.payload.item.liked = active; c.discussionSnapshot.payload.item.likeCount = count; }
          else { c.discussionSnapshot.payload.item.bookmarked = active; c.discussionSnapshot.payload.item.bookmarkCount = count; }
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        paint(wasActive, prevCount);
        c.toast(error.message || '操作失败，请稍后重试');
      }
    } finally {
      btn.disabled = false;
    }
  }

  root.addEventListener('click', changeFollow, { signal });
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-gallery-direction]');
    if (button) { showSlide(button.closest('[data-community-gallery]'), Number(button.dataset.galleryDirection)); return; }
    const zoom = event.target.closest('[data-community-lightbox-open]');
    if (zoom) {
      const gallery = zoom.closest('[data-community-gallery]');
      lightboxIndex = Number(zoom.dataset.communityLightboxOpen) || 0;
      paintLightbox(gallery);
      gallery?.querySelector('[data-community-lightbox]')?.showModal?.();
      return;
    }
    const dialog = event.target.closest('[data-community-lightbox]');
    if (dialog) {
      const gallery = dialog.closest('[data-community-gallery]');
      if (event.target.closest('[data-lightbox-close]') || event.target === dialog) { dialog.close(); return; }
      if (event.target.closest('[data-lightbox-prev]')) { lightboxIndex -= 1; paintLightbox(gallery); return; }
      if (event.target.closest('[data-lightbox-next]')) { lightboxIndex += 1; paintLightbox(gallery); return; }
    }
    const likeBtn = event.target.closest('[data-community-like]');
    if (likeBtn) { toggleReaction(likeBtn, 'like'); return; }
    const bookmarkBtn = event.target.closest('[data-community-bookmark]');
    if (bookmarkBtn) { toggleReaction(bookmarkBtn, 'bookmark'); return; }
    const shareBtn = event.target.closest('[data-community-share]');
    if (shareBtn) {
      const item = c.discussionSnapshot?.payload?.item || c.communitySnapshot?.payload?.item;
      if (item) {
        const url = new URL(location.href); url.search = ''; url.searchParams.set('view', 'post'); url.searchParams.set('id', item.id); url.hash = '';
        openCommunityShareDialog(item, { c, url: url.href });
      }
      return;
    }
    const delBtn = event.target.closest('[data-community-delete-post]');
    if (delBtn && !delBtn.disabled) {
      const id = delBtn.dataset.communityDeletePost;
      if (!id || !globalThis.confirm?.('确认删除这篇笔记吗？删除后将无法恢复。')) return;
      delBtn.disabled = true;
      try {
        await request(`/api/me/community/posts/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
        if (!signal.aborted) {
          c.toast('笔记已删除');
          await c.navigate(communityReturnRoute(route), { replace: true, force: true });
        }
      } catch (error) {
        if (!signal.aborted) c.toast(error.message || '删除失败，请稍后重试');
      } finally {
        delBtn.disabled = false;
      }
    }
  }, { signal });
  root.addEventListener('keydown', event => {
    const gallery = event.target.closest('[data-community-gallery]');
    if (gallery && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      showSlide(gallery, event.key === 'ArrowRight' ? 1 : -1);
    }
  }, { signal });
  root.addEventListener('error', hideBrokenCommunityAvatar, { signal, capture:true });

  function sync() {
    const gallery = root.querySelector('[data-community-gallery]');
    if (gallery) showSlide(gallery);
    for (const image of root.querySelectorAll('[data-community-avatar]'))
      if (image.complete && !image.naturalWidth) image.hidden = true;
    paintFollows();
  }
  sync();
  loadFollows();
  return sync;
}
