import {imagePicker,imagePreview,commentThumbnails,mountCommentImages,mountCommentLightbox,pendingImages} from './comment-images.js';
import {likeIcon,paintLike,playLike} from './like-button.js';
import {request} from './api-client.js';
import {articlePath,loadArticleInteractions,setArticleBookmark} from './article-bookmarks.js';
import {clientId} from './client-id.js';
import {communityAvatar} from './community-avatar.js';
import {mobileReaderHeader,mobileReaderQuick,mobileReaderReaction,mountMobileReaderShell,revealReaderComments,sourceIdentity} from './mobile-reader-shell.js';
import {date,external,h} from './shared-ui.js';

function commentRow(item,authorId){
  if(item.deleted)return '<article class="mobile-comment-row mobile-comment-deleted">该评论已删除</article>';
  const label=item.author.id===authorId?'<span class="community-author-tag">作者</span>':'';
  return `<article class="mobile-comment-row" data-article-comment="${h(item.id)}" tabindex="-1">
    <p class="community-reply-author">${communityAvatar(item.author)}<strong>${h(item.author.name)}</strong>${label}</p>
    <div class="community-body">${h(item.body)}</div>${commentThumbnails(item.images)}
    <div class="comment-meta-row">
      <p class="community-date"><time datetime="${h(item.createdAt)}">${h(date(item.createdAt))}</time></p>
      <div class="portal-actions">
        ${item.replyToId?'': '<button type="button" class="text-button" data-article-action="reply">回复</button>'}
        ${item.canDelete?'<button type="button" class="text-button" data-article-action="delete">删除</button>':''}
      </div>
    </div>
    <button type="button" class="text-button mobile-comment-like like-button" data-article-action="comment-like" aria-pressed="${h(item.liked)}" aria-label="给评论点赞">${likeIcon}<span data-mobile-count data-like-count>${h(item.likeCount)}</span></button>
  </article>`;
}

function comments(items,authorId) {
  if(!items.length)return '<p class="mobile-reader-empty">暂时没有评论</p>';
  return items.map(item=>`<div class="mobile-comment-group">
    ${commentRow(item,authorId)}
    ${item.replies.length?`<details class="mobile-comment-thread" data-article-thread="${h(item.id)}">
      <summary>查看 ${h(item.replies.length)} 条回复</summary>
      ${item.replies.map(child=>commentRow(child,authorId)).join('')}
    </details>`:''}
  </div>`).join('');
}

function articleRepostButton(){
  return `<button type="button" class="text-button mobile-reader-reaction" data-article-action="repost" data-reaction-kind="repost" aria-label="转发"><svg class="xhs-icon community-repost-icon" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M14 5l7 6.5-7 6.5v-4C8.5 14 5.2 15.8 3 19c.8-5.5 4.2-9.5 11-10V5Z"/></svg></button>`;
}

