import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
import {atlasPoint,atlasEntries,filterAtlas,atlasGroups,renderCompanyAtlas} from '../../src/modules/company-atlas.js';
import {publicCompanies} from '../../server/domain/companies.mjs';import {emptyContent} from '../../server/storage/content-store.mjs';
const row=(id,longitude,latitude)=>({company:{id,name:id,products:[]},location:{longitude,latitude}});
test('real coordinates use the land projection and distinguish invalid or missing locations from valid zero coordinates',()=>{
 assert.deepEqual(atlasPoint(-180,85),{x:0,y:0});assert.deepEqual(atlasPoint(180,-60),{x:1000,y:460});
 const groups=atlasGroups([row('origin',0,0),row('unknown',null,null),row('invalid',181,30)]);assert.deepEqual(groups.flatMap(g=>g.items.map(p=>p.company.id)),['origin']);
});
test('dense locations aggregate by actual screen space and separate with zoom, while colocated companies stay individually available',()=>{
 const rows=[row('a',-122.42,37.77),row('b',-122.03,37.32),row('same',-122.42,37.77)];assert.equal(atlasGroups(rows).length,1);
 const groups=atlasGroups(rows,{zoom:100,x:-15000,y:-14800,width:1000,height:1000});assert.ok(groups.length>=1);
 const tight=[row('one',0,0),row('two',10,0)];assert.equal(atlasGroups(tight).length,1);assert.equal(atlasGroups(tight,{zoom:2,x:-750,y:-200}).length,2);
 const html=renderCompanyAtlas({companies:{items:rows.map(p=>p.company)},landscape:{locations:rows.map(p=>({...p.location,companyId:p.company.id}))}});for(const id of ['a','b','same'])assert.match(html,new RegExp('data-learn-company="'+id+'"'));
});
test('search matches model families, combines with location country and keeps unlocated companies accessible without inventing a point',()=>{
 const entries=[{company:{id:'robot',name:'Physical',products:[{kind:'model-family',name:'π Pi'}]},location:{country:'美国',city:'旧金山'}},{company:{id:'other',name:'Other',products:[{kind:'model-family',name:'Pi'}]},location:{country:'中国'}},{company:{id:'unknown',name:'Unknown',products:[]}}];
 assert.equal(filterAtlas(entries,{country:'美国',query:'pi'}).length,1);assert.equal(filterAtlas(entries,{query:'不存在'}).length,0);assert.equal(filterAtlas(entries).length,3);
 const data={companies:{items:entries.map(p=>p.company)},landscape:{locations:entries.filter(p=>p.location).map(p=>({...p.location,companyId:p.company.id}))}};assert.equal(atlasEntries(data).length,3);assert.match(renderCompanyAtlas(data),/位置待核/);
});
test('expanded official catalog remains compatible with public DTO, has distinct IDs and sources, and never treats new names as fuzzy model owners',()=>{
 const config=JSON.parse(readFileSync(new URL('../../config/ai-companies.json',import.meta.url))),locations=JSON.parse(readFileSync(new URL('../../config/ai-landscape.json',import.meta.url))).locations;
 assert.ok(config.companies.length>=40);assert.equal(new Set(config.companies.map(c=>c.id)).size,config.companies.length);assert.equal(new Set(locations.map(p=>p.companyId)).size,locations.length);
 const dto=publicCompanies(emptyContent(),config);assert.equal(dto.total,config.companies.length);assert.equal(dto.items.filter(c=>c.id==='figure')[0].products[0].name,'Helix');
 for(const c of config.companies){assert.ok(c.products.some(p=>p.kind==='model-family'));for(const url of c.evidenceUrls)assert.equal(new URL(url).protocol,'https:');assert.ok(locations.some(p=>p.companyId===c.id));}
 for(const p of locations){if(p.latitude!==null){assert.ok(Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90);assert.ok(Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180);}if(p.logo)assert.ok(existsSync(new URL('../../src/assets/portal/logos/'+p.logo+'.svg',import.meta.url)));}
});
