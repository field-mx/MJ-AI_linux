import test from 'node:test';
import assert from 'node:assert/strict';
import {publicCommunityPosts,publicCommunityPost,resolveCommunityMedia,validateCommunityImage,communityTopics} from '../../server/domain/community.mjs';
const date='2026-11-01T00:00:00.000Z';
const post=(id='public',patch={})=>({id,authorId:'writer',title:'AI 表格经验',body:'公开测试正文：处理输入样例，保留人工核验。',topic:'practice',status:'published',visibility:'public',imageIds:[],publishedAt:date,updatedAt:date,version:1,isTest:true,...patch});
const fixture=()=>({users:[{id:'writer',name:'测试作者',email:'private@example.test',passwordHash:'PRIVATE',company:'PRIVATE',isAdmin:true}],communityPosts:[post()],communityMedia:[],messages:[{id:'secret',text:'PRIVATE'}]});
const bad=(fn,status)=>assert.throws(fn,error=>error.status===status);

test('old stores have an honest empty community and malformed collections fail closed',()=>{
 const empty=publicCommunityPosts({});assert.equal(empty.total,0);assert.deepEqual(empty.items,[]);assert.equal(empty.topics.length,6);assert.match(empty.revision,/^[a-f0-9]{64}$/);
 for(const key of ['communityPosts','communityMedia','users'])for(const value of [null,{},'bad',[null]])bad(()=>publicCommunityPosts({...fixture(),[key]:value}),503);
 bad(()=>publicCommunityPosts(null),503);
 bad(()=>publicCommunityPosts({...fixture(),communityPosts:[post(),post()]}),503);
});

test('only published public valid authors are readable; public DTO omits private account/post fields',()=>{
 const s=fixture();s.users.push({id:'disabled',name:'Disabled',disabledAt:date});
 s.communityPosts.push(post('draft',{status:'draft',body:'PRIVATE_DRAFT'}),post('withdrawn',{status:'withdrawn',body:'PRIVATE_WITHDRAWN'}),post('private',{visibility:'private',body:'PRIVATE_VISIBILITY'}),post('disabled',{authorId:'disabled'}),post('orphan',{authorId:'absent'}));
 s.communityPosts[0].internalNote='PRIVATE_NOTE';
 const list=publicCommunityPosts(s),detail=publicCommunityPost(s,'public');
 assert.equal(list.total,1);assert.equal(list.items[0].body,undefined);assert.ok(list.items[0].excerpt);assert.equal(list.items[0].cover,null);
 assert.deepEqual(detail.item.author,{id:'writer',name:'测试作者'});assert.equal(detail.item.body,s.communityPosts[0].body);assert.equal(detail.item.excerpt,undefined);
 assert.doesNotMatch(JSON.stringify({list,detail}),/PRIVATE|private@example|passwordHash|isAdmin|company/);
 for(const id of ['draft','withdrawn','private','disabled','orphan','missing','../public',123])bad(()=>publicCommunityPost(s,id),404);
 assert.equal(publicCommunityPosts(s,{q:'PRIVATE'}).total,0);
 s.users[0].isDemo=true;s.communityPosts[0].isTest=false;assert.equal(publicCommunityPosts(s).total,0);
});

test('topic and AND keyword filtering, stable original publication order and bounded pagination',()=>{
 const s=fixture();s.communityPosts=[post('a'),post('z'),post('tool',{topic:'tools',title:'AI 工具',body:'测试输入表格',publishedAt:'2026-11-02T00:00:00Z'}),post('old',{publishedAt:'2026-10-01T00:00:00Z',updatedAt:'2026-11-03T00:00:00Z'})];
 assert.deepEqual(publicCommunityPosts(s,{q:' ＡＩ   表格 ',limit:'2'}).items.map(row=>row.id),['tool','z']);
 assert.deepEqual(publicCommunityPosts(s,{topic:'practice',page:2,limit:2}).items.map(row=>row.id),['old']);
 assert.equal(publicCommunityPosts(s,{q:'AI missing'}).total,0);
 assert.deepEqual(communityTopics.map(row=>row.name),['通用交流','经验分享','工具使用','AI提问','作品展示','行业应用']);
 for(const query of [{q:'x'.repeat(101)},{q:[]},{topic:'unknown'},{page:0},{page:'1.5'},{page:10001},{limit:41},{limit:false}])bad(()=>publicCommunityPosts(s,query),400);
});

