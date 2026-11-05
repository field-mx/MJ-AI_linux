import test from 'node:test';import assert from 'node:assert/strict';import {mountComments,commentsSection} from '../../src/modules/comments.js';
test('late pagination responses cannot overwrite a newer comments page',async()=>{
 const oldFetch=globalThis.fetch,oldStorage=globalThis.sessionStorage,requests=[],listeners={};
 globalThis.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
 globalThis.fetch=()=>new Promise(resolve=>requests.push(resolve));
 const panel={dataset:{commentsTarget:'ct_test'},innerHTML:'',addEventListener:(type,fn)=>listeners[type]=fn,removeEventListener(){},querySelector:()=>null},root={querySelector:()=>panel};
 const response=text=>new Response(JSON.stringify({items:[{id:text,authorName:text,text,status:'visible',createdAt:'2026-11-05'}],total:40,visibleCount:40,page:2,pageSize:20}));
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 try{const stop=mountComments(root,{user:null,loginForDiscussion(){}});const next=listeners.click({target:{closest:()=>({dataset:{commentAction:'next'}})}});requests[1](response('NEW PAGE'));await next;requests[0](response('OLD PAGE'));await tick();assert.ok(panel.innerHTML.includes('NEW PAGE'));assert.ok(!panel.innerHTML.includes('OLD PAGE'));stop();}finally{globalThis.fetch=oldFetch;if(oldStorage===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=oldStorage;}
});
test('an expired comments session opens login with a forced refresh and keeps the saved draft',async()=>{
 const oldFetch=globalThis.fetch,oldStorage=globalThis.sessionStorage;const values=new Map([['mijie.comment-draft.member.ct_test','saved draft']]);
 globalThis.sessionStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 globalThis.fetch=async path=>path.includes('/api/me/comments')?new Response(JSON.stringify({error:'expired'}),{status:401}):new Response(JSON.stringify({items:[],total:0,visibleCount:0,page:1,pageSize:20}));
 const panel={dataset:{commentsTarget:'ct_test'},innerHTML:'',addEventListener(){},removeEventListener(){},querySelector:()=>null};let expired=false;const c={user:{id:'member'},loginForDiscussion:forced=>{expired=forced;c.user=null;}};
 try{const stop=mountComments({querySelector:()=>panel},c);await new Promise(resolve=>setTimeout(resolve,10));assert.equal(expired,true);assert.equal(values.get('mijie.comment-draft.member.ct_test'),'saved draft');assert.ok(panel.innerHTML.includes('登录后评论'));stop();assert.match(commentsSection('<unsafe>'),/&lt;unsafe&gt;/);}finally{globalThis.fetch=oldFetch;if(oldStorage===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=oldStorage;}
});
