import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderPostEditor} from '../../src/pages/community-authoring.js';
import {createCommunityDraftStore} from '../../src/modules/community-drafts.js';
import {renderWorkEditor} from '../../src/pages/work-editor.js';
import {mountWorkModelsPicker} from '../../src/modules/work-models-ui.js';
import {renderPublish} from '../../src/pages/publish.js';
import {createDraftFromContext} from '../../src/modules/task-drafts.js';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const inline=/<[a-z][^<>]*\s+on[a-z]+\s*=/i;

test('v063 changed shells share one release version and attach events through native listeners',()=>{
 const version=JSON.parse(read('package.json')).version;
 assert.equal(version,'0.64.0');
 const shell=read('src/index.html');
 for(const file of ['app.js','styles/compose.css','styles/community.css','styles/task-plaza.css','styles/work-creator.css']){
  if(/\/(?:compose|work-creator)\.css/.test(file))assert.ok(read('src/modules/redesign.js').includes('./'+file+'?v='+version+"'"),file);
  else assert.ok(shell.includes('./'+file+'?v='+version+'"'),file);
 }
 assert.ok(read('src/tools/easywrite/index.html').includes('./dock/work-creator.css?v='+version+'"'));
 for(const file of ['index.html','app.js','modules/redesign.js','modules/compose-primitives.js','modules/community-authoring.js',
  'modules/work-models-ui.js','pages/work-editor.js','pages/community-authoring.js','pages/publish.js']){
  assert.doesNotMatch(read('src/'+file),inline,file);
 }
});

test('v063 all three live editor renderers omit old notices, confirmation checks and text sort controls',async()=>{
 const user={id:'author'},route={view:'post-edit',id:'localDraft',new:'1'};
 const communityDrafts=createCommunityDraftStore({read:()=>[],write:()=>true});
 const pages=await Promise.all([
  renderPostEditor(route,{user,communityDrafts},route.id),
  renderWorkEditor({view:'work-edit'},{user}),
  renderPublish({view:'publish'},{user,draft:createDraftFromContext(),get:async()=>({items:[]})})
 ]);
 for(const html of pages){
  assert.match(html,/<form id="(?:community-editor|work-editor-form|publish-form)"/);
  assert.doesNotMatch(html,inline);
  assert.doesNotMatch(html,/草稿自动保存在本设备|尚未发布|图片在发布前仅自己可见|我已核对内容|小标题（可选）|我的帖子与草稿|点击发布后，任务标题|草稿按账号保存在当前设备|。联系/);
  assert.doesNotMatch(html,/<button[^>]*>\s*(?:设为封面|前移|后移|移除|←|→)\s*<\/button>/);
 }
});

test('v063 model search handles arrows, composition, multi-select, Escape and required validation',()=>{
 const life=new AbortController();
 function element(){
  const listeners={},attrs={};
  return {value:'',children:[],dataset:{},
   addEventListener(type,fn){listeners[type]=fn;},
   emit(type,event={}){listeners[type]({target:this,preventDefault(){},stopPropagation(){},...event});},
   setAttribute(name,value){attrs[name]=value;},getAttribute(name){return attrs[name];},removeAttribute(name){delete attrs[name];},
   getBoundingClientRect(){return {top:0,bottom:40};},
   focus(){listeners.focus?.();},scrollIntoView(){},dispatchEvent(){},querySelectorAll(){return [];},
   set innerHTML(html){this.children=Array.from(html.matchAll(/role="option" id="([^"]+)"/g),match=>Object.assign(element(),{id:match[1]}));}
  };
 }
 const root=element(),search=element(),menu=element(),list=element();
 root.dataset.models='[]';
 root.form=element();
 root.querySelector=selector=>({'[data-work-model-search]':search,'.work-model-menu':menu,'[role=listbox]':list})[selector]||element();
 const picker=mountWorkModelsPicker({querySelector:()=>root},life.signal);
 const key=(key,isComposing=false)=>root.emit('keydown',{target:search,key,isComposing});
 assert.equal(picker.validate(),false);
 search.value='deepseek';
 search.emit('input');
 key('ArrowDown');
 assert.equal(search.getAttribute('aria-activedescendant'),'work-model-result-0');
 key('Enter',true);
 assert.equal(picker.models.length,0);
 key('Enter');key('ArrowUp');key('Enter');
 assert.deepEqual(picker.models.map(item=>item.model),['DeepSeek-R1','DeepSeek-V3']);
 key('Enter');
 assert.equal(picker.models.length,1);
 assert.ok(picker.validate());
 key('Escape');
 assert.equal(menu.hidden,true);
 assert.equal(search.getAttribute('aria-expanded'),'false');
 life.abort();
});
