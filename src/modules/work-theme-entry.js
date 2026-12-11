import {easyWriteTool} from './builtin-tools.js';
import {h, link} from './shared-ui.js';

const label = '装修作品页';

export function renderWorkThemeEntry(item) {
  if (item.id === easyWriteTool.id && item.builtinTool === true) {
    return `<a href="${easyWriteTool.url}?customize=1" class="secondary-button work-theme-entry">${label}</a>`;
  }
  return link(label, {view: 'work', id: item.workCode || item.id, customize: 1,
    ...(item.status && item.status !== 'published' ? {draft: 1} : {})}, 'secondary-button work-theme-entry');
}

export function ownedEasyWrite(trial, viewerId) {
  return trial?.canConfigure === true && trial.viewerId === viewerId && trial.author?.id === viewerId
    ? {...easyWriteTool, builtinTool: true} : null;
}

export function renderProfileThemeWorks(items) {
  return `<h2>我的作品装修</h2><div class="profile-theme-work-list">${items.map(item =>
    `<article><h3>${h(item.title)}</h3>${renderWorkThemeEntry(item)}</article>`).join('')}</div>`;
}
