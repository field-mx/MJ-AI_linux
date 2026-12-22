import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('build fingerprints every module dependency and changes after a code edit even without a version bump',async()=>{
 const {createFrontendManifest,stampFrontendHtml}=await import('../../scripts/frontend-manifest.mjs');
 const dir=mkdtempSync(join(tmpdir(),'mijie-build-'));try{
  mkdirSync(join(dir,'modules'));writeFileSync(join(dir,'app.js'),"import './modules/feature.js';");writeFileSync(join(dir,'modules/feature.js'),'export const feature=true;');writeFileSync(join(dir,'styles.css'),'body{}');
  const first=createFrontendManifest(dir,'0.17.15'),same=createFrontendManifest(dir,'0.17.15');assert.equal(first.buildId,same.buildId);
  const html=stampFrontendHtml('<head><link href="styles.css?v=old"></head><script type="module" src="./app.js?v=old"></script>',first);
  assert.doesNotMatch(html,/<script\b(?![^>]*\bsrc=)/i);
  assert.equal(first.imports['/modules/feature.js'],'/modules/feature.js?v='+first.buildId);
  assert.ok(html.includes('app.js?v='+first.buildId));assert.ok(html.includes('styles.css?v='+first.buildId));
  assert.match(html,/<script type="module" src="\.\/app\.js\?v=/);
  writeFileSync(join(dir,'modules/feature.js'),'export const feature=false;');assert.notEqual(createFrontendManifest(dir,'0.17.15').buildId,first.buildId);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('compiled module imports have fingerprints even when a browser ignores import maps',async()=>{
 const {stampFrontendModule}=await import('../../scripts/frontend-manifest.mjs');
 assert.equal(typeof stampFrontendModule,'function');
 const code="import {x} from './a.js';import{y}from '../b.js';\nimport './side.js';const lazy=()=>import('./lazy.js?mode=one');";
 const result=stampFrontendModule(code,'0.17.15-build');
 for(const name of ['a','b','side'])assert.ok(result.includes(name+'.js?v=0.17.15-build'));
 assert.ok(result.includes('lazy.js?mode=one&v=0.17.15-build'));
 assert.equal(stampFrontendModule("import x from 'https://example.org/lib.js';",'build'),"import x from 'https://example.org/lib.js';");
});


test('the isolated EasyWrite entry and its imports refresh together with the main build',async()=>{
 const {readFileSync,existsSync}=await import('node:fs');
 const {stampFrontendHtml,stampFrontendModule}=await import('../../scripts/frontend-manifest.mjs');
 const file=path=>new URL('../../'+path,import.meta.url);
 const read=path=>readFileSync(file(path),'utf8');
 const entry='tools/easywrite/index.html',module='tools/easywrite/easywrite.js';
 function check(html,js,buildId){
  const urls=Array.from(html.matchAll(/<(?:script|link)\b[^>]*\b(?:href|src)="([^"]+\.(?:css|js)(?:\?[^"]*)?)"/g),match=>match[1]);
  for(const asset of ['easywrite.css','dock/work-theme-frames.css','easywrite.js']){
   assert.ok(urls.includes('./'+asset+'?v='+buildId),asset);
  }
  for(const url of urls)assert.equal(new URL(url,'https://example.test/').search,'?v='+buildId,url);
  const imports=Array.from(js.matchAll(/\bfrom ['"](\.[^'"]+)['"]/g),match=>match[1]);
  for(const name of ['work-theme-runtime','work-card'])assert.ok(imports.includes('./dock/'+name+'.js?v='+buildId),name);
  for(const url of imports)assert.equal(new URL(url,'https://example.test/').search,'?v='+buildId,url);
 }
 // Source-only test runs need no existing dist. A built checkout must also pass against the real delivery files.
 const source=read('src/'+entry),code=read('src/'+module);
 for(const buildId of ['first-build','next-build']){
  check(stampFrontendHtml(source,{buildId}),stampFrontendModule(code,buildId),buildId);
 }
 if(existsSync(file('dist/build-manifest.json'))){
  const {buildId}=JSON.parse(read('dist/build-manifest.json'));
  check(read('dist/'+entry),read('dist/'+module),buildId);
 }
});

test('shipped HTML entry has a version marker on every local script and stylesheet',async()=>{
 const {readFileSync}=await import('node:fs');const html=readFileSync(new URL('../../src/index.html',import.meta.url),'utf8');let assets=0;
 for(const tag of html.matchAll(/<(?:script|link)\b[^>]*>/gi))for(const attr of tag[0].matchAll(/(?:src|href)=["']([^"']+)["']/gi)){
  const ref=attr[1];if(/^(?:https?:|\/\/)/i.test(ref)||! /\.(?:js|css)(?:[?#]|$)/i.test(ref))continue;
  assets++;assert.ok(new URL(ref,'https://mijie.work/').searchParams.has('v'),'Unversioned entry resource: '+ref);
 }
 assert.ok(assets>=16,'Expected the complete application script/style entry list');
});
