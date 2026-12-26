import importlib.util,unittest,json
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class MarketIndustriesUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();path=cls.scratch/'store.json';store=json.loads(path.read_text());base=store['demands'][0];store['demands']=[{**base,'id':id,'title':title,'industryId':industry,'category':category,'lane':{'quick':'quick','project':'expert','qa':'qa'}[category],'budget':budget}for id,title,industry,category,budget in [('shop-quick','商品资料快修','commerce','quick',100),('shop-project','商品店铺系统','commerce','project',900),('marketing','品牌内容策划','marketing','qa',50),('software','小程序开发','software','project',600)]];path.write_text(json.dumps(store));content_path=cls.scratch/'content-store.json';content=json.loads(content_path.read_text());content['industries']=[{'id':'commerce','name':'电商'},{'id':'marketing','name':'内容营销'},{'id':'software','name':'软件开发'},{'id':'manufacturing','name':'制造业'},{'id':'education','name':'教育办公'},{'id':'research','name':'科研辅助'}];content_path.write_text(json.dumps(content));cls.shots=p.ROOT/'.execution/market-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_hierarchy_search_budget_reset_and_refresh(self):
  self.go('view=market')
  self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),4)
  self.assertEqual(self.js("return document.querySelector('#search-scope').value"),'tasks')
  self.assertFalse(self.js("return !!document.querySelector('.portal-usecases,#task-filters,.rd-category-panel')"))
  self.fill('#site-search','商品')
  self.click('[data-industry=commerce]');self.ready()
  self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),2)
  self.assertEqual(self.js("return document.querySelector('#site-search').value"),'商品')
  self.click('.plaza-filter-toggle')
  self.fill('#plaza-options [name=category]','quick')
  self.fill('#plaza-options [name=sort]','budget_desc')
  self.fill('#plaza-options [name=maxBudget]','200')
  self.click('#plaza-options [type=submit]');self.ready()
  self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),1)
  self.js("document.querySelector('#global-search').requestSubmit()");self.ready()
  for key,value in [('industry','commerce'),('category','quick'),('sort','budget_desc'),('maxBudget','200'),('q','商品')]:
   self.assertEqual(self.js("return new URLSearchParams(location.search).get(arguments[0])",key),value)
  self.click('[data-industry=software]');self.ready()
  self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),0)
  self.click('.plaza-filter-toggle');self.click('[data-reset-options]');self.ready()
  self.assertEqual(self.js("return document.querySelector('[data-industry=software]').getAttribute('aria-current')"),'true')
  self.assertEqual(self.js("return document.querySelector('#site-search').value"),'商品')
  self.click('.plaza-clear');self.ready()
  self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),1)
  self.js("history.back()");p.legacy.wait_for(lambda:self.js("return !!document.querySelector('.plaza-clear')"))
  self.assertEqual(self.js("return document.querySelector('#site-search').value"),'商品')
  self.js("history.forward()");p.legacy.wait_for(lambda:self.js("return !document.querySelector('.plaza-clear')"))
  self.assertEqual(self.js("return document.querySelector('#site-search').value"),'')
  p.legacy.request(self.session+'/refresh','POST',{});self.ready()
  self.assertEqual(self.js("return new URLSearchParams(location.search).get('industry')"),'software')
  self.click('[data-industry=all]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),4)
  for width in [320,390,768,1024,1600]:
   self.viewport(width,1000);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1);self.screenshot('market-'+str(width))
 def test_publishing_inherits_primary_industry_and_persists_it(self):
  self.login();self.go('view=market&industry=commerce');self.click('#section-navigation [data-action=publish]');self.ready();self.assertEqual(self.js("return document.querySelector('#publish-form [name=industryId]:checked').value"),'commerce');self.fill('#publish-form [name=title]','新电商任务');self.fill('#publish-form [name=description]','整理商品信息与店铺销售资料');self.fill('#publish-form [name=budget]','150');self.js("document.querySelector('#publish-form').requestSubmit()");p.legacy.wait_for(lambda:self.js("return new URLSearchParams(location.search).get('view')==='task'"));self.go('view=market&industry=commerce');self.assertIn('新电商任务',self.js("return document.querySelector('.plaza-results').textContent"));self.go('view=market&industry=marketing');self.assertNotIn('新电商任务',self.js("return document.querySelector('.plaza-results').textContent"))
if __name__=='__main__':
 result=unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(MarketIndustriesUI(name)for name in ['test_hierarchy_search_budget_reset_and_refresh','test_publishing_inherits_primary_industry_and_persists_it']));raise SystemExit(not result.wasSuccessful())
