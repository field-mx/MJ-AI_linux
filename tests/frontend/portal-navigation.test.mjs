import test from 'node:test';import assert from 'node:assert/strict';import {parseRoute,isPublic} from '../../src/modules/router.js';
import {sectionFor,renderSectionNavigation,sectionSlideDirection} from '../../src/modules/section-navigation.js';
import {runContentTransition} from '../../src/modules/portal-interactions.js';
test('new portal routes preserve legacy task semantics and protect the editorial page',()=>{
 assert.equal(parseRoute('?view=guide').view,'guide');assert.equal(parseRoute('?view=examples&type=chat').view,'examples');assert.equal(isPublic(parseRoute('?view=editorial')),false);assert.equal(isPublic(parseRoute('?view=expert&id=p')),true);assert.equal(parseRoute('?view=market&mode=publish').mode,undefined);assert.equal(isPublic(parseRoute('?view=market&mode=publish')),true);
});
test('the portal owns exactly three top-level sections and the works hub is their default landing view',()=>{
 assert.equal(parseRoute('?view=works').view,'works');assert.equal(isPublic(parseRoute('?view=works')),true);
 assert.equal(sectionFor({view:'learn'}),'learn');
 assert.equal(sectionFor({view:'works'}),'works');assert.equal(sectionFor({view:'market'}),'works');assert.equal(sectionFor({view:'guide'}),'works');
 assert.equal(sectionFor({view:'info'}),'community');assert.equal(sectionFor({view:'rankings'}),'community');assert.equal(sectionFor({view:'models'}),'community');
 assert.equal(sectionSlideDirection({view:'learn'},{view:'works'}),1);
 assert.equal(sectionSlideDirection({view:'works'},{view:'community'}),1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'works'}),-1);
 const works=renderSectionNavigation({view:'works'});
 assert.match(works,/AI 应用案例/);assert.match(works,/任务广场/);
 const community=renderSectionNavigation({view:'community'});
 assert.match(community,/AI 资讯/);assert.match(community,/AI 社区/);assert.doesNotMatch(community,/AI 榜单/);
 assert.equal((community.match(/class="section-tab(?: is-active)?"/g)||[]).length,2);
});
test('page content is usable immediately even while its decorative animation is unfinished',async()=>{
 let rendered=0,resolveAnimation;
 const root={animate:()=>({finished:new Promise(resolve=>resolveAnimation=resolve),cancel(){resolveAnimation();}})};
 globalThis.document={startViewTransition:()=>({finished:new Promise(()=>{})})};
 let timeout;
 try{
  await Promise.race([runContentTransition(()=>rendered++,{root,reducedMotion:false}),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('page waited for a snapshot animation')),100);})]);
  assert.equal(rendered,1);
 }finally{clearTimeout(timeout);resolveAnimation?.();delete globalThis.document;}
});
test('a later filter cancels the previous fade and keeps only its latest content',async()=>{
 let text='',resolveAnimation,resolveCancelled;
 const oldAnimationFinished=new Promise(resolve=>resolveCancelled=resolve);
 const root={animate:()=>({finished:new Promise(resolve=>resolveAnimation=resolve),cancel(){resolveAnimation?.();resolveCancelled('cancelled');}})};
 await runContentTransition(()=>text='old',{root,reducedMotion:false});
 await runContentTransition(()=>text='latest',{root,animate:false,reducedMotion:false});
 let timeout;
 try{assert.equal(await Promise.race([oldAnimationFinished,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('old animation was not cancelled')),100);})]),'cancelled');assert.equal(text,'latest');}
 finally{clearTimeout(timeout);resolveAnimation?.();}
});
test('motion preference and unavailable animation APIs never block a page update',async()=>{
 let rendered=0;
 const forbidden={animate(){throw Error('should not animate');}};
 await runContentTransition(()=>rendered++,{root:forbidden,reducedMotion:true});
 await runContentTransition(()=>rendered++,{root:forbidden,animate:false,reducedMotion:false});
 await runContentTransition(()=>rendered++,{root:{},reducedMotion:false});
 await runContentTransition(()=>rendered++,{root:{animate(){throw Error('browser animation unavailable');}},reducedMotion:false});
 assert.equal(rendered,4);
});
test('render errors propagate exactly once so the route can show its error recovery',async()=>{
 let calls=0;
 await assert.rejects(runContentTransition(()=>{calls++;throw Error('render failed');},{reducedMotion:true}),/render failed/);
 assert.equal(calls,1);
});
