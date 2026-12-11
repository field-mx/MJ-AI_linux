import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import schools from '../../config/schools.json' with {type:'json'};
import {verifyEmblemImage,verifySchoolEmblems} from '../../scripts/verify-school-emblems.mjs';
import {creatorProfile,saveCreatorProfile} from '../../server/domain/creator-profile.mjs';
import {findSchool,listSchools,renderSchoolBadge} from '../../src/modules/school-badge.js';
import {mountCreatorControls,renderCreatorEdit,renderCreatorProfileBody} from '../../src/pages/creator-profile.js';

const sampleIds=['tsinghua','pku','tju','zju','fudan','sjtu','ustc','bupt','hku','cuhk'];

test('the full catalog resolves to verified local assets or has an explicit absence',()=>{
 assert.deepEqual(listSchools(),schools);
 const {counts,verified}=verifySchoolEmblems(schools);
 assert.deepEqual(Object.fromEntries(counts),{'985':39,'211':31,'香港高校':8});
 assert.ok([...verified.values()].reduce((sum,count)=>sum+count,0)>=sampleIds.length);
 const report=readFileSync(new URL('../../docs/school-emblem-verification-report.md',import.meta.url),'utf8');
 for(const school of schools){
  assert.ok(report.includes('`'+school.id+'`'),school.id+' missing provenance');
  const badge=renderSchoolBadge({schoolId:school.id},{overlay:false,size:'lg'});
  if(!school.verified){
   assert.equal(badge,'');
   continue;
  }
  assert.ok(report.includes(school.emblemSourceUrl));
  assert.ok(badge.includes('src="'+school.emblemUrl+'"'));
  assert.ok(badge.includes('alt="'+school.name+'校徽" width="48" height="48" loading="lazy" decoding="async"'));
  assert.doesNotMatch(badge,/<svg|school-badge-overlay/);
 }
 for(const id of sampleIds)assert.ok(findSchool(id)?.verified,id+' must have its official emblem');
 for(const id of ['custom','mit','stanford','oxford','cambridge','nus']) assert.equal(findSchool(id),undefined);
});

test('the offline verifier rejects HTML posing as an image and SVG executable content or remote references',()=>{
 const html=Buffer.from('<html>'+' '.repeat(3100)+'</html>');
 for(const ext of ['png','webp','jpg','svg'])assert.throws(()=>verifyEmblemImage(html,ext,'fake'));
 for(const unsafe of [
  '<script>alert(1)</script>', '<g onpointerenter="alert(1)"/>', '<foreignObject/>',
  '<use href="https://example.com/logo.svg#logo"/>', '<g fill="url(https://example.com/bad.svg)"/>',
  '<path xmlns:x="http://example.com" x:onload="example()"/>', '<use href="javascript:alert(1)"/>',
 ]){
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'+unsafe+' '.repeat(201)+'</svg>');
  assert.throws(()=>verifyEmblemImage(svg,'svg','unsafe'),/unsafe SVG|external SVG/);
 }
 const safe=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><defs><path id="shape" d="M0 0h5v5z"/></defs><use href="#shape"/>'+' '.repeat(201)+'</svg>');
 assert.doesNotThrow(()=>verifyEmblemImage(safe,'svg','safe'));
});

test('legacy school names are visible until explicitly replaced or cleared',async()=>{
 const owner={id:'creator',name:'林晴',email:'creator@example.test'};
 const store={users:[owner],creatorProfiles:[{userId:owner.id,schoolId:'mit',schoolName:'麻省理工学院'}]};
 const legacy=creatorProfile(store,owner);
 assert.equal(legacy.schoolName,'麻省理工学院');
 const edit=await renderCreatorEdit({},{get:async path=>path.endsWith('creator-profile')?{profile:legacy}:{items:[]}});
 assert.match(edit,/原学校为麻省理工学院，请重新选择学校。/);
 assert.doesNotMatch(edit,/option[^>]+value="mit"|name="schoolName"/);
 const page=renderCreatorProfileBody({creator:{...owner,...legacy},works:[],posts:[],cases:[],tasks:[]});
 assert.match(page,/class="creator-school">麻省理工学院</);
 assert.doesNotMatch(page,/school-badge-overlay/);
 for(const schoolId of ['mit','custom',' thu ','unknown',1])assert.throws(()=>saveCreatorProfile(store,owner.id,{schoolId}),/高校编号无效/);
 assert.equal(saveCreatorProfile(store,owner.id,{schoolName:'任填学校',signature:'新签名'}).schoolName,'麻省理工学院');
 assert.equal(saveCreatorProfile(store,owner.id,{schoolId:'tju',schoolName:'任填学校'}).schoolName,'天津大学');
 assert.equal(saveCreatorProfile(store,owner.id,{schoolId:null,schoolName:'任填学校'}).schoolName,'');
});

test('the mounted editor filters all four keyword formats and updates or clears the selected emblem',()=>{
 const element=()=>({
  addEventListener(event,callback){this[event]=callback;},
  removeAttribute(){},
 });
 const filter={...element(),value:'',focus(){this.focused=true;}};
 const clear=element(),preview=element(),badge=element(),selected=element(),matches=element();
 const editor={...element(),querySelector(selector){
  return {'[data-creator-school-preview]':preview,'[data-creator-school-badge]':badge,'[data-creator-school-selected]':selected,
   '[data-creator-school-filter]':filter,'#creator-school-results':matches,'[data-creator-school-clear]':clear}[selector];
 }};
 const select={...element(),value:'tsinghua',closest:()=>editor};
 const form={elements:{schoolId:select},querySelector:()=>element(),querySelectorAll:()=>[]};
 const root={querySelector:selector=>selector==='#creator-profile-form'?form:null};
 mountCreatorControls(root,{});
 for(const query of ['天津大学','天大','ＴＪＵ','tjdx']){
  filter.value=query;
  filter.input();
  assert.match(select.innerHTML,/<optgroup label="985 高校">[\s\S]*value="tju"/);
  assert.doesNotMatch(select.innerHTML,/value="hku"/);
  assert.match(select.innerHTML,/<option value="tsinghua" selected hidden>/);
 }
 filter.value='？？？？';
 filter.input();
 assert.match(matches.textContent,/没有找到/);
 assert.doesNotMatch(select.innerHTML,/<optgroup/);
 select.value='tju';
 select.change();
 assert.equal(selected.textContent,'天津大学');
 assert.ok(badge.innerHTML.includes(findSchool('tju').emblemUrl));
 assert.equal(preview.hidden,false);
 clear.click();
 assert.equal(select.value,'');
 assert.equal(filter.value,'');
 assert.equal(filter.focused,true);
 assert.equal(badge.innerHTML,'');
 assert.equal(preview.hidden,true);
 assert.equal(clear.disabled,true);
});