test('revision ignores private/unrelated data and tracks visible content, author and image semantics',()=>{
 const s=fixture(),before=publicCommunityPosts(s).revision,detail=publicCommunityPost(s,'public').revision;
 s.messages.push({id:'later',text:'PRIVATE'});s.users[0].email='other-private@example.test';s.communityPosts.push(post('draft',{status:'draft',body:'PRIVATE NEW'}));
 assert.equal(publicCommunityPosts(s).revision,before);assert.equal(publicCommunityPost(s,'public').revision,detail);
 s.users[0].name='Changed public name';assert.notEqual(publicCommunityPosts(s).revision,before);
 const changed=publicCommunityPost(s,'public').revision;s.communityPosts[0].body+=' 正文编辑';s.communityPosts[0].version++;
 assert.notEqual(publicCommunityPost(s,'public').revision,changed);
});

test('images require a same-owner ready record referenced by a currently public post',()=>{
 const s=fixture();const image={id:'img',ownerId:'writer',mimeType:'image/png',byteSize:68,width:1,height:1,status:'ready',alt:'测试图',storageFile:'PRIVATE',url:'https://private.invalid/image'};
 s.communityMedia=[image];s.communityPosts[0].imageIds=['img'];
 const dto=publicCommunityPosts(s).items[0];assert.equal(dto.cover.url,'/api/public/community/media/img');assert.deepEqual(Object.keys(dto.images[0]),['id','url','alt','width','height']);assert.equal(resolveCommunityMedia(s,'img').extension,'png');
 s.communityMedia[0].ownerId='other';assert.deepEqual(publicCommunityPost(s,'public').item.images,[]);bad(()=>resolveCommunityMedia(s,'img'),404);
 s.communityMedia[0].ownerId='writer';s.communityMedia[0].status='pending';bad(()=>resolveCommunityMedia(s,'img'),404);
 s.communityMedia[0].status='ready';s.communityPosts[0].status='withdrawn';bad(()=>resolveCommunityMedia(s,'img'),404);
});

test('invalid public fields and coercible IDs never become malformed successful DTOs',()=>{
 for(const patch of [{id:123},{title:''},{body:null},{version:'1'},{imageIds:['../file']},{imageIds:['same','same']},{topic:'bogus'},{isTest:'yes'},{publishedAt:'2026-02-30T00:00:00Z'}])bad(()=>publicCommunityPosts({...fixture(),communityPosts:[post('public',patch)]}),503);
 const s=fixture();s.users[0].id=123;s.communityPosts[0].authorId=123;assert.equal(publicCommunityPosts(s).total,0);
});

test('bounded PNG inspection checks real container/type, declared size and dimensions',()=>{
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvZkAAAAASUVORK5CYII=','base64');
 const m={id:'img',ownerId:'writer',mimeType:'image/png',byteSize:bytes.length,width:1,height:1,status:'ready'};
 assert.deepEqual(validateCommunityImage(bytes,m),{mimeType:'image/png',width:1,height:1,byteSize:bytes.length});
 for(const [value,meta]of [[bytes,{...m,width:2}],[bytes,{...m,byteSize:bytes.length+1}],[bytes,{...m,mimeType:'image/jpeg'}],[bytes.subarray(0,24),{...m,byteSize:24}],[Buffer.from('<svg onload="bad()"/>'),{...m,byteSize:21}]])bad(()=>validateCommunityImage(value,meta),404);
});
