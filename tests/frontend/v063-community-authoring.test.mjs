import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderPostEditor,renderWriterImages,renderWriterPreview} from '../../src/pages/community-authoring.js';
import {captureCommunityEditor} from '../../src/modules/community-authoring.js';
import {createCommunityDraftStore,prepareCommunityEditorPublication,canFinalizeCommunityPublication} from '../../src/modules/community-drafts.js';
import {reorderItems} from '../../src/modules/compose-primitives.js';

const owner='owner', id='post_123456', route={view:'post-edit',id};
function image(id){
 return {id,width:30,height:20,url:'/api/me/community/media/'+id,alt:'<示例>',byteSize:42,mimeType:'image/png'};
}
function owned(){
 return {id,authorId:owner,version:2,status:'published',isPublic:true,canPublish:true,moderationHidden:false,
  images:[image('one'),image('two')],imageIds:['one','two'],title:'旧帖子',body:'旧正文',subtitle:'旧小标题',
  topic:'practice',tags:['DeepSeek'],references:[{kind:'article',id:'article1'}]};
}
function fixture(item,{persist=true}={}){
 let saved=[];
 const notices=[],communityDrafts=createCommunityDraftStore({
  read:()=>saved,write:(key,value)=>{if(persist)saved=structuredClone(value);return persist;}
 });
 const c={user:{id:owner},communityDrafts,get:async()=>({item}),toast:(...args)=>notices.push(args)};
 const status={},form={dataset:{postId:id},elements:{title:{value:'新标题'},body:{value:'新正文'},topic:{value:'help'}}};
 const root={querySelector:selector=>({'#community-editor':form,'[data-community-writer-status]':status})[selector]};
 return {c,root,notices,status};
}

test('v063 new post has a single media drop area, one topic and direct publishing',async()=>{
 const {c}=fixture();
 const html=await renderPostEditor({...route,new:'1',topic:'help'},c,id);
 assert.match(html,/data-video-drop[\s\S]+id="community-image-input"[^>]*video\/mp4[\s\S]+name="title"[\s\S]+name="body"/);
 assert.equal(html.match(/name="topic"[^>]* checked/g)?.length,1);
 assert.match(html,/type="radio" name="topic" value="help" checked/);
 assert.match(html,/data-community-publish/);
 assert.match(html,/data-community-tag-pick/);
 assert.doesNotMatch(html,/name="(?:subtitle|confirmPublic)"|<select|data-community-tag-add|尚未发布|我已核对|我的帖子与草稿|草稿自动保存在本设备|图片在发布前仅自己可见|<\w+[^>]*\son\w+=/i);
});

test('v063 editing and reordering retain the legacy subtitle, references and cover across conflict',async()=>{
 const item=owned(),{c,root,status}=fixture(item);
 const html=await renderPostEditor(route,c);
 assert.match(html,/value="practice" checked/);
 const writer=c.communityWriter;
 writer.draft.images=reorderItems(writer.draft.images,1,0);
 const draft=captureCommunityEditor(c,root);
 assert.equal(status.textContent,'已保存');
 assert.equal(draft.subtitle,item.subtitle);
 assert.equal(c.communityDrafts.get(owner,id).images[0].id,'two');
 const {payload,expectedReferences}=prepareCommunityEditorPublication(draft,item);
 assert.deepEqual(payload.imageIds,['two','one']);
 assert.deepEqual(expectedReferences,item.references);
 assert.equal(payload.subtitle,item.subtitle);
 assert.equal(payload.status,'published');
 assert.equal(payload.expectedVersion,2);
 assert.equal(payload.topic,'help');
 const published={...item,...payload,version:3};
 assert.equal(canFinalizeCommunityPublication(draft,c.communityDrafts.get(owner,id),published),true);
 assert.equal(canFinalizeCommunityPublication(draft,{...draft,body:'后续输入'},published),false);
 item.version=3;
 const conflict=await renderPostEditor(route,c);
 assert.match(conflict,/data-community-conflict\s*>/);
 assert.match(conflict,/data-action="community-rebase"/);
 assert.match(conflict,/value="新标题"/);
 assert.equal(c.communityWriter.conflict,true);
 assert.equal(c.communityWriter.draft.images[0].id,'two');
});

test('v063 tiles have one cover and preview escapes all text with dots or a video poster',async()=>{
 const draft=owned();
 draft.images=reorderItems(draft.images,1,0);
 const tiles=renderWriterImages(draft);
 assert.equal(tiles.match(/data-sort-cover/g)?.length,1);
 assert.equal(tiles.match(/data-sort-remove/g)?.length,2);
 assert.match(tiles,/data-writer-image="two"[\s\S]+data-sort-cover[\s\S]+data-writer-image="one"/);
 assert.doesNotMatch(tiles,/设为封面|←|→|移除|<示例>/);
 const preview=renderWriterPreview({...draft,title:'<script>',body:'<img src=x onerror=alert(1)>',tags:['<标签>']});
 assert.doesNotMatch(preview,/<script>|<img src=x|<标签>|<示例>/);
 assert.match(preview,/旧小标题/);
 assert.equal(preview.match(/data-slide-index=/g)?.length,2);
 const css=await readFile(new URL('../../src/styles/post-authoring.css',import.meta.url),'utf8');
 assert.match(css,/\.post-preview-slider\s*\{[^}]*scroll-snap-type:\s*x mandatory/);
 const clip={...draft,title:'',body:'',images:[image('cover')],video:{id:'video'}};
 assert.match(renderWriterPreview(clip),/<video[^>]*poster="\/api\/me\/community\/media\/cover"[\s\S]+视频分享/);
 const videoOnly=renderWriterPreview({...clip,images:[]});
 assert.match(videoOnly,/<video/);
 assert.doesNotMatch(videoOnly,/poster=|data-slide-index/);
});

test('v063 channel pills fit their labels and delete hit areas stay clear of center drags',async()=>{
 const css=await readFile(new URL('../../src/styles/post-authoring.css',import.meta.url),'utf8');
 assert.match(css,/\.post-channel-strip label\s*\{[^}]*width:\s*max-content/);
 const shared=await readFile(new URL('../../src/styles/compose.css',import.meta.url),'utf8');
 assert.doesNotMatch(shared,/\.compose-remove::?after\s*\{[^}]*inset:\s*-/);
 assert.match(shared,/\.compose-grid \[data-sort-tile\] > \.compose-remove\s*\{[^}]*max-width:32px;[^}]*max-height:32px/);
});

test('v063 a failed autosave never announces success or repeats the toast on each keypress',async()=>{
 const {c,root,notices,status}=fixture(owned(),{persist:false});
 await renderPostEditor(route,c);
 captureCommunityEditor(c,root);
 captureCommunityEditor(c,root);
 assert.equal(c.communityWriter.storageFailed,true);
 assert.equal(status.textContent,'');
 assert.equal(notices.length,1);
 assert.equal(notices[0][1],'warning');
 assert.equal(c.communityDrafts.get(owner,id).body,'新正文');
});
