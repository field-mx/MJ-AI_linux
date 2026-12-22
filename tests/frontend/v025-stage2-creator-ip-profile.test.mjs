import assert from 'node:assert/strict';
import test from 'node:test';
import {handleCreatorAction,renderCreatorEdit,renderCreatorProfileBody} from '../../src/pages/creator-profile.js';
import {creatorIdentity} from '../../src/modules/creator-link.js';

const creator={
 id:'author',name:'林晴',schoolId:'tsinghua',schoolName:'清华大学',major:'计算机科学与技术',signature:'把研究做成工具',
 stats:{followingCount:6,followersCount:21,likesAndFavoritesCount:35}
};
const render=(patch={},options={})=>renderCreatorProfileBody({creator,works:[],posts:[],cases:[],tasks:[],...patch},options);

test('profile uses approved banner backgrounds and renders school, signature and social counts',()=>{
 const image=render({creator:{...creator,bannerImageUrl:'/api/public/community/media/banner_1'}});
 assert.match(image,/class="creator-banner" data-theme="emerald"[^>]*><img src="\/api\/public\/community\/media\/banner_1"/);
 assert.match(image,/class="creator-profile-avatar">[\s\S]*?class="school-badge school-badge-overlay"[\s\S]*?alt="清华大学校徽"/);
 assert.match(image,/<h1>林晴<\/h1>/);
 assert.match(image,/把研究做成工具/);
 assert.match(image,/清华大学 · 计算机科学与技术/);
 assert.match(image,/<strong>6<\/strong> 关注/);
 assert.match(image,/<strong data-creator-followers aria-live="polite">21<\/strong> 粉丝/);
 assert.match(image,/<strong>35<\/strong> 获赞与收藏/);
 const noSchool=render({creator:{id:'author',name:'林晴',bannerImageUrl:'preset:ocean'}});
 assert.match(noSchool,/class="creator-banner" data-theme="ocean"/);
 assert.doesNotMatch(noSchool,/school-badge/);
 const fallback=render({creator:{id:'author',name:'林晴',bannerImageUrl:'//untrusted.example/image'}});
 assert.match(fallback,/class="creator-banner" data-theme="emerald"/);
 assert.doesNotMatch(fallback,/untrusted\.example/);
});

