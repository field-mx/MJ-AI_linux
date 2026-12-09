import { request } from './api-client.js';
import { hideBrokenCommunityAvatar } from './community-avatar.js';
import { communityReturnRoute } from './community-data.js';
import { openCommunityShareDialog } from './community-share.js';

export function mountCommunityReader(root, c, route, signal) {
  let followBusy = false;
  function paintFollow(button, following) {
    button.setAttribute('aria-pressed', String(following));
    button.textContent = following ? '已关注' : '关注';
  }
  async function changeFollow(event) {
    const button = event.target.closest('[data-community-follow]');
    if (!button || followBusy) return;
    if (!c.user || c.user.isDemo) { c.communityAuthenticate(route, null); return; }
    const id = button.dataset.communityFollow;
    const wasFollowing = button.getAttribute('aria-pressed') === 'true';
    followBusy = true;
    button.disabled = true;
    paintFollow(button, !wasFollowing);
    try {
      const data = await request('/api/me/follows/' + encodeURIComponent(id), {
        method: wasFollowing ? 'DELETE' : 'POST', signal
      });
      if (signal.aborted) return;
      const following = Boolean(data.following);
      const author = c.discussionSnapshot?.payload?.item?.author;
      if (author?.id === id) author.following = following;
      paintFollow(root.querySelector('[data-community-follow]') || button, following);
      c.toast(following ? '已关注作者' : '已取消关注');
    } catch (error) {
      if (signal.aborted) return;
      paintFollow(root.querySelector('[data-community-follow]') || button, wasFollowing);
      if (error.status === 401) c.communityAuthenticate(route, c.user?.id);
      else c.toast(error.message || '暂时无法更新关注状态');
    } finally {
      followBusy = false;
      button.disabled = false;
      const current = root.querySelector('[data-community-follow]');
      if (current) current.disabled = false;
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
    const original = dialog.querySelector('[data-lightbox-original]');
    if (imgEl) { imgEl.src = imgs[lightboxIndex].src; imgEl.alt = imgs[lightboxIndex].alt; }
    if (original) original.href = imgs[lightboxIndex].src;
    if (countEl) countEl.textContent = `${lightboxIndex + 1} / ${imgs.length}`;
  }
  function showSlide(gallery, change = 0, directIndex) {
    const slides = [...gallery.querySelectorAll('[data-gallery-slide]')].filter(slide => slide.querySelector('[data-community-image-id]'));
    if (!slides.length) return;
    const existing = slides.findIndex(slide => slide.querySelector('[data-community-image-id]')?.dataset.communityImageId === selectedImage);
    const index = directIndex ?? (Math.max(0, existing) + change + slides.length) % slides.length;
    if (!slides[index]) return;
    selectedImage = slides[index].querySelector('[data-community-image-id]')?.dataset.communityImageId || null;
    if(c.communityOverlay)Object.assign(c.communityOverlay,{postId:route.id,imageId:selectedImage});
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
    for (const dot of gallery.querySelectorAll('[data-gallery-index]')) dot.setAttribute('aria-pressed', String(Number(dot.dataset.galleryIndex) === index));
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
      btn.querySelector('[data-reaction-icon]').textContent = kind === 'like' ? (active ? '♥' : '♡') : (active ? '★' : '☆');
      if (countEl) countEl.textContent = count;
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
    const dot = event.target.closest('[data-gallery-index]');
    if (dot) { showSlide(dot.closest('[data-community-gallery]'), 0, Number(dot.dataset.galleryIndex)); return; }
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
    if (!gallery || !['ArrowLeft','ArrowRight'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    if (event.target.closest('[data-community-lightbox]')) {
      lightboxIndex += step;
      paintLightbox(gallery);
    } else showSlide(gallery, step);
  }, { signal });
  root.addEventListener('error', hideBrokenCommunityAvatar, { signal, capture:true });

  function sync() {
    const gallery = root.querySelector('[data-community-gallery]');
    if (gallery) showSlide(gallery);
    for (const image of root.querySelectorAll('[data-community-avatar]'))
      if (image.complete && !image.naturalWidth) image.hidden = true;
    const follow = root.querySelector('[data-community-follow]');
    if (follow) follow.disabled = followBusy;
  }
  sync();
  return sync;
}
