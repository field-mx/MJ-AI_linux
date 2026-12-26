import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoute,isPublic} from '../../src/modules/router.js';
import {renderAdminConsole,mountAdminConsole,presets} from '../../src/pages/admin-console.js';

const owner={canAccessAdminConsole:true};
test('v0.63 refreshes the app and compose styles while preserving unrelated cache versions',()=>{
 const html=readFileSync(new URL('../../src/index.html',import.meta.url),'utf8');
 const routes=readFileSync(new URL('../../src/modules/redesign.js',import.meta.url),'utf8');
 assert.ok(routes.includes("styles/compose.css?v=0.64.0'"));
 for(const asset of ['app.js','styles/community.css'])assert.ok(html.includes(asset+'?v=0.64.0"'));
 for(const asset of ['styles/global-dock.css','styles/portal-surfaces.css'])assert.ok(html.includes(asset+'?v=0.64.0"'));
 for(const asset of ['styles/mobile-reader.css','styles/points.css'])assert.ok(html.includes(asset+'?v=0.64.0"'));
 for(const asset of ['styles/discover.css','styles/works-hub.css'])assert.ok(html.includes(asset+'?v=0.64.0"'));
 for(const asset of ['styles/learn-market.css','styles/like-button.css'])assert.ok(html.includes(asset+'?v=0.64.0"'));
 assert.ok(routes.includes("styles/admin-console.css?v=0.64.0'"));
});
test('console is private and non-owners never request protected data',async()=>{
 const route=parseRoute('?view=admin-console&tab=overview');
 assert.equal(route.view,'admin-console');
 assert.equal(isPublic(route),false);
 for(const user of [null,{isAdmin:true},{isDemo:true},{canAccessAdminConsole:'true'}]){
  const html=await renderAdminConsole(route,{user,get:()=>assert.fail()});
  assert.match(html,/data-console-denied/);
  assert.doesNotMatch(html,/data-console-tab/);
 }
});

test('overview, private configuration and deployments expose only escaped fields',async()=>{
 const row={id:'w',title:'<script>',workCode:'MJ:2601.00001',authorName:'<author>',canRunOnPlatform:true,isPinned:true,deploymentMode:'pinned'};
 const payloads={
  overview:{business:{topWorks:[row]},health:{memoryTotal:1024,memoryUsed:600,rss:30,uptimeSeconds:64,diskFree:102400},
   search:{today:{hitRate:0},last7Days:{hitRate:0.5},llm:{used:1,dailyLimit:10}},deployment:{pinnedCount:1,autoCount:0}},
  'api-config':{searchLlm:{apiKey:'test-private-key',apiKeyMask:'****-key',preset:'custom',dailyLimit:5},externalSearch:{}},
  deployments:{items:[row],pinnedWorkIds:['w']}
 };
 for(const [tab,data] of Object.entries(payloads)){
  const html=await renderAdminConsole({tab},{user:owner,get:async path=>{
   assert.equal(path,'/api/admin/console/'+tab);
   return data;
  }});
  assert.equal(html.match(/data-console-tab=/g).length,4);
  assert.doesNotMatch(html,/<script>|<author>|test-private-key|onclick=/i);
  if(tab==='overview'){
   assert.equal(html.match(/class="ac-metric"/g).length,6);
   assert.equal(html.match(/<progress/g).length,2);
  }
  if(tab==='api-config'){
   assert.equal(html.match(/type="password"/g).length,3);
   assert.match(html,/placeholder="\*\*\*\*-key"/);
  }
  if(tab==='deployments')assert.match(html,/data-pin="w" aria-pressed="true"/);
 }
});

test('changing provider or editing the destination clears unsaved keys',()=>{
 const fields=new Map();
 const element=()=>({dataset:{},value:'',addEventListener(name,callback){this[name]=callback;},setAttribute(key,value){this[key]=value;}});
 const find=selector=>{
  if(!fields.has(selector))fields.set(selector,element());
  return fields.get(selector);
 };
 const buttons=Object.keys(presets).map(preset=>({...element(),dataset:{preset}}));
 const box={querySelector:find,querySelectorAll:()=>buttons,hasAttribute:()=>true};
 const body={querySelector:()=>box};
 const root={querySelector:key=>key==='[data-console-body]'?body:element()};
 mountAdminConsole({querySelector:()=>root},new AbortController().signal);
 const field=name=>find('[name="'+name+'"]');
 field('apiKey').value='fresh-key';
 buttons[1].click();
 assert.equal(field('apiKey').value,'');
 assert.equal(field('model').value,'gemini-2.5-flash-lite');
 field('apiKey').value='fresh-key';
 field('baseUrl').input();
 assert.equal(field('apiKey').value,'');
 field('webSearchApiKey').value='fresh-key';
 field('webSearchProvider').change();
 assert.equal(field('webSearchApiKey').value,'');
});
