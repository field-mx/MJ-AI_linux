import { request } from './api-client.js';
import { communityAvatar, hideBrokenCommunityAvatar } from './community-avatar.js';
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
  function showSlide(gallery, change = 0) {
    const slides = [...gallery.querySelectorAll('[data-gallery-slide]')].filter(slide => slide.firstElementChild);
    if (!slides.length) return;
    const existing = slides.findIndex(slide => slide.firstElementChild.dataset.communityImageId === selectedImage);
    const index = (Math.max(0, existing) + change + slides.length) % slides.length;
    selectedImage = slides[index].firstElementChild.dataset.communityImageId;
    if(c.communityOverlay)Object.assign(c.communityOverlay,{postId:route.id,imageId:selectedImage});
    slides.forEach((slide, i) => { slide.hidden = i !== index; });
    const counter = gallery.querySelector('[data-gallery-count]');
    if (counter) counter.textContent = (index + 1) + ' / ' + slides.length;
  }

  root.addEventListener('click', changeFollow, { signal });
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-gallery-direction]');
    if (button) showSlide(button.closest('[data-community-gallery]'), Number(button.dataset.galleryDirection));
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
