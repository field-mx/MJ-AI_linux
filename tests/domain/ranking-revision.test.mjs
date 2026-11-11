import test from 'node:test';import assert from 'node:assert/strict';
import {rankingRevision} from '../../server/domain/ranking-revision.mjs';
import {handleRedesign} from '../../server/routes/redesign.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';
const fixture=()=>({...emptyContent(),sources:[{id:'rank',kind:'ranking',status:'ready',permissionStatus:'approved',accessMode:'public'},{id:'news',kind:'news',status:'ready'}],models:[{id:'m',displayName:'Version1',sourceRefs:[]}],rankings:[{id:'r',sourceId:'rank',dimension:'coding',metricName:'Original scale',entries:[{modelId:'m',score:10}]}],priceOffers:[{id:'p',modelId:'m',inputPerMillion:1}]});
test('ranking revision ignores unrelated modules and clock/validator changes while retaining original ranking/model/price/source facts',()=>{
 const c=fixture(),baseline=rankingRevision(c);assert.match(baseline,/^[a-f0-9]{64}$/);
 c.revision++;c.generatedAt='2026-11-11T00:00:00Z';c.news=[{id:'new'}];c.companies=[{id:'company',lastCheckedAt:'now'}];c.sources[1].status='unavailable';c.sources[0].lastSuccessAt='now';c.sources[0].validators={etag:'nonce'};c.rankings[0].fetchedAt='now';c.models[0].verifiedAt='now';c.priceOffers[0].fetchedAt='now';assert.equal(rankingRevision(c),baseline);
 for(const mutate of [x=>x.rankings[0].entries[0].score++,x=>x.models[0].displayName='Version2',x=>x.priceOffers[0].inputPerMillion++,x=>x.sources[0].status='stale',x=>x.sources[0].lastError='PRIVATE_ERROR',x=>x.readError='cache failed']){const changed=fixture();mutate(changed);assert.notEqual(rankingRevision(changed),baseline);}
});
test('ranking, dashboard, purposes and status keep numeric revision with the same semantic signal',async()=>{
 const content={...emptyContent(),revision:42},values=[];for(const path of ['/api/public/rankings','/api/public/rankings?dashboard=1','/api/public/rankings/purposes','/api/public/rankings/status']){await handleRedesign({method:'GET'},{},new URL(path,'http://127.0.0.1'),{readContent:()=>content,readStore:()=>{throw Error('unrelated private data');},sendJson:(_r,status,dto)=>{assert.equal(status,200);assert.equal(dto.revision,42);values.push(dto.rankingRevision);}});}assert.equal(new Set(values).size,1);assert.match(values[0],/^[a-f0-9]{64}$/);
});
test('pure check dates stay stable but selecting a different existing report is a real ranking change',()=>{
 const c=fixture();c.rankings[0].fetchedAt='2026-11-10T00:00:00Z';c.rankings.push({...structuredClone(c.rankings[0]),id:'r2',fetchedAt:'2026-11-09T00:00:00Z',entries:[{modelId:'m',score:20}]});const baseline=rankingRevision(c);
 c.rankings[0].fetchedAt='2026-11-10T01:00:00Z';assert.equal(rankingRevision(c),baseline);c.rankings[1].fetchedAt='2026-11-10T02:00:00Z';assert.notEqual(rankingRevision(c),baseline);
});
