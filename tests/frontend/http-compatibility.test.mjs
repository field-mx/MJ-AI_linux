import test from 'node:test';import assert from 'node:assert/strict';import {webcrypto} from 'node:crypto';
test('task drafts work with strong random values when HTTP browsers lack randomUUID',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'crypto');Object.defineProperty(globalThis,'crypto',{value:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)},configurable:true});
 try{const {createDraftFromContext}=await import('../../src/modules/task-drafts.js');const d=createDraftFromContext({title:'整理资料'});assert.match(d.id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);assert.notEqual(d.id,d.requestId);}finally{Object.defineProperty(globalThis,'crypto',old);}
});
test('share link exposes a selectable fallback when clipboard is unavailable on HTTP',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'navigator'),location=globalThis.location;Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});globalThis.location={origin:'http://example.test:4173',pathname:'/'};
 try{const {handleComparisonAction}=await import('../../src/pages/compare.js');let dialog;assert.equal(await handleComparisonAction({dataset:{action:'comparison-share'}},{comparisonMatrix:{modelIds:['a','b']},toast:()=>assert.fail('must not report copied'),showDialog:(title,html)=>{dialog=html;}}),true);assert.ok(dialog.includes('readonly'));assert.ok(dialog.includes('example.test:4173'));assert.ok(dialog.includes('a%2Cb'));}finally{Object.defineProperty(globalThis,'navigator',old);globalThis.location=location;}
});
test('a model without a verified brand never receives the news category label',async()=>{
 const {modelCard}=await import('../../src/pages/models.js');const html=modelCard({id:'x',displayName:'未知品牌模型'},{comparison:[]});assert.ok(html.includes('AI模型'));assert.ok(!html.includes('行业资讯'));
});
