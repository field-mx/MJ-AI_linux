import {routeUrl} from './router.js';
export const escapeHtml=(v='')=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const h=escapeHtml;
export const link=(label,route,cls='')=>`<a class="${h(cls)}" data-route href="${h(routeUrl(route))}">${h(label)}</a>`;
export const button=(label,action,attrs='',cls='secondary-button')=>`<button type="button" class="${h(cls)}" data-action="${h(action)}" ${attrs}>${h(label)}</button>`;
export const money=n=>'¥'+Number(n||0).toLocaleString('zh-CN');
export function date(v){return v&&!Number.isNaN(Date.parse(v))?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'}).format(new Date(v)):'时间未提供';}
export function external(url,label){try{const u=new URL(url);if(u.protocol!=='https:')return h(label);return `<a href="${h(u.href)}" target="_blank" rel="noopener noreferrer">${h(label)} ↗</a>`;}catch{return h(label);}}
export function sourceFooter(meta,ids){const sources=(meta?.sourceStates||[]).filter(s=>!ids?.length||ids.includes(s.id));return `<details class="source-footer" data-source-card="content-sources"><summary>数据来源与更新时间</summary>${meta?.readError?`<p>${h(meta.readError)}</p>`:''}${sources.length?sources.map(s=>{const manual=s.accessMode==='manual'||s.adapter==='manual';return `<p>${external(s.homepageUrl,s.name)} · ${manual?'公开快照':s.status==='disabled'?'未启用':s.status==='stale'?'保留上次缓存':s.status==='ready'?'已核对':'待更新'}<br>${manual?'归档日期 '+date(s.lastSuccessAt):'最近核对 '+date(s.lastAttemptAt)+' · 最近成功 '+date(s.lastSuccessAt)}<br>${s.lastContentChangeAt?'最近更新 '+date(s.lastContentChangeAt):'暂无更新记录'}${s.rejectedCount?`<br>${h(s.rejectedCount)} 条异常日期内容已跳过`:''}</p>`;}).join(''):'<p>当前模块暂无外部来源记录。</p>'}<p>价格、能力与排名均按原来源口径展示，具体选型请结合实际场景核对。</p></details>`;}
export function empty(text,action='retry'){return `<div class="rd-empty"><strong>${h(text)}</strong>${action?button(action==='retry'?'重试':'清除筛选',action):''}</div>`;}
export function pageHeading(title,summary,back=true){return `<header class="rd-heading">${back?button('返回','back','','text-button'):''}<p class="eyebrow">觅解 AI · 资讯与任务协作</p><h1>${h(title)}</h1><p>${h(summary||'')}</p></header>`;}
export function pager(payload){return payload.total>payload.pageSize?`<nav class="rd-pagination" aria-label="分页">${button('上一页','page',`data-page="${payload.page-1}" ${payload.page<=1?'disabled':''}`)}<span>第 ${payload.page} 页 · 共 ${payload.total} 条</span>${button('下一页','page',`data-page="${payload.page+1}" ${payload.page*payload.pageSize>=payload.total?'disabled':''}`)}</nav>`:'';}
export const categoryLabels={quick:'快修',project:'大任务',qa:'AI知识答疑',unknown:'未分类'};
export const capabilityLabels={coding:'编程',frontend:'网页前端',backend:'后端开发',research:'科研辅助',image:'绘图'};
