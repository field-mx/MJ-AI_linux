import { communityAvatar } from './community-avatar.js';
import { routeUrl } from './router.js';
import { h } from './shared-ui.js';

const groupInterval = 5 * 60_000;
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const routeIds = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const workCode = /^MJ:\d{4}\.\d{5}$/;
const shareTypes = {
  work: ['作品', 'icon-grid'],
  post: ['社区帖子', 'icon-chat'],
  task: ['任务', 'icon-file'],
  'direct-help': ['定向求助', 'icon-chat'],
  'my-helps': ['定向求助', 'icon-chat']
};

export function conversationTime(value, now = new Date()) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  if (date.toDateString() === now.toDateString()) return clock.format(date);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return '昨天';
  const monthDay = (date.getMonth() + 1) + '月' + date.getDate() + '日';
  return date.getFullYear() === now.getFullYear() ? monthDay : date.getFullYear() + '年' + monthDay;
}

function groupTime(date, now) {
  const year = date.getFullYear() === now.getFullYear() ? '' : date.getFullYear() + '年';
  return year + (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + clock.format(date);
}

export function parseChatShare(text, origin) {
  const candidate = String(text || '').trim();
  if (!origin || candidate.length > 2048 || /[\s\\\x00-\x1f\x7f]/u.test(candidate)
      || !/^(?:\?|\/(?!\/)|https?:\/\/)/i.test(candidate)) return null;
  let url;
  try { url = new URL(candidate, origin); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password
      || !['/', '/index.html'].includes(url.pathname) || url.hash) return null;
  const params = url.searchParams;
  const view = params.get('view');
  if (!Object.hasOwn(shareTypes, view)) return null;
  const route = { view };
  if (view === 'direct-help') {
    const target = params.get('target'), work = params.get('work');
    if (!target || !routeIds.test(target) || work !== null && !workCode.test(work)) return null;
    route.target = target;
    if (work) route.work = work;
  } else if (view === 'my-helps') {
    const box = params.get('box');
    if (box !== null && !['sent', 'received'].includes(box)) return null;
    if (box) route.box = box;
  } else {
    const id = params.get('id');
    if (!id || !routeIds.test(id) && !(view === 'work' && workCode.test(id))) return null;
    route.id = id;
  }
  // Forward only known route fields. Navigation still goes through the destination's normal access checks.
  if ([...params.keys()].some(key => !Object.hasOwn(route, key) || params.getAll(key).length !== 1)) return null;
  return route;
}

function icon(name) {
  return '<svg class="icon" aria-hidden="true"><use href="#' + name + '"></use></svg>';
}

export function renderChatAvatar(person) {
  const member = { id: person?.id, name: person?.name || '成员', avatarUrl: person?.avatarUrl };
  if (!member.avatarUrl && member.id && person.hasAvatar) {
    const url = '/api/avatar/' + encodeURIComponent(member.id) + '?v=' + encodeURIComponent(person.avatarAt || '');
    return '<span class="community-avatar" aria-hidden="true">' + h([...member.name][0])
      + '<img src="' + h(url) + '" alt="" loading="lazy" decoding="async" data-community-avatar></span>';
  }
  return communityAvatar(member);
}

function shareCard(route, title) {
  const [label, symbol] = shareTypes[route.view];
  return '<a class="chat-share-card" data-route href="' + h(routeUrl(route)) + '">'
    + '<span class="chat-share-icon">' + icon(symbol) + '</span>'
    + '<span class="chat-share-copy"><small>' + h(title ? label : '站内分享') + '</small><strong>' + h(title || label) + '</strong></span>'
    + icon('icon-arrow') + '</a>';
}

const showBubble = (text, unavailable = false) => '<div class="bubble' + (unavailable ? ' is-unreadable' : '') + '">' + h(text) + '</div>';

function textBody(message, { origin, helps = [] }) {
  const { text = '消息暂时无法读取', status } = message.decoded;
  if (status !== 'ok') return showBubble(text, status !== 'pending');
  const lines = text.trimEnd().split('\n');
  const route = parseChatShare(lines.at(-1)?.trimStart().replace(/^原文链接[：:]\s*/, ''), origin);
  if (route) {
    const caption = lines.slice(0, -1).join('\n').trimEnd();
    return (caption ? showBubble(caption) : '') + shareCard(route, route.view === 'work' && workCode.test(route.id) ? route.id : '');
  }
  const help = helps.find(item => text.startsWith('【定向求助已接受】' + item.title + ' · ')
    || text.startsWith('【定向求助已接受】' + item.title + '（参考作品：'));
  if (help) return showBubble(text) + shareCard({ view: 'my-helps', box: help.box }, help.title);
  return showBubble(text);
}

function fileBody(message, formatFileSize) {
  const file = message.file;
  const name = String(file.name || '文件');
  const extension = name.includes('.') ? name.split('.').pop().slice(0, 5).toUpperCase() : 'FILE';
  const date = new Date(file.expiresAt);
  const expiry = Number.isFinite(date.getTime()) ? ' · ' + date.toLocaleString('zh-CN', { hour12: false }) + ' 到期' : '';
  const meta = formatFileSize(file.size) + (file.available ? ' · 保存 ' + file.retentionDays + ' 天' + expiry : ' · 文件已过期');
  const content = '<span class="file-icon">' + h(extension) + '</span><span class="file-name" title="' + h(name) + '">'
    + h(name) + '</span><span class="file-meta">' + h(meta) + '</span>';
  if (!file.available) return '<div class="file-bubble is-expired">' + content + '</div>';
  if (message.mode === 'standard') {
    const url = '/api/rooms/' + encodeURIComponent(message.roomId) + '/files/' + encodeURIComponent(message.id);
    return '<a class="file-bubble" href="' + h(url) + '">' + content + '</a>';
  }
  return '<button class="file-bubble" type="button" data-download-file="' + h(message.id) + '">' + content + '</button>';
}

function messageBody(message, options) {
  if (message.kind === 'file' && message.file) return fileBody(message, options.formatFileSize);
  if (message.kind !== 'image' || !message.decoded.imageUrl?.startsWith('blob:')) return textBody(message, options);
  const remaining = Math.max(0, Math.ceil((new Date(message.image.originalExpiresAt).getTime() - Date.now()) / 86400000));
  const retention = message.image.originalAvailable ? '高清版保留 ' + remaining + ' 天，之后显示压缩版' : '已转为归档压缩版';
  const url = h(message.decoded.imageUrl);
  return '<a class="image-bubble" href="' + url + '" target="_blank" rel="noopener noreferrer" aria-label="放大聊天图片">'
    + '<img src="' + url + '" alt="聊天图片" width="' + h(Number(message.image.width) || 960) + '" height="'
    + h(Number(message.image.height) || 640) + '" decoding="async"><span class="image-retention">' + h(retention) + '</span></a>';
}

export function renderChatTimeline(messages, options) {
  const rows = [];
  const now = options.now || new Date();
  let previous = null;
  for (const message of messages) {
    const date = new Date(message.createdAt);
    if (Number.isFinite(date.getTime())) {
      if (!previous || date - previous > groupInterval || date.toDateString() !== previous.toDateString()) {
        rows.push(['time:' + message.id, '<time class="chat-time-group" datetime="' + h(date.toISOString()) + '">'
          + h(groupTime(date, now)) + '</time>']);
      }
      previous = date;
    }
    const own = message.senderId === options.user?.id;
    const sender = own ? options.user : options.peer;
    const pending = message.decoded.status === 'pending';
    rows.push(['message:' + message.id, '<article class="message chat-message ' + (own ? 'is-me' : 'is-peer')
      + (pending ? ' is-pending' : '') + '"><span class="sr-only">' + h(own ? '我' : sender?.name || '对方') + '</span>'
      + renderChatAvatar(sender) + '<div class="chat-message-content">' + messageBody(message, options)
      + (pending ? '<small class="chat-send-state">发送中…</small>' : '') + '</div></article>']);
  }
  return rows;
}

// The public read-only examples share this module with the signed-in messenger.
export function renderChatMessage(message, { readOnly = false, dataMode = 'live', own = false } = {}) {
  const author = message.side === 'provider' ? '服务者' : message.side === 'buyer' ? '需求方' : message.senderName || '消息';
  const text = message.text || message.displayText || (message.kind === 'image' ? '图片消息' : message.kind === 'file' ? '文件消息' : '加密消息');
  return '<article class="chat-bubble ' + (own ? 'is-own' : '') + '" data-mode="' + h(dataMode) + '"><small>'
    + (dataMode === 'example' ? '示例 · ' : '') + h(author) + '</small><p class="rd-prose">' + h(text) + '</p>'
    + (readOnly ? '<small>只读示例，不会发送消息</small>' : '') + '</article>';
}

export function dedupeDirectRooms(rooms, currentUserId, selectedRoomId = null) {
  if (!Array.isArray(rooms) || !rooms.length) return [];
  const isStandardDirect = room => Boolean(room && room.type === 'direct' && room.chatMode === 'standard' && !room.demandId);
  const peerIdOf = room => {
    if (!room) return '';
    if (currentUserId && room.buyerId === currentUserId) return String(room.sellerId || '');
    if (currentUserId && room.sellerId === currentUserId) return String(room.buyerId || '');
    return String(room.peer?.id || room.sellerId || room.buyerId || '');
  };
  const score = room => [
    room.latestMessageAt ? 1 : 0,
    Date.parse(room.latestMessageAt || room.createdAt || 0) || 0,
    room.kind === 'direct_dm' ? 1 : 0
  ];
  const better = (a, b) => {
    if (selectedRoomId && a.id === selectedRoomId) return a;
    if (selectedRoomId && b.id === selectedRoomId) return b;
    const sa = score(a), sb = score(b);
    for (let i = 0; i < sa.length; i++) {
      if (sa[i] !== sb[i]) return sa[i] > sb[i] ? a : b;
    }
    return a;
  };
  const winners = new Map();
  for (const room of rooms) {
    if (!isStandardDirect(room)) continue;
    const peerId = peerIdOf(room);
    if (!peerId) continue;
    const existing = winners.get(peerId);
    winners.set(peerId, existing ? better(existing, room) : room);
  }
  const emittedPeers = new Set();
  const result = [];
  for (const room of rooms) {
    if (!isStandardDirect(room)) {
      result.push(room);
      continue;
    }
    const peerId = peerIdOf(room);
    if (!peerId) {
      result.push(room);
      continue;
    }
    if (winners.get(peerId) !== room || emittedPeers.has(peerId)) continue;
    emittedPeers.add(peerId);
    result.push(room);
  }
  return result;
}
