import assert from 'node:assert/strict';
import test from 'node:test';
import {placeAtlasBubbles} from '../../src/modules/company-atlas.js';
import {sectionSlideDirection} from '../../src/modules/section-navigation.js';

test('a dense atlas gives each company space and holds the active marker at rest',()=>{
 const points=Array.from({length:18},(_,index)=>({company:{id:String(index)},x:85,y:145}));
 const size={width:360,height:340,radius:7};
 const resting=placeAtlasBubbles(points,size);
 const base=new Map(resting.map(marker=>[marker.company.id,marker]));
 const expanded=placeAtlasBubbles(points,{...size,base,activeId:'3'});
 const active=expanded[0],original=base.get('3');
 assert.equal(active.company.id,'3');
 assert.equal(active.x,original.x);
 assert.equal(active.y,original.y);
 assert.equal(active.r,20);
 for(const [index,marker]of expanded.entries()){
  assert.ok(marker.x>=marker.r&&marker.x+marker.r<=size.width);
  assert.ok(marker.y>=marker.r&&marker.y+marker.r<=size.height);
  for(const other of expanded.slice(index+1)){
   assert.ok(Math.hypot(marker.x-other.x,marker.y-other.y)>=marker.r+other.r);
  }
 }
 assert.ok(expanded.slice(1).some(marker=>marker.x!==base.get(marker.company.id).x||marker.y!==base.get(marker.company.id).y));
});

test('top-level sections and community tabs follow their visible order',()=>{
 assert.equal(sectionSlideDirection({view:'learn'},{view:'info'}),1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'learn'}),-1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'market'}),-1);
 assert.equal(sectionSlideDirection({view:'market'},{view:'community'}),1);
 assert.equal(sectionSlideDirection({view:'community',q:'old'},{view:'community',q:'new'}),0);
 assert.equal(sectionSlideDirection({view:'market'},{view:'task'}),0);
});
