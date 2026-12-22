import {communityQuery,communityTopics} from '../modules/community-data.js';
import {routeUrl} from '../modules/router.js';
import {h} from '../modules/shared-ui.js';

export function renderCommunitySidebar(route){
 const inbox=route.view==='community-notifications',query=communityQuery(route);
 const sideLinks=[['我的帖子与草稿','my-posts'],['我的回复与草稿','my-replies'],['讨论通知','community-notifications']];
 const topics=[{id:'all',name:'推荐'},...communityTopics];
 const writeHref=routeUrl({view:'post-edit',topic:query.topic==='help'?'help':undefined});
 return `<aside class="community-sidebar">
   <div class="community-sidebar-intro"><div><h1 class="community-stream-heading">AI 社区</h1><p>分享做法，聊聊 AI 怎样解决实际问题。</p></div><a class="primary-button community-stream-write" data-route href="${h(writeHref)}"><span class="community-stream-write-icon" aria-hidden="true">+</span>发布笔记</a></div>
   <nav class="community-topics" aria-label="AI社区频道">${topics.map(t=>`<a data-route class="community-topic-link${!inbox&&query.topic===t.id?' is-active':''}" href="${h(postChannelHref(t.id,query,route))}"${!inbox&&query.topic===t.id?' aria-current="page"':''}>${h(t.name)}</a>`).join('')}</nav>
   <details class="community-my-links"${inbox?' open':''}><summary>我的社区</summary><nav aria-label="我的社区">${sideLinks.map(([name,view])=>`<a class="text-button" data-route href="${h(routeUrl({view}))}"${route.view===view?' aria-current="page"':''}>${h(name)}</a>`).join('')}</nav></details>
  </aside>`;
}

export function communityFilterHref({q,topic,format,limit,sort,tag}){
 const params=new URLSearchParams({view:'community'});if(q)params.set('q',q);if(topic&&topic!=='all')params.set('topic',topic);if(limit)params.set('limit',limit);if(format&&format!=='all')params.set('format',format);if(sort&&sort!=='latest')params.set('sort',sort);if(tag)params.set('tag',tag);return '?'+params;
}
function postChannelHref(topic,query,route){return communityFilterHref({...route,q:query.q,topic,format:query.format,sort:query.sort,tag:query.tag});}
