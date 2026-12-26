import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleWorkEditorChange,readReleaseFields,renderWorkEditor} from '../../src/pages/work-editor.js';
import {searchWorkModels} from '../../src/modules/work-models-ui.js';
import {WORK_MODEL_CATALOG} from '../../src/modules/work-models-catalog.js';

test('v063 editor prioritizes three uploads, radio choices and collapsed optional settings',async()=>{
 const html=await renderWorkEditor({},{user:{id:'author'}});
 assert.match(html,/上架作品[\s\S]*data-work-upload="cover"[\s\S]*data-work-upload="demo"[\s\S]*data-work-upload="package"[\s\S]*name="title"/);
 assert.match(html,/过审后公开下载/);
 assert.match(html,/<legend><span class="work-upload-caption"><span>效果展示图<\/span>\s*<span data-work-cover-count[^>]*>已上传 0 \/ 6 张<\/span>\s*<\/span><\/legend>\s*<div class="work-dropzone"/);
 assert.equal(html.match(/data-work-cover-count/g)?.length,1);
 assert.match(html,/role="combobox"[\s\S]*role="listbox"/);
 assert.equal(html.match(/type="radio" name="deployMode"/g)?.length,3);
 assert.match(html,/type="radio" name="category"/);
 assert.match(html,/type="radio" name="subCategory"/);
 assert.match(html,/<details class="work-advanced" data-work-advanced>[\s\S]*高级选项（可选）[\s\S]*name="installPrompt"[\s\S]*作者私有源包/);
 assert.doesNotMatch(html,/<select name="(?:category|subCategory|type)"|<\w+[^>]*\son\w+=|>前移<|>后移<|>移除</i);
 const subs={innerHTML:''};
 const target={form:{querySelector:()=>subs},value:'coding',matches:selector=>selector==='[data-work-category-select]'};
 assert.equal(await handleWorkEditorChange(target,{}),true);
 assert.match(subs.innerHTML,/value="engineering"\s+checked/);
 assert.match(subs.innerHTML,/value="agent"/);
 assert.equal(subs.innerHTML.match(/checked/g).length,1);
});

test('v063 search covers every model, aliases in company labels and punctuation-insensitive names',()=>{
 const models=searchWorkModels('');
 assert.equal(models.length,WORK_MODEL_CATALOG.reduce((n,item)=>n+item.models.length,0));
 assert.deepEqual(searchWorkModels('deepseek r1').map(item=>item.model),['DeepSeek-R1']);
 assert.equal(searchWorkModels('通义千问').length,3);
 assert.equal(searchWorkModels('CLauDe','Google').length,0);
 assert.equal(searchWorkModels('GPT5','OpenAI')[0].model,'GPT-5');
 assert.deepEqual(searchWorkModels('<script>'),[]);
});

test('v063 retained channels keep ZIP runtime, URLs and embed permission only when selected',()=>{
 const fields=new FormData();
 fields.set('type','app');
 fields.set('deployMode','online_service');
 fields.append('keepMode','local_package');
 fields.append('keepMode','open_source');
 fields.set('runtimeType','node_backend');
 fields.set('repoUrl','https://example.org/project');
 fields.set('demoUrl','https://example.org/app');
 fields.set('allowDemoEmbed','on');
 const state={files:{package:{id:'one'}}};
 const combined=readReleaseFields(fields,state);
 assert.deepEqual(combined.deployMode,['online_service','local_package','open_source']);
 assert.equal(combined.runtimeType,'node_backend');
 assert.equal(combined.packageFile.id,'one');
 assert.equal(combined.repoUrl,fields.get('repoUrl'));
 assert.equal(combined.demoUrl,fields.get('demoUrl'));
 assert.equal(combined.allowDemoEmbed,true);
 fields.delete('keepMode');
 const online=readReleaseFields(fields,state);
 assert.equal(online.runtimeType,'none');
 assert.equal(online.packageFile,null);
 assert.equal(online.repoUrl,'');
 fields.set('deployMode','open_source');
 const source=readReleaseFields(fields,state);
 assert.equal(source.packageFile.id,'one');
 assert.equal(source.demoUrl,'');
 assert.equal(source.allowDemoEmbed,false);
});

test('v063 legacy edit preselects one card and keeps secondary channels, ordered covers and separate private source forms',async t=>{
 const original=globalThis.fetch;
 const item={id:'work1',title:'<svg>',summary:'摘要',type:'app',category:'data',subCategory:'analysis',
  coverImages:[{id:'first',alt:'<img>'},{id:'second'}],demoUrl:'https://example.test/app',allowDemoEmbed:true,
  repoUrl:'https://example.test/git',deployMode:['local_package','online_service','open_source'],
  runtimeType:'node_backend',runtimeManifest:{entryFile:'run.js'},packageFile:{id:'zip',fileName:'<tool>.zip',byteSize:5,detectedRuntime:'node_backend'}};
 globalThis.fetch=async path=>{assert.equal(path,'/api/me/works');return Response.json({items:[item]});};
 t.after(()=>{globalThis.fetch=original;});
 const html=await renderWorkEditor({id:item.id},{user:{id:'author'}});
 assert.match(html,/编辑作品/);
 assert.doesNotMatch(html,/<svg>|<tool>|data-work-points/);
 assert.equal(html.match(/name="deployMode"[^>]*checked/g)?.length,1);
 assert.match(html,/name="keepMode" value="online_service" disabled checked/);
 assert.match(html,/name="keepMode" value="open_source" disabled checked/);
 assert.match(html,/name="entryFile"[^>]*value="run\.js"/);
 assert.match(html,/data-work-img="first"[\s\S]*data-sort-cover[\s\S]*data-work-img="second"/);
 assert.equal(html.match(/data-sort-remove/g)?.length,2);
 assert.equal(html.match(/data-sort-cover/g)?.length,1);
 assert.match(html,/data-work-cover-count[^>]*>已上传 2 \/ 6 张<\/span>\s*<\/span><\/legend>/);
 assert.match(html,/<\/form>\s*<dialog[\s\S]*data-private-source-endpoint="\/api\/me\/works\/work1\/private-source"/);
 const denied=await renderWorkEditor({id:'missing'},{user:{id:'author'}});
 assert.match(denied,/无权编辑/);
 assert.doesNotMatch(denied,/work-editor-form|data-private-source-endpoint/);
});
