import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { conversationTime, parseChatShare, renderChatTimeline } from '../../src/modules/chat-message-view.js';

const source = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');
const origin = 'https://mijie.example';
const now = new Date(2026, 11, 11, 10, 12);
const options = { user: { id: 'alice', name: '林' }, peer: { id: 'bob', name: '梁' }, origin, now, formatFileSize: size => size + ' B' };
const line = (id, senderId, createdAt, text) => ({ id, senderId, createdAt, kind: 'text', decoded: { status: 'ok', text } });
const localTime = (hour, minute, second = 0) => new Date(2026, 11, 11, hour, minute, second).toISOString();

test('conversation times distinguish calendar days and years', () => {
  assert.equal(conversationTime(localTime(8, 4), now), '08:04');
  assert.equal(conversationTime(new Date(2026, 11, 10, 23, 50), now), '昨天');
  assert.equal(conversationTime(new Date(2026, 11, 2), now), '12月2日');
  assert.equal(conversationTime(new Date(2025, 11, 2), now), '2025年12月2日');
  assert.equal(conversationTime('legacy-invalid-date', now), '');
});

test('the conversation shows centered time groups and distinct avatar-led message sides', () => {
  const rows = renderChatTimeline([
    line('one', 'bob', localTime(8, 0), '第一条'),
    line('two', 'alice', localTime(8, 5), '五分钟整'),
    line('three', 'bob', localTime(8, 10, 1), '超过五分钟')
  ], options);
  assert.deepEqual(rows.map(([key]) => key), ['time:one', 'message:one', 'message:two', 'time:three', 'message:three']);
  assert.match(rows[0][1], /class="chat-time-group"[^>]+>12月11日 08:00/);
  assert.match(rows[1][1], /class="message chat-message is-peer"[\s\S]*community-avatar[\s\S]*class="bubble">第一条/);
  assert.match(rows[2][1], /class="message chat-message is-me"[\s\S]*community-avatar[\s\S]*class="bubble">五分钟整/);
  assert.doesNotMatch(rows[1][1], /datetime=|message-meta/);
  const style = source('styles/collaboration.css');
  assert.match(style, /--chat-green:\s*#28543d/);
  assert.match(style, /\.chat-message\.is-me\s*\{\s*flex-direction:\s*row-reverse/);
  assert.match(style, /\.chat-message\.is-me \.bubble\s*\{[^}]*background:\s*var\(--chat-green\)/);
  assert.match(style, /\.chat-time-group\s*\{\s*align-self:\s*center/);
});

test('a new calendar day starts a new group after only one minute', () => {
  const rows = renderChatTimeline([
    line('late', 'bob', new Date(2026, 11, 10, 23, 59).toISOString(), '昨天'),
    line('early', 'bob', localTime(0, 0), '今天')
  ], options);
  assert.deepEqual(rows.map(([key]) => key), ['time:late', 'message:late', 'time:early', 'message:early']);
});

test('only allowlisted same-origin share routes become cards', () => {
  assert.deepEqual(parseChatShare('?view=work&id=MJ%3A2026.00001', origin), { view: 'work', id: 'MJ:2026.00001' });
  assert.deepEqual(parseChatShare(origin + '/?view=post&id=community-a', origin), { view: 'post', id: 'community-a' });
  assert.deepEqual(parseChatShare('/index.html?view=task&id=demand-1', origin), { view: 'task', id: 'demand-1' });
  assert.deepEqual(parseChatShare('?view=direct-help&target=bob&work=MJ%3A2026.00001', origin),
    { view: 'direct-help', target: 'bob', work: 'MJ:2026.00001' });
  for (const value of [
    'javascript:alert(1)', '//mijie.example/?view=post&id=hi', 'https://example.test/?view=post&id=hi',
    'https://user@mijie.example/?view=post&id=hi', 'http://mijie.example/?view=post&id=hi',
    '/api/private?view=post&id=hi', '/?view=post&id=hi#fragment', '/?view=post&id=hi&view=work',
    '/?view=work&id=hi&redirect=https://example.test', '/?view=rooms&room=private',
    '?view=work&id=%22%3E%3Cimg', '/\\mijie.example/?view=post&id=hi', '?view=post&id=hi&id=twice'
  ]) assert.equal(parseChatShare(value, origin), null, value);
  const markup = renderChatTimeline([line('share', 'bob', localTime(9, 2), '请看这篇\n原文链接：?view=post&id=community-a')], options).at(-1)[1];
  assert.match(markup, /class="bubble">请看这篇<[\s\S]*class="chat-share-card" data-route href="\?view=post&amp;id=community-a"/);
});

test('untrusted message, avatar fallback, file and help text stay escaped', () => {
  const attack = '<img src=x onerror="alert(1)">';
  const entries = [
    line('one', 'bob', localTime(9, 1), attack),
    line('two', 'bob', localTime(9, 2), 'javascript:alert(1)'),
    { id: 'file', roomId: 'room-a', senderId: 'alice', mode: 'standard', kind: 'file', createdAt: localTime(9, 3),
      file: { name: attack + '.txt', available: true, size: 1, retentionDays: 7, expiresAt: '2026-12-19' }, decoded: { status: 'ok' } },
    line('help', 'bob', localTime(9, 5), '【定向求助已接受】' + attack + ' · 预算 ¥12')
  ];
  const rows = renderChatTimeline(entries, { ...options, peer: { id: 'bob', name: attack, avatarUrl: 'https://other.example/avatar' },
    helps: [{ title: attack, box: 'sent' }] });
  const markup = rows.map(row => row[1]).join('');
  assert.match(markup, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(markup, /class="bubble">javascript:alert\(1\)<\/div>/);
  assert.match(markup, /href="\/api\/rooms\/room-a\/files\/file"/);
  assert.match(markup, /href="\?view=my-helps&amp;box=sent"/);
  assert.doesNotMatch(markup, /<img src=x|<[^>]+ onerror="|https:\/\/other\.example|href="javascript:/);
  assert.doesNotMatch(source('modules/chat-message-view.js'), /\.innerHTML|onclick\s*=/);
});

test('the mobile list and reply controls keep native navigation and composition safeguards', () => {
  const index = source('index.html');
  const app = source('app.js');
  const style = source('styles/collaboration.css');
  assert.match(index, /collaboration\.css\?v=\d+\.\d+\.\d+/);
  assert.match(index, /id="chat-mobile-back" href="\?view=rooms" aria-label="返回会话列表"><span aria-hidden="true">←/);
  assert.match(style, /@media \(width < 900px\)/);
  assert.match(style, /env\(safe-area-inset-bottom, 0px\)/);
  assert.match(app, /event\.shiftKey[\s\S]*event\.isComposing[\s\S]*event\.keyCode === 229/);
  assert.match(app, /!event\.repeat && !elements\.sendMessage\.disabled/);
  assert.match(app, /syncUrlState\("pushState"\)/);
  assert.doesNotMatch(app, /markAllRoomsRead|chatLog\.innerHTML/);
  assert.doesNotMatch(index, /onclick\s*=/);
});