export function renderArticleReader(article,{identity,content,media,interactions,user,closed=false,backControl=''}){
  const author=identity?.creator, title=article.displayTitle;
  const follow=author&&author.id!==user?.id?`<button class="community-follow-button" type="button" data-article-action="follow" data-follow-id="${h(author.id)}" aria-pressed="${h(identity.following)}">${identity.following?'已关注':'关注'}</button>`:'';
  const state=interactions||{likeCount:0,bookmarkCount:0,commentCount:0,comments:[]};
  const source=article.sourceName||article.authorName||'AI 资讯';
  const {publishedAt}=article;
  const aspect=article.cover?.width&&article.cover?.height&&article.cover.width>article.cover.height*1.08?'landscape':'portrait';
  const originalUrl=article.canonicalUrl&&/^https:\/\//i.test(article.canonicalUrl)?article.canonicalUrl:'';
  const publishedText=publishedAt?(article.selection?h(publishedAt):h(date(publishedAt))):'';
  const readingMinutes=Number(article.charCount)>0?Math.max(1,Math.round(Number(article.charCount)/450)):0;
  const points=Array.isArray(article.highlights)?article.highlights.map(s=>String(s||'').trim()).filter(Boolean).slice(0,3):[];
  const keypointsHtml=points.length>=2?`<section class="article-keypoints" aria-label="要点"><h2 class="article-keypoints-title">要点</h2><ul class="article-keypoints-list">${points.map(p=>`<li>${h(p)}</li>`).join('')}</ul></section>`:'';
  return `<div class="article-reader-shell" data-mobile-reader data-article-reader data-reader-aspect="${aspect}" data-article-closed="${h(closed)}" data-article-author="${h(author?.id||'')}" data-article-available="${h(Boolean(interactions))}">
    <header class="mobile-reader-header">${mobileReaderHeader(sourceIdentity(source,author),follow)}</header>
    <div class="article-reader-main">
      ${backControl?`<div class="article-reader-back">${backControl}</div>`:''}
      <header class="article-reader-header">
        <h1>${h(title)}</h1>
        <div class="article-reader-byline">
          <span class="article-reprint">转载 · ${h(source)}</span>
          ${publishedText?`<time datetime="${h(publishedAt)}">${publishedText}</time>`:''}
          ${readingMinutes?`<span class="article-reading-time">约 ${readingMinutes} 分钟</span>`:''}
          ${originalUrl?`<a class="article-original-link" href="${h(originalUrl)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>`:''}
          ${follow}
        </div>
      </header>
      ${media?`<div class="article-reader-media">${media}</div>`:''}
      ${keypointsHtml}
      <article class="article-prose">${content}</article>
    </div>
    ${closed?'':`<aside class="article-reader-comments" aria-labelledby="article-comments-heading">
      <header class="article-comments-head">
        <h2 id="article-comments-heading" tabindex="-1">共 <span data-article-comment-total>${h(state.commentCount)}</span> 条评论</h2>
      </header>
      <div class="article-comments-scroll">
        <button type="button" class="xhs-comment-quick" data-composer-trigger>${communityAvatar({...user,name:user?.name||'我'})}<span>有话要说，快来评论</span></button>
        <p class="mobile-reader-notice" data-article-notice role="status">${interactions?'':'互动暂时无法读取。'}</p>
        <button class="text-button" type="button" data-article-action="retry"${interactions?' hidden':''}>重新读取</button>
        <div data-article-comments>${interactions?comments(state.comments,author?.id):''}</div>
      </div>
      <footer class="article-comments-footer xhs-composer-footer" data-composer-footer data-composer-expanded="false" data-composer-empty="true">
        <div class="xhs-composer-collapsed">
          <button type="button" class="xhs-composer-pill" data-composer-trigger aria-label="写评论">${communityAvatar({...user,name:user?.name||'我'})}<svg class="xhs-pencil-icon" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg><span class="xhs-composer-pill-label">说点什么…</span></button>
          <div class="xhs-composer-reactions">
            ${mobileReaderReaction('like',state.likeCount,Boolean(state.liked))}
            ${mobileReaderReaction('bookmark',state.bookmarkCount,Boolean(state.bookmarked))}
            ${mobileReaderReaction('comment',state.commentCount)}
            ${articleRepostButton()}
          </div>
        </div>
        <form class="mobile-reader-compose xhs-composer-expanded" data-article-comment-form>
          <p class="mobile-reader-reply-target" data-article-reply-target hidden><span></span><button type="button" data-article-action="clear-reply" aria-label="取消回复对象">×</button></p>
          ${imagePreview}
          <label class="xhs-composer-field"><span class="sr-only">公开评论</span><textarea name="body" maxlength="2000" rows="2" enterkeyhint="send" placeholder="说点什么…"></textarea></label>
          <div class="xhs-composer-actions">
            <div class="comment-pick-group"><button type="button" class="xhs-at-btn" data-composer-at aria-label="提及用户">@</button>${imagePicker}</div>
            <div class="xhs-composer-submit-group">
              <button type="button" class="xhs-cancel-btn" data-composer-cancel>取消</button>
              <button class="primary-button xhs-send-btn" type="submit" aria-label="发送公开评论">发送</button>
            </div>
          </div>
        </form>
      </footer>
    </aside>`}
  </div>`;
}

export const renderArticleMobile = renderArticleReader;

export function mountArticleReader(root,c,route,signal){
  const reader=root.querySelector('[data-article-reader]');
  if(!reader)return;
  reader.addEventListener('error',e=>{
    const img=e.target;
    if(img?.tagName==='IMG'){
      img.hidden=true;
      const figure=img.closest('.article-inline-figure,.article-reader-media');
      if(figure)figure.hidden=true;
    }
  },{capture:true,signal});
  mountMobileReaderShell(reader,c,route,signal);
  const form=reader.querySelector('[data-article-comment-form]');
  if(!form)return;
  const body=form.elements.body,notice=reader.querySelector('[data-article-notice]');
  const replies=reader.querySelector('[data-article-comments]'),retry=reader.querySelector('[data-article-action="retry"]');
  const heading=reader.querySelector('#article-comments-heading'),path=articlePath(route.id);
  const findAll=action=>[...reader.querySelectorAll(`[data-article-action="${action}"]`)];
  const find=(action,id)=>[...reader.querySelectorAll('[data-article-action]')].find(button=>
    button.dataset.articleAction===action&&(!id||button.closest('[data-article-comment]')?.dataset.articleComment===id));
  let busy=false,replyToId=null,lastSubmission=null;
  const active=()=>!signal.aborted&&c.route===route;
  const setNotice=message=>{notice.textContent=message;};
  const say=message=>{setNotice(message);c.toast(message);};
  const currentIntention=(action,fields={})=>({action,route,...fields});
  const realUser=()=>Boolean(c.user&&!c.user.isDemo);
  function paint(button,selected,count){
    const action=button?.dataset?.articleAction;
    const targets=action==='like'||action==='bookmark'?findAll(action):[button];
    for(const target of targets){
      if(!target)continue;
      if(action!=='bookmark'){paintLike(target,selected,count);continue;}
      target.setAttribute('aria-pressed',String(selected));
      const value=target.querySelector('[data-mobile-count]');
      if(value)value.textContent=count;
    }
  }
  const isReaction=action=>['like','bookmark','comment-like'].includes(action);
  const inflight=new Set();
  // The serialized comment reload must not overwrite reactions started before or during it.
  let preserve=null;
  async function react(button,intent,selected,method){
    const {action,id}=intent;
    if(inflight.has(button))return;
    const was=button.getAttribute('aria-pressed')==='true';
    const count=Number(button.querySelector('[data-mobile-count]').textContent);
    const bookmark=action==='bookmark';
    inflight.add(button);
    preserve?.add(button);
    button.setAttribute('aria-busy','true');
    paint(button,selected,Math.max(0,count+Number(selected)-Number(was)));
    if(!bookmark&&was!==selected)playLike(button,selected);
    try{
      const result=bookmark?await setArticleBookmark(c.user,route.id,selected,signal)
        :await request(path+(id?'/comments/'+encodeURIComponent(id):'')+'/like',{method,signal});
      if(!active())return;
      const state=bookmark?result.bookmarked:result.liked;
      const total=bookmark?result.bookmarkCount:result.likeCount;
      if(typeof state!=='boolean'||!Number.isSafeInteger(total)||total<0)throw Error('互动数据异常');
      paint(button,state,total);
    }catch(error){
      if(!active())return;
      paint(button,was,count);
      if(error.status===401)c.mobileReaderAuthenticate(intent,c.user.id);
      else c.toast('操作失败，请稍后重试');
    }finally{
      button.removeAttribute('aria-busy');
      inflight.delete(button);
    }
  }
  function syncAspect(img){
    if(img?.naturalWidth>0&&img?.naturalHeight>0){
      reader.dataset.readerAspect=img.naturalWidth>img.naturalHeight*1.08?'landscape':'portrait';
    }
    const dialog=reader.closest('.card-reader-dialog');
    if(dialog&&reader.dataset.readerAspect)dialog.dataset.readerAspect=reader.dataset.readerAspect;
  }
  const coverImg=reader.querySelector('.article-reader-media img');
  syncAspect(coverImg?.complete&&coverImg.naturalWidth?coverImg:null);
  reader.addEventListener('load',event=>{
    if(event.target.matches?.('.article-reader-media img'))syncAspect(event.target);
  },{signal,capture:true});
  const footer=reader.querySelector('[data-composer-footer]');
  const setExpanded=(expanded)=>{
    if(!footer)return;
    footer.dataset.composerExpanded=String(expanded);
    if(expanded)body.focus({preventScroll:true});
  };
  mountCommentLightbox(reader,signal);
  const pictures=mountCommentImages(form,signal,c.user?.id,[],()=>syncEmpty());
  const syncEmpty=()=>{
    if(footer)footer.dataset.composerEmpty=String(pictures.uploading||!body.value.trim()&&!pictures.ids.length);
    const submit=form.querySelector?.('[type="submit"]');
    if(submit)submit.disabled=pictures.uploading||busy;
  };
  syncEmpty();
  body.addEventListener('input',syncEmpty,{signal});
  function selectReply(id){
    const target=form.querySelector('[data-article-reply-target]');
    const author=id&&find('reply',id)?.closest('[data-article-comment]')?.querySelector('strong');
    if(id&&!author){say('这条评论已无法回复');return false;}
    replyToId=id||null;
    target.hidden=!id;
    target.querySelector('span').textContent=id?'回复 @'+author.textContent:'';
    if(id)setExpanded(true);
    else if(footer?.dataset.composerExpanded==='true')body.focus({preventScroll:true});
    return true;
  }
  async function refresh({showComment=null,thread=null}={}){
    preserve=new Set(inflight);
    try{
      const data=await loadArticleInteractions(route.id,c.user,signal);
      if(!active())return false;
      reader.dataset.articleAvailable='true';retry.hidden=true;
      const like=find('like'),bookmark=find('bookmark');
      if(!preserve.has(like))paint(like,data.liked,data.likeCount);
      if(!preserve.has(bookmark))paint(bookmark,data.bookmarked,data.bookmarkCount);
      reader.querySelector('[data-article-comment-total]').textContent=data.commentCount;
      for(const btn of [...findAll('focus'),...findAll('comment')])btn.querySelector('[data-mobile-count]').textContent=data.commentCount;
      const open=new Set([...replies.querySelectorAll('details[open]')].map(node=>node.dataset.articleThread));
      if(thread)open.add(thread);
      const retained=new Map();
      for(const button of preserve){
        const id=button.closest('[data-article-comment]')?.dataset.articleComment;
        if(id)retained.set(id,button);
      }
      replies.innerHTML=comments(data.comments,reader.dataset.articleAuthor);
      for(const button of findAll('comment-like')){
        const previous=retained.get(button.closest('[data-article-comment]').dataset.articleComment);
        if(previous)button.replaceWith(previous);
      }
      for(const node of replies.querySelectorAll('details'))node.open=open.has(node.dataset.articleThread);
      if(showComment){
        const posted=[...replies.querySelectorAll('[data-article-comment]')].find(node=>node.dataset.articleComment===showComment);
        body.blur();
        (posted||heading)?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      }
      setNotice('');
      return true;
    }catch(error){
      if(active()){retry.hidden=false;setNotice('互动暂时无法读取。');}
      return false;
    }finally{preserve=null;}
  }
  async function mutate(intent){
    const {action,id}=intent;
    const button=find(action,id);
    if(!active()||(busy&&!isReaction(action)))return;
    if(action==='retry'){busy=true;try{await refresh();}finally{busy=false;}return;}
    if(action==='reply'){selectReply(id);return;}
    if(action==='focus'){body.focus({preventScroll:true});return;}
    if(!realUser()){c.mobileReaderAuthenticate(intent);return;}
    if(action!=='follow'&&reader.dataset.articleAvailable!=='true'){
      say('请重新读取互动后再操作');return;
    }
    if(action==='send'&&intent.replyToId&&!find('reply',intent.replyToId)){
      say('回复目标已不可用，评论内容已保留');return;
    }
    if(action!=='send'&&!button)return;
    const selected=intent.selected??button?.getAttribute('aria-pressed')!=='true';
    const method=selected?'POST':'DELETE';
    if(isReaction(action))return react(button,intent,selected,method);
    if(action==='send'){
      setNotice('');
      const doc=reader.ownerDocument;
      const prevBody=body.value,prevReplyToId=intent.replyToId||null;
      const tempId='temp-'+intent.requestId;
      const optItem={
        id:tempId,
        author:{id:c.user.id,name:c.user.name||'我',avatarUrl:c.user.avatarUrl||''},
        body:intent.body,images:pendingImages(intent.imageIds),
        createdAt:new Date().toISOString(),
        liked:false,
        likeCount:0,
        replyToId:prevReplyToId,
        canDelete:true,
      };
      const tpl=doc.createElement('template');
      tpl.innerHTML=commentRow(optItem,reader.dataset.articleAuthor);
      const optNode=tpl.content.firstElementChild;
      optNode.classList.add('is-just-posted');
      let insertedGroup=null,createdThread=null,emptyNode=null;
      if(prevReplyToId){
        const parentRow=[...replies.querySelectorAll('[data-article-comment]')].find(n=>n.dataset.articleComment===prevReplyToId);
        const parentGroup=parentRow?.closest('.mobile-comment-group');
        if(parentGroup){
          let threadEl=parentGroup.querySelector('.mobile-comment-thread');
          if(!threadEl){
            threadEl=doc.createElement('details');
            threadEl.className='mobile-comment-thread';
            threadEl.dataset.articleThread=prevReplyToId;
            threadEl.innerHTML='<summary>展开 1 条回复</summary>';
            parentGroup.append(threadEl);
            createdThread=threadEl;
          }
          threadEl.open=true;
          threadEl.append(optNode);
        }else{
          replies.prepend(optNode);
        }
      }else{
        emptyNode=replies.querySelector('.mobile-reader-empty');
        if(emptyNode)emptyNode.remove();
        insertedGroup=doc.createElement('div');
        insertedGroup.className='mobile-comment-group';
        insertedGroup.append(optNode);
        replies.prepend(insertedGroup);
      }
      const totalEl=reader.querySelector('[data-article-comment-total]');
      const deltaCount=d=>{
        if(totalEl)totalEl.textContent=String(Math.max(0,(Number(totalEl.textContent)||0)+d));
        for(const btn of [...findAll('focus'),...findAll('comment')]){
          const n=btn.querySelector('[data-mobile-count]');
          if(n)n.textContent=String(Math.max(0,(Number(n.textContent)||0)+d));
        }
      };
      deltaCount(1);
      busy=true;form.inert=true;pictures.replace([]);
      body.value='';lastSubmission=null;syncEmpty();
      selectReply(null);
      setExpanded(false);
      body.blur();
      optNode.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      try{
        const {item}=await request(path+'/comments',{method:'POST',headers:{'Idempotency-Key':intent.requestId},
          body:JSON.stringify({body:intent.body,...(intent.imageIds?.length?{imageIds:intent.imageIds}:{}),...(prevReplyToId?{replyToId:prevReplyToId}:{})}),signal});
        if(!active())return;
        if(optNode.isConnected)optNode.dataset.articleComment=item.id;
        c.toast('评论已发布');
      }catch(error){
        if(!active())return;
        if(insertedGroup)insertedGroup.remove();
        else optNode.remove();
        if(createdThread&&!createdThread.querySelector('[data-article-comment]'))createdThread.remove();
        if(emptyNode&&!replies.querySelector('.mobile-comment-group'))replies.append(emptyNode);
        deltaCount(-1);
        pictures.replace(intent.imageIds||[]);lastSubmission=intent;
        body.value=prevBody;syncEmpty();
        if(prevReplyToId)selectReply(prevReplyToId);
        setExpanded(true);
        if(error.status===401)c.mobileReaderAuthenticate(intent,c.user.id);
        else say(error.message||'评论发布失败，内容已恢复');
      }finally{
        if(active()){busy=false;form.inert=false;syncEmpty();}
      }
      return;
    }
    busy=true;
    if(button)button.disabled=true;
    const send=form.querySelector('[type="submit"]');
    send.disabled=true;body.readOnly=true;
    try{
      if(action==='delete'){
        await request(path+'/comments/'+encodeURIComponent(id),{method:'DELETE',signal});
        if(active()){await refresh();if(active())c.toast('评论已删除');}
      }else if(action==='follow'){
        const result=await request('/api/me/follows/'+encodeURIComponent(button.dataset.followId),{method,signal});
        if(active()){button.setAttribute('aria-pressed',String(result.following));button.textContent=result.following?'已关注':'关注';}
      }
    }catch(error){
      if(!active())return;
      if(error.status===401)c.mobileReaderAuthenticate(intent,c.user.id);
      else say(error.message||'操作暂时失败');
    }finally{
      busy=false;send.disabled=false;body.readOnly=false;
      if(button)button.disabled=false;
    }
  }
  reader.addEventListener('click',event=>{
    if(event.target.closest('[data-composer-trigger]')||event.target.closest('[data-mobile-comment-entry]')){
      if(!realUser()){c.mobileReaderAuthenticate(currentIntention('focus'));return;}
      setExpanded(true);return;
    }
    if(event.target.closest('[data-composer-cancel]')){
      selectReply(null);setExpanded(false);body.blur();return;
    }
    if(event.target.closest('[data-composer-at]')){
      const pos=typeof body.selectionStart==='number'?body.selectionStart:body.value.length;
      const end=typeof body.selectionEnd==='number'?body.selectionEnd:pos;
      body.value=body.value.slice(0,pos)+'@'+body.value.slice(end);
      body.focus({preventScroll:true});
      body.setSelectionRange?.(pos+1,pos+1);
      syncEmpty();
      return;
    }
    const button=event.target.closest('[data-article-action]');
    if(!button||(busy&&!isReaction(button.dataset.articleAction)))return;
    const {articleAction:action}=button.dataset;
    const id=button.closest('[data-article-comment]')?.dataset.articleComment;
    if(action==='comment'){revealReaderComments(heading);if(realUser())setExpanded(true);return;}
    if(action==='repost'){
      const url=new URL(location.href);url.search='';url.searchParams.set('view','article');url.searchParams.set('id',route.id);url.hash='';
      if(navigator.share)navigator.share({title:reader.querySelector('h1')?.textContent||'觅解 AI 资讯',url:url.href}).catch(()=>{});
      else if(navigator.clipboard?.writeText)navigator.clipboard.writeText(url.href).then(()=>c.toast('已复制资讯链接')).catch(()=>c.toast('请复制地址栏链接分享'));
      else c.toast('请复制地址栏链接分享');
      return;
    }
    if(action==='clear-reply'){selectReply(null);return;}
    if(action==='delete'&&!window.confirm('确认删除这条评论吗？'))return;
    const intent=currentIntention(action,{id,selected:button.getAttribute('aria-pressed')!=='true'});
    if(action==='reply'&&!realUser()){c.mobileReaderAuthenticate({...intent,body:body.value});return;}
    void mutate(intent);
  },{signal});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const value=body.value.trim();
    if(busy||pictures.uploading)return;
    const imageIds=[...pictures.ids];
    if(!value&&!imageIds.length){say('请输入评论或添加图片');return;}
    const requestId=lastSubmission?.body===value&&lastSubmission.replyToId===replyToId&&JSON.stringify(lastSubmission.imageIds||[])===JSON.stringify(imageIds)?lastSubmission.requestId:clientId();
    lastSubmission=currentIntention('send',{body:value,replyToId,requestId,imageIds});
    void mutate(lastSubmission);
  },{signal});
  body.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&footer?.dataset.composerExpanded==='true'){
      event.preventDefault();event.stopPropagation();setExpanded(false);body.blur();return;
    }
    if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){
      event.preventDefault();form.requestSubmit();
    }
  },{signal});
  reader.addEventListener('mobile-reader-resume',event=>{
    const intent=event.detail;
    if(typeof intent.body==='string')body.value=intent.body;
    if(intent.action==='send'&&intent.replyToId)selectReply(intent.replyToId);
    if(intent.action==='send'){lastSubmission=intent;pictures.replace(intent.imageIds||[]);}
    void mutate(intent);
  },{signal});
}
