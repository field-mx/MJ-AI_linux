import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderWorkDetail, renderWorkDetailBody} from '../../src/pages/work-detail.js';
import {creatorCardData} from '../../src/modules/work-creator.js';

const read=file=>readFileSync(new URL('../../src/'+file,import.meta.url),'utf8');
const work={id:'sample-work', title:'示例', type:'app', summary:'简介'};
const author={id:'creator',name:'公开作者',headline:'开发者',signature:'欢迎交流',schoolId:'tsinghua',
  bio:'逐行输出\n<img src="broken">',skills:['Python','C++'],domains:['Python','数学'],
  bannerImageUrl:'/api/public/community/media/abc',links:[
    {label:'A & B',url:'https://example.test/'},{label:'bad http',url:'http://invalid.example.test/'},
    {label:'bad credentials',url:'https://password@invalid.example.test/'}],
  viewerState:{following:true},stats:{worksCount:3},
  otherWorks:[{id:'other',title:'其他作品',starsCount:4}]};

test('the work and EasyWrite entries link back to the gallery and introduction and share public discussions',()=>{
  const easy=read('tools/easywrite/index.html');
  const detail=renderWorkDetailBody({author,work});
  for (const html of [easy,detail]) {
    assert.match(html,/data-work-toolbar>\s*<a [^>]*href="\/\?view=works" aria-label="返回 AI 应用案例"[^>]*><svg width="18" height="18"[^>]*><path [^>]*><\/svg><\/a>/);
    assert.match(html,/data-work-card>[\s\S]*data-work-intro[^>]*>[\s\S]*data-theme-block="hero_header">\s*<h1>/);
  }
  assert.match(easy,/data-work-try href="\/tools\/easywrite\/\?from=intro"/);
  for (const html of [easy,detail]) {
    assert.match(html,/data-theme-block="app_stage"[\s\S]+class="work-comments" data-work-comments/);
    assert.match(html,/class="author-about"[^>]*>\s*<h3>个人介绍<\/h3>/);
    assert.match(html,/data-bio-toggle aria-controls=/);
    assert.match(html,/class="author-stats"[\s\S]*<dt>作品<\/dt>/);
    assert.match(html,/TA 的其他作品/);
  }
  assert.doesNotMatch(renderWorkDetailBody({author,work},{privatePreview:true}),/data-work-comments/);
  for (const html of [read('modules/redesign.js'), easy]) {
    assert.match(html,/work-creator\.css\?v=0\.64\.0/);
    assert.match(html,/work-comments\.css\?v=0\.64\.0/);
  }
});

test('the full author card renders safely without a second profile fetch',async()=>{
  const paths=[];
  const html=await renderWorkDetail({id:work.id},{get:async path=>{paths.push(path);return {author,work}}});
  assert.deepEqual(paths,['/api/public/works/sample-work']);
  assert.match(html,/逐行输出\n&lt;img/);
  assert.match(html,/A &amp; B/);
  assert.match(html,/href="https:\/\/example.test\/" target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html,/invalid\.example\.test|<img src="broken">/);
  assert.match(html,/aria-pressed="true">已关注/);
  assert.match(html,/id=other">其他作品<\/a>/);
  assert.deepEqual(creatorCardData(author).tags,['Python','C++','数学']);
  assert.equal(creatorCardData({...author,bannerImageUrl:'https://invalid.example.test/'}).banner,'');
});

test('the invitation to add a missing bio is only for its author',()=>{
  const payload={work,author:{...author,bio:'  '}};
  const own=renderWorkDetailBody(payload,{viewerId:author.id});
  assert.match(own,/添加一段个人介绍/);
  assert.doesNotMatch(own,/work-toggle-follow|creator-message/);
  assert.doesNotMatch(renderWorkDetailBody(payload),/个人介绍/);
});
