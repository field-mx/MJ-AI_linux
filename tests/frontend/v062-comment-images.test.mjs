import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderReplyComposer,replyRow} from '../../src/pages/community-discussion.js';
import {renderArticleReader,mountArticleReader} from '../../src/modules/article-reader.js';
import {commentThumbnails,pendingImages,mountCommentLightbox} from '../../src/modules/comment-images.js';
import {newReplyDraft,prepareReplyPublication,canFinalizeReply} from '../../src/modules/community-reply-drafts.js';

const user={id:'owner',name:'读者'}, route={id:'post',view:'community-post'};
const when='2026-01-01T00:00:00Z';
const item={id:'example',author:user,body:'',publishedAt:when,createdAt:when,updatedAt:when,
  replies:[],images:[{id:'photo',url:'/api/public/community/media/photo'}]};
const source=file=>readFileSync(new URL('../../src/'+file,import.meta.url),'utf8');

test('community and news render pure images, a removable preview above the textarea and a multiple picker beside @',()=>{
 const draft={...newReplyDraft(user.id,route.id),imageIds:['photo']};
 const composer=renderReplyComposer(route,{user,replyWriter:{ownerId:user.id,draft}});
 const article=renderArticleReader({id:'news',displayTitle:'资讯'},{user,content:'正文',media:'',
  interactions:{comments:[item],commentCount:1,likeCount:0,bookmarkCount:0}});
 for(const html of [composer,article]){
  assert.match(html,/data-comment-previews[\s\S]+<textarea(?![^>]*required)[\s\S]+data-composer-at[\s\S]+data-comment-pick/);
  assert.match(html,/accept="image\/jpeg,image\/png,image\/webp,image\/gif" multiple hidden/);
 }
 for(const html of [replyRow(item,route,user.id),article]){
  assert.match(html,/data-comment-zoom[^>]*><img src="\/api\/public\/community\/media\/photo"/);
 }
 assert.equal(commentThumbnails([{id:'photo',url:'https://other.test/secret'}]),'');
 assert.match(commentThumbnails(pendingImages(['photo'])),/\/api\/me\/community\/media\/photo/);
 const prepared=prepareReplyPublication(draft);
 assert.deepEqual(prepared.payload.imageIds,['photo']);
 const returned={...draft,authorId:user.id,version:1,status:'published',isPublic:true};
 assert.equal(canFinalizeReply(draft,draft,returned),true);
 assert.equal(canFinalizeReply(draft,{...draft,imageIds:[]},returned),false);
 const code=source('modules/community-discussion.js');
 assert.match(code,/images:pendingImages\(sent.imageIds\)[\s\S]*replies.prepend\(insertedGroup\)[\s\S]*?await request\([\s\S]*?pictures.replace\(sent.imageIds/);
 assert.match(source('styles/community.css'),/\.comment-thumbnails>button\{border:0!important;box-shadow:none!important/);
 assert.match(source('styles/mobile-reader.css'),/\.comment-pick-group/);
 assert.ok(source('styles/mobile-reader.css').includes(':not(:has([data-comment-previews] img))'));
});

test('desktop article and community comment containers preserve the 44px avatar and like gutters',()=>{
 const css=source('styles/community.css');
 assert.match(css,/\.mobile-comment-row\s*\{[^}]*padding:\s*12px 44px 10px 44px/);
 assert.doesNotMatch(css,/(?:\.article-comments-scroll \.mobile-comment-row|\.community-reply-group \.community-reply)\s*\{[^}]*padding(?:-inline|-left)?:/);
});

test('immediate deletion invalidates the optimistic reply snapshot and readers use contrasting notifications',()=>{
 const sourceCode=source('modules/community-discussion.js');
 assert.match(sourceCode,/replyMarkup=replies.innerHTML;[^{}]+signature=null;\s*c.refreshDiscussionBadge/);
 assert.match(sourceCode,/replyDelete.dataset.replyDelete[\s\S]*?signature=null;replyMarkup=null;[\s\S]*?await read\(\)/);
 const css=source('styles/community.css');
 assert.match(css,/body:has\(\[data-mobile-reader\]\) \.toast:not\(\.error\)[^{]+\{\s*color: var\(--site-surface\);\s*background: var\(--site-text\)/);
 assert.ok(css.includes('body:has([data-mobile-reader]) .toast:not(:last-child)'));
 assert.ok(source('styles/mobile-reader.css').includes('[data-mobile-reader]) .comment-pick-group'));
});

const target=()=>({events:{},addEventListener(type,fn){this.events[type]=fn;}});
test('modal lightbox traps Escape, backdrop and close clicks, and follows reader disposal',()=>{
 const controller=new AbortController();
 let dialog;
 const root={...target(),ownerDocument:{
  body:{append(node){dialog=node;}},
  createElement:()=>({...target(),setAttribute(){},focus(){},append(image,close){this.image=image;this.dismiss=close;},
   showModal(){this.open=true;},close(){this.open=false;},remove(){this.gone=true;}})
 }};
 const thumb={querySelector:()=>({cloneNode:()=>({src:item.images[0].url})})};
 const ev={target:{closest:()=>thumb},preventDefault(){},stopPropagation(){this.stopped=true;}};
 mountCommentLightbox(root,controller.signal);
 for(const method of ['escape','backdrop','button','cancel','abort']){
  root.events.click(ev);
  assert.equal(dialog.open,true);
  assert.equal(dialog.image.src,item.images[0].url);
  dialog.events.click({...ev,target:dialog.image});
  assert.equal(dialog.open,true);
  const close={...ev,stopped:false,key:'Escape',target:method==='button'?dialog.dismiss:dialog};
  if(method==='abort')controller.abort();
  else {
   dialog.events[method==='escape'?'keydown':method==='cancel'?'cancel':'click'](close);
   assert.equal(close.stopped,true);
  }
  assert.equal(dialog.gone,true);
  assert.equal(dialog.open,false);
 }
});

test('pasted images send synchronously, block duplicate sends, then restore and retry with the same key on failure',async t=>{
 const later=()=>new Promise(resolve=>setImmediate(resolve));
 const globals={matchMedia:()=>({matches:true}),Image:class{naturalWidth=1;naturalHeight=1;async decode(){}},
  FileReader:class{readAsDataURL(){this.result='data:image/gif;base64,AAAA';this.onload();}}};
 for(const [key,value] of Object.entries(globals)){
  const old=globalThis[key];globalThis[key]=value;
  t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old;});
 }
 const pending=[],rows=[],templates=[];
 t.mock.method(globalThis,'fetch',async(path,options)=>{
  if(path.endsWith('/comment-images'))return Response.json({image:{id:'photo',url:'/api/me/community/media/photo'}});
  return new Promise(resolve=>pending.push({path,options,resolve}));
 });
 const body={...target(),value:'',blur(){},focus(){}},previews=target(),submit={},status={},footer={dataset:{}};
 const fields={'[data-comment-files]':target(),'[data-comment-pick]':target(),'[data-comment-previews]':previews,
  '[data-comment-upload]':status,'[type="submit"]':submit,'[data-article-reply-target]':{querySelector:()=>({})}};
 const form={...target(),querySelector:s=>fields[s],elements:{body}};
 const replies={querySelector:()=>null,prepend(node){rows.unshift(node);}};
 const nodes={'[data-article-comment-form]':form,'[data-article-comments]':replies,'[data-article-notice]':{},
  '[data-composer-footer]':footer};
 const doc={defaultView:{},createElement(kind){
  if(kind==='template'){
   const el={content:{firstElementChild:{classList:{add(){}},scrollIntoView(){},isConnected:true,dataset:{}}}};
   templates.push(el);return el;
  }
  return {append(){},remove(){rows.splice(rows.indexOf(this),1);}};
 }};
 const reader={...target(),ownerDocument:doc,dataset:{articleAvailable:'true'},closest:()=>null,
  querySelector:s=>nodes[s],querySelectorAll:()=>[]};
 const signal=new AbortController().signal;
 mountArticleReader({querySelector:()=>reader},{route,user,toast(){}},route,signal);
 const event={preventDefault(){}},file=new Blob(['gif'],{type:'image/gif'});
 form.events.paste({...event,clipboardData:{files:[file,file,file,file]}});
 assert.match(status.textContent,/最多 3/);
 form.events.paste({...event,clipboardData:{files:[file]}});
 assert.equal(submit.disabled,true);
 await later();await later();
 assert.match(previews.innerHTML,/data-remove-comment-image/);
 assert.equal(footer.dataset.composerEmpty,'false');
 form.events.submit(event);form.events.submit(event);
 assert.equal(rows.length,1);
 assert.match(templates[0].innerHTML,/data-comment-zoom.*\/api\/me\/community\/media\/photo/);
 assert.equal(pending.length,1);
 assert.equal(form.inert,true);
 assert.deepEqual(JSON.parse(pending[0].options.body),{body:'',imageIds:['photo']});
 pending[0].resolve(Response.json({error:'稍后重试'},{status:503}));
 await later();
 assert.equal(rows.length,0);
 assert.equal(nodes['[data-article-notice]'].textContent,'稍后重试');
 assert.equal(form.inert,false);
 assert.match(previews.innerHTML,/\/media\/photo/);
 form.events.submit(event);
 assert.equal(pending[1].options.headers['Idempotency-Key'],pending[0].options.headers['Idempotency-Key']);
 pending[1].resolve(Response.json({item:{id:'published'}}));
 await later();
 assert.equal(rows.length,1);
 assert.equal(previews.innerHTML,'');
 assert.equal(nodes['[data-article-notice]'].textContent,'');
 assert.equal(footer.dataset.composerEmpty,'true');
});
