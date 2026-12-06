import {h,link,button,external,date} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
import {communityAvatar} from '../modules/community-avatar.js';
import {workTypeName} from '../modules/work-categories.js';
const validHttps=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const sections=[['works','AI 作品展示','worksCount'],['posts','发帖','postsCount'],['tasks','发布的任务','tasksCount'],['cases','解决的问题 / 形成的案例','casesCount']];
const tags=values=>(Array.isArray(values)?values:[]).map(value=>'<span class="creator-tag">'+h(value)+'</span>').join('');
function contentCard(item,kind){
 const target=kind==='works'?{view:'work',id:item.workCode||item.id}:kind==='posts'?{view:'post',id:item.id}:kind==='tasks'?{view:'task',id:item.id}:kind==='cases'&&item.detailAvailable!==false?{view:'case',id:item.id}:null;
 const title=item.title||item.name||'公开作品',summary=item.summary||item.excerpt||item.description||item.problem||'';
 const inlineDetails=kind==='cases'&&item.detailAvailable===false?[item.approach,item.outcome].filter(Boolean).map(text=>'<p>'+h(text)+'</p>').join(''):'';
 const workMeta=kind==='works'?`<p class="works-hub-card-tags">${item.workCode?`<span class="works-hub-tag work-code-mini">${h(item.workCode)}</span>`:''}${item.type?`<span class="works-hub-tag works-hub-tag-type">${h(workTypeName(item.type))}</span>`:''}</p>`:'';
 const cover=kind==='works'&&Array.isArray(item.coverImages)&&item.coverImages[0]?.url?`<img class="works-hub-card-cover" src="${h(item.coverImages[0].url)}" alt="${h(item.coverImages[0].alt||title)}" loading="lazy">`:'';
 return '<article class="creator-content-card">'+cover+workMeta+'<h3>'+(target?link(title,target):h(title))+'</h3>'+(summary?'<p>'+h(summary)+'</p>':'')+inlineDetails+
  (item.approvedAt||item.publishedAt||item.createdAt||item.updatedAt?'<time>'+h(date(item.approvedAt||item.publishedAt||item.createdAt||item.updatedAt))+'</time>':'')+'</article>';
}
export function renderCreatorProfileBody(payload,{viewerId}={}){
 const p=payload.creator,own=p.id===viewerId,attrs='data-id="'+h(p.id)+'"';
 return '<section class="creator-profile" data-creator-profile data-creator-id="'+h(p.id)+'">'+
  '<header class="creator-profile-header"><div class="creator-profile-avatar">'+communityAvatar({...p,name:p.name||'用户'})+'</div>'+
  '<div class="creator-profile-intro"><p class="creator-eyebrow">个人 IP 主页</p><h1>'+h(p.name)+'</h1>'+
  (p.company?'<p class="creator-company">'+h(p.company)+'</p>':'')+(p.headline?'<p class="creator-headline">'+h(p.headline)+'</p>':'')+
  '<div class="creator-tags">'+tags(p.skills)+tags(p.domains)+'</div>'+(p.bio?'<p class="creator-bio">'+h(p.bio)+'</p>':'')+
  '<div class="creator-links">'+(Array.isArray(p.links)?p.links:[]).flatMap(row=>{const url=validHttps(row.url);return url?[external(url,row.label||'个人网站')]:[];}).join('')+'</div>'+
  (p.joinedAt?'<p class="creator-joined">加入于 '+h(date(p.joinedAt))+'</p>':'')+'</div>'+
  '<div class="creator-profile-actions">'+(own?link('编辑我的个人 IP',{view:'provider-edit'},'primary-button')+button('复制主页链接','creator-copy',attrs,'secondary-button'):
   button('私信','creator-message',attrs,'primary-button')+button('找他求助','creator-message',attrs+' data-help="true"','secondary-button'))+'</div></header>'+
  '<nav class="creator-section-nav" aria-label="个人主页内容">'+sections.map(([id,title,count])=>'<a href="#creator-'+id+'"><strong>'+h(Number(p.stats?.[count])||0)+'</strong><span>'+h(title)+'</span></a>').join('')+'</nav>'+
  sections.map(([id,title])=>{const items=Array.isArray(payload[id])?payload[id]:[];return '<section class="creator-section" id="creator-'+id+'" tabindex="-1"><h2>'+h(title)+'</h2>'+
   (items.length?'<div class="creator-content-grid">'+items.map(item=>contentCard(item,id)).join('')+'</div>':'<p class="creator-empty">'+(id==='works'?(own?'你可以在这里展示自己的 AI 作品，'+link('立即上架作品',{view:'work-edit'},'text-button')+'。':'还没有公开作品。'):id==='posts'?'还没有公开帖子。':id==='tasks'?'还没有公开任务。':'还没有公开的解决案例。')+'</p>')+'</section>';}).join('')+'</section>';
}
export async function renderCreatorProfile(route,c){
 const id=route.id||c.user?.id;
 if(!id)return '<section class="rd-empty"><h1>个人主页地址缺少用户编号</h1>'+link('返回社区',{view:'community'},'secondary-button')+'</section>';
 try{return renderCreatorProfileBody(await c.get('/api/public/creators/'+encodeURIComponent(id)),{viewerId:c.user?.id});}
 catch(error){if(error.name==='AbortError')throw error;return '<section class="rd-empty" role="status"><h1>'+(error.status===404?'个人主页暂不可用':'个人主页读取失败')+'</h1>'+link('返回社区',{view:'community'},'secondary-button')+(error.status===404?'':button('重新读取','retry','','text-button'))+'</section>';}
}
export async function renderCreatorEdit(route,c){
 const {profile:p}=await c.get('/api/me/creator-profile');
 return '<section class="creator-editor"><header><p class="creator-eyebrow">个人 IP 主页</p><h1>编辑个人 IP 资料</h1></header>'+
  '<form id="creator-profile-form" class="portal-form"><label>一句话定位<input name="headline" maxlength="80" value="'+h(p?.headline||'')+'" placeholder="你擅长解决什么问题"></label>'+
  '<label>个人简介<textarea name="bio" maxlength="1000" rows="6">'+h(p?.bio||'')+'</textarea></label>'+
  '<label>技能标签<input name="skills" value="'+h(p?.skills?.join('，')||'')+'" placeholder="逗号分隔，最多 12 个"></label>'+
  '<label>擅长方向<input name="domains" value="'+h(p?.domains?.join('，')||'')+'" placeholder="逗号分隔，最多 8 个"></label>'+
  '<fieldset class="creator-editor-links"><legend>个人外链</legend>'+Array.from({length:4},(_,index)=>'<div><label>链接名称 '+(index+1)+'<input name="linkLabel'+index+'" maxlength="60" value="'+h(p?.links?.[index]?.label||'')+'"></label><label>HTTPS 地址<input name="linkUrl'+index+'" type="url" placeholder="https://" value="'+h(p?.links?.[index]?.url||'')+'"></label></div>').join('')+'</fieldset>'+
  '<p data-creator-save-status role="status"></p><div class="creator-profile-actions"><button class="primary-button" type="submit">保存个人 IP 资料</button>'+link('查看我的主页',{view:'creator',id:c.user.id},'secondary-button')+'</div></form></section>';
}
export async function openCreatorMessage(id,c,{help=false}={}){
 if(!c.user){c.creatorAuthenticate(id,help);return;}
 const body={targetUserId:id,...(help?{initialMessage:'你好，我看了你的个人主页，想向你求助一个问题，方便沟通一下吗？'}:{})};
 const {room}=await request('/api/me/direct-messages',{method:'POST',body:JSON.stringify(body)});
 await c.navigate({view:'rooms',room:room.id});
}
export async function handleCreatorAction(a,c){
 if(a.dataset.action==='creator-message'){if(a.disabled)return true;const help=a.dataset.help==='true';a.disabled=true;try{await openCreatorMessage(a.dataset.id,c,{help});}catch(error){if(error.status===401)c.creatorAuthenticate(a.dataset.id,help);else throw error;}finally{a.disabled=false;}return true;}
 if(a.dataset.action==='creator-copy'){
  const url=new URL(location.href);url.search='?view=creator&id='+encodeURIComponent(a.dataset.id);url.hash='';
  try{await navigator.clipboard.writeText(url.href);c.toast('主页链接已复制');}
  catch{c.showDialog('分享个人主页','<label>主页链接<input readonly value="'+h(url.href)+'"></label>');}
  return true;
 }
 return false;
}
export async function handleCreatorSubmit(form,c){
 if(form.id!=='creator-profile-form')return false;
 const fields=new FormData(form),split=name=>String(fields.get(name)||'').split(/[,，、]/).map(value=>value.trim()).filter(Boolean);
 const body={headline:fields.get('headline'),bio:fields.get('bio'),skills:split('skills'),domains:split('domains'),links:[]};
 for(let index=0;index<4;index++){const label=String(fields.get('linkLabel'+index)||'').trim(),url=String(fields.get('linkUrl'+index)||'').trim();if(label||url)body.links.push({label:label||'个人网站',url});}
 const submit=form.querySelector('[type=submit]'),status=form.querySelector('[data-creator-save-status]');submit.disabled=true;
 try{await request('/api/me/creator-profile',{method:'PUT',body:JSON.stringify(body)});status.textContent='个人 IP 资料已保存';c.toast('个人 IP 资料已保存');}
 catch(error){status.textContent=error.message;if(error.status===401)c.creatorEditAuthenticate?.();else throw error;}
 finally{submit.disabled=false;}
 return true;
}
