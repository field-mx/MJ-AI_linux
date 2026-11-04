import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {startTestServer} from '../helpers/test-server.mjs';
test('production candidate serves complete modules and isolated public/private APIs',async t=>{
 const staging=resolve(import.meta.dirname,'../../dist-staging');
 const candidate=existsSync(staging+'/modules/redesign.js')?staging:resolve(import.meta.dirname,'../../dist');if(!existsSync(candidate+'/modules/redesign.js'))return t.skip('Build the application before production check');
 const a=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url))).sourceImages[0];
 const contentFixture={contentSchemaVersion:1,sources:[],news:[{id:a.newsId,sourceId:'fixture',canonicalUrl:a.canonicalUrl,displayTitle:a.originalTitle}],models:[{id:'fixture',displayName:'Fixture'}],rankings:[],priceOffers:[]};
 const server=await startTestServer({production:true,staticRoot:candidate,contentFixture});t.after(server.stop);
 const html=await (await fetch(server.baseUrl)).text();const version=JSON.parse(readFileSync(resolve(import.meta.dirname,'../../package.json'))).version;assert.ok(html.includes('v='+version));
 for(const path of ['/app.js','/modules/redesign.js','/pages/models.js','/modules/order-list.js','/modules/ranking-charts.js']){const response=await fetch(server.baseUrl+path);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/javascript/);}
 assert.ok((await (await fetch(server.baseUrl+'/api/public/news')).json()).items.length);
 assert.ok((await (await fetch(server.baseUrl+'/api/public/models')).json()).items.length);
 assert.equal((await fetch(server.baseUrl+'/api/bootstrap')).status,401);
 assert.equal((await fetch(server.baseUrl+'/api/me/orders')).status,401);
});
