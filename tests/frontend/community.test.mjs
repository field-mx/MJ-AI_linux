import test from 'node:test';import assert from 'node:assert/strict';
import {renderPost,renderCommunity,renderNotifications,renderPostEditor} from '../../src/pages/community.js';
test('public post text and source titles are escaped and comments use the stable identity',async()=>{
 const html=await renderPost({id:'ct_post'},{get:async()=>({item:{id:'ct_post',contentId:'ct_post',displayTitle:'<script>title</script>',bodyText:'<img onerror=bad()>',rightsNote:'<private>',discussionContext:{kind:'article',id:'old',title:'<source>'}}})});
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img onerror'));assert.match(html,/&lt;source&gt;/);assert.match(html,/data-comments-target="ct_post"/);assert.match(html,/id="post-report"/);
});

test('unsaved post recovery is bound to the same user, post and revision',async()=>{
 const previous=globalThis.sessionStorage;globalThis.sessionStorage={getItem:key=>key==='mijie.post-draft.member.ct_post'?JSON.stringify({revision:2,patch:{bodyText:'Unsaved private text'}}):null};
 const row={id:'ct_post',revision:2,workingBody:{bodyText:'Server draft',displayTitle:'Draft'}};const get=async path=>path.endsWith('taxonomy')?{directions:[]}:path.endsWith('ct_post')?{item:row}:{canPost:true,items:[]};
 try{let html=await renderPostEditor({id:'ct_post'},{user:{id:'member'},get});assert.match(html,/Unsaved private text/);assert.match(html,/已恢复本账号/);html=await renderPostEditor({id:'ct_post'},{user:{id:'other'},get});assert.ok(!html.includes('Unsaved private text'));row.revision=3;html=await renderPostEditor({id:'ct_post'},{user:{id:'member'},get});assert.ok(!html.includes('Unsaved private text'));}finally{if(previous===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=previous;}
});
test('community empty state and private notifications do not invent content or counts',async()=>{
 const c={get:async path=>path.includes('taxonomy')?{directions:[]}:{items:[],total:0,page:1,pageSize:20}};
 const html=await renderCommunity({view:'community'},c);assert.match(html,/还没有公开帖子/);assert.equal(c.searchTotal,0);
 const notices=await renderNotifications({},{get:async()=>({items:[],total:0,unreadTotal:0,page:1,pageSize:20})});assert.match(notices,/未读 0 条/);assert.match(notices,/暂无可访问的回复通知/);
});
