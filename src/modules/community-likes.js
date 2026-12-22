import {h} from './shared-ui.js';
import {request} from './api-client.js';
import {likeIcon, toggleLike} from './like-button.js';

export function communityLikeButton(item, kind) {
  const reply = kind === 'reply' || kind === 'notification';
  const classes = {
    card:'community-stat-btn', post:'community-action-btn',
    reply:'text-button community-reply-like mobile-comment-like', notification:'notification-like'
  };
  const id = h(kind === 'notification' ? item.replyId : item.id);
  const target = reply ? 'data-reply-like' : 'data-community-like';
  return '<button type="button" class="' + classes[kind] + ' like-button' + (item.liked ? ' is-active' : '') +
    '" ' + target + '="' + id + '"' + (kind === 'notification' ? ' data-notification-like="' + id + '"' : '') +
    ' aria-label="' + (reply ? '给评论点赞' : '点赞') + '" aria-pressed="' + Boolean(item.liked) + '">' +
    likeIcon + '<span data-like-count>' + h(item.likeCount ?? 0) + '</span></button>';
}

export function toggleCommunityLike(button, event, signal) {
  const {communityLike, replyLike} = button.dataset;
  const path = (communityLike ? 'posts/' : 'replies/') + encodeURIComponent(communityLike || replyLike);
  return toggleLike(button, event, liked => request('/api/me/community/' + path + '/like', {
    method:'PUT', body:JSON.stringify({liked}), signal
  }));
}
