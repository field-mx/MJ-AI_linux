"""Real public-feed refresh and centered search; private business fixture stays isolated."""
import importlib.util,unittest,time,os,json
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class NewsFeedUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  old=os.environ.get('NEWS_REFRESH_ENABLED');os.environ['NEWS_REFRESH_ENABLED']='1'
  try:super().setUpClass()
  finally:
   if old is None:os.environ.pop('NEWS_REFRESH_ENABLED',None)
   else:os.environ['NEWS_REFRESH_ENABLED']=old
  (cls.scratch/'content-store.json').write_text((p.ROOT/'data/content-store.json').read_text());cls.shots=p.ROOT/'.execution/news-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def wait_until(self,fn,timeout=80):
  deadline=time.monotonic()+timeout
  while time.monotonic()<deadline:
   if fn():return
   time.sleep(.25)
  debug=self.js("return {active:document.activeElement?.tagName+'#'+document.activeElement?.id,hidden:document.hidden,dialogs:[...document.querySelectorAll('dialog[open]')].map(e=>e.id),feed:document.querySelector('[data-news-feed]')?.dataset,status:document.querySelector('[data-news-refresh-status]')?.textContent}");(p.ROOT/'.execution/news-timeout.json').write_text(json.dumps({'browser':debug,'server':p.legacy.request(self.base+'/api/public/news/status')},ensure_ascii=False,indent=2));self.fail('Timed out waiting for news refresh: '+str(debug))
 def test_search_and_news_structure(self):
  self.go('view=info')
  for width in [320,390,768,1024,1440,1920]:
   self.viewport(width,1100);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
   r=self.js("const b=document.querySelector('#global-search').getBoundingClientRect();return {viewport:document.documentElement.clientWidth,center:b.left+b.width/2,font:parseFloat(getComputedStyle(document.querySelector('#site-search')).fontSize)}")
   self.assertAlmostEqual(r['center'],r['viewport']/2,delta=3);self.assertGreaterEqual(r['font'],16 if width<768 else 18)
   self.assertTrue(self.js("const e=document.querySelector('#site-search'),b=e.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return hit===e"),'Search must be visible and clickable at '+str(width))
  self.viewport(390,844);element=p.legacy.request(self.session+'/element','POST',{'using':'css selector','value':'#site-search'});eid=element['element-6066-11e4-a52e-4f735466cecf'];p.legacy.request(self.session+'/element/'+eid+'/click','POST',{});p.legacy.request(self.session+'/element/'+eid+'/value','POST',{'text':'AI'});self.js("document.querySelector('#global-search').requestSubmit()");self.ready();self.assertEqual(self.js("return new URLSearchParams(location.search).get('q')"),'AI');self.go('view=info')
  self.assertEqual(self.js("return [...document.querySelectorAll('.news-topics a')].map(e=>e.textContent)"),['推荐','AI资讯'])
  self.assertEqual(self.js("return document.querySelectorAll('[data-news-refresh]').length"),1)
  self.assertGreater(self.js("return document.querySelectorAll('[data-news-image]').length"),5)
  self.viewport(1600,1100);self.screenshot('home-desktop');self.js("document.querySelector('[data-news-feed]').scrollIntoView({block:'start'})");self.screenshot('feed-desktop');self.viewport(390,844);self.screenshot('feed-mobile')
 def test_manual_refresh_and_minute_automatic_collection(self):
  self.go('view=info');self.wait_until(lambda:p.legacy.request(self.base+'/api/public/news/status')['status']=='idle')
  state=p.legacy.request(self.base+'/api/public/news/status');before=state.get('lastCompletedAt')
  self.click('[data-news-refresh]');self.wait_until(lambda:self.js("return document.querySelector('[data-news-refresh]')?.getAttribute('aria-busy')==='false'"));self.ready()
  after=p.legacy.request(self.base+'/api/public/news/status');self.assertGreaterEqual(after['lastResult']['succeeded'],2)
  self.assertTrue(self.js("return !!document.querySelector('.news-tile [data-news-image]')"));self.assertNotIn('正在',self.js("return document.querySelector('[data-news-refresh-status]').textContent"))
  completed=self.js("return document.querySelector('[data-news-feed]').dataset.newsCompleted")
  print('Waiting for real 60-second collection and visible feed update',flush=True)
  self.wait_until(lambda:self.js("return document.querySelector('[data-news-feed]')?.dataset.newsCompleted")not in [None,'',completed],timeout=80)
  latest=p.legacy.request(self.base+'/api/public/news/status');self.assertNotEqual(latest['lastCompletedAt'],after['lastCompletedAt']);self.assertGreaterEqual(latest['lastResult']['succeeded'],2)
  news=p.legacy.request(self.base+'/api/public/news?limit=50')['items'];self.assertTrue(any(n.get('contentKind')=='source_excerpt'and n.get('locale')=='zh-CN'for n in news));self.assertTrue(all(n.get('cover',{}).get('src')for n in news))
  self.viewport(1600,1100);self.js("document.querySelector('[data-news-feed]').scrollIntoView({block:'start'})");self.screenshot('live-sources-desktop')
  self.click('.news-tile h3 a');self.ready();self.assertIn('这次有哪些变化',self.js("return document.querySelector('.article-main').textContent"));self.assertIn('查看原始来源',self.js("return document.querySelector('.article-main').textContent"))
if __name__=='__main__':
 names=['test_search_and_news_structure']if'--layout-only'in __import__('sys').argv else ['test_manual_refresh_and_minute_automatic_collection']if'--refresh-only'in __import__('sys').argv else ['test_search_and_news_structure','test_manual_refresh_and_minute_automatic_collection']
 result=unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(NewsFeedUI(n)for n in names));raise SystemExit(not result.wasSuccessful())
