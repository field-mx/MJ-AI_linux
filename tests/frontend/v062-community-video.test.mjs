import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderCommunityResults,renderCommunityPost} from '../../src/pages/community.js';
import {renderPostEditor} from '../../src/pages/community-authoring.js';
import {newCommunityDraft,draftFromOwnedPost,prepareCommunityPublication,validCommunityDraft,canFinalizeCommunityPublication} from '../../src/modules/community-drafts.js';
import {validCommunityVideo} from '../../src/modules/community-data.js';

const video={id:'movie',kind:'video',mimeType:'video/mp4',url:'/api/me/community/media/movie',byteSize:2048};
const post={id:'example_video_123',title:'视频分享',body:'',topic:'practice',topicName:'经验分享',authorId:'owner',author:{id:'owner',name:'作者'},
 images:[],imageIds:[],tags:[],isPublic:true,video,version:1,publishedAt:new Date().toISOString()};

test('only a newly allocated editor ID skips lookup, never a URL flag or an existing local draft',async()=>{
 const route={view:'post-edit',id:post.id,new:'1',topic:'help'};
 let local=null,reads=0;
 const editor={user:{id:'owner'},communityDrafts:{get:()=>local,save:(_,draft)=>({draft,persisted:true})},
  get:async path=>{
   assert.equal(path,'/api/me/community/posts/'+post.id);reads++;
   return {item:{...post,status:'published',canPublish:true,moderationHidden:false,topic:'practice'}};
  }};
 assert.match(await renderPostEditor(route,editor,post.id),/id="community-editor"/);
 assert.equal(reads,0);
 assert.equal(editor.communityWriter.draft.topic,'help');
 assert.equal(editor.communityWriter.draft.baseVersion,0);
 await renderPostEditor(route,editor);
 assert.equal(reads,1);
 assert.equal(editor.communityWriter.draft.topic,'practice');
 local={...newCommunityDraft('owner',post.id),body:'未发布的本地改动'};
 await renderPostEditor(route,editor,post.id);
 assert.equal(reads,2);
 assert.equal(editor.communityWriter.conflict,true);
 assert.equal(editor.communityWriter.draft.body,local.body);
 local=null;
 editor.get=async()=>{throw Object.assign(Error('forbidden'),{status:403});};
 assert.doesNotMatch(await renderPostEditor(route,editor),/id="community-editor"/);
 assert.doesNotMatch(await renderPostEditor({...route,new:undefined},editor,post.id),/id="community-editor"/);
 editor.user.isDemo=true;
 assert.match(await renderPostEditor(route,editor,post.id),/当前账号不能使用社区写作/);
});

test('video-only drafts preserve a private preview, remove explicitly and never trust a supplied URL',async()=>{
 const draft={...newCommunityDraft('owner',post.id),video,title:'视频分享',topic:post.topic};
 assert.equal(validCommunityDraft(draft,'owner'),true);
 assert.equal(validCommunityDraft({...draft,images:[{id:'1'},{id:'2'}]},'owner'),false);
 assert.equal(validCommunityVideo({...video,url:'https://untrusted.test/a'},'me'),false);
 assert.equal(draftFromOwnedPost(post,'owner').video.url,video.url);
 assert.equal(prepareCommunityPublication(draft).payload.videoId,video.id);
 assert.equal(prepareCommunityPublication({...draft,video:null}).payload.videoId,null);
 assert.equal(canFinalizeCommunityPublication(draft,draft,post),true);
 assert.equal(canFinalizeCommunityPublication(draft,{...draft,video:null},post),false);
 const html=await renderPostEditor({id:post.id,view:'post-edit',new:'1'},{user:{id:'owner'},
  get:async()=>{throw Object.assign(Error(),{status:404});},
  communityDrafts:{get:()=>draft,save:()=>({draft,persisted:true})}});
 assert.match(html,/data-video-drop/);
 assert.match(html,/25 MB/);
 assert.match(html,/<video controls playsinline[^>]+src="\/api\/me\/community\/media\/movie"/);
 assert.match(html,/data-video-remove/);
 const source=readFileSync(new URL('../../src/modules/community-authoring.js',import.meta.url),'utf8');
 assert.match(source,/URL.revokeObjectURL/);
 assert.match(source,/file.size>25\*1024\*1024/);
});

test('cards load no media streams, details use metadata playback and only the verified cover',()=>{
 for(const cover of [null,{id:'cover',url:'/api/public/community/media/cover',alt:'封面',width:960,height:540}]){
  const item={...post,images:cover?[cover]:[],video:{...video,url:'/api/public/community/media/movie',posterUrl:'https://untrusted.test/'}};
  const html=renderCommunityResults({items:[item],total:1,page:1,pageSize:12,topics:[]},{view:'community'});
  assert.match(html,/community-play-mark/);
  assert.doesNotMatch(html,/<video|\/media\/movie/);
  if(cover)assert.match(html,/\/media\/cover/);
  else assert.match(html,/community-video-placeholder/);
  const detail=renderCommunityPost(item);
  assert.match(detail,/<video class="community-post-video" controls playsinline preload="metadata" src="\/api\/public\/community\/media\/movie"/);
  assert.doesNotMatch(detail,/untrusted|autoplay|<script|onerror=/);
  if(cover)assert.match(detail,/poster="\/api\/public\/community\/media\/cover"/);
 }
});
