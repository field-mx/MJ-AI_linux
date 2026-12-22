import {likeIcon, paintLike, toggleLike} from './like-button.js';

// Shared by the SPA and the CSP-isolated EasyWrite document.
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(className, text, action) {
  const node = el('button', className, text);
  node.type = 'button';
  if (action) node.addEventListener('click', action);
  return node;
}

function avatar(author) {
  const badge = el('span', 'wc-avatar', Array.from(author?.name || '访')[0]);
  badge.setAttribute('aria-hidden', 'true');
  if (/^\/api\/public\/community\/avatars\/[\w-]{1,64}\?v=[\w%.:~-]+$/.test(author?.avatarUrl)) {
    const img = el('img', 'wc-portrait');
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove(), {once:true});
    img.src = author.avatarUrl;
    badge.append(img);
  }
  return badge;
}

function relativeTime(date) {
  const seconds = Math.max(0, (Date.now() - Date.parse(date)) / 1000);
  for (const [unit, length] of [['年',31536000], ['个月',2592000], ['天',86400], ['小时',3600], ['分钟',60]]) {
    if (seconds >= length) return Math.floor(seconds / length) + ' ' + unit + '前';
  }
  return '刚刚';
}

export function mountWorkComments(root, workKey) {
  const base = '/api/public/works/' + encodeURIComponent(workKey) + '/comments';
  const controller = new AbortController();
  const {signal} = controller;
  const folded = new Set();
  const drafts = new Map();
  let viewer, busy = false, replyTo = null;
  const head = el('div', 'wc-head');
  const total = el('h2', 'wc-total', '评论');
  const label = el('label', 'wc-order', '排序方式');
  const sort = el('select', 'wc-sort');
  sort.append(new Option('最热', 'hot'), new Option('最新', 'newest'));
  label.append(sort);
  head.append(total, label);
  const status = el('div', 'wc-status');
  status.setAttribute('role', 'status');
  const slot = el('div', 'wc-start');
  const list = el('ol', 'wc-list');
  root.replaceChildren(head, slot, status, list);

  async function request(path, method = 'GET', data) {
    const options = {method, signal, credentials:'same-origin'};
    if (data) {
      options.headers = {'Content-Type':'application/json'};
      options.body = JSON.stringify(data);
    }
    const response = await fetch(base + path, options);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error || '操作失败，请重试');
    return json;
  }

  function login() {
    const trigger = document.querySelector('.global-dock .dock-login:not([hidden])');
    if (trigger) trigger.click();
    else location.assign('/?view=profile');
  }

  function compose(parent = null) {
    const key = parent?.id || '';
    const form = el('form', parent ? 'wc-inline' : 'wc-composer');
    const field = el('textarea', 'wc-input');
    field.autocomplete = 'off';
    field.placeholder = parent ? '回复 @' + (parent.author?.name || '用户') : '添加评论...';
    field.setAttribute('aria-label', field.placeholder);
    field.rows = 1;
    field.value = drafts.get(key) || '';
    const cancel = button('wc-cancel', '取消', () => {
      drafts.delete(key);
      if (parent) {
        replyTo = null;
        form.closest('.wc-row').querySelector('.wc-reply').focus({preventScroll:true});
        form.remove();
      } else {
        field.value = '';
        update();
        cancel.blur();
        form.classList.remove('wc-open');
      }
    });
    const send = button('wc-submit', parent ? '回复' : '评论');
    send.type = 'submit';
    function update() {
      const count = Array.from(field.value.trim()).length;
      send.disabled = !count;
      field.setCustomValidity(count > 1000 ? '评论最多 1000 字' : '');
      field.rows = Math.min(7, field.value.split('\n').length);
      if (field.value) drafts.set(key, field.value);
      else drafts.delete(key);
    }
    update();
    if (field.value || parent) form.classList.add('wc-open');
    field.addEventListener('input', update);
    field.addEventListener('focus', () => form.classList.add('wc-open'));
    field.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') cancel.click();
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !send.disabled) form.requestSubmit();
    });
    const controls = el('div', 'wc-controls');
    controls.append(cancel, send);
    const body = el('div', 'wc-editor');
    body.append(field, controls);
    form.append(avatar(viewer), body);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (busy || send.disabled) return;
      const payload = {body:field.value.trim()};
      if (parent) payload.parentId = key;
      field.readOnly = true;
      cancel.disabled = send.disabled = true;
      refresh(async () => {
        await request('', 'POST', payload);
        drafts.delete(key);
        field.value = '';
        if (parent) {
          replyTo = null;
          folded.delete(parent.rootId);
        }
      }).finally(() => {
        field.readOnly = cancel.disabled = false;
        update();
      });
    });
    return form;
  }

  function actions(comment, content) {
    const {id, liked, likeCount} = comment;
    const path = '/' + encodeURIComponent(id);
    const bar = el('div', 'wc-actions');
    const like = button('wc-like like-button', '', async event => {
      if (!viewer) return login();
      if (busy || signal.aborted) return;
      busy = sort.disabled = true;
      status.replaceChildren();
      try {
        // Keep the current comment, draft and animation mounted while saving.
        const result = await toggleLike(like, event, next => request(path + '/like', next ? 'POST' : 'DELETE'));
        if (!signal.aborted) {
          Object.assign(comment, result);
          like.setAttribute('aria-label', comment.liked ? '取消点赞' : '点赞');
        }
      } catch (error) {
        if (!signal.aborted) status.textContent = error.message;
      } finally {
        busy = sort.disabled = false;
      }
    });
    like.setAttribute('aria-label', liked ? '取消点赞' : '点赞');
    like.innerHTML = likeIcon + '<span data-like-count></span>';
    paintLike(like, liked, likeCount);
    const reply = button('wc-reply', '回复', () => {
      if (!viewer) return login();
      if (busy) return;
      root.querySelector('.wc-inline')?.remove();
      replyTo = id;
      const form = compose(comment);
      bar.after(form);
      form.querySelector('textarea').focus();
    });
    bar.append(like, reply);
    if (comment.canDelete) {
      const remove = button('wc-delete', '删除', () => {
        const confirm = button('wc-confirm', '确认删除', () => refresh(async () => {
          await request(path, 'DELETE');
          drafts.delete(id);
          if (replyTo === id) replyTo = null;
        }));
        const cancel = button('wc-keep', '取消', () => {
          confirm.replaceWith(remove);
          cancel.remove();
          remove.focus({preventScroll:true});
        });
        remove.replaceWith(confirm, cancel);
        confirm.focus({preventScroll:true});
      });
      bar.append(remove);
    }
    content.append(bar);
    if (replyTo === id) content.append(compose(comment));
  }

  function item(comment, depth) {
    const {id, author, deletedAt, replies, replyCount} = comment;
    const li = el('li', 'wc-item');
    li.dataset.commentId = id;
    li.dataset.depth = String(Math.min(depth, 3));
    const row = el('div', 'wc-row');
    const content = el('div', 'wc-content');
    const portrait = avatar(author);
    row.append(portrait, content);
    li.append(row);
    if (deletedAt) {
      portrait.textContent = '';
      content.append(el('p', 'wc-deleted', '该评论已删除'));
    } else {
      const byline = el('div', 'wc-byline');
      byline.append(el('strong', 'wc-author', author?.name || '用户'));
      if (comment.isWorkAuthor) byline.append(el('span', 'wc-badge', '创作者'));
      const time = el('time', 'wc-time', relativeTime(comment.createdAt));
      time.dateTime = comment.createdAt;
      byline.append(time);
      const body = el('p', 'wc-body');
      if (comment.replyToAuthor) body.append(el('span', 'wc-mention', '@' + comment.replyToAuthor.name + ' '));
      body.append(document.createTextNode(comment.body));
      content.append(byline, body);
      actions(comment, content);
    }
    if (replies.length) {
      const children = el('ol', 'wc-children');
      li.append(children);
      let fold;
      function sync() {
        const hidden = folded.has(id);
        children.hidden = hidden;
        row.classList.toggle('wc-branch', !hidden);
        if (fold) {
          fold.setAttribute('aria-expanded', String(!hidden));
          fold.textContent = (hidden ? '展开 ' : '收起 ') + replyCount + ' 条回复';
        }
      }
      if (!depth && replyCount > 2) {
        fold = button('wc-fold', '', () => {
          if (folded.has(id)) folded.delete(id);
          else folded.add(id);
          sync();
        });
        content.append(fold);
      } else folded.delete(id);
      sync();
      for (const child of replies) children.append(item(child, depth + 1));
    }
    return li;
  }

  async function refresh(change) {
    if (busy || signal.aborted) return;
    busy = sort.disabled = true;
    root.setAttribute('aria-busy', 'true');
    status.replaceChildren();
    let changed = false;
    try {
      if (change) {
        await change();
        changed = true;
      }
      const data = await request('?sort=' + sort.value);
      if (signal.aborted) return;
      if (viewer?.id !== data.viewer?.id) {
        drafts.clear();
        replyTo = null;
      }
      viewer = data.viewer;
      total.textContent = data.total + ' 条评论';
      slot.replaceChildren(viewer ? compose() : button('wc-login', '登录后参与评论', login));
      list.replaceChildren(...data.items.map(comment => item(comment, 0)));
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = changed ? '操作已完成，暂时无法更新列表。' : error.message;
      status.append(button('wc-reload', '刷新评论', () => refresh()));
    } finally {
      busy = sort.disabled = false;
      if (!signal.aborted) root.removeAttribute('aria-busy');
    }
  }

  sort.addEventListener('change', () => refresh());
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  }, {signal});
  refresh();
  return () => controller.abort();
}
