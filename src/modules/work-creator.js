// Shared by the SPA and EasyWrite, which has a separate CSP and module allowlist.
const presets = new Set(['emerald', 'midnight', 'sunset', 'ink', 'ocean']);
const media = /^\/api\/public\/community\/media\/[A-Za-z0-9_-]{1,80}$/;

export function creatorCardData(author, otherWorks = []) {
  const links = [];
  for (const item of author.links || []) {
    try {
      const url = new URL(item.url);
      if (url.protocol === 'https:' && !url.username && !url.password) {
        links.push({url: url.href, label: item.label || url.hostname});
      }
    } catch { /* Skip broken links on older profiles. */ }
  }
  return {
    banner: media.test(author.bannerImageUrl) ? author.bannerImageUrl : '',
    theme: presets.has(author.bannerTheme) ? author.bannerTheme : 'emerald',
    bio: author.bio?.trim() || '',
    tags: [...new Set([...(author.skills || []), ...(author.domains || [])])],
    links,
    works: (author.otherWorks || otherWorks).slice(0, 4)
  };
}

// Measure the full text as the card width, fonts or profile change. The
// observed paragraph never contains the toggle, so this cannot resize itself.
export function mountCreatorBio(card) {
  const bio = card?.querySelector('.author-bio');
  const toggle = card?.querySelector('[data-bio-toggle]');
  if (!bio || !toggle) return;
  function setOpen(open) {
    bio.classList.toggle('is-expanded', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '收起' : '展开全部';
  }
  function measure() {
    const line = parseFloat(getComputedStyle(bio).lineHeight);
    const over = bio.scrollHeight > line * 4 + 1;
    toggle.hidden = !over;
    if (!over && bio.classList.contains('is-expanded')) setOpen(false);
  }
  function expand() {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  }
  const observer = new ResizeObserver(measure);
  observer.observe(bio);
  toggle.addEventListener('click', expand);
  measure();
  return () => {
    observer.disconnect();
    toggle.removeEventListener('click', expand);
  };
}