test('owners and visitors see their corresponding actions, with the work context passed to bookings',()=>{
 const visitor=render({viewerState:{following:true}},{viewerId:'other',fromWork:'MJ:2612.00001'});
 assert.match(visitor,/data-action="creator-follow"[^>]*data-following="true" aria-pressed="true">已关注/);
 assert.match(visitor,/data-action="creator-message"[^>]+aria-label="私信" title="私信"><svg/);
 assert.match(visitor,/\?view=direct-help&amp;target=author&amp;work=MJ%3A2612\.00001">约单/);
 assert.doesNotMatch(visitor,/编辑个人资料|上架作品|复制主页链接/);
 const own=render({},{viewerId:'author'});
 assert.match(own,/\?view=provider-edit">编辑个人资料/);
 assert.match(own,/\?view=work-edit">上架作品/);
 assert.match(own,/data-action="creator-copy"[^>]*>复制主页链接/);
 assert.match(own,/立即上架你的第一个 AI 作品/);
 assert.doesNotMatch(own,/data-action="creator-(follow|message)"|view=direct-help/);
});

test('works are the default tab, and the full cards link by work code or internal ID',()=>{
 const html=render({works:[
  {id:'work1',workCode:'MJ:2612.00001',title:'表格分析',summary:'提取指标',usesCount:9,starsCount:3,hostedEligible:true,coverImages:[{url:'/api/public/community/media/a1',alt:'效果图'}]},
  {id:'work2',title:'笔记助手',type:'web_app'}
 ],posts:[{id:'post1',title:'使用心得'}]});
 assert.match(html,/aria-controls="creator-works" aria-selected="true" tabindex="0">作品/);
 assert.match(html,/class="creator-work-card" data-creator-work-id="work1"><a data-route href="\?view=work&amp;id=MJ%3A2612\.00001">[\s\S]*?\/api\/public\/community\/media\/a1[\s\S]*?表格分析[\s\S]*?提取指标[\s\S]*?9 人用过[\s\S]*?★<\/span> 3[\s\S]*?Top 10[\s\S]*?<\/a>/);
 assert.match(html,/\?view=work&amp;id=work2">[\s\S]*?creator-work-placeholder/);
 assert.match(html,/id="creator-posts"[^>]+ hidden>[\s\S]*?\?view=post&amp;id=post1/);
});

test('history panel and tab exist only when cases or tasks exist',()=>{
 assert.doesNotMatch(render(),/履历\/任务|creator-(?:tab-)?history/);
 for(const patch of [{cases:[{id:'case1',title:'案例',problem:'问题',outcome:'结果',detailAvailable:false}]},{tasks:[{id:'task1',title:'需求'}]}]){
  const html=render(patch);
  assert.match(html,/creator-tab creator-tab-secondary[^>]+aria-controls="creator-history"[^>]*>履历\/任务/);
  assert.match(html,/id="creator-history"[^>]+ hidden>/);
 }
 assert.match(render({tasks:[{id:'task1',title:'需求'}]}),/\?view=task&amp;id=task1/);
});

test('profile user input is escaped and user-managed links require HTTPS without credentials',()=>{
 const payload='<img src=x onerror=alert(1)>';
 const script='<script>unsafe</script>';
 const html=render({
  creator:{id:'author',name:payload,signature:script,schoolId:'custom',schoolName:payload,major:script,
   links:[{url:'https://alice:password@example.test',label:'Private'},{url:'javascript:alert(1)',label:'Script'},{url:'https://example.test',label:payload}]},
  works:[{id:'id&x',title:script,coverImages:[{url:'javascript:alert(1)'}]}]
 });
 const logo='<img class="work-model-logo" src="/assets/portal/logos/openai.svg" width="20" height="20" alt="OpenAI" title="OpenAI">';
 assert.deepEqual(html.match(/<img\b[^>]*>/gi),[logo]);
 assert.doesNotMatch(html,/<script|javascript:|alice:password|\sonclick=/i);
 assert.match(html,/<h1>&lt;img src=x onerror=alert\(1\)&gt;<\/h1>/);
 assert.match(html,/<p class="creator-signature">&lt;script&gt;unsafe&lt;\/script&gt;<\/p>/);
 assert.match(html,/<p class="creator-school">&lt;img src=x onerror=alert\(1\)&gt; · &lt;script&gt;unsafe&lt;\/script&gt;<\/p>/);
 assert.match(html,/<h3>&lt;script&gt;unsafe&lt;\/script&gt;<\/h3>/);
 assert.match(html,/href="https:\/\/example\.test\/"[^>]*>&lt;img/);
 assert.doesNotMatch(html,/school-badge-overlay/);
});

test('editor renders five presets, catalog and existing profile fields with a private upload preview',async()=>{
 const profile={...creator,bannerImageUrl:'/api/public/community/media/owned_image',headline:'定位',bio:'简介',skills:['工具'],domains:['研究'],links:[]};
 const html=await renderCreatorEdit({}, {get:async path=>path.endsWith('creator-profile')?{profile}:{items:[]}});
 const presets=[...html.matchAll(/value="preset:([a-z]+)"/g)].map(match=>match[1]);
 assert.deepEqual(presets,['emerald','midnight','sunset','ink','ocean']);
 assert.match(html,/data-creator-banner-preview>[\s\S]*?src="\/api\/me\/community\/media\/owned_image"/);
 assert.match(html,/name="bannerImageUrl" value="\/api\/public\/community\/media\/owned_image"/);
 assert.match(html,/data-creator-banner-file accept="image\/jpeg,image\/png,image\/webp"/);
 assert.match(html,/data-creator-school-clear[^>]*>暂不选择学校/);
 assert.match(html,/<option value="tsinghua" selected>清华大学/);
 assert.doesNotMatch(html,/<option value="custom"|name="schoolName"/);
 assert.ok([...html.matchAll(/<option value=/g)].length>=47);
 assert.match(html,/data-creator-school-preview[\s\S]*?alt="清华大学校徽"/);
 assert.match(html,/name="major" maxlength="60" value="计算机科学与技术"/);
 assert.match(html,/name="signature" maxlength="120" value="把研究做成工具"/);
 assert.match(html,/管理我的解决案例/);
});

test('school badge in creator identities is opt-in and follows avatar visibility',()=>{
 assert.doesNotMatch(creatorIdentity(creator),/school-badge/);
 assert.match(creatorIdentity(creator,{schoolBadge:true}),/creator-avatar-with-badge[\s\S]+school-badge-overlay/);
 assert.doesNotMatch(creatorIdentity(creator,{schoolBadge:true,avatar:false}),/school-badge/);
});

test('follow updates before the response, reconciles server counts, and rolls back failed changes',async t=>{
 const followers={textContent:'21'};
 const action={
  dataset:{action:'creator-follow',id:'user name',following:'false'},disabled:false,textContent:'+ 关注',
  setAttribute(name,value){this[name]=value;},
  closest(){return {querySelector:()=>followers};}
 };
 const toast=[];
 const c={user:{id:'viewer'},toast:(...args)=>toast.push(args)};
 const calls=[];
 let finish;
 t.mock.method(globalThis,'fetch',(path,{method})=>{calls.push([path,method]);return new Promise(resolve=>{finish=resolve;});});
 const follow=handleCreatorAction(action,c);
 assert.equal(action.textContent,'已关注');
 assert.equal(followers.textContent,'22');
 assert.equal(action.disabled,true);
 await handleCreatorAction(action,c);
 assert.equal(calls.length,1);
 finish(Response.json({following:true,followersCount:23}));
 await follow;
 assert.equal(followers.textContent,'23');

 action.isConnected=true;
 const unfollow=handleCreatorAction(action,c);
 assert.equal(action.textContent,'+ 关注');
 assert.equal(followers.textContent,'22');
 finish(Response.json({error:'暂时无法操作'},{status:503}));
 await unfollow;
 assert.equal(action.textContent,'已关注');
 assert.equal(followers.textContent,'23');
 assert.equal(action.disabled,false);
 assert.deepEqual(calls,[['/api/me/follows/user%20name','POST'],['/api/me/follows/user%20name','DELETE']]);
 assert.deepEqual(toast,[['暂时无法操作','error']]);
 let login;
 await handleCreatorAction(action,{creatorAuthenticate:(...args)=>{login=args;}});
 assert.deepEqual(login,['user name',false,'follow']);
 assert.equal(calls.length,2);
});

test('the author work tab offers another page only when the profile count exceeds the first page',()=>{
 const works=[{id:'one',title:'第一件作品'}];
 assert.doesNotMatch(render({works,creator:{...creator,stats:{worksCount:1}}}),/加载更多作品/);
 assert.match(render({works,creator:{...creator,stats:{worksCount:2}}}),/data-action="creator-load-works" data-page="2" data-page-size="1">加载更多作品/);
});

test('the author work pager filters by author, retries errors, and hides when the last page loads',async()=>{
 const status={textContent:''};
 const initial={dataset:{creatorWorkId:'one'},querySelector:()=>null};
 let inserted='';
 const grid={children:[initial],insertAdjacentHTML(position,html){assert.equal(position,'beforeend');inserted+=html;}};
 const profile={dataset:{creatorId:'author'},querySelector:selector=>selector==='.creator-work-grid'?grid:status};
 const control={dataset:{action:'creator-load-works',page:'2',pageSize:'2'},isConnected:true,disabled:false,closest:()=>profile};
 let readCount=0;
 const c={get:async(path,query)=>{
  assert.equal(path,'/api/public/works');
  assert.deepEqual(query,{authorId:'author',page:2,pageSize:2});
  if(++readCount===1)throw Error('offline');
  return {items:[{id:'one',title:'重复记录'},{id:'later',title:'新增作品'}],total:4};
 }};
 await handleCreatorAction(control,c);
 assert.equal(control.disabled,false);
 assert.equal(control.dataset.page,'2');
 assert.match(status.textContent,/请重试/);
 await handleCreatorAction(control,c);
 assert.doesNotMatch(inserted,/重复记录/);
 assert.match(inserted,/新增作品/);
 assert.equal(control.hidden,true);
 assert.equal(control.dataset.page,'3');
});
