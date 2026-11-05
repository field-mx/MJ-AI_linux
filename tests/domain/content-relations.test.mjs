import test from 'node:test';import assert from 'node:assert/strict';import {relatedContent} from '../../server/domain/content-relations.mjs';
test('application directions cannot match unrelated tasks through two missing article IDs',()=>{
 const store={users:[{id:'u',email:'u@example.test'}],publicCases:[],demands:[{id:'research',buyerId:'u',status:'matching',title:'Research paper organization',industryId:'research'},{id:'development',buyerId:'u',status:'matching',title:'Code a website',industryId:'software'},{id:'unknown',buyerId:'u',status:'matching',title:'Other task'}]};
 const c={content:{news:[]},store,publications:{get:()=>null}};
 assert.deepEqual(relatedContent({...c,direction:'research'}).tasks.map(t=>t.id),['research']);assert.deepEqual(relatedContent({...c,direction:'development'}).tasks.map(t=>t.id),['development']);
});
