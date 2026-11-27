import { h } from './shared-ui.js';

export function communityAvatar(person) {
  const prefix = '/api/public/community/avatars/' + person.id;
  const url = typeof person.avatarUrl === 'string' && person.avatarUrl.startsWith(prefix + '?v=')
    ? person.avatarUrl
    : null;
  return `<span class="community-avatar" aria-hidden="true">${h([...person.name][0] || '社')}${url
    ? `<img src="${h(url)}" alt="" loading="lazy" decoding="async" data-community-avatar>`
    : ''}</span>`;
}

export function hideBrokenCommunityAvatar(event) {
  if (event.target.matches?.('[data-community-avatar]')) event.target.hidden = true;
}
